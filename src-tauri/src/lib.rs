pub mod commands;
mod blocking;
mod error;
mod extensions;
pub mod setup;
pub mod events;
pub mod window;
mod logger;
pub mod status;
pub use blocking::blocking;
pub use error::AppError;
pub use extensions::EXTENSIONS;

/// Every command the frontend can call. Add new commands here.
pub fn specta_builder() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::new()
        // failed commands reject the promise, as with a plain `invoke`
        .error_handling(tauri_specta::ErrorHandlingMode::Throw)
        .commands(tauri_specta::collect_commands![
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
            commands::show_api_key_window,
        ])
}
