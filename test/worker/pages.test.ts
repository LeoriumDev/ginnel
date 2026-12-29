import { env } from "cloudflare:workers";
import { describe, expect, test } from "vitest";
import { type NewChange, saveChanges } from "../../src/links/store.ts";
import type { Values } from "../../src/links/values.ts";
import { withFault } from "../support/faults.ts";
import { Page } from "../support/page.ts";
import { ADMIN, adminGet, adminPost, create, edit, open, row, send, setState } from "../support/site.ts";

// Everything here goes through the pages: forms are read from the HTML, filled in and sent as they are.

const states = async (): Promise<Record<string, string>> => {
  const { results } = await env.DB.prepare("SELECT name, state FROM links").all<{ name: string; state: string }>();
  return Object.fromEntries(results.map((link) => [link.name, link.state]));
};

/** Many links at once, saved directly because only the pages that show them matter. */
async function many(names: string[], values: Partial<Values> = {}): Promise<void> {
  const changes = names.map((name, index): NewChange => ({
    linkId: crypto.randomUUID(),
    changeId: crypto.randomUUID(),
    previousId: null,
    by: "me",
    at: new Date(Date.UTC(2026, 11, 1, 0, index)),
    values: { name, url: `https://example.com/${name}`, note: "", state: "active", pass: "utm", ...values },
  }));
  expect(await saveChanges(env.DB, changes)).toStrictEqual({ ok: true });
}

describe("a new link", () => {
  test("gets every value from the form", async () => {
    const page = await (
      await Page.open("/")
    ).press("Create link", { url: "https://example.com/a?b=1&c=2", name: "arch", note: 'for "me" & you' });
    expect(page.message()).toBe("Link created.");
    expect(page.fields("Save changes").slice(2)).toStrictEqual([
      ["url", "https://example.com/a?b=1&c=2"],
      ["name", "arch"],
      ["note", 'for "me" & you'],
    ]);
    expect((await open("/arch")).headers.get("location")).toBe("https://example.com/a?b=1&c=2");
  });

  test("after a mistake only the mistake has to be corrected", async () => {
    const refused = await (await Page.open("/")).press("Create link", { url: "mailto:a", name: "arch", note: "keep" });
    expect([refused.status, refused.message()]).toStrictEqual([400, expect.stringContaining("http:// or https://")]);
    expect(Object.fromEntries(refused.fields("Create link"))).toMatchObject({
      url: "mailto:a",
      name: "arch",
      note: "keep",
    });
    const page = await refused.press("Create link", { url: "example.com" });
    expect(page.message()).toBe("Link created.");
    expect(await row(page.path.slice("/links/".length, "/links/".length + 36))).toMatchObject({
      name: "arch",
      url: "https://example.com/",
      note: "keep",
    });
  });

  test("a pasted text that is too long is refused, not cut off", async () => {
    const [url, note] = [`https://example.com/?${"a".repeat(4070)}&id=42`, "n".repeat(1001)];
    const blank = await Page.open("/");
    const existing = await Page.open(
      `/links/${(await blank.press("Create link", { url: "example.com" })).path.slice(7, 43)}`,
    );
    // Browsers silently keep only the first part of a pasted text if the field has a limit.
    for (const [page, button] of [
      [blank, "Create link"],
      [existing, "Save changes"],
    ] as const) {
      expect(page.limits(button)).toStrictEqual({});
      const long = await page.press(button, { url });
      expect([long.status, long.message()]).toStrictEqual([400, expect.stringContaining("too long")]);
      expect(Object.fromEntries(long.fields(button))["url"]).toBe(url);
      expect((await page.press(button, { url: "example.com", note })).message()).toContain("at most 1,000");
      const name = "x".repeat(101);
      expect((await page.press(button, { url: "example.com", name })).message()).toContain("at most 100");
    }
    const sources = await Page.open("/sources");
    expect(sources.limits("Add source")).toStrictEqual({});
    expect((await sources.press("Add source", { name: "x".repeat(33) })).message()).toContain("at most 32");
  });

  test("sent again after the link was edited, it does not make a second link", async () => {
    const random = (byte: number) => ({ world: { randomBytes: (count: number) => new Uint8Array(count).fill(byte) } });
    const page = await Page.open("/");
    // The answer to the first try is lost, and another tab edits the link before the second.
    const sent = page.fields("Create link", { url: "https://example.com/book", note: "mine" });
    await adminPost("/links", sent, random(8));
    await edit(await row(Object.fromEntries(sent)["link_id"]!), { note: "edited" });
    const again = await page.press("Create link", { url: "https://example.com/book", note: "mine" }, random(9));
    expect(again.message()).toContain("This change was saved, but the link was changed again");
    // A used form with other values is still a mistake.
    const other = await page.press("Create link", { url: "https://example.com/other" }, random(9));
    expect([other.status, other.message()]).toStrictEqual([409, expect.stringContaining("already used")]);
    expect(await states()).toStrictEqual({ bbbbbb: "active" });
  });

  test(
    "sent again after more edits than the page shows, it still does not make a second link",
    { timeout: 30_000 },
    async () => {
      const random = (byte: number) => ({
        world: { randomBytes: (count: number) => new Uint8Array(count).fill(byte) },
      });
      const page = await Page.open("/");
      const values = { url: "https://example.com/book" };
      const sent = page.fields("Create link", values);
      await adminPost("/links", sent, random(8));
      const link = await row(Object.fromEntries(sent)["link_id"]!);
      for (let count = 0; count < 100; count++) await edit(await row(link.id), { note: `edit ${count}` });
      const again = await page.press("Create link", values, random(9));
      expect([again.status, again.message()]).toStrictEqual([200, expect.stringContaining("This change was saved")]);
      // The same holds for an old edit that is sent again.
      const old = await Page.open(`/links/${link.id}`);
      const edited = old.fields("Save changes", { note: "old" });
      await adminPost(`/links/${link.id}`, edited);
      for (let count = 0; count < 100; count++) await edit(await row(link.id), { note: `later ${count}` });
      expect((await old.press("Save changes", { note: "old" })).message()).toContain("This change was saved");
      // Now the old form no longer matches the link's state, which makes the save itself fail.
      await setState(await row(link.id), "deleted");
      const refused = await old.press("Save changes", { note: "old" });
      expect([refused.status, refused.message()]).toStrictEqual([
        409,
        expect.stringContaining("This change was saved"),
      ]);
      expect(await states()).toStrictEqual({ bbbbbb: "deleted" });
    },
  );

  test("used again without the chosen name, it does not claim to have made a random one", async () => {
    const page = await Page.open("/");
    const values = { url: "https://example.com/", note: "" };
    const made = await page.press("Create link", { ...values, name: "docs/setup" });
    for (const url of [values.url, "https://example.com/new"]) {
      await edit(await row(made.path.slice(7, 43)), { url });
      const again = await page.press("Create link", { ...values, name: "" });
      expect([again.status, again.message()]).toStrictEqual([409, expect.stringContaining("already used")]);
    }
  });
});

