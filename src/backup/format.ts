import * as z from "zod";
import { ID } from "../links/id.ts";
import { parseName } from "../links/name.ts";
import { LONGEST_NOTE, LONGEST_URL, VALUES, sameValues } from "../links/values.ts";

/** Every version of Ginnel must read the files of all earlier versions. Raise this only for a new layout. */
export const BACKUP_VERSION = 1;

const Change = z.strictObject({
  link_id: z.string().regex(ID),
  version: z.int().min(1),
  id: z.string().regex(ID),
  previous_id: z.string().regex(ID).nullable(),
  // A name in any other form could open another link, or none.
  name: z.string().refine((value) => {
    const result = parseName(value);
    return "name" in result && result.name === value;
  }, "is not a name a link can have"),
  url: z
    .string()
    .regex(/^https?:\/\/[!-~]+$/)
    .max(LONGEST_URL),
  note: z.string().max(LONGEST_NOTE),
  state: z.enum(["active", "deleted", "blocked"]),
  pass: z.enum(["utm", "all"]),
  changed_by: z.string().min(1),
  changed_at: z.iso.datetime(),
});

const Click = z.strictObject({
  link_id: z.string().regex(ID),
  day: z.iso.date(),
  name: z.string(),
  via: z.string(),
  kind: z.string(),
  source: z.string(),
  country: z.string(),
  device: z.string(),
  count: z.int().min(1),
});

const Collection = z.strictObject({ link_id: z.string().regex(ID), name: z.string().min(1).max(50) });

/** The keys that details can have. New systems and browsers fit without a change here. */
const DETAIL = /^(?:hour:(?:[01]\d|2[0-3])|(?:system|browser|site):(?:[a-z0-9.-]{0,60}|\?))$/;
const Counts = z.record(z.string().regex(DETAIL), z.int().min(1));

const Detail = z.strictObject({
  link_id: z.string().regex(ID),
  day: z.iso.date(),
  // Later clicks add to this text with SQL, which does nothing at all if it has another form.
  counts: z.string().refine((text) => {
    try {
      return JSON.stringify(Counts.parse(JSON.parse(text))) === text;
    } catch {
      return false;
    }
  }, "is not a list of counts"),
});

const Color = z.string().regex(/^#[0-9a-f]{6}$/);

/** These values are written into SVG, so nothing else may be in them. */
const QrDesign = z.strictObject({
  id: z.literal(1),
  dark: Color,
  light: Color,
  // Every PNG starts with these letters. See migrations/ for the longest text.
  image: z.base64().startsWith("iVBORw0KGgo").max(89_336).nullable(),
});

/** "links" and "names" are missing on purpose: the database rebuilds both from the changes. */
export const Backup = z.strictObject({
  format: z.literal("ginnel-backup"),
  version: z.literal(BACKUP_VERSION),
  created_at: z.iso.datetime(),
  settings: z.record(z.string(), z.string()),
  sources: z.array(z.string()),
  changes: z.array(Change),
  // Missing in files from 0.1.
  collections: z.array(Collection).default([]),
  clicks: z.array(Click),
  // Missing in files from 0.1 and 0.2.
  details: z.array(Detail).default([]),
  qr_design: z.array(QrDesign).max(1).default([]),
});
export type Backup = z.infer<typeof Backup>;

/** Tables that hold data worth keeping, with their columns and a stable order. */
export const TABLES = {
  sources: { columns: ["name"], order: "name" },
  changes: { columns: Object.keys(Change.shape), order: "link_id, version" },
  collections: { columns: Object.keys(Collection.shape), order: "link_id" },
  clicks: { columns: Object.keys(Click.shape), order: "link_id, day, name, via, kind, source, country, device" },
  details: { columns: Object.keys(Detail.shape), order: "link_id, day" },
  qr_design: { columns: Object.keys(QrDesign.shape), order: "id" },
} as const;

/** Tables a backup leaves out, each for a reason. A test fails if a new table is in neither list. */
export const LEFT_OUT = ["links", "names", "requests", "settings"] as const;

/** SQL that counts links and names that do not match the history. The triggers keep this at zero. */
export const MISMATCHES = `(
  (SELECT count(*) FROM changes c
    WHERE NOT EXISTS (SELECT 1 FROM names n WHERE n.name = c.name AND n.link_id = c.link_id))
  + (SELECT count(*) FROM changes c
    WHERE NOT EXISTS (SELECT 1 FROM changes d WHERE d.link_id = c.link_id AND d.version = c.version + 1)
      AND NOT EXISTS (SELECT 1 FROM links l WHERE l.id = c.link_id AND l.change_id = c.id
        AND l.version = c.version AND ${VALUES.map((key) => `l.${key} = c.${key}`).join(" AND ")}))
  + (SELECT count(*) FROM (SELECT name, link_id FROM names EXCEPT SELECT name, link_id FROM changes))
  + (SELECT count(*) FROM links l WHERE NOT EXISTS (SELECT 1 FROM changes c WHERE c.link_id = l.id)))`;

/** Writes a backup as SQL for an empty database. */
export function toSql(backup: Backup): string {
  const lines = [
    // Stops the whole file if the database already has links. "RAISE" is only allowed inside triggers.
    "CREATE TABLE restore_check (empty INTEGER NOT NULL CHECK (empty = 1));",
    "INSERT INTO restore_check SELECT NOT EXISTS (SELECT 1 FROM changes);",
    "DROP TABLE restore_check;",
    ...Object.entries(backup.settings).map(
      ([key, value]) =>
        `INSERT INTO settings (key, value) VALUES (${quote(key)}, ${quote(value)}) ON CONFLICT DO UPDATE SET value = excluded.value;`,
    ),
    ...backup.sources.map((name) => `INSERT OR IGNORE INTO sources (name) VALUES (${quote(name)});`),
    // The triggers accept a change only after the one before it, and the file may have been edited by hand.
    ...insert(
      "changes",
      backup.changes.toSorted((a, b) => a.version - b.version),
    ),
    ...insert("collections", backup.collections),
    ...insert("clicks", backup.clicks),
    ...insert("details", backup.details),
    // An empty database can already have a design. The one in the file wins.
    ...insert("qr_design", backup.qr_design).map((sql) => sql.replace("INSERT", "INSERT OR REPLACE")),
  ];
  return lines.join("\n") + "\n";
}

/** Writes new links as SQL. The triggers refuse every name that another link has or had. */
export const newLinksToSql = ({ changes, collections }: Pick<Backup, "changes" | "collections">): string =>
  [...insert("changes", changes), ...insert("collections", collections)].join("\n") + "\n";

function insert(
  table: Exclude<keyof typeof TABLES, "sources">,
  rows: readonly Record<string, string | number | null>[],
): string[] {
  const { columns } = TABLES[table];
  return rows.map(
    (row) =>
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map((column) => quote(row[column] ?? null)).join(", ")});`,
  );
}

function quote(value: string | number | null): string {
  if (value === null) return "NULL";
  if (typeof value === "number") return String(value);
  // Tools split files at line breaks and semicolons, some even inside a value, and Wrangler refuses the words "BEGIN TRANSACTION". Such values are encoded.
  return /[;\p{Cc}]|BEGIN TRANSACTION/iu.test(value)
    ? `CAST(X'${Buffer.from(value, "utf8").toString("hex")}' AS TEXT)`
    : `'${value.replaceAll("'", "''")}'`;
}

