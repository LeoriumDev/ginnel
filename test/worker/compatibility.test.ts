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

/** How 0.1 and 0.2 alike count a click. */
const CLICK = `INSERT INTO clicks (link_id, day, name, via, kind, source, country, device, count)
       SELECT id, ?2, ?3, ?4, ?5,
              CASE WHEN ?6 = '' OR EXISTS (SELECT 1 FROM sources WHERE name = ?6) THEN ?6 ELSE '?' END,
              ?7, ?8, 1
       FROM links WHERE id = ?1
         AND (?9 IS NULL OR COALESCE((SELECT count FROM requests WHERE day = ?9), 0) < ?10)
       ON CONFLICT DO UPDATE SET count = count + 1`;

/** How 0.3 counts a click. */
const CLICK_03 = `INSERT INTO clicks (link_id, day, name, via, kind, source, country, device, count)
       SELECT id, ?2, ?3, ?4, ?5,
              CASE WHEN ?6 = '' OR EXISTS (SELECT 1 FROM sources WHERE name = ?6) THEN ?6 ELSE '?' END,
              ?7, ?8, 1
       FROM links WHERE id = ?1 AND (?9 IS NULL OR (SELECT COALESCE(sum(count), 0) FROM requests WHERE day IN (?9, 'details ' || ?9)) < ?10)
       ON CONFLICT DO UPDATE SET count = count + 1`;

/** What 0.3 writes together with the click if the level is "Full". */
const DETAILS_03 = `
  INSERT INTO details (link_id, day, counts)
  SELECT id, ?2, json_object(?3, 1, ?4, 1, ?5, 1, ?6, 1)
  FROM links WHERE id = ?1 AND (?7 IS NULL OR (SELECT COALESCE(sum(count), 0) FROM requests WHERE day IN (?7, 'details ' || ?7)) < ?8)
  ON CONFLICT DO UPDATE SET counts = json_set(counts,
    '$."' || ?3 || '"', COALESCE(json_extract(counts, '$."' || ?3 || '"'), 0) + 1, '$."' || ?4 || '"', COALESCE(json_extract(counts, '$."' || ?4 || '"'), 0) + 1, '$."' || ?5 || '"', COALESCE(json_extract(counts, '$."' || ?5 || '"'), 0) + 1,
    '$."' || CASE WHEN ?6 = 'site:' OR length(counts) < 3000 OR json_extract(counts, '$."' || ?6 || '"') > 0
                 THEN ?6 ELSE 'site:?' END || '"', COALESCE(json_extract(counts, '$."' || CASE WHEN ?6 = 'site:' OR length(counts) < 3000 OR json_extract(counts, '$."' || ?6 || '"') > 0
                 THEN ?6 ELSE 'site:?' END || '"'), 0) + 1)`;

/** How many migrations each release had, and an edit and a click of the link "arch" exactly as its program wrote them. */
const RELEASES: Record<string, { migrations: number; edit: string; click: string; details?: string }> = {
  "0.1": { migrations: 1, edit: EDIT, click: CLICK },
  "0.2": { migrations: 3, edit: EDIT, click: CLICK },
  "0.3": { migrations: 4, edit: EDIT, click: CLICK_03, details: DETAILS_03 },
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
  const read = async (table: string) => (await env.DB.prepare(`SELECT * FROM ${table}`).all()).results;
  const kept = ["changes", "links", "names", "clicks"];
  const before = await Promise.all(kept.map(read));
  await applyD1Migrations(env.DB, env.MIGRATIONS);
  expect(await Promise.all(kept.map(read))).toStrictEqual(before);

  expect(await answers()).toStrictEqual(addresses);
  expect((await open("/_/health")).status).toBe(200);
  // After a rollback the old program works with the new database.
  await env.DB.prepare("INSERT INTO collections SELECT id, 'Summer' FROM links WHERE name = 'arch'").run();
  await env.DB.prepare(old.edit).run();
  const click = [
    "00000001-0000-4000-8000-000000000000",
    "2026-12-30",
    "arch",
    "link",
    "person",
    "discord",
    "TW",
    "phone",
  ];
  for (let i = 0; i < 2; i++) {
    await env.DB.prepare(old.click)
      .bind(...click, "2026-12-30", 80_000)
      .run();
    if (old.details === undefined) continue;
    await env.DB.prepare(old.details)
      .bind(click[0], "2026-12-30", "hour:14", "system:ios", "browser:app", "site:a.example", "2026-12-30", 80_000)
      .run();
  }
  const counted = env.DB.prepare("SELECT count FROM clicks WHERE day = '2026-12-30'");
  expect(await counted.all()).toMatchObject({ results: [{ count: 2 }] });
  const details = await env.DB.prepare("SELECT counts FROM details WHERE day = '2026-12-30'").all<{ counts: string }>();
  expect(details.results.map(({ counts }) => JSON.parse(counts) as unknown)).toStrictEqual(
    old.details === undefined ? [] : [{ "hour:14": 2, "system:ios": 2, "browser:app": 2, "site:a.example": 2 }],
  );
  const collection = env.DB.prepare(
    "SELECT collections.name FROM collections JOIN links ON id = link_id WHERE links.name = 'arch'",
  );
  expect(await collection.first("name")).toBe("Summer");
  expect((await open("/arch")).headers.get("location")).toBe("https://example.com/edited");
});

test("an update of 0.2 collects nothing new, also when links are opened after it", async () => {
  await newDatabase(env.MIGRATIONS.slice(0, 3));
  await run(databases["../compatibility/database-0.2.sql"]!);
  await applyD1Migrations(env.DB, env.MIGRATIONS);
  await answers();
  const count = (table: string) => env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first("n");
  expect(await count("clicks WHERE day > '2026-12-03'")).toBeGreaterThan(0);
  expect([await count("details"), await count("qr_design")]).toStrictEqual([0, 0]);
  const settings = await env.DB.prepare(
    "SELECT key, value FROM settings WHERE key IN ('statistics', 'details', 'language') ORDER BY key",
  ).all();
  expect(settings.results).toStrictEqual([
    { key: "details", value: "off" },
    { key: "language", value: "auto" },
    { key: "statistics", value: "basic" },
  ]);
});

describe.each(Object.entries(backups))("%s", (_file, content) => {
  test("can still be restored, and every address answers as it always did", async () => {
    const backup = Backup.parse(content.default);
    await run(toSql(backup));

    const saved = await env.DB.prepare("SELECT * FROM changes ORDER BY link_id, version").all();
    expect(saved.results).toStrictEqual(backup.changes);
    const details = await env.DB.prepare("SELECT * FROM details ORDER BY link_id, day").all();
    expect(details.results).toStrictEqual(backup.details);
    expect((await env.DB.prepare("SELECT * FROM qr_design").all()).results).toStrictEqual(backup.qr_design);

    // Only now, because opening the addresses counts them.
    expect(await answers()).toStrictEqual(addresses);
    const link = await row(backup.changes[0]!.link_id);
    expect(await (await adminGet(`/links/${link.id}?range=all`)).text()).toMatch(
      backup.settings["language"] === "zh-TW" ? /<strong>\d+<\/strong> 次點擊/ : /<strong>\d+<\/strong> clicks/,
    );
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
