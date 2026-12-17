-- Merged schema for a fresh SQLite database
-- Combines: 001_initial.sql, 002_profiles.sql, 003_ratings_playlists.sql[cite: 1, 2, 3]

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS actor (
    actor_id INTEGER NOT NULL PRIMARY KEY,
    name TEXT NOT NULL,
    dob TEXT,
    nationality TEXT,
    gender TEXT,
    image TEXT,
    tmdb_id INTEGER UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS studio (
    studio_id INTEGER NOT NULL PRIMARY KEY,
    name TEXT NOT NULL,
    website TEXT
);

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

CREATE TABLE IF NOT EXISTS film (
    film_id INTEGER NOT NULL PRIMARY KEY,
    path TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    studio_id INTEGER,
    profile_id INTEGER REFERENCES profile(profile_id) ON DELETE CASCADE,
    release_date DATETIME,
    date_added DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    metadata TEXT,
    tmdb_id INTEGER UNIQUE,
    rating INTEGER CHECK (rating BETWEEN 1 AND 5),

    FOREIGN KEY (studio_id) REFERENCES studio(studio_id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS actor_film (
    actor_id INTEGER NOT NULL,
    film_id INTEGER NOT NULL,

    PRIMARY KEY(actor_id, film_id),
    FOREIGN KEY (actor_id) REFERENCES actor(actor_id) ON DELETE CASCADE,
    FOREIGN KEY (film_id) REFERENCES film(film_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS film_tag (
    film_id INTEGER NOT NULL,
    tag TEXT NOT NULL,

    PRIMARY KEY(film_id, tag),
    FOREIGN KEY (film_id) REFERENCES film(film_id) ON DELETE CASCADE
);

-- Saved searches. criteria is the JSON form of the app's FilmFilters.
CREATE TABLE IF NOT EXISTS auto_playlist (
    playlist_id INTEGER NOT NULL PRIMARY KEY,
    profile_id INTEGER NOT NULL REFERENCES profile(profile_id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    criteria TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_film_title_lower ON film(LOWER(title));
CREATE INDEX IF NOT EXISTS idx_actor_film_film_actor ON actor_film(film_id, actor_id);
CREATE INDEX IF NOT EXISTS idx_film_tag_tag_film ON film_tag(tag, film_id);
CREATE INDEX IF NOT EXISTS idx_film_studio_id ON film(studio_id);
CREATE INDEX IF NOT EXISTS idx_film_profile_id ON film(profile_id);

-- Default profile and active profile setting
INSERT OR IGNORE INTO profile (profile_id, name, icon, sort_order) VALUES (1, 'Movies', 'film', 0);
INSERT OR IGNORE INTO app_setting (key, value) VALUES ('active_profile_id', '1');

-- Default auto playlists for initial profile(s)
INSERT INTO auto_playlist (profile_id, name, criteria)
    SELECT profile_id, 'Recently added', '{"addedWithinDays":30}' FROM profile;
INSERT INTO auto_playlist (profile_id, name, criteria)
    SELECT profile_id, 'Masterpieces', '{"minRating":5}' FROM profile;

-- Default auto playlists for every profile created from now on
CREATE TRIGGER IF NOT EXISTS profile_default_playlists AFTER INSERT ON profile
BEGIN
    INSERT INTO auto_playlist (profile_id, name, criteria) VALUES
        (NEW.profile_id, 'Recently added', '{"addedWithinDays":30}'),
        (NEW.profile_id, 'Masterpieces', '{"minRating":5}');
END;