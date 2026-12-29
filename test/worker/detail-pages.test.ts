import { env } from "cloudflare:workers";
import { describe, expect, test } from "vitest";
import { addDays } from "../../src/clicks/day.ts";
import { withFault } from "../support/faults.ts";
import { Page } from "../support/page.ts";
import { adminGet, create, open } from "../support/site.ts";

// What the level "Full" shows. How it counts is tested in details.test.ts.

const stored = async (): Promise<unknown[]> => {
  const { results } = await env.DB.prepare(
    "SELECT value FROM settings WHERE key IN ('statistics', 'details') ORDER BY key DESC",
  ).all<{ value: string }>();
  return results.map((row) => row.value);
};
const set = (key: string, value: string) =>
  env.DB.prepare("UPDATE settings SET value = ?2 WHERE key = ?1").bind(key, value).run();
const choose = (page: Page, level: string, more: Record<string, string> = {}): Promise<Page> =>
  page.press("Save settings", { statistics: [level], ...more });
const shownLevel = (page: Page): string | undefined =>
  page.fields("Save settings").find(([name]) => name === "statistics")?.[1];

describe("the level in the settings", () => {
  test("is stored in the words that earlier versions know, and shown as it was chosen", async () => {
    let page = await Page.open("/settings");
    expect(shownLevel(page)).toBe("basic");
    for (const [level, values] of [
      ["full", ["basic", "on"]],
      ["basic", ["basic", "off"]],
      ["full", ["basic", "on"]],
      ["off", ["off", "off"]],
      ["full", ["basic", "on"]],
    ] as const) {
      page = await choose(page, level);
      expect([page.message(), shownLevel(page), await stored()]).toStrictEqual(["Settings saved.", level, values]);
    }
    page = await page.press("Save settings", { random_length: "9" });
    expect([shownLevel(page), await stored()]).toStrictEqual(["full", ["basic", "on"]]);
    const refused = await choose(await Page.open("/settings"), "basic", { time_zone: "Nowhere" });
    expect([refused.status, shownLevel(refused), await stored()]).toStrictEqual([400, "basic", ["basic", "on"]]);
    expect(shownLevel(await choose(refused, "basic", { time_zone: "UTC" }))).toBe("basic");
    expect(await stored()).toStrictEqual(["basic", "off"]);
  });

  test("chosen in an old tab is saved whole, and one that was not chosen is left alone", async () => {
    for (const [elsewhere, here, values] of [
      ["off", "full", ["full", "basic", "on"]],
      ["full", "off", ["off", "off", "off"]],
      ["full", "basic", ["full", "basic", "on"]],
      ["off", "basic", ["off", "off", "off"]],
    ] as const) {
      await set("statistics", "basic");
      await set("details", "off");
      const old = await Page.open("/settings");
      await choose(await Page.open("/settings"), elsewhere);
      const saved = await choose(old, here);
      expect([shownLevel(saved), ...(await stored())], `${elsewhere}, then ${here}`).toStrictEqual(values);
    }
  });

  test("says what it costs on the free plan", async () => {
    const page = await Page.open("/settings");
    const paid = await page.press("Save settings", { plan: "Workers Paid" });
    expect(() => paid.rows("Level")).toThrow("no table");
    expect(page.rows("Level")).toStrictEqual([
      ["Basic", "1", "80,000"],
      ["Full", "2", "40,000"],
    ]);
  });
});

