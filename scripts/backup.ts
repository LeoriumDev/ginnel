// npm run backup [file]: saves every link, its history and all counts to a file.
import { fileName, main, readBackup, readOptions, save } from "./database.ts";

await main(async () => {
  const { files, ...target } = readOptions();
  const backup = await readBackup(target);
  const file = files[0] ?? fileName(backup.created_at, ".json");
  await save(file, JSON.stringify(backup, null, 1) + "\n");
  const links = new Set(backup.changes.map((change) => change.link_id)).size;
  console.log(
    `Saved ${links} links, ${backup.changes.length} changes and ${backup.clicks.length} click counts to ${file}`,
  );
});
