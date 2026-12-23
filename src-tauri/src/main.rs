// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use miniger::{commands::{ProcessingLock, ThumbHashCache}, events::handle_menu_event, setup};
use tauri::Manager;
use tokio::sync::Mutex;

fn main() {
    let specta = miniger::specta_builder();

    // regenerate the frontend bindings on every debug run
    #[cfg(debug_assertions)]
    specta
        .export(specta_typescript::Typescript::default(), "../src/bindings.ts")
        .expect("failed to export TypeScript bindings");

    let migrations = setup::db::get_migrations();

    tauri::Builder::default()
        // without a registered logger every log::error!/warn! in the app is silently dropped
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(tauri_plugin_log::log::LevelFilter::Info)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            setup::create_dirs(app);
            setup::create_menus(app)?;
            app.manage(ProcessingLock(Mutex::new(())));
            app.manage(ThumbHashCache::default());
            Ok(())
        })
        .on_menu_event(handle_menu_event)
        .plugin(tauri_plugin_fs::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:mngr.db", migrations)
                .build(),
        )
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(specta.invoke_handler())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
