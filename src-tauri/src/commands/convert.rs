use std::{path::Path, process::Stdio};

use ffmpeg_sidecar::paths::ffmpeg_path;
use tauri_plugin_log::log;
use tokio::process::Command;

use crate::AppError;

/// Re-encodes `src` to H.264 at `dest` and returns once ffmpeg has actually finished.
///
/// Uses the same ffmpeg as the rest of the app (the sidecar next to the executable, falling
/// back to `ffmpeg` on PATH) and runs it directly: no terminal window, no shell, so file names
/// can't be misread as shell or AppleScript syntax. An existing destination is never overwritten.
#[tauri::command]
pub async fn transcode(src: String, dest: String) -> Result<(), AppError> {
    if Path::new(&src) == Path::new(&dest) {
        return Err(AppError::new("Source and destination are the same file".to_string()));
    }
    if Path::new(&dest).exists() {
        return Err(AppError::new(format!("Destination already exists: {dest}")));
    }

    let mut cmd = Command::new(ffmpeg_path());
    cmd.args(["-nostdin", "-hide_banner", "-loglevel", "error", "-n", "-i"])
        .arg(&src)
        .args(["-c:v", "libx264", "-preset", "fast", "-crf", "23", "-c:a", "copy"])
        .arg(&dest)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.as_std_mut().creation_flags(0x08000000); // CREATE_NO_WINDOW
    }

    let output = cmd.output().await.map_err(|e| {
        log::error!("could not start ffmpeg: {e}");
        AppError::new("Could not start FFMPEG. Is it installed?".to_string())
    })?;

    if output.status.success() {
        return Ok(());
    }

    // `-n` guarantees `dest` did not exist before, so anything there is a partial file of ours
    let _ = std::fs::remove_file(&dest);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let reason = stderr
        .lines()
        .rev()
        .find(|line| !line.trim().is_empty())
        .unwrap_or("unknown error");
    log::error!("ffmpeg failed for {src}: {reason}");
    Err(AppError::new(format!("ffmpeg failed: {reason}")))
}
