/** Which "?..." values of a visitor reach the destination: only campaign values, or everything. */
export type Pass = "utm" | "all";

/**
 * Adds a visitor's "?..." values to a destination.
 *
 * The owner's address is never rewritten, only extended: signed addresses break if a single
 * character changes. A value the owner set cannot be replaced, or a stranger could turn
 * /video into /video?v=another-video on the owner's domain.
 */
export function addQuery(destination: string, visitorQuery: string, pass: Pass): string {
  const hash = destination.indexOf("#");
  const address = hash === -1 ? destination : destination.slice(0, hash);
  const fragment = hash === -1 ? "" : destination.slice(hash);
  const start = address.indexOf("?");
  const taken = new Set((start === -1 ? "" : address.slice(start + 1)).split(/[&;]/).map(keyOf));

  const added = visitorQuery
    .replace(/^\?/, "")
    .split("&")
    .filter((piece) => {
      const key = keyOf(piece);
      if (piece === "" || key === "tag" || taken.has(key)) return false;
      return pass === "all" || /^utm_/i.test(piece);
    });
  if (added.length === 0) return destination;

  // Some older servers also split values at ";", so a visitor's one is sent in its encoded form.
  let joint = "?";
  if (start !== -1) joint = start === address.length - 1 || address.endsWith("&") ? "" : "&";
  return address + joint + added.map((piece) => piece.replaceAll(";", "%3B")).join("&") + fragment;
}

/** Compares names the way lenient servers do: "V", "v[]" and "v", or "a.b" and "a_b", may mean the same there. PHP ends them at a zero byte. */
function keyOf(piece: string): string {
  // The added "?" is dropped again. Without it, one that belongs to the key would be.
  const [key = ""] = new URLSearchParams(`?${piece}`).keys();
  return key.replace(/\0.*/s, "").toLowerCase().trim().replace(/\[.*/s, "").replace(/[ .]/g, "_");
}
