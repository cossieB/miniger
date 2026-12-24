# Backend (Rust)

The backend lives in `src-tauri/`. The crate is named `miniger` (edition 2024, GPL-3.0-only) and exposes a library (`src/lib.rs`) that `src/main.rs` consumes.

## Module map

| Module | Responsibility |
|---|---|
| `main.rs` | Builds the Tauri app, registers plugins and every command, manages shared state |
| `lib.rs` | Re-exports `commands`, `setup`, `events`, `window`, plus `blocking`, `AppError`, `EXTENSIONS` |
| `commands/` | All `#[tauri::command]` functions, one file per feature |
| `setup/` | `create_dirs` (app data folders), `create_menus` (native menu), `db` (migration list) |
| `window/` | `create_window()` and `WindowSettings` for secondary windows |
| `events/` | `handle_menu_event`: maps menu item ids to windows or frontend events |
| `error.rs` | `AppError`, the common error type |
| `blocking.rs` | `blocking()` helper that runs sync work on a worker thread |
| `extensions.rs` | `EXTENSIONS`: the list of video file extensions the app recognises |
| `logger.rs` | `CrashLogger::unwrap_or_log_fatal()` and the file `logger()` (appends to `log.txt`) |
| `status.rs` | `StatusEvent`, `StatusKind`, `to_main()`, `to_all()`: status bar messages for the frontend |
| `playzer/` | Separate crate for reading and writing playlist files |

## Shared building blocks

### `AppError`

A struct holding one `message: String`, serialisable so it reaches the webview as `{ message }`. It converts from `io::Error`, `fmt::Error` and `String`, and into `String`. The frontend's `errorMessage()` util unwraps it.

Some playlist commands return `Result<_, String>` instead. Both shapes appear on the frontend, which is why `errorMessage()` accepts either.

### `blocking(f)`

```rust
pub async fn blocking<T, F>(f: F) -> Result<T, AppError>
```

Runs `f` with `tauri::async_runtime::spawn_blocking`. Use it for file system access, child processes and downloads. A panic inside `f` is returned as an `AppError` instead of crashing the app. Note the return type: when `f` itself returns a `Result`, you get a nested `Result` and need `.await?` followed by the inner value (see `move_file`).

### `ExistsCache`

`Path::exists` plus a memo of which parent directories exist. Used by `get_inaccessible`, `cleanup_playlist` and the duplicate scanner so that a disconnected drive costs one probe, not one per file.

### Managed state

Registered in `setup` in `main.rs` and injected into commands with `tauri::State`:

| State | Type | Used by |
|---|---|---|
| `ProcessingLock` | `tokio::sync::Mutex<()>` | `generate_thumbnails`, `get_metadata`: only one runs at a time |
| `ThumbHashCache` | `Mutex<HashMap<u32, Cached>>` | `find_duplicate_movies`: in-memory cache of image hashes, lives until the app exits |

### Status events

`status.rs` is how a command reports progress or a result to the user outside its return value.

```rust
use crate::status::{self, StatusKind};

status::to_main(&app, StatusKind::Progress, "Getting metadata: 40%");
status::to_all(&app, StatusKind::Info, "FFmpeg successfully installed.");
```

