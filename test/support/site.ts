import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { type World, handle } from "../../src/handle.ts";
import { OWNER, makeLogin } from "./login.ts";

export const GO = "https://go.localhost";
export const ADMIN = "https://admin.localhost";
export const PHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";

const login = await makeLogin();
export const { sign } = login;

export const OWNER_HEADERS = async () => ({ "cf-access-jwt-assertion": await sign() });

export type Options = { world?: Partial<World>; db?: D1Database; headers?: Record<string, string> };

/** Sends one request through the whole Worker and waits for the work it does after answering. */
export async function send(request: Request, options: Options = {}): Promise<Response> {
  const execution = createExecutionContext();
  const response = await handle(request, options.db ? { ...env, DB: options.db } : env, execution, {
    now: () => new Date("2026-12-24T12:00:00Z"),
    random: () => 1,
    randomBytes: (count) => crypto.getRandomValues(new Uint8Array(count)),
    newId: () => crypto.randomUUID(),
    keys: () => login.keys,
    patience: 300,
    ...options.world,
  });
  await waitOnExecutionContext(execution);
  return response;
}

export function open(
  path: string,
  headers: Record<string, string> = {},
  options: Options & { country?: string } = {},
): Promise<Response> {
  return send(
    new Request(GO + path, {
      headers: { "user-agent": PHONE, ...headers },
      redirect: "manual",
      cf: { country: options.country },
    }),
    options,
  );
}

export async function adminGet(path: string, options: Options = {}): Promise<Response> {
  const headers = { "cf-access-jwt-assertion": await sign(), ...options.headers };
  return send(new Request(ADMIN + path, { headers }), options);
}

export async function adminPost(
  path: string,
  fields: Record<string, string> | [string, string][] | FormData,
  options: Options & { email?: string } = {},
): Promise<Response> {
  return send(
    new Request(ADMIN + path, {
      method: "POST",
      body: fields instanceof FormData ? fields : new URLSearchParams(fields),
      headers: {
        "cf-access-jwt-assertion": await sign({ email: options.email ?? OWNER }),
        origin: ADMIN,
        ...options.headers,
      },
      redirect: "manual",
    }),
    options,
  );
}

/** Creates a link through the real form and returns its row. */
export async function create(
  name: string,
  url = "https://example.com/",
  fields: Record<string, string> = {},
  options: Options = {},
) {
  const linkId = crypto.randomUUID();
  const response = await adminPost(
    "/links",
    { link_id: linkId, change_id: crypto.randomUUID(), name, url, note: "", ...fields },
    options,
  );
  if (response.status !== 303)
    throw new Error(`Creating ${name} answered ${response.status}: ${await response.text()}`);
  return row(linkId);
}

export async function row(id: string) {
  const link = await env.DB.prepare("SELECT * FROM links WHERE id = ?1").bind(id).first<Record<string, string>>();
  if (!link) throw new Error("The link is missing.");
  return link as {
    id: string;
    change_id: string;
    name: string;
    url: string;
    note: string;
    state: string;
    pass: string;
    version: string;
  };
}

/** Sends the edit form of a link, changing only the given fields. */
export async function edit(
  link: Awaited<ReturnType<typeof row>>,
  fields: Record<string, string>,
  options: Options & { email?: string } = {},
) {
  return adminPost(
    `/links/${link.id}`,
    {
      previous_id: link.change_id,
      change_id: crypto.randomUUID(),
      name: link.name,
      url: link.url,
      note: link.note,
      ...fields,
    },
    options,
  );
}

export async function setState(link: Awaited<ReturnType<typeof row>>, state: string, options: Options = {}) {
  return adminPost(
    `/links/${link.id}/state`,
    { previous_id: link.change_id, change_id: crypto.randomUUID(), state },
    options,
  );
}
