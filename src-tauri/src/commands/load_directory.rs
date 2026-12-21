use std::{fs, path::Path};

use playzer::FileInfo;

use crate::{AppError, EXTENSIONS};

/// How many levels of subfolders are searched when the caller doesn't say.
pub const DEFAULT_MAX_DEPTH: u8 = 3;
/// A typo in the settings must not make a scan walk a whole disk.
const DEEPEST_ALLOWED: u8 = 10;

/// How a folder is searched.
#[derive(Clone, Debug)]
pub struct ScanOptions {
    max_depth: u8,
    /// lowercase wildcard patterns, matched against whole file and folder names
    ignore: Vec<String>,
}

impl Default for ScanOptions {
    fn default() -> Self {
        Self::new(None, None)
    }
}

impl ScanOptions {
    pub fn new(max_depth: Option<u8>, ignore: Option<Vec<String>>) -> Self {
        Self {
            max_depth: max_depth.unwrap_or(DEFAULT_MAX_DEPTH).min(DEEPEST_ALLOWED),
            ignore: ignore
                .unwrap_or_default()
                .iter()
                .map(|pattern| pattern.trim().to_lowercase())
                .filter(|pattern| !pattern.is_empty())
                .collect(),
        }
    }

    fn is_ignored(&self, name: &str) -> bool {
        if self.ignore.is_empty() {
            return false;
        }
        let name = name.to_lowercase();
        self.ignore.iter().any(|pattern| glob_match(pattern, &name))
    }
}

/// `*` matches any run of characters (including none), `?` matches exactly one.
/// Both sides are expected to be lowercase already.
fn glob_match(pattern: &str, text: &str) -> bool {
    let pattern: Vec<char> = pattern.chars().collect();
    let text: Vec<char> = text.chars().collect();
    let (mut p, mut t) = (0, 0);
    // where the last `*` was seen: (pattern index after it, text index it currently covers up to)
    let mut star: Option<(usize, usize)> = None;

    while t < text.len() {
        if p < pattern.len() && (pattern[p] == '?' || pattern[p] == text[t]) {
            p += 1;
            t += 1;
        } else if p < pattern.len() && pattern[p] == '*' {
            star = Some((p + 1, t));
            p += 1;
        } else if let Some((star_p, star_t)) = star {
            // let the last `*` swallow one more character and try again
            star = Some((star_p, star_t + 1));
            p = star_p;
            t = star_t + 1;
        } else {
            return false;
        }
    }
    while p < pattern.len() && pattern[p] == '*' {
        p += 1;
    }
    p == pattern.len()
}

#[tauri::command]
pub async fn load_directory(
    path: String,
    max_depth: Option<u8>,
    ignore: Option<Vec<String>>,
) -> Result<Vec<FileInfo>, AppError> {
    let options = ScanOptions::new(max_depth, ignore);
    let result = tauri::async_runtime::spawn_blocking(move || {
        let dir = Path::new(&path);
        let mut file_info = Vec::with_capacity(1000);
        // the folder the user picked has to be readable (so they hear about a missing drive)...
        read_recursive(dir, &mut file_info, 0, &options)
            .map_err(|e| AppError::new(format!("Could not read {path}: {e}")))?;
        Ok(file_info)
    })
    .await
    .map_err(|e| AppError::new(e.to_string()))?;
    result
}

