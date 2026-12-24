import type { Pass } from "../redirect/query.ts";

export type State = "active" | "deleted" | "blocked";

/** What an owner can change about a link. */
export interface Values {
  name: string;
  url: string;
  note: string;
  state: State;
  pass: Pass;
}

const ALL: Record<keyof Values, true> = { name: true, url: true, note: true, state: true, pass: true };
/** The same as a list, for every place that saves or compares links. The type above notices a missing one. */
export const VALUES = Object.keys(ALL) as (keyof Values)[];

export const sameValues = (a: Values, b: Values): boolean => VALUES.every((key) => a[key] === b[key]);

/** The database has the same limits; see migrations/. */
export const LONGEST_URL = 4096;
export const LONGEST_NOTE = 1000;
