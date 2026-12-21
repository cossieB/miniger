use playzer::{format, reader_writer, FileInfo};

use crate::{blocking, AppError};

use super::external_player::start_player;

#[tauri::command]
pub async fn read_playlist(playlist: String) -> Result<Vec<FileInfo>, String> {
    blocking(move || read(&playlist)).await.map_err(into_string)?
}

#[tauri::command]
pub async fn save_playlist(path: String, files: Vec<FileInfo>) -> Result<(), String> {
    blocking(move || save(path, files)).await.map_err(into_string)?
}

#[tauri::command]
pub async fn convert_playlist(source: String, destination: String) -> Result<(), AppError> {
    blocking(move || -> Result<(), String> {
        let files = read(&source)?;
        save(destination, files)
    })
    .await?
    .map_err(AppError::from)
}

/// Writes a temporary playlist and opens it with the system's default player, or with `player`
/// (the path of VLC, mpv, ...) when one is given. Done here so the webview doesn't need permission
/// to open arbitrary paths.
#[tauri::command]
pub async fn open_in_default_player(files: Vec<FileInfo>, player: Option<String>) -> Result<(), AppError> {
    blocking(move || -> Result<(), AppError> {
        let path = std::env::temp_dir().join("mngr_temp.m3u").to_string_lossy().into_owned();
        save(path.clone(), files)?;
        match player.as_deref().map(str::trim).filter(|player| !player.is_empty()) {
            Some(player) => start_player(player, &path),
            None => tauri_plugin_opener::open_path(path, None::<&str>).map_err(|e| AppError::new(e.to_string())),
        }
    })
    .await?
}

fn into_string(e: AppError) -> String {
    e.into()
}

fn read(playlist: &str) -> Result<Vec<FileInfo>, String> {
    let format = format::Format::get_format(playlist)?;
    let reader = reader_writer::get_reader_writer(&format);
    reader.read_file(playlist)
}

fn save(path: String, files: Vec<FileInfo>) -> Result<(), String> {
    let format = format::Format::get_format(&path)?;
    let writer = reader_writer::get_reader_writer(&format);
    let files: Vec<String> = files.into_iter().map(|f| f.path().to_string()).collect();
    writer.write_file(&files, path)?;
    Ok(())
}
