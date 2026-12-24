import { LONGEST_URL } from "./values.ts";

export type DestinationProblem = "empty" | "long" | "invalid" | "scheme" | "login" | "loop";

/** Checks where a link may lead. The only place that decides this. */
export function parseDestination(
  input: string,
  ownHosts: readonly string[],
): { url: string } | { problem: DestinationProblem } {
  const text = input.trim();
  if (text === "") return { problem: "empty" };
  // "example.com/page" is a common way to write an address. "mailto:a@b" and "javascript:x" are left alone.
  const candidate =
    /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/?#:]+:\d+(?:[/?#]|$)/.test(text) ? text : `https://${text}`;
  const url = URL.parse(candidate);
  if (!url) return { problem: "invalid" };
  if (url.protocol !== "https:" && url.protocol !== "http:") return { problem: "scheme" };
  if (!url.hostname.includes(".") && !url.hostname.startsWith("[")) return { problem: "invalid" };
  // "https://bank.example@evil.example" shows one site and opens another.
  if (url.username !== "" || url.password !== "") return { problem: "login" };
  if (ownHosts.includes(url.hostname.replace(/\.$/, ""))) return { problem: "loop" };
  if (url.href.length > LONGEST_URL) return { problem: "long" };
  return { url: url.href };
}
