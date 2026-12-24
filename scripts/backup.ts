// npm run backup [file]: saves every link, its history and all counts to a file.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { main, readBackup, readOptions } from "./database.ts";

await main(async () => {
  const { files, ...target } = readOptions();
  const backup = await readBackup(target);
  const file = files[0] ?? `backups/ginnel-${backup.created_at.replaceAll(":", "-").slice(0, 19)}.json`;
  await mkdir(dirname(file), { recursive: true });
  // "wx" refuses to replace an older backup. Only you can read the file, because it holds your notes.
  await writeFile(file, JSON.stringify(backup, null, 1) + "\n", { flag: "wx", mode: 0o600 });
  const links = new Set(backup.changes.map((change) => change.link_id)).size;
  console.log(
    `Saved ${links} links, ${backup.changes.length} changes and ${backup.clicks.length} click counts to ${file}`,
  );
});