`StatusKind` is `Progress`, `Info`, `Warning` or `Error` and is serialised as a lowercase string, so the event payload is `{ "kind": "progress", "message": "..." }` on the event named `status`. The frontend decides how to display each kind (see [Architecture: status messages](ARCHITECTURE.md#status-messages)); the message text does not need any special suffix or prefix. Errors that are also returned from the command as `AppError` should usually be shown by the caller, not sent as a status event as well.

### Logging

`tauri-plugin-log` is initialised at `Info` level. Without it every `log::error!` would be dropped silently, so keep it registered. `unwrap_or_log_fatal()` logs and then panics; it is used for things the app cannot run without (for example resolving the app data directory).

## Command reference

All commands are registered in `main.rs` in `tauri::generate_handler![...]`. A command that is not listed there cannot be invoked from the frontend. Argument names are camelCase on the JavaScript side (Tauri converts them), but fields inside structs keep the serde names shown below.

### Library scanning and files

| Command | Arguments | Returns | Notes |
|---|---|---|---|
| `load_directory` | `path: string`, `maxDepth?: number`, `ignore?: string[]` | `{title, path}[]` | Recursive scan for files whose extension is in `EXTENSIONS` (case-insensitive). Goes at most `maxDepth` folders below the chosen one (default 3, capped at 10). Files and folders whose whole name matches an `ignore` pattern are skipped; patterns are case-insensitive, `*` matches any text and `?` one character. The chosen folder must be readable (error otherwise); unreadable subfolders are skipped silently. `title` is the file name without extension. |
| `get_inaccessible` | `playlist: {title, filmId, path}[]` | same shape, only missing files | Used by the Inaccessible page. |
| `move_file` | `src, dest: string` | `void` | Moves a video to another folder. Refuses: non-video extensions, relative paths, a changed file name, a missing source, a missing destination folder, source equal to destination, and **any existing destination** (never overwrites). Uses `fs::rename`. To another volume, it copies to a temporary `.miniger-part` file, syncs it, renames it into place and only then deletes the source. |
| `recycle` | `paths: string[]` | `string[]` | Sends files to the OS trash. Returns only the paths that were actually trashed, so the UI forgets only those. |
| `open_explorer` | `path: string` | `void` | Windows: `explorer /select,`. macOS: `open -R`. Linux: `xdg-open <path>` (opens the path itself; it cannot highlight a file). |
| `echo` | `string` | `void` | Debug helper that prints to stdout. |

### Playlists

All playlist commands use the `playzer` crate and pick the format from the file extension.

| Command | Arguments | Returns | Notes |
|---|---|---|---|
| `read_playlist` | `playlist: string` | `{title, path}[]` | Reads `.m3u`, `.m3u8`, `.pls`, `.asx`, `.mpcpl`. |
| `save_playlist` | `path: string, files: {title, path}[]` | `void` | Writes only the paths; titles are derived on reading. |
| `convert_playlist` | `source, destination: string` | `void` | Read then write. |
| `cleanup_playlist` | `playlist: {title, path, rowId, cantPlay?}[]` | same | Drops duplicate paths (keeping the first) and files that do not exist, preserving order. |
| `open_in_default_player` | `files: {title, path}[]`, `player?: string` | `void` | Writes `mngr_temp.m3u` into the OS temp folder and opens it with the default application, or with the program at `player` (VLC, mpv, ...) when one is given. The player gets the playlist as its only argument and is left running on its own. A path that isn't a file is refused with a message naming it. On a Mac an `.app` bundle is started through `open -a`. |

### FFmpeg

FFmpeg and FFprobe are resolved by the `ffmpeg-sidecar` crate: a binary placed next to the executable wins, otherwise `ffmpeg`/`ffprobe` on `PATH`.

| Command | Arguments | Returns | Notes |
|---|---|---|---|
| `ffmpeg_details` | none | `{ffmpeg, ffprobe}` | Version strings (empty if not installed). |
| `download_ffmpeg_if_missing` | none | `void` | Downloads and unpacks FFmpeg next to the executable. Emits `ffmpeg_progress` (byte counts) and `status` events (progress while downloading and unpacking, info when done). The app must be restarted afterwards, because the FFMPEG menu is built at startup. |
| `get_metadata` | `videos: {path, filmId}[]` | `{filmId, metadata}[]` | Runs `ffprobe -show_format -show_streams` in JSON mode with `available_parallelism()` concurrent processes. Failures are logged and the film is left out of the result. Sends a `progress` status (`Getting metadata: N%`) roughly every 50 files. Holds `ProcessingLock`. |
| `generate_thumbnails` | `videos: {path, filmId}[]` | `void` | One frame per film, saved as `images/thumbs/<filmId>.webp`, scaled to at most 1280 px wide. Skips films that already have a non-empty thumbnail. Tries timestamps `00:02:00`, `00:00:05`, `00:00:00` in order. Writes to a `.tmp.webp` first and renames, so a crash never leaves a half-written thumbnail. Holds `ProcessingLock`. |
| `transcode` | `src, dest: string`, `options?: { crf, preset, maxHeight, audio }` | `void` | Re-encode to H.264 with `libx264`. Without options: `-preset fast -crf 23`, original size, audio copied. `crf` is 0 to 51, `preset` one of ffmpeg's x264 presets, `maxHeight` shrinks taller videos (never enlarges), `audio` is `copy` or `aac`. Invalid values are refused before ffmpeg starts. Refuses identical paths and an existing destination (`-n`). Deletes the partial output if ffmpeg fails. Runs without a console window on Windows. |

Returned metadata keeps FFprobe's field names (`streams[].codec_name`, `codec_type`, `width`, `height`; `format.duration`, `size`, `bit_rate`). The frontend converts the three `format` numbers from strings to numbers before storing the JSON in `film.metadata`.

### Duplicate detection

`find_duplicate_movies(films: {filmId, path}[], threshold: number)` looks for films that are probably the same movie, by comparing what their **thumbnails** look like.

1. For each film it reads `images/thumbs/<filmId>.webp`. Films with no usable thumbnail are returned in `missing`.
2. It computes two 64-bit perceptual hashes per thumbnail: **dHash** (9x8 grayscale, left-vs-right gradient) and **aHash** (8x8 grayscale, pixel vs mean).
3. Thumbnails whose 8x8 grayscale has a standard deviation below `6.0` are treated as blank frames (fade-ins would otherwise all hash alike) and excluded; they are counted in `blank`.
4. Two films match when `hamming(dHash) <= threshold` **and** `hamming(aHash) <= threshold + 4`. `threshold` is clamped to 0..=64; 0 means near-identical, around 10 is loose and produces false positives.
5. Matches are merged into groups with union-find. Groups are sorted biggest first, ties by library order.
6. File sizes are looked up only for films that ended up in a group.

Hashing runs in parallel with `rayon`. Hashes are cached in `ThumbHashCache`, keyed by film id and invalidated by the thumbnail's size and modification time, so moving the threshold slider or re-scanning only decodes new or regenerated thumbnails. Undecodable files are cached too (as `None`) so they are not retried on every scan. Result shape:

```ts
{ groups: { filmId: number, fileBytes: number | null }[][],
  compared: number, missing: number[], unreadable: number, blank: number }
```

### Credentials

The TMDB API key is stored in the OS credential store using the `keyring` crate: service name `com.mngr` (overridable at compile time with the `THIS_APP` environment variable) and account `default_user`.

| Command | Returns |
|---|---|
| `set_password(password)` | `void` |
| `get_password()` | `string \| null` (`null` when no entry exists) |
| `delete_password()` | `void` |
| `show_api_key_window()` | `void`: opens the TMDB window |

The names say "password" because they are generic keyring wrappers; the only secret the app stores is the TMDB key.

## Native menu and windows

`setup/create_menus.rs` builds the menu once at startup. The FFMPEG submenu depends on whether FFmpeg is installed at that moment: if it is, you get Generate Thumbnails, Get Metadata, Convert Videos and Version; if not, a single "Download FFMPEG" entry.

`events/handle_menu_event.rs` handles clicks:

| Menu item id | Label | Action |
|---|---|---|
| `load_playlist` | App > Load Playlist File | Emitted to `main` |
| `load_videos` | App > Load Videos | Emitted to `main` |
| `play_playlist` | App > Play Playlist | Emitted to `main` |
| `settings` | App > Settings | Opens window `settings` (820x760, always on top) |
| `open_drag_drop` | App > Drop Files | Opens window `drag-drop` with OS drag and drop enabled |
| `tmdb` | Tools > The Movie Database | Opens window `TMDB` (1280x720, not resizable) |
| `convert_playlist` | Tools > Convert Playlist | Opens window `convert` (600x300) |
| `data_dir` | Tools > Show data folder | Opens the app data directory |
| `thumbs` | FFMPEG > Generate Thumbnails | Opens window `thumbs` (maximised) |
| `transcode` | FFMPEG > Convert Videos | Opens window `transcode` (maximised, with OS drag and drop enabled, which on Windows is what delivers the dropped paths) |
| `metadata` | FFMPEG > Get Metadata | Emitted to `main` |
| `ffmpeg_version` | FFMPEG > Version / Download FFMPEG | Opens window `ffmpeg_version` (does not disable main) |

Any id without an explicit arm is forwarded to the main window as an event with that id, which is how `load_playlist`, `load_videos`, `play_playlist` and `metadata` reach the frontend (listeners in `src/events/mainWindow.ts`).

**Adding a menu item:** add `.text("my_id", "Label")` in `create_menus.rs`, then either add a match arm in `handle_menu_event` that calls `window::create_window(...)` with a route, or leave it to fall through and add `mainWindow.listen("my_id", ...)` on the frontend.

`create_window(app, label, url, WindowSettings)` builds a webview for an app route. Defaults: 1280x720, centred, resizable, and `disable_main: true`. If the label already exists the existing window is focused instead. Drag and drop is configured on Windows only (the builder method does not exist on other platforms in the Tauri version used, so the call is `#[cfg(windows)]`).

## Security model

Because the UI renders third-party data (file names, TMDB responses), the webview is treated as untrusted and kept small.

**Capabilities** (`src-tauri/capabilities/default.json`, applied to all windows). Beyond core window, path and event defaults it grants:

- dialogs: `confirm`, `message`, `open`, `save`
- SQL: `load`, `execute`, `select`, `close`
- opener: `open-url` and default URLs
- file system: `fs:default`, `stat` under `$APPDATA`, text writes only to `$APPDATA/*.json` and `$APPDATA/*.txt`, binary writes only to `$APPDATA/images/**`, deletes only in `$APPDATA/backups/**` and `$APPDATA/images/**`

**Content Security Policy** (`tauri.conf.json`): everything is `'self'` plus the Tauri IPC origins, with these exceptions: images may come from the asset protocol, `blob:` and `https://image.tmdb.org`; media from the asset protocol; network connections to `https://api.themoviedb.org` and `https://image.tmdb.org`.

**Asset protocol scope**: the webview can load local files through `convertFileSrc` only if they are under `$APPDATA/images/` or have a recognised video extension. The list is spelled out as case-insensitive globs. **If you add a supported extension to `EXTENSIONS`, add it here too**, or playback of that format will be blocked, and keep `src/videoExtensions.json` in sync.

## The `playzer` crate

`src-tauri/playzer` is a path dependency, MIT licensed, versioned separately (0.4.0). Its README describes a stand-alone command line tool; in this repo it is used as a library.

```
format.rs        enum Format { M3U, PLS, ASX, MPCPL }
                 get_format(path) -> Format          (by extension: m3u|m3u8, pls, asx, mpcpl)
reader_writer.rs trait PlaylistReaderWriter { read_file, write_file, ... }
                 get_reader_writer(&Format) -> Box<dyn PlaylistReaderWriter>
reader_writer/   asx.rs, m3u.rs, mpcpl.rs, pls.rs    one implementation per format
lib.rs           FileInfo { title, path }, plus helpers:
                 read_playlist_text   lossy UTF-8 decode, strips a byte-order mark
                 title_from_path      accepts / and \ so Windows playlists work anywhere
                 xml_escape/unescape  for ASX and MPCPL
config.rs        Config, used by the CLI-style API (output format, shuffle, keep duplicates)
```

To add a format: add a variant to `Format` and its extension mapping, create `reader_writer/<name>.rs` implementing `PlaylistReaderWriter`, register it in `get_reader_writer`, add the extension to the dialogs' filters in `src/features/movies/utils/loadPlaylist.ts` and the Convert window, and add a test in `playzer/tests/readers.rs`.

## Rust tests

Run `cargo test` inside `src-tauri/` (and inside `src-tauri/playzer/` for the library on its own). Existing tests cover:

- `clean.rs`: duplicate and missing-file removal
- `exists.rs`: parent folder memoisation
- `inaccessible.rs`: missing-file detection
- `load_directory.rs`: extension filter, depth limit (default and chosen), ignore patterns and wildcard matching, unreadable subfolders (Unix only)
- `convert.rs`: the ffmpeg arguments built from the transcode options, and the values that are refused
- `external_player.rs`: the command built for a chosen player, a player that is missing or isn't a program
- `move_file.rs`: all the refusal rules, the no-overwrite guarantee and the copy used between volumes
- `duplicates.rs`: hashing and grouping with synthetic images
- `status.rs`: the JSON shape of status events
- `playzer/tests/readers.rs`: playlist parsing
