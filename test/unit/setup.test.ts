import { copyFile, cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { setup } from "../../scripts/guide.ts";
import { type Tools, tools } from "../../scripts/tools.ts";
import { update } from "../../scripts/updating.ts";

const TAG = "a".repeat(64);
const home = process.cwd();
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "ginnel-setup-"));
  await copyFile("wrangler.example.jsonc", join(folder, "wrangler.example.jsonc"));
  await cp("migrations", join(folder, "migrations"), { recursive: true });
  process.chdir(folder);
});
afterEach(async () => {
  process.chdir(home);
  await rm(folder, { recursive: true });
});

/** Stands in for Cloudflare, npm, Git and the person. It keeps what was done, and can stop at any step. */
class World {
  databases = [{ name: "other", uuid: "11111111-1111-4111-8111-111111111111" }];
  versions: string[] = [];
  done: string[] = [];
  said: string[] = [];
  secrets = "[]";
  tables: { schema: string; links: number } | undefined;
  /** What the person answers when Wrangler asks whether to change the tables. */
  migrates = true;
  /** Cloudflare has the program, but the addresses do not lead to it yet. */
  halfDeployed = false;
  protected = true;
  /** What the person answers when Wrangler asks before a deployment, for example about an address in use. */
  deploys = true;
  tag = TAG;
  health = '{"ok":true}';
  linkNeedsLogin = false;
  answers: Record<string, string> = {
    "address for your links": "https://Go.Example.net/",
    "address for your admin page": "admin.example.net",
    "Who may use": "Me@Example.net, you@example.net",
    "Region of": "weur",
    "Use it?": "yes",
    "team name": "team.cloudflareaccess.com",
    "(AUD) Tag": TAG,
    "Open Ginnel on": "yes",
    "list of links?": "yes",
  };
  steps = 0;
  /** The step to stop at, and whether its effect still happens. */
  stop: { at: number; after: boolean } | undefined;
  fail: string | undefined;

  private step<T>(name: string, effect: () => T): T {
    const now = ++this.steps === this.stop?.at;
    if (now && !this.stop?.after) throw new Error(`stopped before: ${name}`);
    if (this.fail !== undefined && name.startsWith(this.fail)) throw new Error(`failed: ${name}`);
    const result = effect();
    if (now) throw new Error(`stopped after: ${name}`);
    return result;
  }

  private act(command: string): string {
    if (command.startsWith("wrangler d1 list")) return JSON.stringify(this.databases);
    if (command.startsWith("wrangler d1 create"))
      this.databases.push({ name: command.split(" ")[3]!, uuid: "22222222-2222-4222-8222-222222222222" });
    if (command.startsWith("wrangler d1 execute")) {
      if (!this.tables) throw new Error("no such table: settings");
      return JSON.stringify([{ results: [this.tables] }]);
    }
    if (command.startsWith("wrangler d1 migrations") && this.migrates)
      this.tables = { links: 10, ...this.tables, schema: "4" };
    if (command === "wrangler secret list") return this.secrets;
    if (command === "wrangler deploy" && this.deploys) {
      this.versions.push(`version-${this.versions.length + 1}`);
      if (this.halfDeployed) throw new Error("only partially updated");
    }
    if (command.startsWith("wrangler deployments")) {
      if (this.versions.length === 0) throw new Error("This Worker does not exist. [code: 10007]");
      return JSON.stringify(this.versions.map((version_id) => ({ versions: [{ version_id }] })));
    }
    return "";
  }

