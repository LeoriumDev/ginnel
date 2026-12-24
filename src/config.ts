import * as z from "zod";

const hostname = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/, "is not a hostname");

const Config = z
  .object({
    LINK_HOST: hostname,
    ADMIN_HOST: hostname,
    ACCESS_TEAM: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]+$/, "is only the first part of <team>.cloudflareaccess.com"),
    ACCESS_AUD: z
      .string()
      .trim()
      .regex(/^[0-9a-f]{64}$/, "must be the 64 characters shown by Cloudflare Access"),
    OWNER_EMAILS: z
      .string()
      .transform((list) =>
        list
          .split(",")
          .map((email) => email.trim().toLowerCase())
          .filter((email) => email !== ""),
      )
      .pipe(z.array(z.email()).min(1, "needs at least one address")),
  })
  .refine((config) => config.LINK_HOST !== config.ADMIN_HOST, "LINK_HOST and ADMIN_HOST must differ");

export type Config = z.infer<typeof Config>;

/** Reads the settings from wrangler.jsonc. Links keep working when only an admin setting is wrong. */
export function readConfig(vars: unknown): { config: Config } | { problems: string; settings: string[] } {
  const result = Config.safeParse(vars);
  if (result.success) return { config: result.data };
  const settings = [...new Set(result.error.issues.map((issue) => String(issue.path[0] ?? "LINK_HOST")))];
  return { problems: z.prettifyError(result.error), settings };
}
