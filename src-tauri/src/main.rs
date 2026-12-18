// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use miniger::{commands::{self, ProcessingLock, ThumbHashCache}, events::handle_menu_event, setup};
use tauri::Manager;
use tokio::sync::Mutex;

fn main() {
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

        .invoke_handler(tauri::generate_handler![
            commands::echo,
            commands::read_playlist,
            commands::cleanup_playlist,
            commands::save_playlist,
            commands::get_inaccessible,
            commands::find_duplicate_movies,
            commands::load_directory,
            commands::open_explorer,
            commands::convert_playlist,
            commands::open_in_default_player,
            commands::move_file,
            commands::generate_thumbnails,
            commands::get_metadata,
            commands::recycle,
            commands::transcode,
            commands::ffmpeg_details,
            commands::download_ffmpeg_if_missing,
            commands::set_password,     
            commands::get_password,     
            commands::delete_password,     
            commands::show_api_key_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
