import { defineConfig } from "vitest/config";

// Only the fast tests of pure logic. They run once for every change Stryker makes to the code.
export default defineConfig({ test: { include: ["test/unit/{name,destination,query,visitor,day}.test.ts"] } });
