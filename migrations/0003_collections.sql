-- The collection a link is in, like a folder. Not part of "changes", because it does not change where a link leads.
-- Older versions of Ginnel do not know this table and never touch it.
CREATE TABLE collections (
  link_id TEXT NOT NULL PRIMARY KEY REFERENCES links (id) ON DELETE RESTRICT,
  name    TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 50 AND name = trim(name))
) STRICT, WITHOUT ROWID;
CREATE INDEX collections_by_name ON collections (name);

-- Whether search engines may list short links. Written down, so a backup contains it as well.
INSERT INTO settings (key, value) VALUES ('search_engines', 'hide') ON CONFLICT DO NOTHING;

UPDATE settings SET value = '3' WHERE key = 'schema';
