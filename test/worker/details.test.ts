import { env } from "cloudflare:workers";
import * as fc from "fast-check";
import { beforeEach, describe, expect, test } from "vitest";
import { Backup } from "../../src/backup/format.ts";
import { type Click, countClick, readDetails } from "../../src/clicks/store.ts";
import { visit } from "../../src/redirect/visit.ts";
import { countRequest, requestsToday, rowsWrittenToday } from "../../src/usage.ts";
import { newDatabase } from "../support/database.ts";
import { withFault } from "../support/faults.ts";
import { GO, type Options, PHONE, create, open, setState } from "../support/site.ts";

const set = (key: string, value: string) =>
  env.DB.prepare("UPDATE settings SET value = ?2 WHERE key = ?1").bind(key, value).run();
/** The usual patience of the tests is short, and a visit that a slow computer answers with 503 is not counted. */
const PATIENT: Options = { world: { patience: 10_000 } };
const at = (time: string): Options => ({ world: { ...PATIENT.world, now: () => new Date(time) } });
const NOW = new Date("2026-12-24T12:00:00Z");
const ALWAYS = { from: "0000-00-00", to: "9999-99-99" };

const details = async () => {
  const { results } = await env.DB.prepare("SELECT link_id, day, counts FROM details ORDER BY link_id, day").all<{
    link_id: string;
    day: string;
    counts: string;
  }>();
  // Whatever counting writes must be accepted again when a backup is restored.
  expect(Backup.shape.details.safeParse(results).error).toBeUndefined();
  return results.map(({ link_id, day, counts }) => ({
    link_id,
    day,
    counts: JSON.parse(counts) as Record<string, number>,
  }));
};
const clicks = async () => (await env.DB.prepare("SELECT sum(count) AS n FROM clicks").first<number>("n")) ?? 0;

const click = (linkId: string, more: Partial<Click> = {}): Click => ({
  linkId,
  day: "2026-12-24",
  name: "arch",
  via: "link",
  kind: "person",
  source: "",
  country: "TW",
  device: "phone",
  details: { hour: "14", system: "ios", browser: "safari", site: "example.com" },
  countedUntil: { day: "2026-12-24", rows: 80_000 },
  ...more,
});

/** Adds up what Cloudflare reports as written and read. */
function metered(db: D1Database) {
  const rows = { written: 0, read: 0 };
  const add = (result: D1Result) => {
    rows.written += result.meta.rows_written;
    rows.read += result.meta.rows_read;
    return result;
  };
  const inside = new WeakMap<object, D1PreparedStatement>();
  const wrap = (statement: D1PreparedStatement): D1PreparedStatement => {
    const wrapped = {
      bind: (...values: unknown[]) => wrap(statement.bind(...values)),
      run: async () => add(await statement.run()),
    } as unknown as D1PreparedStatement;
    inside.set(wrapped, statement);
    return wrapped;
  };
  const meter = {
    prepare: (sql: string) => wrap(db.prepare(sql)),
    batch: async (statements: object[]) =>
      (await db.batch(statements.map((statement) => inside.get(statement)!))).map(add),
  } as unknown as D1Database;
  return { db: meter, rows };
}

