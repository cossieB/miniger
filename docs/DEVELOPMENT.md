# Development Guide

## Prerequisites

- Node.js 20 or newer (24 recommended; see the note on tests below)
- Rust 1.82 or newer (the crates use edition 2024)
- The [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system (WebView2 on Windows, WebKitGTK and build tools on Linux, Xcode command line tools on macOS)
- FFmpeg and FFprobe on `PATH`, or use the in-app downloader once the app runs

## Getting started

```bash
npm install
npm run tauri dev      # starts Vite on :1420 and the Rust app together
```

The first Rust build takes several minutes. Afterwards, frontend changes hot-reload; Rust changes rebuild and restart the app.

Vite is configured with `strictPort: true` on port 1420 (Tauri expects that exact port), so the dev server fails instead of picking another port if it is taken. It ignores `src-tauri/` when watching.

### Icons

`src-tauri/icons/` is not part of the source archive, but `tauri.conf.json` requires these files for bundling and the build fails without them:

```
icons/32x32.png   icons/128x128.png   icons/128x128@2x.png   icons/icon.icns   icons/icon.ico
```

If the folder is missing, generate a full set from one square PNG (1024x1024 recommended):

```bash
npm run tauri icon path/to/logo.png
```

## npm scripts

| Script | Does |
|---|---|
| `npm run dev` / `start` | Vite dev server only (no Tauri; most features will not work in a plain browser) |
| `npm run tauri dev` | The full app in development mode |
| `npm run tauri build` | Production build and installers for the current OS (`bundle.targets` is `all`) |
| `npm run build` | `vite build` only; this is what Tauri runs before bundling |
| `npm test` | Vitest in watch mode (`npx vitest run` for a single pass) |
| `npm run check` | `tsc --noEmit` and `cargo check` |

`check` runs the two commands with `&&`, so it stops and fails as soon as `tsc` reports an error.

## Testing

### Frontend (Vitest)

Tests sit next to the code (`*.test.ts`). Current coverage: the repositories (profiles, playlists, film search criteria), the backup manager, side panel state, playlist parsing, duplicate ranking, TMDB response parsing, title cleaning and error messages.

Repository tests use `createTestDb()` from `src/test/sqliteTestDb.ts`: an in-memory SQLite database (Node's built-in `node:sqlite` module) with the app's schema loaded, wrapped in Kysely the same way as the real `db`. A test replaces the app's database module with it:

```ts
const test = createTestDb()
vi.mock("~/kysely/database", () => ({ db: test.db }))
const { findFilms } = await import("./filmsRepository")   // import AFTER the mock
```

Requirements:

- `node:sqlite` needs a recent Node. It was added in 22.5 and recent releases no longer need a flag, so use a current Node 22 or newer for the test suite even though the app itself builds with 20.
- `createTestDb()` loads `src-tauri/src/migrations/001_initial.sql`, the same file the app runs. If you add a migration that changes the schema, have the helper also execute the new file(s) in order so tests see the real schema.

### Rust

```bash
cd src-tauri
cargo test
```

Tests create their own temporary folders under the OS temp directory and clean up after themselves. The permission test in `load_directory.rs` runs on Unix only and is skipped when running as root.

## Recipes

### Add a Rust command

1. Create `src-tauri/src/commands/<name>.rs`:

   ```rust
   use crate::{blocking, AppError};

   #[tauri::command]
   pub async fn my_command(path: String) -> Result<String, AppError> {
       blocking(move || do_the_work(&path)).await?
   }

   fn do_the_work(path: &str) -> Result<String, AppError> { /* ... */ }
   ```

2. Declare `mod <name>;` and `pub use <name>::*;` in `commands/mod.rs`.
3. Add `commands::my_command` to `tauri::generate_handler![...]` in `main.rs`.
4. Call it with `invoke<string>("my_command", { path })`. Argument keys are camelCase.

Guidelines: make slow or blocking commands `async` and use `blocking()`; return `AppError` so the frontend gets `{ message }`; validate inputs in Rust rather than relying on the UI; use `ExistsCache` when checking many paths that could be on an offline drive. If the command touches the file system, prefer a narrow command (like `move_file`) to granting the webview a broader `fs` permission.

### Add a secondary window

1. Create the component under `src/layouts/secondary-windows/` and add a top-level `<Route path="/mywindow" ... />` in `src/index.tsx` (outside the `MainWindow` route).
2. Add a menu item in `setup/create_menus.rs` and a match arm in `events/handle_menu_event.rs` that calls `window::create_window(&app, "mywindow", "/mywindow", WindowSettings { ..Default::default() })`.
3. If the window shows library data, call `loadProfiles()` before the first query. It is a separate webview with an empty store.
4. To report back to the main window, use `getCurrentWindow().emitTo("main", "event-name")` and add a listener in `src/events/mainWindow.ts`.

### Add a page to the main window

1. Add the component under `src/routes/` (or a feature folder).
2. Register it inside the `MainWindow` route in `src/index.tsx`, with a `preload` that calls the query if you want data to load during navigation.
3. Add a `LinkNode` in `layouts/main-window/nav/Nav.tsx`.
4. If the page should be restored on restart, allow its path prefix in the `location` regex of `utils/session.ts`.

### Add a query or action

Put SQL in a repository, then wrap it in `api.ts`: `profileQuery` for per-profile data, `query` for global data, `action` with a `revalidate` list for writes. See [Frontend: data layer](FRONTEND.md#data-layer).

### Show a status message

- In the main window: `state.status.progress("...")`, `.info(...)`, `.warn(...)`, `.error(...)`.
- From Rust: `status::to_main(&app, StatusKind::Info, "...")` (see `src-tauri/src/status.rs`).
- From another window: `emitTo("main", "status", { kind, message })`.

End every `progress` message with a result (`info`, `warning`, `error`) or `state.status.clear()`, otherwise the spinner keeps running.

### Add a filter

1. Add the property to `FilmFilters` and a SQL condition in `conditions()` (`filmsRepository.ts`).
2. Add the key to the `TEXT` or `NUMBERS` list in `searchParamsUtils.ts` so it survives the URL and saved playlists.
3. Add a control in `routes/Search.tsx`.
4. Add a case to `src/repositories/playlists.test.ts` (it already tests many criteria against a real database).

### Support another video format

Update all three, or playback and scanning will disagree:

- `src-tauri/src/extensions.rs` (`EXTENSIONS`, used by scanning and `move_file`)
- `src/videoExtensions.json` (used by drag and drop and file pickers)
- the case-insensitive glob list under `app.security.assetProtocol.scope.allow` in `tauri.conf.json` (lets the webview load the file)

### Change the schema

See [Database: adding a migration](DATABASE.md#adding-a-migration).

## Cross-platform notes

- Windows builds hide the console window (`windows_subsystem = "windows"`) and spawn FFmpeg tools with `CREATE_NO_WINDOW` so no console flashes during thumbnailing or probing.
- `WebviewWindowBuilder::drag_and_drop` exists only on Windows in the Tauri version used, so it is behind `#[cfg(windows)]`. Keep platform-specific calls gated or the app will not compile on the other systems.
- `open_explorer` selects the file on Windows and macOS but only opens the path on Linux.
- Paths from the database use the platform's separator. Playlist helpers in `playzer` accept both `/` and `\`, so a Windows playlist can be read on Linux and vice versa.
- Pre-built binaries are currently Windows only; macOS and Linux must be built from source.

## Debugging tips

- **Show data folder** (menu: Tools) opens the app data directory so you can inspect `mngr.db`, `session.json`, `watch.json` and the images.
- Open `mngr.db` with any SQLite browser while the app is closed. The repository ignores a `.vscode/settings.json` so you can keep a personal SQLTools connection there.
- Rust logs (`log::info!`, `warn!`, `error!`) go through `tauri-plugin-log` at `Info` level to stdout and the app log. `println!`/`eprintln!` output appears in the terminal running `tauri dev`.
- Each window has its own webview and console. Use the debug build's developer tools (usually Ctrl+Shift+I or F12) in the window you are debugging; the main window disables the browser context menu, so right-click inspection will not work there.
- If a status message in the bottom bar looks wrong (a spinner that never ends, a toast that fades when it should stay), check the `kind` it is sent with; see [Architecture: status messages](ARCHITECTURE.md#status-messages). A `progress` message stays until the next `info`, `warning` or `error` arrives or something calls `state.status.clear()`.
- If thumbnails or metadata do nothing, check the FFMPEG menu: the menu is built once at startup, so after downloading FFmpeg you must restart.

## Releasing

1. Bump the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` (all are `0.0.0` now and are not synchronised automatically).
2. `npm run tauri build`. Installers appear in `src-tauri/target/release/bundle/`, and the portable executable in `src-tauri/target/release/`.
3. Attach the artifacts to a GitHub release.

The keyring service name defaults to `com.mngr`. Setting the `THIS_APP` environment variable at **compile time** changes it, which is useful to keep a development build from sharing a stored API key with the installed app.

## Licences

Miniger is GPL-3.0-only (`LICENSE`). The bundled `playzer` crate is MIT (`src-tauri/playzer/LICENSE`). FFmpeg is downloaded at the user's request and is not redistributed in the repository.
