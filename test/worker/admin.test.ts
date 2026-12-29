import { env } from "cloudflare:workers";
import { Backup } from "../../src/backup/format.ts";
import { COLLECTIONS, listCollections, setCollection } from "../../src/links/collections.ts";
import { saveChanges } from "../../src/links/store.ts";
import { LONGEST_NOTE, LONGEST_URL, VALUES } from "../../src/links/values.ts";
import decodeQR from "qr/decode.js";
import { describe, expect, test } from "vitest";
import { countDays, readStatistics } from "../../src/clicks/store.ts";
import { withFault } from "../support/faults.ts";
import { adminGet, adminPost, create, edit, open, row, setState } from "../support/site.ts";

const history = async (id: string) =>
  (
    await env.DB.prepare(
      "SELECT version, name, url, note, state, changed_by FROM changes WHERE link_id = ?1 ORDER BY version",
    )
      .bind(id)
      .all()
  ).results;
const countLinks = async () => (await env.DB.prepare("SELECT count(*) AS n FROM links").first<{ n: number }>())?.n;
const newForm = (fields: Record<string, string> = {}) => ({
  link_id: crypto.randomUUID(),
  change_id: crypto.randomUUID(),
  name: "arch",
  url: "https://example.com/",
  note: "",
  ...fields,
});

describe("creating", () => {
  test("a random name is made when none is given", async () => {
    const link = await create("", "example.com/page");
    expect(link.name).toMatch(/^[2-9bcdfghjkmnpqrstvwxyz]{6}$/);
    expect((await open(`/${link.name}`)).headers.get("location")).toBe("https://example.com/page");
  });

  test("random names get the length from the settings", async () => {
    for (const random_length of ["3", "21", "5.5", "x"]) {
      expect(
        (await adminPost("/settings", { statistics: "basic", time_zone: "UTC", random_length, plan: "free" })).status,
      ).toBe(400);
    }
    await adminPost("/settings", { statistics: "basic", time_zone: "UTC", random_length: "12", plan: "free" });
    expect((await create("")).name).toHaveLength(12);
    for (const [index, random_length] of ["4", "20"].entries()) {
      const form = { statistics: "basic", time_zone: "UTC", random_length, plan: "free" };
      expect((await adminPost("/settings", form)).status, String(index)).toBe(303);
      expect((await create("")).name).toHaveLength(Number(random_length));
    }
  });

  test("a random name that is taken is replaced by another", async () => {
    await create("bbbbbb");
    let calls = 0;
    const randomBytes = (count: number) => new Uint8Array(count).fill(calls++ === 0 ? 8 : 9);
    const form = newForm({ name: "" });
    expect((await adminPost("/links", form, { world: { randomBytes } })).status).toBe(303);
    expect((await row(form.link_id)).name).toBe("cccccc");
    const always = { world: { randomBytes: (count: number) => new Uint8Array(count).fill(8) } };
    const refused = await adminPost("/links", newForm({ name: "" }), always);
    expect([refused.status, (await refused.text()).includes("No free random name")]).toStrictEqual([409, true]);
  });

  test.each([
    [{ name: "q" }, 400, "used by the system"],
    [{ name: "a b" }, 400, "letters a to z"],
    [{ url: "javascript:alert(1)" }, 400, "http:// or https://"],
    [{ url: "https://go.localhost/x" }, 400, "link shortener itself"],
    [{ url: "https://bank.example@evil.example" }, 400, "password"],
    [{ url: "https://example.com/" + "é".repeat(1000) }, 400, "too long"],
  ])("%j is refused and what was typed stays", async (fields, status, text) => {
    const response = await adminPost("/links", newForm({ note: "keep me", ...fields }));
    const page = await response.text();
    expect(response.status).toBe(status);
    expect(page).toContain(text);
    expect(page).toContain('value="keep me"');
    expect(await countLinks()).toBe(0);
  });

  test("a name of another link is refused, even an old or deleted one", async () => {
    const link = await create("first");
    await edit(link, { name: "second" });
    await setState(await row(link.id), "deleted");
    for (const name of ["first", "second", "FIRST"]) {
      const response = await adminPost("/links", newForm({ name }));
      expect(response.status).toBe(409);
      expect(await response.text()).toContain("never given to a second link");
    }
    expect(await countLinks()).toBe(1);
  });

  test("sending the same form twice makes one link, also with a random name", async () => {
    for (const name of ["arch", ""]) {
      const form = newForm({ name });
      const answers = await Promise.all([adminPost("/links", form), adminPost("/links", form)]);
      answers.push(await adminPost("/links", form));
      const [first, ...others] = answers.map((answer) => answer.headers.get("location") ?? "").toSorted();
      expect(first).toBe(`/links/${form.link_id}?done=created&change=${form.change_id}`);
      const again = name === "" ? "repeated" : "created";
      expect(others).toStrictEqual(Array(2).fill(`/links/${form.link_id}?done=${again}&change=${form.change_id}`));
      expect(await history(form.link_id)).toHaveLength(1);
    }
  });

  test("a form sent back with other values does not pretend to be saved", async () => {
    for (const name of ["arch", ""]) {
      const form = newForm({ name });
      await adminPost("/links", form);
      expect((await adminPost("/links", { ...form, url: "https://example.org/" })).status).toBe(409);
      expect((await adminPost("/links", { ...form, name: "another" })).status).toBe(409);
      expect((await row(form.link_id)).url).toBe("https://example.com/");
    }
  });

  test("the longest values survive saving, a backup and the source list", async () => {
    const url = "https://example.com/".padEnd(LONGEST_URL, "x");
    const link = await create("a".repeat(100), url, { note: "n".repeat(LONGEST_NOTE) });
    expect((await open(`/${link.name}`)).headers.get("location")).toBe(url);
    const { results: changes } = await env.DB.prepare("SELECT * FROM changes").all();
    const file = {
      format: "ginnel-backup",
      version: 1,
      created_at: new Date().toISOString(),
      settings: {},
      sources: [],
      changes,
      clicks: [],
    };
    expect(Backup.safeParse(file).success).toBe(true);
    expect((await adminPost("/sources", { name: "s".repeat(32), action: "add" })).status).toBe(303);
  });

  test.each(VALUES)("a new %s sent with a used ID is not called saved", async (key) => {
    const other = { name: "other", url: "https://example.org/", note: "other", state: "blocked", pass: "all" } as const;
    const link = await create("arch");
    const old = { name: "arch", url: "https://example.com/", note: "", state: "active", pass: "utm" } as const;
    const change = {
      linkId: link.id,
      changeId: crypto.randomUUID(),
      previousId: link.change_id,
      by: "me",
      at: new Date(),
    };
    expect(await saveChanges(env.DB, [{ ...change, values: old }])).toStrictEqual({ ok: true });
    expect(await saveChanges(env.DB, [{ ...change, values: old }])).toStrictEqual({ ok: true });
    expect(await saveChanges(env.DB, [{ ...change, values: { ...old, [key]: other[key] } }])).toMatchObject({
      ok: false,
    });
  });

  test("a note of 1,000 characters fits, however the browser sends its line breaks", async () => {
    const note = `${"x".repeat(499)}\r\n${"y".repeat(500)}`;
    const link = await create("arch", "https://example.com/", { note });
    expect(link.note).toHaveLength(1000);
    const page = await edit(link, { note: `${note}z` });
    expect(page.status).toBe(400);
    expect(await page.text()).toMatch(/at most 1,000 characters[\s\S]*yz<\/textarea>/);
  });

  test("an incomplete form is refused", async () => {
    for (const fields of [
      {},
      { url: "https://example.com/" },
      newForm({ link_id: "1" }),
      newForm({ change_id: "x" }),
    ]) {
      expect((await adminPost("/links", fields as Record<string, string>)).status).toBe(400);
    }
    expect(await countLinks()).toBe(0);
    const link = await create("arch");
    for (const [path, fields] of [
      [`/links/${link.id}`, { name: "new", url: "https://example.com/" }],
      [`/links/${link.id}/state`, { state: "deleted" }],
      ["/bulk/confirm", { action: "delete" }],
      ["/sources", { name: "discord" }],
      ["/settings", { statistics: "off" }],
    ] as [string, Record<string, string>][]) {
      const answer = await adminPost(path, fields);
      expect([path, answer.status, (await answer.text()).includes("incomplete")]).toStrictEqual([path, 400, true]);
    }
    expect(await history(link.id)).toHaveLength(1);
  });
});

