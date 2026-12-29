// npm run compare <file>: lists links that differ between a backup and the database.
import { compare } from "../src/backup/format.ts";
import { countMismatches, main, readBackup, readBackupFile, readOptions, visible } from "./database.ts";

await main(async () => {
  const { files, ...target } = readOptions();
  const wrong = await countMismatches(target);
  if (wrong > 0) {
    throw new Error(
      `${wrong} names or links do not match their history. The database is damaged; see docs/runbook.md.`,
    );
  }
  const differences = compare(await readBackupFile(files[0]), await readBackup(target));
  for (const { name, what, before, now } of differences) {
    console.log(
      `/${name}: ${what}${before === "" ? "" : `\n  in the backup: ${visible(before)}`}${now === "" ? "" : `\n  now:           ${visible(now)}`}`,
    );
  }
  console.log(differences.length === 0 ? "Every link is the same." : `${differences.length} links differ.`);
});
