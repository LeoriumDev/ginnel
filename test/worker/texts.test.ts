import { expect, test } from "vitest";
import { en } from "../../src/admin/texts/en.tsx";
import { tour } from "../support/tour.ts";

const places = new Set<string>();

/**
 * Replaces each text by its place in brackets, such as ⟦list.title⟧. A function adds the values it was given. Dates and
 * countries only leave brackets, and numbers stay.
 */
function mark(value: unknown, place: string): unknown {
  if (place === "format")
    return { ...en.format, moment: () => "⟦⟧", date: () => "⟦⟧", day: () => "⟦⟧", country: () => "⟦⟧" };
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
Object.assign(en, mark(en, ""));

/** Attributes that nobody reads. Any other one has to consist of texts too. */
const TECHNICAL = new Set(
  `accept action autocapitalize autocomplete charset class content crossorigin d download enctype for height high href id inputmode
   list low max maxlength media method min name optimum popover popovertarget popovertargetaction r rel role rows rx
   spellcheck src step tabindex target text-anchor transform type value viewbox width x x1 x2 y y1 y2
   aria-current aria-hidden aria-labelledby data-copy
   data-draw data-plain data-with-image data-select-all data-submit data-toggle-theme data-without-script`.split(/\s+/),
);
/** What the tour itself wrote into the database or an address, and names that are the same in every language. */
const DATA = [
  /owner@example\.com/g,
  /https?:\/\/[^\s"<]+/g,
  /(?:go\.localhost|www\.example\.com|example\.com|nowhere|mailto:a)[^\s"<]*/g,
  /\b(?:alpha|beta|gamma|delta|discord|youtube|omega)[-\w]*/g,
  /\bUTC\b|Asia\/Taipei|Nowhere/g,
  /Ginnel|English|正體中文/g,
  /\b(?:Windows|iOS|Android|ChromeOS|macOS|Linux|Edge|Opera|Samsung Internet|Firefox|Chrome|Safari)\b/g,
  // The first letter of "example.com", in front of each link of the list.
  /^E$/g,
];

/** The words of a page that come neither from the texts nor from the data. */
async function forgotten(html: string): Promise<string[]> {
  const words: string[] = [];
  let hidden = false;
  let text = "";
  const page = new HTMLRewriter()
    .on("*", {
      element: ({ attributes }) => {
        for (const [name, value] of attributes) if (!TECHNICAL.has(name ?? "")) words.push(value ?? "");
      },
    })
    // Nobody reads scripts, and the names of the time zones are the values that are saved.
    .on("script, #zones", {
      element: (element) => {
        hidden = true;
        element.onEndTag(() => {
          hidden = false;
        });
      },
    })
    .onDocument({
      text: (part) => {
        if (!hidden) text += part.text;
        if (!part.lastInTextNode) return;
        words.push(text);
        text = "";
      },
    });
  await page.transform(new Response(html)).text();
  return words
    .map((found) => DATA.reduce((rest, data) => rest.replaceAll(data, ""), found.replaceAll(/⟦[^⟧]*⟧|&#?\w+;/g, " ")))
    .filter((found) => /\p{L}/u.test(found))
    .map((found) => found.trim().slice(0, 200));
}

test("every word on every page comes from the texts, and every text is on a page", { timeout: 120_000 }, async () => {
  const pages = await tour("en");
  const found: string[] = [];
  for (const [page, html] of pages) for (const words of await forgotten(html)) found.push(`${page}: ${words}`);
  expect(found).toStrictEqual([]);
  const all = [...pages.values()].join("");
  expect([...places].filter((place) => !all.includes(`⟦${place}⟧`))).toStrictEqual([]);
});
