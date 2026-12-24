-- Ginnel's tables.
--
-- "changes" is the history and the only table the code writes links through. One new row there is one
-- change to one link, and the triggers below copy it into "links" and "names". So a link cannot
-- change without leaving a history row, whoever writes the SQL.
--
-- Rules sit in triggers instead of CHECK where they may grow later: SQLite can replace a trigger,
-- but changing a CHECK means rebuilding the table, which would also drop its triggers.

CREATE TABLE changes (
  link_id     TEXT    NOT NULL,
  version     INTEGER NOT NULL CHECK (version >= 1),
  id          TEXT    NOT NULL UNIQUE,
  -- The change this one was based on. Random, so an old form cannot match after a restore,
  -- which a plain version number could.
  previous_id TEXT,
  name        TEXT    NOT NULL,
  url         TEXT    NOT NULL,
  note        TEXT    NOT NULL CHECK (length(note) <= 1000),
  state       TEXT    NOT NULL,
  -- Which "?..." values of a visitor reach the destination: 'utm' or 'all'.
  pass        TEXT    NOT NULL,
  changed_by  TEXT    NOT NULL CHECK (length(changed_by) > 0),
  changed_at  TEXT    NOT NULL,
  PRIMARY KEY (link_id, version)
) STRICT, WITHOUT ROWID;

-- The latest change of every link, for fast reading.
CREATE TABLE links (
  id         TEXT    NOT NULL PRIMARY KEY,
  version    INTEGER NOT NULL,
  change_id  TEXT    NOT NULL,
  name       TEXT    NOT NULL,
  url        TEXT    NOT NULL CHECK (length(url) BETWEEN 8 AND 4096),
  note       TEXT    NOT NULL,
  state      TEXT    NOT NULL,
  pass       TEXT    NOT NULL,
  created_at TEXT    NOT NULL,
  changed_at TEXT    NOT NULL
) STRICT, WITHOUT ROWID;

-- Every name a link ever had. Rows are never removed, so a printed name cannot end up elsewhere.
CREATE TABLE names (
  name    TEXT NOT NULL PRIMARY KEY
          CHECK (length(name) BETWEEN 1 AND 100 AND name NOT GLOB '*[^a-z0-9/-]*'),
  link_id TEXT NOT NULL REFERENCES links (id) ON DELETE RESTRICT
) STRICT, WITHOUT ROWID;
CREATE INDEX names_by_link ON names (link_id);

-- Labels the owner made for "?tag=". Unknown tags are counted together, so strangers cannot store text.
CREATE TABLE sources (
  name TEXT NOT NULL PRIMARY KEY
       CHECK (length(name) BETWEEN 1 AND 32 AND name NOT GLOB '*[^a-z0-9-]*')
) STRICT, WITHOUT ROWID;

-- One counter per day and combination. There is no row per visit.
CREATE TABLE clicks (
  link_id TEXT    NOT NULL REFERENCES links (id) ON DELETE RESTRICT,
  day     TEXT    NOT NULL CHECK (day GLOB '????-??-??'),
  name    TEXT    NOT NULL,
  via     TEXT    NOT NULL,
  kind    TEXT    NOT NULL,
  source  TEXT    NOT NULL,
  country TEXT    NOT NULL,
  device  TEXT    NOT NULL,
  count   INTEGER NOT NULL CHECK (count > 0),
  PRIMARY KEY (link_id, day, name, via, kind, source, country, device)
) STRICT, WITHOUT ROWID;

