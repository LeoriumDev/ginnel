// npm run setup: guides through the installation. On a finished one it only updates the database's tables.
// npm run setup -- --check: changes nothing, and says what is wrong.
import { installed } from "./tools.ts";

if (installed()) {
  // Loaded only now, because these files need the packages.
  const [{ parseArgs }, { main }, { setup }, { tools }] = await Promise.all([
    import("node:util"),
    import("./database.ts"),
    import("./guide.ts"),
    import("./tools.ts"),
  ]);
  const { values } = parseArgs({
    options: {
      check: { type: "boolean", default: false },
      deploy: { type: "boolean", default: false },
      paid: { type: "boolean", default: false },
    },
  });
  await main(() => setup(tools, values));
} else {
  console.error("Ginnel's packages are missing. Run this first: npm ci");
  process.exitCode = 1;
}