describe("with details", () => {
  beforeEach(() => set("details", "on"));

  test("each click of a person adds one to its hour, system, browser and site", async () => {
    const { id } = await create("arch");
    await set("time_zone", "Asia/Taipei");
    await open("/arch", { referer: "https://www.youtube.com/watch?v=1" }, at("2026-12-24T06:00:00Z"));
    await open("/arch", {}, at("2026-12-24T06:59:59Z"));
    await open("/arch", { referer: `${GO}/other`, "user-agent": "Mozilla/5.0 (Windows NT 10.0) Firefox/146.0" });
    await open("/arch", { referer: "https://192.0.2.1/" }, at("2026-12-24T16:00:00Z"));
    expect(await details()).toStrictEqual([
      {
        link_id: id,
        day: "2026-12-24",
        counts: {
          "hour:14": 2,
          "hour:20": 1,
          "system:ios": 2,
          "system:windows": 1,
          "browser:safari": 2,
          "browser:firefox": 1,
          "site:youtube.com": 1,
          "site:": 2,
        },
      },
      {
        link_id: id,
        day: "2026-12-25",
        counts: { "hour:00": 1, "system:ios": 1, "browser:safari": 1, "site:?": 1 },
      },
    ]);
  });

  test("only people have details, and only on a link that answers", async () => {
    await create("arch");
    await setState(await create("bad"), "blocked");
    await open("/arch", { "user-agent": "Discordbot/2.0" });
    await open("/arch", { "user-agent": "curl/8.7.1" });
    await open("/arch", { "sec-purpose": "prefetch" });
    await open("/bad");
    await open("/never");
    expect(await clicks()).toBe(3);
    expect(await details()).toStrictEqual([]);
  });

  test("when summer time starts one hour stays empty, and when it ends one collects two", async () => {
    const { id } = await create("arch");
    await set("time_zone", "Europe/Berlin");
    for (const day of ["2026-03-29", "2026-10-25"])
      for (let hour = 0; hour < 4; hour++) await open("/arch", {}, at(`${day}T0${hour}:30:00Z`));
    const hours = async (day: string) =>
      (await readDetails(env.DB, id, { from: day, to: day })).hours.shares.slice(0, 6).map((share) => share.clicks);
    expect(await hours("2026-03-29")).toStrictEqual([0, 1, 0, 1, 1, 1]);
    expect(await hours("2026-10-25")).toStrictEqual([0, 0, 2, 1, 1, 0]);
  });

  test("no address, browser text or page of a visitor is in any column of any table", async () => {
    await create("arch");
    const secrets = [
      "198.51.100.7",
      "2001:db8:1:2::3",
      "Pixel 9 Secret",
      "private-page",
      "someone",
      "15E148",
      "zh-Hant",
    ];
    for (const address of secrets.slice(0, 2)) {
      for (const referer of [
        `https://${address.includes(":") ? `[${address}]` : address}/`,
        "https://blog.example/private-page?someone=1#someone",
        "https://someone:someone@blog.example/",
      ])
        await open(`/arch?tag=${encodeURIComponent(address)}&someone=1`, {
          "cf-connecting-ip": address,
          "x-forwarded-for": address,
          "x-real-ip": address,
          cookie: "id=someone",
          "accept-language": "zh-Hant",
          referer,
          "user-agent": `${PHONE} (Pixel 9 Secret)`,
        });
    }
    expect(await clicks()).toBe(6);
    expect((await details())[0]?.counts).toMatchObject({ "site:blog.example": 2, "site:?": 4 });
    const { results: tables } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\'",
    ).all<{ name: string }>();
    expect(tables.map((table) => table.name)).toContain("details");
    for (const { name } of tables) {
      const all = JSON.stringify((await env.DB.prepare(`SELECT * FROM ${name}`).all()).results).toLowerCase();
      for (const secret of secrets) expect(all, name).not.toContain(secret.toLowerCase());
    }
  });

  test("5,000 invented sites cannot make a day's row long, and all of them are counted", async () => {
    const { id } = await create("arch");
    const base = click(id).details!;
    const from = (site: string) => countClick(env.DB, click(id, { details: { ...base, site } }));
    await from("youtube.com");
    for (let start = 0; start < 5000; start += 100)
      await Promise.all(
        Array.from({ length: 100 }, (_, i) => from(`${"x".repeat(40)}${start + i}.example`.slice(0, 60))),
      );
    // Known sites and visits without one still count as what they are.
    await from("youtube.com");
    await from("");
    const length = (await env.DB.prepare("SELECT length(counts) AS n FROM details").first<number>("n")) ?? 0;
    expect(length).toBeGreaterThan(2900);
    expect(length).toBeLessThan(3200);
    const { sites, hours } = await readDetails(env.DB, id, ALWAYS);
    expect([sites.total, hours.total]).toStrictEqual([5003, 5003]);
    expect(sites.shares[0]?.value).toBe("?");
    expect(sites.shares[1]).toStrictEqual({ value: "youtube.com", clicks: 2 });
    expect(sites.shares).toContainEqual({ value: "", clicks: 1 });
  }, 120_000);

  test("visits that overlap are all counted", async () => {
    const { id } = await create("arch");
    await Promise.all(Array.from({ length: 200 }, () => open("/arch", {}, PATIENT)));
    const { hours, systems, browsers, sites } = await readDetails(env.DB, id, ALWAYS);
    expect([await clicks(), hours.total, systems.total, browsers.total, sites.total]).toStrictEqual(
      Array.from({ length: 5 }, () => 200),
    );
  });
});

