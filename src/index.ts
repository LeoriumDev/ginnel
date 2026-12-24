import type { JWTVerifyGetKey } from "jose";
import { accessKeys } from "./auth/access.ts";
import { type World, handle } from "./handle.ts";

/** By team, because a changed ACCESS_TEAM can reach a program that is already running. */
const keys = new Map<string, JWTVerifyGetKey>();

const world: World = {
  now: () => new Date(),
  random: Math.random,
  randomBytes: (count) => crypto.getRandomValues(new Uint8Array(count)),
  newId: () => crypto.randomUUID(),
  keys: ({ ACCESS_TEAM: team }) => {
    const known = keys.get(team) ?? accessKeys(team);
    keys.set(team, known);
    return known;
  },
  patience: 5000,
};

export default {
  fetch: (request, env, execution) => handle(request, env, execution, world),
} satisfies ExportedHandler<Env>;
