use tauri_plugin_log::log::error;

use crate::{blocking, AppError};

/// Moves the files to the trash and returns the ones that made it (the caller only forgets those).
#[tauri::command]
pub async fn recycle(paths: Vec<String>) -> Result<Vec<String>, AppError> {
    blocking(move || {
        paths
            .into_iter()
            .filter_map(|path| recycle_item(path).ok())
            .collect()
    })
    .await
}

fn recycle_item(path: String) -> Result<String, AppError> {
    let result = trash::delete(&path);
    match result {
        Ok(_) => Ok(path),
        Err(e) => {
            println!("{:#?}", e);
            match e {
                trash::Error::Unknown { description } => Err(AppError::new(description)),
                trash::Error::Os { description, .. } => Err(AppError::new(description)),
                trash::Error::CouldNotAccess { .. } => {
                    error!(
                        "The target does not exist or the process has insufficient permissions to access it: {path}"
                    );
                    return Err(AppError::new(String::from(
                        "The target does not exist or the process has insufficient permissions to access it",
                    )));
                }
                _ => {
                    error!("Could not move item to trash. Please do so manually: {path}");
                    return Err(AppError::new(String::from(
                        "Could not move item to trash. Please do so manually.",
                    )));
                }
            }
        }
    }
}
