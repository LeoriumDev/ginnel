import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { type Config, readConfig } from "../src/config.ts";
import { readSettings } from "./settings-file.ts";
import { type Tools, deployedVersion } from "./tools.ts";

const FILE = "wrangler.jsonc";
const EXAMPLE = "wrangler.example.jsonc";
/** Exists from the first deployment until the owner has seen the list of links. */
const UNFINISHED = ".wrangler/setup-unfinished";

/** The values of the example file that everyone has to replace. */
const EMPTY = {
  LINK_HOST: "go.example.com",
  ADMIN_HOST: "admin.example.com",
  OWNER_EMAILS: "you@example.com",
  database_id: "00000000-0000-0000-0000-000000000000",
  ACCESS_TEAM: "your-team",
  ACCESS_AUD: "0".repeat(64),
};

/** Where Cloudflare can put a database; see docs/setup.md. */
const REGIONS = new Set(["", "wnam", "enam", "weur", "eeur", "apac", "oc"]);

/** Writes at once, so a setup that is stopped continues where it was. Everything else in the file stays. */
async function replaceValue(old: string, value: string): Promise<void> {
  const text = await readFile(FILE, "utf8");
  // Renaming happens at once, so a stop never leaves half a file.
  await writeFile(
    `${FILE}.new`,
    text.replaceAll(JSON.stringify(old), () => JSON.stringify(value)),
  );
  await rename(`${FILE}.new`, FILE);
}

/** Wrangler returns normally after a "no" to one of its questions, so the live version tells what happened. */
async function deploy(tools: Tools): Promise<void> {
  const before = await deployedVersion(tools);
  await tools.run("wrangler", ["deploy"], "show");
  if ((await deployedVersion(tools)) === before) throw new Error("Nothing was deployed.");
}

export async function setup(tools: Tools, options: { check: boolean; deploy: boolean; paid: boolean }): Promise<void> {
  const { run, say, ask } = tools;
  await run("wrangler", ["whoami", "--json"]).catch(() => {
    throw new Error("You are not logged in to Cloudflare. Run this first: npx wrangler login");
  });
  if (!existsSync(FILE)) {
    if (options.check) throw new Error(`${FILE} is missing. Run this first: npm run setup`);
    await copyFile(EXAMPLE, FILE);
  }
  if (!options.check) await fillIn(tools);
  const live = await deployedVersion(tools);
  let config = await checkSettings(tools, live !== undefined);
  if (options.check) {
    report(await lookFromOutside(tools, config), tools, config);
    return;
  }

  if (live !== undefined && !options.paid) await checkSize(tools, options.deploy ? "update" : "setup");
  await run("wrangler", ["d1", "migrations", "apply", "DB", "--remote"], "show");
  if (!(Number((await readSize(tools))?.schema) >= (await countMigrations()))) {
    throw new Error("The tables were not changed, so nothing was deployed. Run this again and answer yes.");
  }

  const first = live === undefined || existsSync(UNFINISHED);
  if (!first && !options.deploy) {
    say("The tables are up to date. To use a changed program or changed settings, run: npm run deploy");
    return;
  }
  // A first setup that stopped after the deployment only has to look again.
  let look = first && live !== undefined ? await lookFromOutside(tools, config) : undefined;
  if (look === undefined || (look.problems.length > 0 && look.aud === undefined)) {
    // Without a terminal, Wrangler takes an address away from another website without asking.
    if (!tools.terminal) throw new Error("Nothing was deployed, because this needs a terminal.");
    if (first) {
      const answer = await ask(`Open Ginnel on ${config.LINK_HOST} and ${config.ADMIN_HOST} now? (yes/no)`);
      if (!isYes(answer)) {
        say("Nothing was opened. Run npm run setup again when you are ready.");
        return;
      }
      await mkdir(".wrangler", { recursive: true });
      await writeFile(UNFINISHED, "");
    }
    await deploy(tools);
    say("Looking at both addresses from outside. A new one can take some minutes.");
    look = await lookUntilRight(tools, config);
  }
  if (look.aud !== undefined) {
    say("ACCESS_AUD belonged to another application. It is corrected now and deployed again.");
    await replaceValue(config.ACCESS_AUD, look.aud);
    config = await checkSettings(tools, true);
    await deploy(tools);
    look = await lookUntilRight(tools, config);
  }
  report(look, tools, config);
  if (!first) return;
  if (!isYes(await ask("Do you see the list of links? (yes/no)"))) {
    throw new Error('The table under "You cannot log in" in docs/runbook.md says what to do for each message.');
  }
  await rm(UNFINISHED, { force: true });
  say("Ginnel is ready. Create a link, open it, then make a first backup: npm run backup");
}

