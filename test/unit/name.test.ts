import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { parseName, randomName, readPath } from "../../src/links/name.ts";

const part = fc
  .stringMatching(/^[a-z0-9]{1,8}(-[a-z0-9]{1,8}){0,2}$/)
  .filter((text) => text !== "q" && text !== "cdn-cgi");
const name = fc.array(part, { minLength: 1, maxLength: 3 }).map((parts) => parts.join("/"));

describe("names the owner types", () => {
  test.each([
    ["arch", "arch"],
    ["  /Arch/ ", "arch"],
    ["docs/Setup", "docs/setup"],
    ["a", "a"],
    ["a--b/c--d", "a--b/c--d"],
    ["//arch//", "arch"],
    ["a".repeat(100), "a".repeat(100)],
    ["qr", "qr"],
    ["2026", "2026"],
    ["health", "health"],
    ["a/q", "a/q"],
  ])("%j is stored as %j", (input, expected) => expect(parseName(input)).toStrictEqual({ name: expected }));

  test.each([
    ["", "empty"],
    [" / ", "empty"],
    ["a".repeat(101), "long"],
    ["a b", "characters"],
    ["café", "characters"],
    ["a_b", "characters"],
    ["-a", "characters"],
    ["a-", "characters"],
    ["a//b", "characters"],
    ["a/../b", "characters"],
    ["a.b", "characters"],
    ["ａｂ", "characters"],
    ["_/health", "characters"],
    ["q", "reserved"],
    ["Q/x", "reserved"],
    ["cdn-cgi/trace", "reserved"],
    ["robots.txt", "characters"],
  ])("%j is refused: %s", (input, problem) => expect(parseName(input)).toStrictEqual({ problem }));
});

describe("paths visitors open", () => {
  test("every name is found again, however it is written", async () => {
    await fc.assert(
      fc.property(
        name,
        fc.constantFrom(
          "",
          "/",
          ").",
          "!!!",
          "//",
          ".",
          ",",
          ")",
          "。",
          "%20",
          "」",
          "/.",
          "\u200b",
          "\ufe0f",
          "\u200e.",
          "\u2060",
        ),
        fc.boolean(),
        fc.boolean(),
        (value, end, capitals, qr) => {
          const path = new URL(`https://go.example${qr ? "/q/" : "/"}${value}${end}`).pathname;
          expect(readPath(capitals ? path.toUpperCase() : path)).toStrictEqual({
            name: value,
            via: qr ? "qr" : "link",
          });
        },
      ),
    );
  });

  test("whatever is found is a valid name, and nothing throws", async () => {
    await fc.assert(
      fc.property(fc.oneof(fc.string({ unit: "binary" }), fc.webPath()), (text) => {
        const found = readPath("/" + text);
        if (found) expect(parseName(found.name)).toStrictEqual({ name: found.name });
      }),
    );
  });

  test.each([
    "/",
    "/q",
    "/q/",
    "/_/health",
    "/_/x",
    "/%",
    "/%ff",
    "/a b",
    "/q/q/x",
    "/cdn-cgi/x",
    "/a//b",
    "/q/cdn-cgi",
    "",
  ])("%j is no link", (path) => expect(readPath(path)).toBeUndefined());
});

test("other letters after a name are not cut off", () => {
  for (const path of ["/café", "/map/東京", "/a%00", "/book/📕", "/a%C3%A9."])
    expect(readPath(path), path).toBeUndefined();
});

test("long nonsense is refused without searching through it", () => {
  const start = performance.now();
  for (let i = 0; i < 100; i++) expect(readPath(`/${"-".repeat(16_000)}a`)).toBeUndefined();
  expect(performance.now() - start).toBeLessThan(100);
});

test("random names use every letter equally often and pass the rules", () => {
  // Every possible byte once, over and over: any unevenness then comes from the code, not from chance.
  let next = 0;
  const bytes = (count: number) => Uint8Array.from({ length: count }, () => next++ % 256);
  const counts = new Map<string, number>();
  for (let i = 0; i < 252; i++) {
    const letter = randomName(1, bytes);
    counts.set(letter, (counts.get(letter) ?? 0) + 1);
  }
  expect([...counts.keys()].toSorted().join("")).toBe("23456789bcdfghjkmnpqrstvwxyz");
  expect(new Set(counts.values())).toStrictEqual(new Set([9]));
  const value = randomName(8, bytes);
  expect(parseName(value)).toStrictEqual({ name: value });
  expect(value).toHaveLength(8);
});