describe("editing", () => {
  test("keeps every earlier version and who made it", async () => {
    const link = await create("one", "https://example.com/1");
    await edit(link, { url: "https://example.com/2", note: "why" }, { email: "second.owner@example.com" });
    await setState(await row(link.id), "blocked");
    expect(await history(link.id)).toStrictEqual([
      {
        version: 1,
        name: "one",
        url: "https://example.com/1",
        note: "",
        state: "active",
        changed_by: "owner@example.com",
      },
      {
        version: 2,
        name: "one",
        url: "https://example.com/2",
        note: "why",
        state: "active",
        changed_by: "second.owner@example.com",
      },
      {
        version: 3,
        name: "one",
        url: "https://example.com/2",
        note: "why",
        state: "blocked",
        changed_by: "owner@example.com",
      },
    ]);
  });

  test("an edit of a deleted link does not bring it back", async () => {
    const link = await create("arch");
    await setState(link, "deleted");
    await edit(await row(link.id), { note: "x" });
    expect((await row(link.id)).state).toBe("deleted");
  });

  test("an old page cannot overwrite a newer change, and shows both versions", async () => {
    const link = await create("arch");
    await edit(link, { url: "https://example.com/theirs" });
    const response = await edit(link, { url: "https://example.com/mine" });
    const page = await response.text();
    expect(response.status).toBe(409);
    expect(page).toContain("https://example.com/mine");
    expect(page).toContain("https://example.com/theirs");
    expect((await row(link.id)).url).toBe("https://example.com/theirs");
    // The page that shows the conflict must be ready for the next try.
    expect(page).toContain(`value="${(await row(link.id)).change_id}"`);
  });

  test("of two edits at the same moment, exactly one wins", async () => {
    const link = await create("arch");
    const answers = await Promise.all(
      Array.from({ length: 10 }, (_, i) => edit(link, { url: `https://example.com/${i}` })),
    );
    expect(answers.map((answer) => answer.status).toSorted((a, b) => a - b)).toStrictEqual([
      303,
      ...Array<number>(9).fill(409),
    ]);
    expect(await history(link.id)).toHaveLength(2);
  });

  test("moving back to an old name of the same link works", async () => {
    const link = await create("one");
    await edit(link, { name: "two" });
    expect((await edit(await row(link.id), { name: "one" })).status).toBe(303);
    expect((await open("/two")).status).toBe(302);
  });

  test("a taken name is refused and what was typed stays", async () => {
    await create("taken");
    const response = await edit(await create("mine"), { name: "taken", note: "keep me" });
    expect(response.status).toBe(409);
    expect(await response.text()).toContain("keep me</textarea>");
  });

  test("a change that was saved but whose answer was lost counts as saved", async () => {
    const link = await create("arch");
    const db = withFault(env.DB, "saves, then fails", /INSERT INTO changes/);
    expect((await edit(link, { url: "https://example.com/2" }, { db })).status).toBe(303);
    expect(await history(link.id)).toHaveLength(2);
  });

  test("a form sent again after a newer change says that it was saved", async () => {
    const link = await create("arch");
    const change_id = crypto.randomUUID();
    await edit(link, { note: "x", change_id });
    await setState(await row(link.id), "deleted");
    const again = await edit(link, { note: "x", change_id });
    expect([again.status, (await again.text()).includes("This change was saved")]).toStrictEqual([409, true]);
  });

  test("the back button and new content do not look saved", async () => {
    const link = await create("arch");
    const change_id = crypto.randomUUID();
    await edit(link, { note: "first", change_id });
    const page = await (await edit(link, { note: "second", change_id })).text();
    expect(page).toMatch(/nothing was saved[\s\S]*second/);
    expect(page).not.toContain("This change was saved");
    expect((await row(link.id)).note).toBe("first");
  });

  test("only the same change counts as saved", async () => {
    const link = await create("arch");
    const change_id = crypto.randomUUID();
    await edit(link, { note: "x", change_id });
    for (const other of [{ note: "y" }, { pass_all: "on" }, { url: "https://example.org/" }]) {
      expect((await edit(link, { note: "x", change_id, ...other })).status).toBe(409);
    }
    expect((await setState({ ...link }, "blocked")).status).toBe(409);
  });

  test("a mistake in an old tab does not make it a new one", async () => {
    const link = await create("arch");
    await edit(link, { url: "https://example.com/new" });
    const problem = await (await edit(link, { name: "bad!" })).text();
    const field = (name: string) => new RegExp(`name="${name}" value="([^"]*)"`).exec(problem)?.[1] ?? "";
    const form = { previous_id: field("previous_id"), change_id: field("change_id"), url: "https://example.com/" };
    expect((await adminPost(`/links/${link.id}`, { ...form, name: "good", note: "" })).status).toBe(409);
    expect((await row(link.id)).url).toBe("https://example.com/new");
  });

  test("a link can be blocked without the tables for statistics", async () => {
    const link = await create("arch");
    for (const table of ["clicks", "requests", "sources"]) await env.DB.prepare(`DROP TABLE ${table}`).run();
    expect((await open("/arch")).status).toBe(302);
    expect((await setState(link, "blocked")).status).toBe(303);
    expect((await open("/arch")).status).toBe(410);
  });

  test.each(["changes_apply_first", "changes_apply_next"])("nothing is saved while %s is missing", async (trigger) => {
    const link = await create("arch");
    await env.DB.prepare(`DROP TRIGGER ${trigger}`).run();
    // Something else with the same name does not help.
    await env.DB.prepare(`CREATE TABLE ${trigger} (x)`).run();
    expect((await adminPost("/links", newForm({ name: "new" }))).status).toBe(500);
    expect((await setState(link, "blocked")).status).toBe(500);
    expect(await history(link.id)).toHaveLength(1);
  });

  test("a message is only shown while it is true", async () => {
    const link = await create("arch");
    const address = (await setState(link, "blocked")).headers.get("location") ?? "";
    expect(await (await adminGet(address)).text()).toContain("Link blocked.");
    await setState(await row(link.id), "active");
    const later = await (await adminGet(address)).text();
    expect(later).not.toContain("Link blocked.");
    expect(later).toContain("was changed again since");
  });

  test("a change that could not be saved never says it was", async () => {
    const link = await create("arch");
    const db = withFault(env.DB, "fails", /INSERT INTO changes/);
    expect((await edit(link, { url: "https://example.com/2" }, { db })).status).toBe(500);
    expect(await history(link.id)).toHaveLength(1);
  });
});

