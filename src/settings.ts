import { isTimeZone } from "./clicks/day.ts";
import { RANDOM_LENGTH } from "./links/name.ts";
import type { Level } from "./clicks/store.ts";
import type { Plan } from "./usage.ts";

export interface Settings {
  statistics: Level;
  /** Decides when a day starts. A change applies to new clicks only. */
  timeZone: string;
  /** How many characters a random name gets. */
  randomLength: number;
  plan: Plan;
  /** Whether search engines may list the short links. */
  searchEngines: "hide" | "show";
  /** Whether "basic" statistics also count hours, systems, browsers and referring sites. */
  details: "off" | "on";
  /** The language of the admin page. "auto" follows the browser. */
  language: "auto" | "en" | "zh-TW";
}

/** The settings an owner can change, by their key in the database. */
export const SETTING_KEYS = [
  "statistics",
  "time_zone",
  "random_length",
  "plan",
  "search_engines",
  "details",
  "language",
] as const;
export type SettingValues = Record<(typeof SETTING_KEYS)[number], string>;

/** Unreadable values fall back to the choice that stores less. Every key must be given, so none is forgotten. */
export function toSettings(stored: Record<keyof SettingValues, string | null | undefined>): Settings {
  const length = Number(stored.random_length);
  return {
    statistics: stored.statistics === "basic" ? "basic" : "off",
    timeZone: stored.time_zone && isTimeZone(stored.time_zone) ? stored.time_zone : "UTC",
    randomLength: length >= RANDOM_LENGTH.shortest && length <= RANDOM_LENGTH.longest ? length : RANDOM_LENGTH.usual,
    plan: stored.plan === "paid" ? "paid" : "free",
    searchEngines: stored.search_engines === "show" ? "show" : "hide",
    details: stored.details === "on" ? "on" : "off",
    language: stored.language === "en" || stored.language === "zh-TW" ? stored.language : "auto",
  };
}

export async function readSettings(db: D1Database): Promise<Settings> {
  const { results } = await db.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  const values = new Map(results.map((row) => [row.key, row.value]));
  return toSettings(
    Object.fromEntries(SETTING_KEYS.map((key) => [key, values.get(key)])) as Record<keyof SettingValues, string>,
  );
}

export function toValues(settings: Settings): SettingValues {
  return {
    statistics: settings.statistics,
    time_zone: settings.timeZone,
    random_length: String(settings.randomLength),
    plan: settings.plan,
    search_engines: settings.searchEngines,
    details: settings.details,
    language: settings.language,
  };
}

export async function saveSettings(db: D1Database, values: Partial<SettingValues>): Promise<void> {
  await db
    .prepare(
      `INSERT INTO settings (key, value) SELECT key, value FROM json_each(?1) WHERE true
       ON CONFLICT DO UPDATE SET value = excluded.value`,
    )
    .bind(JSON.stringify(values))
    .run();
}
