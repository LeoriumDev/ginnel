import { ALL_COMPLETE } from "./complete.ts";
import { within } from "./waiting.ts";

/** The database version this code needs. The same as the number of files in migrations/. */
export const SCHEMA = 1;

/** Says whether links can be answered, for a monitoring service. Never says why, because it is public. */
export async function health(db: D1Database, patience: number): Promise<Response> {
  let ok = false;
  try {
    const row = await within(
      patience,
      db
        .prepare(
          `SELECT CAST(value AS INTEGER) AS schema, ${ALL_COMPLETE} AS complete FROM settings WHERE key = 'schema'`,
        )
        .first<{ schema: number; complete: number }>(),
    );
    // A newer database is fine, or this would fail after every rollback of the code.
    ok = row !== null && row.schema >= SCHEMA && row.complete === 1;
  } catch (error) {
    console.error("Health check failed:", error instanceof Error ? error.message : "unknown error");
  }
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
