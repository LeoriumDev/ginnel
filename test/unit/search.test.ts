import { expect, test } from "vitest";
import { spellings } from "../../src/links/search.ts";

test("a short address is recognized in every spelling a browser accepts", () => {
  const name = (text: string) => spellings(text, "xn--caf-dma.example").name;
  for (const text of ["café.example/docs", "https://CAFÉ.example/docs?tag=x", "http://xn--caf-dma.example:8787/docs/"])
    expect(name(text), text).toBe("docs");
  for (const text of ["cafe.example/docs", "https://sub.café.example/docs", "docs"])
    expect(name(text), text).toBe(text.toLowerCase());
});
