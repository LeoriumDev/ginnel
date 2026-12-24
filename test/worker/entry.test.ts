import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, expect, test, vi } from "vitest";
import worker from "../../src/index.ts";
import { GO, create } from "../support/site.ts";

// Other tests replace the clock, the keys and the patience. These run the file that is really deployed.

async function visit(request: Request, settings: Partial<Record<keyof Env, unknown>> = {}): Promise<Response> {
  const execution = createExecutionContext();
  const response = await worker.fetch(
    request as Request<unknown, IncomingRequestCfProperties>,
    { ...env, ...settings } as Env,
    execution,
  );
  await waitOnExecutionContext(execution);
  return response;
}

afterEach(() => void vi.restoreAllMocks());

test("a changed team is asked for its own keys at once", async () => {
  const asked: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
    asked.push(input instanceof Request ? input.url : String(input));
    return Promise.resolve(Response.json({ keys: [] }));
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  // The key ID is unknown, so the keys must be fetched to answer.
  const token = `${btoa('{"alg":"RS256","kid":"x"}')}.${btoa("{}")}.x`.replaceAll("=", "");
  for (const ACCESS_TEAM of ["first", "second", "first"]) {
    const request = new Request(`https://${env.ADMIN_HOST}/`, { headers: { "cf-access-jwt-assertion": token } });
    expect((await visit(request, { ACCESS_TEAM })).status).toBe(403);
  }
  expect(asked).toEqual([
    "https://first.cloudflareaccess.com/cdn-cgi/access/certs",
    "https://second.cloudflareaccess.com/cdn-cgi/access/certs",
  ]);
});

test("a slow database still answers with the link", async () => {
  await create("arch");
  const slow = (statement: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(statement, {
      get(target, key) {
        if (key === "bind") return (...values: unknown[]) => slow(target.bind(...values));
        const value: unknown = Reflect.get(target, key);
        if (typeof value !== "function") return value;
        return async (...args: unknown[]) => {
          await new Promise((resolve) => setTimeout(resolve, 200));
          return Reflect.apply(value, target, args) as unknown;
        };
      },
    });
  const DB = { prepare: (sql: string) => slow(env.DB.prepare(sql)) };
  expect((await visit(new Request(`${GO}/arch`, { redirect: "manual" }), { DB })).status).toBe(302);
});

test("capital letters in the configured hostname do not matter", async () => {
  await create("arch");
  const request = new Request(`${GO}/arch`, { redirect: "manual" });
  expect((await visit(request, { LINK_HOST: "Go.Localhost" })).status).toBe(302);
});
