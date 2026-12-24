# Frontend (SolidJS)

The frontend is a Vite + SolidJS + TypeScript app in `src/`. It runs inside Tauri webviews, never in a plain browser: almost every feature needs `invoke()`, the SQL plugin or the file system plugin.

The alias `~` points at `src/` (`vite.config.ts`, `tsconfig.json`). Use `~/features/...` instead of long relative paths.

## Layers

```
routes/ and layouts/   UI composition: pages, windows, panels
        │
features/<domain>/     api.ts (queries + actions), components/, hooks/, utils/
        │
repositories/          Kysely queries; the only place SQL is written
        │
kysely/database.ts     Kysely instance → tauri-plugin-sql → SQLite
```

Rules of thumb:

- **Components do not build SQL.** They call a query or action from a feature's `api.ts`, which calls a repository.
- **`api.ts` files own cache invalidation.** An action lists which query keys to revalidate after it succeeds.
- **Rust is reached with `invoke()`**, either directly from a feature (for example `get_inaccessible` in `features/movies/api.ts`) or from a component handler. Keep new `invoke` calls out of leaf components where practical; wrap them in a feature function.

## Routing

All routes are declared in `src/index.tsx`. Routes nested under `MainWindow` render inside the three-panel layout; the rest are standalone secondary windows (see [Architecture](ARCHITECTURE.md#multi-window-model)).

| Route | Component | Data |
|---|---|---|
| `/` | `Home` | Quick actions: add folder to side panel or library, load playlist or videos |
| `/movies` | `Movies` | `getFilms()` for the active profile |
| `/movies/tags/:tag` | `Movies` | `getFilms({ tags: [tag] })` |
| `/movies/actors/:actor` | `Movies` | `getFilms({ actorIds })` |
| `/movies/actors/:actor/:costar` | `Movies` | `getMoviesByCostars` |
| `/movies/studios/:studio` | `Movies` | `getFilms({ studioId })` |
| `/movies/playlists/:id` | `PlaylistMovies` | Auto playlist criteria applied through `getFilms(criteria)` |
| `/movies/inaccessible` | `Inaccessible` | Films whose file is gone |
| `/movies/duplicates` | `Duplicates` | Thumbnail-based duplicate scan |
| `/movies/search` | `Movies` | Filters decoded from the URL query string |
| `/search` | `Search` | The filter builder; can save the result as an auto playlist |
| `/actors`, `/costars[/:actor]`, `/studios`, `/tags` | tables | Per-profile lists with inline editing |
| `/profiles` | `Profiles` | Create, rename, re-icon, delete profiles |
| `/playlists` | `Playlists` | Manage auto playlists |
| `/play` | `VideoPlayer` | Plays the side panel selection |

Notes:

- `:studio` and `:actor` segments hold either a bare id or `encodeURIComponent(JSON.stringify({ display, id }))` (see `utils/encodeDecode.ts`). Always read them through `getId(param, fallbackPath)`, which redirects to the fallback if the id is not a number.
- `/movies/playlists`, `/movies/actors`, `/movies/studios` and `/movies/tags` redirect to their top-level equivalents.
- Navigation uses the View Transitions API when the webview supports it (`useBeforeLeave` in `MainWindow.tsx`).

## Data layer

### Queries and actions

Reads use `query()` from `@solidjs/router`, writes use `action()`. Components read with `createAsync(() => getX())` and write with `useAction(action)`.

```ts
// reading
const films = createAsync(() => getFilms({ tags: ["drama"] }))

// writing: the action decides what to refresh
export const editFilm = action(async (f, revalidate = [getFilm.keyFor(f.filmId), getFilms.key]) => {
    const film = await filmRepo.updateFilm(f.filmId, rest)
    return json(film, { revalidate })
})
```

Pattern to follow when you add an action:

1. Wrap the repository call in `try/catch`.
2. On success return `json(result, { revalidate: [...keys] })`.
3. On failure call `state.status.error(...)` and `throw json(undefined, { revalidate: [] })`, so the UI shows a message and nothing refetches.
4. Make `revalidate` a defaulted parameter so callers can narrow or widen it.

### Profile-scoped queries

Most library data belongs to a profile. `profileQuery(fn, name)` (`features/profiles/profileQuery.ts`) wraps `query()` so that:

- the function receives the active profile id as its first argument;
- the id is part of the cache key, and reading `state.profile.activeId` inside a reactive scope means **switching profile refetches automatically**;
- `.key` stays the plain name, so `revalidate(getFilms.key)` refreshes every profile's entries.

Use `profileQuery` for anything that lists films, tags, studios used, actors used, playlists or pairings. Use plain `query` for things that are global (all actors for a picker, a single film by id).

Several queries intentionally share a key. `getProfileActors` and `getActors` are both named `'actors'`, so one `revalidate(getActors.key)` refreshes both the picker and the page.

### Repositories

`src/repositories/` contains the SQL:

| File | Contents |
|---|---|
| `filmsRepository.ts` | `filmsQuery` (base select with studio, tags and actors as JSON), `findFilms(filters)`, add, update, delete, move to profile, rating, co-star lookup |
| `actorsRepository.ts` | Actors, actors in a profile with counts, pairings, create/update/delete |
| `studioRepository.ts`, `tagRepository.ts` | Studios and tags |
| `profileRepository.ts` | Profiles and the `active_profile_id` setting |
| `playlistRepository.ts` | Auto playlists (saved searches) |
| `backup.service.ts`, `backupDb.ts` | Database backup manager (see [Database](DATABASE.md#backups)) |

Conventions: statements that take a list of ids or paths are **chunked at 500** to stay under SQLite's bound-parameter limit; multi-table writes run in `db.transaction()`; table and column names are camelCased by Kysely's `CamelCasePlugin`.

### Film filters

`FilmFilters` (in `filmsRepository.ts`) is the single description of a search. It is used by:

- the `/search` page, which serialises it to the URL with `encodeFilmFilters` / `decodeFilmFilters` (`features/movies/utils/searchParamsUtils.ts`);
- auto playlists, which store it as JSON in `auto_playlist.criteria`;
- routes such as `/movies/tags/:tag`, which build a small filter in code.

| Filter | Meaning |
|---|---|
| `match: "all" \| "any"` | A film must satisfy every criterion (default) or at least one |
| `tags`, `tagMatch` | Tag names; all of them (default) or any |
| `actorIds` | The film must include **all** listed actors |
| `studioId` | Studio |
| `afterDate`, `beforeDate` | Release date range |
| `addedAfter`, `addedBefore` | Date-added range, compared as local days |
| `addedWithinDays` | Added in the last N days |
| `minRating`, `maxRating` | 1 to 5 |
| `minDuration`, `maxDuration` | Minutes (read from the stored ffprobe metadata) |
| `minSize`, `maxSize` | Megabytes (from metadata) |
| `resolution` | `"720"`, `"1080"` or `"2160"`; matches if width **or** height reaches the threshold, so cropped widescreen files still count |
| `videoCodec`, `audioCodec` | Codec name, case-insensitive |
| `extension` | File extension, with or without the dot |
| `profileId` | Added by `getFilms` automatically; not part of the URL |

Metadata-based filters only match films that have been probed. Films without metadata are never returned for duration, size, resolution or codec criteria.

## State

Global UI state is a set of Solid stores re-exported as one object, `state`, from `src/state/index.ts`. Remember each webview has its own copy.

| Store | Holds |
|---|---|
| `state.profile` | `list`, `activeId`, `loaded`, `active()`, `fallbackId()` |
| `state.sidePanel` | The play queue shown on the right: `list`, multi-selection by index, `push`, `insertAt`, `shuffle`, `setFiles`, drag-over tracking, `width` |
| `state.status` | Notifications and the busy indicator (also fed by `status` events from Rust and other windows, see [Architecture](ARCHITECTURE.md#status-messages)): `progress()`, `info()`, `warn()`, `error()`, `clear()`, dismissal. Info toasts fade after 6 seconds, warnings and errors stay until dismissed. Capped at 50 items; a repeated message moves to the top instead of stacking. |
| `state.dialog` | Which modal is open (`actor`, `studio`, `film`, `tagFilm`, `tagActor`) and its data |
| `state.tree`, `state.mainPanel`, `state.windowDimensions` | Panel widths. The main panel width is derived: window width minus tree minus side panel. |
| `state.miniplayer` | The small floating player (`video`, `height`) |
| `preferences` (`state/preferences.ts`, not part of `state`) | The settings as the main window last read them, for code that needs one synchronously (the double-click action). `applySettings()` fills it at startup and on the `settings-changed` event, and also sets the toast duration. It has no database import, so it is safe to use anywhere |
| `state.settings` | Toggles such as `showThumbnail`. The options of the Settings window are not here: they live in the database (see `app_setting` in [Database](DATABASE.md)) and each place that needs one reads it when it needs it |

Two module-level signals sit outside `state`, in `features/movies/contexts/MovieDataContext.tsx`: `movieGridSort` (current sort criteria, persisted in the session) and `appliedFilters` (facet selections: studios, codecs, tags, actors). `appliedFilters` is reset when the profile changes, because its choices belong to the previous library.

### Side panel details

`selections.all` is a set of **indices** into `list`. Anything that replaces or reorders the list must call `selections.reset()` first, otherwise the next Delete would remove whichever rows moved into those slots. The existing methods (`setFiles`, `insertAt`, `shuffle`, `clear`) already do this; follow the same pattern when adding new ones.

## The library view

`routes/Movies.tsx` takes a `fetcher` and renders the result either as a virtualised grid or a table, depending on `activeView()`:

1. The fetcher result's `tags`, `actors` and `metadata` JSON strings are parsed into objects.
2. `MovieDataProvider` applies sorting (`utils/sort.ts`), then faceted filtering (`utils/faceting.ts`), then the quick title search, and exposes `data()` and `facets()` through context.
3. `MovieGrid` (TanStack Virtual) or `MoviesTable` (TanStack Table + Virtual) render the rows. Both use `MoviesContextMenu`. The grid's poster size and its title and rating lines, and the table's hidden columns, come from `preferences` (see Settings).

The context menu (`MoviesContextMenu.tsx`, also used by the side panel, where some items are hidden) offers: Play, Add To Playlist (side panel), Add To Database (for files not yet in the library), Play In Miniplayer, Open With Default Player, Rate, More From Genre / Actor / Studio, Show In Explorer, Edit, Autotag (TMDB; opens the API key window if no key is stored), Edit Actor, Move To Profile, Move (every selected file to another folder via `move_file`, one at a time in `utils/moveFilms.ts`; a file whose database update then fails is moved back, and one failure doesn't stop the rest; side panel entries follow the new paths, and `move_file` copies then deletes when the folder is on another drive), Remove From Database, and Move to Trash (`recycle`; only the files that were actually trashed are removed from the database).

Sorting keys: `title`, `rating`, `releaseDate`, `path`, `studioName`, `dateAdded`, `duration`, `size`, `bit_rate`. The last three come from metadata.

## Persistence from the UI

| File | Written | Read | Shape |
|---|---|---|---|
| `session.json` | `tauri://close-requested` in `events/mainWindow.ts` | `readSession()` on the splash route | Validated with Zod (`utils/session.ts`): `location` (must start with `/movies`, `/actors`, `/studios`, `/tags` or `/play`), `view` (`grid` or `table`), `sort`, `actorsSort` (the actors table), `list` (side panel entries), `treeWidth` and `sidePanelWidth` as fractions of window width, `miniplayerHeight` as a fraction of window height (optional) |
| `watch.json` | Settings window | `useWatchJson()` in the main layout | `[{ path, scanOnStart, profileId? }]`; entries without a `profileId` belong to the first profile |

Every field in `SessionSchema` has a `.catch(default)`, so a corrupt or outdated `session.json` degrades to defaults instead of blocking startup. If you add a field, give it a default and a catch.

## Profiles

A profile is a row in `profile` and a foreign key on `film` and `auto_playlist`. Actors and studios are shared.

- `loadProfiles()` is idempotent and must run before any profile-scoped query in a window. It creates a "Movies" profile if none exists and restores the active one from `app_setting`.
- `switchProfile(id)` updates the store (which refetches profile queries), clears facet filters, then persists the choice.
- `removeProfile` first switches away if the profile is active, then deletes the profile (cascading to its films, tags and cast links) and removes those films' thumbnails and posters. Files on disk are never touched. The last profile cannot be deleted.

## TMDB integration

`features/tmdb/api.ts` is a typed client (`TMDBClient`) with `search`, `detail` and `getCredits`. Responses are parsed with Zod and a parse failure is logged and returned as `null` or `[]` rather than thrown. `getCredits` returns people from the acting department, in billing order, up to a limit (five by default; the *Cast to import* setting).

The database side of accepting a match is in `features/tmdb/saveMatch.ts` (`saveFilmMatch`, `saveActorMatch`), so it can be tested against a real database. A film is saved in one transaction: either all of it or none. Network work (poster and actor photos) happens afterwards in the dialogs. What it replaces depends on the *Overwrite existing details* setting:

| | Overwrite on (default) | Overwrite off |
|---|---|---|
| Title | replaced | replaced only if the film isn't linked to TMDB yet (it is still the file name) |
| Release date | replaced when TMDB has one | filled only if empty |
| TMDB id | replaced | set only if empty |
| Cast | replaced, when TMDB lists any | imported only if the film has none |
| Tags (genres) | replaced, when TMDB lists any | added only if the film has none |
| Poster | replaced | downloaded only if missing |
| Actor name, gender, birthday | replaced (a gender TMDB doesn't know is kept) | filled only if empty; the name only while the actor isn't linked |
| Actor photos | downloaded only if missing | downloaded only if missing (for an actor tagged on its own, replaced when overwriting) |

In both modes something TMDB has nothing for never erases what is there.

The API key is a v4 read access token sent as a Bearer header. It is stored through the `set_password` command (OS credential store), read back with `get_password`, and managed in the TMDB window. The webview talks to `api.themoviedb.org` directly, which the CSP allows. Posters and actor photos are downloaded, converted to WebP in a canvas (`utils/saveImg.ts`, quality 0.8) and written to `images/posters` or `images/actors`.

## Styling

Tailwind (core utilities) plus CSS modules (`*.module.css`) next to their components. Global tokens and resets are in `src/styles/` (`index.css`, `inputs.css`, `reset.css`, `utilities.css`). Colour variables such as `--danger-500` are defined in `index.css`.

## Frontend tests

Vitest, run with `npm test`. Repository tests build an in-memory SQLite database from the app's SQL schema and swap it in for `~/kysely/database` with `vi.mock`, so queries are tested against real SQLite. See [Development: testing](DEVELOPMENT.md#testing).

## Editing table cells

The editable cells (`TextCell`, `SelectCell`, `TagsCell`) share one piece of state, in `components/tables/editing.ts`: the id of the cell being edited (`cell.id`, row and column). It is not kept inside each cell because the table builds all its cells again after a save, and a cell that has just been tabbed into must still be in edit mode when that happens. The new cell finds out from the id and focuses itself. `createCellEditing(id).stop()` only ends the editing of its own id, and does nothing at all once its cell has been removed (the browser blurs a removed input, and the old cell would otherwise end the editing of the new one).

- **Tab / Shift + Tab** saves the cell and edits the next / previous editable cell in reading order, continuing on the next row at the end of a row. It skips hidden columns, and cells that can't be edited with a keyboard (cast and rating, whose editors are a popover and a click widget). In the last cell it just ends the editing.
- A cell reached with Tab takes keyboard input at once (a select is focused, not opened), and a select edited that way stays in edit mode after an arrow key changes it.
- Editable cells mark their element with `data-editable-cell="<cell id>"`; `neighbourCell()` finds the next one in the DOM of the same table. A row that isn't drawn yet (the table is virtualised) can't be tabbed into.

## Remembering where a film was stopped

`createPlaybackMemory(filmId)` (`features/media/hooks/usePlaybackMemory.ts`) is used by both players, the full player (`CustomVideo`) and the `Miniplayer`. It returns handlers for the `<video>`'s events. The film is passed as a function, and is `undefined` for a file that isn't in the library, which is never remembered. Films opened in an external player can't be followed.

- **Restoring** happens on the first `canplay` of a film, before it starts: the saved position is looked up (already asked for when the film was chosen), checked with `resumeAt()`, and the video is moved there with a toast "Resuming at 12:34". The players wait for it before calling `play()`.
- **Saving** is every ten seconds of playing, on pause, when another film is chosen, when the player is closed or unmounted, and when the window is closing (`flushPlaybackMemory()` in the close handler of `events/mainWindow.ts`).
- A film is only followed once its saved position has been put back, and not while the video is seeking. Without that, the start of the video that `timeupdate` reports before the move would be saved over the position it was about to resume from.
- Reaching the end deletes the position and stops following the film until it is played again.
- The *Remember where you stopped* setting (`rememberPlaybackPosition`) is read each time, so it takes effect at once. Turned off, nothing is looked up, saved or deleted, and what is already saved is kept.
- The miniplayer used to start with the `autoplay` attribute; it now starts itself on the first `canplay` of each video, so that it can go to the saved position first. It doesn't start again after the person seeks.
- *Reset Playback Position* in the context menu deletes the position of the selected films.
- *Clear* under *Settings → Playback* deletes every position in every profile (`clearAllProgress()`), then sends `progress-cleared` to the main window. That calls `forgetPlaybackMemory()`, so a paused film doesn't write its old position back, and reloads `progressByFilm`. A film that is still playing is saved again as it goes on.
