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
  const url = /^[!-~]*$/.test(text) ? null : URL.parse(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  const host = url?.href.replace(/^https?:\/\//, "").replace(/^([^/]*)\/$/, "$1");
  return { name: nameIn(typed, linkHost) ?? typed, path: path.toLowerCase(), host: (host ?? path).toLowerCase() };
}

/** The name in "/docs/setup" or "https://go.example.com/docs/setup?tag=discord", as the pages show and copy it. */
function nameIn(text: string, linkHost: string): string | undefined {
  const address = text.replace(/^https?:\/\//, "");
  const path = address.startsWith(`${linkHost}/`) ? address.slice(linkHost.length) : text;
  return path.startsWith("/") ? readPath(path.replace(/[?#].*$/s, ""))?.name : undefined;
}
