import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
  browserOf,
  countryOf,
  deviceOf,
  kindOf,
  parseSource,
  siteOf,
  sourceOf,
  systemOf,
} from "../../src/clicks/visitor.ts";

const agents = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
  android:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
  androidTablet:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  ipad: "Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0",
  instagram:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22H20 Instagram 405.0.0.31.74 (iPhone17,1; iOS 18_7; en_US)",
  line: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/15.19.0",
  facebook:
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/540.0.0.0;]",
};
const from = (agent: string, extra: Record<string, string> = {}) => new Headers({ "user-agent": agent, ...extra });

describe("who made a request", () => {
  test.each(Object.entries(agents))("%s is a person", (_name, agent) => expect(kindOf(from(agent))).toBe("person"));

  test.each([
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "facebookexternalhit/1.1;line-poker/1.0",
    "Twitterbot/1.0",
    "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
    "TelegramBot (like TwitterBot)",
    "WhatsApp/2.24.6.77 A",
    "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
  ])("%s is a link preview", (agent) => expect(kindOf(from(agent))).toBe("preview"));

  test.each([
    "",
    "curl/8.7.1",
    "python-requests/2.32",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Go-http-client/2.0",
  ])("%j is a bot", (agent) => expect(kindOf(from(agent))).toBe("bot"));

  test("a browser loading a page in advance is not a click", () => {
    expect(kindOf(from(agents.mac, { "sec-purpose": "prefetch;prerender" }))).toBe("prefetch");
    expect(kindOf(from(agents.mac, { purpose: "prefetch" }))).toBe("prefetch");
  });

  test("kinds of device", () => {
    const devices = Object.fromEntries(Object.entries(agents).map(([key, agent]) => [key, deviceOf(from(agent))]));
    expect(devices).toStrictEqual({
      iphone: "phone",
      android: "phone",
      androidTablet: "tablet",
      ipad: "tablet",
      mac: "desktop",
      windows: "desktop",
      instagram: "phone",
      line: "phone",
      facebook: "phone",
    });
    expect(deviceOf(new Headers())).toBe("other");
  });
});

