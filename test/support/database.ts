import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";

/** Replaces the database with a new one, built from the real migrations or only the first few of them. */
export async function newDatabase(migrations = env.MIGRATIONS): Promise<void> {
  // On a busy computer, the old database can still answer after one reset.
  for (let attempt = 0; attempt === 0 || (await hasTables()); attempt++) {
    if (attempt === 10) throw new Error("The old database is still there.");
    await reset();
  }
  await applyD1Migrations(env.DB, migrations);
}

async function hasTables(): Promise<boolean> {
  return (await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE name = 'links'").first()) !== null;
}
