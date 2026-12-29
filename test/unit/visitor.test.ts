import { describe, expect, test } from "vitest";
import { countryOf, deviceOf, kindOf, parseSource, sourceOf } from "../../src/clicks/visitor.ts";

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
