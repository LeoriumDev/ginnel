// npm run update: a backup, the newest program, then the database and the deployment.
import { installed, tools } from "./tools.ts";
import { update } from "./updating.ts";

try {
  await update(tools, { installed, paid: process.argv.includes("--paid") });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