test("any visits give the same numbers as a simple model", async () => {
  const agents: Record<string, [string, string] | undefined> = {
    [PHONE]: ["ios", "safari"],
    "Mozilla/5.0 (Windows NT 10.0) Chrome/143.0.0.0 Safari/537.36 Edg/143.0": ["windows", "edge"],
    "Mozilla/5.0 (Linux; Android 15) Chrome/143.0.0.0 Mobile Safari/537.36": ["android", "chrome"],
    "curl/8.7.1": undefined,
  };
  const sites = { "": "", "https://www.a.example/x": "a.example", "https://b.example/": "b.example", nonsense: "?" };
  const visits = fc.array(
    fc.record({
      link: fc.constantFrom("one", "two"),
      // Two days, in a time zone where the second one starts at 16:00.
      minute: fc.nat(2879),
      agent: fc.constantFrom(...Object.keys(agents)),
      referer: fc.constantFrom(...Object.keys(sites)),
      details: fc.boolean(),
    }),
    { minLength: 1, maxLength: 25, size: "max" },
  );
  await fc.assert(
    fc.property(visits, async (all) => {
      await newDatabase();
      const ids = { one: (await create("one")).id, two: (await create("two")).id };
      await set("time_zone", "Asia/Taipei");
      const model = new Map<string, Record<string, number>>();
      for (const one of all) {
        const time = Date.parse("2026-12-24T00:00:00Z") + one.minute * 60_000;
        await set("details", one.details ? "on" : "off");
        const response = await open(
          `/${one.link}`,
          { "user-agent": one.agent, ...(one.referer === "" ? {} : { referer: one.referer }) },
          at(new Date(time).toISOString()),
        );
        expect(response.status).toBe(302);
        const known = agents[one.agent];
        if (!known || !one.details) continue;
        const local = new Date(time + 8 * 3_600_000).toISOString();
        const key = `${ids[one.link]} ${local.slice(0, 10)}`;
        const counts = model.get(key) ?? {};
        model.set(key, counts);
        const site = sites[one.referer as keyof typeof sites];
        for (const part of [`hour:${local.slice(11, 13)}`, `system:${known[0]}`, `browser:${known[1]}`, `site:${site}`])
          counts[part] = (counts[part] ?? 0) + 1;
      }
      expect(new Map((await details()).map((row) => [`${row.link_id} ${row.day}`, row.counts]))).toStrictEqual(model);
      expect(await clicks()).toBe(all.length);
    }),
    { numRuns: 15 },
  );
}, 120_000);