describe("several links at once", () => {
  const confirmForm = (page: string): [string, string][] => [
    ["action", /name="action" value="(\w+)"/.exec(page)?.[1] ?? ""],
    ...[...page.matchAll(/name="change" value="([^"]+)"/g)].map((match): [string, string] => [
      "change",
      match[1] ?? "",
    ]),
  ];

  test("asks first, then changes all of them", async () => {
    const links = [await create("one"), await create("two"), await create("three")];
    const ask = await adminPost("/bulk", [
      ["action", "delete"],
      ["link", `${links[0]!.id} ${links[0]!.change_id}`],
      ["link", `${links[1]!.id} ${links[1]!.change_id}`],
    ]);
    const page = await ask.text();
    expect(page).toContain("Delete 2 links?");
    expect((await row(links[0]!.id)).state).toBe("active");
    expect((await adminPost("/bulk/confirm", confirmForm(page))).status).toBe(303);
    expect(await Promise.all(links.map(async (link) => (await row(link.id)).state))).toStrictEqual([
      "deleted",
      "deleted",
      "active",
    ]);
  });

  test("changes none of them if one was edited meanwhile", async () => {
    const [one, two] = [await create("one"), await create("two")];
    const page = await (
      await adminPost("/bulk", [
        ["action", "block"],
        ["link", `${one.id} ${one.change_id}`],
        ["link", `${two.id} ${two.change_id}`],
      ])
    ).text();
    await edit(two, { note: "new" });
    expect((await adminPost("/bulk/confirm", confirmForm(page))).status).toBe(409);
    expect([(await row(one.id)).state, (await row(two.id)).state]).toStrictEqual(["active", "active"]);
  });

  test("an old list cannot bring back a link that was blocked since", async () => {
    const link = await create("arch");
    await setState(link, "deleted");
    const seen = await row(link.id);
    await setState(seen, "blocked");
    const ask = await adminPost("/bulk", [
      ["action", "restore"],
      ["link", `${seen.id} ${seen.change_id}`],
    ]);
    expect([ask.status, (await ask.text()).includes("changed or is gone")]).toStrictEqual([409, true]);
    const now = await row(link.id);
    const page = await adminPost("/bulk", [
      ["action", "restore"],
      ["link", `${now.id} ${now.change_id}`],
    ]);
    expect(await page.text()).toContain('class="badge blocked"');
  });

  test("a repeated confirmation is only done while it is still true", async () => {
    const link = await create("arch");
    const confirm = { action: "block", change: `${link.id} ${link.change_id} ${crypto.randomUUID()}` };
    for (const _ of [1, 2]) expect((await adminPost("/bulk/confirm", confirm)).status).toBe(303);
    await setState(await row(link.id), "active");
    expect((await adminPost("/bulk/confirm", confirm)).status).toBe(409);
    expect((await row(link.id)).state).toBe("active");
  });

  test("changes none of them if one does not exist any more", async () => {
    const one = await create("one");
    const gone = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()].join(" ");
    const known = `${one.id} ${one.change_id} ${crypto.randomUUID()}`;
    for (const changes of [[gone], [known, gone]]) {
      const answer = await adminPost("/bulk/confirm", [
        ["action", "block"],
        ...changes.map((change): [string, string] => ["change", change]),
      ]);
      expect(answer.status).toBe(409);
    }
    expect((await row(one.id)).state).toBe("active");
  });

  test("nothing selected, too many, or an unknown action", async () => {
    expect((await adminPost("/bulk", { action: "delete" })).status).toBe(400);
    expect(
      (await adminPost("/bulk", { action: "destroy", link: `${crypto.randomUUID()} ${crypto.randomUUID()}` })).status,
    ).toBe(400);
    expect(
      (
        await adminPost("/bulk", [
          ["action", "delete"],
          ...Array.from({ length: 51 }, (): [string, string] => [
            "link",
            `${crypto.randomUUID()} ${crypto.randomUUID()}`,
          ]),
        ])
      ).status,
    ).toBe(400);
  });
});