function report({ problems }: Look, { say }: Tools, config: Config): void {
  if (problems.length > 0) {
    throw new Error(`${problems.join("\n")}\nTo look again, run: npm run setup -- --check`);
  }
  say(`Both addresses answer as they should. Now open https://${config.ADMIN_HOST} and log in.`);
}

const isYes = (answer: string): boolean => /^y(?:es)?$/i.test(answer);

/** Asks for every value that is still the one of the example file. */
async function fillIn(tools: Tools): Promise<void> {
  const { ask, say } = tools;
  const isEmpty = async (key: keyof typeof EMPTY) =>
    (await readFile(FILE, "utf8")).includes(JSON.stringify(EMPTY[key]));

  async function askFor(key: Exclude<keyof typeof EMPTY, "database_id">, question: string): Promise<void> {
    while (await isEmpty(key)) {
      // People paste whole addresses.
      const value = (await ask(question))
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/\/$/, "")
        .replace(/\.cloudflareaccess\.com$/, "");
      const { vars } = await readSettings(FILE);
      const result = readConfig({ ...vars, [key]: value });
      if (value === EMPTY[key] || ("problems" in result && result.settings.includes(key))) {
        say("That is not a valid value.");
      } else if (key === "ADMIN_HOST" && value === vars["LINK_HOST"]) {
        say("The two addresses must differ.");
      } else if (key === "ACCESS_TEAM" && !(await hasTeam(tools, value))) {
        say("Cloudflare knows no team with this name.");
      } else await replaceValue(EMPTY[key], value);
    }
  }

  await askFor("LINK_HOST", "The address for your links, such as go.example.com:");
  await askFor("ADMIN_HOST", "The address for your admin page, such as admin.example.com:");
  await askFor("OWNER_EMAILS", "Who may use the admin page? Email addresses, separated by commas:");
  if (await isEmpty("database_id")) await replaceValue(EMPTY.database_id, await findDatabase(tools));
  if ((await isEmpty("ACCESS_TEAM")) || (await isEmpty("ACCESS_AUD"))) {
    const { vars } = await readSettings(FILE);
    say(`
Now protect ${vars["ADMIN_HOST"]} with a login. Open https://one.dash.cloudflare.com and follow step 2 of
docs/setup.md. Cloudflare asks for a way to pay here, also for the free plan, which costs nothing.
`);
  }
  await askFor("ACCESS_TEAM", "Your team name, the first part of <team>.cloudflareaccess.com:");
  await askFor("ACCESS_AUD", "The Application Audience (AUD) Tag:");
}

async function hasTeam({ fetch }: Tools, team: string): Promise<boolean> {
  return (await fetch(`https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`)).ok;
}

async function findDatabase({ run, ask }: Tools): Promise<string> {
  const name = (await readSettings(FILE)).d1_databases[0].database_name;
  const find = async () => {
    const all = JSON.parse(await run("wrangler", ["d1", "list", "--json"])) as { name: string; uuid: string }[];
    return all.find((database) => database.name === name)?.uuid;
  };
  const existing = await find();
  if (existing !== undefined) {
    if (isYes(await ask(`Your account already has a database called "${name}". Use it? (yes/no)`))) return existing;
    throw new Error(`Write another database_name into ${FILE}, then run npm run setup again.`);
  }
  let region;
  do {
    region = await ask("Region of the database (press Enter for the one near you; docs/setup.md explains the others):");
  } while (!REGIONS.has(region));
  await run("wrangler", ["d1", "create", name, ...(region === "" ? [] : ["--location", region])]);
  const created = await find();
  if (created === undefined) throw new Error("The new database is not there yet. Run npm run setup again in a minute.");
  return created;
}

