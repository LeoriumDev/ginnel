import type { Settings } from "../../settings.ts";
import { en } from "./en.tsx";
import { zhTW } from "./zh-TW.tsx";

export type Texts = typeof en;

/** Each language with its own name for itself, and what a browser that wants it asks for. */
export const LANGUAGES = {
  en: { texts: en, name: "English", asked: /^en\b/i },
  // Hong Kong and Macau write Traditional Chinese too. "zh" alone, "zh-CN" and "zh-Hans-TW" mean the simplified one.
  "zh-TW": { texts: zhTW, name: "正體中文", asked: /^zh-(?:hant|tw|hk|mo)\b/i },
} satisfies Record<Exclude<Settings["language"], "auto">, { texts: Texts; name: string; asked: RegExp }>;

/** The texts in the chosen language. "asked" is the browser's list of languages, with the favourite first. */
export function textsFor(choice: Settings["language"], asked = ""): Texts {
  if (choice !== "auto") return LANGUAGES[choice].texts;
  for (const tag of asked.split(",")) {
    const wanted = Object.values(LANGUAGES).find((language) => language.asked.test(tag.trim()));
    if (wanted) return wanted.texts;
  }
  return en;
}
