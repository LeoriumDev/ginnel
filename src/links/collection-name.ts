/**
 * The name of a collection as it is stored, or undefined if it cannot be one. Empty means "in no collection".
 * A link can be in one. A collection exists as long as a link is in it.
 */
export function parseCollection(input: string): string | undefined {
  const name = input.replaceAll(/\s+/gu, " ").trim();
  return Array.from(name).length <= 50 && !/\p{Cc}/u.test(name) ? name : undefined;
}
