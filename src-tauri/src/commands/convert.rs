use std::{path::Path, process::Stdio};

use ffmpeg_sidecar::paths::ffmpeg_path;
use serde::Deserialize;
use tauri_plugin_log::log;
use tokio::process::Command;

use crate::AppError;

const DEFAULT_CRF: u8 = 23;
const DEFAULT_PRESET: &str = "fast";
const PRESETS: [&str; 9] = [
    "ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow", "slower", "veryslow",
];

/// How a video is re-encoded. Anything left out keeps ffmpeg's behaviour from before these
/// options existed: CRF 23, the `fast` preset, the original size and the audio copied as is.
#[derive(Debug, Default, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase", default)]
pub struct TranscodeOptions {
    /// x264 constant rate factor, 0 to 51: lower is better quality and a bigger file
    crf: Option<u8>,
    /// x264 preset: slower presets make smaller files at the same quality
    preset: Option<String>,
    /// shrink videos taller than this (never enlarges), keeping the aspect ratio
    max_height: Option<u32>,
    /// `copy` keeps the original audio, `aac` re-encodes it for players that can't handle it
    audio: Option<String>,
}

/// The ffmpeg arguments that go between the input and the output file.
fn encode_args(options: &TranscodeOptions) -> Result<Vec<String>, AppError> {
    let crf = options.crf.unwrap_or(DEFAULT_CRF);
    if crf > 51 {
        return Err(AppError::new(format!("Quality must be between 0 and 51, not {crf}")));
    }
    let preset = options.preset.as_deref().unwrap_or(DEFAULT_PRESET);
    if !PRESETS.contains(&preset) {
        return Err(AppError::new(format!("Unknown encoding speed: {preset}")));
    }

    let mut args: Vec<String> = ["-c:v", "libx264", "-preset", preset, "-crf"]
        .iter()
        .map(|arg| arg.to_string())
        .collect();
    args.push(crf.to_string());

    match options.max_height {
        None | Some(0) => {}
        Some(height) if (120..=4320).contains(&height) => {
            // `-2` keeps the width even, which x264 needs; `min` stops small videos being enlarged
            args.push("-vf".to_string());
            args.push(format!("scale=-2:min({height}\\,ih)"));
        }
        Some(height) => return Err(AppError::new(format!("Unsupported video height: {height}"))),
    }

    match options.audio.as_deref().unwrap_or("copy") {
        "copy" => args.extend(["-c:a", "copy"].map(String::from)),
        "aac" => args.extend(["-c:a", "aac", "-b:a", "192k"].map(String::from)),
        other => return Err(AppError::new(format!("Unknown audio setting: {other}"))),
    }
    Ok(args)
}

/// Re-encodes `src` to H.264 at `dest` and returns once ffmpeg has actually finished.
///
/// Uses the same ffmpeg as the rest of the app (the sidecar next to the executable, falling
/// back to `ffmpeg` on PATH) and runs it directly: no terminal window, no shell, so file names
/// can't be misread as shell or AppleScript syntax. An existing destination is never overwritten.
#[tauri::command]
pub async fn transcode(
    src: String,
    dest: String,
    options: Option<TranscodeOptions>,
) -> Result<(), AppError> {
    let encoding = encode_args(&options.unwrap_or_default())?;
    if Path::new(&src) == Path::new(&dest) {
        return Err(AppError::new("Source and destination are the same file".to_string()));
    }
    if Path::new(&dest).exists() {
        return Err(AppError::new(format!("Destination already exists: {dest}")));
    }

    let mut cmd = Command::new(ffmpeg_path());
    cmd.args(["-nostdin", "-hide_banner", "-loglevel", "error", "-n", "-i"])
        .arg(&src)
        .args(&encoding)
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

#[cfg(test)]
mod tests {
    use super::*;

    fn args(options: TranscodeOptions) -> Vec<String> {
        encode_args(&options).ok().expect("options should be accepted")
    }

    fn rejected(options: TranscodeOptions) -> bool {
        encode_args(&options).is_err()
    }

    #[test]
    fn no_options_encode_the_way_it_always_did() {
        assert_eq!(
            args(TranscodeOptions::default()),
            ["-c:v", "libx264", "-preset", "fast", "-crf", "23", "-c:a", "copy"]
        );
    }

    #[test]
    fn quality_speed_and_audio_can_be_chosen() {
        let options = TranscodeOptions {
            crf: Some(18),
            preset: Some("slow".into()),
            audio: Some("aac".into()),
            ..Default::default()
        };
        assert_eq!(
            args(options),
            ["-c:v", "libx264", "-preset", "slow", "-crf", "18", "-c:a", "aac", "-b:a", "192k"]
        );
    }

    #[test]
    fn a_maximum_height_only_ever_shrinks_the_video() {
        let options = TranscodeOptions { max_height: Some(720), ..Default::default() };
        let args = args(options);
        let at = args.iter().position(|a| a == "-vf").expect("a scale filter");
        assert_eq!(args[at + 1], "scale=-2:min(720\\,ih)");

        // 0 means "keep the original size"
        let options = TranscodeOptions { max_height: Some(0), ..Default::default() };
        assert!(!self::args(options).contains(&"-vf".to_string()));
    }

    #[test]
    fn values_ffmpeg_would_choke_on_are_rejected() {
        assert!(rejected(TranscodeOptions { crf: Some(52), ..Default::default() }));
        assert!(rejected(TranscodeOptions { preset: Some("warp".into()), ..Default::default() }));
        assert!(rejected(TranscodeOptions { audio: Some("flac".into()), ..Default::default() }));
        assert!(rejected(TranscodeOptions { max_height: Some(5), ..Default::default() }));
        assert!(rejected(TranscodeOptions { max_height: Some(99999), ..Default::default() }));
    }

    #[test]
    fn options_arrive_from_the_frontend_in_camel_case() {
        let options: TranscodeOptions =
            serde_json::from_str(r#"{"crf":28,"preset":"veryfast","maxHeight":480,"audio":"copy"}"#).unwrap();
        assert_eq!(options.crf, Some(28));
        assert_eq!(options.max_height, Some(480));
        // a null from the frontend means "not set"
        let options: TranscodeOptions = serde_json::from_str(r#"{"maxHeight":null}"#).unwrap();
        assert_eq!(options.max_height, None);
    }
}
