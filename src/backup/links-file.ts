import { parseDestination } from "../links/destination.ts";
import { parseCollection } from "../links/collection-name.ts";
import { parseName } from "../links/name.ts";
import { LONGEST_NOTE, VALUES, type Values } from "../links/values.ts";
import type { Backup } from "./format.ts";
import { type Row, parseCsv, toCsv } from "./csv.ts";

/** How other tools name their columns, without spaces, signs and capital letters. The first match counts. */
const COLUMNS = {
  // "name" is late, because some tools call the title of a link that.
  name: [
    "slug",
    "slashtag",
    "shortcode",
    "keyword",
    "backhalf",
    "alias",
    "key",
    "path",
    "address",
    "name",
    "shorturl",
    "shortlink",
    "bitlink",
    "link",
  ],
  url: ["url", "longurl", "originalurl", "destination", "destinationurl", "target", "targeturl", "longlink"],
  note: ["note", "notes", "comment", "comments", "description", "title"],
  state: ["state", "status"],
  pass: ["pass"],
  collection: ["collection", "folder", "group"],
} as const;
export type Column = keyof typeof COLUMNS;

const simple = (header: string): string => header.toLowerCase().replaceAll(/[^a-z]/g, "");

export interface Checked {
  /** Which column of the file is used for what. */
  used: Partial<Record<Column, string>>;
  unused: string[];
  good: (Values & { collection: string })[];
  /** Links that exist already with this name and destination, for example from a first try. */
  known: string[];
  problems: { line: number; text: string }[];
  /** Taken for the hostname in front of a name, and left out. A folder such as "node.js" looks the same. */
  hosts: string[];
}

type Change = Backup["changes"][number];

/** Every link as it is now, by its ID. */
function latestOf(changes: readonly Change[]): Map<string, Change> {
  const latest = new Map<string, Change>();
  for (const change of changes) {
    if (change.version > (latest.get(change.link_id)?.version ?? 0)) latest.set(change.link_id, change);
  }
  return latest;
}

/** Checks every link of a CSV or JSON file by the rules of the admin page. Saves nothing. */
export function checkLinks(
  text: string,
  chosen: Partial<Record<Column, string>>,
  ownHosts: readonly string[],
  existing: Pick<Backup, "changes" | "collections">,
): Checked {
  const [header, ...rows] = /^\uFEFF?\s*[[{]/.test(text) ? fromJson(text) : parseCsv(text);
  const headers = header?.cells ?? [];
  const position = new Map<Column, number>();
  for (const column of Object.keys(COLUMNS) as Column[]) {
    const wanted = chosen[column];
    const index =
      wanted === undefined
        ? (COLUMNS[column]
            .map((name) => headers.findIndex((one) => simple(one) === name))
            .find((found) => found !== -1) ?? -1)
        : headers.indexOf(wanted);
    if (index !== -1) position.set(column, index);
    else if (wanted !== undefined || column === "name" || column === "url") {
      throw new Error(
        `No column for the ${column} was found. The file has: ${headers.join(", ")}.\n` +
          `Name the right one, for example: --${column} "${headers[0] ?? ""}"`,
      );
    }
  }

  // Taking the wrong one could open a link again that was switched off.
  const states = headers.filter((one) => ["state", "status"].includes(simple(one)));
  if (states.length > 1 && chosen.state === undefined) {
    throw new Error(`The file has two columns for the state. Name the right one, for example: --state "${states[0]}"`);
  }

  const owners = new Map(existing.changes.map((change) => [change.name, change.link_id]));
  const latest = latestOf(existing.changes);
  const collections = new Map(existing.collections.map((one) => [one.link_id, one.name]));
  const result: Checked = {
    used: Object.fromEntries([...position].map(([column, index]) => [column, headers[index]])),
    unused: headers.filter((_, index) => ![...position.values()].includes(index)),
    good: [],
    known: [],
    problems: [],
    hosts: [],
  };
  const seen = new Map<string, number>();
  for (const { line, cells } of rows) {
    const cell = (column: Column) => cells[position.get(column) ?? -1]?.trim() ?? "";
    const problem = (reason: string) =>
      result.problems.push({ line, text: `${cell("name") || "(no name)"}: ${reason}` });
    // Some tools give the whole short address. A first part such as "v1.0" is no hostname, and stays, so it is refused.
    const host =
      /^(?:https?:\/\/[^/]*|[^/]*\.(?:[\p{L}\p{M}]{2,}|xn--[^/.:]+)(?::\d+)?)\//iu.exec(cell("name"))?.[0] ?? "";
    const parsed = parseName(cell("name").slice(host.length));
    if (host !== "" && !result.hosts.includes(host)) result.hosts.push(host);
    const destination = parseDestination(cell("url"), ownHosts);
    const [note, state, pass] = [
      cells[position.get("note") ?? -1] ?? "",
      cell("state") || "active",
      cell("pass") || "utm",
    ];
    const collection = parseCollection(cell("collection"));
    if (cells.slice(headers.length).some((value) => value !== "")) {
      problem("the line has more cells than the first one. A comma needs quotation marks around its cell");
    } else if ("problem" in parsed) problem(NAME_PROBLEM[parsed.problem]);
    else if ("problem" in destination) problem(DESTINATION_PROBLEM[destination.problem]);
    else if (note.length > LONGEST_NOTE) problem("the note is longer than 1,000 characters");
    // Guessing here could open a link again that was blocked.
    else if (state !== "active" && state !== "deleted" && state !== "blocked")
      problem(`the state "${state}" is not known`);
    else if (pass !== "utm" && pass !== "all") problem(`"${pass}" is not known in the column "pass"`);
    else if (collection === undefined) problem("the name of the collection is longer than 50 characters");
    else if (seen.has(parsed.name))
      problem(`line ${seen.get(parsed.name)} has this name already; capital letters do not count`);
    else {
      seen.set(parsed.name, line);
      const owner = latest.get(owners.get(parsed.name) ?? "");
      const wanted: Values = { name: parsed.name, url: destination.url, note, state, pass };
      if (!owner) result.good.push({ ...wanted, collection });
      else if (owner.name === parsed.name && owner.url === destination.url) {
        // A column that the file does not have says nothing, but a link that is off should not go unnoticed.
        const other: string[] = VALUES.filter(
          (key) => (position.has(key) || key === "state") && owner[key] !== wanted[key],
        );
        if (position.has("collection") && collection !== (collections.get(owner.link_id) ?? "")) {
          other.push("collection");
        }
        if (other.length === 0) result.known.push(parsed.name);
        else problem(`it is here already with another ${other.join(" and ")}, and stays as it is`);
      } else problem("another link has or once had this name");
    }
  }
  return result;
}

const NAME_PROBLEM = {
  empty: "it has no name",
  long: "the name is longer than 100 characters",
  characters: "a name can only have the letters a to z, digits, “-” and “/”",
  reserved: "this name belongs to the system",
};

const DESTINATION_PROBLEM = {
  empty: "it leads nowhere",
  long: "the destination is longer than 4,096 characters",
  invalid: "the destination is not a complete web address",
  scheme: "the destination does not start with http:// or https://",
  login: "the destination contains a user name or password",
  loop: "the destination is this link shortener itself",
};

/** Reads the letters of a file. Other encodings than UTF-8 would silently turn into wrong ones. */
export function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    throw new Error('This file is not in UTF-8. In Excel, save it as "CSV UTF-8 (Comma delimited)".');
  }
}