  tools: Tools = {
    terminal: true,
    run: async (program, args) => {
      const command = [program, ...args].join(" ");
      return this.step(command, () => {
        this.done.push(command);
        return this.act(command);
      });
    },
    ask: async (question) =>
      this.step(question, () => {
        const key = Object.keys(this.answers).find((part) => question.includes(part));
        if (key === undefined) throw new Error(`No answer for: ${question}`);
        return this.answers[key]!;
      }),
    say: (text) => {
      this.said.push(text);
    },
    wait: async () => undefined,
    fetch: async (address) =>
      this.step(address, () => {
        const login = Response.json(null, {
          status: 302,
          headers: { location: `https://team.cloudflareaccess.com/cdn-cgi/access/login/x?kid=${this.tag}` },
        });
        const url = new URL(address);
        if (url.hostname.endsWith(".cloudflareaccess.com"))
          return new Response("{}", { status: url.hostname.startsWith("team.") ? 200 : 404 });
        if (this.versions.length === 0 || this.halfDeployed) throw new Error("no such address");
        const needsLogin = url.hostname.startsWith("admin.") ? this.protected : this.linkNeedsLogin;
        return needsLogin ? login : new Response(this.health);
      }),
  };

  setup = (options: Partial<{ check: boolean; deploy: boolean; paid: boolean }> = {}) =>
    setup(this.tools, { check: false, deploy: false, paid: false, ...options });
  count = (command: string) => this.done.filter((one) => one.startsWith(command)).length;
}

const settings = () => readFile("wrangler.jsonc", "utf8");
const change = async (old: string, value: string) =>
  writeFile("wrangler.jsonc", (await settings()).replaceAll(old, value));

async function finished(): Promise<World> {
  const world = new World();
  await world.setup();
  world.done = [];
  world.said = [];
  return world;
}