describe("the page of one link", () => {
  test("after a conflict it repeats every value that was not saved", async () => {
    const link = await create("arch");
    const old = await Page.open(`/links/${link.id}`);
    await edit(link, { note: "newer" });
    const mine = { name: "mine", url: "https://example.com/mine", note: "my note" };
    const refused = await old.press("Save changes", { ...mine, pass_all: true });
    expect(refused.message()).toContain(
      "Your version was: mine https://example.com/mine my note Pass on every value visitors add after “?”: yes",
    );
    // The box now shows what the other tab saved, so an empty one has to be repeated as well.
    await edit(await row(link.id), { pass_all: "on" });
    expect((await old.press("Save changes", mine)).message()).toContain(
      "Pass on every value visitors add after “?”: no",
    );
  });

  test("shows a link and its history as they were at the same moment", async () => {
    const link = await create("arch");
    const saved = (await setState(link, "blocked")).headers.get("location")!;
    // Another tab unblocks the link while this page is being made.
    let once = async () => {
      once = async () => {};
      await setState(await row(link.id), "active");
    };
    const db = {
      prepare: (sql: string) => env.DB.prepare(sql),
      batch: async (statements: D1PreparedStatement[]) => {
        await once();
        return env.DB.batch(statements);
      },
    } as unknown as D1Database;
    const page = await Page.open(saved, { db });
    expect(page.rows("history")[0]?.at(-1)).toBe("Active");
    expect(page.each("span", "badge")).toStrictEqual([]);
    expect(page.message()).toContain("the link was changed again since");
  });

  test("every button does what it says", async () => {
    const link = await create("arch");
    let page = await Page.open(`/links/${link.id}`);
    for (const [button, message, state, status] of [
      ["Delete", "Link deleted.", "deleted", 404],
      ["Bring back", "The link works again.", "active", 302],
      ["Block as dangerous", "Link blocked.", "blocked", 410],
      ["Unblock", "The link works again.", "active", 302],
    ] as const) {
      page = await page.press(button);
      expect(page.message()).toContain(message);
      expect((await row(link.id)).state).toBe(state);
      expect((await open("/arch")).status).toBe(status);
      expect(page.each("span", "badge")).toStrictEqual(
        state === "active" ? [] : [state === "deleted" ? "Deleted" : "Blocked"],
      );
    }
  });

  test("saving without a change keeps every value, and each field changes its own", async () => {
    const link = await create("arch", "https://example.com/?a=1&b=2", { note: "line one\nline <two>" });
    await edit(link, { pass_all: "on" });
    const values = async () => {
      const { name, url, note, pass, state } = await row(link.id);
      return { name, url, note, pass, state };
    };
    const now = {
      name: "arch",
      url: "https://example.com/?a=1&b=2",
      note: "line one\nline <two>",
      pass: "all",
      state: "active",
    };
    let page = await (await Page.open(`/links/${link.id}`)).press("Save changes");
    expect(await values()).toStrictEqual(now);
    for (const [field, sent, saved] of [
      ["name", "new", { name: "new" }],
      ["url", "https://example.org/x", { url: "https://example.org/x" }],
      ["note", "other", { note: "other" }],
      ["pass_all", false, { pass: "utm" }],
    ] as const) {
      page = await page.press("Save changes", { [field]: sent });
      expect(page.message()).toBe("Changes saved.");
      Object.assign(now, saved);
      expect(await values()).toStrictEqual(now);
    }
  });

  test("a refused edit keeps everything that was typed", async () => {
    await create("taken");
    const link = await create("arch");
    const typed = { url: "https://example.com/typed", note: "typed", pass_all: true };
    for (const [name, status] of [
      ["bad!", 400],
      ["taken", 409],
    ] as const) {
      const page = await (await Page.open(`/links/${link.id}`)).press("Save changes", { ...typed, name });
      expect(page.status).toBe(status);
      const { previous_id: _, change_id: __, ...kept } = Object.fromEntries(page.fields("Save changes"));
      expect(kept).toStrictEqual({ url: typed.url, name, note: "typed", pass_all: "on" });
      if (status === 409) await page.press("Save changes", { name: "good" });
    }
    expect(await row(link.id)).toMatchObject({ name: "good", url: typed.url, note: "typed", pass: "all" });
  });

  test("the history shows each change with its own values, the newest first", async () => {
    const link = await create("one", "https://example.com/1", { note: "first" });
    const at = (hour: number) => ({ world: { now: () => new Date(`2026-12-24T${hour}:30:00Z`) } });
    await edit(
      link,
      { name: "two", url: "https://example.com/2", note: "", pass_all: "on" },
      {
        ...at(13),
        email: "second.owner@example.com",
      },
    );
    await setState(await row(link.id), "blocked", at(14));
    const page = await Page.open(`/links/${link.id}`);
    expect(page.rows("history")).toStrictEqual([
      ["24 Dec 2026, 14:30 owner@example.com", "/two", "https://example.com/2 Passes all “?…” values on", "Blocked"],
      [
        "24 Dec 2026, 13:30 second.owner@example.com",
        "/two",
        "https://example.com/2 Passes all “?…” values on",
        "Active",
      ],
      ["24 Dec 2026, 12:00 owner@example.com", "/one", "https://example.com/1 first", "Active"],
    ]);
    expect(page.text).not.toContain("Only the last 100");
  });

  test("of a long history the newest hundred changes are shown", async () => {
    const link = await create("arch");
    const changes = Array.from({ length: 100 }, () => crypto.randomUUID());
    await saveChanges(
      env.DB,
      changes.map((changeId, index) => ({
        linkId: link.id,
        changeId,
        previousId: changes[index - 1] ?? link.change_id,
        by: "me",
        at: new Date("2026-12-24T12:00:00Z"),
        values: { name: "arch", url: "https://example.com/", note: `note ${index}`, state: "active", pass: "utm" },
      })),
    );
    const page = await Page.open(`/links/${link.id}`);
    const notes = page.rows("history").map((cells) => cells[2]);
    expect([notes.length, notes[0], notes.at(-1)]).toStrictEqual([
      100,
      "https://example.com/ note 99",
      "https://example.com/ note 0",
    ]);
    expect(page.text).toContain("Only the last 100");
  });

  test("offers one address per source, and the QR code opens the link", async () => {
    let page = await (await Page.open("/sources")).press("Add source", { name: "youtube" });
    await page.press("Add source", { name: "discord" });
    const link = await create("arch");
    page = await Page.open(`/links/${link.id}`);
    expect(page.attribute("button", "data-copy")).toStrictEqual([
      "https://go.localhost/arch",
      "https://go.localhost/arch?tag=discord",
      "https://go.localhost/arch?tag=youtube",
    ]);
    expect(page.text).toContain("discord go.localhost/arch ?tag= discord".replaceAll(" ?tag= ", "?tag="));
    // The logo comes first. It stands next to the name "Ginnel", so its description is empty.
    expect(page.attribute("img", "alt")).toStrictEqual(["", "QR code for https://go.localhost/arch"]);
  });
});

