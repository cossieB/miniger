use crate::{AppError, logger::CrashLogger};
use ffmpeg_sidecar::command::{FfmpegCommand, ffmpeg_is_installed};
use std::{path::PathBuf, sync::Arc};
use tauri::Manager;
use tokio::task::JoinSet;

#[tauri::command]
pub async fn generate_thumbnails(
    app_handle: tauri::AppHandle,
    videos: Vec<super::F>,
    lock: tauri::State<'_, super::ProcessingLock>,
) -> Result<(), AppError> {
    let _guard = lock.0.lock().await;

    if !ffmpeg_is_installed() {
        return Err(AppError::new("FFMPEG is not installed".to_string()));
    }

    let dir = Arc::new(
        app_handle
            .path()
            .app_data_dir()
            .unwrap_or_log_fatal()
            .join("images/thumbs"),
    );

    let concurrency = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4);

    let mut videos_iter = videos.into_iter();
    let mut set = JoinSet::new();

    for video in videos_iter.by_ref().take(concurrency) {
        let dir = Arc::clone(&dir);
        set.spawn(generate_one(dir, video));
    }

    while let Some(_) = set.join_next().await {
        if let Some(video) = videos_iter.next() {
            let dir = Arc::clone(&dir);
            set.spawn(generate_one(dir, video));
        }
    }
    Ok(())
}

async fn generate_one(dir: Arc<PathBuf>, video: super::F) {
    let out_path = dir.join(format!("{}.webp", video.filmId));
    if is_non_empty_file(&out_path) {
        return;
    }

    for ts in ["00:02:00", "00:00:05", "00:00:00"] {
        match try_extract_frame(video.path.clone(), out_path.clone(), ts).await {
            Ok(true) => return, // success, thumbnail written
            Ok(false) => {
                eprintln!(
                    "ffmpeg produced no output for {} at {}, trying next timestamp",
                    video.filmId, ts
                );
            }
            Err(e) => {
                eprintln!(
                    "ffmpeg failed for {} at {}: {:?}, trying next timestamp",
                    video.filmId, ts, e
                );
            }
        }
    }

    eprintln!(
        "giving up on thumbnail for {} after all timestamps failed",
        video.filmId
    );
}

async fn try_extract_frame(
    src: String,
    out_path: PathBuf,
    timestamp: &'static str,
) -> std::io::Result<bool> {
    tokio::task::spawn_blocking(move || -> std::io::Result<bool> {
        // still ends in .webp, so ffmpeg picks the right format
        let tmp_path = out_path.with_extension("tmp.webp");

        let mut cmd = FfmpegCommand::new();
        cmd.hide_banner()
            .create_no_window()
            .overwrite()
            .args(["-ss", timestamp])
            .input(&src)
            .args(["-an", "-vf", "scale='min(1280,iw)':-2", "-vframes", "1"])
            .output(&tmp_path);

        let mut child = cmd.spawn()?;

        child
            .iter()
            .map_err(|e| std::io::Error::other(e.to_string()))?
            .for_each(|_event| {});

        let status = child.wait()?;

        if status.success() && is_non_empty_file(&tmp_path) {
            std::fs::rename(&tmp_path, &out_path)?;
            Ok(true)
        } else {
            let _ = std::fs::remove_file(&tmp_path);
            Ok(false)
        }
    })
    .await
    .unwrap_or_else(|e| {
        Err(std::io::Error::new(
            std::io::ErrorKind::Other,
            e.to_string(),
        ))
    })
}

fn is_non_empty_file(path: &std::path::Path) -> bool {
    std::fs::metadata(path)
        .map(|m| m.is_file() && m.len() > 0)
        .unwrap_or(false)
}
