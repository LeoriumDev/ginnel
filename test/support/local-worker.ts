import { handle } from "../../src/handle.ts";
import { makeLogin } from "./login.ts";

let login: ReturnType<typeof makeLogin> | undefined;

/**
 * Runs Ginnel on this computer with everyone logged in as the test owner.
 * Open http://admin.localhost:8787 for the admin page and http://go.localhost:8787/<name> for links.
 */
export default {
  async fetch(request, env, execution) {
    const { keys, sign } = await (login ??= makeLogin());
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    const forwarded = new Request(`https://${url.hostname}${url.pathname}${url.search}`, request);
    forwarded.headers.set("cf-access-jwt-assertion", await sign());
    if (origin === url.origin) forwarded.headers.set("origin", `https://${url.hostname}`);
    return handle(forwarded, env, execution, {
      now: () => new Date(),
      random: Math.random,
      randomBytes: (count) => crypto.getRandomValues(new Uint8Array(count)),
      newId: () => crypto.randomUUID(),
      keys: () => keys,
      patience: 5000,
    });
  },
} satisfies ExportedHandler<Env>;
