use serde::{Deserialize, Serialize};

use super::exists::ExistsCache;
use crate::{blocking, AppError};

#[derive(Serialize, Deserialize, specta::Type)]
#[allow(non_snake_case)]
pub struct MyFile {
    pub title: String,
    pub filmId: u32,
    pub path: String,
}

// async + blocking: checking every file of a big library (or an offline share) must not freeze the UI
#[tauri::command]
pub async fn get_inaccessible(playlist: Vec<MyFile>) -> Result<Vec<MyFile>, AppError> {
    blocking(move || find_missing(playlist)).await
}

fn find_missing(playlist: Vec<MyFile>) -> Vec<MyFile> {
    let mut cache = ExistsCache::default();
    playlist
        .into_iter()
        .filter(|f| !cache.exists(&f.path))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(id: u32, path: &str) -> MyFile {
        MyFile { title: format!("t{id}"), filmId: id, path: path.to_string() }
    }

    #[test]
    fn returns_only_the_missing_files() {
        let here = std::env::current_exe().unwrap();
        let missing = find_missing(vec![
            file(1, here.to_str().unwrap()),
            file(2, "/offline/share/a.mp4"),
            file(3, "/offline/share/b.mp4"),
        ]);
        assert_eq!(missing.iter().map(|f| f.filmId).collect::<Vec<_>>(), [2, 3]);
    }
}
