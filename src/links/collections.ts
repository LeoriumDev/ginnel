/** Jumps from one name to the next in the index, so it reads a few rows per collection and not one per link. */
export const COLLECTIONS = `
  WITH RECURSIVE found (name) AS (
    SELECT min(name) FROM collections
    UNION ALL SELECT (SELECT min(name) FROM collections WHERE name > found.name) FROM found WHERE found.name IS NOT NULL
  ) SELECT name FROM found WHERE name IS NOT NULL`;

export async function listCollections(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare(COLLECTIONS).all<{ name: string }>();
  return results.map((row) => row.name);
}

/** The collection of each of these links that is in one. */
export async function getCollections(db: D1Database, linkIds: readonly string[]): Promise<Map<string, string>> {
  const { results } = await db
    .prepare("SELECT link_id, name FROM collections WHERE link_id IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify(linkIds))
    .all<{ link_id: string; name: string }>();
  return new Map(results.map((row) => [row.link_id, row.name]));
}

/**
 * Puts links into a collection, or takes them out of theirs if the name is empty. "was" is the collection the owner
 * saw. If a link is gone or in another one by now, nothing is saved and the answer is false.
 */
export async function setCollection(
  db: D1Database,
  links: readonly { id: string; was: string }[],
  name: string,
): Promise<boolean> {
  const count = (condition: string) =>
    `(SELECT count(*) FROM json_each(?1) AS wanted JOIN links ON links.id = wanted.value ->> 'id'
      LEFT JOIN collections ON link_id = links.id WHERE ${condition}) = json_array_length(?1)`;
  const unchanged = count("COALESCE(collections.name, '') IN (wanted.value ->> 'was', ?2)");
  const run = (sql: string) => db.prepare(sql).bind(JSON.stringify(links), name);
  const [, answer] = await db.batch<{ saved: number }>([
    name === ""
      ? run(`DELETE FROM collections WHERE link_id IN (SELECT value ->> 'id' FROM json_each(?1)) AND ${unchanged}`)
      : run(
          `INSERT INTO collections (link_id, name) SELECT value ->> 'id', ?2 FROM json_each(?1) WHERE ${unchanged}
           ON CONFLICT DO UPDATE SET name = excluded.name WHERE name <> excluded.name`,
        ),
    run(`SELECT ${count("COALESCE(collections.name, '') = ?2")} AS saved`),
  ]);
  return answer?.results[0]?.saved === 1;
}
