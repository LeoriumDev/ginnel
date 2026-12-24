import { type JWTPayload, SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";

export const OWNER = "owner@example.com";
const TEAM = "local-team";
const AUDIENCE = "1".repeat(64);

/** Plays the part of Cloudflare Access: signs logins with a key that exists only in this process. */
export async function makeLogin() {
  const pair = await generateKeyPair("RS256");
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "local", alg: "RS256" }] });
  const sign = (
    claims: JWTPayload = {},
    options: { key?: CryptoKey; issuer?: string; audience?: string; expires?: string | number } = {},
  ) => {
    const token = new SignJWT({ type: "app", email: OWNER, ...claims })
      .setProtectedHeader({ alg: "RS256", kid: "local" })
      .setIssuer(options.issuer ?? `https://${TEAM}.cloudflareaccess.com`)
      .setAudience(options.audience ?? AUDIENCE)
      .setIssuedAt();
    if (options.expires !== "never") token.setExpirationTime(options.expires ?? "1h");
    return token.sign(options.key ?? pair.privateKey);
  };
  return { keys, sign };
}
