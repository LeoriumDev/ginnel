import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";
import { cleanImage, readPixels } from "../../src/qr/image.ts";
import { drawPng } from "../support/png.ts";
import { scan } from "../support/scan.ts";

let problems: string[];

test.beforeEach(({ page }) => {
  // A blocked style or script shows up here, and so does any error in the page's own script.
  problems = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
});
test.afterEach(() => expect(problems.filter((problem) => !/status of 4\d\d/.test(problem))).toEqual([]));

const unique = (): string => `t${crypto.randomUUID().slice(0, 8)}`;

/** An empty list shows the button twice. */
const openNew = (page: Page): Promise<void> => page.getByRole("button", { name: "New link" }).first().click();

async function create(page: Page, name: string, url: string, note = ""): Promise<void> {
  await page.goto("/");
  await openNew(page);
  await page.getByLabel("Where should it lead?").fill(url);
  await page.getByRole("form", { name: "New link" }).getByLabel("Name").fill(name);
  await page.getByRole("form", { name: "New link" }).getByLabel("Note").fill(note);
  await page.getByRole("button", { name: "Create link" }).click();
  await expect(page.getByRole("status")).toContainText("Link created.");
}

/** Where a short link leads, without going there. */
async function target(page: Page, name: string): Promise<[number, string | undefined]> {
  const port = new URL(page.url()).port;
  const response = await page.request.get(`http://go.localhost:${port}/${name}`, { maxRedirects: 0 });
  return [response.status(), response.headers()["location"]];
}

