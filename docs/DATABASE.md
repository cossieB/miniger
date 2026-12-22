# Database

Miniger stores everything about the library in one SQLite file, `mngr.db`, in the app data directory (see [Architecture](ARCHITECTURE.md#files-on-disk)). The file is created and migrated by `tauri-plugin-sql` when the app starts (`plugins.sql.preload` in `tauri.conf.json` and the migration list in `main.rs`). It is queried from TypeScript with [Kysely](https://kysely.dev/).

## Entity relationships

```mermaid
erDiagram
    profile ||--o{ film : "contains"
    profile ||--o{ auto_playlist : "owns"
    studio  |o--o{ film : "released"
    film    ||--o{ film_tag : "tagged"
    film    ||--o{ actor_film : "cast"
    actor   ||--o{ actor_film : "appears in"
    film    ||--o| film_progress : "stopped at"
    app_setting {
        text key PK
        text value
    }
```

Profiles scope **films, tags and auto playlists**. Actors and studios are shared by all profiles; the UI shows the ones used by the active profile (plus ones not used anywhere yet).

## Tables

Source of truth: the files in `src-tauri/src/migrations/` (`001_initial.sql`, then `002_film_progress.sql`).

### `film`

| Column | Type | Notes |
|---|---|---|
| `film_id` | INTEGER PK | Also the base name of the film's thumbnail and poster files |
| `path` | TEXT, unique, not null | Absolute path to the video. Unique across **all** profiles |
| `title` | TEXT, not null | Initially the file name without extension |
| `studio_id` | INTEGER | FK to `studio`, `ON DELETE SET NULL` |
| `profile_id` | INTEGER | FK to `profile`, `ON DELETE CASCADE` |
| `release_date` | DATETIME | Free text date, normally `YYYY-MM-DD` |
| `date_added` | DATETIME, default `CURRENT_TIMESTAMP` | UTC |
| `metadata` | TEXT (JSON) | ffprobe output, see below. `NULL` until the film has been probed |
| `tmdb_id` | INTEGER, unique | Set by TMDB tagging |
| `rating` | INTEGER | `CHECK (rating BETWEEN 1 AND 5)`; `NULL` means unrated |

`metadata` holds this shape (numbers, not strings, once stored):

```json
{
  "streams": [
    { "codec_name": "h264", "codec_type": "video", "width": 1920, "height": 1080 },
    { "codec_name": "aac",  "codec_type": "audio", "width": null, "height": null }
  ],
  "format": { "duration": 7241.5, "size": 2147483648, "bit_rate": 2372000 }
}
```

Filters read it with `json_extract` and `json_each` (see `conditions()` in `filmsRepository.ts`). `duration` is in seconds and `size` in bytes; the UI filters convert to minutes and megabytes.

### `actor`

`actor_id` PK, `name` (required), `dob`, `nationality`, `gender`, `image`, `tmdb_id` (unique), `created_at`. The photo, if any, is `images/actors/<actor_id>.webp`; the `image` column is metadata for the UI form.

### `studio`

`studio_id` PK, `name`, `website`.

### `profile`

`profile_id` PK, `name` (unique, case-insensitive), `icon` (a lucide icon name, default `film`), `sort_order`, `created_at`. A profile named **Movies** with id 1 is inserted by the migration.

### `app_setting`

Key/value text pairs, in the database rather than a file so every window sees the same values.

- `active_profile_id`: the profile that is open.
- `setting.<name>`: the options in the Settings window, each stored as JSON. They are read and validated in `src/repositories/settingsRepository.ts`: a missing, damaged or out-of-range value falls back to its default. Besides the options shown in the window it holds `duplicateThreshold`, the strictness last used on the duplicates page.

### `actor_film` and `film_tag`

Join tables. `actor_film(actor_id, film_id)` and `film_tag(film_id, tag)` have composite primary keys and `ON DELETE CASCADE` on the film (and actor). Tags are plain strings, not a separate entity; a tag "exists" while at least one film has it.

### `auto_playlist`

Saved searches. `playlist_id` PK, `profile_id` (cascade), `name`, `criteria` (JSON-encoded `FilmFilters`, for example `{"minRating":5}`). Evaluated on demand; no film ids are stored.

### `film_progress`

Where a film was last stopped, so playing it again carries on from there. `film_id` is the primary key (one row per film, `ON DELETE CASCADE`), `position` is in seconds, `duration` is the length of the file when the position was saved, and `updated_at` says when. It is a table of its own, and not columns on `film`, so that saving a position every ten seconds while a film plays doesn't touch the rows the grid and table are built from, or make them reload. Written with a single upsert and no transaction (`src/repositories/progressRepository.ts`).

A row exists only for a film that is part-way through: a position under five seconds, or within the last ten seconds or 5%, is not kept (the row is deleted), and neither is one for a film that isn't in the library. A position is ignored when `duration` no longer matches the file, which happens when it is replaced or converted. The rules are in `src/features/media/utils/resume.ts`.

### Defaults inserted by the migration

- Profile `Movies` (id 1) and `app_setting('active_profile_id', '1')`
- Two auto playlists per profile: **Recently added** (`{"addedWithinDays":30}`) and **Masterpieces** (`{"minRating":5}`)
- Trigger `profile_default_playlists`: every new profile gets the same two playlists

### Indexes

| Index | Purpose |
|---|---|
| `idx_film_title_lower` on `LOWER(title)` | Default ordering of the library |
| `idx_actor_film_film_actor` on `(film_id, actor_id)` | Aggregating a film's actors |
| `idx_film_tag_tag_film` on `(tag, film_id)` | Finding films by tag |
| `idx_film_studio_id`, `idx_film_profile_id` | Joins and per-profile listing |

### Deletion behaviour

| Deleting... | Effect |
|---|---|
| a profile | Its films are deleted, and through them their tags and cast links. Its auto playlists are deleted. Files on disk are untouched. The app removes the films' thumbnails and posters itself. |
| a film | Tag and cast links are deleted. Thumbnail and poster files are removed by the app (`deleteFilmImages`) |
| a studio | Films keep existing; their `studio_id` becomes `NULL` |
| an actor | Cast links are deleted; the actor's photo is removed by the app |

These cascades only work when foreign keys are enabled. SQLite disables them by default per connection, so `src/kysely/database.ts` runs `PRAGMA foreign_keys=ON` right after it loads the database. (The migration file also contains the pragma, but it cannot be relied on: it only applies to the connection that runs the migration.)

## Migrations

Migrations are SQL files embedded in the binary and listed in `src-tauri/src/setup/db.rs`:

```rust
Migration {
    version: 1,
    description: "create_initial_tables",
    sql: include_str!("../migrations/001_initial.sql"),
    kind: MigrationKind::Up,
}
```

`tauri-plugin-sql` applies pending migrations in order on startup and records them in the `_sqlx_migrations` table (which the codegen config excludes).

`002_film_progress.sql` is the first migration added after that schema was merged. `001_initial.sql` is currently a *merged* schema: its header says it combines the earlier initial, profiles, and ratings/playlists migrations, and every statement uses `IF NOT EXISTS`. That is convenient for fresh installs.

### Adding a migration

1. Create `src-tauri/src/migrations/<next number>_<what>.sql`. Prefer additive changes (`ALTER TABLE ... ADD COLUMN`, new tables, new indexes).
2. Add a `Migration { version: <next number>, ... }` entry to `get_migrations()`.
3. Rebuild. Migrations run when the app starts, so test against a **copy** of a real database first (copy `mngr.db` into the app data folder of a dev build).
4. Regenerate the TypeScript types (below) and update repositories and `datatypes.ts` as needed.

**Do not edit a migration that has already shipped.** sqlx stores a checksum for every applied migration and refuses to continue if the file changed afterwards. Put schema changes in a new, higher-numbered file instead.

SQLite cannot change a column's type or constraints in place; for those changes create a new table, copy the rows, drop the old table and rename it, all inside one migration.

## TypeScript types (Kysely codegen)

`src/kysely/schema.ts` holds the table interfaces that type every query. It is produced by [`kysely-codegen`](https://github.com/RobinBlomberg/kysely-codegen) using `.kysely-codegenrc.json`:

```json
{ "camelCase": true, "outFile": "./src/kysely/schema.ts", "url": "./mngr.db", "excludePattern": "_sqlx_migrations" }
```

To regenerate, put a migrated database at `./mngr.db` in the repository root (copy it from the app data folder), then run:

```bash
npx kysely-codegen
```

Review the diff afterwards: the file contains a hand-written `Generated<T>` helper and a documented `AutoPlaylist.criteria` field, so check that the output still compiles and that comments you want to keep survived (`npm run check`).

`src/datatypes.ts` derives client-facing types from those interfaces (`TFilm`, `TActor`, ...) by unwrapping `Generated<T>`. `CamelCasePlugin` converts between `snake_case` columns and camelCase properties in both directions, so raw SQL fragments (`sql\`...\``) must still use **snake_case column names**.

## Backups

`DatabaseBackupManager` (`src/repositories/backup.service.ts`) is started from `readSession()` on every launch via `initBackup()`. How many backups are kept and how often one is made are settings.

- A backup is created only if the newest backup is older than the chosen interval (24 hours by default; 0 means on every launch) **and** the live database file was modified after it. No changes means no new backup.
- It uses `VACUUM INTO '<file>'`, which produces a consistent, compacted copy while the app is running.
- Files are named `backups/db_backup_<unix-ms>.db`. Only the newest ones are kept (10 by default); older ones are deleted.
- Failures are logged to the console and never block startup.

To restore, close Miniger, replace `mngr.db` with a chosen backup file renamed to `mngr.db`, and start the app.

## Querying notes

- `filmsQuery` returns tags and actors as JSON **strings** (`JSON_GROUP_ARRAY`), which `routes/Movies.tsx` parses. If you reuse the query elsewhere, parse them too.
- Statements with potentially thousands of ids or paths are chunked at 500.
- Bulk metadata writes use a single `UPDATE ... FROM (VALUES ...)` per chunk rather than a temporary table. A temporary table lives on one connection of the plugin's pool, and a failure between create and drop used to break later runs.
- `INSERT ... ON CONFLICT(path) DO NOTHING ... RETURNING` is how new files are added: the returned rows are exactly the files that were new, and are what gets probed for metadata.
- SQLite ids can be reused after deletion. Anything keyed by id outside the database (the image files) must be deleted with the row.
