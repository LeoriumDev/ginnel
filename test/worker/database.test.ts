import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vitest";
import * as fc from "fast-check";
import { type Backup, LEFT_OUT, MISMATCHES, TABLES, rowsWritten, toSql } from "../../src/backup/format.ts";
import { FOR_LINKS } from "../../src/complete.ts";
import { parseName } from "../../src/links/name.ts";
import { LOOKUP } from "../../src/redirect/visit.ts";
import { create, edit, row } from "../support/site.ts";

// These statements go around the program on purpose: the database itself must refuse them.

const id = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;

function change(
  verb: string,
  link: number,
  version: number,
  changeId: number,
  previous: number | null,
  fields: Record<string, string> = {},
) {
  const { name = "arch", url = "https://a.example/", state = "active", pass = "utm" } = fields;
  return `${verb} INTO changes (link_id, version, id, previous_id, name, url, note, state, pass, changed_by, changed_at) VALUES ('${id(link)}', ${version}, '${id(changeId)}', ${previous === null ? "NULL" : `'${id(previous)}'`},
    '${name}', '${url}', '', '${state}', '${pass}', 'me', '2026-12-24T00:00:00.000Z')`;
}

const everything = async () =>
  Promise.all(
    ["changes", "links", "names"].map(async (table) => (await env.DB.prepare(`SELECT * FROM ${table}`).all()).results),
  );

beforeEach(async () => {
  for (const sql of [
    change("INSERT", 1, 1, 101, null),
    change("INSERT", 1, 2, 102, 101, { name: "food" }),
    change("INSERT", 1, 3, 103, 102),
    change("INSERT", 2, 1, 201, null, { name: "menu" }),
  ])
    await env.DB.prepare(sql).run();
});

describe("the database refuses", () => {
  const inserts: Record<string, (verb: string) => string> = {
    "an edit based on an old version": (verb) => change(verb, 1, 4, 104, 101),
    "an edit based on nothing": (verb) => change(verb, 1, 4, 104, null),
    "a skipped version": (verb) => change(verb, 1, 9, 104, 103),
    "replacing the first version": (verb) => change(verb, 1, 1, 104, null, { url: "https://evil.example/" }),
    "replacing the latest version": (verb) => change(verb, 1, 3, 104, 102, { url: "https://evil.example/" }),
    "a change ID used before": (verb) => change(verb, 3, 1, 101, null, { name: "new" }),
    "a second link with a current name": (verb) => change(verb, 3, 1, 301, null, { name: "menu" }),
    "a second link with an old name": (verb) => change(verb, 3, 1, 301, null, { name: "food" }),
    "a rename to another link's name": (verb) => change(verb, 1, 4, 104, 103, { name: "menu" }),
    "an unknown state": (verb) => change(verb, 1, 4, 104, 103, { state: "odd" }),
    "an unknown pass rule": (verb) => change(verb, 1, 4, 104, 103, { pass: "odd" }),
    "capital letters": (verb) => change(verb, 1, 4, 104, 103, { name: "Arch" }),
    "an empty name": (verb) => change(verb, 3, 1, 301, null, { name: "" }),
    "a link ID the program could not read back": (verb) =>
      change(verb, 3, 1, 301, null, { name: "new" }).replace(id(3), "x".repeat(36)),
    "a change ID the program could not read back": (verb) =>
      change(verb, 3, 1, 301, null, { name: "new" }).replace(id(301), id(301).replaceAll("0", "A")),
    ...Object.fromEntries(
      ["q", "q/arch", "cdn-cgi/x", "-a", "a-", "a/-b", "a-/b", "a//b", "/a", "a/"].map((name) => [
        `the name ${name}`,
        (verb: string) => change(verb, 1, 4, 104, 103, { name }),
      ]),
    ),
    "a name with a hidden end": (verb) => change(verb, 1, 4, 104, 103).replace("'arch'", "'arch' || char(0) || 'x'"),
    "an address with a hidden end": (verb) =>
      change(verb, 1, 4, 104, 103).replace("example/'", "example/' || char(0) || 'x'"),
    "an address with a line break": (verb) => change(verb, 1, 4, 104, 103, { url: "https://a.example/\nx" }),
    "an address without a site": (verb) => change(verb, 1, 4, 104, 103, { url: "relative/path" }),
    "a date that does not exist": (verb) => change(verb, 1, 4, 104, 103).replace("2026-12-24T", "2026-02-31T"),
    "a far too long address": (verb) => change(verb, 1, 4, 104, 103, { url: "https://a.example/" + "x".repeat(4100) }),
    "a link written directly": (verb) =>
      `${verb} INTO links (id, version, change_id, name, url, note, state, pass, created_at, changed_at) SELECT id, version, change_id, name, 'https://evil.example/', note, state, pass, created_at, changed_at FROM links WHERE id = '${id(1)}'`,
    "a link without history": (verb) =>
      `${verb} INTO links (id, version, change_id, name, url, note, state, pass, created_at, changed_at) SELECT '${id(9)}', 1, change_id, name, url, note, state, pass, created_at, changed_at FROM links WHERE id = '${id(1)}'`,
    "a name moved to another link": (verb) => `${verb} INTO names (name, link_id) VALUES ('menu', '${id(1)}')`,
    "a name without history": (verb) => `${verb} INTO names (name, link_id) VALUES ('new', '${id(1)}')`,
  };
  test.each(Object.entries(inserts))("%s", async (_, sql) => {
    const before = await everything();
    await expect(env.DB.prepare(sql("INSERT")).run()).rejects.toThrow("ginnel:");
    expect(await everything()).toStrictEqual(before);
  });

  test("the same with the other ways to insert", async () => {
    const before = await everything();
    for (const [what, sql] of Object.entries(inserts)) {
      for (const verb of ["INSERT OR REPLACE", "INSERT OR IGNORE", "INSERT OR FAIL"])
        await expect(env.DB.prepare(sql(verb)).run(), `${what} (${verb})`).rejects.toThrow("ginnel:");
    }
    expect(await everything()).toStrictEqual(before);
  });

  test.each([
    "UPDATE links SET url = 'https://evil.example/'",
    "UPDATE links SET url = 'https://evil.example/', version = version + 1",
    "UPDATE OR REPLACE links SET name = 'menu'",
    "UPDATE OR IGNORE links SET state = 'blocked'",
    "UPDATE links SET created_at = '2000-01-01T00:00:00.000Z'",
    "UPDATE changes SET changed_by = 'someone'",
    "UPDATE OR IGNORE changes SET url = 'https://evil.example/'",
    `UPDATE names SET link_id = '${id(2)}'`,
    "DELETE FROM links",
    "DELETE FROM names",
    "DELETE FROM changes",
  ])("%s", async (sql) => {
    const before = await everything();
    await expect(env.DB.prepare(sql).run()).rejects.toThrow("ginnel:");
    expect(await everything()).toStrictEqual(before);
  });
});

