import type { Share } from "../clicks/store.ts";

const numbers = new Intl.NumberFormat("en");
export const formatNumber = (value: number): string => numbers.format(value);

// Making a formatter takes far longer than using it, and one page can show a hundred dates.
const kept = new Map<string, Intl.DateTimeFormat>();
function format(moment: string, options: Intl.DateTimeFormatOptions): string {
  const key = JSON.stringify(options);
  const formatter = kept.get(key) ?? new Intl.DateTimeFormat("en-GB", options);
  kept.set(key, formatter);
  return formatter.format(new Date(moment));
}

export function formatMoment(iso: string, timeZone: string): string {
  return format(iso, { timeZone, dateStyle: "medium", timeStyle: "short" });
}

/** Days are calendar days without a time zone, so they are formatted in UTC. */
function formatDay(day: string, options: Intl.DateTimeFormatOptions): string {
  return format(`${day}T00:00:00Z`, { timeZone: "UTC", ...options });
}

/** The day something happened, with the year only if it is not this year. */
export function formatDate(iso: string, timeZone: string, now: Date): string {
  const year = (moment: string) => format(moment, { timeZone, year: "numeric" });
  const thisYear = year(iso) === year(now.toISOString());
  return format(iso, { timeZone, day: "numeric", month: "short", ...(thisYear ? {} : { year: "numeric" }) });
}

/** The two letters of a country as its flag. Systems without flags show the letters. */
export function flag(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return "🌐";
  return code.replaceAll(/./g, (letter) => String.fromCodePoint(0x1f1e6 + letter.charCodeAt(0) - 65));
}

/** The top of a chart's scale: a round number whose half is a whole number. */
export function scaleTop(highest: number): number {
  const power = 10 ** Math.max(0, Math.ceil(Math.log10(Math.max(highest, 1))) - 1);
  return ([2, 4, 6, 8, 10].find((step) => step * power >= highest) ?? 10) * power;
}

const countries = new Intl.DisplayNames("en", { type: "region", fallback: "code" });
export function formatCountry(code: string): string {
  if (code === "") return "Unknown";
  if (code === "T1") return "Tor network";
  try {
    return countries.of(code) ?? code;
  } catch {
    // An imported count can carry a code that is not a country.
    return code;
  }
}

export interface Bar {
  label: string;
  clicks: number;
}

export type Unit = "Day" | "Week" | "Month";

/** What a bar can stand for in a range of so many days: more than one bar, but not so many that they are too thin. */
export function possibleUnits(days: number): Unit[] {
  const units: Unit[] = [];
  if (days <= 100) units.push("Day");
  if (days > 7 && days <= 700) units.push("Week");
  if (days > 31) units.push("Month");
  return units;
}

/** Joins days into weeks or months, if that is wanted or the range is too long for one bar per day. */
export function toBars(days: readonly Share[], wanted?: Unit): { unit: Unit; bars: Bar[] } {
  const usual = days.length <= 45 ? "Day" : days.length <= 200 ? "Week" : "Month";
  const unit = wanted && possibleUnits(days.length).includes(wanted) ? wanted : usual;
  const bars = new Map<string, Bar>();
  days.forEach((day, index) => {
    // Weeks are counted back from the last day, so the newest bar is always a full week.
    const key =
      unit === "Day"
        ? day.value
        : unit === "Month"
          ? day.value.slice(0, 7)
          : String(Math.floor((days.length - 1 - index) / 7));
    const bar = bars.get(key);
    if (bar) bar.clicks += day.clicks;
    else {
      const label =
        unit === "Month"
          ? formatDay(day.value, { month: "short", year: "numeric" })
          : formatDay(day.value, {
              day: "numeric",
              month: "short",
              // The same day of two years would look the same.
              ...(days.length > 364 ? { year: "numeric" } : {}),
            });
      bars.set(key, { label: unit === "Week" ? `Week of ${label}` : label, clicks: day.clicks });
    }
  });
  return { unit, bars: [...bars.values()] };
}
