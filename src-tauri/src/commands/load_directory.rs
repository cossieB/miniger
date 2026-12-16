use std::{fs, path::Path};

use playzer::FileInfo;

use crate::{AppError, EXTENSIONS};

const MAX_DEPTH: u8 = 3;

#[tauri::command]
pub async fn load_directory(path: String) -> Result<Vec<FileInfo>, AppError> {
    let result = tauri::async_runtime::spawn_blocking(move || {
        let dir = Path::new(&path);
        let mut file_info = Vec::with_capacity(1000);
        // the folder the user picked has to be readable (so they hear about a missing drive)...
        read_recursive(dir, &mut file_info, 0)
            .map_err(|e| AppError::new(format!("Could not read {path}: {e}")))?;
        Ok(file_info)
    })
    .await
    .map_err(|e| AppError::new(e.to_string()))?;
    result
}

fn read_recursive(path: &Path, files: &mut Vec<FileInfo>, depth: u8) -> std::io::Result<()> {
    if depth > MAX_DEPTH {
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
                let file_name = entry.path().file_stem().unwrap_or_default().to_string_lossy().into_owned();
                let full_path = entry_path.to_string_lossy().into_owned();
                files.push(FileInfo::new(file_name, full_path));
            }
        } else if file_type.is_dir() {
            // permission denied, $RECYCLE.BIN, System Volume Information, ...
            let _ = read_recursive(&entry_path, files, depth + 1);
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

    #[test]
    fn a_missing_top_level_folder_is_an_error() {
        let mut files = Vec::new();
        assert!(read_recursive(Path::new("/definitely/not/here"), &mut files, 0).is_err());
    }

    #[test]
    fn finds_videos_and_respects_the_depth_limit() {
        let root = scratch("depth");
        fs::write(root.join("top.mp4"), b"").unwrap();
        fs::write(root.join("notes.txt"), b"").unwrap();
        let mut deep = root.clone();
        for level in 1..=6 {
            deep = deep.join(format!("d{level}"));
            fs::create_dir_all(&deep).unwrap();
            fs::write(deep.join(format!("level{level}.mkv")), b"").unwrap();
        }
        let mut files = Vec::new();
        read_recursive(&root, &mut files, 0).unwrap();
        // depth 0 (root) .. MAX_DEPTH are read
        assert_eq!(titles(&files), ["level1", "level2", "level3", "top"]);
        let _ = fs::remove_dir_all(&root);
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
        let result = read_recursive(&root, &mut files, 0);
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
        let _ = fs::remove_dir_all(&root);

        assert!(result.is_ok());
        if enforced {
            assert_eq!(titles(&files), ["after", "before"]);
        }
    }
}
