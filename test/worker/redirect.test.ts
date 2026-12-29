import { env } from "cloudflare:workers";
import { describe, expect, test, vi } from "vitest";
import { SCHEMA } from "../../src/health.ts";
import { withFault } from "../support/faults.ts";
import { GO, type Options, PHONE, adminPost, create, edit, open, row, send, setState } from "../support/site.ts";

const clicks = async () =>
  (
    await env.DB.prepare(
      "SELECT name, via, kind, source, country, device, day, count FROM clicks ORDER BY name, via, kind, source",
    ).all()
  ).results;

const answer = (response: Response) => [response.status, response.headers.get("location")];

describe("opening a link", () => {
  test("redirects at once and is never stored by a browser", async () => {
    await create("arch", "https://example.com/book");
    const response = await open("/arch");
    expect(answer(response)).toStrictEqual([302, "https://example.com/book"]);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  test("search engines may list links only if the owner wants that, and never pages without a link", async () => {
    const link = await create("arch");
    await setState(await row((await create("blocked")).id), "blocked");
    const robots = async (path: string) => (await open(path)).headers.get("x-robots-tag");
    const form = { statistics: "basic", time_zone: "UTC", random_length: "6", plan: "free" };
    await adminPost("/settings", { ...form, search_engines: "show" });
    expect([await robots("/arch"), await robots("/missing"), await robots("/blocked")]).toStrictEqual([
      null,
      "noindex",
      "noindex",
    ]);
    expect((await open("/arch")).headers.get("cache-control")).toBe("no-store");
    // A tab from before this setting existed does not send it.
    await adminPost("/settings", form);
    expect(await robots(`/${link.name}`)).toBeNull();
    await adminPost("/settings", { ...form, search_engines: "hide" });
    expect(await robots("/arch")).toBe("noindex");
    expect((await adminPost("/settings", { ...form, search_engines: "maybe" })).status).toBe(400);
  });

  test.each(["/ARCH", "/arch/", "/arch.", "/arch,", "/arch)", "/arch%20", "/arch%E3%80%82", "/q/arch", "/Q/ARCH"])(
    "%s finds /arch",
    async (path) => {
      await create("arch");
      expect((await open(path)).status).toBe(302);
    },
  );

  test("an old name keeps working after a rename, also inside a printed QR code", async () => {
    const link = await create("old", "https://example.com/1");
    await edit(link, { name: "new", url: "https://example.com/2" });
    for (const path of ["/old", "/new", "/q/old", "/q/new"])
      expect(answer(await open(path))).toStrictEqual([302, "https://example.com/2"]);
  });

  test("an edit, a deletion and a block take effect on the next visit", async () => {
    const link = await create("arch", "https://example.com/1");
    await edit(link, { url: "https://example.com/2" });
    expect(answer(await open("/arch"))).toStrictEqual([302, "https://example.com/2"]);
    await setState(await row(link.id), "deleted");
    expect(answer(await open("/arch"))).toStrictEqual([404, null]);
    await setState(await row(link.id), "blocked");
    const blocked = await open("/arch");
    expect(answer(blocked)).toStrictEqual([410, null]);
    expect(await blocked.text()).not.toContain("example.com");
    await setState(await row(link.id), "active");
    expect((await open("/arch")).status).toBe(302);
  });

  test("a missing link answers 404, and creating it later works at once", async () => {
    const missing = await open("/later");
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    await create("later");
    expect((await open("/later")).status).toBe(302);
  });

  test("a deleted and a missing link look the same", async () => {
    await setState(await create("gone"), "deleted");
    expect(await (await open("/gone")).text()).toBe(await (await open("/never")).text());
  });

  test("only GET and HEAD are answered", async () => {
    await create("arch");
    for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
      const response = await send(new Request(`${GO}/arch`, { method, redirect: "manual" }));
      expect([response.status, response.headers.get("allow")]).toStrictEqual([405, "GET, HEAD"]);
    }
    const head = await send(new Request(`${GO}/arch`, { method: "HEAD", redirect: "manual" }));
    expect([head.status, await head.text()]).toStrictEqual([302, ""]);
  });

  test("a visitor cannot replace the owner's values", async () => {
    const link = await create("video", "https://youtube.com/watch?v=mine");
    expect(answer(await open("/video?v=theirs&utm_source=x&other=1&tag=y"))).toStrictEqual([
      302,
      "https://youtube.com/watch?v=mine&utm_source=x",
    ]);
    await edit(link, { pass_all: "on" });
    expect(answer(await open("/video?v=theirs&other=1&tag=y"))).toStrictEqual([
      302,
      "https://youtube.com/watch?v=mine&other=1",
    ]);
  });

  test("system addresses and unknown hostnames are not links", async () => {
    expect((await open("/")).status).toBe(404);
    expect((await open("/_/anything")).status).toBe(404);
    expect((await send(new Request("https://unknown.example/arch"))).status).toBe(421);
  });
});

describe("counting", () => {
  test("adds up visits by day, name, address, source, country and device", async () => {
    await adminPost("/sources", { name: "Discord", action: "add" });
    const link = await create("old");
    await open("/old?tag=discord", {}, { country: "TW" });
    await open("/old?tag=DISCORD", {}, { country: "TW" });
    await edit(link, { name: "new" });
    await open("/q/new?tag=someone%40example.com", {}, { country: "JP" });
    await open("/new?tag=not-registered", { "user-agent": "Discordbot/2.0" });
    expect(await clicks()).toStrictEqual([
      {
        name: "new",
        via: "link",
        kind: "preview",
        source: "?",
        country: "",
        device: "other",
        day: "2026-12-24",
        count: 1,
      },
      {
        name: "new",
        via: "qr",
        kind: "person",
        source: "?",
        country: "JP",
        device: "phone",
        day: "2026-12-24",
        count: 1,
      },
      {
        name: "old",
        via: "link",
        kind: "person",
        source: "discord",
        country: "TW",
        device: "phone",
        day: "2026-12-24",
        count: 2,
      },
    ]);
  });

  test("uses the owner's time zone", async () => {
    await create("arch");
    await adminPost("/settings", { statistics: "basic", time_zone: "Asia/Taipei", random_length: "6", plan: "free" });
    await open("/arch", {}, { world: { now: () => new Date("2026-12-24T16:00:00Z") } });
    expect(await clicks()).toMatchObject([{ day: "2026-12-25" }]);
  });

  test("stores nothing when turned off, nor for HEAD, missing, deleted or blocked links", async () => {
    await setState(await create("gone"), "deleted");
    await setState(await create("bad"), "blocked");
    await create("arch");
    for (const path of ["/gone", "/bad", "/never"]) await open(path);
    await send(new Request(`${GO}/arch`, { method: "HEAD", headers: { "user-agent": PHONE }, redirect: "manual" }));
    await adminPost("/settings", { statistics: "off", time_zone: "UTC", random_length: "6", plan: "free" });
    expect((await open("/arch")).status).toBe(302);
    expect(await clicks()).toStrictEqual([]);
  });

  test("nothing a visitor sends ends up in the database", async () => {
    await create("arch");
    const secret = "198.51.100.7";
    await open(`/arch?tag=${secret}&utm_source=${secret}&x=${secret}`, {
      "cf-connecting-ip": secret,
      "x-forwarded-for": secret,
      referer: `https://${secret}/`,
      cookie: secret,
      "accept-language": secret,
      "user-agent": `${PHONE} ${secret}`,
    });
    const { results: tables } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\'",
    ).all<{ name: string }>();
    expect(tables.length).toBeGreaterThan(6);
    for (const { name } of tables) {
      expect(JSON.stringify((await env.DB.prepare(`SELECT * FROM ${name}`).all()).results), name).not.toContain(secret);
    }
  });

  test("visits that overlap are all counted", async () => {
    await create("arch");
    // With the usual short patience of the tests, a slow computer answers some of them with 503, which are not counted.
    await Promise.all(Array.from({ length: 200 }, () => open("/arch", {}, { world: { patience: 10_000 } })));
    expect(await clicks()).toMatchObject([{ count: 200 }]);
  });

  test("counting stops before the free plan's write limit would stop the links", async () => {
    await create("arch");
    const settings = { statistics: "basic", time_zone: "UTC", random_length: "6" };
    await env.DB.prepare("INSERT INTO requests VALUES ('2026-12-23', 99999), ('2026-12-24', 79950)").run();
    await open("/arch");
    expect(await clicks()).toMatchObject([{ count: 1 }]);
    await env.DB.prepare("UPDATE requests SET count = 80000 WHERE day = '2026-12-24'").run();
    expect((await open("/arch")).status).toBe(302);
    expect(await clicks()).toMatchObject([{ count: 1 }]);
    await adminPost("/settings", { ...settings, plan: "paid" });
    await open("/arch");
    expect(await clicks()).toMatchObject([{ count: 2 }]);
  });

  test("the write limit follows the day in UTC, not the owner's day", async () => {
    await create("arch");
    await adminPost("/settings", { statistics: "basic", time_zone: "Asia/Taipei", random_length: "6", plan: "free" });
    await env.DB.prepare("INSERT INTO requests VALUES ('2026-12-24', 80000)").run();
    // In Taipei the 25th has already begun, but Cloudflare's limit still counts the 24th.
    await open("/arch", {}, { world: { now: () => new Date("2026-12-24T17:00:00Z") } });
    expect(await clicks()).toStrictEqual([]);
  });

  test("one in fifty requests is counted as fifty", async () => {
    for (let i = 0; i < 100; i++) {
      const method = i % 2 === 0 ? "GET" : "POST";
      await send(new Request(`${GO}/never`, { method }), { world: { random: () => i / 100 } });
    }
    expect(
      await env.DB.prepare("SELECT day, count FROM requests")
        .all()
        .then((all) => all.results),
    ).toStrictEqual([{ day: "2026-12-24", count: 100 }]);
  });
});