describe("statistics", () => {
  const add = (
    id: string,
    clicks: Partial<Record<"day" | "name" | "via" | "kind" | "source" | "country" | "device", string>>,
    count: number,
  ) => {
    const all = {
      day: "2026-12-24",
      name: "arch",
      via: "link",
      kind: "person",
      source: "",
      country: "TW",
      device: "phone",
      ...clicks,
    };
    return env.DB.prepare("INSERT INTO clicks VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)")
      .bind(id, all.day, all.name, all.via, all.kind, all.source, all.country, all.device, count)
      .run();
  };

  const createdOn = (day: string) => ({ world: { now: () => new Date(`${day}T12:00:00Z`) } });

  // Every sum below is different within its table, so no number can stand in for another.
  async function sample(): Promise<string> {
    const { id } = await create("arch", "https://example.com/", {}, createdOn("2026-06-01"));
    await add(id, { source: "youtube" }, 40);
    await add(id, { via: "qr", name: "old", country: "JP", device: "desktop" }, 25);
    await add(id, { day: "2026-12-20", source: "discord", country: "US" }, 20);
    await add(id, { day: "2026-12-01", via: "qr", source: "youtube", country: "", device: "tablet" }, 15);
    await add(id, { day: "2026-10-25" }, 9);
    await add(id, { day: "2026-06-01" }, 4);
    await add(id, { kind: "bot" }, 7);
    await add(id, { kind: "preview" }, 5);
    await add(id, { kind: "prefetch" }, 3);
    return id;
  }

  test("every number on the page is the right one", async () => {
    const page = await Page.open(`/links/${await sample()}`);
    expect(page.current("Range")).toBe("28 days");
    expect(page.text).toContain("100 clicks 3.6 a day on average 65 on the best day, 24 Dec 40 through the QR code");
    expect(page.rows("Source")).toStrictEqual([
      ["youtube", "55 55%"],
      ["No tag", "25 25%"],
      ["discord", "20 20%"],
    ]);
    expect(page.rows("Country")).toStrictEqual([
      ["Taiwan", "40 40%"],
      ["Japan", "25 25%"],
      ["United States", "20 20%"],
      ["Unknown", "15 15%"],
    ]);
    expect(page.rows("Device")).toStrictEqual([
      ["Phone", "60 60%"],
      ["Desktop", "25 25%"],
      ["Tablet", "15 15%"],
    ]);
    expect(page.rows("Opened through")).toStrictEqual([
      ["Short link", "60 60%"],
      ["QR address", "40 40%"],
    ]);
    expect(page.rows("Name used")).toStrictEqual([
      ["/arch", "75 75%"],
      ["/old", "25 25%"],
    ]);
    expect(page.text).toContain("Not included: Bots 7, Link previews 5, Loaded in advance by a browser 3.");
  });

  test("the average counts only the days on which the link existed", async () => {
    for (const [name, created, firstClick, averages] of [
      // Three days old, with the first click on its second day.
      ["new", "2026-12-22", "2026-12-23", ["4", "4", "4", "4"]],
      // Older than two of the ranges. "All time" also counts the 86 days before the first click.
      ["old", "2026-09-16", "2026-12-11", ["0.9", "0.4", "0.1", "0.1"]],
      // After the time zone was moved, a click can belong to the day before its link was created.
      ["moved", "2026-12-24", "2026-12-23", ["6", "6", "6", "6"]],
    ] as const) {
      const { id } = await create(name, "https://example.com/", {}, createdOn(created));
      await add(id, { name, day: "2026-12-24" }, 6);
      await add(id, { name, day: firstClick }, 6);
      let page = await Page.open(`/links/${id}`);
      const seen = [];
      for (const range of ["7 days", "28 days", "90 days", "All time"]) {
        page = await page.follow(range);
        seen.push(/([\d.]+) a day on average/.exec(page.text)?.[1]);
      }
      expect(seen, name).toStrictEqual(averages);
    }
  });

  test("bars are as long as their share, and in the list as high as their day", async () => {
    const id = await sample();
    const page = await Page.open(`/links/${id}`);
    const widths = page.attribute("rect", "width").filter((width) => /^\d+\.\d%$/.test(width));
    expect(widths).toStrictEqual([
      "100.0%",
      "45.5%",
      "36.4%",
      "100.0%",
      "62.5%",
      "50.0%",
      "37.5%",
      "100.0%",
      "41.7%",
      "25.0%",
      "100.0%",
      "66.7%",
      "100.0%",
      "33.3%",
    ]);
    // Days without a click are flat lines. The highest day fills the height, and 20 of 65 a third of it.
    const bars = (await Page.open("/")).attribute("path", "d").find((shape) => shape.includes("27h8")) ?? "";
    expect(bars.split("z").map((bar) => bar.split("a")[0])).toStrictEqual([
      "M0 27h8v1h-8",
      "M10 27h8v1h-8",
      "M20 28V23.4",
      "M30 27h8v1h-8",
      "M40 27h8v1h-8",
      "M50 27h8v1h-8",
      "M60 28V4.0",
      "",
    ]);
  });

  test("weeks are named by their first day, and an unusual country is not a mistake", async () => {
    const id = await sample();
    await add(id, { country: "T1" }, 1);
    await add(id, { country: "A1" }, 2);
    const page = await (await Page.open(`/links/${id}`)).follow("Weeks");
    expect(page.rows("Week")).toStrictEqual([
      ["Week of 18 Dec", "88"],
      ["Week of 11 Dec", "0"],
      ["Week of 4 Dec", "0"],
      ["Week of 27 Nov", "15"],
    ]);
    expect(page.each("text", "tick")).toStrictEqual(["27 Nov", "4 Dec", "11 Dec", "18 Dec"]);
    expect(page.rows("Country").slice(-2)).toStrictEqual([
      ["A1", "2 2%"],
      ["Tor network", "1 1%"],
    ]);
  });

  test("text in the chart stays inside it", async () => {
    const page = await (await Page.open(`/links/${await sample()}`)).follow("28 days");
    const anchors = page.attribute("text", "text-anchor");
    expect([anchors[0], anchors[anchors.length >> 1], anchors.at(-1)]).toStrictEqual(["start", "middle", "end"]);
    expect([page.attribute("text", "x")[0], page.attribute("text", "x").at(-1)]).toStrictEqual(["0.000%", "100.000%"]);
    expect(page.each("text", "tick")).toStrictEqual(["3 Dec", "10 Dec", "17 Dec", "24 Dec"]);
  });

  test("a link without visits says what will appear, and nothing about bots", async () => {
    const page = await Page.open(`/links/${(await create("arch")).id}`);
    expect(page.text).toContain("0 clicks Once people open the link");
    expect(page.text).not.toContain("Not included");
    expect(page.text).not.toContain("Old names");
    expect(page.attribute("a", "href").filter((address) => address === "https://example.com/")).toHaveLength(1);
    expect((await page.follow("Add your sources")).path).toBe("/sources");
  });

  test("each range counts its own days", async () => {
    const id = await sample();
    let page = await Page.open(`/links/${id}`);
    for (const [range, total] of [
      ["7 days", 85],
      ["28 days", 100],
      ["90 days", 109],
      ["All time", 113],
    ] as const) {
      page = await page.follow(range);
      expect(page.current("Range")).toBe(range);
      expect(page.text).toContain(`Clicks 7 days 28 days 90 days All time Other days From To Show ${total} clicks`);
    }
  });

  test("the chart has one bar per day, as high as its number", async () => {
    const page = await (await Page.open(`/links/${await sample()}`)).follow("7 days");
    const days = [
      ["24 Dec", "65"],
      ["23 Dec", "0"],
      ["22 Dec", "0"],
      ["21 Dec", "0"],
      ["20 Dec", "20"],
      ["19 Dec", "0"],
      ["18 Dec", "0"],
    ];
    expect(page.rows("Day")).toStrictEqual(days);
    expect(page.each("text", "tip")).toStrictEqual(days.map((cells) => cells.join(": ")).toReversed());
    expect(page.each("div", "scale")).toStrictEqual(["80 40 0"]);
    // The scale ends at 80 and the chart is 200 high.
    expect(page.attribute("rect", "height").filter((height) => height.includes("."))).toStrictEqual([
      "0.0",
      "0.0",
      "50.0",
      "0.0",
      "0.0",
      "0.0",
      "162.5",
    ]);
  });

  test("a long list is complete, and few clicks have no percentages", async () => {
    const { id } = await create("arch");
    for (let i = 1; i <= 10; i++) await add(id, { day: "2026-12-23", source: `s${i}` }, i === 10 ? 2 : 1);
    const page = await Page.open(`/links/${id}`);
    expect(page.rows("Source")).toStrictEqual([
      ["s10", "2"],
      ...["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"].map((source) => [source, "1"]),
    ]);
    expect(page.text).toContain("2 more");
  });
});

