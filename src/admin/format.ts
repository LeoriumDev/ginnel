import type { Share } from "../clicks/store.ts";

export interface Formats {
  number: (value: number) => string;
  /** A day and a time. */
  moment: (iso: string, timeZone: string) => string;
  /** The day something happened, with the year only if it is not this year. */
  date: (iso: string, timeZone: string, now: Date) => string;
  /** A calendar day such as "2026-12-24", which has no time zone. */
  day: (day: string, parts: "day" | "day and year" | "month") => string;
  /** The name of a country by its two letters. */
  country: (code: string) => string;
}

/**
 * Writes numbers, dates and countries as a language does. "dates" can name another variant of it for dates. Months are
 * words such as "Dec", or digits where those take less room, as in "12/24".
 */
export function formatsFor(language: string, dates = language, months: "words" | "digits" = "words"): Formats {
  const short = months === "words" ? "short" : "numeric";
  // Making a formatter takes far longer than using it, and one page can show a hundred dates. Each is made when it is
  // first needed, so that a redirect and the other languages do not wait for it.
  const kept = new Map<string, Intl.DateTimeFormat>();
  let numbers: Intl.NumberFormat | undefined;
  let countries: Intl.DisplayNames | undefined;

  const format = (moment: string, options: Intl.DateTimeFormatOptions): string => {
    const key = JSON.stringify(options);
    const formatter = kept.get(key) ?? new Intl.DateTimeFormat(dates, options);
    kept.set(key, formatter);
    return formatter.format(new Date(moment));
  };
  return {
    number: (value) => (numbers ??= new Intl.NumberFormat(language)).format(value),
    moment: (iso, timeZone) =>
      format(iso, { timeZone, dateStyle: months === "words" ? "medium" : "short", timeStyle: "short" }),
    date: (iso, timeZone, now) => {
      const year = (moment: string) => format(moment, { timeZone, year: "numeric" });
      const thisYear = year(iso) === year(now.toISOString());
      return format(iso, { timeZone, day: "numeric", month: short, ...(thisYear ? {} : { year: "numeric" }) });
    },
    day: (day, parts) =>
      format(`${day}T00:00:00Z`, {
        timeZone: "UTC",
        month: short,
        ...(parts === "month" ? {} : { day: "numeric" }),
        ...(parts === "day" ? {} : { year: "numeric" }),
      }),
    country: (code) => {
      try {
        return (countries ??= new Intl.DisplayNames(language, { type: "region", fallback: "code" })).of(code) ?? code;
      } catch {
        // An imported count can carry a code that is not a country.
        return code;
      }
    },
  };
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

export interface Bar {
  /** The day, the month, or the first day of the week. */
  label: string;
  clicks: number;
}

/** Also a value in addresses, so it is never translated. */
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
export function toBars(days: readonly Share[], formatDay: Formats["day"], wanted?: Unit): { unit: Unit; bars: Bar[] } {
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
      // In a range of a year, the same day of two years would look the same.
      const parts = unit === "Month" ? "month" : days.length > 364 ? "day and year" : "day";
      bars.set(key, { label: formatDay(day.value, parts), clicks: day.clicks });
    }
  });
  return { unit, bars: [...bars.values()] };
}