// Requests with details have a second row, so the rows are the sum of both numbers.
test.each([
  // level, requests, of which with details, what the box says, from where the meter warns, the warning on the list
  ["basic", 10_000, 0, "counted up to about 80,000 requests today", 50_000, undefined],
  ["basic", 50_000, 0, "counted up to about 80,000 requests today", 50_000, "counted up to about 80,000"],
  ["basic", 80_000, 0, "not counted any more today", 50_000, "not counted any more today"],
  ["full", 10_000, 10_000, "counted up to about 40,000 requests today", 25_000, undefined],
  ["full", 25_000, 25_000, "counted up to about 40,000 requests today", 25_000, "counted up to about 40,000"],
  ["full", 40_000, 40_000, "not counted any more today", 25_000, "not counted any more today"],
  // Turned off, or on, in the middle of the day.
  ["basic", 20_000, 20_000, "counted up to about 60,000 requests today", 30_000, undefined],
  ["basic", 45_000, 45_000, "not counted any more today", 5_000, "not counted any more today"],
  ["full", 40_000, 0, "counted up to about 60,000 requests today", 45_000, undefined],
  // Without counting only the requests matter.
  ["off", 45_000, 45_000, "On the free plan, all links stop at 100,000", 50_000, undefined],
  ["off", 90_000, 0, "On the free plan, all links stop at 100,000", 50_000, "On the free plan all links stop"],
] as const)(
  "with the level %s after %i requests, %i with details, the limit is right",
  async (level, requests, withDetails, box, warnsFrom, warning) => {
    await set("statistics", level === "off" ? "off" : "basic");
    await set("details", level === "full" ? "on" : "off");
    await env.DB.prepare("INSERT INTO requests VALUES ('2026-12-24', ?1), ('details 2026-12-24', ?2)")
      .bind(requests, withDetails)
      .run();
    const page = await Page.open("/settings");
    expect(page.text).toContain(`About ${requests.toLocaleString("en")} since midnight UTC.`);
    expect(page.text).toContain(box);
    if (level === "off") expect(page.text).not.toContain("counted up to about");
    expect(page.attribute("meter", "low")).toStrictEqual([String(warnsFrom)]);
    const list = await Page.open("/");
    if (warning === undefined) expect(list.attribute("p", "role")).toStrictEqual([]);
    else expect(list.message()).toContain(warning);

    // The program agrees with what the page says.
    await create("arch");
    await open("/arch");
    const counted = await env.DB.prepare("SELECT count(*) AS n FROM clicks").first("n");
    expect(counted).toBe(box.startsWith("counted") ? 1 : 0);

    await set("plan", "paid");
    expect((await Page.open("/settings")).text).not.toContain("all links stop at");
    expect((await Page.open("/")).attribute("p", "role")).toStrictEqual([]);
  },
);