describe("the setup", () => {
  test("goes from nothing to a working installation, and keeps the comments of the settings file", async () => {
    const world = new World();
    await world.setup();
    const expected = (await readFile("wrangler.example.jsonc", "utf8"))
      .replaceAll("go.example.com", "go.example.net")
      .replaceAll("admin.example.com", "admin.example.net")
      .replace("you@example.com", "me@example.net, you@example.net")
      .replace("00000000-0000-0000-0000-000000000000", "22222222-2222-4222-8222-222222222222")
      .replace("your-team", "team")
      .replace("0".repeat(64), TAG);
    expect(await settings()).toBe(expected);
    expect(world.done).toContain("wrangler d1 create ginnel --location weur");
    // The tables come first, so the program never runs without them.
    expect(world.done).toContain("wrangler d1 migrations apply DB --remote");
    expect(world.done.indexOf("wrangler d1 migrations apply DB --remote")).toBeLessThan(
      world.done.indexOf("wrangler deploy"),
    );
    expect(world.versions).toHaveLength(1);
    expect(world.said.at(-1)).toContain("Ginnel is ready");
  });

  test("can be stopped at every step and started again", async () => {
    const whole = new World();
    await whole.setup();
    const file = await settings();
    expect(whole.steps).toBeGreaterThan(15);
    for (let at = 1; at <= whole.steps; at++) {
      for (const after of [false, true]) {
        await rm("wrangler.jsonc", { force: true });
        const world = new World();
        world.stop = { at, after };
        // Some steps can fail without an end, such as a visit that is repeated.
        await world.setup().catch(() => undefined);
        world.stop = undefined;
        await world.setup();
        const step = `step ${at}, ${after ? "after" : "before"} it`;
        expect(await settings(), step).toBe(file);
        expect(world.databases, step).toHaveLength(2);
        expect(world.versions, step).toHaveLength(1);
        // A visit that fails is repeated, so the first run can be the one that finishes.
        expect(world.said.join(), step).toContain("Ginnel is ready");
      }
    }
  });

  test("finishes a first deployment that failed halfway", async () => {
    const world = new World();
    world.halfDeployed = true;
    await expect(world.setup()).rejects.toThrow("only partially updated");
    world.halfDeployed = false;
    world.said = [];
    // The addresses still have to be connected, although Cloudflare knows the program already.
    const { fetch } = world.tools;
    world.tools.fetch = async (address) => {
      if (world.versions.length < 2 && new URL(address).hostname.endsWith(".example.net"))
        throw new Error("no such address");
      return fetch(address);
    };
    await world.setup();
    expect(world.versions).toHaveLength(2);
    expect(world.said.at(-1)).toContain("Ginnel is ready");
  });

  test("corrects a wrong tag also after a stop", async () => {
    const world = new World();
    world.answers["(AUD) Tag"] = "b".repeat(64);
    const { fetch } = world.tools;
    world.tools.fetch = async (address) => {
      if (address.includes("admin.")) throw new Error("stopped here");
      return fetch(address);
    };
    world.tools.wait = async () => {
      throw new Error("stopped here");
    };
    await expect(world.setup()).rejects.toThrow("stopped here");
    world.tools.fetch = fetch;
    await world.setup();
    expect(await settings()).toContain(TAG);
  });

  test("does not deploy if the person did not want the tables to change", async () => {
    const world = new World();
    world.migrates = false;
    await expect(world.setup()).rejects.toThrow("The tables were not changed");
    expect(world.versions).toStrictEqual([]);
  });

  test("an older Ginnel works with the tables of a newer one", async () => {
    const world = await finished();
    world.migrates = false;
    world.tables = { links: 10, schema: "9" };
    await world.setup();
    expect(world.versions).toHaveLength(1);
  });

  test("notices that the person did not want to deploy after all", async () => {
    const world = new World();
    world.deploys = false;
    await expect(world.setup()).rejects.toThrow("Nothing was deployed");
    const done = await finished();
    done.deploys = false;
    await expect(done.setup({ deploy: true })).rejects.toThrow("Nothing was deployed");
  });

  test("notices a login in front of the links, even if the health address is open", async () => {
    const world = await finished();
    const { fetch } = world.tools;
    world.tools.fetch = async (address) => {
      world.linkNeedsLogin = !address.endsWith("/_/health");
      return fetch(address);
    };
    await expect(world.setup({ check: true })).rejects.toThrow("go.example.net asks visitors to log in");
  });

  test("never says ready if strangers see no login page, or the owner no links", async () => {
    const world = new World();
    world.protected = false;
    await expect(world.setup()).rejects.toThrow("admin.example.net does not lead to the login of team");
    world.protected = true;
    world.answers["list of links?"] = "no";
    await expect(world.setup()).rejects.toThrow("You cannot log in");
    expect(world.said.join()).not.toContain("Ginnel is ready");
  });

  test("accepts addresses written as a route of a zone", async () => {
    const world = await finished();
    await change(
      '{ "pattern": "go.example.net", "custom_domain": true }',
      '{ "pattern": "go.example.net/*", "zone_name": "example.net" }, "other.example.net/*"',
    );
    await world.setup();
    expect(world.said.at(-1)).toContain("up to date");
  });

  test("on a finished installation, only updates the tables", async () => {
    const world = await finished();
    const file = await settings();
    world.answers = {};
    await world.setup();
    expect(world.done.filter((command) => !/whoami|list|execute/.test(command))).toStrictEqual([
      "wrangler d1 migrations apply DB --remote",
    ]);
    expect(world.versions).toHaveLength(1);
    expect(await settings()).toBe(file);
  });

  test("a check changes nothing", async () => {
    const world = new World();
    await expect(world.setup({ check: true })).rejects.toThrow("wrangler.jsonc is missing");
    await expect(settings()).rejects.toThrow("ENOENT");
    const done = await finished();
    await done.setup({ check: true });
    expect(done.done.filter((command) => !/whoami|list/.test(command))).toStrictEqual([]);
    done.linkNeedsLogin = true;
    await expect(done.setup({ check: true })).rejects.toThrow("go.example.net asks visitors to log in");
    done.linkNeedsLogin = false;
    done.health = '{"ok":false}';
    await expect(done.setup({ check: true })).rejects.toThrow('does not say {"ok":true}');
  });

  test("corrects the tag of another application, which would lock everyone out", async () => {
    const world = new World();
    world.answers["(AUD) Tag"] = "b".repeat(64);
    await world.setup();
    expect(await settings()).toContain(TAG);
    expect(await settings()).not.toContain("b".repeat(64));
    expect(world.versions).toHaveLength(2);

    world.tag = "c".repeat(64);
    await expect(world.setup({ check: true })).rejects.toThrow("ACCESS_AUD belongs to another");
    expect(await settings()).toContain(TAG);
  });

  test("never deploys without a terminal, because Wrangler would then take over an address in use", async () => {
    const world = await finished();
    world.tools.terminal = false;
    await expect(world.setup({ deploy: true })).rejects.toThrow("needs a terminal");
    expect(world.done).not.toContain("wrangler deploy");
    expect(world.versions).toHaveLength(1);
  });

  test("asks before it uses a database that is already there, and before it opens the addresses", async () => {
    const world = new World();
    world.databases.push({ name: "ginnel", uuid: "33333333-3333-4333-8333-333333333333" });
    world.answers["Use it?"] = "no";
    await expect(world.setup()).rejects.toThrow("another database_name");
    world.answers["Use it?"] = "yes";
    world.answers["Open Ginnel on"] = "no";
    await world.setup();
    expect(await settings()).toContain("33333333-3333-4333-8333-333333333333");
    expect(world.count("wrangler d1 create")).toBe(0);
    expect(world.versions).toStrictEqual([]);
  });

  test("accepts owners that are kept as a secret, as 0.1 allowed", async () => {
    const world = await finished();
    await change('"OWNER_EMAILS": "me@example.net, you@example.net",', "");
    world.secrets = '[{"name":"OWNER_EMAILS","type":"secret_text"}]';
    await world.setup();
    expect(world.said.join()).not.toContain("OWNER_EMAILS");
    expect(await settings()).not.toContain('"OWNER_EMAILS"');
    world.secrets = "[]";
    await expect(world.setup({ check: true })).rejects.toThrow("OWNER_EMAILS is missing, so nobody can log in");
  });

  test.each([
    ['"workers_dev": false', '"workers_dev": true', "must both be false"],
    ['"preview_urls": false,', "", "must both be false"],
    ['"pattern": "admin.example.net"', '"pattern": "old.example.net"', '"routes" does not have ADMIN_HOST'],
    [TAG, "0".repeat(64), "ACCESS_AUD is still the example"],
    ['"ACCESS_TEAM": "team"', '"ACCESS_TEAM": "https://team"', "only the first part"],
  ])("refuses the setting %s → %s", async (old, value, problem) => {
    const world = await finished();
    await change(old, value);
    await expect(world.setup({ check: true })).rejects.toThrow(problem);
  });

  test("asks again after an answer that cannot be right", async () => {
    const world = new World();
    const asked: string[] = [];
    const wrong: Record<string, string[]> = {
      "address for your links": ["", "go.example.com", "no-domain"],
      "address for your admin page": ["go.example.net"],
      "Region of": ["taiwan"],
      "team name": ["nobody"],
      "(AUD) Tag": ["short"],
    };
    const { ask } = world.tools;
    world.tools.ask = async (question) => {
      asked.push(question);
      const key = Object.keys(wrong).find((part) => question.includes(part));
      return wrong[key ?? ""]?.shift() ?? ask(question);
    };
    await world.setup();
    expect(Object.values(wrong).flat()).toStrictEqual([]);
    expect(asked.filter((question) => question.includes("address for your links"))).toHaveLength(4);
    expect(await settings()).toContain('"LINK_HOST": "go.example.net"');
  });

  test("a login that ended and any other error of Cloudflare stop it", async () => {
    const world = await finished();
    world.fail = "wrangler whoami";
    await expect(world.setup()).rejects.toThrow("npx wrangler login");
    // Not the same as "nothing was deployed yet", which would open the addresses.
    world.fail = "wrangler deployments";
    await expect(world.setup()).rejects.toThrow("failed: wrangler deployments");
  });
});

