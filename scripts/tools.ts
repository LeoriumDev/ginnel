// What the setup and the update use to act. Tests replace all of it. Only Node's own modules, because the packages may be missing.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { setTimeout } from "node:timers/promises";

export interface Tools {
  /** Runs a program. Its output is returned, or shown to the person, who can then also answer its questions. */
  run: (program: "wrangler" | "npm" | "git" | "node", args: string[], show?: "show") => Promise<string>;
  ask: (question: string) => Promise<string>;
  say: (text: string) => void;
  fetch: (address: string) => Promise<Response>;
  wait: (milliseconds: number) => Promise<unknown>;
  /** Whether a person is there to answer. */
  terminal: boolean;
}

/** npm writes this file last, so it is missing after an installation that was interrupted. */
export const installed = (): boolean => existsSync("node_modules/.package-lock.json");

// With "CI" set, Wrangler answers its own questions, also in a terminal.
const terminal = process.stdin.isTTY && process.stdout.isTTY && !process.env["CI"];

export const tools: Tools = {
  terminal,
  run: (program, args, show) =>
    new Promise((resolve, reject) => {
      // npm says where it is. On Windows, its name alone cannot be started.
      const file = { wrangler: "node_modules/wrangler/bin/wrangler.js", npm: process.env["npm_execpath"] }[
        program as string
      ];
      const command = file === undefined && program !== "node" ? program : process.execPath;
      const child = spawn(command, file === undefined ? args : [file, ...args], {
        stdio: show ? "inherit" : ["ignore", "pipe", "pipe"],
      });
      let [output, errors] = ["", ""];
      child.stdout?.setEncoding("utf8").on("data", (text: string) => {
        output += text;
      });
      child.stderr?.setEncoding("utf8").on("data", (text: string) => {
        errors += text;
      });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve(output);
        else reject(new Error(`This command failed: ${program} ${args.join(" ")}\n${output}\n${errors}`.trim()));
      });
    }),
  async ask(question) {
    if (!terminal) throw new Error("This needs answers. Run it in a terminal.");
    const input = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return (await input.question(`${question} `)).trim();
    } finally {
      input.close();
    }
  },
  say: (text) => console.log(text),
  fetch: (address) => fetch(address, { redirect: "manual", signal: AbortSignal.timeout(10_000) }),
  wait: (milliseconds) => setTimeout(milliseconds),
};

/** The version that visitors get now, or undefined if nothing was ever deployed. */
export async function deployedVersion({ run }: Pick<Tools, "run">): Promise<string | undefined> {
  try {
    const all = JSON.parse(await run("wrangler", ["deployments", "list", "--json"])) as {
      versions: { version_id: string }[];
    }[];
    return all.at(-1)?.versions[0]?.version_id;
  } catch (error) {
    // Cloudflare's two answers for a Worker that does not exist.
    if (error instanceof Error && /\[code: (?:10007|10090)\]/.test(error.message)) return undefined;
    throw error;
  }
}
