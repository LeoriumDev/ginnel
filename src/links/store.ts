import { LINKS_COMPLETE } from "../complete.ts";
import { spellings } from "./search.ts";
import { type State, VALUES, type Values } from "./values.ts";

export interface Link extends Values {
  id: string;
  version: number;
  /** Identifies the latest change. A form sends it back, so an edit based on old values is refused. */
  change_id: string;
  created_at: string;
  changed_at: string;
}

export interface Change extends Values {
  id: string;
  version: number;
  changed_by: string;
  changed_at: string;
}

export interface NewChange {
  linkId: string;
  /** Made by the caller before sending. Sending the same change twice then has no second effect. */
  changeId: string;
  /** The change the editor was looking at, or null for a new link. */
  previousId: string | null;
  values: Values;
  by: string;
  at: Date;
}

/** "taken": another link has this name. "stale": someone else changed the link first. */
type Refusal = "taken" | "stale";
export type Outcome = { ok: true } | { ok: false; reason: Refusal };

const INSERT = `
  INSERT INTO changes (link_id, version, id, previous_id, changed_by, changed_at, ${VALUES.join(", ")})
  SELECT ?1, COALESCE((SELECT version FROM links WHERE id = ?1), 0) + 1, ?2, ?3, ?4, ?5,
         ${VALUES.map((_, index) => `?${index + 6}`).join(", ")}
  WHERE ${LINKS_COMPLETE}`;

/** Saves changes, either all of them or none. The database's triggers apply the rules; see migrations/. */
export async function saveChanges(db: D1Database, changes: readonly NewChange[]): Promise<Outcome> {
  if (changes.length === 0) return { ok: true };
  try {
    const results = await db.batch(
      changes.map((change) =>
        db
          .prepare(INSERT)
          .bind(
            change.linkId,
            change.changeId,
            change.previousId,
            change.by,
            change.at.toISOString(),
            ...VALUES.map((key) => change.values[key]),
          ),
      ),
    );
    if (results.some((result) => result.meta.changes === 0)) throw new Error("A table or trigger is missing.");
    return { ok: true };
  } catch (error) {
    const message = String(error);
    if (message.includes("ginnel:taken")) return { ok: false, reason: "taken" };
    if (message.includes("ginnel:stale")) return { ok: false, reason: "stale" };
    // A repeat of a request that did arrive, or a connection lost after the database had saved it.
    if (await alreadySaved(db, changes)) return { ok: true };
    if (message.includes("ginnel:repeated")) return { ok: false, reason: "stale" };
    throw error;
  }
}

async function alreadySaved(db: D1Database, changes: readonly NewChange[]): Promise<boolean> {
  const wanted = JSON.stringify(
    changes.map((change) => ({ ...change.values, id: change.changeId, link: change.linkId })),
  );
  const row = await db
    .prepare(
      `SELECT count(*) AS saved FROM json_each(?1) AS want JOIN changes AS c ON c.id = want.value ->> 'id'
       WHERE c.link_id = want.value ->> 'link'
         AND ${VALUES.map((key) => `c.${key} = want.value ->> '${key}'`).join(" AND ")}`,
    )
    .bind(wanted)
    .first<{ saved: number }>();
  return row?.saved === changes.length;
}

export async function getLink(db: D1Database, id: string): Promise<Link | undefined> {
  return (await db.prepare("SELECT * FROM links WHERE id = ?1").bind(id).first<Link>()) ?? undefined;
}

export async function getLinks(db: D1Database, ids: readonly string[]): Promise<Link[]> {
  const { results } = await db
    .prepare("SELECT * FROM links WHERE id IN (SELECT value FROM json_each(?1)) ORDER BY name")
    .bind(JSON.stringify(ids))
    .all<Link>();
  return results;
}

export async function getChange(db: D1Database, linkId: string, id: string): Promise<Change | undefined> {
  const change = db.prepare("SELECT * FROM changes WHERE id = ?1 AND link_id = ?2").bind(id, linkId);
  return (await change.first<Change>()) ?? undefined;
}

/** A link and its past, newest first, all as they were at one moment. Only the latest 100 changes, but every name. */
export async function getHistory(
  db: D1Database,
  id: string,
): Promise<{ link: Link | undefined; changes: Change[]; names: string[] }> {
  const [link, changes, names] = await db.batch([
    db.prepare("SELECT * FROM links WHERE id = ?1").bind(id),
    db.prepare("SELECT * FROM changes WHERE link_id = ?1 ORDER BY version DESC LIMIT 100").bind(id),
    db.prepare("SELECT DISTINCT name FROM changes WHERE link_id = ?1").bind(id),
  ]);
  return {
    link: link?.results[0] as Link | undefined,
    changes: (changes?.results ?? []) as unknown as Change[],
    names: ((names?.results ?? []) as { name: string }[]).map((row) => row.name),
  };
}

export const SORTS = {
  newest: "created_at DESC, id",
  changed: "changed_at DESC, id",
  name: "name",
} as const;
type Sort = keyof typeof SORTS;

export interface ListedLink extends Link {
  collection: string | null;
}

export interface Search {
  text: string;
  state: State;
  /** Only links of this collection, or of all if empty. */
  collection: string;
  sort: Sort;
  page: number;
}

export const PAGE_SIZE = 50;

/** One page of links. The counts and a search read every link, which is quick for thousands of them. */
export async function searchLinks(
  db: D1Database,
  search: Search,
  linkHost: string,
): Promise<{ links: ListedLink[]; total: number; counts: Record<State, number> }> {
  // An old name finds its link as well. SQLite only lowers a to z, so notes are also compared as typed.
  const matches = `
    (?6 = '' OR EXISTS (SELECT 1 FROM collections WHERE link_id = links.id AND name = ?6))
    AND (?1 = '' OR instr(lower(url), ?1) OR instr(lower(url), ?4) OR instr(lower(url), ?5)
      OR instr(lower(note), ?1) OR instr(note, ?2)
      OR EXISTS (SELECT 1 FROM names WHERE link_id = links.id AND instr(names.name, ?3)))`;
  const typed = search.text.trim();
  const { name, path, host } = spellings(typed, linkHost);
  const wanted = [typed.toLowerCase(), typed, name, path, host, search.collection];
  const [links, counts] = await db.batch([
    db
      .prepare(
        `SELECT *, (SELECT name FROM collections WHERE link_id = links.id) AS collection
         FROM links WHERE state = ?7 AND ${matches} ORDER BY ${SORTS[search.sort]} LIMIT ?8 OFFSET ?9`,
      )
      .bind(...wanted, search.state, PAGE_SIZE, (search.page - 1) * PAGE_SIZE),
    // GROUP BY would sort all links first and read each one twice, which counts towards D1's daily limit.
    db
      .prepare(
        `SELECT total(state = 'active') AS active, total(state = 'deleted') AS deleted,
                total(state = 'blocked') AS blocked FROM links WHERE ${matches}`,
      )
      .bind(...wanted),
  ]);
  const [all] = (counts?.results ?? []) as [Record<State, number>];
  return { links: (links?.results ?? []) as unknown as ListedLink[], total: all[search.state], counts: all };
}
