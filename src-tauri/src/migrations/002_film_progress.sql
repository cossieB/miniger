-- Where each film was last stopped, so that playing it again can carry on from there.
-- Kept apart from film so that saving a position every few seconds doesn't touch the rows the
-- grid and table are built from. A row goes when its film does.
CREATE TABLE IF NOT EXISTS film_progress (
    film_id INTEGER NOT NULL PRIMARY KEY,
    -- seconds into the film
    position REAL NOT NULL,
    -- the length of the file when the position was saved: if the file is replaced, it no longer applies
    duration REAL NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (film_id) REFERENCES film(film_id) ON DELETE CASCADE
);
