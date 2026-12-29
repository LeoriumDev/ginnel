/** What saving a link needs. Rebuilding a table drops its triggers without any warning. */
export const FOR_LINKS = [
  "table changes",
  "table links",
  "table names",
  "trigger changes_check",
  "trigger changes_apply_first",
  "trigger changes_apply_next",
  "trigger changes_keep_update",
  "trigger changes_keep_delete",
  "trigger links_check_insert",
  "trigger links_check_update",
  "trigger links_keep",
  "trigger names_check_insert",
  "trigger names_keep_update",
  "trigger names_keep_delete",
];
const OTHERS = [
  "table sources",
  "table clicks",
  "table requests",
  "table collections",
  "table details",
  "table qr_design",
];

const present = (parts: readonly string[]): string =>
  `(SELECT count(*) FROM sqlite_master
    WHERE type || ' ' || name IN (${parts.map((part) => `'${part}'`).join(", ")})) = ${parts.length}`;

/** SQL that is true if links can be saved. Without a trigger, a change would be stored but have no effect. */
export const LINKS_COMPLETE = present(FOR_LINKS);

/** SQL that is true if nothing at all is missing. */
export const ALL_COMPLETE = present([...FOR_LINKS, ...OTHERS]);