fn read_recursive(
    path: &Path,
    files: &mut Vec<FileInfo>,
    depth: u8,
    options: &ScanOptions,
) -> std::io::Result<()> {
    if depth > options.max_depth {
        return Ok(());
    }
    for entry in fs::read_dir(path)? {
        // ...but one bad entry inside it must not throw away everything already found
        let Ok(entry) = entry else { continue };
        let Ok(file_type) = entry.file_type() else { continue };
        let entry_path = entry.path();

        if file_type.is_file() {
            let Some(ext) = entry_path.extension() else {
                continue;
            };

            let ext_str = ext.to_string_lossy().to_lowercase();
            if EXTENSIONS.contains(&ext_str.as_str()) {
                if options.is_ignored(&entry.file_name().to_string_lossy()) {
                    continue;
                }
                let file_name = entry.path().file_stem().unwrap_or_default().to_string_lossy().into_owned();
                let full_path = entry_path.to_string_lossy().into_owned();
                files.push(FileInfo::new(file_name, full_path));
            }
        } else if file_type.is_dir() {
            if options.is_ignored(&entry.file_name().to_string_lossy()) {
                continue;
            }
            // permission denied, $RECYCLE.BIN, System Volume Information, ...
            let _ = read_recursive(&entry_path, files, depth + 1, options);
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn scratch(name: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("miniger_{}_{nanos}_{name}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn titles(files: &[FileInfo]) -> Vec<String> {
        let mut t: Vec<String> = files.iter().map(|f| f.title().to_string()).collect();
        t.sort();
        t
    }

    fn ignoring(patterns: &[&str]) -> ScanOptions {
        ScanOptions::new(None, Some(patterns.iter().map(|p| p.to_string()).collect()))
    }

    /// root/top.mp4, root/d1/level1.mkv, root/d1/d2/level2.mkv, ... down to level6
    fn nested_library(name: &str) -> PathBuf {
        let root = scratch(name);
        fs::write(root.join("top.mp4"), b"").unwrap();
        fs::write(root.join("notes.txt"), b"").unwrap();
        let mut deep = root.clone();
        for level in 1..=6 {
            deep = deep.join(format!("d{level}"));
            fs::create_dir_all(&deep).unwrap();
            fs::write(deep.join(format!("level{level}.mkv")), b"").unwrap();
        }
        root
    }

    #[test]
    fn a_missing_top_level_folder_is_an_error() {
        let mut files = Vec::new();
        assert!(read_recursive(Path::new("/definitely/not/here"), &mut files, 0, &ScanOptions::default()).is_err());
    }

    #[test]
    fn finds_videos_and_respects_the_default_depth_limit() {
        let root = nested_library("depth");
        let mut files = Vec::new();
        read_recursive(&root, &mut files, 0, &ScanOptions::default()).unwrap();
        // depth 0 (root) .. DEFAULT_MAX_DEPTH are read
        assert_eq!(titles(&files), ["level1", "level2", "level3", "top"]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn the_depth_can_be_chosen() {
        let root = nested_library("custom_depth");

        let mut files = Vec::new();
        read_recursive(&root, &mut files, 0, &ScanOptions::new(Some(0), None)).unwrap();
        assert_eq!(titles(&files), ["top"]);

        let mut files = Vec::new();
        read_recursive(&root, &mut files, 0, &ScanOptions::new(Some(5), None)).unwrap();
        assert_eq!(titles(&files), ["level1", "level2", "level3", "level4", "level5", "top"]);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn the_depth_is_capped() {
        assert_eq!(ScanOptions::new(Some(200), None).max_depth, DEEPEST_ALLOWED);
    }

    #[test]
    fn ignored_files_and_folders_are_skipped() {
        let root = scratch("ignore");
        fs::write(root.join("movie.mp4"), b"").unwrap();
        fs::write(root.join("Movie-Sample.mkv"), b"").unwrap();
        fs::write(root.join("trailer.mp4"), b"").unwrap();
        fs::create_dir(root.join("Extras")).unwrap();
        fs::write(root.join("Extras").join("featurette.mp4"), b"").unwrap();
        fs::create_dir(root.join("keep")).unwrap();
        fs::write(root.join("keep").join("other.mp4"), b"").unwrap();

        let mut files = Vec::new();
        read_recursive(&root, &mut files, 0, &ignoring(&["*sample*", "extras", "  ", "trailer.mp4"])).unwrap();
        assert_eq!(titles(&files), ["movie", "other"]);

        // with nothing to ignore everything is found
        let mut files = Vec::new();
        read_recursive(&root, &mut files, 0, &ScanOptions::default()).unwrap();
        assert_eq!(titles(&files), ["Movie-Sample", "featurette", "movie", "other", "trailer"]);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn wildcards_match_whole_names_ignoring_case() {
        assert!(glob_match("extras", "extras"));
        assert!(!glob_match("extras", "extras 2"));
        assert!(glob_match("*sample*", "my-sample.mkv"));
        assert!(glob_match("*.sample.*", "film.sample.mkv"));
        assert!(!glob_match("*.sample.*", "film.mkv"));
        assert!(glob_match("s??.mp4", "s01.mp4"));
        assert!(!glob_match("s??.mp4", "s1.mp4"));
        assert!(glob_match("*", "anything"));
        assert!(glob_match("a*b*c", "a--b--c"));
        assert!(!glob_match("a*b*c", "a--b--d"));
        assert!(glob_match("*mp4", "x.mp4"));
        // names are lowercased before matching, patterns when the options are built
        assert!(ignoring(&["Sample*"]).is_ignored("SAMPLE.mp4"));
    }

    #[cfg(unix)]
    #[test]
    fn an_unreadable_subfolder_does_not_lose_the_rest() {
        use std::os::unix::fs::PermissionsExt;
        let root = scratch("perm");
        fs::write(root.join("before.mp4"), b"").unwrap();
        let locked = root.join("locked");
        fs::create_dir(&locked).unwrap();
        fs::write(locked.join("hidden.mp4"), b"").unwrap();
        fs::create_dir(root.join("fine")).unwrap();
        fs::write(root.join("fine").join("after.mp4"), b"").unwrap();
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o000)).unwrap();

        let enforced = fs::read_dir(&locked).is_err(); // root ignores permissions
        let mut files = Vec::new();
        let result = read_recursive(&root, &mut files, 0, &ScanOptions::default());
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
        let _ = fs::remove_dir_all(&root);

        assert!(result.is_ok());
        if enforced {
            assert_eq!(titles(&files), ["after", "before"]);
        }
    }
}
