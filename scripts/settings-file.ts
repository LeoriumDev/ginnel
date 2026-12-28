import { readFile } from "node:fs/promises";

interface Settings {
  name: string;
  vars: Record<string, string>;
  routes: (string | { pattern: string })[];
  workers_dev?: boolean;
  preview_urls?: boolean;
  d1_databases: { database_name: string; database_id: string }[];
}

/** Reads wrangler.jsonc, which has comments and commas that JSON does not allow. */
export async function readSettings(file: string): Promise<Settings> {
  const text = (await readFile(file, "utf8"))
    // A text in quotes stays as it is, because an address contains "//" as well.
    .replaceAll(/("(?:\\.|[^"\\])*")|\/\/.*|\/\*[^]*?\*\//g, "$1")
    .replaceAll(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, "$1");
  return JSON.parse(text) as Settings;
}