describe("the list", () => {
  test("offers the form for a new link, and explains an empty list", async () => {
    const newButtons = (page: Page) => page.attribute("button", "popovertarget").length;
    const nothing = await Page.open("/");
    expect(nothing.text).toContain("No links yet");
    // One in the heading, one below the text, and "Cancel".
    expect(newButtons(nothing)).toBe(3);
    expect((await Page.open("/?text=x")).text).toContain("No links match");
    await create("arch");
    const page = await Page.open("/?state=deleted");
    expect(page.text).toContain("No deleted links");
    expect(newButtons(page)).toBe(2);
    const refused = await page.press("Create link", { url: "" });
    expect([refused.status, newButtons(refused)]).toStrictEqual([400, 0]);
  });

  test("a row shows the values of its own link", async () => {
    await create("one", "https://www.example.com/1", { note: "first" });
    await create("two", "http://example.org/2");
    const page = await Page.open("/?sort=name");
    expect(page.rows("links")).toStrictEqual([
      ["", "one example.com/1", "first", "24 Dec", "0"],
      ["", "two example.org/2", "", "24 Dec", "0"],
    ]);
    expect(page.attribute("button", "data-copy")).toStrictEqual([
      "https://go.localhost/one",
      "https://go.localhost/two",
    ]);
    expect(page.text).not.toContain("Page 1 of");
    expect((await page.follow("two")).fields("Save changes")).toContainEqual(["url", "http://example.org/2"]);
  });

  test("searching stays in the open tab, keeps the order, and every count follows the search", async () => {
    await many(["red-1", "red-2", "blue-1"]);
    await many(["red-3", "blue-2", "blue-3"], { state: "blocked" });
    await many(["red-4"], { state: "deleted" });
    let page = await (await Page.open("/?sort=name")).follow("Blocked 3");
    expect(page.fields("Search")).toStrictEqual([
      ["text", ""],
      ["state", "blocked"],
      ["sort", "name"],
    ]);
    page = await page.press("Search", { text: "blue" });
    expect(page.current("Show links that are")).toBe("Blocked 2");
    expect(page.rows("links").map((cells) => cells[1])).toStrictEqual([
      "blue-2 example.com/blue-2",
      "blue-3 example.com/blue-3",
    ]);
    page = await page.press("Search", { text: "red", sort: "Newest" });
    expect(page.fields("Search")).toStrictEqual([
      ["text", "red"],
      ["state", "blocked"],
      ["sort", "newest"],
    ]);
    for (const [tab, names] of [
      ["Active 2", ["red-2", "red-1"]],
      ["Deleted 1", ["red-4"]],
      ["Blocked 1", ["red-3"]],
    ] as const) {
      page = await page.follow(tab);
      expect(page.current("Show links that are")).toBe(tab);
      expect(page.rows("links").map((cells) => cells[1]?.split(" ")[0])).toStrictEqual(names);
    }
  });

  test("finds a link by its address, as it is shown, copied or scanned", async () => {
    await create("docs/setup", "https://example.com/1");
    await create("other", "https://example.org/docs");
    const found = async (text: string) =>
      (await (await Page.open("/?sort=name")).press("Search", { text })).rows("links").map((cells) => cells[1]);
    const setup = "docs/setup example.com/1";
    for (const text of [
      "docs/setup",
      "/docs/setup",
      "/Docs/",
      "go.localhost/docs/setup",
      "https://go.localhost/docs/setup",
      "https://GO.localhost/docs/setup/?tag=discord",
      "https://go.localhost/q/docs/setup",
      "https://go.localhost:443/docs/setup",
      "http://go.localhost:8787/docs/setup",
    ])
      expect(await found(text), text).toContain(setup);
    // "q" is no name, but the start of some.
    await create("quick", "https://example.com/2");
    for (const text of ["/q", "go.localhost/q", "https://go.localhost/q"])
      expect(await found(text), text).toStrictEqual(["quick example.com/2"]);
    expect(await found("/docs")).toStrictEqual([setup, "other example.org/docs"]);
    expect(await found("go.localhost/docs/setup")).toStrictEqual([setup]);
    // Without a name in it, the text is only looked for as it is.
    await create("video", "https://example.org/?id=42");
    expect(await found("/?id=42")).toStrictEqual(["video example.org/?id=42"]);
    for (const text of ["/#top", "/?no-such", "https://go.localhost/", "go.localhost/?tag=discord"])
      expect((await (await Page.open("/")).press("Search", { text })).text, text).toContain("No links match");
  });

  test("finds a destination as it was typed, although it is saved in another spelling", async () => {
    await create("wiki", "https://zh.wikipedia.org/wiki/捷運#路線");
    await create("german", "https://münchen.example/Straße?a=ü");
    await create("quote", "https://example.com?ref=it's|here");
    await create("other", "https://example.com/");
    await create("inside", "https://sub.example.net/");
    await create("exact", "https://example.net/");
    await create("anchor", "https://example.com#top");
    await create("post", "https://example.org/post?id=42");
    await create("folder", "https://example.org/post/?id=42");
    for (const [text, name] of [
      ["https://example.net/", "exact"],
      ["https://example.net", "exact"],
      ["https://MÜNCHEN.example", "german"],
      ["捷運", "wiki"],
      ["zh.wikipedia.org/wiki/捷運", "wiki"],
      ["https://zh.wikipedia.org/wiki/捷運#路線", "wiki"],
      ["münchen", "german"],
      ["münchen.example/Straße", "german"],
      ["https://münchen.example/Straße?a=ü", "german"],
      ["https://example.com?ref=it's|here", "quote"],
      ["HTTPS://Example.com?ref", "quote"],
      ["example.com?ref=it's|here", "quote"],
      ["example.com?ref", "quote"],
      ["example.com#top", "anchor"],
      ["example.org:443/post?id=42", "post"],
      // The end of a path is no hostname.
      ["post?id=42", "post"],
    ] as const) {
      const page = await (await Page.open("/")).press("Search", { text });
      expect(
        page.rows("links").map((cells) => cells[1]?.split(" ")[0]),
        text,
      ).toStrictEqual([name]);
    }
    for (const text of ["東京", "。", "\0", "\ud800", "https://東京", "/"]) {
      const page = await (await Page.open("/")).press("Search", { text });
      expect(page.status, text).toBe(200);
      if (text !== "/") expect(page.text, text).toContain("No links match");
    }
  });

  test("a long address can be searched for, and the search is not dropped", async () => {
    const address = `https://example.com/${"a".repeat(4000)}`;
    await create("long", address);
    await create("other");
    let page = await (await Page.open("/")).press("Search", { text: address });
    expect(page.rows("links").map((cells) => cells[1]?.split(" ")[0])).toStrictEqual(["long"]);
    page = await page.press("Search", { text: `${address}b` });
    expect(page.text).toContain("No links match");
    expect(page.fields("Search")).toContainEqual(["text", `${address}b`]);
  });

  test("the list reads only the links it shows, and a search looks at each link once", async () => {
    await many(Array.from({ length: 200 }, (_, index) => `n${index}`));
    let read: number[] = [];
    const db = {
      prepare: (sql: string) => env.DB.prepare(sql),
      batch: async (statements: D1PreparedStatement[]) => {
        const results = await env.DB.batch(statements);
        read = results.map((result) => result.meta.rows_read);
        return results;
      },
    } as unknown as D1Database;
    for (const sort of ["newest", "changed", "name"]) {
      expect((await Page.open(`/?sort=${sort}`, { db })).current("Show links that are")).toBe("Active 200");
      expect(read, sort).toStrictEqual([50, 200]);
    }
    // A search has to look at every link, and at its names. A link costs three rows, with or without the indexes.
    await Page.open("/?text=nothing-like-this", { db });
    expect(Math.max(...read)).toBeLessThanOrEqual(600);
  });

  test("a page after the last one shows the last one", async () => {
    await many(Array.from({ length: 51 }, (_, index) => `n${String(index).padStart(3, "0")}`));
    const page = await Page.open("/?sort=name&page=9");
    expect(page.rows("links").map((cells) => cells[1])).toStrictEqual(["n050 example.com/n050"]);
    expect(page.text).toContain("Page 2 of 2");
  });

  test("a whole page of links can be changed at once, and each action does what it says", async () => {
    const names = Array.from({ length: 50 }, (_, index) => `n${index}`);
    await many(names);
    let page = await Page.open("/");
    for (const [action, title, state] of [
      ["Block", "Block 50 links", "blocked"],
      ["Delete", "Delete 50 links", "deleted"],
      ["Make active", "Make active 50 links", "active"],
    ] as const) {
      page = await page.press("Continue", { action, link: page.attribute("input", "value") });
      expect(page.text).toContain(`${title}?`);
      expect(page.text).toContain("and 45 more");
      page = await page.press(title);
      expect(page.message()).toBe("Done.");
      expect(await states()).toStrictEqual(Object.fromEntries(names.map((name) => [name, state])));
      const tab = `${state.charAt(0).toUpperCase()}${state.slice(1)} 50`;
      expect(page.current("Show links that are")).toBe(tab);
    }
  });

  test("only the selected links change", async () => {
    await many(["one", "two", "three"]);
    const page = await Page.open("/?sort=name");
    const [, , two] = page
      .fields("Continue", { link: page.attribute("input", "value") })
      .filter(([name]) => name === "link");
    await (await page.press("Continue", { action: "Delete", link: [two?.[1] ?? ""] })).press("Delete 1 link");
    expect(await states()).toStrictEqual({ one: "active", two: "deleted", three: "active" });
  });

  test("leads through all pages and back", async () => {
    await many(Array.from({ length: 101 }, (_, index) => `n${String(index).padStart(3, "0")}`));
    let page = await Page.open("/?sort=name");
    const first = () => page.rows("links").map((cells) => cells[1]?.slice(0, 4))[0];
    const seen = [first()];
    for (const step of ["Next", "Next", "Previous"]) {
      page = await page.follow(step);
      seen.push(first());
    }
    expect(seen).toStrictEqual(["n000", "n050", "n100", "n050"]);
    expect(page.text).toContain("Page 2 of 3");
  });
});

