import { parseDestination } from "../links/destination.ts";
import { parseName } from "../links/name.ts";
import { LONGEST_NOTE, type Values } from "../links/values.ts";
import type { Backup } from "./format.ts";
import { type Row, parseCsv, toCsv } from "./csv.ts";

/** How other tools name their columns, without spaces, signs and capital letters. The first match counts. */
const COLUMNS = {
  // "name" is late, because some tools call the title of a link that.
  name: [
    "slug",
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
    "link",
  ],
  url: ["url", "longurl", "originalurl", "destination", "destinationurl", "target", "targeturl", "longlink"],
  note: ["note", "notes", "comment", "comments", "description", "title"],
  state: ["state"],
  pass: ["pass"],
} as const;
export type Column = keyof typeof COLUMNS;

const simple = (header: string): string => header.toLowerCase().replaceAll(/[^a-z]/g, "");

export interface Checked {
  /** Which column of the file is used for what. */
  used: Partial<Record<Column, string>>;
  unused: string[];
  good: Values[];
  /** Links that exist already with this name and destination, for example from a first try. */
  known: string[];
  problems: { line: number; text: string }[];
}

/** Checks every link of a CSV or JSON file by the rules of the admin page. Saves nothing. */
export function checkLinks(
  text: string,
  chosen: Partial<Record<Column, string>>,
  ownHosts: readonly string[],
  existing: Pick<Backup, "changes">,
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

  const owners = new Map(existing.changes.map((change) => [change.name, change.link_id]));
  const latest = new Map<string, Backup["changes"][number]>();
  for (const change of existing.changes) {
    if (change.version > (latest.get(change.link_id)?.version ?? 0)) latest.set(change.link_id, change);
  }
  const result: Checked = {
    used: Object.fromEntries([...position].map(([column, index]) => [column, headers[index]])),
    unused: headers.filter((_, index) => ![...position.values()].includes(index)),
    good: [],
    known: [],
    problems: [],
  };
  const seen = new Map<string, number>();
  for (const { line, cells } of rows) {
    const cell = (column: Column) => cells[position.get(column) ?? -1]?.trim() ?? "";
    const problem = (reason: string) =>
      result.problems.push({ line, text: `${cell("name") || "(no name)"}: ${reason}` });
    // Some tools give the whole short address.
    const parsed = parseName(cell("name").replace(/^https?:\/\/[^/]*\//i, ""));
    const destination = parseDestination(cell("url"), ownHosts);
    const [note, state, pass] = [
      cells[position.get("note") ?? -1] ?? "",
      cell("state") || "active",
      cell("pass") || "utm",
    ];
    if ("problem" in parsed) problem(NAME_PROBLEM[parsed.problem]);
    else if ("problem" in destination) problem(DESTINATION_PROBLEM[destination.problem]);
    else if (note.length > LONGEST_NOTE) problem("the note is longer than 1,000 characters");
    // Guessing here could open a link again that was blocked.
    else if (state !== "active" && state !== "deleted" && state !== "blocked")
      problem(`the state "${state}" is not known`);
    else if (pass !== "utm" && pass !== "all") problem(`"${pass}" is not known in the column "pass"`);
    else if (seen.has(parsed.name))
      problem(`line ${seen.get(parsed.name)} has this name already; capital letters do not count`);
    else {
      seen.set(parsed.name, line);
      const owner = latest.get(owners.get(parsed.name) ?? "");
      if (!owner) result.good.push({ name: parsed.name, url: destination.url, note, state, pass });
      else if (owner.name === parsed.name && owner.url === destination.url) result.known.push(parsed.name);
      else problem("another link has or once had this name");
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

/** A list of objects, or Ginnel's own backup, whose links are taken as they were last. */
function fromJson(text: string): Row[] {
  const content = JSON.parse(text.replace(/^\uFEFF/, "")) as unknown;
  const { links, changes } = content as { links?: unknown; changes?: { link_id: string; version: number }[] };
  const list = Array.isArray(changes)
    ? [...Map.groupBy(changes, (change) => change.link_id).values()].map((all) =>
        all.reduce((last, change) => (change.version > last.version ? change : last)),
      )
    : (links ?? content);
  if (!Array.isArray(list) || list.some((one) => typeof one !== "object" || one === null)) {
    throw new Error("This JSON file has no list of links.");
  }
  const objects = list as Record<string, unknown>[];
  const headers = [...new Set(objects.flatMap((one) => Object.keys(one)))];
  const cell = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value) : "");
  // A JSON file has no useful lines, so the position in the list is given instead.
  return [
    { line: 0, cells: headers },
    ...objects.map((one, index) => ({ line: index + 1, cells: headers.map((key) => cell(one[key])) })),
  ];
}

/** Every link as it is now, with its clicks. The first five columns are enough to import it again. */
export function linksToCsv({ changes, clicks }: Backup): string {
  const count = new Map<string, number>();
  for (const click of clicks) {
    if (click.kind === "person") count.set(click.link_id, (count.get(click.link_id) ?? 0) + click.count);
  }
  const links = [...Map.groupBy(changes, (change) => change.link_id)].map(([id, all]) => {
    const sorted = all.toSorted((a, b) => a.version - b.version);
    return { id, first: sorted[0]!, last: sorted.at(-1)! };
  });
  return toCsv([
    ["name", "url", "note", "state", "pass", "clicks", "created_at", "changed_at"],
    ...links
      .toSorted((a, b) => (a.last.name < b.last.name ? -1 : 1))
      .map(({ id, first, last }) => [
        last.name,
        last.url,
        last.note,
        last.state,
        last.pass,
        count.get(id) ?? 0,
        first.changed_at,
        last.changed_at,
      ]),
  ]);
}

/** Every counter, with the link's name today and the name that was visited. */
export function clicksToCsv({ changes, clicks }: Backup): string {
  const latest = new Map<string, Backup["changes"][number]>();
  for (const change of changes) {
    if (change.version > (latest.get(change.link_id)?.version ?? 0)) latest.set(change.link_id, change);
  }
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
