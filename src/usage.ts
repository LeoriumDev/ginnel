/**
 * Estimates how many requests were made today, because Cloudflare's free plan has two daily limits:
 *
 * - 100,000 requests, after which the Worker stops.
 * - 100,000 rows written to the database, after which even reading fails. Counting a click writes one row.
 *
 * Counting each request exactly would itself write a row each time, so only one in fifty is counted, as fifty.
 */
export const FREE_DAILY_REQUESTS = 100_000;
/** Links matter more than numbers: from here on, clicks are not counted until the next day. */
export const FREE_COUNTED_REQUESTS = 80_000;
const ONE_IN = 50;

/** The Cloudflare plan of the owner's account. The paid one has no daily limits. */
export type Plan = "free" | "paid";

export async function countRequest(db: D1Database, now: Date, random: number): Promise<void> {
  if (random * ONE_IN >= 1) return;
  await db
    .prepare("INSERT INTO requests (day, count) VALUES (?1, ?2) ON CONFLICT DO UPDATE SET count = count + ?2")
    .bind(utcDay(now), ONE_IN)
    .run();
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