describe("system and browser", () => {
  const both = (agent: string) => `${systemOf(from(agent))} ${browserOf(from(agent))}`;
  const windows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)";
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  const pixel = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko)";

  test("of the browsers above", () => {
    expect(Object.fromEntries(Object.entries(agents).map(([key, agent]) => [key, both(agent)]))).toStrictEqual({
      iphone: "ios safari",
      android: "android chrome",
      androidTablet: "android chrome",
      ipad: "ios safari",
      mac: "macos chrome",
      windows: "windows firefox",
      instagram: "ios app",
      line: "ios app",
      facebook: "android app",
    });
  });

  test.each([
    [`${windows} Chrome/143.0.0.0 Safari/537.36`, "windows chrome"],
    [`${windows} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`, "windows edge"],
    [`${windows} Chrome/64.0.3282.140 Safari/537.36 Edge/18.17763`, "windows edge"],
    [`${windows} Chrome/143.0.0.0 Safari/537.36 OPR/127.0.0.0`, "windows opera"],
    ["Opera/9.80 (Windows NT 6.1) Presto/2.12.388 Version/12.18", "windows opera"],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15",
      "macos safari",
    ],
    ["Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36", "chromeos chrome"],
    ["Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0", "linux firefox"],
    ["Mozilla/5.0 (X11; FreeBSD amd64; rv:146.0) Gecko/20100101 Firefox/146.0", "linux firefox"],
    ["Mozilla/5.0 (Wayland; Linux x86_64) AppleWebKit/537.36 Chromium/143.0.0.0 Safari/537.36", "linux chrome"],
    [`${iphone} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, "ios chrome"],
    [`${iphone} FxiOS/146.0 Mobile/15E148 Safari/605.1.15`, "ios firefox"],
    [`${iphone} Version/18.0 EdgiOS/143.0.0.0 Mobile/15E148 Safari/604.1`, "ios edge"],
    [`${iphone} Version/18.0 Mobile/15E148 Safari/604.1 OPT/6.0`, "ios opera"],
    [`${iphone} OPiOS/16.0 Mobile/15E148 Safari/9537.53`, "ios opera"],
    ["Mozilla/5.0 (iPod touch; CPU OS 15_0 like Mac OS X) Version/15.0 Mobile/15E148 Safari/604.1", "ios safari"],
    [`${pixel} Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0`, "android edge"],
    [`${pixel} SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36`, "android samsung"],
    ["Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36", "android app"],
    ["Mozilla/5.0 (PlayStation 5) AppleWebKit/605.1.15 (KHTML, like Gecko)", "other other"],
    ["", "other other"],
  ])("%s", (agent, expected) => expect(both(agent)).toBe(expected));

  test.each([
    "FBAN/FBIOS",
    "FBAV/540.0",
    "FB_IAB/FB4A",
    "Instagram 405.0",
    "Line/15.19.0",
    "MicroMessenger/8.0",
    "musical_ly_41.0",
    "BytedanceWebview/d8a21c6",
    "TikTok 41.0",
    "Snapchat/13.0",
    "Pinterest/13.0",
    "LinkedInApp/9.31",
    "Twitter for iPhone/11.0",
    "GSA/350.0",
  ])("a page opened inside another app: %s", (app) =>
    expect(both(`${iphone} Version/18.0 Mobile/15E148 Safari/604.1 [${app}]`)).toBe("ios app"),
  );

  test("only the start of a long text is searched", () => {
    expect(both(`${"x".repeat(490)} Android Firefox/146.0`)).toBe("android other");
    const nonsense = from(`${"Version/".repeat(12_000)}Safari`);
    const start = performance.now();
    for (let i = 0; i < 5; i++) expect(browserOf(nonsense)).toBe("other");
    expect(performance.now() - start).toBeLessThan(100);
  });

  test("a long text does not make finding the device slow either", () => {
    const nonsense = from(`${"android".repeat(8000)}mobile${"x".repeat(56_000)}`);
    const start = performance.now();
    for (let i = 0; i < 5; i++) deviceOf(nonsense);
    expect(performance.now() - start).toBeLessThan(100);
  });
});

describe("the site with the link", () => {
  const site = (referer: string) => siteOf(new Headers({ referer }), "go.example.com");

  test.each([
    ["", ""],
    ["https://www.youtube.com/watch?v=private#t=1", "youtube.com"],
    ["https://WWW.YouTube.com", "youtube.com"],
    ["http://news.example.co.uk/", "news.example.co.uk"],
    ["https://m.facebook.com/", "m.facebook.com"],
    ["https://my-www.example.com/", "my-www.example.com"],
    ["https://www.www.example.com/", "www.example.com"],
    ["https://%E4%BE%8B%E3%81%88.jp/", "xn--r8jz45g.jp"],
    ["https://example.xn--p1ai/", "example.xn--p1ai"],
    [`https://www.${"a".repeat(56)}.com/`, `${"a".repeat(56)}.com`],
    [`https://example.com/${"x".repeat(100_000)}`, "example.com"],
    // The link's own address says nothing about where the visitor came from.
    ["https://go.example.com/arch", ""],
    ["https://example.com/", "example.com"],
  ])("%s is %j", (referer, expected) => expect(site(referer)).toBe(expected));

  test.each([
    `https://${"a".repeat(57)}.com/`,
    `https://${"a.".repeat(400)}com/`,
    "https://192.0.2.1/",
    "https://3221225985/",
    "https://0x7f.1/",
    "https://[2001:db8::1]/",
    "https://localhost/",
    "https://intranet/",
    "https://example.com:8443/",
    "https://someone@example.com/",
    "https://:secret@example.com/",
    "https://go.example.com:8443/",
    "https://my_site.example.com/",
    "https://example.com./",
    "https://example.c0m/",
    "https://exa$mple.com/",
    'https://exa"mple.com/',
    "https://exa'mple.com/",
    "android-app://com.google.android.gm/",
    "ftp://example.com/",
    "xhttps://example.com/",
    "javascript:alert(1)",
    "data:text/html,<b>",
    "about:blank",
    "null",
    "example.com",
    "//example.com/",
    "https://",
    "https:///",
    "https://exam ple.com/",
    "https://<b>.example/",
    "?",
    "x".repeat(100_000),
    `https://${"%E4%B8%80".repeat(10_000)}`,
  ])("address %# has no usable hostname", (referer) => expect(site(referer), referer.slice(0, 60)).toBe("?"));

  test("whatever is sent, at most 60 harmless characters are kept", async () => {
    const sent = fc.oneof(
      fc.webUrl(),
      fc.string({ unit: "binary-ascii", maxLength: 80 }),
      fc.string({ maxLength: 80 }).map((text) => `https://${text}`),
      fc.string({ unit: "grapheme", maxLength: 30 }).map((text) => `https://${encodeURIComponent(text)}.example/`),
    );
    await fc.assert(
      fc.property(sent, (referer) => {
        // Some characters cannot be sent at all.
        let headers: Headers;
        try {
          headers = new Headers({ referer });
        } catch {
          return;
        }
        expect(siteOf(headers, "go.example.com")).toMatch(/^(?:|\?|(?=.{4,60}$)[a-z0-9-]+(?:\.[a-z0-9-]+)+)$/);
      }),
      { numRuns: 2000 },
    );
  });
});