describe("written rows", () => {
  test("a click writes one row, or two with details", async () => {
    const { id } = await create("arch");
    const cost = async (one: Click) => {
      const { db, rows } = metered(env.DB);
      await countClick(db, one);
      return rows;
    };
    for (const what of ["first", "second"]) {
      expect((await cost(click(id, { details: undefined }))).written, what).toBe(1);
      expect((await cost(click(id))).written, what).toBe(2);
    }
    expect((await cost(click(id))).read).toBeLessThan(12);
    // After the limit nothing is written at all.
    await env.DB.prepare("INSERT INTO requests VALUES ('2026-12-24', 80000)").run();
    expect((await cost(click(id))).written).toBe(0);
  });

  test("one request in fifty stands for fifty, with a second row only while details are on", async () => {
    const stored = async () => (await env.DB.prepare("SELECT day, count FROM requests ORDER BY day").all()).results;
    const { db, rows } = metered(env.DB);
    for (let i = 0; i < 100; i++) await countRequest(db, NOW, i / 100);
    expect(await stored()).toStrictEqual([{ day: "2026-12-24", count: 100 }]);
    expect(rows.written).toBe(2);
    await set("details", "on");
    for (let i = 0; i < 100; i++) await countRequest(db, NOW, i / 100);
    expect(await stored()).toStrictEqual([
      { day: "2026-12-24", count: 200 },
      { day: "details 2026-12-24", count: 100 },
    ]);
    expect(rows.written).toBe(6);
    expect([await requestsToday(env.DB, NOW), await rowsWrittenToday(env.DB, NOW)]).toStrictEqual([200, 300]);
    expect(await rowsWrittenToday(env.DB, new Date("2026-12-25T00:00:00Z"))).toBe(0);
  });

  // Each step stands for so many thousand requests with details on or off.
  test.each([
    ["off", [["off", 100]], 80],
    ["on", [["on", 100]], 40],
    [
      "turned off after counting stopped",
      [
        ["on", 45],
        ["off", 55],
      ],
      40,
    ],
    [
      "turned off before",
      [
        ["on", 20],
        ["off", 80],
      ],
      60,
    ],
    [
      "turned on",
      [
        ["off", 40],
        ["on", 60],
      ],
      60,
    ],
    [
      "turned on and off again",
      [
        ["off", 20],
        ["on", 20],
        ["off", 60],
      ],
      60,
    ],
  ] as const)(
    "with details %s, counting stops at 80,000 rows",
    async (_, steps, stopsAt) => {
      await create("arch");
      // Adds 2,500 where the program adds 50, so that one call stands for 2,500 requests.
      const faster = {
        prepare: (sql: string) => ({
          bind: (day: string, count: number) => env.DB.prepare(sql).bind(day, count * 50),
        }),
      } as unknown as D1Database;
      let requests = 0;
      let rows = 0;
      let stopped: number | undefined;
      for (const [level, thousands] of steps) {
        await set("details", level);
        // Each round opens the link once and then goes on as if 2,500 visitors had done the same.
        for (let i = 0; i < thousands; i += 2.5) {
          const before = await clicks();
          expect((await open("/arch", {}, PATIENT)).status).toBe(302);
          if ((await clicks()) > before) {
            expect(stopped).toBeUndefined();
            rows += level === "on" ? 5000 : 2500;
          } else stopped ??= requests / 1000;
          await countRequest(faster, NOW, 0);
          requests += 2500;
        }
      }
      // The other 20,000 rows keep the links working: after 100,000, not even reading does.
      expect([requests, stopped, rows]).toStrictEqual([100_000, stopsAt, 80_000]);
    },
    60_000,
  );

  test("many requests at the same moment do not run past the limit", async () => {
    const { id } = await create("arch");
    await set("details", "on");
    await env.DB.prepare("INSERT INTO requests VALUES ('2026-12-24', 39850), ('details 2026-12-24', 39850)").run();
    // One in ten is in the sample, more than in reality, so the limit is reached in the middle.
    let calls = 0;
    const answers = await Promise.all(
      Array.from({ length: 200 }, () =>
        open("/arch", {}, { world: { ...PATIENT.world, random: () => (calls++ % 10 === 0 ? 0 : 1) } }),
      ),
    );
    expect(answers.every((answer) => answer.status === 302)).toBe(true);
    expect(await rowsWrittenToday(env.DB, NOW)).toBe(81_700);
    const counted = await clicks();
    expect(counted).toBeGreaterThan(0);
    expect(counted).toBeLessThan(200);
    expect((await readDetails(env.DB, id, ALWAYS)).hours.total).toBe(counted);
    await open("/arch");
    expect(await clicks()).toBe(counted);
  });

  test("the paid plan has no limit", async () => {
    await create("arch");
    await set("details", "on");
    await set("plan", "paid");
    await env.DB.prepare("INSERT INTO requests VALUES ('2026-12-24', 90000), ('details 2026-12-24', 90000)").run();
    await open("/arch");
    expect(await clicks()).toBe(1);
    expect(await details()).toHaveLength(1);
  });
});

