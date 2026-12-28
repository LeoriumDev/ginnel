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
    // Lets a browser test see what happens after the login ended. Access then sends every request to another site.
    if (request.headers.get("cookie")?.includes("login=ended"))
      return Response.redirect(`${url.protocol}//login.localhost:${url.port}/`, 302);
    const origin = request.headers.get("origin");
    const forwarded = new Request(`https://${url.hostname}${url.pathname}${url.search}`, request);
    forwarded.headers.set("cf-access-jwt-assertion", await sign());
    if (origin === url.origin) forwarded.headers.set("origin", `https://${url.hostname}`);
    const response = await handle(forwarded, env, execution, {
      now: () => new Date(),
      random: Math.random,
      randomBytes: (count) => crypto.getRandomValues(new Uint8Array(count)),
      newId: () => crypto.randomUUID(),
      keys: () => keys,
      patience: 5000,
    });
    if (!response.headers.get("content-type")?.startsWith("text/html")) return response;
    // Without this, "Open" and "Copy" on the admin page would lead to an address that does not work here. The fields of
    // the forms stay as they are, because their content is saved.
    const page = (await response.text())
      .replaceAll(`href="https://${env.LINK_HOST}/`, `href="http://${env.LINK_HOST}:${url.port}/`)
      .replaceAll(`data-copy="https://${env.LINK_HOST}/`, `data-copy="http://${env.LINK_HOST}:${url.port}/`);
    return new Response(page, response);
  },
} satisfies ExportedHandler<Env>;
