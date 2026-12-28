import { readPath } from "./name.ts";

/** The forms in which a search text can stand in the database. */
export interface Spellings {
  /** Part of a link's name. */
  name: string;
  /** Part of a destination's path, where letters outside of ASCII are saved as "%E6%8D%B7". */
  path: string;
  /** Part of a destination that starts with its hostname, where such letters are saved as "xn--…". */
  host: string;
}

/** Everything is in lower case, because the database is asked for lower case as well. */
export function spellings(text: string, linkHost: string): Spellings {
  // Half of a surrogate pair cannot be encoded.
  const typed = text.toWellFormed().toLowerCase();
  const path = text.toWellFormed().replace(/[^!-~]+/g, encodeURIComponent);
  const complete = /^https?:\/\//i.test(text);
  // Plain ASCII that is only part of an address is searched for as it is typed. But "example.com?a=1" is saved with a "/",
  // and "example.com:443" without its port. An IPv6 address in brackets has no full stop.
  const changes = complete || path !== text || /^(?:\[[^/?#]*\]|[^/?#]*\.[^/?#]*)(?:[?#]|:\d+(?:\/|$))/.test(text);
  const url = changes ? URL.parse(complete ? text : `https://${text}`) : null;
  // Some signs become a full stop in a hostname, which every address has.
  const known = url !== null && /[a-z0-9]/.test(url.hostname);
  // A complete address keeps its "https://" and "/", so "https://example.com/" does not find "https://sub.example.com/".
  let host = path;
  if (known) host = complete ? url.href : url.href.replace(/^https?:\/\//, "");
  if (known && !text.includes("/")) host = host.replace(/^([^/]*)\/$/, "$1");
  return { name: nameIn(typed, linkHost) ?? typed, path: path.toLowerCase(), host: host.toLowerCase() };
}

/** The name in "/docs/setup" or "https://go.example.com/docs/setup?tag=discord", as the pages show and copy it. */
function nameIn(text: string, linkHost: string): string | undefined {
  const url = text.startsWith("/") ? null : URL.parse(/^https?:\/\//.test(text) ? text : `https://${text}`);
  const path = url?.hostname.replace(/\.$/, "") === linkHost ? url.pathname : text;
  if (!path.startsWith("/")) return undefined;
  const place = path.replace(/[?#].*$/s, "");
  // "/q" is no name, but the start of some. An empty text would be found in every name.
  return readPath(place)?.name ?? (place.slice(1) || undefined);
}
