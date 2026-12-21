use crate::window;
use tauri::menu::MenuEvent;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_opener::open_path;

pub fn handle_menu_event(app: &AppHandle, event: MenuEvent) {
    match event.id().as_ref() {
        "transcode" => {
            window::create_window(
                &app,
                "transcode",
                "/transcode",
                window::WindowSettings {
                    title: "Convert Videos".into(),
                    maximized: true,
                    // on Windows the window only gets the dropped paths with this on
                    drag_drop_enabled: true,
                    ..Default::default()
                },
            );
        }
        "settings" => {
            window::create_window(
                &app,
                "settings",
                "/settings",
                window::WindowSettings {
                    always_on_top: true,
                    height: 760_f64,
                    width: 820_f64,
                    maximizable: false,
                    minimizable: false,
                    title: "Settings".into(),
                    ..Default::default()
                },
            );
        }
        "convert_playlist" => {
            window::create_window(
                &app,
                "convert",
                "/convert",
                window::WindowSettings {
                    always_on_top: true,
                    height: 300_f64,
                    width: 600_f64,
                    maximizable: false,
                    minimizable: false,
                    title: "Convert Playlist".into(),
                    ..Default::default()
                },
            );
        }
        "open_drag_drop" => {
            window::create_window(
                &app,
                "drag-drop",
                "/dragdrop",
                window::WindowSettings {
                    title: "Drop Files".into(),
                    drag_drop_enabled: true,
                    ..Default::default()
                },
            );
        }
        "thumbs" => {
            window::create_window(
                &app,
                "thumbs",
                "/thumbs",
                window::WindowSettings {
                    maximized: true,
                    title: "Thumbnails".into(),
                    ..Default::default()
                },
            );
        }
        "data_dir" => {
            let dir = app.path().app_data_dir();
            if let Ok(dir) = dir {
                let _ = open_path(dir, None::<&str>);
            }
        }
        "ffmpeg_version" => {
            window::create_window(
                &app,
                "ffmpeg_version",
                "/ffmpeg_version",
                window::WindowSettings {
                    title: "FFMPEG".into(),
                    height: 300_f64,
                    width: 600_f64,
                    disable_main: false,
                    ..Default::default()
                },
            );
        }
        "tmdb" => {
            window::create_window(
                &app,
                "TMDB",
                "/tmdb",
                window::WindowSettings {
                    height: 720_f64,
                    width: 1280_f64,
                    resizable: false,
                    title: "The Movie Database".into(),
                    ..Default::default()
                },
            );
        }
        _ => {
            let _ = app.emit_to("main", &event.id.as_ref(), 1);
        }
    }
}
