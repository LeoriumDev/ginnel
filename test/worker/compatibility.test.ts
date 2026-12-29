import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, test } from "vitest";
import { Backup, toSql } from "../../src/backup/format.ts";
import { SCHEMA } from "../../src/health.ts";
import addresses from "../compatibility/addresses.json";
import { newDatabase } from "../support/database.ts";
import { adminGet, open, row } from "../support/site.ts";

// Printed codes and old backup files cannot be changed any more. Lines and files in
// test/compatibility/ may be added, but never edited or removed. See COMPATIBILITY.md.
const backups = import.meta.glob<{ default: unknown }>("../compatibility/backup-*.json", { eager: true });

const databases = import.meta.glob<string>("../compatibility/database-*.sql", {
  eager: true,
  query: "?raw",
  import: "default",
});

/** Written by 0.1 and 0.2 alike. */
const EDIT = `INSERT INTO changes (link_id, version, id, previous_id, name, url, note, state, pass, changed_by, changed_at)
      SELECT id, version + 1, '000001ff-0000-4000-8000-000000000000', change_id, name, 'https://example.com/edited', note,
             state, pass, 'owner@example.com', '2026-12-24T00:00:00.000Z' FROM links WHERE name = 'arch'`;

/** How many migrations each release had, and an edit of the link "arch" exactly as its program wrote it. */
const RELEASES: Record<string, { migrations: number; edit: string }> = {
  "0.1": { migrations: 1, edit: EDIT },
  "0.2": { migrations: 3, edit: EDIT },
};

const run = (sql: string) =>
  env.DB.batch(
    sql
      .split(/;\n/)
      .filter((statement) => statement.trim() !== "")
      .map((statement) => env.DB.prepare(statement)),
  );
const answers = () =>
  Promise.all(
    addresses.map(async ([path]) => {
      const response = await open(String(path));
      return [path, response.status, response.headers.get("location")];
    }),
  );

test("every release left a backup file and a database here", () => {
  const files = Object.keys(RELEASES);
  expect(Object.keys(backups)).toStrictEqual(files.map((release) => `../compatibility/backup-${release}.json`));
  expect(Object.keys(databases)).toStrictEqual(files.map((release) => `../compatibility/database-${release}.sql`));
});

test("the program, the migrations and the database agree on the version", async () => {
  expect(env.MIGRATIONS).toHaveLength(SCHEMA);
  expect(await env.DB.prepare("SELECT value FROM settings WHERE key = 'schema'").first("value")).toBe(String(SCHEMA));
});

// A migration can succeed on an empty database and still fail on one with links in it.
test.each(Object.entries(RELEASES))("a database of %s can be updated and then rolled back", async (release, old) => {
  await newDatabase(env.MIGRATIONS.slice(0, old.migrations));
  await run(databases[`../compatibility/database-${release}.sql`]!);
  await applyD1Migrations(env.DB, env.MIGRATIONS);

  expect(await answers()).toStrictEqual(addresses);
  expect((await open("/_/health")).status).toBe(200);
  // After a rollback the old program works with the new database.
  await env.DB.prepare("INSERT INTO collections SELECT id, 'Summer' FROM links WHERE name = 'arch'").run();
  await env.DB.prepare(old.edit).run();
  const kept = env.DB.prepare(
    "SELECT collections.name FROM collections JOIN links ON id = link_id WHERE links.name = 'arch'",
  );
  expect(await kept.first("name")).toBe("Summer");
  expect((await open("/arch")).headers.get("location")).toBe("https://example.com/edited");
});

describe.each(Object.entries(backups))("%s", (_file, content) => {
  test("can still be restored, and every address answers as it always did", async () => {
    const backup = Backup.parse(content.default);
    await run(toSql(backup));
    expect(await answers()).toStrictEqual(addresses);

    const saved = await env.DB.prepare("SELECT * FROM changes ORDER BY link_id, version").all();
    expect(saved.results).toStrictEqual(backup.changes);
    const link = await row(backup.changes[0]!.link_id);
    expect(await (await adminGet(`/links/${link.id}?range=all`)).text()).toMatch(/<strong>\d+<\/strong> clicks/);
  });
});

test("the numbers of an old backup still mean the same", async () => {
  const backup = Backup.parse(backups["../compatibility/backup-0.1.json"]?.default);
  await run(toSql(backup));
  const { readStatistics } = await import("../../src/clicks/store.ts");
  const numbers = await readStatistics(env.DB, backup.clicks[0]!.link_id, { from: undefined, today: "2026-12-02" });
  expect(numbers.clicks).toBe(48);
  expect(numbers.sources).toStrictEqual([
    { value: "discord", clicks: 40 },
    { value: "", clicks: 7 },
    { value: "?", clicks: 1 },
  ]);
  expect(numbers.countries).toStrictEqual([
    { value: "TW", clicks: 47 },
    { value: "JP", clicks: 1 },
  ]);
  expect(numbers.vias).toStrictEqual([
    { value: "link", clicks: 41 },
    { value: "qr", clicks: 7 },
  ]);
  expect(numbers.others).toStrictEqual([{ value: "bot", clicks: 2 }]);
});
