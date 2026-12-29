import { describe, expect, test } from "vitest";
import { LANGUAGES, textsFor } from "../../src/admin/texts/index.ts";

type Text = string | ((...values: number[]) => unknown);

/** Every text of a language by its place, such as "list.title". */
function texts(group: object, place = ""): [string, Text][] {
  return Object.entries(group).flatMap(([key, value]: [string, Text | object]) => {
    if (key === "format" || key === "lang") return [];
    const here = place === "" ? key : `${place}.${key}`;
    return typeof value === "object" ? texts(value, here) : [[here, value]];
  });
}

const english = new Map(texts(LANGUAGES.en.texts));
/** What a text says with these values. English decides how many there are, because the type check allows fewer. */
const say = (place: string, text: Text, values: number[]): string =>
  typeof text === "string" ? text : String(text(...values.slice(0, english.get(place)?.length)));
/** The same in every language. */
const NAMES = ["link.png", "settings.paid"];

describe.each(Object.entries(LANGUAGES))("%s", (language, { texts: own }) => {
  const all = texts(own);

  test("no text is empty or forgets one of its values", () => {
    for (const [place, text] of all) {
      expect(say(place, text, [1, 1, 1]).trim(), place).not.toBe("");
      if (typeof text === "string") continue;
      const values = [1000001, 1000002, 1000003].slice(0, english.get(place)?.length);
      const said = say(place, text, values).replaceAll(/(?<=\d),(?=\d)/g, "");
      for (const value of values) expect(said, `${place} forgets a value`).toContain(String(value));
    }
  });

  test("a text has the same links and marks as in English", () => {
    const marks = (text: string) => (text.match(/<[^>]+>/g) ?? []).toSorted();
    for (const [place, text] of all)
      expect(marks(say(place, text, [1, 2, 3])), place).toStrictEqual(
        marks(say(place, english.get(place) ?? "", [1, 2, 3])),
      );
  });

  test("no text was left in English", () => {
    if (language === "en") return;
    const same = all.filter(([place, text]) =>
      [1, 2].some((value) => {
        const values = [value, value, value];
        return say(place, text, values) === say(place, english.get(place) ?? "", values);
      }),
    );
    expect(same.map(([place]) => place)).toStrictEqual(NAMES);
  });

  // A line break inside a long text of a .tsx file becomes a space, which Chinese does not have there.
  test("Chinese characters have no space between them", () => {
    for (const [place, text] of all) {
      const words = say(place, text, [1, 2, 3]).split(/<[^>]+>/);
      expect(words.join(""), place).not.toMatch(
        /\p{Script=Han}\s+\p{Script=Han}|\s[，。、；：「」（）]|[，。、；：「」（）]\s/u,
      );
    }
  });

  test("is the language the page claims to be in", () => expect(own.lang).toBe(language));
});

test("without a choice the browser decides, and with one it does not", () => {
  for (const [asked, lang] of [
    ["zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7", "zh-TW"],
    ["zh-Hant-HK", "zh-TW"],
    ["ZH-HK, en;q=0.5", "zh-TW"],
    ["zh-MO", "zh-TW"],
    ["fr,zh-TW;q=0.8", "zh-TW"],
    ["en-US,en;q=0.9,zh-TW;q=0.8", "en"],
    // These read simplified characters, which have no translation yet.
    ["zh-CN,zh;q=0.9", "en"],
    ["zh-Hans-TW", "en"],
    ["fr", "en"],
    ["*", "en"],
    ["", "en"],
    [undefined, "en"],
  ] as const) {
    expect(textsFor("auto", asked).lang, asked).toBe(lang);
    expect(textsFor("en", asked).lang).toBe("en");
    expect(textsFor("zh-TW", asked).lang).toBe("zh-TW");
  }
});
