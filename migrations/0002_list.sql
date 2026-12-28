-- One index for each order of the list of links, so a page of it does not read every link.
-- They do not change what older versions of Ginnel do with this database.
CREATE INDEX links_newest ON links (state, created_at DESC, id);
CREATE INDEX links_changed ON links (state, changed_at DESC, id);
CREATE INDEX links_by_name ON links (state, name);

UPDATE settings SET value = '2' WHERE key = 'schema';
