import { addDays } from "../../src/clicks/day.ts";
import { expect, test } from "vitest";
import { flag, formatCountry, formatDate, scaleTop, toBars } from "../../src/admin/format.ts";

test("a chart's scale is round, has a whole middle and fits the highest bar closely", () => {
  expect([1, 2, 3, 10, 11, 66, 81, 101, 1234].map(scaleTop)).toStrictEqual([2, 2, 4, 10, 20, 80, 100, 200, 2000]);
  for (let highest = 1; highest < 5000; highest++) {
    const top = scaleTop(highest);
    expect(top).toBeGreaterThanOrEqual(highest);
    expect(top).toBeLessThanOrEqual(highest * 2);
    expect(top % 2).toBe(0);
  }
});

test("a date is a day in the owner's time zone and names the year only when it is another one", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  expect(formatDate("2026-03-01T20:00:00Z", "Asia/Taipei", now)).toBe("2 Mar");
  expect(formatDate("2025-12-31T17:00:00Z", "Asia/Taipei", now)).toBe("1 Jan");
  expect(formatDate("2025-12-31T17:00:00Z", "UTC", now)).toBe("31 Dec 2025");
});

test("a country has a flag, anything else a globe", () => {
  expect(flag("TW")).toBe("🇹🇼");
  for (const code of ["", "T1", "tw", "TWN"]) expect(flag(code)).toBe("🌐");
});

test("a country is written out, and an unusual code does not get lost", () => {
  expect(["TW", "", "T1", "A1", "??"].map(formatCountry)).toStrictEqual([
    "Taiwan",
    "Unknown",
    "Tor network",
    "A1",
    "??",
  ]);
});

test("long ranges are joined into weeks that end today, then into calendar months", () => {
  const until = (last: string, count: number) =>
    Array.from({ length: count }, (_, index) => ({ value: addDays(last, index + 1 - count), clicks: 1 }));
  expect(toBars(until("2026-12-24", 45)).unit).toBe("Day");
  const weeks = toBars(until("2026-12-24", 46));
  expect([weeks.unit, weeks.bars.map((bar) => bar.clicks)]).toStrictEqual(["Week", [4, 7, 7, 7, 7, 7, 7]]);
  expect(weeks.bars.at(-1)?.label).toBe("Week of 18 Dec");
  expect(toBars(until("2026-12-24", 200)).unit).toBe("Week");
  const months = toBars(until("2026-12-24", 201));
  expect(months.unit).toBe("Month");
  expect(months.bars.slice(-3)).toStrictEqual([
    { label: "Oct 2026", clicks: 31 },
    { label: "Nov 2026", clicks: 30 },
    { label: "Dec 2026", clicks: 24 },
  ]);
  expect(toBars(until("2026-12-24", 90), "Day").bars).toHaveLength(90);
  expect(toBars(until("2026-12-24", 24), "Week").bars).toHaveLength(4);
  expect(toBars(until("2026-12-24", 3650), "Day").unit).toBe("Month");
  const labels = toBars(until("2026-12-24", 372), "Week").bars.map((bar) => bar.label);
  expect(new Set(labels).size).toBe(labels.length);
});