/** A list of objects, alone or as "links" in an object. */
function fromJson(text: string): Row[] {
  const content = JSON.parse(text.replace(/^\uFEFF/, "")) as { links?: unknown; format?: unknown };
  if (content.format === "ginnel-backup") {
    throw new Error("This is a backup of Ginnel. To bring it back with its history, use: npm run restore");
  }
  const list = content.links ?? content;
  if (!Array.isArray(list) || list.some((one) => typeof one !== "object" || one === null)) {
    throw new Error("This JSON file has no list of links.");
  }
  const objects = list as Record<string, unknown>[];
  const headers = [...new Set(objects.flatMap((one) => Object.keys(one)))];
  const cell = (value: unknown) =>
    typeof value === "string" ? value : JSON.stringify(value ?? "").replace(/^""$/, "");
  // A JSON file has no useful lines, so the position in the list is given instead.
  return [
    { line: 0, cells: headers },
    ...objects.map((one, index) => ({ line: index + 1, cells: headers.map((key) => cell(one[key])) })),
  ];
}

/** Every link as it is now, with its clicks. The first six columns are enough to import it again. */
export function linksToCsv({ changes, clicks, collections }: Backup): string {
  const collection = new Map(collections.map((one) => [one.link_id, one.name]));
  const count = new Map<string, number>();
  for (const click of clicks) {
    if (click.kind === "person") count.set(click.link_id, (count.get(click.link_id) ?? 0) + click.count);
  }
  const links = [...Map.groupBy(changes, (change) => change.link_id)].flatMap(([id, all]) => {
    const sorted = all.toSorted((a, b) => a.version - b.version);
    const [first, last] = [sorted[0], sorted.at(-1)];
    return first && last ? [{ id, first, last }] : [];
  });
  return toCsv([
    ["name", "url", "note", "state", "pass", "collection", "clicks", "created_at", "changed_at"],
    ...links
      .toSorted((a, b) => (a.last.name < b.last.name ? -1 : 1))
      .map(({ id, first, last }) => [
        last.name,
        last.url,
        last.note,
        last.state,
        last.pass,
        collection.get(id) ?? "",
        count.get(id) ?? 0,
        first.changed_at,
        last.changed_at,
      ]),
  ]);
}

/** Every counter, with the link's name today and the name that was visited. */
export function clicksToCsv({ changes, clicks }: Backup): string {
  const latest = latestOf(changes);
  return toCsv([
    ["day", "link", "visited_name", "via", "kind", "source", "country", "device", "count"],
    ...clicks.map((click) => [
      click.day,
      latest.get(click.link_id)?.name ?? "",
      click.name,
      click.via,
      click.kind,
      click.source,
      click.country,
      click.device,
      click.count,
    ]),
  ]);
}

/** The hours, systems, browsers and referring sites, one line for each number. */
export function detailsToCsv({ changes, details }: Backup): string {
  const latest = latestOf(changes);
  return toCsv([
    ["day", "link", "part", "value", "count"],
    ...details.flatMap(({ link_id, day, counts }) =>
      Object.entries(JSON.parse(counts) as Record<string, number>).map(([key, count]) => {
        const [part = "", value = ""] = key.split(":");
        return [day, latest.get(link_id)?.name ?? "", part, value, count];
      }),
    ),
  ]);
}
