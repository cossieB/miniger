# Miniger Developer Documentation

Miniger is a desktop app for indexing, tagging and playing a personal movie collection. It is a [Tauri v2](https://v2.tauri.app/) application: a SolidJS + TypeScript UI runs in a webview and talks to a small Rust backend and to a local SQLite database.

This folder documents how the code is organised. For end-user features, installation and screenshots see the top-level [README](../README.md).

## Contents

| Document | What it covers |
|---|---|
| [Architecture](ARCHITECTURE.md) | Process model, multi-window design, data flow, where files live on disk |
| [Backend (Rust)](BACKEND.md) | Every Tauri command, menus and windows, security configuration, the `playzer` crate |
| [Frontend (SolidJS)](FRONTEND.md) | Routing, state stores, the query/action data layer, features, session persistence |
| [Database](DATABASE.md) | Schema, migrations, Kysely codegen, backups |
| [Development guide](DEVELOPMENT.md) | Setup, scripts, testing, and recipes for common changes |

## The project in one paragraph

The user points Miniger at folders of video files. The UI scans them (via a Rust command), inserts rows into SQLite, then asks Rust to run `ffprobe` for technical metadata and `ffmpeg` for thumbnails. The user can then browse by actor, tag, studio or arbitrary filters, rate and tag films, look up details on TMDB, find duplicates by comparing thumbnails, build playlists and export them in several formats. A *profile* is a separate library (Movies, TV, Anime, ...) inside the same database.

## Repository layout

```
miniger/
├── src/                    SolidJS frontend (TypeScript)
│   ├── index.tsx           Router: every window's routes are declared here
│   ├── routes/             Page components for the main window
│   ├── layouts/
│   │   ├── main-window/    Sidebar tree, top bar, side panel, bottom bar
│   │   └── secondary-windows/   Settings, TMDB, Convert, DragDrop, DownloadFfmpeg
│   ├── features/           Domain code: movies, actors, studios, tags, profiles,
│   │                       playlists, tmdb, media (video player)
│   ├── repositories/       Kysely queries (the only code that writes SQL)
│   ├── kysely/             DB connection and generated schema types
│   ├── state/              Global reactive stores (Solid stores)
│   ├── events/             Window event listeners (menu actions, drag and drop)
│   ├── components/         Reusable UI: tables, dialogs, context menu, inputs
│   ├── hooks/, lib/, utils/  Small helpers
│   └── styles/             Global CSS (Tailwind + hand-written CSS modules)
├── src-tauri/              Rust backend
│   ├── src/
│   │   ├── main.rs         Builder: plugins, setup, command registration
│   │   ├── commands/       One file per feature; `ffmpeg/` for media tooling
│   │   ├── setup/          App data dirs, menus, migrations list
│   │   ├── window/         Secondary window creation helper
│   │   ├── events/         Native menu event handler
│   │   ├── status.rs       Status bar messages sent to the frontend
│   │   └── migrations/     SQL migrations (embedded at compile time)
│   ├── playzer/            Local crate: playlist read/write (m3u, pls, asx, mpcpl)
│   ├── capabilities/       Tauri permission set for the webviews
│   ├── tauri.conf.json     Windows, CSP, asset protocol scope, bundling
│   └── icons/              App icons (not included in the source archive)
├── docs/                   This documentation and the README screenshots
├── .kysely-codegenrc.json  Config for generating `src/kysely/schema.ts`
└── vite.config.ts          Vite (dev server on port 1420, `~` alias for `src/`)
```

## Technology summary

| Concern | Choice |
|---|---|
| UI framework | Solid.js 1.9, `@solidjs/router` (queries and actions) |
| Tables and virtualisation | `@tanstack/solid-table`, `@tanstack/solid-virtual` |
| Database | SQLite through `tauri-plugin-sql` (sqlx), queried from TypeScript with Kysely |
| Validation | Zod (session file, TMDB responses) |
| Media tooling | FFmpeg and FFprobe, located via the `ffmpeg-sidecar` crate |
| Secrets | OS credential store through the `keyring` crate |
| Trash handling | `trash` crate |
| Image hashing | `image` crate with `rayon` for parallelism |
| Tests | Vitest (frontend), `cargo test` (Rust) |
| Licence | GPL-3.0-only (`playzer` is MIT) |
