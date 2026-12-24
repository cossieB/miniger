use std::{ffi::OsStr, fs, io, path::Path, time::SystemTime};

use crate::{blocking, AppError, EXTENSIONS};

/// Moves a video file into another folder, keeping its name. Never overwrites. A move to another
/// drive copies the file, then deletes the original.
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
    let moved = match fs::rename(src, dest) {
        // a rename can't cross drives
        Err(e) if e.kind() == io::ErrorKind::CrossesDevices => copy_then_delete(src, dest),
        result => result,
    };
    moved.map_err(|e| AppError::new(format!("Could not move {}: {e}", src.display())))
}

/// The original is only deleted once a complete copy is on disk under its final name. The copy is
/// made under a temporary name, so that a move that is cut short never looks like a finished video.
fn copy_then_delete(src: &Path, dest: &Path) -> io::Result<()> {
    let stamp = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    let mut name = dest.file_name().unwrap_or_default().to_os_string();
    name.push(format!(".{stamp}.miniger-part"));
    let part = dest.with_file_name(name);

    let copied = copy_complete(src, &part).and_then(|()| {
        // the copy can take minutes, so look again before putting it in place
        if dest.symlink_metadata().is_ok() {
            return Err(io::Error::new(io::ErrorKind::AlreadyExists, "a file with that name appeared in the folder"));
        }
        fs::rename(&part, dest)
    });
    if let Err(e) = copied {
        discard(&part);
        return Err(e);
    }

    // if the original can't be removed, don't leave two of them
    fs::remove_file(src).inspect_err(|_| discard(dest))
}

/// Copies a file with its modification time and permissions, and waits for it to reach the disk.
fn copy_complete(src: &Path, to: &Path) -> io::Result<()> {
    let source = fs::metadata(src)?;
    if fs::copy(src, to)? != source.len() {
        return Err(io::Error::other("the copy is incomplete"));
    }
    // a read-only file can't be opened for writing, which syncing needs on Windows
    let permissions = source.permissions();
    set_writable(to)?;
    let file = fs::OpenOptions::new().write(true).open(to)?;
    file.set_modified(source.modified()?)?;
    file.sync_all()?;
    fs::set_permissions(to, permissions)
}

fn set_writable(path: &Path) -> io::Result<()> {
    let mut permissions = fs::metadata(path)?.permissions();
    if !permissions.readonly() {
        return Ok(());
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        permissions.set_mode(permissions.mode() | 0o200);
    }
    #[cfg(not(unix))]
    permissions.set_readonly(false);
    fs::set_permissions(path, permissions)
}

/// Removes a copy that isn't wanted. There may be nothing there, and the first error matters more.
fn discard(path: &Path) {
    let _ = set_writable(path);
    let _ = fs::remove_file(path);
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
    fn copying_to_another_drive_keeps_the_file_and_its_date_and_removes_the_original() {
        let root = scratch("copy");
        let (from, to) = (root.join("m.mp4"), root.join("dst").join("m.mp4"));
        fs::create_dir_all(root.join("dst")).unwrap();
        fs::write(&from, b"video").unwrap();
        let modified = SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1_000_000_000);
        fs::OpenOptions::new().write(true).open(&from).unwrap().set_modified(modified).unwrap();
        let mut permissions = fs::metadata(&from).unwrap().permissions();
        permissions.set_readonly(true);
        fs::set_permissions(&from, permissions).unwrap();

        copy_then_delete(&from, &to).unwrap();

        assert!(!from.exists());
        assert_eq!(fs::read(&to).unwrap(), b"video");
        assert_eq!(fs::metadata(&to).unwrap().modified().unwrap(), modified);
        assert!(fs::metadata(&to).unwrap().permissions().readonly());
        assert_eq!(fs::read_dir(root.join("dst")).unwrap().count(), 1);
        discard(&to);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_copy_that_cannot_be_put_in_place_leaves_the_original_and_no_leftovers() {
        let root = scratch("copy_fail");
        let (from, to) = (root.join("m.mp4"), root.join("dst").join("m.mp4"));
        fs::create_dir_all(root.join("dst")).unwrap();
        fs::write(&from, b"new").unwrap();
        fs::write(&to, b"precious").unwrap();

        assert!(copy_then_delete(&from, &to).is_err());

        assert_eq!(fs::read(&from).unwrap(), b"new");
        assert_eq!(fs::read(&to).unwrap(), b"precious");
        assert_eq!(fs::read_dir(root.join("dst")).unwrap().count(), 1);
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
