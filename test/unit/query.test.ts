import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { addQuery } from "../../src/redirect/query.ts";

describe("values a visitor adds", () => {
  test.each([
    ["https://a.example/", "", "all", "https://a.example/"],
    ["https://a.example/", "?utm_source=x", "utm", "https://a.example/?utm_source=x"],
    ["https://a.example/?b=1#top", "?utm_source=x&c=2", "utm", "https://a.example/?b=1&utm_source=x#top"],
    ["https://a.example/?b=1", "?c=2&c=3", "all", "https://a.example/?b=1&c=2&c=3"],
    ["https://a.example/?", "?c=2", "all", "https://a.example/?c=2"],
    ["https://a.example/#x?y=1", "?c=2", "all", "https://a.example/?c=2#x?y=1"],
    ["https://a.example/?q=why?", "?c=2", "all", "https://a.example/?q=why?&c=2"],
    ["https://a.example/?b=1&", "?c=2", "all", "https://a.example/?b=1&c=2"],
    ["https://a.example/", "?c=what?&&d=1", "all", "https://a.example/?c=what?&d=1"],
    ["https://a.example/?ref[a]=me", "?ref[bcd]=thief", "all", "https://a.example/?ref[a]=me"],
    ["https://a.example/??v=1", "?%3Fv=2", "all", "https://a.example/??v=1"],
    ["https://a.example/?utm_item_id=1", "?utm_item.id=2", "utm", "https://a.example/?utm_item_id=1"],
    ["https://a.example/?v=mine", "?v%00=theirs&V%00x=theirs", "all", "https://a.example/?v=mine"],
    ["https://a.example/", "?utm.foo=x&utm+bar=y", "utm", "https://a.example/"],
    ["https://a.example/?x=1;utm_source=me", "?utm_source=you", "utm", "https://a.example/?x=1;utm_source=me"],
    // What PHP and some older servers would read as the owner's value.
    [
      "https://a.example/?ref_id=me",
      "?ref.id=thief&ref%20id=thief&ref[id=thief",
      "all",
      "https://a.example/?ref_id=me&ref[id=thief",
    ],
    ["https://a.example/?v=mine", "?utm_source=x;v=theirs", "utm", "https://a.example/?v=mine&utm_source=x%3Bv=theirs"],
    // Nobody may replace what the owner set.
    ["https://youtube.com/watch?v=OWNER", "?v=THIEF", "all", "https://youtube.com/watch?v=OWNER"],
    ["https://a.example/?ref=me", "?REF=thief&%72ef=thief&ref[]=thief&+ref=thief", "all", "https://a.example/?ref=me"],
    ["https://a.example/?utm_source=mine", "?utm_source=theirs", "utm", "https://a.example/?utm_source=mine"],
    // An open redirect on the other side is not reachable unless the owner passes everything on.
    ["https://a.example/login", "?next=https://evil.example", "utm", "https://a.example/login"],
    ["https://a.example/login", "?next=utm_x&my_utm_source=x", "utm", "https://a.example/login"],
    // "tag" is this program's own label. The owner's Amazon tag stays.
    ["https://amazon.com/dp/1?tag=mine-20", "?tag=discord", "all", "https://amazon.com/dp/1?tag=mine-20"],
    ["https://a.example/", "?tag=discord&TAG=x", "all", "https://a.example/"],
    // Signed addresses keep every character.
    [
      "https://a.example/f?n=my%20file&sig=a/b~c==",
      "?fbclid=1",
      "all",
      "https://a.example/f?n=my%20file&sig=a/b~c==&fbclid=1",
    ],
  ] as const)("%s with %s (%s)", (destination, query, pass, expected) =>
    expect(addQuery(destination, query, pass)).toBe(expected),
  );

  test("the owner's address is only ever extended", async () => {
    const text = fc.string({ maxLength: 12 });
    const visitor = fc.array(fc.tuple(fc.oneof(text, fc.constantFrom("v", "V", "utm_a", "tag", "next")), text), {
      maxLength: 6,
    });
    await fc.assert(
      fc.property(
        fc.webUrl({ withQueryParameters: true, withFragments: true }),
        visitor,
        fc.string(),
        fc.constantFrom("utm", "all"),
        (url, pairs, raw, pass) => {
          const destination = new URL(url).href;
          for (const query of [
            new URL(`https://x.example/?${new URLSearchParams(pairs).toString()}`).search,
            new URL("https://x.example/?" + raw).search,
          ]) {
            const result = addQuery(destination, query, pass);
            const [before, fragment] = split(destination);
            expect(result.startsWith(before)).toBe(true);
            expect(split(result)[1]).toBe(fragment);
            expect(new URL(result).origin + new URL(result).pathname).toBe(
              new URL(destination).origin + new URL(destination).pathname,
            );
            // A header must not contain a line break, whatever a visitor sends.
            expect(result).not.toMatch(/[\r\n]/);
            for (const [key, value] of new URL(destination).searchParams)
              expect(new URL(result).searchParams.getAll(key)).toContain(value);
          }
        },
      ),
      { numRuns: 1000 },
    );
  });
});

function split(url: string): [string, string] {
  const hash = url.indexOf("#");
  return hash === -1 ? [url, ""] : [url.slice(0, hash), url.slice(hash)];
}
