// npm run export: writes all links, all click counts and their details as three tables for a spreadsheet or another tool.
import { clicksToCsv, detailsToCsv, linksToCsv } from "../src/backup/links-file.ts";
import { fileName, main, readBackup, readOptions, save } from "./database.ts";

await main(async () => {
  const target = readOptions();
  const backup = await readBackup(target);
  const file = (table: string) => fileName(backup.created_at, `-${table}.csv`);
  const [links, clicks, details] = [file("links"), file("clicks"), file("details")] as const;
  await save(links, linksToCsv(backup));
  await save(clicks, clicksToCsv(backup));
  await save(details, detailsToCsv(backup));
  console.log(
    `Saved ${links}, ${clicks} and ${details}. They have no history and not all old names, so they do not replace: npm run backup`,
  );
});