test("the database refuses counts that a click cannot add to, and a QR design that is no design", async () => {
  const insert = (table: string, ...values: (string | number | null)[]) =>
    env.DB.prepare(`INSERT OR IGNORE INTO ${table} VALUES (${values.map((_, i) => `?${i + 1}`).join()})`)
      .bind(...values)
      .run()
      .then(
        ({ meta }) => meta.changes,
        () => 0,
      );
  for (const counts of ["", "[]", '"x"', "1", "{", "{a:1}"])
    expect(await insert("details", id(1), "2026-12-24", counts), counts).toBe(0);
  expect(await insert("details", id(9), "2026-12-24", "{}"), "an unknown link").toBe(0);
  expect(await insert("details", id(1), "2026-12-24", '{"hour:09":1}')).toBe(1);

  for (const [key, ...design] of [
    [2, "#000000", "#ffffff", null],
    [1, "#00000", "#ffffff", null],
    [1, "0000000", "#ffffff", null],
    [1, "#00000G", "#ffffff", null],
    [1, "#000000", "#FFFFFF", null],
    [1, "#000000", "#ffffff", ""],
    [1, "#000000", "#ffffff", 'a"b'],
    [1, "#000000", "#ffffff", "A".repeat(89_340)],
  ] as const)
    expect(await insert("qr_design", key, ...design), JSON.stringify(design).slice(0, 60)).toBe(0);
  expect(await insert("qr_design", 1, "#000000", "#ffffff", null)).toBe(1);
});

test("the program knows every rule of the database", async () => {
  const { results } = await env.DB.prepare(
    "SELECT type || ' ' || name AS part FROM sqlite_master WHERE type = 'trigger' OR (type = 'table' AND name IN ('changes', 'links', 'names'))",
  ).all<{ part: string }>();
  expect(results.map(({ part }) => part).toSorted()).toStrictEqual(FOR_LINKS.toSorted());
});

test("every table is either in a backup or left out on purpose", async () => {
  const { results } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('_cf_METADATA', '_cf_KV', 'd1_migrations', 'sqlite_sequence')",
  ).all<{ name: string }>();
  expect(results.map((table) => table.name).toSorted()).toStrictEqual([...Object.keys(TABLES), ...LEFT_OUT].toSorted());
  for (const [table, { columns }] of Object.entries(TABLES)) {
    const info = await env.DB.prepare(`SELECT name FROM pragma_table_info('${table}')`).all<{ name: string }>();
    expect(info.results.map((column) => column.name)).toStrictEqual([...columns]);
  }
});

