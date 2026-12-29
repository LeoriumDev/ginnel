// npm run restore <file>: fills an empty database from a backup, then checks that nothing is missing.
import { isDeepStrictEqual } from "node:util";
import { type Backup, rowsWritten, toSql } from "../src/backup/format.ts";
import {
  checkRows,
  countMismatches,
  isComplete,
  main,
  readBackup,
  readBackupFile,
  readOptions,
  runSql,
} from "./database.ts";

/** The order of rows has no meaning, and a file that was edited by hand may have another one. */
function sorted(backup: Backup) {
  const lines = (rows: readonly unknown[]) => rows.map((row) => JSON.stringify(row)).toSorted();
  return {
    ...backup,
    sources: lines(backup.sources),
    changes: lines(backup.changes),
    clicks: lines(backup.clicks),
    collections: lines(backup.collections),
    details: lines(backup.details),
  };
}

await main(async () => {
  const { files, paid, ...target } = readOptions();
  const backup = await readBackupFile(files[0]);
  const before = await readBackup(target);
  if (before.changes.length > 0) {
    throw new Error("This database already has links, so nothing was changed. Restore into a new, empty database.");
  }
  checkRows(rowsWritten(backup), target, paid);
  await runSql(target, toSql(backup));
  const restored = await readBackup(target);
  const wrong = await countMismatches(target);
  // An old file does not know newer settings, which then keep their default.
  const expected = {
    ...backup,
    created_at: "",
    settings: { ...restored.settings, ...backup.settings },
    // Sources that were added before restoring stay.
    sources: [...backup.sources, ...before.sources.filter((name) => !backup.sources.includes(name))],
    // So does a design, if the file has none.
    qr_design: backup.qr_design.length > 0 ? backup.qr_design : before.qr_design,
  };
  const same = isDeepStrictEqual(sorted({ ...restored, created_at: "" }), sorted(expected));
  if (wrong !== 0 || !(await isComplete(target)) || !same) {
    throw new Error("The restored data differs from the backup. Do not use this database.");
  }
  console.log(`Restored and checked ${backup.changes.length} changes and ${backup.clicks.length} click counts.`);
});
