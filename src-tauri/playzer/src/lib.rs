use std::{fs, path};

use serde::{Deserialize, Serialize};
pub mod config;
pub mod format;
pub mod reader_writer;

#[derive(Serialize, Deserialize, specta::Type)]
pub struct FileInfo {
    title: String,
    path: String,
}

impl FileInfo {
    pub fn new(title: String, path: String) -> Self {
        Self { title, path }
    }
}

impl FileInfo {
    pub fn path(&self) -> &str {
        &self.path
    }
    pub fn title(&self) -> &str {
        &self.title
    }
}

/// Reads a playlist as text without ever panicking. Playlists in the wild are often not UTF-8
/// (older `.m3u` files are Windows-1252), so invalid bytes are replaced instead of failing,
/// and a leading byte-order mark is removed so it can't glue itself to the first entry.
pub(crate) fn read_playlist_text(path: &str) -> Result<String, String> {
    let bytes = fs::read(path).map_err(|e| format!("Could not read playlist: {e}"))?;
    let text = String::from_utf8_lossy(&bytes);
    Ok(text.strip_prefix('\u{feff}').unwrap_or(&text).to_string())
}

/// Last path segment. Accepts `/` and `\` so a Windows playlist also works on other systems,
/// and falls back to the whole string instead of panicking on things like `..` or `/`.
pub(crate) fn title_from_path(path: &str) -> String {
    let trimmed = path.trim_end_matches(['/', '\\']);
    match trimmed.rsplit(['/', '\\']).next() {
        Some(name) if !name.is_empty() => name.to_string(),
        _ => path.to_string(),
    }
}

pub(crate) fn xml_escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

pub(crate) fn xml_unescape(text: &str) -> String {
    // `&amp;` last, so "&amp;lt;" becomes "&lt;" and not "<"
    text.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

fn file_exists(path: &str) -> bool {
    let path = path::Path::new(path);
    path.exists()
}

// fn shuffle<T>(arr: &mut Vec<T>) {
//     if arr.len() <= 1 {
//         return;
//     }
//     let mut rng = rand::thread_rng();
//     for i in (1..arr.len()).rev() {
//         let j = rand::Rng::gen_range(&mut rng, 0..=i);
//         arr.swap(i, j);
//     }
// }

fn get_filename(path: &str) -> String {
    let re = regex::Regex::new(r"(^(?:\.(?:/|\\))?[^\.]+)(?:\.\w+)?$").unwrap();
    extract_regex(path, &re).unwrap_or("playzer_generated".to_owned())
}

fn extract_regex(text: &str, re: &regex::Regex) -> Option<String> {
    let captures = re.captures(text)?;
    let mtch = captures.get(1)?;
    Some(String::from(&text[mtch.start()..mtch.end()]))
}
