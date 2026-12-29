import type { Via } from "../links/name.ts";
import { rowsWrittenOn } from "../usage.ts";
import { addDays, countDaysBetween } from "./day.ts";
import { type Browser, type Device, type Kind, type System, UNKNOWN_SITE, UNKNOWN_SOURCE } from "./visitor.ts";

/** "off" stores nothing about visits. "basic" stores daily counts. */
export type Level = "off" | "basic";

export interface Click {
  linkId: string;
  day: string;
  name: string;
  via: Via;
  kind: Kind;
  source: string;
  country: string;
  device: Device;
  /** Counted apart from the rest and from each other, so they never describe one visit together. */
  details: { hour: string; system: System; browser: Browser; site: string } | undefined;
  /** Stops counting once a day has had about this many written rows. */
  countedUntil: { day: string; rows: number } | undefined;
}

/** Adds one to a counter. Costs one written row, or two with details, however many clicks a link has. */
export async function countClick(db: D1Database, click: Click): Promise<void> {
  const limit = [click.countedUntil?.day ?? null, click.countedUntil?.rows ?? null];
  const counter = db
    .prepare(
      `INSERT INTO clicks (link_id, day, name, via, kind, source, country, device, count)
       SELECT id, ?2, ?3, ?4, ?5,
              CASE WHEN ?6 = '' OR EXISTS (SELECT 1 FROM sources WHERE name = ?6) THEN ?6 ELSE '${UNKNOWN_SOURCE}' END,
              ?7, ?8, 1
       FROM links WHERE id = ?1 AND (?9 IS NULL OR ${rowsWrittenOn("?9")} < ?10)
       ON CONFLICT DO UPDATE SET count = count + 1`,
    )
    .bind(
      click.linkId,
      click.day,
      click.name,
      click.via,
      click.kind,
      click.source,
      click.country,
      click.device,
      ...limit,
    );
  if (!click.details) {
    await counter.run();
    return;
  }
  const { hour, system, browser, site } = click.details;
  const keys = [`hour:${hour}`, `system:${system}`, `browser:${browser}`, `site:${site}`];
  // Together, so that either both count this click or none does.
  await db.batch([counter, db.prepare(ADD_DETAILS).bind(click.linkId, click.day, ...keys, ...limit)]);
}

/** Strangers can invent sites. Once a day's text is this long, sites that are not in it yet count as unknown. */
const LONGEST_COUNTS = 3000;

/** Keys contain dots, so they stand between quotes. None contains a quote itself. */
const path = (key: string): string => `'$."' || ${key} || '"'`;
const addOne = (at: string): string => `${at}, COALESCE(json_extract(counts, ${at}), 0) + 1`;
const ADD_DETAILS = `
  INSERT INTO details (link_id, day, counts)
  SELECT id, ?2, json_object(?3, 1, ?4, 1, ?5, 1, ?6, 1)
  FROM links WHERE id = ?1 AND (?7 IS NULL OR ${rowsWrittenOn("?7")} < ?8)
  ON CONFLICT DO UPDATE SET counts = json_set(counts,
    ${addOne(path("?3"))}, ${addOne(path("?4"))}, ${addOne(path("?5"))},
    ${addOne(
      path(`CASE WHEN ?6 = 'site:' OR length(counts) < ${LONGEST_COUNTS} OR json_extract(counts, ${path("?6")}) > 0
                 THEN ?6 ELSE 'site:${UNKNOWN_SITE}' END`),
    )})`;

export interface Share {
  value: string;
  clicks: number;
}

export interface Statistics {
  from: string;
  to: string;
  /** Whether the days start with the first click and not with a chosen day. */
  sinceFirst: boolean;
  clicks: number;
  /** Every day of the range, also those without clicks. */
  days: Share[];
  sources: Share[];
  countries: Share[];
  devices: Share[];
  vias: Share[];
  names: Share[];
  /** Requests that did not look like people. They are not part of any other number here. */
  others: Share[];
}

/** Shows only clicks with these values. An empty text stands for clicks without one, such as an unknown country. */
export interface Filter {
  source?: string | undefined;
  country?: string | undefined;
  device?: string | undefined;
}

const PARTS = ["source", "device", "via", "name", "kind"] as const;

const mostFirst = (shares: Share[]): Share[] =>
  shares.toSorted((a, b) => b.clicks - a.clicks || (a.value < b.value ? -1 : 1));

/** A longer range starts with the first click. About three years. */
const LONGEST_RANGE = 1100;

