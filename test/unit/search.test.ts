import { expect, test } from "vitest";
import { spellings } from "../../src/links/search.ts";

test("a short address is recognized in every spelling a browser accepts", () => {
  const name = (text: string) => spellings(text, "xn--caf-dma.example").name;
  for (const text of [
    "café.example/docs",
    "https://CAFÉ.example/docs?tag=x",
    "http://xn--caf-dma.example:8787/docs/",
    "café.example./docs",
  ])
    expect(name(text), text).toBe("docs");
  for (const text of ["cafe.example/docs", "https://sub.café.example/docs", "docs"])
    expect(name(text), text).toBe(text.toLowerCase());
});

test("a destination is searched for as it is saved, and only as much of it as was typed", () => {
  const host = (text: string) => spellings(text, "go.example.com").host;
  expect(host("[2606:4700::1111]?a=1")).toBe("[2606:4700::1111]/?a=1");
  expect(host("example.com:443")).toBe("example.com");
  // Without the "/", this would also find "example.com.au".
  expect(host("example.com:443/")).toBe("example.com/");
  expect(host("café.example/")).toBe("xn--caf-dma.example/");
});
