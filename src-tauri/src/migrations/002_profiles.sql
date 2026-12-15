-- Profiles let the user keep separate libraries (movies, TV shows, anime, ...)
-- inside one database. Actors, studios and tags stay shared between profiles;
-- only films belong to a profile.

CREATE TABLE IF NOT EXISTS profile (
    profile_id INTEGER NOT NULL PRIMARY KEY,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    icon TEXT NOT NULL DEFAULT 'film',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Small key/value table. Holds the active profile so that every window
-- (main, settings, thumbnails, ...) agrees on it and it survives restarts.
CREATE TABLE IF NOT EXISTS app_setting (
    key TEXT NOT NULL PRIMARY KEY,
    value TEXT NOT NULL
);

-- Everything that already exists becomes part of the first profile.
INSERT OR IGNORE INTO profile (profile_id, name, icon, sort_order) VALUES (1, 'Movies', 'film', 0);
INSERT OR IGNORE INTO app_setting (key, value) VALUES ('active_profile_id', '1');

-- SQLite only allows ADD COLUMN ... REFERENCES when the default is NULL, so the
-- column is nullable at the schema level. The app always sets it, and the
-- UPDATE below backfills every existing row.
ALTER TABLE film ADD COLUMN profile_id INTEGER REFERENCES profile(profile_id) ON DELETE CASCADE;
UPDATE film SET profile_id = 1 WHERE profile_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_film_profile_id ON film(profile_id);
