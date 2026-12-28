// npm run export: writes all links and all click counts as two tables for a spreadsheet or another tool.
import { clicksToCsv, linksToCsv } from "../src/backup/links-file.ts";
import { fileName, main, readBackup, readOptions, save } from "./database.ts";

await main(async () => {
  const target = readOptions();
  const backup = await readBackup(target);
  const files = [fileName(backup.created_at, "-links.csv"), fileName(backup.created_at, "-clicks.csv")] as const;
  await save(files[0], linksToCsv(backup));
  await save(files[1], clicksToCsv(backup));
  console.log(
    `Saved ${files.join(" and ")}. They have no history and no old names, so they do not replace: npm run backup`,
  );
});