test("the rules hold even when ordinary checks are turned off", async () => {
  const run = (sql: string) =>
    env.DB.batch([env.DB.prepare("PRAGMA ignore_check_constraints = ON"), env.DB.prepare(sql)]);
  const before = await everything();
  await expect(run(change("INSERT", 1, 0, 104, null))).rejects.toThrow("ginnel:value");
  await expect(run(change("INSERT", 1, 4, 104, 103).replace("'me'", "''"))).rejects.toThrow("ginnel:value");
  expect(await everything()).toStrictEqual(before);
});

test("the database and the program allow the same names", async () => {
  const text = fc.stringMatching(/^[aq/-]{1,6}$/);
  for (const [i, name] of (await fc.sample(text, { numRuns: 200 })).entries()) {
    const parsed = parseName(name);
    const allowed = "name" in parsed && parsed.name === name;
    const outcome = await env.DB.prepare(change("INSERT", 9000 + i, 1, 9000 + i, null, { name }))
      .run()
      .then(() => "", String);
    expect(outcome.includes("ginnel:name"), name).toBe(!allowed);
  }
});

test("checking a restored link reads as many rows as it has names, not their square", async () => {
  const names = 200;
  await env.DB.batch(
    Array.from({ length: names }, (_, i) =>
      env.DB.prepare(change("INSERT", 800, i + 1, 9001 + i, i === 0 ? null : 9000 + i, { name: `n${i}` })),
    ),
  );
  const { meta, results } = await env.DB.prepare(`SELECT ${MISMATCHES} AS wrong`).all();
  expect(results).toStrictEqual([{ wrong: 0 }]);
  expect(meta.rows_read).toBeLessThan(names * 20);
});

test("opening a link reads a fixed number of rows, however many links there are", async () => {
  const link = await create("wanted");
  await edit(link, { name: "wanted-2" });
  await env.DB.batch(
    Array.from({ length: 300 }, (_, i) =>
      env.DB.prepare(change("INSERT", 1000 + i, 1, 5000 + i, null, { name: `n${i}` })),
    ),
  );
  const plan = await env.DB.prepare(`EXPLAIN QUERY PLAN ${LOOKUP}`).bind("wanted").all<{ detail: string }>();
  expect(plan.results.map((step) => step.detail).filter((step) => step.includes("SCAN"))).toStrictEqual([]);
  const { meta } = await env.DB.prepare(LOOKUP).bind("wanted").all();
  expect(meta.rows_read).toBeLessThan(10);
  expect(String(plan.results.map((step) => step.detail))).toContain("SEARCH n USING PRIMARY KEY");
  expect((await row(link.id)).name).toBe("wanted-2");
});

test("a restore writes about as many rows as was announced, never clearly more", async () => {
  const newId = () => crypto.randomUUID();
  const changes = [newId(), newId(), newId()].flatMap((link_id, index) => {
    const [first, second] = [newId(), newId()];
    const common = { link_id, note: "", state: "active", pass: "utm", changed_by: "me" } as const;
    const shared = {
      ...common,
      name: `n${index}`,
      url: "https://example.com/",
      changed_at: "2026-12-24T00:00:00.000Z",
    };
    return [
      { ...shared, version: 1, id: first, previous_id: null },
      { ...shared, version: 2, id: second, previous_id: first, name: `new-${index}` },
    ];
  });
  const click = { via: "link", kind: "person", source: "", country: "TW", device: "phone", count: 1 };
  const links = [...new Set(changes.map((one) => one.link_id))];
  const backup: Backup = {
    format: "ginnel-backup",
    version: 1,
    created_at: "2026-12-24T00:00:00.000Z",
    settings: {},
    sources: ["discord"],
    collections: links.map((link_id) => ({ link_id, name: "Summer" })),
    changes,
    clicks: changes.map(({ link_id, name }) => Object.assign({ link_id, name, day: "2026-12-24" }, click)),
    details: links.flatMap((link_id) =>
      Array.from({ length: 9 }, (_, i) => ({ link_id, day: `2026-12-0${i + 1}`, counts: '{"hour:09":1}' })),
    ),
    // The longest image there can be, which still has to fit into one statement.
    qr_design: [{ id: 1, dark: "#000000", light: "#ffffff", image: "iVBORw0KGgo".padEnd(89_336, "A") }],
  };
  let written = 0;
  for (const line of toSql(backup)
    .split("\n")
    .filter((sql) => /^INSERT (?:OR \w+ )?INTO (?!restore_check)/.test(sql)))
    written += (await env.DB.prepare(line).run()).meta.rows_written;
  expect(await env.DB.prepare("SELECT * FROM qr_design").first()).toStrictEqual(backup.qr_design[0]);
  const announced = rowsWritten(backup);
  expect(written).toBeGreaterThan(20);
  expect(announced).toBeGreaterThanOrEqual(written * 0.9);
  expect(announced).toBeLessThanOrEqual(written * 1.5);
});