describe("pages", () => {
  test("the history shows how “?…” values were passed on, and old names stay reserved", async () => {
    const link = await create("arch");
    await edit(link, { name: "new", pass_all: "on" });
    expect(await (await adminGet(`/links/${link.id}`)).text()).toMatch(/still work[\s\S]*Passes all/);
    await setState(await row(link.id), "blocked");
    expect(await (await adminGet(`/links/${link.id}`)).text()).toContain("also reserved");
  });

  test("a country that does not exist does not break the page", async () => {
    const link = await create("arch");
    await env.DB.prepare("INSERT INTO clicks VALUES (?1, '2026-12-24', 'arch', 'link', 'person', '', 'A1', 'phone', 1)")
      .bind(link.id)
      .run();
    expect((await adminGet(`/links/${link.id}`)).status).toBe(200);
  });

  test("text from the owner cannot become HTML", async () => {
    const nasty = `"><script>alert(1)</script>'&`;
    const link = await create("arch", `https://example.com/?x=${nasty}`, { note: nasty });
    for (const path of ["/", `/links/${link.id}`, `/?text=${encodeURIComponent(nasty)}`]) {
      expect(await (await adminGet(path)).text()).not.toContain("<script>alert");
    }
  });

  test("search finds names, old names, destinations and notes, and treats % as a character", async () => {
    const link = await create("first", "https://example.com/Target", { note: "50% off" });
    await edit(link, { name: "second" });
    await create("other", "https://other.example/");
    const found = async (text: string) =>
      [
        ...(await (await adminGet(`/?text=${encodeURIComponent(text)}`)).text()).matchAll(
          /name="link" value="[^"]+" aria-label="Select ([^"]+)"/g,
        ),
      ].map((match) => match[1]);
    expect(await found("target")).toStrictEqual(["second"]);
    expect(await found("first")).toStrictEqual(["second"]);
    expect(await found("50%")).toStrictEqual(["second"]);
    expect(await found("%")).toStrictEqual(["second"]);
    expect(await found("nothing")).toStrictEqual([]);
    await create("cafe", "https://example.com/", { note: "CAFÉ Привет" });
    for (const text of ["CAFÉ", "Привет", "caf"]) expect(await found(text), text).toStrictEqual(["cafe"]);
  });

  test("odd query values fall back instead of failing", async () => {
    const link = await create("arch");
    for (const path of [
      "/?page=-1",
      "/?page=x&sort=evil&state=evil",
      "/?page=99999",
      "/?done=evil",
      `/links/${link.id}?range=evil`,
    ]) {
      expect((await adminGet(path)).status, path).toBe(200);
    }
    for (const path of [
      "/links/1",
      `/links/${crypto.randomUUID()}`,
      "/nothing",
      `/links/${crypto.randomUUID()}/qr.png`,
    ]) {
      expect((await adminGet(path)).status, path).toBe(404);
    }
  });

  test("an old settings tab changes only what was changed in it", async () => {
    const was = { was_statistics: "basic", was_time_zone: "UTC", was_random_length: "6", was_plan: "free" };
    const form = { statistics: "basic", time_zone: "UTC", random_length: "6", plan: "free", ...was };
    await adminPost("/settings", { ...form, statistics: "off" });
    const merged = await adminPost("/settings", { ...form, random_length: "8" });
    expect(merged.headers.get("location")).toBe("/settings?done=merged");
    expect(await (await adminGet("/settings?done=constructor")).text()).not.toContain('role="status"');
    const { results } = await env.DB.prepare(
      "SELECT value FROM settings WHERE key IN ('random_length', 'statistics') ORDER BY key",
    ).all();
    expect(results).toStrictEqual([{ value: "8" }, { value: "off" }]);
    const page = await (await adminGet("/settings")).text();
    expect(page).toContain('name="was_statistics" value="off"');
  });

  test("reading statistics stays far below the daily limit of rows read", async () => {
    const link = await create("arch");
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2000)
       INSERT INTO clicks
       SELECT ?1, date('2026-01-01', '+' || (i / 10) || ' days'), 'arch', 'link', 'person', 's' || (i % 10), 'TW', 'phone', 1 FROM n`,
    )
      .bind(link.id)
      .run();
    let read = 0;
    const db = {
      prepare: (sql: string) => env.DB.prepare(sql),
      batch: async (statements: D1PreparedStatement[]) => {
        const results = await env.DB.batch(statements);
        read = results.reduce((sum, result) => sum + result.meta.rows_read, 0);
        return results;
      },
    } as unknown as D1Database;
    const statistics = await readStatistics(db, link.id, { from: undefined, today: "2026-12-24" });
    expect([statistics.clicks, statistics.sources.length]).toStrictEqual([2000, 10]);
    expect(read / 2000).toBeLessThanOrEqual(5);
  });

  test("the list shows the last seven days, people only, each on its own day", async () => {
    const [link, other] = [await create("arch"), await create("other")];
    const add = (id: string, day: string, kind: string, source: string, count: number) =>
      env.DB.prepare("INSERT INTO clicks VALUES (?1, ?2, 'arch', 'link', ?3, ?4, 'TW', 'phone', ?5)")
        .bind(id, day, kind, source, count)
        .run();
    await add(link.id, "2026-12-17", "person", "", 1000);
    await add(link.id, "2026-12-18", "person", "", 1);
    await add(link.id, "2026-12-22", "person", "", 20);
    await add(link.id, "2026-12-22", "person", "youtube", 30);
    await add(link.id, "2026-12-24", "bot", "", 500);
    await add(link.id, "2026-12-24", "person", "", 4);
    // A day that has not started yet exists after the time zone was moved west.
    await add(link.id, "2026-12-25", "person", "", 2);
    const week = ["18", "19", "20", "21", "22", "23", "24"].map((day) => `2026-12-${day}`);
    expect(await countDays(env.DB, [link.id, other.id], week)).toStrictEqual(
      new Map([[link.id, [1, 0, 0, 0, 50, 0, 6]]]),
    );

    const page = await (await adminGet("/")).text();
    expect(
      [...page.matchAll(/<\/svg><span>([\d,]+)<\/span>/g)]
        .map((match) => match[1])
        .toSorted((a, b) => Number(a) - Number(b)),
    ).toStrictEqual(["0", "57"]);
  });

  /** One click by a person. */
  const click = (id: string, day: string, source = "") =>
    env.DB.prepare("INSERT INTO clicks VALUES (?1, ?2, 'arch', 'link', 'person', ?3, 'TW', 'phone', 1)")
      .bind(id, day, source)
      .run();

  test("seven days are today and the six days before", async () => {
    const link = await create("arch");
    await click(link.id, "2026-12-17");
    expect(await (await adminGet(`/links/${link.id}?range=7`)).text()).toContain("<strong>0</strong> clicks");
    await click(link.id, "2026-12-18");
    expect(await (await adminGet(`/links/${link.id}?range=7`)).text()).toContain("<strong>1</strong> click<");
  });

  test("a click on a day that has not started yet has a bar", async () => {
    const link = await create("arch");
    await click(link.id, "2026-12-25");
    expect(await (await adminGet(`/links/${link.id}?range=7`)).text()).toContain(">25 Dec: 1</text>");
  });

  test("a long list of sources is shown completely", async () => {
    const link = await create("arch");
    const sources = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].map((letter) => `from-${letter}`);
    for (const source of sources) await click(link.id, "2026-12-24", source);
    const page = await (await adminGet(`/links/${link.id}`)).text();
    for (const source of sources) expect(page).toContain(`${source}<`);
  });

  test("times are shown in the owner's time zone", async () => {
    const link = await create("arch");
    await adminPost("/settings", { statistics: "basic", time_zone: "Asia/Taipei", random_length: "6", plan: "free" });
    expect(await (await adminGet(`/links/${link.id}`)).text()).toContain("24 Dec 2026, 20:00");
  });

  test("the address for a source has the tag that is counted", async () => {
    await adminPost("/sources", { name: "discord", action: "add" });
    const link = await create("arch");
    const page = await (await adminGet(`/links/${link.id}`)).text();
    const address = /data-copy="([^"]*discord)"/.exec(page)?.[1] ?? "";
    expect(address).toBe("https://go.localhost/arch?tag=discord");
    await open(address.slice("https://go.localhost".length));
    expect(await env.DB.prepare("SELECT source FROM clicks").first("source")).toBe("discord");
  });

  test("a second page keeps the search and the order", async () => {
    for (let i = 0; i < 51; i++) await create(`n${i}`);
    const page = await (await adminGet("/?sort=name&text=n")).text();
    expect(page).toContain("Page 1 of 2");
    const next = /href="([^"]*)">Next</.exec(page)?.[1]?.replaceAll("&amp;", "&") ?? "";
    expect(next).toBe("/?text=n&sort=name&page=2");
    expect((await (await adminGet(next)).text()).match(/Select n\d+/g)).toStrictEqual(["Select n9"]);
  }, 30_000);

  test("a changed link moves to the top of “Last changed”", async () => {
    const [first, second] = [await create("first"), await create("second")];
    const order = async () =>
      [...(await (await adminGet("/?sort=changed")).text()).matchAll(/Select (first|second)/g)].map(
        (match) => match[1],
      );
    const at = (hour: number) => ({ world: { now: () => new Date(`2026-12-25T0${hour}:00:00Z`) } });
    await edit(second, { note: "x" }, at(1));
    expect(await order()).toStrictEqual(["second", "first"]);
    await edit(first, { note: "x" }, at(2));
    expect(await order()).toStrictEqual(["first", "second"]);
  });

  test("the box for passing values on shows what is saved, so another edit keeps it", async () => {
    const link = await create("arch");
    const box = async () =>
      /<input[^>]*name="pass_all"[^>]*>/.exec(await (await adminGet(`/links/${link.id}`)).text())?.[0];
    expect(await box()).not.toContain("checked");
    await edit(link, { pass_all: "on" });
    expect(await box()).toContain("checked");
  });

  test("clicks do not vanish when the time zone moves west", async () => {
    const link = await create("arch");
    const zone = (time_zone: string) =>
      adminPost("/settings", { statistics: "basic", time_zone, random_length: "6", plan: "free" });
    await zone("Pacific/Kiritimati");
    await open("/arch");
    await zone("America/Los_Angeles");
    for (const range of ["all", "7"])
      expect(await (await adminGet(`/links/${link.id}?range=${range}`)).text()).toContain("1</strong> click");
  });

  test("QR codes download under the link's name", async () => {
    const link = await create("docs/setup");
    const [svg, png] = [await adminGet(`/links/${link.id}/qr.svg`), await adminGet(`/links/${link.id}/qr.png`)];
    expect([svg.headers.get("content-type"), svg.headers.get("content-disposition")]).toStrictEqual([
      "image/svg+xml",
      'attachment; filename="docs-setup-qr.svg"',
    ]);
    expect([...new Uint8Array(await png.arrayBuffer()).slice(1, 4)]).toStrictEqual([80, 78, 71]);

    // Reads the code the way a phone does, and opens what it says.
    const picture = await svg.text();
    const size = Number(/viewBox="0 0 (\d+)/.exec(picture)?.[1]);
    const [scale, width] = [4, size * 4];
    const data = new Uint8ClampedArray(width * width * 4).fill(255);
    for (const [, x, y, length] of picture.matchAll(/M(\d+) (\d+)h(\d+)v1/g)) {
      for (let line = 0; line < scale; line++) {
        for (let column = 0; column < Number(length) * scale; column++) {
          data.set([0, 0, 0], ((Number(y) * scale + line) * width + Number(x) * scale + column) * 4);
        }
      }
    }
    const address = decodeQR({ width, height: width, data });
    expect(address).toBe("https://go.localhost/q/docs/setup");
    expect((await open(new URL(address).pathname)).status).toBe(302);
  });

  test("links can be put into a collection, one or many, and taken out again", async () => {
    const [one, two, three] = [await create("one"), await create("two"), await create("three")];
    const saved = await adminPost(`/links/${one.id}/collection`, { collection: "  Summer & sun ", was: "" });
    expect([saved.status, saved.headers.get("location")]).toStrictEqual([
      303,
      `/links/${one.id}?done=collection&change=${one.change_id}`,
    ]);
    const page = await (await adminGet(`/links/${one.id}?done=collection&change=${one.change_id}`)).text();
    expect(page).toContain("Collection saved.");
    expect(page).toContain('name="collection" value="Summer &amp; sun"');

    const chosen: [string, string][] = [one, two].map((link) => ["link", `${link.id} ${link.change_id}`]);
    const ask = await (await adminPost("/bulk", [["action", "collect"], ...chosen])).text();
    expect(ask).toContain("Put 2 links into a collection");
    expect(ask).toContain(`name="link" value="${one.id} Summer &amp; sun"`);
    const move = (name: string, was: Record<string, string>) =>
      adminPost("/bulk/collect", [
        ["collection", name],
        ...Object.entries(was).map(([id, collection]): [string, string] => ["link", `${id} ${collection}`]),
      ]);
    expect((await move("Winter", { [one.id]: "Summer & sun", [two.id]: "" })).headers.get("location")).toBe(
      "/?state=active&collection=Winter&done=collection",
    );
    const shown = await (await adminGet("/?collection=Winter")).text();
    expect(shown).toContain('<span class="badge">Winter</span>');
    expect(shown).toContain("/?state=deleted&amp;collection=Winter");
    const names = async (query: string) =>
      [...(await (await adminGet(`/?sort=name&${query}`)).text()).matchAll(/aria-label="Select ([a-z]+)"/g)].map(
        (match) => match[1],
      );
    expect(await names("collection=Winter")).toStrictEqual(["one", "two"]);
    expect(await names("collection=Winter&text=two")).toStrictEqual(["two"]);
    expect(await names("collection=Summer")).toStrictEqual([]);
    expect(await names("")).toStrictEqual(["one", "three", "two"]);

    // The link itself did not change, so a form that is open in another tab can still be saved.
    expect(await row(one.id)).toStrictEqual(one);
    const now = async () =>
      (await env.DB.prepare("SELECT name FROM collections ORDER BY name").all()).results.map((found) => found["name"]);
    // An old form must not undo what was chosen since, not even for one link of many.
    expect((await adminPost(`/links/${one.id}/collection`, { collection: "Old", was: "Summer & sun" })).status).toBe(
      409,
    );
    expect((await move("Old", { [three.id]: "", [two.id]: "" })).status).toBe(409);
    expect((await move("Old", { [three.id]: "", nothing: "" })).status).toBe(400);
    expect((await move("Old", { [three.id]: "", "00000000-0000-4000-8000-00000000dead": "" })).status).toBe(409);
    expect(await now()).toStrictEqual(["Winter", "Winter"]);
    // Sending the same form twice is no conflict.
    expect((await move("Winter", { [one.id]: "Summer & sun", [two.id]: "" })).status).toBe(303);

    for (const answer of [
      await move("x".repeat(51), { [three.id]: "" }),
      await adminPost(`/links/${three.id}/collection`, { collection: "x".repeat(51), was: "" }),
    ]) {
      expect([answer.status, (await answer.text()).includes(`value="${"x".repeat(51)}"`)]).toStrictEqual([400, true]);
    }
    await move("", { [one.id]: "Winter", [two.id]: "Winter" });
    expect(await now()).toStrictEqual([]);
    // Links from different collections would all move, so the page says that and suggests none.
    await move("Autumn", { [one.id]: "" });
    const mixed = await (await adminPost("/bulk", [["action", "collect"], ...chosen])).text();
    expect(mixed).toContain("These links are in different collections.");
    expect(mixed).toContain('name="collection" value=""');
    await move("a\n\tb", { [one.id]: "Autumn" });
    expect(await now()).toStrictEqual(["a b"]);
    await setState(three, "deleted");
    expect((await move("Bin", { [three.id]: "" })).headers.get("location")).toContain("state=deleted");
    await setState(await row(three.id), "active");
    await move("", { [three.id]: "Bin" });
    // Fifty characters, however many bytes they need.
    await move("🎁".repeat(50), { [three.id]: "" });
    expect(await names(`collection=${"🎁".repeat(50)}`)).toStrictEqual(["three"]);
  });

  test("the names of all collections are found without reading every link", async () => {
    for (const [index, name] of ["a", "b", "c"].entries()) {
      await setCollection(env.DB, [{ id: (await create(name)).id, was: "" }], index < 2 ? "Many" : "One");
    }
    expect(await listCollections(env.DB)).toStrictEqual(["Many", "One"]);
    const plan = await env.DB.prepare(`EXPLAIN QUERY PLAN ${COLLECTIONS}`).all<{ detail: string }>();
    expect(plan.results.map((step) => step.detail).filter((step) => step.includes("SCAN collections"))).toStrictEqual(
      [],
    );
  });

  describe("a link's clicks", () => {
    const add = (id: string, day: string, source: string, country: string, device: string, count: number) =>
      env.DB.prepare("INSERT INTO clicks VALUES (?1, ?2, 'arch', 'link', 'person', ?3, ?4, ?5, ?6)")
        .bind(id, day, source, country, device, count)
        .run();
    const total = (page: string) => Number(/<strong>([\d,]+)<\/strong> clicks?</.exec(page)?.[1]?.replace(",", ""));
    const statistics = async (id: string, query: string) => (await adminGet(`/links/${id}?${query}`)).text();

    test("can be shown between two days, both included", async () => {
      const link = await create("arch");
      for (const [index, day] of ["2026-11-01", "2026-11-02", "2026-11-05", "2026-11-06", "2026-12-24"].entries()) {
        await add(link.id, day, "", "TW", "phone", 10 ** index);
      }
      const shown = async (query: string) => total(await statistics(link.id, query));
      expect(await shown("from=2026-11-02&to=2026-11-05")).toBe(110);
      expect(await shown("from=2026-11-05&to=2026-11-02")).toBe(110);
      expect(await shown("from=2026-11-06")).toBe(11000);
      expect(await shown("to=2026-11-01")).toBe(1);
      // Days that do not exist are ignored, as the range is in an address that was typed by hand.
      expect(await shown("from=2026-02-30&to=&range=7")).toBe(10000);
      // Without a limit, the program would have to draw millions of days.
      const longest = await statistics(link.id, "from=0001-01-01&to=9999-12-31");
      expect(total(longest)).toBe(11111);
      expect(longest.split('class="place"').length).toBeLessThan(60);
      expect(await shown("from=9999-01-01&to=9999-12-31")).toBe(0);
      expect(await shown("from=9999-01-01")).toBe(0);
      const page = await statistics(link.id, "from=2026-11-02&to=2026-11-05");
      expect(page).toContain('name="from" value="2026-11-02"');
      expect(page).toContain('name="to" value="2026-11-05"');
    });

    test("have the same average, whichever way the same days are chosen", async () => {
      const link = await create("arch");
      await env.DB.prepare("DROP TRIGGER links_check_update").run();
      await env.DB.prepare("UPDATE links SET created_at = '2026-12-21T10:00:00.000Z' WHERE id = ?1")
        .bind(link.id)
        .run();
      await add(link.id, "2026-12-23", "youtube", "TW", "phone", 6);
      await add(link.id, "2026-12-24", "", "TW", "phone", 6);
      for (const query of ["range=all", "to=2026-12-24", "from=2026-12-21&to=2026-12-24", "from=0001-01-01"]) {
        expect(await statistics(link.id, query), query).toContain("<strong>3</strong> a day on average");
      }
    });

    test("of one day are only of that day, also after the time zone was moved", async () => {
      const link = await create("arch");
      await add(link.id, "2026-12-24", "", "TW", "phone", 10);
      await add(link.id, "2026-12-25", "", "TW", "phone", 4);
      expect(total(await statistics(link.id, "from=2026-12-24&to=2026-12-24"))).toBe(10);
      expect(total(await statistics(link.id, "from=2026-12-24"))).toBe(14);
    });

    test("can be limited to a source, country or device, also to clicks without one", async () => {
      const link = await create("arch");
      await add(link.id, "2026-12-24", "youtube", "TW", "phone", 1);
      await add(link.id, "2026-12-24", "", "TW", "computer", 10);
      await add(link.id, "2026-12-23", "youtube", "", "computer", 100);
      const shown = async (query: string) => total(await statistics(link.id, query));
      expect(await shown("source=youtube")).toBe(101);
      expect(await shown("source=")).toBe(10);
      expect(await shown("country=TW")).toBe(11);
      expect(await shown("country=")).toBe(100);
      expect(await shown("device=computer&country=TW")).toBe(10);
      expect(await shown("source=' OR 1=1 --")).toBe(0);
      expect(await statistics(link.id, "source=nothing")).toContain("No clicks match");

      // Every other choice stays when one is changed.
      const page = await statistics(link.id, "range=7&country=TW");
      const links = [...page.matchAll(/href="([^"]*#clicks)"/g)].map((match) => match[1]!.replaceAll("&amp;", "&"));
      const start = `/links/${link.id}?`;
      expect(links).toContain(`${start}range=90&country=TW#clicks`);
      expect(links).toContain(`${start}range=7&source=youtube&country=TW#clicks`);
      expect(links).toContain(`${start}range=7&source=&country=TW#clicks`);
      expect(links).toContain(`${start}range=7#clicks`);
      expect(page).toContain('type="hidden" name="country" value="TW"');
      const weeks = await statistics(link.id, "range=90&unit=Week");
      expect(weeks).toContain(`${start}range=7&amp;unit=Week#clicks`);
      expect(weeks).toContain('type="hidden" name="unit" value="Week"');
    });

    test("can be added up by day, week or month", async () => {
      const link = await create("arch");
      await add(link.id, "2026-12-24", "", "TW", "phone", 1);
      const unit = async (query: string) =>
        /aria-label="Clicks per (\w+)\./.exec(await statistics(link.id, query))?.[1];
      expect(await unit("range=90")).toBe("week");
      expect(await unit("range=90&unit=Day")).toBe("day");
      expect(await unit("range=90&unit=Month")).toBe("month");
      expect(await unit("range=90&unit=Year")).toBe("week");
      // A thousand bars would be too thin to see.
      expect(await unit("from=2024-01-01&unit=Day")).toBe("month");
    });
  });

  test("the best day has a year if it was not this year", async () => {
    const link = await create("arch");
    const add = "INSERT INTO clicks VALUES (?1, ?2, 'arch', 'link', 'person', '', 'TW', 'phone', ?3)";
    await env.DB.batch([
      env.DB.prepare(add).bind(link.id, "2024-03-03", 5),
      env.DB.prepare(add).bind(link.id, "2026-12-24", 4),
    ]);
    const text = async (range: string) => (await adminGet(`/links/${link.id}?range=${range}`)).text();
    expect(await text("all")).toContain("on the best day, 3 Mar 2024<");
    expect(await text("7")).toContain("on the best day, 24 Dec<");
    expect(await text("7&from=2024-03-01&to=2024-03-31")).toContain("on the best day, 3 Mar 2024<");
  });

  test("details stay on only as long as nobody chooses another level", async () => {
    const stored = () => env.DB.prepare("SELECT value FROM settings WHERE key = 'details'").first("value");
    const save = (now: Record<string, string>, was: Record<string, string>) =>
      adminPost("/settings", {
        time_zone: "UTC",
        random_length: "6",
        plan: "free",
        ...now,
        ...Object.fromEntries(Object.entries(was).map(([key, value]) => [`was_${key}`, value])),
      });
    const full = { statistics: "basic", details: "on" };
    const basic = { statistics: "basic", details: "off" };
    expect(await stored()).toBe("off");
    await save(full, basic);
    expect(await stored()).toBe("on");
    // A tab from before details existed, which changes something else.
    await save({ statistics: "basic", random_length: "9" }, { statistics: "basic" });
    expect(await stored()).toBe("on");
    await save(basic, full);
    expect(await stored()).toBe("off");

    for (const off of [
      { statistics: "off" },
      { statistics: "off", details: "off" },
      { statistics: "off", details: "on" },
    ]) {
      await save(full, { statistics: "off", details: "off" });
      expect(await stored()).toBe("on");
      // This tab was opened before the details were turned on.
      await save(off, basic);
      expect(await stored(), JSON.stringify(off)).toBe("off");
    }
    await env.DB.prepare("UPDATE settings SET value = 'on' WHERE key = 'details'").run();
    await save({ statistics: "basic" }, { statistics: "off" });
    expect(await stored()).toBe("off");
  });

  test("the language and the details take only known values", async () => {
    const form = { statistics: "basic", time_zone: "UTC", random_length: "6", plan: "free" };
    const stored = () => env.DB.prepare("SELECT value FROM settings WHERE key = 'language'").first("value");
    for (const language of ["zh-TW", "en", "auto"]) {
      expect((await adminPost("/settings", { ...form, language })).status).toBe(303);
      expect(await stored()).toBe(language);
      expect(await (await adminGet("/settings")).text()).toContain(`name="was_language" value="${language}"`);
    }
    expect((await adminPost("/settings", { ...form, language: "xx" })).status).toBe(400);
    expect((await adminPost("/settings", { ...form, details: "yes" })).status).toBe(400);
    expect(await stored()).toBe("auto");
  });

  test("a time zone with a typing mistake loses no other setting", async () => {
    const was = { was_statistics: "basic", was_time_zone: "UTC", was_random_length: "6", was_plan: "free" };
    const typed = { statistics: "off", time_zone: "Asia/Taipe", random_length: "9", plan: "paid" };
    const answer = await adminPost("/settings", { ...was, ...typed });
    expect(answer.status).toBe(400);
    const page = await answer.text();
    for (const [name, value] of Object.entries(was)) expect(page).toContain(`name="${name}" value="${value}"`);
    expect(page).toMatch(/name="statistics" value="off" checked/);
    expect(page).toMatch(/name="time_zone" value="Asia\/Taipe"/);
    expect(page).toMatch(/name="random_length" value="9"/);
    expect(page).toMatch(/<option value="paid" selected/);
  });

  test("a tab from before a setting existed cannot change it, also after a typing mistake", async () => {
    const old = { statistics: "basic", random_length: "6", plan: "free" };
    await adminPost("/settings", { ...old, time_zone: "UTC", search_engines: "show" });
    const page = await (await adminPost("/settings", { ...old, time_zone: "UTCC", was_time_zone: "UTC" })).text();
    expect(page).toContain('name="was_search_engines" value="show"');
    expect(page).toMatch(/<option value="show" selected/);
  });

  test("a QR code downloads as its page showed it, also after another tab renamed the link", async () => {
    const link = await create("before");
    const download = /href="([^"]+qr\.svg[^"]*)"/.exec(await (await adminGet(`/links/${link.id}`)).text())![1]!;
    const shown = await (await adminGet(download)).text();
    await edit(link, { name: "after" });
    const later = await adminGet(download);
    expect(later.headers.get("content-disposition")).toBe('attachment; filename="before-qr.svg"');
    expect(await later.text()).toBe(shown);
    // An address from an older page names no change.
    const plain = await adminGet(`/links/${link.id}/qr.svg`);
    expect(plain.headers.get("content-disposition")).toBe('attachment; filename="after-qr.svg"');
  });

  test("warns before the free plan's daily limit", async () => {
    await env.DB.prepare("INSERT INTO requests VALUES ('2026-12-24', 49950)").run();
    expect(await (await adminGet("/")).text()).not.toContain("all links stop");
    await env.DB.prepare("UPDATE requests SET count = 50000").run();
    expect(await (await adminGet("/")).text()).toContain("About 50,000 requests today");
    await env.DB.prepare("UPDATE settings SET value = 'paid' WHERE key = 'plan'").run();
    expect(await (await adminGet("/")).text()).not.toContain("all links stop");
  });

  test("sources and settings are checked", async () => {
    expect((await adminPost("/sources", { name: "?", action: "add" })).status).toBe(400);
    expect(
      (await adminPost("/settings", { statistics: "basic", time_zone: "Mars/Base", random_length: "6", plan: "free" }))
        .status,
    ).toBe(400);
    expect(
      (await adminPost("/settings", { statistics: "everything", time_zone: "UTC", random_length: "6", plan: "free" }))
        .status,
    ).toBe(400);
    await adminPost("/sources", { name: "discord", action: "add" });
    await adminPost("/sources", { name: "discord", action: "add" });
    expect((await env.DB.prepare("SELECT name FROM sources").all()).results).toStrictEqual([{ name: "discord" }]);
    await adminPost("/sources", { name: "discord", action: "remove" });
    expect((await env.DB.prepare("SELECT name FROM sources").all()).results).toStrictEqual([]);
  });

  test("a failing database shows an error page, not a crash", async () => {
    const response = await adminGet("/", { db: withFault(env.DB, "fails") });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("D1_ERROR");
  });
});
