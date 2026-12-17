use std::{ffi::OsStr, fs, path::Path};

use crate::{blocking, AppError, EXTENSIONS};

/// Moves a video file into another folder, keeping its name. Never overwrites.
///
/// This is deliberately narrow: the webview used to be allowed `rename` on every path of the disk,
/// so a compromised page could have moved any file anywhere. Now all it can do is relocate video files.
#[tauri::command]
pub async fn move_file(src: String, dest: String) -> Result<(), AppError> {
    blocking(move || move_video(Path::new(&src), Path::new(&dest))).await?
}

fn fail<T>(message: impl Into<String>) -> Result<T, AppError> {
    Err(AppError::new(message.into()))
}

fn move_video(src: &Path, dest: &Path) -> Result<(), AppError> {
    let is_video = src
        .extension()
        .and_then(OsStr::to_str)
        .is_some_and(|ext| EXTENSIONS.contains(&ext.to_lowercase().as_str()));
    if !is_video {
        return fail("Only video files can be moved");
    }
    if !src.is_absolute() || !dest.is_absolute() {
        return fail("Paths must be absolute");
    }
    if src.file_name() != dest.file_name() {
        return fail("The file name can't change when moving a file");
    }
    if !src.is_file() {
        return fail(format!("{} does not exist", src.display()));
    }
    if !dest.parent().is_some_and(Path::is_dir) {
        return fail("The destination folder does not exist");
    }
    if src == dest {
        return fail("The file is already in that folder");
    }
    // fs::rename replaces an existing file without asking, so refuse instead (symlink_metadata also
    // catches dangling links)
    if dest.symlink_metadata().is_ok() {
        let name = dest.file_name().unwrap_or_default().to_string_lossy();
        return fail(format!("\"{name}\" already exists in that folder. Nothing was moved."));
    }
    fs::rename(src, dest).map_err(|e| AppError::new(format!("Could not move {}: {e}", src.display())))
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
        let dir = std::env::temp_dir().join(format!("miniger_mv_{}_{nanos}_{name}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn succeeds(result: Result<(), AppError>) {
        if let Err(e) = result {
            let message: String = e.into();
            panic!("{message}");
        }
    }

    fn message(result: Result<(), AppError>) -> String {
        let e: String = result.err().expect("should have failed").into();
        e
    }

    #[test]
    fn moves_a_video_and_keeps_its_content() {
        let root = scratch("ok");
        let (from, to) = (root.join("a"), root.join("b"));
        fs::create_dir_all(&from).unwrap();
        fs::create_dir_all(&to).unwrap();
        fs::write(from.join("Movie.MP4"), b"video").unwrap();
        succeeds(move_video(&from.join("Movie.MP4"), &to.join("Movie.MP4")));
        assert!(!from.join("Movie.MP4").exists());
        assert_eq!(fs::read(to.join("Movie.MP4")).unwrap(), b"video");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn never_overwrites_an_existing_file() {
        let root = scratch("overwrite");
        let (from, to) = (root.join("a"), root.join("b"));
        fs::create_dir_all(&from).unwrap();
        fs::create_dir_all(&to).unwrap();
        fs::write(from.join("m.mkv"), b"new").unwrap();
        fs::write(to.join("m.mkv"), b"precious").unwrap();
        let msg = message(move_video(&from.join("m.mkv"), &to.join("m.mkv")));
        assert!(msg.contains("already exists"), "{msg}");
        assert_eq!(fs::read(to.join("m.mkv")).unwrap(), b"precious");
        assert_eq!(fs::read(from.join("m.mkv")).unwrap(), b"new");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn refuses_renames_non_videos_relative_paths_and_missing_folders() {
        let root = scratch("refuse");
        fs::write(root.join("m.mp4"), b"x").unwrap();
        fs::write(root.join("secret.txt"), b"x").unwrap();
        fs::create_dir_all(root.join("dst")).unwrap();
        assert!(message(move_video(&root.join("m.mp4"), &root.join("dst").join("other.mp4"))).contains("name"));
        assert!(message(move_video(&root.join("secret.txt"), &root.join("dst").join("secret.txt"))).contains("video"));
        assert!(message(move_video(Path::new("m.mp4"), Path::new("dst/m.mp4"))).contains("absolute"));
        assert!(message(move_video(&root.join("m.mp4"), &root.join("nope").join("m.mp4"))).contains("folder"));
        assert!(message(move_video(&root.join("gone.mp4"), &root.join("dst").join("gone.mp4"))).contains("does not exist"));
        assert!(message(move_video(&root.join("m.mp4"), &root.join("m.mp4"))).contains("already in"));
        assert!(root.join("m.mp4").exists() && root.join("secret.txt").exists());
        let _ = fs::remove_dir_all(&root);
    }
}