/** Statistics of one link. Without "from" they start with its first click, and without "to" they end today. */
export async function readStatistics(
  db: D1Database,
  linkId: string,
  range: { from: string | undefined; to?: string | undefined; today: string },
  only: Filter = {},
): Promise<Statistics> {
  const where = `FROM clicks WHERE link_id = ?1 AND day BETWEEN ?2 AND ?3 AND (?4 IS NULL OR source = ?4)
    AND (?5 IS NULL OR country = ?5) AND (?6 IS NULL OR device = ?6)`;
  const filter = [only.source ?? null, only.country ?? null, only.device ?? null];
  const bind = (sql: string) =>
    db.prepare(sql).bind(linkId, range.from ?? "0000-00-00", range.to ?? "9999-99-99", ...filter);
  // Every row read counts towards a daily limit, so one question answers all parts with few values.
  // Days and countries have many. Mixed with the others, the answer would grow to thousands of rows.
  const [perDayResult, perCountryResult, partsResult] = await db.batch([
    bind(`SELECT day AS value, sum(count) AS clicks ${where} AND kind = 'person' GROUP BY day`),
    bind(`SELECT country AS value, sum(count) AS clicks ${where} AND kind = 'person' GROUP BY country`),
    bind(`SELECT ${PARTS.join(", ")}, sum(count) AS clicks ${where} GROUP BY ${PARTS.join(", ")}`),
  ]);
  const days = (perDayResult?.results ?? []) as Share[];
  const rows = (partsResult?.results ?? []) as (Record<(typeof PARTS)[number], string> & { clicks: number })[];
  const shares = (part: (typeof PARTS)[number]): Share[] => {
    const sums = new Map<string, number>();
    for (const row of rows) {
      if ((row.kind === "person") === (part === "kind")) continue;
      sums.set(row[part], (sums.get(row[part]) ?? 0) + row.clicks);
    }
    return mostFirst([...sums].map(([value, clicks]) => ({ value, clicks })));
  };

  const perDay = new Map(days.map((row) => [row.value, row.clicks]));
  const known = [...perDay.keys()].toSorted();
  // After the time zone was moved, the newest clicks can belong to a day that has not started there yet.
  const newest = [range.today, known.at(-1) ?? ""].toSorted()[1] ?? range.today;
  const to = range.to !== undefined && range.to < newest ? range.to : newest;
  // Before the first click there is nothing to see, and a list of every day since year 1 would take too long.
  const sinceFirst = range.from === undefined || countDaysBetween(range.from, to) > LONGEST_RANGE;
  const from = sinceFirst || range.from === undefined ? (known[0] ?? to) : range.from < to ? range.from : to;
  const filled: Share[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) filled.push({ value: day, clicks: perDay.get(day) ?? 0 });
  return {
    from,
    to,
    sinceFirst,
    clicks: days.reduce((sum, row) => sum + row.clicks, 0),
    days: filled,
    sources: shares("source"),
    countries: mostFirst((perCountryResult?.results ?? []) as unknown as Share[]),
    devices: shares("device"),
    vias: shares("via"),
    names: shares("name"),
    others: shares("kind"),
  };
}

/** One kind of detail. The total can be lower than the clicks of the same days: details may have been off. */
interface Part {
  total: number;
  shares: Share[];
}

export interface Details {
  /** The first day of this link that has details, also if it lies outside the chosen days. */
  since: string | undefined;
  /** Every hour from "00" to "23", also those without clicks. */
  hours: Part;
  systems: Part;
  browsers: Part;
  /** Hostnames, "" for visits that name no site, and "?" for all that are not kept by name. */
  sites: Part;
}

/** The details of one link from one day to another, both included. Only people are part of them. */
export async function readDetails(
  db: D1Database,
  linkId: string,
  range: { from: string; to: string },
): Promise<Details> {
  const [days, first] = await db.batch([
    db
      .prepare("SELECT counts FROM details WHERE link_id = ?1 AND day BETWEEN ?2 AND ?3")
      .bind(linkId, range.from, range.to),
    db.prepare("SELECT min(day) AS day FROM details WHERE link_id = ?1").bind(linkId),
  ]);
  // Added up here, because the database would count every number inside the texts as rows read.
  const sums = new Map<string, number>();
  for (const { counts } of (days?.results ?? []) as { counts: string }[])
    for (const [key, clicks] of Object.entries(JSON.parse(counts) as Record<string, number>))
      sums.set(key, (sums.get(key) ?? 0) + clicks);
  const part = (name: string, always: string[] = []): Part => {
    const found = new Map(always.map((value) => [value, 0]));
    for (const [key, clicks] of sums) if (key.startsWith(`${name}:`)) found.set(key.slice(name.length + 1), clicks);
    const shares = [...found].map(([value, clicks]) => ({ value, clicks }));
    return { total: shares.reduce((sum, share) => sum + share.clicks, 0), shares };
  };
  const sorted = (name: string): Part => {
    const found = part(name);
    return { ...found, shares: mostFirst(found.shares) };
  };
  return {
    since: (first?.results as { day: string | null }[] | undefined)?.[0]?.day ?? undefined,
    hours: part(
      "hour",
      Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0")),
    ),
    systems: sorted("system"),
    browsers: sorted("browser"),
    sites: sorted("site"),
  };
}

/** Clicks by people on each of these days, for each of these links that has any. */
export async function countDays(
  db: D1Database,
  linkIds: readonly string[],
  days: readonly string[],
): Promise<Map<string, number[]>> {
  const { results } = await db
    .prepare(
      `SELECT link_id, day, sum(count) AS clicks FROM clicks
       WHERE link_id IN (SELECT value FROM json_each(?1)) AND day >= ?2 AND kind = 'person' GROUP BY link_id, day`,
    )
    .bind(JSON.stringify(linkIds), days[0] ?? "")
    .all<{ link_id: string; day: string; clicks: number }>();
  const counts = new Map<string, number[]>();
  for (const row of results) {
    const week = counts.get(row.link_id) ?? days.map(() => 0);
    counts.set(row.link_id, week);
    // After the time zone was moved, a click can belong to a day that has not started there yet.
    const index = days.indexOf(row.day);
    const day = index === -1 ? days.length - 1 : index;
    week[day] = (week[day] ?? 0) + row.clicks;
  }
  return counts;
}

export async function listSources(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare("SELECT name FROM sources ORDER BY name").all<{ name: string }>();
  return results.map((row) => row.name);
}

export async function addSource(db: D1Database, name: string): Promise<void> {
  await db.prepare("INSERT INTO sources (name) VALUES (?1) ON CONFLICT DO NOTHING").bind(name).run();
}

/** Counts that already carry this label stay. New visits with it are counted as unknown. */
export async function removeSource(db: D1Database, name: string): Promise<void> {
  await db.prepare("DELETE FROM sources WHERE name = ?1").bind(name).run();
}
