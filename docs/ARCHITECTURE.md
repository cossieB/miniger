# Architecture

## Overview

```
┌────────────────────────────── Tauri process ──────────────────────────────┐
│                                                                            │
│  Webview "main"            Webview "settings" / "tmdb" / "thumbs" / ...    │
│  (SolidJS app)             (same bundle, different route, own JS context)  │
│        │                              │                                    │
│        │   invoke() / events          │                                    │
│        ▼                              ▼                                    │
│  ┌───────────────────────────────────────────────┐                         │
│  │ Rust core                                     │                         │
│  │  • commands/*  (files, ffmpeg, playlists…)    │                         │
│  │  • menus, window creation                     │                         │
│  │  • plugins: sql, fs, dialog, opener, shell,   │                         │
│  │    log                                        │                         │
│  └───────┬───────────────────────┬───────────────┘                         │
│          │                       │                                         │
│          ▼                       ▼                                         │
│   SQLite  mngr.db         ffmpeg / ffprobe child processes                 │
│   (via tauri-plugin-sql)  OS trash, keyring, file system                   │
└────────────────────────────────────────────────────────────────────────────┘
```

Two ideas shape the design:

1. **The database is accessed from the frontend, not from Rust.** `tauri-plugin-sql` owns the SQLite connection and runs migrations at startup (declared in Rust). The TypeScript side builds queries with Kysely through `kysely-dialect-tauri`. Rust commands never touch the database; they receive the ids and paths they need as arguments and return plain data.
2. **Rust does the slow or privileged work.** Anything that walks the disk, spawns a process, decodes images or deletes files is a Rust command. This keeps the UI responsive and lets the webview run with a deliberately small permission set (see [Backend: security](BACKEND.md#security-model)).

## Multi-window model

The app is a single bundle that serves several windows. Each window is a separate webview with its **own JavaScript context**, and the window's URL decides which component renders. All routes are declared in `src/index.tsx`.

| Window label | Route | Opened by | Purpose |
|---|---|---|---|
| `main` | `/splash` then everything under `MainWindow` | `tauri.conf.json` | Library, player, side panel |
| `settings` | `/settings` | Menu: App > Settings | Watched folders, scanning rules, playback, startup, notifications, backups and transcoding options. Every change is saved as it is made |
| `convert` | `/convert` | Menu: Tools > Convert Playlist | Convert between playlist formats |
| `drag-drop` | `/dragdrop` | Menu: App > Drop Files | Drop zone for files and folders into the side panel |
| `thumbs` | `/thumbs` | Menu: FFMPEG > Generate Thumbnails | Pick films and generate thumbnails |
| `transcode` | `/transcode` | Menu: FFMPEG > Convert Videos | Re-encode dropped videos to H.264. Every video has its own quality, speed, size and audio options, starting from the settings; one bar sets them for all. Videos are converted one after another |
| `ffmpeg_version` | `/ffmpeg_version` | Menu: FFMPEG > Version / Download | Show versions, download FFmpeg |
| `TMDB` | `/tmdb` | Menu: Tools > The Movie Database | Store the API key, bulk-tag films and actors |

Consequences you need to keep in mind:

- **Global state is per window.** The Solid stores in `src/state/` exist once in each webview. A secondary window that needs library data must load what it needs itself. For example `Settings`, `Thumbnails` and `TMDB` call `loadProfiles()` before querying, because the active profile is read from the database (`app_setting.active_profile_id`) so that every window agrees on it.
- **Windows talk through events.** The main window listens for `update-films`, `status`, `drop_ready`, `files-dropped`, etc. Secondary windows use `emitTo("main", ...)`. See [Events](#events).
- **Opening a modal window disables the main window** (`WindowSettings::disable_main`, default `true`) and re-enables it when the child is destroyed. Opening a window whose label already exists just focuses it.

### Startup sequence

1. `main.rs` builds the Tauri app: registers plugins, runs `setup::create_dirs`, builds the native menu, and stores the shared state objects `ProcessingLock` and `ThumbHashCache`.
2. The main window opens at `/splash`. The `Splash` component calls `readSession()`.
3. `readSession()` loads profiles (and creates the default "Movies" profile if none exist), reads the settings, reads `session.json`, runs the database backup (as often as the settings say), restores the panel sizes and, unless the *restore session* setting is off, the movie and actor sort orders, view mode and side panel contents, then navigates to the last visited location (default `/`).
4. The main layout mounts and calls `useWatchJson()`, which waits one second, then scans every folder in `watch.json` that has `scanOnStart` set and adds new files to the database. Newly added files immediately go through `ffprobe`.
5. On close, the `tauri://close-requested` listener writes `session.json` and then destroys the window.

## Data flow examples

### Adding a folder to the library

```
Home / Settings  ──readDirectories()──►  invoke("load_directory")   (Rust: walk disk, depth and ignore patterns from the settings)
        │
        ▼
addFilesToDatabase action  ──►  filmRepo.addFilms()   INSERT … ON CONFLICT(path) DO NOTHING
        │                                   │
        │                                   └─ returns only the rows that were really inserted
        ▼
updateMetadata(newRows)  ──►  invoke("get_metadata")  (Rust: parallel ffprobe, progress events)
        │
        ▼
UPDATE film SET metadata = … (500 rows per statement)  ──►  revalidate(getFilms.key)
```

A file path is unique across the whole database, so a file already present in another profile is skipped and the user is warned.

### Rendering the library

`getFilms()` is a `profileQuery` (see [Frontend](FRONTEND.md#data-layer)). It runs one SQL statement that joins studio and aggregates tags and actors as JSON, so a film row arrives complete. Filtering by metadata (resolution, codec, duration, size) is done in SQL with SQLite's JSON functions against the `film.metadata` column. Facet counts for the filter panel are computed client-side from the already loaded rows (`features/movies/utils/faceting.ts`).

### Finding duplicates

The frontend sends `{ filmId, path }` pairs to `find_duplicate_movies`. Rust hashes each film's thumbnail (`images/thumbs/<filmId>.webp`), compares hashes pairwise and returns groups. The frontend then enriches each group member with resolution and duration from the stored metadata and ranks the copies. Details in [Backend: duplicate detection](BACKEND.md#duplicate-detection).

## Events

Events cross the Rust/webview and window/window boundaries.

| Event | Sent by | Received by | Payload / meaning |
|---|---|---|---|
| `status` | Rust commands, secondary windows | `main` (and the FFmpeg window) | `{ kind, message }`. See [Status messages](#status-messages). |
| `update-films` | Settings window | `main` | Revalidate the film queries and clear the busy status |
| `settings-changed` | Settings window, after each saved change | `main` | Re-read the settings into `state/preferences.ts` so they apply without a restart (toast duration, double-click action) |
| `ffmpeg_progress` | `download_ffmpeg_if_missing` | `DownloadFfmpeg` window | `{ downloaded, total, isDownloading }` |
| `load_playlist`, `load_videos`, `play_playlist`, `metadata` | Native menu (fallthrough in `handle_menu_event`) | `main` | Menu action with no dedicated window |
| `drop_ready` | `DragDrop` window | `main` | Asks `main` to send the side panel list back |
| `sidepanel-files` | `main` | `drag-drop` | Current side panel list |
| `files-dropped` | `drag-drop` | `main` | The new side panel list |

### Listener lifetime

Tauri removes a window's event listeners automatically when that window is destroyed, so a listener that should live as long as its window needs no cleanup, and handlers like `onCloseRequested(() => unlisten())` are unnecessary. Call the function returned by `listen()` only when the listener's own scope ends **before** the window does, for example a component that can unmount while the window stays open:

```ts
onMount(async () => {
    const unlisten = await getCurrentWindow().listen("some-event", handler)
    onCleanup(unlisten)
})
```

Every window in this app currently has a single page for its whole life, so no manual `unlisten` calls exist. `onMount` listeners in `Convert` rely on window destruction (`Transcode` removes its own when it unmounts). The main window's `tauri://close-requested` listener is deliberate: it saves the session, and having a JS listener on that event is what prevents Tauri from closing the window before the save finishes.

### Status messages

Anything that wants to tell the user something (progress, success, a warning, a failure) sends a `status` event to the main window with an explicit kind. The wording of the message plays no role:

```ts
type StatusEvent = { kind: "progress" | "info" | "warning" | "error", message: string }
```

| Kind | Shown as |
|---|---|
| `progress` | Spinner and text in the status bar until a result arrives |
| `info` | Toast that fades into the notification list after 6 seconds |
| `warning` | Toast that stays until dismissed |
| `error` | Toast that stays until dismissed |

From Rust use `crate::status`: `status::to_main(&app, StatusKind::Progress, "Getting metadata: 40%")` for the main window, or `status::to_all(...)` when another window (such as the FFmpeg window) should see it too. From a secondary window's TypeScript:

```ts
import type { StatusEvent } from "~/events/types"
getCurrentWindow().emitTo("main", "status", { kind: "info", message: "Done" } satisfies StatusEvent)
```

The main window's listener is in `src/events/mainWindow.ts`; it maps each kind to `state.status.progress/info/warn/error`. Code that already runs in the main window calls `state.status.*` directly and does not need the event.

## Files on disk

Everything the app creates lives in the Tauri app data directory. The bundle identifier is `com.miniger.dev`, so on Windows this is `%APPDATA%\com.miniger.dev`. The "Tools > Show data folder" menu item opens it.

| Path (relative to app data) | Created by | Content |
|---|---|---|
| `mngr.db` | `tauri-plugin-sql` | The SQLite database |
| `backups/db_backup_<unix-ms>.db` | `DatabaseBackupManager` | Rolling database backups (10 by default, see Settings) |
| `images/thumbs/<filmId>.webp` | `generate_thumbnails` | Frame grab, at most 1280 px wide |
| `images/posters/<filmId>.webp` | TMDB tagging | Movie poster |
| `images/actors/<actorId>.webp` | Actor form / TMDB | Actor photo |
| `watch.json` | Settings window | Watched folders: `[{ path, scanOnStart, profileId }]` |
| `session.json` | `main` on close | Last location, view, movie and actor sort, side panel, panel widths, miniplayer height |
| `log.txt` | Rust `logger()` and the frontend (the `Move` action in the context menu) | Error log, one entry per line. Written only when a secondary window fails to open or moving a file fails |

Images are named after the **row id** and are deleted together with their row (`utils/deleteImages.ts`). SQLite may reuse ids after a delete, which is why a stale image must never be left behind.

The TMDB API key is not in this folder. It is stored in the operating system's credential store (service `com.mngr`, account `default_user`).

## Design decisions worth knowing

- **Narrow Rust commands instead of broad webview permissions.** `move_file` only moves video files, never overwrites, and refuses renames. `open_in_default_player` writes its own temporary playlist. `fs:allow-write-file` and `fs:allow-remove` are scoped to `$APPDATA/images`/`backups`. If you need new file access, prefer a new command over widening the capability file.
- **Blocking work is kept off the main thread.** Plain `fn` commands run on the main thread in Tauri, so slow commands are `async` and wrap their body in `blocking()` (a `spawn_blocking` wrapper that also turns panics into errors).
- **Offline drives are expected.** `ExistsCache` probes each missing parent folder once instead of once per file, because every probe on an unplugged drive or dead network share can take seconds to time out.
- **Heavy FFmpeg jobs are serialised.** `ProcessingLock` makes thumbnail generation and metadata extraction run one job at a time; inside a job, work is spread over `available_parallelism()` tasks.
