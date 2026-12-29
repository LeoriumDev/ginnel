import type { Via } from "../links/name.ts";
import { addDays, countDaysBetween } from "./day.ts";
import { type Device, type Kind, UNKNOWN_SOURCE } from "./visitor.ts";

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
  /** Stops counting once a day has had this many requests. */
  countedUntil: { day: string; requests: number } | undefined;
}

/** Adds one to a counter. Costs one written row, however many clicks a link has. */
export async function countClick(db: D1Database, click: Click): Promise<void> {
  await db
    .prepare(
      `INSERT INTO clicks (link_id, day, name, via, kind, source, country, device, count)
       SELECT id, ?2, ?3, ?4, ?5,
              CASE WHEN ?6 = '' OR EXISTS (SELECT 1 FROM sources WHERE name = ?6) THEN ?6 ELSE '${UNKNOWN_SOURCE}' END,
              ?7, ?8, 1
       FROM links WHERE id = ?1
         AND (?9 IS NULL OR COALESCE((SELECT count FROM requests WHERE day = ?9), 0) < ?10)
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
      click.countedUntil?.day ?? null,
      click.countedUntil?.requests ?? null,
    )
    .run();
}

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
