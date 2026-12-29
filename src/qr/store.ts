import type { Design } from "./qr.ts";

/** How a code looks without a design. */
export const PLAIN: Design = { dark: "#000000", light: "#ffffff", image: null };

/** The design of all QR codes, or null if they are plain. */
export async function readDesign(db: D1Database): Promise<Design | null> {
  return db.prepare("SELECT dark, light, image FROM qr_design").first<Design>();
}

/** Saves a design whose colors `checkColors` accepted. Black on white without an image is the same as no design. */
export async function saveDesign(db: D1Database, { dark, light, image }: Design): Promise<void> {
  const plain = dark === PLAIN.dark && light === PLAIN.light && image === null;
  await (
    plain
      ? db.prepare("DELETE FROM qr_design")
      : db
          .prepare(
            `INSERT INTO qr_design (id, dark, light, image) VALUES (1, ?1, ?2, ?3)
             ON CONFLICT DO UPDATE SET dark = excluded.dark, light = excluded.light, image = excluded.image`,
          )
          .bind(dark, light, image)
  ).run();
}