test("the real tools return what a program says, or name the program that failed", async () => {
  process.chdir(home);
  expect(await tools.run("node", ["--print", "6 * 7"])).toBe("42\n");
  await expect(tools.run("node", ["--eval", "console.error('why'); process.exit(3)"])).rejects.toThrow(
    /This command failed: node --eval .*why/s,
  );
  expect(await tools.run("wrangler", ["--version"])).toMatch(/\d+\.\d+/);
  expect(await tools.run("npm", ["--version"])).toMatch(/\d+\.\d+/);
  await expect(tools.ask("Is anyone there?")).rejects.toThrow("Run it in a terminal");
});

describe("the update", () => {
  const run = (world: World, options: Partial<{ installed: () => boolean; paid: boolean }> = {}) =>
    update(world.tools, { installed: () => true, paid: false, ...options });

  test("makes a backup before anything changes", async () => {
    const world = await finished();
    await run(world);
    expect(world.done).toStrictEqual([
      "git status --porcelain --untracked-files=no",
      "wrangler deployments list --json",
      "node scripts/backup.ts",
      "git pull --ff-only",
      "npm ci",
      "node scripts/setup.ts --deploy",
    ]);
    world.done = [];
    world.fail = "node scripts/backup.ts";
    await expect(run(world)).rejects.toThrow("failed");
    expect(world.done).not.toContain("git pull --ff-only");
  });

  test("continues after an installation of the packages that was interrupted", async () => {
    const world = await finished();
    await run(world, { installed: () => false });
    expect(world.done.slice(1, 3)).toStrictEqual(["npm ci", "wrangler deployments list --json"]);
  });

  test("names the version that worked, also after a second try", async () => {
    const world = await finished();
    world.fail = "node scripts/setup.ts";
    await expect(run(world)).rejects.toThrow("still use the old one");
    // The new version goes live, but something after that fails.
    const deployAndFail = () => {
      const { run: original } = world.tools;
      world.fail = undefined;
      world.tools.run = async (program, args, show) => {
        if (args[0] !== "scripts/setup.ts") return original(program, args, show);
        world.versions.push(`version-${world.versions.length + 1}`);
        throw new Error("a check failed");
      };
      return () => (world.tools.run = original);
    };
    const repair = deployAndFail();
    await expect(run(world)).rejects.toThrow("npx wrangler rollback version-1\n");
    world.answers["Does Ginnel work now?"] = "no";
    await expect(run(world)).rejects.toThrow("npx wrangler rollback version-1\n");
    // The person repaired it meanwhile, so the version from long ago must not come back.
    world.answers["Does Ginnel work now?"] = "yes";
    await expect(run(world)).rejects.toThrow("npx wrangler rollback version-3\n");
    repair();
    await run(world);
    delete world.answers["Does Ginnel work now?"];
    await run(world);
  });

  test("names the way back also without a network, and needs an installation", async () => {
    const world = await finished();
    const { run: original } = world.tools;
    world.tools.run = async (program, args, show) => {
      if (args[0] !== "scripts/setup.ts") return original(program, args, show);
      world.fail = "wrangler deployments";
      throw new Error("no network");
    };
    await expect(run(world)).rejects.toThrow("npx wrangler rollback version-1\n");
    await expect(run(new World())).rejects.toThrow("npm run setup");
  });

  test("stops if Ginnel's own files were changed, or without a terminal", async () => {
    const world = await finished();
    const { run: original } = world.tools;
    world.tools.run = async (program, args, show) =>
      program === "git" && args[0] === "status" ? " M src/index.ts\n" : original(program, args, show);
    await expect(run(world)).rejects.toThrow("own files");
    world.tools.terminal = false;
    await expect(run(world)).rejects.toThrow("terminal");
    expect(world.done).toStrictEqual([]);
  });

  test("does not use up the free plan's daily limit", async () => {
    const world = await finished();
    world.tables = { schema: "1", links: 30_000 };
    await expect(world.setup({ deploy: true })).rejects.toThrow("npm run update -- --paid");
    await expect(world.setup()).rejects.toThrow("npm run setup -- --paid");
    expect(world.count("wrangler d1 migrations")).toBe(0);
    await world.setup({ deploy: true, paid: true });
    expect(world.versions).toHaveLength(2);
    await world.setup({ deploy: true });
    expect(world.versions).toHaveLength(3);
  });

  test("updates any number of links if the change writes only a few rows", async () => {
    const world = await finished();
    world.tables = { schema: "2", links: 30_000 };
    await world.setup({ deploy: true });
    expect(world.count("wrangler d1 migrations")).toBe(1);
    expect(world.versions).toHaveLength(2);
  });
});
