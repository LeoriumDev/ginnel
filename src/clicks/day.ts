// Making a formatter takes far longer than using it, so each time zone's formatter is kept.
const formatters = new Map<string, Intl.DateTimeFormat>();

/** Throws a RangeError if the time zone does not exist. */
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const known = formatters.get(timeZone);
  if (known) return known;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  formatters.set(timeZone, formatter);
  return formatter;
}

/** The calendar day at a moment in the owner's time zone, as "2026-12-24". */
export function dayIn(timeZone: string, moment: Date): string {
  const parts = formatterFor(timeZone).formatToParts(moment);
  const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year").padStart(4, "0")}-${get("month")}-${get("day")}`;
}

/** Moves a day such as "2026-12-24" by whole days. Uses UTC, where every day has 24 hours. */
export function addDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
}

/** How many days there are from one day to another, both included. */
export function countDaysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
}

export function isTimeZone(name: string): boolean {
  try {
    formatterFor(name);
    return true;
  } catch {
    return false;
  }
}
