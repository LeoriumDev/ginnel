/** A link's name is the part after the hostname, for example "docs/setup" in go.example.com/docs/setup. */

const LONGEST = 100;
const SHAPE = /^[a-z0-9]+(?:-+[a-z0-9]+)*(?:\/[a-z0-9]+(?:-+[a-z0-9]+)*)*$/;

/**
 * First parts that belong to the system: "q" marks QR codes and Cloudflare answers "cdn-cgi" itself.
 * Every other system page lives under "/_/", which no name can use because "_" is not allowed.
 */
const RESERVED = new Set(["q", "cdn-cgi"]);

export type NameProblem = "empty" | "long" | "characters" | "reserved";

/** Turns what the owner typed into the stored form, or says what is wrong with it. */
export function parseName(input: string): { name: string } | { problem: NameProblem } {
  const name = input.trim().toLowerCase().replace(/^\/+/, "").replace(/\/+$/, "");
  if (name === "") return { problem: "empty" };
  if (name.length > LONGEST) return { problem: "long" };
  if (!SHAPE.test(name)) return { problem: "characters" };
  if (RESERVED.has(name.split("/", 1)[0] ?? "")) return { problem: "reserved" };
  return { name };
}

/**
 * Punctuation and invisible characters at the end of a text. Chat apps often make those after an address part of the
 * link. No name ends with any.
 */
export const LOOSE_END = /[\p{P}\p{Z}\p{Cf}\p{Default_Ignorable_Code_Point}<>|`]+$/u;

/** Whether a visitor used the plain address or the one inside a QR code. */
export type Via = "link" | "qr";

/** Finds the name in a visited path. Capital letters and a trailing slash or full stop do not matter. */
export function readPath(pathname: string): { name: string; via: Via } | undefined {
  // Far longer than any name, even with every character encoded. Long nonsense would waste computing time.
  if (pathname.length > 1000) return undefined;
  let path: string;
  try {
    path = decodeURIComponent(pathname).toLowerCase();
  } catch {
    return undefined;
  }
  path = path.slice(1).replace(LOOSE_END, "");
  const via: Via = path.startsWith("q/") ? "qr" : "link";
  const result = parseName(via === "qr" ? path.slice(2) : path);
  return "name" in result ? { name: result.name, via } : undefined;
}

// No vowels, so no words appear by accident, and nothing that looks alike in print (0 o, 1 l i).
const RANDOM_LETTERS = "23456789bcdfghjkmnpqrstvwxyz";
export const RANDOM_LENGTH = { shortest: 4, usual: 6, longest: 20 } as const;

const RANDOM_SHAPE = new RegExp(`^[${RANDOM_LETTERS}]{${RANDOM_LENGTH.shortest},${RANDOM_LENGTH.longest}}$`);

/** Whether randomName can have made this name. */
export function looksRandom(name: string): boolean {
  return RANDOM_SHAPE.test(name);
}

export function randomName(length: number, randomBytes: (count: number) => Uint8Array): string {
  // Bytes above the last full multiple are skipped; keeping them would make some letters more likely.
  const usable = 256 - (256 % RANDOM_LETTERS.length);
  let name = "";
  while (name.length < length) {
    for (const byte of randomBytes(length)) {
      if (byte < usable && name.length < length) name += RANDOM_LETTERS[byte % RANDOM_LETTERS.length];
    }
  }
  return name;
}