-- Estimated requests per UTC day, to warn before the free plan's daily limit.
CREATE TABLE requests (
  day   TEXT    NOT NULL PRIMARY KEY,
  count INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE settings (
  key   TEXT NOT NULL PRIMARY KEY,
  value TEXT NOT NULL
) STRICT, WITHOUT ROWID;

INSERT INTO settings (key, value) VALUES ('schema', '1'), ('statistics', 'basic'), ('time_zone', 'UTC'),
  ('random_length', '6'), ('plan', 'free');

-- RAISE is used instead of relying on unique keys and CHECK alone: "INSERT OR REPLACE" and
-- "INSERT OR IGNORE" can silence those, but not RAISE.
CREATE TRIGGER changes_check BEFORE INSERT ON changes
BEGIN
  SELECT RAISE(ABORT, 'ginnel:repeated')
    WHERE EXISTS (SELECT 1 FROM changes WHERE id = NEW.id);
  SELECT RAISE(ABORT, 'ginnel:id')
    -- In three short steps, because D1 allows patterns of at most 50 characters.
    WHERE EXISTS (SELECT 1 FROM (SELECT NEW.id AS value UNION ALL SELECT NEW.link_id)
      WHERE value NOT GLOB '????????-????-????-????-????????????'
         OR value GLOB '*[^0-9a-f-]*'
         OR length(replace(value, '-', '')) <> 32);
  SELECT RAISE(ABORT, 'ginnel:date')
    WHERE strftime('%Y-%m-%dT%H:%M:%fZ', NEW.changed_at) IS NOT NEW.changed_at;
  SELECT RAISE(ABORT, 'ginnel:state')
    WHERE NEW.state NOT IN ('active', 'deleted', 'blocked');
  SELECT RAISE(ABORT, 'ginnel:pass')
    WHERE NEW.pass NOT IN ('utm', 'all');
  SELECT RAISE(ABORT, 'ginnel:name')
    WHERE length(NEW.name) NOT BETWEEN 1 AND 100 OR NEW.name GLOB '*[^a-z0-9/-]*'
       OR '/' || NEW.name || '/' GLOB '*-/*' OR '/' || NEW.name || '/' GLOB '*/[/-]*'
       -- Belongs to the system; see src/links/name.ts.
       OR NEW.name || '/' GLOB 'q/*' OR NEW.name || '/' GLOB 'cdn-cgi/*';
  SELECT RAISE(ABORT, 'ginnel:url')
    WHERE length(NEW.url) > 4096 OR NOT (NEW.url GLOB 'http://?*' OR NEW.url GLOB 'https://?*')
       -- A saved address is plain ASCII. A line break in it could not be sent as a redirect.
       OR NEW.url GLOB '*[^!-~]*';
  -- Repeats the CHECKs above, because a pragma can turn those off.
  -- The functions above stop reading at a zero byte, so nothing may follow one.
  SELECT RAISE(ABORT, 'ginnel:value')
    WHERE instr(NEW.id || NEW.link_id || NEW.name || NEW.url, char(0)) > 0
       OR NEW.version < 1 OR length(NEW.note) > 1000 OR NEW.changed_by = '';
  SELECT RAISE(ABORT, 'ginnel:stale')
    WHERE NEW.version = 1
      AND (NEW.previous_id IS NOT NULL OR EXISTS (SELECT 1 FROM links WHERE id = NEW.link_id));
  SELECT RAISE(ABORT, 'ginnel:stale')
    WHERE NEW.version > 1
      AND NOT EXISTS (SELECT 1 FROM links
                      WHERE id = NEW.link_id AND version = NEW.version - 1 AND change_id = NEW.previous_id);
  SELECT RAISE(ABORT, 'ginnel:taken')
    WHERE EXISTS (SELECT 1 FROM names WHERE name = NEW.name AND link_id <> NEW.link_id);
END;

CREATE TRIGGER changes_apply_first AFTER INSERT ON changes WHEN NEW.version = 1
BEGIN
  INSERT INTO links (id, version, change_id, name, url, note, state, pass, created_at, changed_at)
    VALUES (NEW.link_id, 1, NEW.id, NEW.name, NEW.url, NEW.note, NEW.state, NEW.pass, NEW.changed_at, NEW.changed_at);
  INSERT INTO names (name, link_id) VALUES (NEW.name, NEW.link_id);
END;

CREATE TRIGGER changes_apply_next AFTER INSERT ON changes WHEN NEW.version > 1
BEGIN
  UPDATE links SET version = NEW.version, change_id = NEW.id, name = NEW.name, url = NEW.url,
                   note = NEW.note, state = NEW.state, pass = NEW.pass,
                   changed_at = NEW.changed_at
    WHERE id = NEW.link_id;
  INSERT INTO names (name, link_id) SELECT NEW.name, NEW.link_id
    WHERE NOT EXISTS (SELECT 1 FROM names WHERE name = NEW.name);
END;

CREATE TRIGGER changes_keep_update BEFORE UPDATE ON changes
BEGIN SELECT RAISE(ABORT, 'ginnel:history is permanent'); END;
CREATE TRIGGER changes_keep_delete BEFORE DELETE ON changes
BEGIN SELECT RAISE(ABORT, 'ginnel:history is permanent'); END;

-- "links" accepts only a copy of a row that is already in "changes".
CREATE TRIGGER links_check_insert BEFORE INSERT ON links
BEGIN
  SELECT RAISE(ABORT, 'ginnel:write to changes instead')
    WHERE EXISTS (SELECT 1 FROM links WHERE id = NEW.id)
       OR NOT EXISTS (SELECT 1 FROM changes c
                      WHERE c.link_id = NEW.id AND c.version = NEW.version AND NEW.version = 1
                        AND c.id = NEW.change_id AND c.name = NEW.name AND c.url = NEW.url
                        AND c.note = NEW.note AND c.state = NEW.state AND c.pass = NEW.pass);
END;
CREATE TRIGGER links_check_update BEFORE UPDATE ON links
BEGIN
  SELECT RAISE(ABORT, 'ginnel:write to changes instead')
    WHERE NEW.id <> OLD.id OR NEW.created_at <> OLD.created_at OR NEW.version <> OLD.version + 1
       OR NOT EXISTS (SELECT 1 FROM changes c
                      WHERE c.link_id = NEW.id AND c.version = NEW.version
                        AND c.id = NEW.change_id AND c.name = NEW.name AND c.url = NEW.url
                        AND c.note = NEW.note AND c.state = NEW.state AND c.pass = NEW.pass);
END;
CREATE TRIGGER links_keep BEFORE DELETE ON links
BEGIN SELECT RAISE(ABORT, 'ginnel:links are permanent'); END;

CREATE TRIGGER names_check_insert BEFORE INSERT ON names
BEGIN
  SELECT RAISE(ABORT, 'ginnel:taken') WHERE EXISTS (SELECT 1 FROM names WHERE name = NEW.name);
  SELECT RAISE(ABORT, 'ginnel:write to changes instead')
    WHERE NOT EXISTS (SELECT 1 FROM links WHERE id = NEW.link_id AND name = NEW.name);
END;
CREATE TRIGGER names_keep_update BEFORE UPDATE ON names
BEGIN SELECT RAISE(ABORT, 'ginnel:names are permanent'); END;
CREATE TRIGGER names_keep_delete BEFORE DELETE ON names
BEGIN SELECT RAISE(ABORT, 'ginnel:names are permanent'); END;