async function checkSettings({ run }: Tools, live: boolean): Promise<Config> {
  const settings = await readSettings(FILE);
  const vars = { ...settings.vars };
  const text = await readFile(FILE, "utf8");
  const problems = Object.entries(EMPTY)
    .filter(([, value]) => text.includes(JSON.stringify(value)))
    .map(([key, value]) => `${key} is still the example "${value}"`);
  if (vars["OWNER_EMAILS"] === undefined) {
    // It may be a secret instead, whose value nobody can read.
    vars["OWNER_EMAILS"] = "secret@example.com";
    if (!live || !(await run("wrangler", ["secret", "list"])).includes('"OWNER_EMAILS"')) {
      problems.push("OWNER_EMAILS is missing, so nobody can log in");
    }
  }
  const result = readConfig(vars);
  if ("problems" in result) problems.push(result.problems);
  for (const key of ["LINK_HOST", "ADMIN_HOST"]) {
    const hosts = settings.routes.map((route) => (typeof route === "string" ? route : route.pattern).split("/", 1)[0]);
    if (!hosts.includes(vars[key])) problems.push(`"routes" does not have ${key}`);
  }
  // Access does not cover the extra addresses that Cloudflare can give a Worker.
  if (settings.workers_dev !== false || settings.preview_urls !== false) {
    problems.push('"workers_dev" and "preview_urls" must both be false');
  }
  if ("problems" in result || problems.length > 0) throw new Error(`Correct ${FILE} first:\n${problems.join("\n")}`);
  return result.config;
}

interface Size {
  schema: string;
  links: number;
}

/** Undefined for a database without tables. */
async function readSize({ run }: Tools): Promise<Size | undefined> {
  const sql =
    "SELECT (SELECT value FROM settings WHERE key = 'schema') AS schema, (SELECT count(*) FROM links) AS links";
  try {
    const answer = await run("wrangler", ["d1", "execute", "DB", "--remote", "--json", "--command", sql]);
    return (JSON.parse(answer) as [{ results: [Size] }])[0].results[0];
  } catch (error) {
    if (error instanceof Error && error.message.includes("no such table")) return undefined;
    throw error;
  }
}

const countMigrations = async (): Promise<number> => (await readdir("migrations")).length;

/** The newest file in migrations/ that writes rows for every link, such as a new index. Newer ones write only a few. */
const LAST_LARGE = 2;

/** Such a change can need several written rows for each link, and the free plan allows 100,000 a day. */
async function checkSize(tools: Tools, command: string): Promise<void> {
  const size = await readSize(tools);
  if (size && size.links > 20_000 && Number(size.schema) < LAST_LARGE) {
    throw new Error(
      `This changes the database, and ${size.links} links could use up the free plan's daily limit. Then every link ` +
        `stops until midnight UTC. Nothing was changed. If your account has the paid plan, run: npm run ${command} -- --paid`,
    );
  }
}

interface Look {
  problems: string[];
  /** The tag that Access really uses, if it is not the one in the settings. */
  aud?: string;
}

async function lookUntilRight(tools: Tools, config: Config): Promise<Look> {
  for (let attempt = 1; ; attempt++) {
    const look = await lookFromOutside(tools, config);
    if (look.problems.length === 0 || look.aud !== undefined || attempt === 30) return look;
    await tools.wait(10_000);
  }
}

async function lookFromOutside({ fetch }: Tools, config: Config): Promise<Look> {
  const team = `${config.ACCESS_TEAM}.cloudflareaccess.com`;
  /** Where the address sends someone without a login, or nothing. */
  const visit = async (address: string) => {
    try {
      const response = await fetch(address);
      const to = URL.parse(response.headers.get("location") ?? "");
      return { to, text: to ? "" : await response.text() };
    } catch {
      return undefined;
    }
  };
  // Access can protect some paths only, so an open health address does not prove that links are open.
  const [link, start, page] = [
    await visit(`https://${config.LINK_HOST}/_/health`),
    await visit(`https://${config.LINK_HOST}/`),
    await visit(`https://${config.ADMIN_HOST}/`),
  ];
  const look: Look = { problems: [] };
  if ([link, start].some((answer) => answer?.to?.hostname.endsWith(".cloudflareaccess.com"))) {
    look.problems.push(`${config.LINK_HOST} asks visitors to log in. Remove it from your Access application.`);
  } else if (link?.text !== '{"ok":true}') {
    look.problems.push(`https://${config.LINK_HOST}/_/health does not say {"ok":true}. See docs/runbook.md.`);
  }
  if (page?.to?.hostname !== team) {
    look.problems.push(
      `${config.ADMIN_HOST} does not lead to the login of ${team}. ` +
        "Ginnel still refuses strangers, but check step 2 of docs/setup.md.",
    );
  } else {
    // Cloudflare's redirect names the tag. This is not documented, so a redirect without it is fine.
    const aud = page.to.searchParams.get("kid") ?? "";
    if (/^[0-9a-f]{64}$/.test(aud) && aud !== config.ACCESS_AUD) {
      look.problems.push("ACCESS_AUD belongs to another Access application, so nobody could log in.");
      look.aud = aud;
    }
  }
  return look;
}
