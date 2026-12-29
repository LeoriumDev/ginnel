import { expect, test, vi } from "vitest";
import { tour } from "../support/tour.ts";

const places = new Set<string>();

/** Replaces each text by its place in brackets, such as ⟦list.title⟧. A function adds the values it was given. */
function mark(value: unknown, place: string): unknown {
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([key, part]) => [key, mark(part, place === "" ? key : `${place}.${key}`)]),
    );
  places.add(place);
  return typeof value === "function"
    ? (...values: (string | number)[]) => [`⟦${place}⟧`, ...values].join(" ")
    : `⟦${place}⟧`;
}

// Every page then consists of brackets, of data such as names and numbers, and of what was forgotten.
vi.mock(import("../../src/admin/texts/en.tsx"), async (load) => {
  const { en } = await load();
  return { en: mark(en, "") as typeof en };
});

/** Attributes that nobody reads. Any other one has to consist of texts too. */
const TECHNICAL = new Set(
  `action autocapitalize autocomplete charset class content crossorigin d download height high href htmlfor id inputmode
   list low max maxlength media method min name optimum popover popovertarget popovertargetaction r rel role rows rx
   spellcheck src step tabindex target text-anchor transform type value viewbox width x x1 x2 y y1 y2
   aria-current aria-hidden aria-labelledby data-copy`.split(/\s+/),
);
/** What the tour itself wrote into the database or an address, and names that are the same in every language. */
const DATA = [
  /https?:\/\/[^\s"<]+/g,
  /(?:go\.localhost|www\.example\.com|example\.com|nowhere|mailto:a)[^\s"<]*/g,
  /(?:owner|second\.owner)@example\.com/gi,
  /\b(?:alpha|beta|gamma|delta|discord|youtube|omega)[-\w]*/g,
  /\bUTC\b|Asia\/Taipei|Nowhere/g,
  /Ginnel|English|正體中文/g,
];

/** The words of a page that come neither from the texts nor from the data. */
function forgotten(html: string): string[] {
  const visible = html
    .replaceAll(/<script[\s\S]*?<\/script>|<!doctype html>/g, "")
    // The names of the time zones are the values that are saved.
    .replaceAll(/<datalist id="zones">[\s\S]*?<\/datalist>/g, "");
  const attributes = [...visible.matchAll(/ ([a-z][a-z0-9-]*)="([^"]*)"/gi)].flatMap(([, name = "", value = ""]) =>
    TECHNICAL.has(name.toLowerCase()) ? [] : [value],
  );
  return [...attributes, ...visible.split(/<[^>]*>/)]
    .map((text) => DATA.reduce((rest, data) => rest.replaceAll(data, ""), text.replaceAll(/⟦[^⟧]*⟧|&#?\w+;/g, " ")))
    .filter((text) => /\p{L}/u.test(text))
    .map((text) => text.trim().slice(0, 200));
}

test("every word on every page comes from the texts, and every text is on a page", { timeout: 120_000 }, async () => {
  const pages = await tour("en");
  const found = [...pages].flatMap(([page, html]) => forgotten(html).map((words) => `${page}: ${words}`));
  expect(found).toStrictEqual([]);
  const all = [...pages.values()].join("");
  expect([...places].filter((place) => !place.startsWith("format.") && !all.includes(`⟦${place}⟧`))).toStrictEqual([]);
});
