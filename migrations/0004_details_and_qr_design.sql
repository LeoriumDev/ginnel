-- More numbers for each link and day, only for owners who turn them on. "counts" is one JSON object, for example
-- {"hour:14":3,"system:ios":2,"browser:safari":2,"site:youtube.com":1}: hours are 00 to 23 in the owner's time zone,
-- the rest is up to 60 of a-z, 0-9, "." and "-", or "?" for anything else. "site:" without a name is a visit that
-- names no site. Each number stands alone, because a row per combination would often describe a single visit.
CREATE TABLE details (
  link_id TEXT NOT NULL REFERENCES links (id) ON DELETE RESTRICT,
  day     TEXT NOT NULL CHECK (day GLOB '????-??-??'),
  counts  TEXT NOT NULL CHECK (json_valid(counts) AND json_type(counts) = 'object'),
  PRIMARY KEY (link_id, day)
) STRICT, WITHOUT ROWID;

-- How the QR codes of all links look. No row means black on white without an image; there is never a second row.
CREATE TABLE qr_design (
  id    INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  -- The squares and the background, as #rrggbb in small letters.
  dark  TEXT NOT NULL CHECK (length(dark) = 7 AND dark GLOB '#*' AND substr(dark, 2) NOT GLOB '*[^0-9a-f]*'),
  light TEXT NOT NULL CHECK (length(light) = 7 AND light GLOB '#*' AND substr(light, 2) NOT GLOB '*[^0-9a-f]*'),
  -- A PNG as base64 without "data:" in front, or NULL. At most 67,000 bytes, which are 89,336 letters: a restore
  -- writes the row in one statement, and D1 allows 100,000 bytes for that.
  image TEXT CHECK (length(image) BETWEEN 1 AND 89336 AND image NOT GLOB '*[^A-Za-z0-9+/=]*')
) STRICT;

-- Whether details are counted, and the language of the admin page. An update alone turns nothing on.
INSERT INTO settings (key, value) VALUES ('details', 'off'), ('language', 'auto') ON CONFLICT DO NOTHING;

UPDATE settings SET value = '4' WHERE key = 'schema';
