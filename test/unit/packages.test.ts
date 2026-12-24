import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

const read = async (path: string) => JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;

test("every package that reaches the product has a license that fits MIT", async () => {
  const { packages } = (await read("package-lock.json")) as {
    packages: Record<string, { dev?: boolean; license?: string }>;
  };
  const shipped = Object.entries(packages).filter(([path, info]) => path !== "" && !info.dev);
  expect(shipped.length).toBeGreaterThan(4);
  for (const [path, info] of shipped)
    expect(
      ["MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "Unlicense", "0BSD", "(MIT OR Apache-2.0)"],
      path,
    ).toContain(info.license);
});
