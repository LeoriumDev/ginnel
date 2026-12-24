import { type JWTVerifyGetKey, createRemoteJWKSet, errors, jwtVerify } from "jose";
import type { Config } from "../config.ts";

/** The person behind a request, or why there is none. */
export type Identity = { email: string } | { refused: "login" | "person" | "unavailable" };

/** Cloudflare's public keys for one team. Kept between requests, so they are rarely fetched. */
export function accessKeys(team: string): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL(`https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`));
}

/**
 * Checks the proof of login that Cloudflare Access adds to each request.
 *
 * Access already stops strangers. This second check covers what Access cannot: an address that Access
 * does not protect by mistake, and a login rule that lets in more people than the owner meant.
 */
export async function identify(request: Request, config: Config, keys: JWTVerifyGetKey): Promise<Identity> {
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token) return { refused: "login" };
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: `https://${config.ACCESS_TEAM}.cloudflareaccess.com`,
      audience: config.ACCESS_AUD,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "iat", "email"],
    });
    // "app" is a login to this application, "org" only one to the team. Programs log in without an email.
    if (payload["type"] !== "app" || typeof payload["email"] !== "string") return { refused: "login" };
    // Some foreign letters become plain ones in lower case, so another address could look like an owner's.
    if (!/^[!-~]+$/.test(payload["email"])) return { refused: "person" };
    const email = payload["email"].toLowerCase();
    return config.OWNER_EMAILS.includes(email) ? { email } : { refused: "person" };
  } catch (error) {
    // Failing to fetch Cloudflare's keys says nothing about the visitor.
    const checked = error instanceof errors.JOSEError && !["ERR_JWKS_TIMEOUT", "ERR_JOSE_GENERIC"].includes(error.code);
    if (checked) return { refused: "login" };
    console.error(`Loading the keys of the team "${config.ACCESS_TEAM}" failed. Is ACCESS_TEAM right?`, String(error));
    return { refused: "unavailable" };
  }
}
