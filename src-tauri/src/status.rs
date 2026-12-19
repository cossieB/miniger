//! Status updates for the main window's status bar and notifications.
//!
//! The frontend is told what *kind* of message it is, so the wording of a message never decides
//! how it is shown (spinner, toast or error).

use serde::Serialize;
use tauri::{AppHandle, Emitter};

/// Name of the event the frontend listens for (see `src/events/mainWindow.ts`).
pub const STATUS_EVENT: &str = "status";

#[derive(Serialize, Clone, Copy, Debug)]
#[serde(rename_all = "lowercase")]
pub enum StatusKind {
    /// Work in progress: shown with a spinner until a result arrives.
    Progress,
    /// Something finished: a toast that fades into the notification list.
    Info,
    /// Something worked only partly: stays until dismissed.
    Warning,
    /// Something failed: stays until dismissed.
    Error,
}

#[derive(Serialize, Clone, Debug)]
pub struct StatusEvent {
    kind: StatusKind,
    message: String,
}

impl StatusEvent {
    pub fn new(kind: StatusKind, message: impl Into<String>) -> Self {
        Self { kind, message: message.into() }
    }
}

/// Sends a status update to the main window.
pub fn to_main(app: &AppHandle, kind: StatusKind, message: impl Into<String>) {
    let _ = app.emit_to("main", STATUS_EVENT, StatusEvent::new(kind, message));
}

/// Sends a status update to every window (the main window and, for example, the FFmpeg window).
pub fn to_all(app: &AppHandle, kind: StatusKind, message: impl Into<String>) {
    let _ = app.emit(STATUS_EVENT, StatusEvent::new(kind, message));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serialises_as_lowercase_kind_and_message() {
        let json = serde_json::to_string(&StatusEvent::new(StatusKind::Progress, "Working")).unwrap();
        assert_eq!(json, r#"{"kind":"progress","message":"Working"}"#);
        let json = serde_json::to_string(&StatusEvent::new(StatusKind::Warning, "Careful")).unwrap();
        assert_eq!(json, r#"{"kind":"warning","message":"Careful"}"#);
    }
}