test("only well-formed countries are kept", () => {
  const country = (value: unknown) => countryOf({ cf: { country: value } } as unknown as Request);
  expect(["TW", "T1", "XX", "A1", "tw", "<b>", "", "TWN", "xTW", undefined].map(country)).toStrictEqual([
    "TW",
    "T1",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
  ]);
  expect(countryOf(new Request("https://x.example/"))).toBe("");
});

test("a long nonsense tag is refused without searching through it", () => {
  const query = new URLSearchParams({ tag: `${"-".repeat(16_000)}a` });
  const start = performance.now();
  for (let i = 0; i < 5; i++) expect(sourceOf(query)).toBe("?");
  expect(performance.now() - start).toBeLessThan(100);
});

test("a tag is a registered-looking label or unknown, never the visitor's own text", () => {
  const source = (query: string) => sourceOf(new URLSearchParams(query));
  expect(source("")).toBe("");
  expect(source("tag=")).toBe("");
  expect(source("tag=%20Discord%20")).toBe("discord");
  expect(parseSource(" Discord ")).toBe("discord");
  expect(source("utm_source=newsletter")).toBe("newsletter");
  expect(source("tag=a&utm_source=b")).toBe("a");
  // The rest of the address may be in capital letters, and such a value is passed on as well.
  expect(source("UTM_SOURCE=Newsletter")).toBe("newsletter");
  expect(source("x=1&TAG=A&UTM_SOURCE=b")).toBe("a");
  // They only count if there is none in the usual spelling.
  expect(source("TAG=other&tag=discord")).toBe("discord");
  expect(source("TAG=other&utm_source=mail")).toBe("mail");
  // Chat apps can make the character after an address part of it.
  for (const end of [".", ")", "。", "/", "\u200b", "»."]) expect(source(`tag=discord${end}`), end).toBe("discord");
  // A label can end with "-", and "a" may be another one.
  for (const end of ["", ".", "\u200b", ".-"]) expect(source(`tag=a-${end}`), end).toBe("a-");
  expect(source("tag=.")).toBe("?");
  expect(source("tag=192.0.2.1")).toBe("?");
  expect(source("tag=someone@example.com")).toBe("?");
  expect(source("tag=?")).toBe("?");
  expect(parseSource("?")).toBeUndefined();
  expect(parseSource("a".repeat(33))).toBeUndefined();
});
