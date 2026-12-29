// npm run import <file>: shows what a CSV or JSON file of links would add, asks, and adds it.
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { type Backup, newLinksToSql, rowsWritten } from "../src/backup/format.ts";
import { checkLinks, decode } from "../src/backup/links-file.ts";
import {
  checkRows,
  countMismatches,
  countSaved,
  main,
  isComplete,
  readChanges,
  readTable,
  runSql,
  visible,
} from "./database.ts";
import { readSettings } from "./settings-file.ts";
import { tools } from "./tools.ts";

const text = { type: "string" } as const;
const flag = { type: "boolean", default: false } as const;

await main(async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      name: text,
      url: text,
      note: text,
      state: text,
      pass: text,
      collection: text,
      local: flag,
      paid: flag,
      yes: flag,
      config: { type: "string", default: "wrangler.jsonc" },
    },
  });
  const { local, paid, yes, config, ...columns } = values;
  const target = { local, config };
  const [file] = positionals;
  if (file === undefined) throw new Error("Name the file, for example: npm run import -- links.csv");
  // A file can have no "vars", whatever its type says.
  const settings: { vars?: Record<string, string> } = await readSettings(config);
  // A missing rule would let a link into the history that never works.
  if (!(await isComplete(target))) throw new Error("The database is not complete; see docs/runbook.md.");
  const existing = {
    collections: (await readTable(target, "collections")) as Backup["collections"],
    changes: (await readChanges(target)) as Backup["changes"],
  };
  const { used, unused, good, known, problems, hosts } = checkLinks(
    decode(await readFile(file)),
    columns,
    [settings.vars?.["LINK_HOST"], settings.vars?.["ADMIN_HOST"]].map((host) => host?.trim().toLowerCase() ?? ""),
    existing,
  );

  console.log("Columns:");
  for (const [column, header] of Object.entries(used)) console.log(visible(`  ${column}: "${header}"`));
  if (unused.length > 0) console.log(visible(`  not used: ${unused.join(", ")}`));
  if (hosts.length > 0) console.log(visible(`Left out in front of names, as an address: ${hosts.join(", ")}`));
  for (const { line, text: reason } of problems) console.log(visible(`Line ${line}: ${reason}`));
  if (known.length > 0) console.log(`${known.length} links are here already.`);
  for (const link of good.slice(0, 5)) {
    console.log(`  /${link.name} → ${link.url}${link.state === "active" ? "" : ` (${link.state})`}`);
  }
  if (good.length > 5) console.log(`  … and ${good.length - 5} more`);
  if (problems.length > 0) console.log(`${problems.length} lines are left out, for the reasons above.`);
  if (good.length === 0) {
    console.log("There is nothing to add.");
    return;
  }

  const [now, by] = [new Date().toISOString(), `import of ${basename(file)}`];
  const added = good.map((link) => ({ ...link, id: crypto.randomUUID() as string }));
  const collections = added.flatMap(({ id, collection }) =>
    collection === "" ? [] : [{ link_id: id, name: collection }],
  );
  const changes = added.map((link) => ({
    name: link.name,
    url: link.url,
    note: link.note,
    state: link.state,
    pass: link.pass,
    link_id: link.id,
    version: 1,
    id: crypto.randomUUID(),
    previous_id: null,
    changed_by: by,
    changed_at: now,
  }));
  checkRows(rowsWritten({ changes, collections, clicks: [], sources: [], details: [], qr_design: [] }), target, paid);
  if (!local) console.log("Cloudflare can stop answering your links for a moment while it saves them.");
  if (!yes && !/^y(?:es)?$/i.test(await tools.ask(`Add ${good.length} links? (yes/no)`))) {
    console.log("Nothing was changed.");
    return;
  }
  await runSql(target, newLinksToSql({ changes, collections }));
  if ((await countSaved(target, by, now)) !== changes.length || (await countMismatches(target)) > 0) {
    throw new Error("Some links are missing. Run the import again; it adds only what is not there yet.");
  }
  console.log(`Added and checked ${good.length} links.`);
});