/** About how many rows a restore writes. Changes and collections also write to their indexes, and a change to its link. */
export function rowsWritten(backup: Pick<Backup, keyof typeof TABLES>): number {
  const { changes, collections, clicks, sources, details, qr_design } = backup;
  return (
    changes.length * 8 + collections.length * 2 + clicks.length + sources.length + details.length + qr_design.length
  );
}

export interface Difference {
  name: string;
  what: "missing now" | "different now" | "new";
  before: string;
  now: string;
}

/** Compares every link in two backups: how it works, all its names, and whether its history is complete. */
export function compare(before: Backup, now: Backup): Difference[] {
  const [old, current] = [byLink(before), byLink(now)];
  const differences: Difference[] = [];
  // A file from before collections has none, which says nothing about them.
  const collections = [before, now].map(
    (backup) => new Map(before.collections.length > 0 ? backup.collections.map((one) => [one.link_id, one.name]) : []),
  );
  for (const [id, changes] of old) {
    const others = current.get(id);
    const name = changes.at(-1)?.name ?? "";
    const known = new Map(others?.map((change) => [change.id, JSON.stringify(change)]));
    const lost = changes.filter((change) => !known.has(change.id)).length;
    const places = collections.map((names) => names.get(id));
    const [place, placeNow] = places.map((one) =>
      places[0] === places[1]
        ? ""
        : one === undefined
          ? ", in no collection"
          : `, in the collection ${JSON.stringify(one)}`,
    );
    const altered = changes.filter((change) => known.has(change.id) && known.get(change.id) !== JSON.stringify(change));
    if (!others) differences.push({ name, what: "missing now", before: describe(changes), now: "" });
    else if (lost > 0 || altered.length > 0 || !same(changes, others) || place !== placeNow) {
      const history =
        (lost > 0 ? `, without ${lost} of its earlier changes` : "") +
        (altered.length > 0 && describe(changes) === describe(others)
          ? `, with ${altered.length} of its changes altered`
          : "");
      differences.push({
        name,
        what: "different now",
        before: describe(changes) + place,
        now: describe(others) + placeNow + history,
      });
    }
  }
  for (const [id, changes] of current) {
    if (!old.has(id))
      differences.push({ name: changes.at(-1)?.name ?? "", what: "new", before: "", now: describe(changes) });
  }
  return differences;
}

type Changes = Backup["changes"];

function byLink(backup: Backup): Map<string, Changes> {
  const links = Map.groupBy(backup.changes, (change) => change.link_id);
  return new Map([...links].map(([id, changes]) => [id, changes.toSorted((a, b) => a.version - b.version)]));
}

/** Also true for a value that describe() does not mention, because sameValues() knows every one. */
function same(a: Changes, b: Changes): boolean {
  const [lastA, lastB] = [a.at(-1), b.at(-1)];
  return lastA !== undefined && lastB !== undefined && sameValues(lastA, lastB) && describe(a) === describe(b);
}

function describe(changes: Changes): string {
  const last = changes.at(-1);
  if (!last) return "";
  const oldNames = [...new Set(changes.map((change) => change.name))].filter((name) => name !== last.name).toSorted();
  return [
    last.state,
    `/${last.name}`,
    last.url,
    ...(oldNames.length > 0 ? [`also /${oldNames.join(" and /")}`] : []),
    ...(last.pass === "all" ? ["passes everything on"] : []),
    ...(last.note === "" ? [] : [`note ${JSON.stringify(last.note)}`]),
  ].join(", ");
}