// After a login that ended, Cloudflare Access leads back to the address of the form, but without the form.
test("an address that only takes forms leads to the page the form is on", async () => {
  const { id } = await create("arch");
  for (const [address, place] of [
    ["/links", "/"],
    ["/bulk", "/"],
    ["/bulk/confirm", "/"],
    [`/links/${id}/state`, `/links/${id}`],
  ] as const) {
    const page = await Page.open(address);
    expect([page.status, page.path], address).toStrictEqual([200, place]);
  }
  for (const unknown of [crypto.randomUUID(), "%2F%2Fexample.com", "x%0Ay"])
    expect((await Page.open(`/links/${unknown}/state`)).status, unknown).toBe(404);
});

describe("sources and settings", () => {
  test("a source is added and removed with the buttons on the page", async () => {
    let page = await Page.open("/sources");
    for (const name of ["youtube", "discord"]) page = await page.press("Add source", { name });
    expect(page.message()).toBe("Source added.");
    page = await page.press("Remove youtube");
    expect(page.message()).toBe("Source removed. Its old numbers stay.");
    const { results } = await env.DB.prepare("SELECT name FROM sources").all();
    expect(results).toStrictEqual([{ name: "discord" }]);
  });

  test("every setting is shown as it is saved, and saving one keeps the others", async () => {
    const stored = async () => {
      const { results } = await env.DB.prepare("SELECT key, value FROM settings WHERE key != 'schema'").all<{
        key: string;
        value: string;
      }>();
      return Object.fromEntries(results.map(({ key, value }) => [key, value]));
    };
    let page = await Page.open("/settings");
    const now = await stored();
    for (const [key, shown, value] of [
      ["plan", "Workers Paid", "paid"],
      ["statistics", ["off"], "off"],
      ["time_zone", "Asia/Taipei", "Asia/Taipei"],
      ["random_length", "9", "9"],
      ["statistics", ["basic"], "basic"],
      ["plan", "Free", "free"],
      ["language", "English", "en"],
      ["language", "Automatic, from your browser", "auto"],
    ] as const) {
      page = await page.press("Save settings", { [key]: typeof shown === "string" ? shown : [...shown] });
      expect(page.message()).toBe("Settings saved.");
      now[key] = value;
      expect(await stored()).toStrictEqual(now);
    }
  });

  test("the settings page tells how many requests there were and where the limits are", async () => {
    await env.DB.prepare("INSERT INTO requests VALUES ('2026-12-23', 9), ('2026-12-24', 4350)").run();
    const page = await Page.open("/settings");
    expect(page.text).toContain("About 4,350 since midnight UTC");
    expect(page.text).toContain("counted up to about 80,000 requests today, and all links stop at 100,000");
    expect(page.attribute("meter", "value")).toStrictEqual(["4350"]);
    expect(page.rows("plain costs")).toHaveLength(2);
    // The box about today is about the plan that is stored, not about a form that was refused.
    const refused = await page.press("Save settings", { plan: "Workers Paid", time_zone: "Nowhere" });
    expect([refused.status, refused.text]).toStrictEqual([400, expect.stringContaining("all links stop at 100,000")]);
    // The costs in the form belong to the plan that is chosen there.
    expect(() => refused.rows("plain costs")).toThrow("no table");
    expect((await page.press("Save settings", { plan: "Workers Paid" })).text).not.toContain("all links stop");
  });
});

