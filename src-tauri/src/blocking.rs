use crate::AppError;

/// Runs blocking work (file system access, child processes, downloads) on a dedicated thread.
///
/// Tauri runs a plain `fn` command on the main thread, so anything slow in one freezes the whole UI,
/// and blocking inside an `async fn` ties up one of the async runtime's few workers. A panic inside
/// `f` comes back as an `AppError` instead of taking the app down.
pub async fn blocking<T, F>(f: F) -> Result<T, AppError>
where
    F: FnOnce() -> T + Send + 'static,
    T: Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| AppError::new(format!("Background task failed: {e}")))
}