describe("when something breaks with details on", () => {
  beforeEach(async () => {
    await create("arch");
    await set("details", "on");
  });

  test.each([
    ["all counting", /INSERT/],
    ["the details", /INTO details/],
    ["the estimate", /INTO requests/],
  ])("the link still answers if %s fails, and no click is counted by half", async (_, sql) => {
    const db = withFault(env.DB, "fails", sql);
    const response = await open("/arch", {}, { db, world: { random: () => 0 } });
    expect([response.status, response.headers.get("location")]).toStrictEqual([302, "https://example.com/"]);
    expect(await details()).toHaveLength(await clicks());
  });

  test("the link still answers if the table is missing or the database does not answer the counting", async () => {
    const later: Promise<unknown>[] = [];
    const context = { now: NOW, later: (work: Promise<unknown>) => void later.push(work), patience: 5000 };
    const request = () => new Request(`${GO}/arch`, { headers: { "user-agent": PHONE } });
    expect((await visit(request(), { ...context, db: withFault(env.DB, "hangs", /INSERT/) })).status).toBe(302);
    expect(later).toHaveLength(1);
    await env.DB.prepare("DROP TABLE details").run();
    expect((await open("/arch")).status).toBe(302);
    expect(await clicks()).toBe(0);
  });

  test.each(["fails", "hangs"] as const)("a database that %s gives 503, never 404", async (fault) => {
    expect((await open("/arch", {}, { db: withFault(env.DB, fault) })).status).toBe(503);
  });

  test("a damaged setting counts no details", async () => {
    await set("details", "yes");
    expect((await open("/arch")).status).toBe(302);
    expect(await clicks()).toBe(1);
    expect(await details()).toStrictEqual([]);
  });
});

describe("reading the details of a link", () => {
  const put = (linkId: string, day: string, counts: Record<string, number>) =>
    env.DB.prepare("INSERT INTO details VALUES (?1, ?2, ?3)").bind(linkId, day, JSON.stringify(counts)).run();

  test("adds up the chosen days, most first, and says since when there are any", async () => {
    const [{ id }, other] = [await create("arch"), await create("other")];
    await put(id, "2026-12-01", { "hour:09": 7, "system:ios": 7, "browser:app": 7, "site:": 7 });
    await put(id, "2026-12-10", { "hour:09": 1, "system:ios": 1, "browser:app": 1, "site:b.example": 1 });
    await put(id, "2026-12-12", {
      "hour:09": 2,
      "hour:23": 3,
      "system:android": 5,
      "browser:chrome": 4,
      "browser:app": 1,
      "site:": 2,
      "site:?": 1,
      "site:a.example": 1,
      "site:b.example": 1,
    });
    await put(other.id, "2026-12-10", { "hour:10": 9, "system:linux": 9, "browser:firefox": 9, "site:": 9 });
    const { hours, ...rest } = await readDetails(env.DB, id, { from: "2026-12-10", to: "2026-12-12" });
    expect(hours.total).toBe(6);
    expect(hours.shares.map((share) => share.value)).toStrictEqual(
      Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0")),
    );
    expect(hours.shares.filter((share) => share.clicks > 0)).toStrictEqual([
      { value: "09", clicks: 3 },
      { value: "23", clicks: 3 },
    ]);
    expect(rest).toStrictEqual({
      since: "2026-12-01",
      systems: {
        total: 6,
        shares: [
          { value: "android", clicks: 5 },
          { value: "ios", clicks: 1 },
        ],
      },
      browsers: {
        total: 6,
        shares: [
          { value: "chrome", clicks: 4 },
          { value: "app", clicks: 2 },
        ],
      },
      sites: {
        total: 6,
        shares: [
          { value: "", clicks: 2 },
          { value: "b.example", clicks: 2 },
          { value: "?", clicks: 1 },
          { value: "a.example", clicks: 1 },
        ],
      },
    });
  });

  test("reads one row per day, however many sites each has", async () => {
    const [{ id }, other] = [await create("arch"), await create("other")];
    const sites = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`site:${i}.example`, 1]));
    for (let day = 10; day < 30; day++)
      for (const link of [id, other.id]) await put(link, `2026-11-${day}`, { "hour:09": 40, ...sites });
    const { db, rows } = metered(env.DB);
    expect((await readDetails(db, id, { from: "2026-11-11", to: "2026-11-20" })).sites.total).toBe(400);
    // The ten days, the one after them, and the first day of all.
    expect(rows.read).toBeLessThanOrEqual(12);
  });

  test("a link without details has empty parts", async () => {
    const { id } = await create("arch");
    const { hours, ...rest } = await readDetails(env.DB, id, ALWAYS);
    const empty = { total: 0, shares: [] };
    expect(rest).toStrictEqual({ since: undefined, systems: empty, browsers: empty, sites: empty });
    expect([hours.total, hours.shares.length]).toStrictEqual([0, 24]);
  });
});