async function check(page: Page, javaScriptEnabled: boolean): Promise<void> {
  if (!javaScriptEnabled) return;
  // The contrast check skips single characters, and a small number would also hide a row that is too narrow.
  await page.locator(".count").evaluateAll((counts) => {
    for (const count of counts) count.textContent = "1,234";
  });
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.html).join(" | ")}`),
  ).toEqual([]);
  expect(await page.evaluate(() => document.compatMode), "the doctype is missing").toBe("CSS1Compat");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    "scrolls sideways",
  ).toBeLessThanOrEqual(0);
  expect(
    await page
      .locator(".segments")
      .evaluateAll((rows) => rows.filter((row) => row.scrollWidth > row.clientWidth).map((row) => row.ariaLabel)),
    "tabs stick out of their row",
  ).toEqual([]);
}

test("the life of a link", async ({ page, javaScriptEnabled }) => {
  const [first, second] = [unique(), unique()];
  await create(page, first, "example.com/one", "A note");
  await check(page, javaScriptEnabled);
  expect(await target(page, first)).toEqual([302, "https://example.com/one"]);

  await page.getByLabel("Leads to").fill("https://example.com/two");
  await page.getByRole("textbox", { name: "Name the old name" }).fill(second);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toContainText("Changes saved.");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(second);
  await expect(page.getByText("Old names that still work")).toContainText(first);
  for (const name of [first, second, `q/${first}`])
    expect(await target(page, name)).toEqual([302, "https://example.com/two"]);

  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("status")).toContainText("Link deleted.");
  expect(await target(page, first)).toEqual([404, undefined]);
  await page.getByRole("button", { name: "Bring back" }).click();
  expect(await target(page, first)).toEqual([302, "https://example.com/two"]);
  await page.getByRole("button", { name: "Block as dangerous" }).click();
  expect(await target(page, first)).toEqual([410, undefined]);
  await check(page, javaScriptEnabled);
  await expect(page.locator("table.history tbody tr")).toHaveCount(5);
});

test("a mistake keeps what was typed and says what to do", async ({ page, javaScriptEnabled }) => {
  await page.goto("/");
  await openNew(page);
  await expect(page.getByLabel("Where should it lead?")).toBeFocused();
  await check(page, javaScriptEnabled);
  await page.getByLabel("Where should it lead?").fill("javascript:alert(1)");
  await page.getByRole("form", { name: "New link" }).getByLabel("Note").fill("still here");
  await page.getByRole("button", { name: "Create link" }).click();
  await expect(page.getByRole("alert")).toContainText("http:// or https://");
  await expect(page.getByRole("form", { name: "New link" }).getByLabel("Note")).toHaveValue("still here");
  await check(page, javaScriptEnabled);
});

test("after the login ended, a form says so, keeps what was typed and can be sent again", async ({
  page,
  context,
  javaScriptEnabled,
}) => {
  const name = unique();
  await create(page, name, "https://example.com/");
  // A picture that still loads when the login ends would be sent to the login page too.
  await page.waitForLoadState();
  const { origin, pathname } = new URL(page.url());
  const statistics = origin + pathname;
  // The browser reports the redirect it refused.
  const refused = `Content Security Policy directive: "form-action 'self'"`;
  await context.addCookies([{ name: "login", value: "ended", url: origin }]);
  await page.getByLabel("Leads to").fill("https://example.com/typed");
  await page.getByRole("button", { name: "Save changes" }).click();
  if (javaScriptEnabled) {
    await expect(page.getByRole("alert")).toContainText("ended before this was confirmed as saved");
    // On a phone the menu covers the top of the page.
    await page.getByRole("link", { name: "Log in" }).click({ trial: true });
    await expect(page.getByRole("status"), "the old message is gone").toHaveCount(0);
    await expect(page.getByRole("link", { name: "Log in" })).toHaveAttribute("target", "_blank");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("alert")).toHaveCount(1);
    await check(page, javaScriptEnabled);
  }
  await expect(page.getByLabel("Leads to")).toHaveValue("https://example.com/typed");
  await context.clearCookies({ name: "login" });
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toContainText("Changes saved.");
  expect(await target(page, name)).toEqual([302, "https://example.com/typed"]);

  await page.goto("/");
  await openNew(page);
  await page.getByLabel("Where should it lead?").fill("https://example.com/typed");
  await context.addCookies([{ name: "login", value: "ended", url: origin }]);
  await page.getByRole("button", { name: "Create link" }).click();
  if (javaScriptEnabled) await expect(page.getByRole("alert")).toBeInViewport();
  await expect(page.getByLabel("Where should it lead?")).toHaveValue("https://example.com/typed");

  // A search has nothing to lose, so it leads to the login page.
  if (javaScriptEnabled) {
    await page.keyboard.press("Escape");
    await page.getByPlaceholder("Search").fill(name);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/^http:\/\/login\.localhost:/);

    // Neither do chosen days, which keep the other choices. The first request is the form's own, which was refused.
    await context.clearCookies({ name: "login" });
    await page.goto(`${statistics}?country=TW`);
    await page.getByText("Other days").click();
    await page.getByLabel("From").fill("2026-01-01");
    await context.addCookies([{ name: "login", value: "ended", url: origin }]);
    let asked = 0;
    page.on("request", (request) => (asked += request.url().endsWith("?country=TW&from=2026-01-01&to=") ? 1 : 0));
    await page.getByRole("button", { name: "Show", exact: true }).click();
    await expect(page).toHaveURL(/^http:\/\/login\.localhost:/);
    expect(asked).toBe(2);
  }
  await expect.poll(() => problems.some((problem) => problem.includes(refused))).toBe(true);
  problems = problems.filter((problem) => !problem.includes(refused));
});

test("the form for a new link closes and keeps what was typed", async ({ page }) => {
  await page.goto("/");
  const field = page.getByLabel("Where should it lead?");
  await expect(field).toBeHidden();
  await openNew(page);
  await field.fill("https://example.com/");
  await page.keyboard.press("Escape");
  await expect(field).toBeHidden();
  await openNew(page);
  await expect(field).toHaveValue("https://example.com/");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(field).toBeHidden();
});

test("the back button and an old tab cannot undo a newer change", async ({ page, context }) => {
  const name = unique();
  await create(page, name, "https://example.com/1");
  const old = await context.newPage();
  await old.goto(page.url());
  await page.getByLabel("Leads to").fill("https://example.com/2");
  await page.getByRole("button", { name: "Save changes" }).click();
  await old.getByLabel("Leads to").fill("https://example.com/3");
  await old.getByRole("button", { name: "Save changes" }).click();
  await expect(old.getByRole("alert")).toContainText("Someone changed this link");
  expect(await target(page, name)).toEqual([302, "https://example.com/2"]);
});

test("a message about the login keeps the one with values that are not saved yet", async ({
  page,
  context,
  javaScriptEnabled,
}) => {
  test.skip(!javaScriptEnabled, "Without scripts there is no message about the login.");
  await create(page, unique(), "https://example.com/1");
  const old = await context.newPage();
  await old.goto(page.url());
  await page.getByRole("button", { name: "Save changes" }).click();
  await old.getByLabel("Leads to").fill("https://example.com/mine");
  await old.getByRole("button", { name: "Save changes" }).click();
  await context.addCookies([{ name: "login", value: "ended", url: new URL(page.url()).origin }]);
  for (let i = 0; i < 2; i++) {
    await old.getByRole("button", { name: "Save changes" }).click();
    await expect(old.getByRole("alert").first()).toContainText("Your login ended");
    await expect(old.getByRole("alert").nth(1)).toContainText("https://example.com/mine");
    await expect(old.getByRole("alert")).toHaveCount(2);
  }
});

test("the longest possible name fits on every page", async ({ page, javaScriptEnabled }) => {
  const name = unique().padEnd(100, "x");
  await create(page, name, `https://example.com/${"y".repeat(300)}`, "z".repeat(300));
  await check(page, javaScriptEnabled);
  await page.goto(`/?text=${name}`);
  await check(page, javaScriptEnabled);
});

