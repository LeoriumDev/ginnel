/**
 * The name of a collection as it is stored, or undefined if it cannot be one. Empty means "in no collection".
 * A link can be in one. A collection exists as long as a link is in it.
 */
export function parseCollection(input: string): string | undefined {
  const name = input.trim();
  return name.length <= 50 && !/\p{Cc}/u.test(name) ? name : undefined;
}

export async function listCollections(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare("SELECT DISTINCT name FROM collections ORDER BY name").all<{ name: string }>();
  return results.map((row) => row.name);
}

export async function getCollection(db: D1Database, linkId: string): Promise<string> {
  return (await db.prepare("SELECT name FROM collections WHERE link_id = ?1").bind(linkId).first<string>("name")) ?? "";
}

/** Puts links into a collection, or takes them out of theirs if the name is empty. */
export async function setCollection(db: D1Database, linkIds: readonly string[], name: string): Promise<void> {
  const chosen = "SELECT value FROM json_each(?1)";
  const sql =
    name === ""
      ? db.prepare(`DELETE FROM collections WHERE link_id IN (${chosen})`).bind(JSON.stringify(linkIds))
      : db
          .prepare(
            `INSERT INTO collections (link_id, name) SELECT id, ?2 FROM links WHERE id IN (${chosen})
             ON CONFLICT DO UPDATE SET name = excluded.name WHERE name <> excluded.name`,
          )
          .bind(JSON.stringify(linkIds), name);
  await sql.run();
}
