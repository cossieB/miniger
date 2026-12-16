use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WindowEvent};

use crate::logger::logger;

pub fn create_window(app: &AppHandle, label: &str, url: &str, options: super::WindowSettings) {
    let builder = WebviewWindow::builder(app, label, WebviewUrl::App(url.into()));
    let mut builder = builder
        .title(options.title)
        .maximized(options.maximized)
        .inner_size(options.width, options.height)
        .always_on_top(options.always_on_top)
        .minimizable(options.minimizable)
        .maximizable(options.maximizable)
        .resizable(options.resizable);

    // WebviewWindowBuilder::drag_and_drop only exists on Windows (Tauri 2.13); ungated, the app fails to compile elsewhere
    #[cfg(windows)]
    {
        builder = builder.drag_and_drop(options.drag_drop_enabled);
    }

    if options.center {
        builder = builder.center();
    }
    let window = builder.build();

    match window {
        Ok(window) => {
            if options.disable_main {
                if let Some(main_window) = app.get_webview_window("main") {
                    let _ = main_window.set_enabled(false);
                    // `Destroyed` fires however the window goes away, including destroy() from JS,
                    // which never emits close-requested and used to leave the main window disabled for good
                    window.on_window_event(move |event| {
                        if let WindowEvent::Destroyed = event {
                            let _ = main_window.set_enabled(true);
                        }
                    });
                }
            }
        }
        Err(error) => match error {
            tauri::Error::WindowLabelAlreadyExists(_)
            | tauri::Error::WebviewLabelAlreadyExists(_) => {
                let existing_window = app.get_webview_window(label);
                if let Some(existing) = existing_window {
                    let _ = existing.set_focus();
                }
            }
            _ => {
                let _ = app.emit_to(
                    "main",
                    "set-status",
                    "Could not open window. Please try again",
                );
                logger(app, error.to_string().as_bytes());
            }
        },
    }
}