test("several links at once", async ({ page, javaScriptEnabled }) => {
  const group = unique();
  for (const end of ["a", "b"]) await create(page, `${group}-${end}`, "https://example.com/");
  await page.goto(`/?text=${group}`);
  if (!javaScriptEnabled) {
    await expect(page.getByLabel("Select all links on this page")).toBeHidden();
    for (const end of ["a", "b"]) await page.getByLabel(`Select ${group}-${end}`).check();
  } else await page.getByLabel("Select all links on this page").check();
  await check(page, javaScriptEnabled);
  await page.getByLabel("Selected links").selectOption("Delete");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Delete 2 links?");
  await check(page, javaScriptEnabled);
  await page.getByRole("button", { name: "Delete 2 links" }).click();
  await expect(page.getByRole("status")).toContainText("Done.");
  expect(await target(page, `${group}-a`)).toEqual([404, undefined]);
});

test("collections, and clicks of some days and one country", async ({ page, javaScriptEnabled }) => {
  // This name has just enough room beside its copy button on the narrowest phone.
  const [one, two] = [`${unique()}-m`, unique()];
  const collection = `${unique()} with the longest name that is allowed, 50`.slice(0, 50);
  await create(page, one, "https://example.com/");
  const statistics = page.url();
  await create(page, two, "https://example.com/");
  await page.getByLabel("Collection").fill(collection);
  await page.getByRole("button", { name: "Save collection" }).click();
  await expect(page.getByRole("status")).toContainText("Collection saved.");

  await page.goto("/");
  await page.getByLabel(`Select ${one}`).check();
  await page.getByLabel("Selected links").selectOption("Put into a collection");
  await page.getByRole("button", { name: "Continue" }).click();
  // The check must not start while the old page is still being replaced.
  await expect(page.getByRole("button", { name: "Save collection" })).toBeVisible();
  await check(page, javaScriptEnabled);
  await page.getByLabel("Collection").fill(collection);
  await page.getByRole("button", { name: "Save collection" }).click();
  await expect(page.getByLabel("Collection")).toHaveValue(collection);
  await expect(page.getByLabel(/^Select t/)).toHaveCount(2);
  // A long collection takes no room from the name, which would break it into pieces on a phone.
  const name = await page.getByRole("link", { name: one, exact: true }).boundingBox();
  expect(name?.height).toBeLessThan(30);
  if (javaScriptEnabled) {
    const copy = await page.getByRole("button", { name: `Copy ${one}` }).boundingBox();
    expect(copy?.y, "the copy button is below the name").toBeLessThan((name?.y ?? 0) + (name?.height ?? 0));
  }
  await check(page, javaScriptEnabled);

  await page.goto(new URL("?country=TW", statistics).href);
  await page.getByText("Other days").click();
  await page.getByLabel("From").fill("2026-01-01");
  await page.getByLabel("To", { exact: true }).fill("2026-01-31");
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page).toHaveURL(/country=TW&from=2026-01-01&to=2026-01-31/);
  await expect(page.getByText("No clicks match this choice.")).toBeVisible();
  await check(page, javaScriptEnabled);
  await page.getByRole("link", { name: "Country: Taiwan" }).click();
  await expect(page).toHaveURL(/\?from=2026-01-01&to=2026-01-31#clicks$/);
});