describe("the details on a link's page", () => {
  const clicks = (id: string, day: string, count: number) =>
    env.DB.prepare("INSERT INTO clicks VALUES (?1, ?2, 'arch', 'link', 'person', '', 'TW', 'phone', ?3)")
      .bind(id, day, count)
      .run();
  const put = async (id: string, day: string, counts: Record<string, number>, count: number) => {
    await clicks(id, day, count);
    await env.DB.prepare("INSERT INTO details VALUES (?1, ?2, ?3)").bind(id, day, JSON.stringify(counts)).run();
  };
  const TITLES = ["Time of day", "Referring site"];
  /** What the page says about details without showing any. */
  const said = (page: Page): string[] => {
    for (const title of TITLES) expect(() => page.rows(title)).toThrow("no table");
    return page.each("p", "hint").filter((hint) => /time of day/i.test(hint));
  };

  // Every sum is different within its card, so no number can stand in for another.
  async function sample(): Promise<string> {
    const { id } = await create("arch");
    await clicks(id, "2026-12-01", 60);
    await put(
      id,
      "2026-12-10",
      { "hour:00": 9, "hour:14": 1, "system:ios": 10, "browser:app": 10, "site:": 4, "site:youtube.com": 6 },
      10,
    );
    await put(
      id,
      "2026-12-24",
      {
        "hour:14": 23,
        "hour:23": 7,
        "system:ios": 7,
        "system:chromeos": 12,
        "system:other": 11,
        "browser:samsung": 16,
        "browser:other": 14,
        "site:": 12,
        "site:?": 8,
        "site:xn--fiq228c.example": 10,
      },
      30,
    );
    await set("details", "on");
    return id;
  }

  test("every number is the right one, and each card names its own total", async () => {
    const id = await sample();
    const page = await Page.open(`/links/${id}`);
    const basis = "40 of 100 clicks";
    expect(page.text).toContain("were first counted on 10 Dec.");
    expect(page.text).toContain(`Time of day ${basis}`);
    expect(page.rows(`System ${basis}`)).toStrictEqual([
      ["iOS", "17 43%"],
      ["ChromeOS", "12 30%"],
      ["Other", "11 28%"],
    ]);
    expect(page.rows(`Browser ${basis}`)).toStrictEqual([
      ["Samsung Internet", "16 40%"],
      ["Other", "14 35%"],
      ["Inside an app", "10 25%"],
    ]);
    expect(page.rows(`Referring site ${basis}`)).toStrictEqual([
      ["None named", "16 40%"],
      ["xn--fiq228c.example", "10 25%"],
      ["Not recognized", "8 20%"],
      ["youtube.com", "6 15%"],
    ]);
    const hours = page.rows("Time of day");
    expect(hours).toHaveLength(24);
    expect(hours.filter(([, count]) => count !== "0")).toStrictEqual([
      ["00:00–00:59", "9"],
      ["14:00–14:59", "24"],
      ["23:00–23:59", "7"],
    ]);
    expect(page.each("text", "tip").slice(-24)).toStrictEqual(hours.map((cells) => cells.join(": ")));
    expect(page.each("text", "tick").slice(-4)).toStrictEqual(["00:00", "06:00", "12:00", "18:00"]);
    // The scale ends at 40 and the chart is 200 high.
    expect(page.each("div", "scale").at(-1)).toBe("40 20 0");
    expect(
      page
        .attribute("rect", "height")
        .filter((height) => height.includes("."))
        .slice(-10)[0],
    ).toBe("120.0");
    expect(page.attribute("svg", "aria-label").at(-1)).toContain("The highest is 24.");

    const week = await page.follow("7 days");
    expect(week.rows("System 30 clicks")).toStrictEqual([
      ["ChromeOS", "12 40%"],
      ["Other", "11 37%"],
      ["iOS", "7 23%"],
    ]);
    // All of these days have details, so an earlier first day would only confuse.
    expect(week.text).not.toContain("first counted");
    const fromFirst = await Page.open(`${week.path.split("?")[0]}?from=2026-12-10&to=2026-12-24`);
    expect(fromFirst.rows("System 40 clicks")).toHaveLength(3);
    expect(fromFirst.text).not.toContain("first counted");
  });

  test("an invented site is text and never a link", async () => {
    const page = await Page.open(`/links/${await sample()}`);
    expect(page.attribute("a", "href").filter((address) => /youtube|xn--/.test(address))).toStrictEqual([]);
  });

  test("without any, it says how to turn them on, and later that the next click brings them", async () => {
    const { id } = await create("arch");
    const page = async () => Page.open(`/links/${id}`);
    expect(said(await page())).toStrictEqual([]);
    await open("/arch");
    expect(said(await page())).toStrictEqual([
      "Time of day, systems, browsers and referring sites are not counted. Choose the level Full in the settings to count them from then on.",
    ]);
    await choose(await (await page()).follow("settings"), "full");
    expect(said(await page())).toStrictEqual([
      "Time of day, systems, browsers and referring sites appear here after the next click.",
    ]);
    await open("/arch", { referer: "https://www.example.com/secret" });
    const after = await page();
    expect(after.rows("Referring site 1 of 2 clicks")).toStrictEqual([["example.com", "1"]]);
    expect(after.rows("Time of day").find(([, count]) => count === "1")).toStrictEqual(["12:00–12:59", "1"]);
    // The setting can stay on while statistics are off, after an earlier version turned them off.
    await env.DB.prepare("DELETE FROM details").run();
    await set("statistics", "off");
    expect(said(await page())[0]).toContain("Choose the level Full");
  });

  test("days without them show none, and say since when there are some", async () => {
    const id = await sample();
    const page = await Page.open(`/links/${id}?from=2026-11-30&to=2026-12-02`);
    const none = "On these days, no time of day, system, browser or referring site was counted.";
    const first = "For this link, time of day, systems, browsers and referring sites were first counted on 10 Dec.";
    expect(said(page)).toStrictEqual([first, none]);
    // Counted before, but not on this day.
    await clicks(id, "2026-12-15", 5);
    expect(said(await Page.open(`/links/${id}?from=2026-12-15&to=2026-12-16`))).toStrictEqual([none]);
  });

  test("after they were turned off, the old numbers stay and are called old", async () => {
    const id = await sample();
    const old = "These are older numbers.";
    expect((await Page.open(`/links/${id}`)).text).not.toContain(old);
    await set("details", "off");
    const page = await Page.open(`/links/${id}`);
    expect(page.rows("Time of day")).toHaveLength(24);
    expect(page.text.split(old)).toHaveLength(2);
    await set("statistics", "off");
    expect((await Page.open(`/links/${id}`)).text.split(old)).toHaveLength(2);
  });

  test("a filter hides them and says why, without reading them", async () => {
    const id = await sample();
    const db = withFault(env.DB, "fails", /FROM details/);
    for (const filter of ["country=TW", "source=", "device=phone"]) {
      const page = await Page.open(`/links/${id}?${filter}`, { db });
      expect(page.status).toBe(200);
      expect(said(page)).toStrictEqual([expect.stringContaining("are hidden while only some clicks are shown")]);
    }
    expect((await adminGet(`/links/${id}`, { db })).status).toBe(500);
  });

  test("of a long range they cover the newest 366 days, and the page says so", async () => {
    const { id } = await create("arch");
    const today = "2026-12-24";
    await put(id, addDays(today, -366), { "hour:01": 1, "system:ios": 1, "browser:app": 1, "site:": 1 }, 1);
    await put(id, addDays(today, -365), { "hour:02": 2, "system:ios": 2, "browser:app": 2, "site:": 2 }, 2);
    const shown = async (from: string) => {
      const page = await Page.open(`/links/${id}?from=${from}&to=${today}`);
      return [page.rows("Time of day").filter(([, count]) => count !== "0"), page.text.includes("last 366 days")];
    };
    expect(await shown(addDays(today, -366))).toStrictEqual([[["02:00–02:59", "2"]], true]);
    expect(await shown(addDays(today, -365))).toStrictEqual([[["02:00–02:59", "2"]], false]);
    expect((await Page.open(`/links/${id}?range=all`)).rows("System 2 of 3 clicks")).toStrictEqual([["iOS", "2"]]);
  });

  test("a flood of invented sites shows the hundred most common", async () => {
    const { id } = await create("arch");
    const sites = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`site:s${i}.example`, 200 - i]));
    const total = Object.values(sites).reduce((sum, count) => sum + count, 0);
    const day = { "hour:01": total, "system:ios": total, "browser:app": total };
    await put(id, "2026-12-24", { ...day, ...sites }, total);
    const title = `Referring site ${total.toLocaleString("en")} clicks`;
    const page = await Page.open(`/links/${id}`);
    const rows = [...page.rows(title), ...page.rows("Referring site")];
    expect(rows.map(([site]) => site)).toStrictEqual(Array.from({ length: 100 }, (_, i) => `s${i}.example`));
    expect(page.text).toContain("Only the 100 most common sites are shown.");
    await env.DB.prepare("UPDATE details SET counts = json_remove(counts, '$.\"site:s100.example\"')").run();
    expect((await Page.open(`/links/${id}`)).text).not.toContain("most common sites");
  });
});
