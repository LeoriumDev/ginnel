import { execFile } from "node:child_process";
import { mkdir, readdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import * as fc from "fast-check";
import { afterAll, describe, expect, test } from "vitest";
import { Backup, compare, toSql } from "../../src/backup/format.ts";

/** The start of every PNG, and nothing else. */
const PNG = "iVBORw0KGgoAAAANSUhEUgAA";

const files = (await readdir("migrations")).toSorted();
const migrations = await Promise.all(files.map((file) => readFile(join("migrations", file), "utf8")));
const oldFiles = (await readdir("test/compatibility")).filter((name) => name.startsWith("backup-"));
const id = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;

function sample(notes: string[], renamed = false): Backup {
  const change = (link: number, version: number, note: string, url = `https://example.com/${link}`) => ({
    link_id: id(link),
    version,
    id: id(link * 100 + version),
    previous_id: version === 1 ? null : id(link * 100 + version - 1),
    name: renamed && version > 1 ? `new-${link}` : `n${link}`,
    url,
    note,
    state: "active" as const,
    pass: "utm" as const,
    changed_by: "me",
    changed_at: "2026-12-24T00:00:00.000Z",
  });
  return {
    format: "ginnel-backup",
    version: 1,
    created_at: "2026-12-24T00:00:00.000Z",
    settings: {
      statistics: "off",
      time_zone: "Asia/Taipei",
      random_length: "8",
      plan: "paid",
      search_engines: "show",
      details: "on",
      language: "zh-TW",
    },
    sources: ["discord", "youtube"],
    changes: notes.flatMap((note, index) => [change(index + 1, 1, note), change(index + 1, 2, "")]),
    collections: [{ link_id: id(1), name: "Summer; 夏" }],
    clicks: notes.map((_, index) => ({
      link_id: id(index + 1),
      day: "2026-12-24",
      name: `n${index + 1}`,
      via: "link",
      kind: "person",
      source: "",
      country: "TW",
      device: "phone",
      count: 3,
    })),
    details: notes.map((_, index) => ({
      link_id: id(index + 1),
      day: "2026-12-24",
      counts: '{"hour:09":3,"system:ios":3,"browser:in-app":3,"site:youtube.com":1,"site:":1,"site:?":1}',
    })),
    qr_design: [{ id: 1, dark: "#0b3d2e", light: "#ffffff", image: PNG }],
  };
}

function empty(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  for (const migration of migrations) db.exec(migration);
  return db;
}

describe("restoring", () => {
  test("keeps every character of a note", async () => {
    const note = fc.oneof(
      fc.string({ unit: "binary", maxLength: 60 }),
      fc.constantFrom(
        "a'b",
        "';\nDROP TABLE links;--",
        "line\r\nline",
        "中文 🏠",
        "\0x",
        "use BEGIN TRANSACTION; then COMMIT; ok",
        "?1",
      ),
    );
    await fc.assert(
      fc.property(fc.array(note, { minLength: 1, maxLength: 4 }), (notes) => {
        const backup = sample(notes);
        const db = empty();
        db.exec(toSql(backup));
        const saved = db.prepare("SELECT hex(note) AS note FROM changes WHERE version = 1 ORDER BY link_id").all() as {
          note: string;
        }[];
        expect(saved.map((row) => Buffer.from(row.note, "hex").toString("utf8"))).toStrictEqual(notes);
        expect({ ...db.prepare("SELECT count(*) AS n FROM links").get() }).toStrictEqual({ n: notes.length });
        db.close();
      }),
    );
  });

  test("changes nothing in a database that already has links", () => {
    const db = empty();
    db.exec(toSql(sample(["mine"])));
    const before = db.prepare("SELECT * FROM changes").all();
    // D1 runs a file as one transaction, which SQLite needs to be told.
    expect(() => db.exec(`BEGIN; ${toSql(sample(["other", "second"]))} COMMIT;`)).toThrow("CHECK");
    db.exec("ROLLBACK");
    expect(db.prepare("SELECT * FROM changes").all()).toStrictEqual(before);
  });

  test("accepts the changes in any order", () => {
    const backup = sample(["a", "b"], true);
    const db = empty();
    db.exec(toSql({ ...backup, changes: backup.changes.toReversed() }));
    const links = db.prepare("SELECT name, version FROM links ORDER BY name").all();
    expect(links.map(({ name, version }) => ({ name, version }))).toStrictEqual([
      { name: "new-1", version: 2 },
      { name: "new-2", version: 2 },
    ]);
  });

  test("replaces a QR design that is there already", () => {
    const db = empty();
    db.exec("INSERT INTO qr_design VALUES (1, '#000000', '#ffffff', NULL)");
    db.exec(toSql(sample(["a"])));
    expect({ ...db.prepare("SELECT dark, image FROM qr_design").get() }).toStrictEqual({ dark: "#0b3d2e", image: PNG });
  });

  test("refuses a file whose history was damaged", () => {
    const backup = sample(["a"]);
    backup.changes[1]!.previous_id = id(999);
    expect(() => empty().exec(toSql(backup))).toThrow("ginnel:stale");
  });
});

test("a damaged or foreign file is refused before anything is written", () => {
  const good = sample(["a"]);
  expect(Backup.safeParse(good).success).toBe(true);
  for (const bad of [
    null,
    [],
    {},
    { ...good, format: "other" },
    { ...good, version: 2 },
    { ...good, changes: undefined },
    { ...good, extra: 1 },
    { ...good, settings: { statistics: 1 } },
    { ...good, changes: [{ ...good.changes[0], version: "1; DROP TABLE links" }] },
    { ...good, changes: [{ ...good.changes[0], name: "q/arch" }] },
    { ...good, changes: [{ ...good.changes[0], url: "relative/path" }] },
    { ...good, clicks: [{ ...good.clicks[0], count: 0 }] },
  ]) {
    expect(Backup.safeParse(bad).success).toBe(false);
  }
});

test("a backup from before collections, details and QR designs can still be read", () => {
  const { collections, details, qr_design, ...old } = sample(["a"]);
  expect([collections, details, qr_design].map((rows) => rows.length)).toStrictEqual([1, 1, 1]);
  expect(Backup.parse(old)).toMatchObject({ collections: [], details: [], qr_design: [] });
});

describe("a backup file is refused", () => {
  const good = sample(["a"]);
  test.each([
    "",
    "[]",
    '"x"',
    "null",
    '{"hour:09":0}',
    '{"hour:09":-1}',
    '{"hour:09":1.5}',
    '{"hour:09":"1"}',
    '{"hour:09":1,"hour:09":2}',
    '{ "hour:09":1}',
    '{"hour:9":1}',
    '{"hour:24":1}',
    '{"visitors":1}',
    '{"site:<b>":1}',
    '{"site:Example.com":1}',
    `{"site:${"a".repeat(61)}":1}`,
    '{"__proto__":1}',
  ])("with the counts %s", (counts) => {
    expect(Backup.safeParse({ ...good, details: [{ ...good.details[0], counts }] }).success).toBe(false);
  });

  test.each([
    { dark: "#FFFFFF" },
    { dark: "#fff" },
    { dark: "black" },
    { light: "#ffffff\n" },
    { light: '#fff"/><x' },
    { image: "" },
    { image: `data:image/png;base64,${PNG}` },
    { image: `${PNG}"/>` },
    { image: `${PNG}A` },
    { image: "PHN2Zy8+" },
    { image: PNG + "A".repeat(89_336) },
    { id: 2 },
  ])("with the QR design %j", (wrong) => {
    expect(Backup.safeParse({ ...good, qr_design: [{ ...good.qr_design[0], ...wrong }] }).success).toBe(false);
  });

  test("with two QR designs", () => {
    expect(Backup.safeParse({ ...good, qr_design: [...good.qr_design, ...good.qr_design] }).success).toBe(false);
  });
});

test("the comparison names missing, changed and new links", () => {
  const [old, now] = [sample(["a", "b"]), sample(["a", "b", "c"], true)];
  now.changes = now.changes.filter((change) => change.link_id !== id(2));
  expect(compare(old, now).map(({ name, what }) => [name, what])).toStrictEqual([
    ["n1", "different now"],
    ["n2", "missing now"],
    ["new-3", "new"],
  ]);
  expect(compare(old, structuredClone(old))).toStrictEqual([]);

  // Going back in time also loses names, although the link itself looks the same as before.
  const change = old.changes[0]!;
  const menu = (version: number, name: string) => ({ ...change, version, id: id(version), name });
  const full = { ...old, changes: [menu(1, "menu"), menu(2, "summer"), menu(3, "menu")] };
  const [difference] = compare(full, { ...full, changes: full.changes.slice(0, 1) });
  expect(difference?.what).toBe("different now");
  expect(difference?.before).toContain("active, /menu, https://example.com/1, also /summer");
  expect(difference?.now).toContain("without 2 of its earlier changes");

  expect(compare(full, { ...full, changes: full.changes.slice(0, 2) })[0]?.now).toContain("without 1 of");

  // A file or database that was edited by hand can differ in an old change only.
  const [first, ...rest] = full.changes;
  const altered = { ...full, changes: [{ ...first!, url: "https://example.com/other" }, ...rest] };
  expect(compare(full, altered)).toHaveLength(1);
  expect(compare(full, altered)[0]?.now).toContain("with 1 of its changes altered");

  // A link that lost its collection. A file from 0.1 has none, which says nothing.
  const collected = { ...old, collections: [{ link_id: change.link_id, name: "Summer" }] };
  const [lost, ...others] = compare(collected, { ...old, collections: [] });
  expect(lost?.before).toMatch(/^active, \/n1, .*, in the collection "Summer"$/);
  expect(lost?.now).toMatch(/, in no collection$/);
  expect(others).toStrictEqual([]);
  expect(compare({ ...old, collections: [] }, collected)).toStrictEqual([]);

  const passing = { ...old, changes: [{ ...change, note: 'a "b"', pass: "all" as const }] };
  const plain = { ...old, changes: [{ ...change, note: "" }] };
  expect(compare(plain, passing)).toStrictEqual([
    {
      name: "n1",
      what: "different now",
      before: "active, /n1, https://example.com/1",
      now: 'active, /n1, https://example.com/1, passes everything on, note "a \\"b\\""',
    },
  ]);
});

describe("the commands", () => {
  const run = promisify(execFile);
  const folders: string[] = [];
  afterAll(async () => {
    for (const folder of folders) await rm(folder, { recursive: true });
  });

  /** A project folder of its own, so nothing touches the database of "npm run dev". */
  async function project(): Promise<(...args: string[]) => Promise<string>> {
    const folder = await mkdtemp(join(tmpdir(), "ginnel-test-"));
    folders.push(folder);
    await writeFile(
      join(folder, "wrangler.json"),
      JSON.stringify({
        name: "x",
        compatibility_date: "2026-12-01",
        d1_databases: [
          { binding: "DB", database_name: "x", database_id: "x", migrations_dir: join(process.cwd(), "migrations") },
        ],
      }),
    );
    const config = ["--config", join(folder, "wrangler.json")];
    await run(process.execPath, [
      "node_modules/wrangler/bin/wrangler.js",
      "d1",
      "migrations",
      "apply",
      "DB",
      "--local",
      ...config,
    ]);
    return async (script, ...args) => {
      if (script === "sql") {
        const wrangler = [
          "node_modules/wrangler/bin/wrangler.js",
          "d1",
          "execute",
          "DB",
          "--local",
          "--command",
          ...args,
        ];
        return (await run(process.execPath, [...wrangler, ...config])).stdout;
      }
      return (await run(process.execPath, [`scripts/${script}.ts`, ...args, "--local", ...config])).stdout;
    };
  }

  test("links are imported next to others, once, and can be exported", async () => {
    const [run2, folder] = [await project(), await mkdtemp(join(tmpdir(), "ginnel-files-"))];
    folders.push(folder);
    const file = join(folder, "links.csv");
    await writeFile(
      file,
      "slug,url,comments\none,https://example.com/1,it's; 中文\na_b\x1b[2J\u202E,https://example.com/\n",
    );
    const first = await run2("import", file, "--yes");
    // Nothing in the file reaches the terminal as a command to it.
    expect(first).toContain("Line 3: a_b\uFFFD[2J\uFFFD: a name can only have");
    expect(first).toContain("Added and checked 1 links.");

    await writeFile(
      file,
      "slug,url,folder\none,https://example.com/1\ntwo,https://example.com/2,Summer\none/more,example.com\n",
    );
    const second = await run2("import", file, "--yes");
    expect(second).toContain("1 links are here already.");
    expect(second).toContain("Added and checked 2 links.");
    // Without an answer, nothing is saved.
    await writeFile(file, "slug,url\nthree,https://example.com/3\n");
    await expect(run2("import", file)).rejects.toThrow("Run it in a terminal");

    await run2("sql", "DROP TRIGGER changes_apply_first");
    await expect(run2("import", file, "--yes")).rejects.toThrow("not complete");

    await run2("sql", `INSERT INTO details SELECT id, '2026-12-24', '{"hour:09":3}' FROM links WHERE name = 'two'`);
    const [links, clicks, details] = /Saved (\S+), (\S+) and (\S+)\. /.exec(await run2("export"))!.slice(1);
    folders.push(links!, clicks!, details!);
    expect(await readFile(details!, "utf8")).toContain("\r\n2026-12-24,two,hour,09,3\r\n");
    const rows = (await readFile(links!, "utf8")).split("\r\n");
    expect(rows[3]?.split(",")[5]).toBe("Summer");
    expect(rows.slice(1).map((row) => row.split(",").slice(0, 3))).toStrictEqual([
      ["one", "https://example.com/1", "it's; 中文"].map((cell) => (cell.includes(";") ? `"${cell}"` : cell)),
      ["one/more", "https://example.com/", ""],
      ["two", "https://example.com/2", ""],
      [""],
    ]);
  }, 180_000);

  // Also after an update that stopped before the database was changed: the next try runs the new program on the old one.
  test.each([
    ["0.1", "DROP TABLE collections; UPDATE settings SET value = '1' WHERE key = 'schema'"],
    ["0.2", "UPDATE settings SET value = '3' WHERE key = 'schema'"],
  ])(
    "a database of %s that is not updated yet can be saved",
    async (_release, back) => {
      const [run2, folder] = [await project(), await mkdtemp(join(tmpdir(), "ginnel-files-"))];
      folders.push(folder);
      await run2("sql", `DROP TABLE details; DROP TABLE qr_design; ${back}`);
      await run2("backup", join(folder, "old.json"));
      expect(JSON.parse(await readFile(join(folder, "old.json"), "utf8"))).toMatchObject({
        changes: [],
        collections: [],
        details: [],
        qr_design: [],
      });
    },
    180_000,
  );

  test("a restore that does not match its file says so", async () => {
    const [run2, folder] = [await project(), await mkdtemp(join(tmpdir(), "ginnel-files-"))];
    folders.push(folder);
    const file = join(folder, "twice.json");
    await writeFile(file, JSON.stringify({ ...sample(["x"]), sources: ["discord", "discord"] }));
    await expect(run2("restore", file)).rejects.toThrow("differs from the backup");
  }, 180_000);

  test.each([
    "DROP TRIGGER names_keep_delete",
    "DROP TABLE requests",
    "CREATE TRIGGER lose AFTER INSERT ON details BEGIN DELETE FROM details; END",
  ])(
    "a restore after %s says so",
    async (damage) => {
      const [run2, folder] = [await project(), await mkdtemp(join(tmpdir(), "ginnel-files-"))];
      folders.push(folder);
      await writeFile(join(folder, "one.json"), JSON.stringify(sample(["x"])));
      await run2("sql", damage);
      await expect(run2("restore", join(folder, "one.json"))).rejects.toThrow("Do not use this database");
    },
    180_000,
  );

  test.each(oldFiles)(
    "%s restores through the real command, and later damage is noticed",
    async (file) => {
      const run2 = await project();
      const path = join("test/compatibility", file);
      expect(await run2("restore", path)).toContain("Restored and checked");
      expect(await run2("compare", path)).toContain("Every link is the same.");
      await run2("sql", "DROP TRIGGER names_keep_delete; DELETE FROM names WHERE name = 'archbook'");
      await expect(run2("compare", path)).rejects.toThrow("1 names or links do not match");
    },
    180_000,
  );

  test("a file with its rows in another order restores as well, also after a source and a QR design were added", async () => {
    const [run2, folder] = [await project(), await mkdtemp(join(tmpdir(), "ginnel-files-"))];
    folders.push(folder);
    const backup = JSON.parse(await readFile("test/compatibility/backup-0.1.json", "utf8")) as Backup;
    const path = join(folder, "reversed.json");
    const [changes, clicks] = [backup.changes.toReversed(), backup.clicks.toReversed()];
    await writeFile(path, JSON.stringify({ ...backup, changes, clicks }));
    await run2(
      "sql",
      "INSERT INTO sources (name) VALUES ('added-before'); INSERT INTO qr_design VALUES (1, '#000000', '#ffffff', NULL)",
    );
    expect(await run2("restore", path)).toContain("Restored and checked");
  }, 180_000);

  /** A folder whose Wrangler is a stand-in: it reads a database file with Node, then runs some code. Starts quickly. */
  async function standIn(fill: string, after = ""): Promise<string> {
    const folder = await mkdtemp(join(tmpdir(), "ginnel-stand-in-"));
    folders.push(folder);
    const data = join(folder, "data.sqlite");
    const db = new DatabaseSync(data);
    for (const migration of migrations) db.exec(migration);
    db.exec(fill);
    db.close();
    await mkdir(join(folder, "node_modules/wrangler/bin"), { recursive: true });
    await writeFile(
      join(folder, "node_modules/wrangler/bin/wrangler.js"),
      `const { DatabaseSync } = require("node:sqlite");
       const db = new DatabaseSync(${JSON.stringify(data)});
       const sql = process.argv[process.argv.indexOf("--command") + 1];
       console.log(JSON.stringify([{ results: db.prepare(sql).all() }]));
       ${after}`,
    );
    return folder;
  }

  test("a backup has every day of the details, which are read in small steps", async () => {
    const backup = sample(["a"]);
    const detail = backup.details[0]!;
    for (let i = 1; i <= 1000; i++)
      backup.details.push({ ...detail, day: new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10) });
    const folder = await standIn(toSql(backup));
    await run(process.execPath, [join(process.cwd(), "scripts/backup.ts"), "backup.json"], { cwd: folder });
    const saved = JSON.parse(await readFile(join(folder, "backup.json"), "utf8")) as Backup;
    expect(saved.details).toStrictEqual(backup.details);
  }, 60_000);

  test("a backup made while links are created and clicked can still be restored", async () => {
    // After most answers, someone creates a link and someone else clicks it.
    const folder = await standIn(
      "",
      `const known = db.prepare("SELECT count(*) AS n FROM links").get().n;
       if (known < 3 || (sql.includes("count(*)") && known < 6)) {
         const id = crypto.randomUUID();
         db.prepare("INSERT INTO changes (link_id, version, id, name, url, note, state, pass, changed_by, changed_at) VALUES (?, 1, ?, ?, 'https://example.com/', '', 'active', 'utm', 'me', '2026-12-24T00:00:00.000Z')").run(id, crypto.randomUUID(), "n" + known);
         db.prepare("INSERT INTO clicks VALUES (?, '2026-12-24', ?, 'link', 'person', '', 'TW', 'phone', 1)").run(id, "n" + known);
         db.prepare("INSERT INTO details VALUES (?, '2026-12-24', '{}')").run(id);
       }`,
    );
    const file = join(folder, "backup.json");
    await run(process.execPath, [join(process.cwd(), "scripts/backup.ts"), file], { cwd: folder });
    const backup = Backup.parse(JSON.parse(await readFile(file, "utf8")));
    const links = backup.changes.map((change) => change.link_id);
    expect(links.length).toBeGreaterThan(2);
    for (const counted of [backup.clicks, backup.details]) {
      expect(counted.length).toBeGreaterThan(0);
      expect(counted.filter((one) => !links.includes(one.link_id))).toStrictEqual([]);
    }
    expect(() => empty().exec(toSql(backup))).not.toThrow();
  }, 180_000);

  test("a restored database gives the same backup again", async () => {
    const [first, folder] = [await project(), await mkdtemp(join(tmpdir(), "ginnel-files-"))];
    folders.push(folder);
    const [original, again] = [join(folder, "original.json"), join(folder, "again.json")];
    const backup = sample(
      ["it's", "中文\nsecond line", "BEGIN TRANSACTION; COMMIT;", "BEGIN TRANSACTION explained"],
      true,
    );
    // More rows than one question to the database returns.
    const click = backup.clicks[0]!;
    for (let i = 0; i < 5100; i++)
      backup.clicks.push({ ...click, day: "2026-12-25", source: `s${String(i).padStart(5, "0")}` });
    backup.clicks.sort((a, b) => (a.link_id + a.day + a.source < b.link_id + b.day + b.source ? -1 : 1));
    await writeFile(original, JSON.stringify(backup));
    expect(await first("restore", original)).toContain("Restored and checked 8 changes and 5104 click counts");
    await first("backup", again);
    expect({ ...JSON.parse(await readFile(again, "utf8")), created_at: "" }).toStrictEqual({
      ...backup,
      created_at: "",
    });
    expect(await first("compare", original)).toContain("Every link is the same");
    const without = join(folder, "without.json");
    const others = <T extends { link_id: string }>(rows: T[]) => rows.filter((row) => row.link_id !== id(1));
    await writeFile(
      without,
      JSON.stringify({
        ...backup,
        changes: others(backup.changes),
        clicks: others(backup.clicks),
        details: others(backup.details),
      }),
    );
    expect(await first("compare", without)).toMatch(/^\/new-1: new\n {2}now: /);
    await expect(first("restore", original)).rejects.toThrow("already has links");

    await expect(first("backup", again)).rejects.toThrow("EEXIST");
  }, 180_000);
});