test("copying an address", async ({ page, context, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, "The button only appears with JavaScript.");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const name = unique();
  const url = "https://example.com/?from=https://go.localhost/x";
  await create(page, name, url);
  await page.getByRole("button", { name: "Copy the short link" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toHaveText("Copied");
  const { port } = new URL(page.url());
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  // On this computer the addresses have another protocol and a port, so that they work here.
  expect(copied).toBe(`http://go.localhost:${port}/${name}`);
  expect((await page.request.get(copied, { maxRedirects: 0 })).status()).toBe(302);
  await expect(page.getByRole("link", { name: "Open" })).toHaveAttribute("href", copied);
  // The destination is content, which saving the form again must not change.
  await expect(page.getByLabel("Leads to")).toHaveValue(url);
});

test("a refused copy does not say it worked", async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, "The button only appears with JavaScript.");
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("refused"));
  });
  await create(page, unique(), "https://example.com/");
  await page.getByRole("button", { name: "Copy the short link" }).click();
  await expect(page.getByRole("button", { name: "Not allowed" })).toBeVisible();
});

test("sources, settings, statistics and pages that do not exist", async ({ page, javaScriptEnabled }) => {
  const source = unique();
  await page.goto("/sources");
  await page.getByLabel("New source").fill(source);
  await page.getByRole("button", { name: "Add source" }).click();
  await expect(page.getByRole("status")).toContainText("Source added.");
  await check(page, javaScriptEnabled);

  const name = unique();
  await create(page, name, "https://example.com/");
  const link = page.url();
  const phone =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
  for (let i = 0; i < 3; i++) {
    await page.request.get(`http://go.localhost:${new URL(link).port}/${name}?tag=${source}`, {
      maxRedirects: 0,
      headers: { "user-agent": phone },
    });
  }
  await expect(async () => {
    await page.goto(link);
    await expect(page.locator(".total")).toHaveText("3 clicks", { timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await expect(page.getByRole("table", { name: "Source" })).toContainText(source);
  // Another test can turn on the level Full at the same moment, which adds a second chart.
  const chart = page.locator("figure").first();
  await expect(chart.locator(".tip").last()).toBeHidden();
  await chart.locator(".place").last().hover();
  await expect(chart.locator(".tip").last()).toBeVisible();
  await expect(chart.locator(".tip").last()).toHaveText(/: 3$/);
  await chart.getByText("Show as a table").click();
  await check(page, javaScriptEnabled);

  await page.goto("/settings");
  await check(page, javaScriptEnabled);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toContainText("Settings saved.");
  await page.goto("/nothing-here");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  await check(page, javaScriptEnabled);
});

test("the level Full shows more about a link's clicks", async ({ page, javaScriptEnabled }) => {
  const name = unique();
  await create(page, name, "https://example.com/");
  const link = page.url();
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Full" }).check();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("status")).toContainText("Settings saved.");
  await expect(page.getByRole("radio", { name: "Full" })).toBeChecked();
  await expect(async () => {
    await page.request.get(`http://go.localhost:${new URL(link).port}/${name}`, {
      maxRedirects: 0,
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36",
        referer: "https://a-long-name-of-a-website-that-links-here.example.com/page",
      },
    });
    await page.goto(link);
    await expect(page.getByRole("table", { name: "Referring site" })).toContainText("a-long-name", { timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByRole("table", { name: "System" })).toContainText("Windows");
  await expect(page.getByRole("table", { name: "Browser" })).toContainText("Chrome");
  await page.locator(".hours .place").first().hover();
  await expect(page.locator(".hours .tip").first()).toBeVisible();
  await page.locator(".hours").getByText("Show as a table").click();
  await check(page, javaScriptEnabled);
  await page.getByText("What these numbers cannot tell you").click();
  await expect(page.getByText("Many iPads say that they are a Mac")).toBeVisible();
  await page.getByRole("link", { name: "Desktop" }).click();
  await expect(page.getByText("are hidden while only some clicks are shown")).toBeVisible();
  await expect(page.locator(".hours")).toHaveCount(0);
  await check(page, javaScriptEnabled);
});

test("pointing at log out does not log out, and long statistics are not loaded early", async ({
  page,
  javaScriptEnabled,
  isMobile,
}) => {
  await create(page, unique(), "https://example.com/");
  await page.goto(new URL("?country=TW", page.url()).href);
  const logOut = page.getByRole("link", { name: "Log out" });
  // Other pages load as soon as the mouse rests on their link. A phone has no mouse.
  if (javaScriptEnabled && !isMobile) {
    const loaded: string[] = [];
    const browser = await page.context().newCDPSession(page);
    browser.on("Preload.prefetchStatusUpdated", ({ key }) => {
      loaded.push(key.url);
    });
    browser.on("Preload.prerenderStatusUpdated", ({ key }) => {
      loaded.push(key.url);
    });
    await browser.send("Preload.enable");
    // The rules only run once per page, so it is opened again now that they are watched.
    await page.reload();
    await page.getByRole("link", { name: "All time" }).hover();
    await page.waitForTimeout(1000);
    await page.getByRole("link", { name: "Country: Taiwan" }).hover();
    await page.waitForTimeout(1000);
    await logOut.hover();
    await page.waitForTimeout(1000);
    await page.getByRole("link", { name: "Sources", exact: true }).hover();
    await expect.poll(() => loaded.join()).toContain("/sources");
    expect(loaded.join()).not.toContain("/cdn-cgi/access/logout");
    // Each of these would read all clicks of the link again, and a day has a limit for that.
    expect(loaded.join()).not.toContain("range=");
  }
  await logOut.click();
  await expect(page).toHaveURL(/\/cdn-cgi\/access\/logout$/);
});

test("a page the browser kept ready for long is loaded again", async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled);
  await page.goto("/");
  /** Stands in for a click on a link whose page was made some milliseconds ago. */
  const show = (activationStart: number) =>
    page.evaluate((start) => {
      performance.getEntriesByType = () => [{ activationStart: start } as unknown as PerformanceEntry];
      document.title = "kept";
      document.dispatchEvent(new Event("prerenderingchange"));
    }, activationStart);
  await show(2000);
  await expect(page).toHaveTitle("kept");
  await show(60_000);
  await expect(page).toHaveTitle("Links · Ginnel");
});

test("light and dark can be switched, and the choice stays", async ({ page, context, javaScriptEnabled }) => {
  const look = (one: Page): Promise<string> =>
    one.evaluate(() => (getComputedStyle(document.body).backgroundColor === "rgb(10, 10, 10)" ? "dark" : "light"));
  const toggle = page.getByRole("button", { name: "Switch between light and dark" });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  if (!javaScriptEnabled) {
    expect(await look(page), "dark is the default, whatever the device uses").toBe("dark");
    await expect(toggle).toBeHidden();
    return;
  }
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  expect(await look(page), "dark is the default, whatever the device uses").toBe("dark");

  const other = await context.newPage();
  await other.goto("/settings");
  await toggle.click();
  expect(await look(page)).toBe("light");
  await expect.poll(() => look(other), "an open tab follows").toBe("light");
  await check(page, javaScriptEnabled);

  // Notes the choice at the moment the page's body appears, which is before anything can be drawn.
  await page.addInitScript(() => {
    new MutationObserver((_changes, observer) => {
      if (document.querySelector("body") === null) return;
      observer.disconnect();
      Reflect.set(window, "early", document.documentElement.dataset["theme"]);
    }).observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  expect(await page.evaluate(() => Reflect.get(window, "early") as unknown), "no flash of dark").toBe("light");
  await page.getByRole("link", { name: "Deleted" }).click();
  await expect(page).toHaveURL(/state=deleted/);
  expect(await look(page)).toBe("light");

  await toggle.click();
  expect(await look(page)).toBe("dark");
  await page.reload();
  expect(await look(page)).toBe("dark");
});

test("the next tab is loaded before it is clicked", async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, "Browsers load nothing in advance when scripts are off.");
  await expect(async () => {
    await page.goto("/");
    // Only the tabs load without the mouse coming near them, so this waits instead of moving it.
    await page.waitForTimeout(500);
    await page.getByRole("link", { name: "Deleted" }).click();
    await expect(page).toHaveURL(/state=deleted/);
    // The type definitions do not know this property yet.
    const early = await page.evaluate(() =>
      performance.getEntriesByType("navigation").map((entry) => Reflect.get(entry, "deliveryType") as unknown),
    );
    expect(early).toEqual(["navigational-prefetch"]);
  }).toPass();
});

test("choosing an order sorts the list at once", async ({ page, javaScriptEnabled }) => {
  const group = unique();
  for (const end of ["a", "b"]) await create(page, `${group}-${end}`, "https://example.com/");
  await page.goto(`/?text=${group}`);
  const names = page.locator("table.links tbody a");
  await expect(names).toContainText(["-b", "-a"]);
  await page.getByLabel("Sort by").selectOption("Name");
  if (javaScriptEnabled) await expect(page.getByRole("button", { name: "Search" })).toBeHidden();
  else await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/sort=name/);
  await expect(names).toContainText(["-a", "-b"]);
});

test("the keyboard reaches everything, starting with a way past the menu", async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled);
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeInViewport();
});

test("pages for visitors", async ({ page, javaScriptEnabled }) => {
  await page.goto("/");
  await page.goto(`http://go.localhost:${new URL(page.url()).port}/no-such-link`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This link does not exist");
  await check(page, javaScriptEnabled);
});

test.describe("in Chinese", () => {
  test.use({ locale: "zh-TW" });

  test("every page fits, and the script speaks the language of the page", async ({
    page,
    context,
    javaScriptEnabled,
  }) => {
    const name = unique();
    await page.goto("/");
    await page.getByRole("button", { name: "新增連結" }).first().click();
    await check(page, javaScriptEnabled);
    await page.getByLabel("要前往哪個網址？").fill("https://example.com/");
    await page.getByRole("form", { name: "新增連結" }).getByLabel("名稱").fill(name);
    await page.getByRole("button", { name: "建立連結" }).click();
    await expect(page.getByRole("status")).toContainText("連結已建立。");
    const link = page.url();
    const phone = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
    await page.request.get(`http://go.localhost:${new URL(link).port}/${name}`, {
      maxRedirects: 0,
      headers: { "user-agent": phone },
    });
    await expect(async () => {
      await page.goto(link);
      await expect(page.locator(".total")).toHaveText("1 次點擊", { timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await check(page, javaScriptEnabled);

    if (javaScriptEnabled) {
      const copy = page.getByRole("button", { name: "複製短網址" });
      await page.evaluate(() => {
        navigator.clipboard.writeText = () => Promise.resolve();
      });
      await copy.click();
      await expect(page.getByRole("button", { name: "已複製" })).toHaveClass(/copied/);
      await expect(copy).toHaveText("複製");
      await expect(copy).not.toHaveClass(/copied/);

      await context.addCookies([{ name: "login", value: "ended", url: link }]);
      await page.getByRole("button", { name: "儲存變更" }).click();
      await expect(page.getByRole("alert")).toHaveText(/^登入已過期.*請在新分頁重新登入，再回到這裡按一次按鈕。$/);
      await check(page, javaScriptEnabled);
      await context.clearCookies({ name: "login" });
      await expect.poll(() => problems.some((problem) => problem.includes("form-action"))).toBe(true);
      problems = problems.filter((problem) => !problem.includes("form-action"));
    }

    await page.goto(`/?text=${name}`);
    await check(page, javaScriptEnabled);
    await page.getByLabel(`選取 ${name}`).check();
    await page.getByLabel("選取的連結").selectOption("放進分類");
    await page.getByRole("button", { name: "繼續" }).click();
    await expect(page.getByRole("button", { name: "儲存分類" })).toBeVisible();
    await check(page, javaScriptEnabled);
    for (const address of ["/sources", "/settings", "/nothing-here"]) {
      await page.goto(address);
      await check(page, javaScriptEnabled);
    }
  });
});

/** An SVG without a size, wider than high, with a script that must not run. */
const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><script>alert(1)</script>
  <rect width="10" height="10" fill="#c83c00"/><rect x="10" width="10" height="10" fill="#0a5a28"/></svg>`;
const file = (name: string, mimeType: string, content: string | Buffer) => ({
  name,
  mimeType,
  buffer: Buffer.from(content),
});

/** A picture as the browser shows it, 400 pixels wide, and how wide it really is. */
const see = async (page: Page, address: string) => {
  const { natural, data } = await page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [400, 400];
    const pen = canvas.getContext("2d")!;
    pen.drawImage(image, 0, 0, 400, 400);
    return { natural: image.naturalWidth, data: [...pen.getImageData(0, 0, 400, 400).data] };
  }, address);
  return { natural, picture: { width: 400, height: 400, data: new Uint8ClampedArray(data) } };
};

/** Goes from a chosen file to the downloaded PNG, and back to plain black. */
async function design(page: Page, javaScriptEnabled: boolean): Promise<void> {
  const ready = await drawPng(64, 64, (x) => (x < 32 ? [200, 60, 0] : [10, 90, 40]));
  const name = unique();
  await create(page, name, "https://example.com/");
  const link = page.url();
  await page.getByRole("link", { name: "Change how all codes look" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("QR code design");
  // A run that stopped halfway leaves its design behind.
  const reset = page.getByRole("button", { name: "Back to plain black" });
  if (await reset.isVisible()) await reset.click();
  await expect(reset).toBeHidden();
  await check(page, javaScriptEnabled);
  const preview = page.getByRole("img", { name: "An example code with this design" });
  const saved = await preview.getAttribute("src");
  await page.getByLabel("Squares").fill("#102040");
  await page.getByLabel("Background").fill("#fdf3e0");

  const chooser = page.getByLabel("Image in the middle");
  if (!javaScriptEnabled) {
    await expect(page.getByText("the image has to be a PNG of at most 128 × 128 pixels")).toBeVisible();
    await chooser.setInputFiles(file("logo.svg", "image/svg+xml", LOGO));
    await page.getByRole("button", { name: "Save design" }).click();
    await expect(page.getByRole("alert")).toContainText("Not saved. The image file is not a PNG.");
    await expect(page.getByLabel("Squares")).toHaveValue("#102040");
    await chooser.setInputFiles(file("logo.png", "image/png", Buffer.from(ready)));
  } else {
    await expect(page.getByText("JavaScript is off")).toHaveCount(2);
    for (const words of await page.getByText("JavaScript is off").all()) await expect(words).toBeHidden();
    const shown = async () => decodeURIComponent((await preview.getAttribute("src")) ?? "");
    expect(await shown()).not.toBe(decodeURIComponent(saved ?? ""));
    await expect.poll(shown).toMatch(/fill="#fdf3e0".* fill="#102040"/);

    await chooser.setInputFiles(file("text.png", "image/png", "no image"));
    const words = () => chooser.evaluate((field: HTMLInputElement) => field.validationMessage);
    await expect.poll(words).toContain("cannot be opened as an image");
    expect(await shown()).not.toContain("<image");

    await chooser.setInputFiles(file("logo.svg", "image/svg+xml", LOGO));
    await expect.poll(shown).toContain("<image");
    expect(await words()).toBe("");
    await expect(page.getByLabel("No image")).not.toBeChecked();
    // Ticking the box takes the file away, and unticking it does not bring it back.
    await page.getByLabel("No image").check();
    expect(await shown()).not.toContain("<image");
    await expect(chooser).toHaveValue("");
    await chooser.setInputFiles(file("logo.svg", "image/svg+xml", LOGO));
    await expect.poll(shown).toContain("<image");
    const seen = await scan((await see(page, (await preview.getAttribute("src")) ?? "")).picture);
    expect(Object.values(seen)).toContain("https://go.localhost/q/");

    // The PNG that is sent, read by our own decoder: 128 pixels, with free space above and below the logo.
    const sent = await page.locator('input[name="image"]').inputValue();
    const { image } = await cleanImage(Buffer.from(sent, "base64"));
    const drawn = await readPixels(image ?? "");
    expect([drawn.width, drawn.height]).toEqual([128, 128]);
    const at = (x: number, y: number) => [...drawn.data.subarray((y * 128 + x) * 4, (y * 128 + x) * 4 + 4)];
    expect([at(30, 64), at(98, 64)]).toEqual([
      [200, 60, 0, 255],
      [10, 90, 40, 255],
    ]);
    expect([at(64, 10)[3], at(64, 118)[3]]).toEqual([0, 0]);
  }
  await page.getByRole("button", { name: "Save design" }).click();
  await expect(page.getByRole("status")).toContainText("Changes saved.");
  await expect(page.getByLabel("Squares")).toHaveValue("#102040");
  await expect(page.getByLabel("No image")).not.toBeChecked();
  await check(page, javaScriptEnabled);

  await page.goto(link);
  const code = page.getByRole("img", { name: /^QR code for/ });
  await expect.poll(() => code.evaluate((picture: HTMLImageElement) => picture.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByText("This PNG has the colors but not the image.")).toBeVisible({
    visible: !javaScriptEnabled,
  });
  await check(page, javaScriptEnabled);
  for (const button of ["PNG", "Plain PNG"]) {
    const waiting = page.waitForEvent("download");
    await page.getByRole("link", { name: button, exact: true }).click();
    const download = await waiting;
    expect(download.suggestedFilename()).toBe(`${name}-qr.png`);
    const bytes = await readFile(await download.path());
    if (!javaScriptEnabled) continue;
    const { natural, picture } = await see(page, `data:image/png;base64,${bytes.toString("base64")}`);
    expect(natural).toBeGreaterThanOrEqual(1000);
    const address = `https://go.localhost/q/${name}`;
    expect(await scan(picture), button).toEqual({ qr: address, jsqr: address, zxing: address });
    const color = (place: number) => [...picture.data.subarray(place * 4, place * 4 + 3)];
    if (button === "PNG") {
      expect(color(200 * 400 + 190)).toEqual([200, 60, 0]);
      expect(color(0)).toEqual([253, 243, 224]);
    } else expect(color(0)).toEqual([255, 255, 255]);
  }

  await page.goto("/qr");
  await reset.click();
  await expect(page.getByRole("status")).toContainText("Changes saved.");
  await expect(page.getByLabel("Squares")).toHaveValue("#000000");
  await expect(page.getByLabel("No image")).toBeChecked();
}

// All links share one design, so only one of the setups saves any, and one test after the other.
test.describe("the design of the QR codes", () => {
  test.describe.configure({ mode: "serial" });
  for (const [where, options] of Object.entries({
    "on a wide screen": {},
    "on a phone": { viewport: { width: 320, height: 700 } },
    "without JavaScript": { javaScriptEnabled: false },
  })) {
    test.describe(where, () => {
      test.use(options);
      test("two colors and an image", async ({ page, javaScriptEnabled }) => {
        test.skip(test.info().project.name !== "desktop", "Another setup does this.");
        test.setTimeout(60_000);
        await design(page, javaScriptEnabled);
      });
    });
  }
});

test.describe("in Chinese, the page for the design", () => {
  test.use({ locale: "zh-TW" });
  test("fits, also after a mistake", async ({ page, javaScriptEnabled }) => {
    await page.goto("/qr");
    await check(page, javaScriptEnabled);
    await page.getByLabel("圖案").fill("#eeeeee");
    await page.getByRole("button", { name: "儲存設計" }).click();
    await expect(page.getByRole("alert")).toContainText("沒有儲存。兩個顏色太接近了");
    await expect(page.getByLabel("圖案")).toHaveValue("#eeeeee");
    await check(page, javaScriptEnabled);
  });
});
