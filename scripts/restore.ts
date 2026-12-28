// npm run restore <file>: fills an empty database from a backup, then checks that nothing is missing.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type Backup, rowsWritten, toSql } from "../src/backup/format.ts";
import { countMismatches, hasAllRules, main, readBackup, readBackupFile, readOptions, runFile } from "./database.ts";

/** Leaves room for the clicks of the same day. */
const SAFE_ROWS = 50_000;

/** The order of rows has no meaning, and a file that was edited by hand may have another one. */
function sorted(backup: Backup) {
  const lines = (rows: readonly unknown[]) => rows.map((row) => JSON.stringify(row)).toSorted();
  return {
    ...backup,
    sources: lines(backup.sources),
    changes: lines(backup.changes),
    clicks: lines(backup.clicks),
  };
}

await main(async () => {
  const { files, paid, ...target } = readOptions();
  const backup = await readBackupFile(files[0]);
  const before = await readBackup(target);
  if (before.changes.length > 0) {
    throw new Error("This database already has links, so nothing was changed. Restore into a new, empty database.");
  }
  const rows = rowsWritten(backup);
  console.log(`This writes about ${rows} rows.`);
  if (rows > SAFE_ROWS && !target.local && !paid) {
    throw new Error(
      "Cloudflare's free plan allows 100,000 a day for the whole account. Beyond that, every link stops until midnight UTC. " +
        "Nothing was changed. If your account has the paid plan, add --paid.",
    );
  }
  const folder = await mkdtemp(join(tmpdir(), "ginnel-"));
  try {
    await writeFile(join(folder, "restore.sql"), toSql(backup), { mode: 0o600 });
    await runFile(target, join(folder, "restore.sql"));
  } finally {
    await rm(folder, { recursive: true });
  }
  const restored = await readBackup(target);
  const wrong = await countMismatches(target);
  // An old file does not know newer settings, which then keep their default.
  const expected = {
    ...backup,
    created_at: "",
    settings: { ...restored.settings, ...backup.settings },
    // Sources that were added before restoring stay.
    sources: [...backup.sources, ...before.sources.filter((name) => !backup.sources.includes(name))],
  };
  const same = isDeepStrictEqual(sorted({ ...restored, created_at: "" }), sorted(expected));
  if (wrong !== 0 || !(await hasAllRules(target)) || !same) {
    throw new Error("The restored data differs from the backup. Do not use this database.");
  }
  console.log(`Restored and checked ${backup.changes.length} changes and ${backup.clicks.length} click counts.`);
});