describe("when something breaks", () => {
  test.each(["fails", "hangs"] as const)("a database that %s gives 503, never 404", async (fault) => {
    await create("arch");
    for (const path of ["/arch", "/never"]) {
      const response = await open(path, {}, { db: withFault(env.DB, fault, /FROM names/) });
      expect(response.status).toBe(503);
      expect(response.headers.get("retry-after")).toBe("30");
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });

  test("failed counting never stops a redirect", async () => {
    await create("arch");
    const db = withFault(env.DB, "fails", /INSERT/);
    expect((await open("/arch", {}, { db, world: { random: () => 0 } })).status).toBe(302);
    expect(await clicks()).toStrictEqual([]);
  });

  test("damaged settings do not stop a redirect, and count nothing", async () => {
    await create("arch");
    await env.DB.prepare("DELETE FROM settings").run();
    expect((await open("/arch")).status).toBe(302);
    expect(await clicks()).toStrictEqual([]);
  });

  test("links work while the admin settings are wrong", async () => {
    await create("arch");
    const { handle } = await import("../../src/handle.ts");
    const { createExecutionContext, waitOnExecutionContext } = await import("cloudflare:test");
    const wrong = { ...env, ACCESS_AUD: "", OWNER_EMAILS: "" } as unknown as Env;
    const world = {
      now: () => new Date(),
      random: () => 1,
      randomBytes: () => new Uint8Array(),
      newId: () => "",
      keys: () => {
        throw new Error("not used");
      },
      patience: 300,
    };
    const execution = createExecutionContext();
    expect((await handle(new Request(`${GO}/arch`), wrong, execution, world)).status).toBe(302);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const refused = await handle(new Request("https://admin.localhost/"), wrong, execution, world);
    expect(refused.status).toBe(500);
    expect(await refused.text()).toContain("Check ACCESS_AUD, OWNER_EMAILS;");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("ACCESS_AUD"));
    await waitOnExecutionContext(execution);
  });

  test.each([undefined, 5])("a wrong link address (%s) is explained in the log", async (LINK_HOST) => {
    const { handle } = await import("../../src/handle.ts");
    const { createExecutionContext } = await import("cloudflare:test");
    const world = {
      now: () => new Date(),
      random: () => 1,
      randomBytes: () => new Uint8Array(),
      newId: () => "",
      keys: () => {
        throw new Error("not used");
      },
      patience: 300,
    };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handle(
      new Request(`${GO}/arch`),
      { ...env, LINK_HOST } as unknown as Env,
      createExecutionContext(),
      world,
    );
    expect(response.status).toBe(500);
    expect(String(log.mock.calls)).toContain("LINK_HOST");
    log.mockRestore();
  });

  describe("the health address", () => {
    const health = async (options: Options = {}) => {
      const response = await open("/_/health", {}, options);
      return [response.status, await response.text()];
    };

    test("says yes, also to HEAD", async () => {
      expect(await health()).toStrictEqual([200, '{"ok":true}']);
      const head = await send(new Request(`${GO}/_/health`, { method: "HEAD" }));
      expect(head.status).toBe(200);
    });

    test.each(["fails", "hangs"] as const)("notices a database that %s", async (fault) => {
      expect(await health({ db: withFault(env.DB, fault) })).toStrictEqual([503, '{"ok":false}']);
    });

    test.each([
      "DROP TRIGGER names_keep_delete",
      "DROP TABLE clicks",
      "DROP TABLE requests",
      "DROP TABLE details",
      "DROP TABLE qr_design",
      "UPDATE settings SET value = '0' WHERE key = 'schema'",
      "DELETE FROM settings",
    ])("notices: %s", async (sql) => {
      await env.DB.prepare(sql).run();
      expect(await health()).toStrictEqual([503, '{"ok":false}']);
    });

    test("accepts a newer database, so an older version can come back", async () => {
      await env.DB.prepare(`UPDATE settings SET value = '${SCHEMA + 1}' WHERE key = 'schema'`).run();
      expect(await health()).toStrictEqual([200, '{"ok":true}']);
    });
  });
});