describe("the language", () => {
  const chinese = { headers: { "accept-language": "zh-TW,zh;q=0.9,en;q=0.8" } };

  test("is the browser's until the owner chooses one, and changes no address and no saved value", async () => {
    const link = await create("arch");
    await open("/arch");
    const statistics = `/links/${link.id}?unit=Week`;
    const automatic = await Page.open(statistics, chinese);
    expect(automatic.attribute("html", "lang")).toStrictEqual(["zh-TW"]);
    expect((await Page.open(statistics)).attribute("html", "lang")).toStrictEqual(["en"]);

    const settings = await Page.open("/settings");
    const saved = await settings.press("Save settings", { language: "正體中文" });
    expect(saved.message()).toBe("設定已儲存。");
    const chosen = await Page.open(statistics);
    expect(chosen.text).toBe(automatic.text);
    const same = await chosen.press("儲存變更");
    expect(same.message()).toBe("變更已儲存。");
    for (const value of ["name", "url", "note", "state", "pass"] as const)
      expect((await row(link.id))[value]).toBe(link[value]);

    await (await Page.open("/settings")).press("儲存設定", { language: "English" });
    const english = await Page.open(statistics, chinese);
    expect(english.attribute("html", "lang")).toStrictEqual(["en"]);
    // Everything a link or a form sends is the same in both languages, apart from IDs that are new on every page.
    for (const [tag, name] of [
      ["a", "href"],
      ["button", "value"],
      ["option", "value"],
    ] as const) {
      const all = (page: Page) => page.attribute(tag, name).map((value) => value.replace(/change=[-\w]+/, ""));
      expect(all(english), tag).toStrictEqual(all(chosen));
    }
  });

  test("of a page without a login is the browser's", async () => {
    await (await Page.open("/settings")).press("Save settings", { language: "English" });
    const refused = await send(new Request(`${ADMIN}/`, chinese));
    expect([refused.status, await refused.text()]).toStrictEqual([403, expect.stringContaining('<html lang="zh-TW">')]);
  });

  test("is still known when the database is broken", async () => {
    const broken = await adminGet("/", { ...chinese, db: withFault(env.DB, "fails") });
    expect([broken.status, await broken.text()]).toStrictEqual([500, expect.stringContaining("發生錯誤")]);
  });
});

test("pages for visitors run nothing and cannot be framed", async () => {
  for (const response of [await open("/never"), await open("/never", {}, { db: withFault(env.DB, "fails") })]) {
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      "x-content-type-options": "nosniff",
    });
    expect(response.headers.get("content-type")).toMatch(/^text\/html; charset=utf-8$/i);
  }
});

test("what a visitor reads fits what happened", async () => {
  await setState(await create("gone"), "deleted");
  await setState(await create("bad"), "blocked");
  await create("arch");
  const read = async (response: Response) => [response.status, (await Page.from(response, "")).each("h1", "")[0]];
  const missing = [404, "This link does not exist"];
  expect(await read(await open("/never"))).toStrictEqual(missing);
  expect(await read(await open("/gone"))).toStrictEqual(missing);
  expect(await read(await open("/bad"))).toStrictEqual([410, "This link was blocked"]);
  for (const fault of ["fails", "hangs"] as const)
    expect(await read(await open("/arch", {}, { db: withFault(env.DB, fault, /FROM names/) }))).toStrictEqual([
      503,
      "Try again in a moment",
    ]);
});
