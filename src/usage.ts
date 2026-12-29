/**
 * Estimates how many requests were made today, because Cloudflare's free plan has two daily limits:
 *
 * - 100,000 requests, after which the Worker stops.
 * - 100,000 rows written to the database, after which even reading fails. Counting a click writes one row, or two
 *   with details.
 *
 * Counting each request exactly would itself write a row each time, so only one in fifty is counted, as fifty.
 */
export const FREE_DAILY_REQUESTS = 100_000;
/**
 * Links matter more than numbers: from this many written rows on, clicks are not counted until the next day. Without
 * details, that is the same number of requests.
 */
export const FREE_COUNTED_REQUESTS = 80_000;
const ONE_IN = 50;

/** The Cloudflare plan of the owner's account. The paid one has no daily limits. */
export type Plan = "free" | "paid";

/**
 * A request made while details are on also counts in a second row, "details 2026-12-24", for the row that they write.
 * Both rows together stay right when the owner turns details on or off in the middle of a day.
 */
export async function countRequest(db: D1Database, now: Date, random: number): Promise<void> {
  if (random * ONE_IN >= 1) return;
  await db
    .prepare(
      `INSERT INTO requests (day, count)
       SELECT ?1, ?2 UNION ALL
       SELECT 'details ' || ?1, ?2 WHERE EXISTS (SELECT 1 FROM settings WHERE key = 'details' AND value = 'on')
       ON CONFLICT DO UPDATE SET count = count + ?2`,
    )
    .bind(utcDay(now), ONE_IN)
    .run();
}

/** SQL for about how many rows were written on a day, given as SQL too. Each request counts as if it were a click. */
export const rowsWrittenOn = (day: string): string =>
  `(SELECT COALESCE(sum(count), 0) FROM requests WHERE day IN (${day}, 'details ' || ${day}))`;

/** Clicks are counted until this reaches FREE_COUNTED_REQUESTS. */
export async function rowsWrittenToday(db: D1Database, now: Date): Promise<number> {
  const row = await db
    .prepare(`SELECT ${rowsWrittenOn("?1")} AS count`)
    .bind(utcDay(now))
    .first<{ count: number }>();
  return row?.count ?? 0;
}

/** What the free plan's limits are measured against. */
export interface Usage {
  requests: number;
  /** At least one per request, because each counts as if it were a click. */
  rows: number;
}

export async function usageToday(db: D1Database, now: Date): Promise<Usage> {
  const [requests, rows] = await Promise.all([requestsToday(db, now), rowsWrittenToday(db, now)]);
  return { requests, rows };
}

/**
 * How many requests today will have had when so many rows are written, if details stay on or off until then. Rows that
 * were written before the last change count as they were, so this can be a number that is already in the past.
 */
export function requestsAt(rows: number, today: Usage, details: "off" | "on"): number {
  return today.requests + (rows - today.rows) / (details === "on" ? 2 : 1);
}

export async function requestsToday(db: D1Database, now: Date): Promise<number> {
  const row = await db
    .prepare("SELECT count FROM requests WHERE day = ?1")
    .bind(utcDay(now))
    .first<{ count: number }>();
  return row?.count ?? 0;
}

/** Cloudflare's limits start again at midnight UTC, whatever the owner's time zone. */
export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}
