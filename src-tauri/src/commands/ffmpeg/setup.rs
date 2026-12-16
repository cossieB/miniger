use ffmpeg_sidecar::{
    download::{FfmpegDownloadProgressEvent, auto_download_with_progress},
    ffprobe::ffprobe_version,
    version::ffmpeg_version,
};
use serde::{Deserialize, Serialize};
use tauri::Emitter;

use crate::{blocking, AppError};

#[tauri::command]
pub async fn download_ffmpeg_if_missing(app_handle: tauri::AppHandle) -> Result<(), AppError> {
    // the download is a long blocking call; keep it off the async workers
    blocking(move || auto_download_with_progress(|event| match event {
        FfmpegDownloadProgressEvent::Starting => {
            let _ = app_handle.emit_to("main","set-status", "Downloading Ffmpeg...");
            let _ = app_handle.emit("ffmpeg_progress", Status{
                downloaded: 0,
                is_downloading: true,
                total: 0
            });
        }
        FfmpegDownloadProgressEvent::Downloading {
            total_bytes,
            downloaded_bytes,
        } => {
            let _ = app_handle.emit(
                "ffmpeg_progress",
                Status {
                    downloaded: downloaded_bytes,
                    total: total_bytes,
                    is_downloading: true
                },
            );
        }
        FfmpegDownloadProgressEvent::UnpackingArchive => {
            let _ = app_handle.emit("set-status", "Extractive Archive...");
        }
        FfmpegDownloadProgressEvent::Done => {
            let _ = app_handle.emit("set-status", "✔️ Ffmpeg succesfully installed. Please restart the app for the changes to be reflected.");
        }
    })
    .map_err(|e| AppError::new(format!("Error downloading ffmpeg: {:?}", e))))
    .await?
}

#[tauri::command]
pub async fn ffmpeg_details() -> Result<FfmpegVersion, AppError> {
    // runs ffmpeg and ffprobe to read their versions
    blocking(|| FfmpegVersion {
        ffprobe: ffprobe_version().unwrap_or_default(),
        ffmpeg: ffmpeg_version().unwrap_or_default(),
    })
    .await
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all="camelCase")]
struct Status {
    downloaded: u64,
    total: u64,
    is_downloading: bool
}

#[derive(Serialize, Deserialize)]
pub struct FfmpegVersion {
    pub ffprobe: String,
    pub ffmpeg: String,
}