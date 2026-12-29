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

/** The first match counts, because most browsers also name the ones they want to be treated like. */
const SYSTEMS = [
  ["windows", /windows/i],
  ["ios", /iphone|ipad|ipod/i],
  ["android", /android/i],
  ["chromeos", /\bcros\b/i],
  ["macos", /macintosh/i],
  ["linux", /linux|x11/i],
] as const;

const BROWSERS = [
  // Pages opened inside another app, such as a chat.
  [
    "app",
    /\bFBA[NV]|\bFB_IAB|Instagram|\bLine\/|MicroMessenger|musical_ly|Bytedance|TikTok|Snapchat|Pinterest\/|LinkedInApp|Twitter|\bGSA\/|; wv\)/i,
  ],
  ["edge", /\bEdg(?:e|A|iOS)?\//],
  ["opera", /\bOPR\/|\bOPT\/|\bOPiOS\/|Opera/],
  ["samsung", /SamsungBrowser\//],
  ["firefox", /Firefox\/|FxiOS\//],
  ["chrome", /Chrome\/|CriOS\/|Chromium\//],
  ["safari", /Version\/.*Safari\//],
] as const;

type NameIn<List extends readonly (readonly [string, RegExp])[]> = List[number][0] | "other";
export type System = NameIn<typeof SYSTEMS>;
export type Browser = NameIn<typeof BROWSERS>;

/** Real browsers send less than 500 characters. Longer nonsense must not make the search slow. */
const agentOf = (headers: Headers): string => (headers.get("user-agent") ?? "").slice(0, 500);

/** The operating system. Many iPads say that they are a Mac. */
export function systemOf(headers: Headers): System {
  const agent = agentOf(headers);
  return SYSTEMS.find(([, pattern]) => pattern.test(agent))?.[0] ?? "other";
}

/** The browser. Those built on Chrome that do not say their own name, such as Brave, are "chrome". */
export function browserOf(headers: Headers): Browser {
  const agent = agentOf(headers);
  return BROWSERS.find(([, pattern]) => pattern.test(agent))?.[0] ?? "other";
}

/**
 * The hostname of the page with the link, "" if the browser names none, or "?" for anything that is not an ordinary
 * hostname. Nothing else of that address is kept. "own" is the hostname of the short links, which is no other site.
 */
export function siteOf(headers: Headers, own: string): string {
  const referrer = headers.get("referer") ?? "";
  if (referrer === "") return "";
  // The hostname comes first, so the start is enough. A hostname that is cut here is too long anyway.
  const url = URL.parse(referrer.slice(0, 500));
  if (!url || !/^https?:$/.test(url.protocol) || url.port !== "" || url.username !== "" || url.password !== "")
    return UNKNOWN_SITE;
  if (url.hostname === own) return "";
  const site = url.hostname.replace(/^www\./, "");
  // The last part has no digits, unless it is one in another script. That leaves out network addresses.
  return site.length <= 60 && /^(?:[a-z0-9-]+\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$/.test(site) ? site : UNKNOWN_SITE;
}

/** Not a possible hostname, so no site can be mistaken for it. */
export const UNKNOWN_SITE = "?";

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
