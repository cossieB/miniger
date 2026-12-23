use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use super::exists::ExistsCache;
use crate::{blocking, AppError};

#[derive(Serialize, Deserialize, specta::Type)]
#[allow(nonstandard_style)]
pub struct PlaylistFile {
    title: String,
    path: String,
    rowId: String,
    cantPlay: Option<bool>,
}

// async + blocking: see get_inaccessible
#[tauri::command]
pub async fn cleanup_playlist(playlist: Vec<PlaylistFile>) -> Result<Vec<PlaylistFile>, AppError> {
    blocking(move || clean(playlist)).await
}

fn clean(playlist: Vec<PlaylistFile>) -> Vec<PlaylistFile> {
    let mut seen = HashSet::new();
    let mut cache = ExistsCache::default();
    playlist
        .into_iter()
        .filter(|info| {
            // always insert, so a duplicate of a missing file is also dropped
            let is_new = seen.insert(info.path.clone());
            is_new && cache.exists(&info.path)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(row: &str, path: &str) -> PlaylistFile {
        PlaylistFile { title: row.to_string(), path: path.to_string(), rowId: row.to_string(), cantPlay: None }
    }

    #[test]
    fn drops_duplicates_and_missing_files_keeping_order() {
        let here = std::env::current_exe().unwrap();
        let here = here.to_str().unwrap();
        let cleaned = clean(vec![
            entry("a", here),
            entry("b", "/offline/share/x.mp4"),
            entry("c", here),
            entry("d", "/offline/share/x.mp4"),
        ]);
        assert_eq!(cleaned.iter().map(|f| f.rowId.as_str()).collect::<Vec<_>>(), ["a"]);
    }
}
