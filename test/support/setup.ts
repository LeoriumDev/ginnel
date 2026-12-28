import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";

// Every test starts with the database a new installation has, built from the real migrations.
beforeEach(async () => {
  // On a busy computer, the database of the test before can still answer after one reset.
  for (let attempt = 0; attempt === 0 || (await hasTables()); attempt++) {
    if (attempt === 10) throw new Error("The database of the test before is still there.");
    await reset();
  }
  await applyD1Migrations(env.DB, env.MIGRATIONS);
});

async function hasTables(): Promise<boolean> {
  return (await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE name = 'links'").first()) !== null;
}
