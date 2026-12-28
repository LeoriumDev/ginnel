import { isbot } from "isbot";
import { LOOSE_END } from "../links/name.ts";

/** Who probably made a request. Only "person" counts as a click; the others are shown separately. */
export type Kind = "person" | "preview" | "bot" | "prefetch";
export type Device = "phone" | "tablet" | "desktop" | "other";

// Programs that fetch a link to show a preview in a chat or a post.
const PREVIEWS =
  /facebookexternalhit|facebookcatalog|meta-externalagent|twitterbot|slackbot|slack-imgproxy|discordbot|telegrambot|whatsapp\/|linkedinbot|line-poker|skypeuripreview|pinterestbot|redditbot|mastodon\/|bluesky cardyb|iframely|embedly|kakaotalk-scrap|viber|applebot|google-pagerenderer/i;

export function kindOf(headers: Headers): Kind {
  const agent = headers.get("user-agent") ?? "";
  if (PREVIEWS.test(agent)) return "preview";
  if (agent.trim() === "" || isbot(agent)) return "bot";
  const purpose = `${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""} ${headers.get("x-moz") ?? ""}`;
  return /prefetch|preview|prerender/i.test(purpose) ? "prefetch" : "person";
}

export function deviceOf(headers: Headers): Device {
  const agent = headers.get("user-agent") ?? "";
  if (/ipad|tablet|kindle|silk\/|android(?!.*mobile)/i.test(agent)) return "tablet";
  if (/iphone|ipod|mobile|phone/i.test(agent)) return "phone";
  if (/windows nt|macintosh|x11|cros|linux/i.test(agent)) return "desktop";
  return "other";
}

/** Two letters such as "TW", "T1" for the Tor network, or "" if Cloudflare does not know. */
export function countryOf(request: Request): string {
  const country = request.cf?.country;
  return typeof country === "string" && /^(?:[A-Z]{2}|T1)$/.test(country) && country !== "XX" ? country : "";
}

/** The owner's label for where a link was shared: "?tag=discord", or "?utm_source=discord". */
export function sourceOf(query: URLSearchParams): string {
  // Some apps turn the whole address into capital letters.
  const inAnyCase = (name: string) => [...query].find(([key]) => key.toLowerCase() === name)?.[1];
  const value = query.get("tag") ?? query.get("utm_source") ?? inAnyCase("tag") ?? inAnyCase("utm_source") ?? "";
  const label = value.trim().toLowerCase();
  if (label === "") return "";
  // Far longer than any label. Searching through long nonsense would take seconds.
  if (label.length > 100) return UNKNOWN_SOURCE;
  // Unlike a name, a label can end with "-".
  const clean = label.replace(LOOSE_END, (end) => end.replace(/[^-].*$/su, ""));
  return parseSource(label) ?? parseSource(clean) ?? UNKNOWN_SOURCE;
}

/** Stands for every tag the owner did not register. Not a possible label, so it cannot be faked. */
export const UNKNOWN_SOURCE = "?";

export function parseSource(input: string): string | undefined {
  const label = input.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{0,31}$/.test(label) ? label : undefined;
}
