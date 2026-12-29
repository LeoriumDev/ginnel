import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs, promisify } from "node:util";
import { ALL_COMPLETE } from "../src/complete.ts";
import { BACKUP_VERSION, Backup, MISMATCHES, TABLES } from "../src/backup/format.ts";

const run = promisify(execFile);
const ROWS_PER_READ = 5000;
/** One row can hold about 3,000 letters, and one answer should not get too long. */
const DETAILS_PER_READ = 500;

/** Options shared by the backup commands. They use the same wrangler.jsonc and login as a deployment. */
export function readOptions(): { files: string[]; local: boolean; config: string; paid: boolean } {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      local: { type: "boolean", default: false },
      config: { type: "string", default: "wrangler.jsonc" },
      paid: { type: "boolean", default: false },
    },
  });
  return { files: positionals, ...values };
}

export type Target = { local: boolean; config: string };

async function wrangler(target: Target, args: string[]): Promise<string> {
  const place = target.local ? "--local" : "--remote";
  try {
    const { stdout } = await run(
      process.execPath,
      [
        "node_modules/wrangler/bin/wrangler.js",
        "d1",
        "execute",
        "DB",
        place,
        "--config",
        target.config,
        "--json",
        "--yes",
        ...args,
      ],
      { maxBuffer: 1 << 30 },
    );
    return stdout;
  } catch (error) {
    const { stdout = "", stderr = "" } = error as { stdout?: string; stderr?: string };
    throw new Error(`The database command failed.\n${stdout}\n${stderr}`.trim(), { cause: error });
  }
}

async function query(target: Target, sql: string): Promise<Record<string, unknown>[]> {
  const [answer] = JSON.parse(await wrangler(target, ["--command", sql])) as { results: Record<string, unknown>[] }[];
  if (!answer) throw new Error("The database gave no answer.");
  return answer.results;
}

/** Runs SQL of any length, which only fits into a file. */
export async function runSql(target: Target, sql: string): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "ginnel-"));
  try {
    await writeFile(join(folder, "run.sql"), sql, { mode: 0o600 });
    await wrangler(target, ["--file", join(folder, "run.sql")]);
  } finally {
    await rm(folder, { recursive: true });
  }
}

/** Reads everything worth keeping and checks it, so a broken backup is noticed today and not in a year. */
export async function readBackup(target: Target): Promise<Backup> {
  const settings = await query(target, "SELECT key, value FROM settings");
  const schema = Number(settings.find((row) => row["key"] === "schema")?.["value"]);
  return Backup.parse({
    format: "ginnel-backup",
    version: BACKUP_VERSION,
    created_at: new Date().toISOString(),
    // "schema" belongs to the database, not to its content.
    settings: Object.fromEntries(
      settings.filter((row) => row["key"] !== "schema").map((row) => [String(row["key"]), row["value"]]),
    ),
    // Settings and counts can be a moment older than the links.
    // Clicks are read before changes, so every counted link is already part of the changes.
    clicks: await readTable(target, "clicks"),
    // An update makes a backup before it adds this table and the next ones.
    details: schema < 4 ? [] : await readTable(target, "details"),
    qr_design: schema < 4 ? [] : await readTable(target, "qr_design"),
    // Before the changes as well, for the same reason.
    collections: schema < 3 ? [] : await readTable(target, "collections"),
    changes: await readChanges(target),
    sources: (await readTable(target, "sources")).map((row) => row["name"]),
  });
}

/** Reads the history as it was at one moment, although it takes several questions. */
export async function readChanges(target: Target): Promise<Record<string, unknown>[]> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const rows = await readTable(target, "changes");
    // Rows are only ever added. If there are no more than were read, none was added in between.
    const [now] = await query(target, "SELECT count(*) AS count FROM changes");
    if (now?.["count"] === rows.length) return rows;
  }
  throw new Error("Links were changed during every attempt to read them. Nothing was saved. Try again later.");
}

/** Whether no table and no rule is missing. */
export async function isComplete(target: Target): Promise<boolean> {
  const [row] = await query(target, `SELECT ${ALL_COMPLETE} AS complete`);
  return row?.["complete"] === 1;
}

export async function countMismatches(target: Target): Promise<number> {
  const [row] = await query(target, `SELECT ${MISMATCHES} AS wrong`);
  return Number(row?.["wrong"]);
}

/** How many changes someone saved at one moment. */
export async function countSaved(target: Target, by: string, at: string): Promise<number> {
  const where = `changed_at = ${literal(at)} AND changed_by = ${literal(by)}`;
  const [row] = await query(target, `SELECT count(*) AS saved FROM changes WHERE ${where}`);
  return Number(row?.["saved"]);
}

export async function readTable(target: Target, table: keyof typeof TABLES): Promise<Record<string, unknown>[]> {
  const { columns, order } = TABLES[table];
  const step = table === "details" ? DETAILS_PER_READ : ROWS_PER_READ;
  const rows: Record<string, unknown>[] = [];
  for (;;) {
    // Continues after the last row read. OFFSET would skip or repeat rows when new ones arrive meanwhile.
    const last = rows.at(-1);
    const keys = order.split(", ");
    const after = last ? `WHERE (${order}) > (${keys.map((key) => literal(last[key])).join(", ")})` : "";
    const next = await query(
      target,
      `SELECT ${columns.join(", ")} FROM ${table} ${after} ORDER BY ${order} LIMIT ${step}`,
    );
    rows.push(...next);
    if (next.length < step) return rows;
  }
}

function literal(value: unknown): string {
  return typeof value === "number" ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
}

export async function readBackupFile(path: string | undefined): Promise<Backup> {
  if (path === undefined) throw new Error("Name the backup file, for example: backups/ginnel-2026-12-24.json");
  return Backup.parse(JSON.parse(await readFile(path, "utf8")));
}

/** Free plan's daily limit of written rows, less the clicks of the same day. */
export function checkRows(rows: number, target: Target, paid: boolean): void {
  console.log(`This writes about ${rows} rows.`);
  if (rows > 50_000 && !target.local && !paid) {
    throw new Error(
      "Cloudflare's free plan allows 100,000 a day for the whole account. Beyond that, every link stops until midnight UTC. " +
        "Nothing was changed. If your account has the paid plan, add --paid.",
    );
  }
}

/** The name of a new file in backups/, from the moment its content was read. */
export const fileName = (moment: string, ending: string): string =>
  `backups/ginnel-${moment.replaceAll(":", "-").slice(0, 19)}${ending}`;

/** "wx" refuses to replace an older file. Only you can read it, because it holds your notes. */
export async function save(file: string, text: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text, { flag: "wx", mode: 0o600 });
}

/** Signs in a file could clear the terminal or turn words around, and so hide what a person is asked to confirm. */
export const visible = (text: string): string => text.replaceAll(/[\p{Cc}\p{Bidi_Control}]/gu, "\uFFFD");

/** Shows a problem as one readable message instead of a stack trace. */
export async function main(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message.split("\n").map(visible).join("\n"));
    process.exitCode = 1;
  }
}
