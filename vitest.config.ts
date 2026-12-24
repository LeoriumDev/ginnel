import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["test/unit/**/*.test.ts"], environment: "node" } },
      {
        plugins: [
          cloudflareTest(async () => ({
            wrangler: { configPath: "./test/support/wrangler.jsonc" },
            miniflare: {
              bindings: { MIGRATIONS: await readD1Migrations("./migrations") },
              // Vitest itself looks for this Node module and prints a warning for every file without it.
              compatibilityFlags: ["enable_nodejs_inspector_module"],
            },
          })),
        ],
        test: { name: "worker", include: ["test/worker/**/*.test.ts"], setupFiles: ["./test/support/setup.ts"] },
      },
    ],
  },
});
