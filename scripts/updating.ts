// Only Node's own modules, because an update that was interrupted can leave the packages missing.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { type Tools, deployedVersion } from "./tools.ts";

/** The version that worked before the update. It stays there until an update succeeds. */
const WORKED = ".wrangler/worked-before-update";

export async function update(tools: Tools, options: { installed: () => boolean; paid: boolean }): Promise<void> {
  const { run, say } = tools;
  if (!tools.terminal) throw new Error("An update asks questions. Run it in a terminal.");
  if ((await run("git", ["status", "--porcelain", "--untracked-files=no"])) !== "") {
    throw new Error("You changed Ginnel's own files, so it cannot be updated. Undo that first; git status lists them.");
  }
  if (!options.installed()) await run("npm", ["ci"], "show");
  const live = await deployedVersion(tools);
  if (live === undefined) throw new Error("Ginnel was never deployed. Run this first: npm run setup");
  await run("node", ["scripts/backup.ts"], "show");

  let worked = await readFile(WORKED, "utf8").catch(() => live);
  if (worked !== live) {
    // Only the person knows whether the version from that update is broken, or was repaired since.
    const answer = await tools.ask("The last update did not finish. Does Ginnel work now? (yes/no)");
    if (/^y(?:es)?$/i.test(answer)) worked = live;
  }
  await mkdir(".wrangler", { recursive: true });
  await writeFile(WORKED, worked);

  await run("git", ["pull", "--ff-only"], "show");
  await run("npm", ["ci"], "show");
  try {
    // A new process, so the new version's own setup runs and not the one that is loaded here.
    await run("node", ["scripts/setup.ts", "--deploy", ...(options.paid ? ["--paid"] : [])], "show");
  } catch {
    // Its output is on the screen already. Without a network, nobody knows what is live, so the way back is named.
    const now = await deployedVersion(tools).catch(() => undefined);
    throw new Error(
      now === worked
        ? "The update stopped before the new version went live. Your links still use the old one. Run npm run update again."
        : `If something does not work, go back to the version before: npx wrangler rollback ${worked}\n` +
            "It works with the changed database as well. docs/runbook.md says more.",
    );
  }
  await rm(WORKED);
  say("Ginnel is up to date.");
}
