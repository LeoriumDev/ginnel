import * as fc from "fast-check";
import { describe, expect, test, vi } from "vitest";
import { formatsFor, toBars } from "../../src/admin/format.ts";
import { addDays, clockIn, dayIn, isTimeZone } from "../../src/clicks/day.ts";

describe("days", () => {
  test.each([
    ["Asia/Taipei", "2026-12-23T15:59:59.999Z", "2026-12-23"],
    ["Asia/Taipei", "2026-12-23T16:00:00Z", "2026-12-24"],
    ["America/New_York", "2026-11-01T05:30:00Z", "2026-11-01"],
    ["America/New_York", "2026-11-02T04:59:00Z", "2026-11-01"],
    // A clock change of half an hour, and one of two hours.
    ["Australia/Lord_Howe", "2026-10-04T12:59:00Z", "2026-10-04"],
    ["Australia/Lord_Howe", "2026-10-04T13:00:00Z", "2026-10-05"],
    ["Antarctica/Troll", "2026-03-29T21:59:00Z", "2026-03-29"],
    ["Antarctica/Troll", "2026-03-29T22:00:00Z", "2026-03-30"],
    ["UTC", "2026-12-31T23:59:59Z", "2026-12-31"],
  ])("in %s, %s is %s", (zone, moment, day) => expect(dayIn(zone, new Date(moment))).toBe(day));

  test.each([
    ["Asia/Taipei", "2026-12-23T16:00:00Z", "2026-12-24", "00"],
    ["Asia/Taipei", "2026-12-24T15:59:59Z", "2026-12-24", "23"],
    ["Asia/Kolkata", "2026-12-24T06:29:00Z", "2026-12-24", "11"],
    // Summer time starts: 02 is missing.
    ["Europe/Berlin", "2026-03-29T00:59:59Z", "2026-03-29", "01"],
    ["Europe/Berlin", "2026-03-29T01:00:00Z", "2026-03-29", "03"],
    // Summer time ends: two hours are 02.
    ["Europe/Berlin", "2026-10-25T00:00:00Z", "2026-10-25", "02"],
    ["Europe/Berlin", "2026-10-25T01:59:59Z", "2026-10-25", "02"],
    ["Europe/Berlin", "2026-10-25T02:00:00Z", "2026-10-25", "03"],
  ])("in %s, %s is hour %s %s", (zone, moment, day, hour) =>
    expect(clockIn(zone, new Date(moment))).toStrictEqual({ day, hour }),
  );

  test("a time zone's formatter is made once, because making one is slow", () => {
    const made = vi.spyOn(Intl, "DateTimeFormat");
    // No other test uses this time zone, so its formatter does not exist yet.
    const days = ["2026-12-24T18:14:00Z", "2026-12-24T18:15:00Z"].map((moment) =>
      dayIn("Asia/Kathmandu", new Date(moment)),
    );
    expect(days).toStrictEqual(["2026-12-24", "2026-12-25"]);
    expect(made).toHaveBeenCalledTimes(1);
    made.mockRestore();
  });

  test("moving by days reverses", async () => {
    const day = fc
      .date({ min: new Date("2000-01-01"), max: new Date("2100-01-01"), noInvalidDate: true })
      .map((date) => date.toISOString().slice(0, 10));
    await fc.assert(
      fc.property(day, fc.integer({ min: -4000, max: 4000 }), (start, count) => {
        expect(addDays(addDays(start, count), -count)).toBe(start);
      }),
    );
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  test("time zones are checked", () => {
    expect(["Asia/Taipei", "UTC", "Mars/Base", "", "'; DROP"].map(isTimeZone)).toStrictEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});

test("joining days into weeks and months loses no click", async () => {
  await fc.assert(
    // Without "max" the library tries only a dozen days, and joining starts at 46.
    fc.property(fc.array(fc.nat(1000), { minLength: 1, maxLength: 900, size: "max" }), (counts) => {
      const days = counts.map((clicks, index) => ({ value: addDays("2024-01-15", index), clicks }));
      const { bars } = toBars(days, formatsFor("en").day);
      expect(bars.reduce((sum, bar) => sum + bar.clicks, 0)).toBe(counts.reduce((sum, count) => sum + count, 0));
      expect(bars.length).toBeLessThanOrEqual(45);
    }),
  );
});
