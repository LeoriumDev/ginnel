import type { JWTVerifyGetKey } from "jose";
import { admin } from "./admin/app.tsx";
import { type Config, readConfig } from "./config.ts";
import { health } from "./health.ts";
import { visit } from "./redirect/visit.ts";
import { countRequest } from "./usage.ts";
import { quietly } from "./waiting.ts";

/** What the code takes from the outside world. Tests replace these to control time, chance and logins. */
export interface World {
  now: () => Date;
  random: () => number;
  randomBytes: (count: number) => Uint8Array;
  newId: () => string;
  keys: (config: Config) => JWTVerifyGetKey;
  patience: number;
}

/** Sends a request to the links or to the admin pages, depending only on its hostname. */
export async function handle(request: Request, env: Env, execution: ExecutionContext, world: World): Promise<Response> {
  const response = await answer(request, env, execution, world);
  // After the answer, because the database does one thing at a time.
  execution.waitUntil(quietly(() => countRequest(env.DB, world.now(), world.random())));
  return response;
}

async function answer(request: Request, env: Env, execution: ExecutionContext, world: World): Promise<Response> {
  const { hostname, pathname } = new URL(request.url);
  // The setting can be missing or a number, whatever its type says. readConfig below then explains it.
  const { LINK_HOST }: { LINK_HOST?: unknown } = env;
  if (typeof LINK_HOST === "string" && hostname === LINK_HOST.trim().toLowerCase()) {
    if (pathname === "/_/health" && (request.method === "GET" || request.method === "HEAD")) {
      return health(env.DB, world.patience);
    }
    return visit(request, {
      db: env.DB,
      now: world.now(),
      later: (work) => execution.waitUntil(work),
      patience: world.patience,
    });
  }

  const result = readConfig(env);
  if ("problems" in result) {
    console.error("These settings need fixing:\n" + result.problems);
    // Strangers can see this too, so it names the settings but not their values.
    const text = `Ginnel is not set up completely. Check ${result.settings.join(", ")}; see docs/setup.md.\n`;
    return new Response(text, { status: 500 });
  }
  if (hostname !== result.config.ADMIN_HOST) return new Response("Unknown address.\n", { status: 421 });
  return admin.fetch(
    request,
    {
      config: result.config,
      db: env.DB,
      keys: world.keys(result.config),
      now: world.now,
      randomBytes: world.randomBytes,
      newId: world.newId,
    },
    execution,
  );
}
