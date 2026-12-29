import { generateKeyPair } from "jose";
import { describe, expect, test } from "vitest";
import { ADMIN, adminGet, OWNER_HEADERS, adminPost, create, row, send, sign } from "../support/site.ts";

const status = async (token: string | undefined, path = "/") =>
  (await send(new Request(ADMIN + path, token === undefined ? {} : { headers: { "cf-access-jwt-assertion": token } })))
    .status;

const base64 = (value: unknown) =>
  btoa(JSON.stringify(value)).replaceAll("=", "").replaceAll("+", "-").replaceAll("/", "_");

describe("the admin page", () => {
  test("opens for an owner, however the address is written", async () => {
    expect(await status(await sign())).toBe(200);
    expect(await status(await sign({ email: "SECOND.owner@Example.com" }))).toBe(200);
  });

  test("refuses everyone else on every address", async () => {
    const link = await create("arch");
    const { privateKey: strangersKey } = await generateKeyPair("RS256");
    const valid = await sign();
    const [, body = "", signature = ""] = valid.split(".");
    const bad: Record<string, string | undefined> = {
      "no login": undefined,
      "empty login": "",
      "not a token": "abc",
      "another person": await sign({ email: "someone@example.com" }),
      "similar address": await sign({ email: "owner@example.com.evil.example" }),
      "a foreign letter that looks like k": await sign({ email: "\u212Aim@example.com" }),
      "no address": await sign({ email: undefined }),
      "address list": await sign({ email: ["owner@example.com"] as unknown as string }),
      "another application": await sign({}, { audience: "2".repeat(64) }),
      "another team": await sign({}, { issuer: "https://evil.cloudflareaccess.com" }),
      expired: await sign({}, { expires: Math.floor(Date.now() / 1000) - 60 }),
      "no expiry": await sign({}, { expires: "never" }),
      "signed by a stranger": await sign({}, { key: strangersKey }),
      "a login to the whole team": await sign({ type: "org" }),
      "a program's login": await sign({ email: undefined, sub: "", common_name: "x.access" }),
      "no signature": `${base64({ alg: "none" })}.${body}.`,
      "public key used as password": `${base64({ alg: "HS256", kid: "local" })}.${body}.${signature}`,
      "changed content": `${valid.split(".")[0]}.${base64({ email: "owner@example.com", type: "app" })}.${signature}`,
    };
    const paths = [
      "/",
      `/links/${link.id}`,
      `/links/${link.id}/qr.svg`,
      `/links/${link.id}/qr.png`,
      "/qr",
      "/sources",
      "/settings",
      "/nothing",
    ];
    for (const [name, token] of Object.entries(bad)) {
      for (const path of paths) expect(await status(token, path), `${name}: ${path}`).toBe(403);
    }
  });

  test("ignores a login sent as a cookie", async () => {
    const response = await send(new Request(`${ADMIN}/`, { headers: { cookie: `CF_Authorization=${await sign()}` } }));
    expect(response.status).toBe(403);
  });

  test("says try again when Cloudflare's keys cannot be loaded, and lets nobody in", async () => {
    const keys = () => async () => {
      throw new TypeError("fetch failed");
    };
    const response = await send(new Request(`${ADMIN}/`, { headers: { "cf-access-jwt-assertion": await sign() } }), {
      world: { keys },
    });
    expect(response.status).toBe(503);
  });

  test("other websites cannot press its buttons", async () => {
    const link = await create("arch");
    const forms: [string, Record<string, string>][] = [
      [
        "/links",
        {
          link_id: crypto.randomUUID(),
          change_id: crypto.randomUUID(),
          name: "evil",
          url: "https://evil.example/",
          note: "",
        },
      ],
      [
        `/links/${link.id}`,
        {
          previous_id: link.change_id,
          change_id: crypto.randomUUID(),
          name: "arch",
          url: "https://evil.example/",
          note: "",
        },
      ],
      [`/links/${link.id}/state`, { previous_id: link.change_id, change_id: crypto.randomUUID(), state: "deleted" }],
      ["/bulk/confirm", { action: "delete", change: `${link.id} ${link.change_id} ${crypto.randomUUID()}` }],
      ["/sources", { name: "evil", action: "add" }],
      ["/settings", { statistics: "off", time_zone: "UTC", random_length: "6", plan: "free" }],
    ];
    for (const [path, fields] of forms) {
      for (const origin of [
        undefined,
        "null",
        "https://evil.example",
        "https://go.localhost",
        "http://admin.localhost",
        "https://admin.localhost.evil.example",
      ]) {
        const headers = { ...(await OWNER_HEADERS()), ...(origin === undefined ? {} : { origin }) };
        const response = await send(
          new Request(ADMIN + path, { method: "POST", body: new URLSearchParams(fields), headers }),
        );
        expect(response.status, `${path} from ${origin}`).toBe(403);
      }
    }
    expect(await row(link.id)).toStrictEqual(link);
    // The same form from the admin page itself works, so the refusals above were about the origin.
    expect((await adminPost(...forms[1]!)).status).toBe(303);
  });

  test("every answer forbids framing, storing and foreign scripts", async () => {
    const link = await create("arch");
    const answers = [
      await send(new Request(`${ADMIN}/`)),
      await adminPost("/links", { url: "wrong" }),
      await adminPost("/sources", { name: "discord", action: "add" }),
    ];
    for (const path of [
      "/",
      `/links/${link.id}`,
      `/links/${link.id}/qr.svg`,
      "/qr",
      "/sources",
      "/settings",
      "/nothing",
    ])
      answers.push(await adminGet(path));
    expect(answers.map((response) => response.status)).toStrictEqual([
      403, 400, 303, 200, 200, 200, 200, 200, 200, 404,
    ]);
    for (const response of answers) {
      const policy = response.headers.get("content-security-policy") ?? "";
      expect(policy).toContain("default-src 'none'");
      expect(policy).toContain("frame-ancestors 'none'");
      expect(policy).not.toContain("unsafe");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(Object.fromEntries(response.headers)).toMatchObject({
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
        "referrer-policy": "same-origin",
        "cross-origin-opener-policy": "same-origin",
        "cross-origin-resource-policy": "same-origin",
        "strict-transport-security": "max-age=31536000",
      });
    }
  });
});
