//! Gizmobit desktop shell. All tool logic lives in the web frontend (shared with the website);
//! this crate only adds what a browser cannot do: a global shortcut, a quick-launcher window,
//! a tray icon, and native save dialogs.
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

const LAUNCHER: &str = "launcher";

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn toggle_launcher(app: &AppHandle) {
    let Some(w) = app.get_webview_window(LAUNCHER) else { return };
    if w.is_visible().unwrap_or(false) {
        let _ = w.hide();
    } else {
        let _ = w.center();
        let _ = w.show();
        let _ = w.set_focus();
        let _ = app.emit_to(LAUNCHER, "launcher-shown", ());
    }
}

#[tauri::command]
fn hide_launcher(app: AppHandle) {
    if let Some(w) = app.get_webview_window(LAUNCHER) {
        let _ = w.hide();
    }
}

/// Frontend diagnostics to stderr. Used by the opt-in self-test (GIZMOBIT_SELFTEST=1); harmless otherwise.
#[tauri::command]
fn debug_report(msg: String) {
    eprintln!("[frontend] {msg}");
}

/// Launcher picked something: close it, bring the main window forward, tell it where to go.
#[tauri::command]
fn open_route(app: AppHandle, href: String) {
    // Only in-app paths are allowed through; anything else is ignored.
    if !href.starts_with('/') || href.starts_with("//") || href.contains("..") {
        return;
    }
    hide_launcher(app.clone());
    show_main(&app);
    let _ = app.emit_to("main", "open-route", href);
}

pub fn run() {
    // Cmd/Ctrl + Shift + Space. Fixed in the beta; see docs/DESKTOP.md.
    let shortcut = Shortcut::new(Some(Modifiers::SUPER | Modifiers::SHIFT), Code::Space);
    #[cfg(not(target_os = "macos"))]
    let shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space);

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, sc, event| {
                    if sc == &shortcut && event.state() == ShortcutState::Pressed {
                        toggle_launcher(app);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![hide_launcher, open_route, debug_report])
        .setup(move |app| {
            // Created hidden at start so the shortcut feels instant.
            let launcher = WebviewWindowBuilder::new(app, LAUNCHER, WebviewUrl::App("launcher/".into()))
                .title("Gizmobit quick launcher")
                .inner_size(640.0, 460.0)
                .resizable(false)
                .decorations(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .visible(false)
                .center()
                .build()?;
            let l = launcher.clone();
            launcher.on_window_event(move |e| {
                if let WindowEvent::Focused(false) = e {
                    let _ = l.hide();
                }
            });

            // A shortcut that is already taken by another app must not stop the app from starting.
            if let Err(e) = app.global_shortcut().register(shortcut) {
                eprintln!("gizmobit: could not register the launcher shortcut: {e}");
            }

            // Opt-in smoke test of the real webview: the frontend runs checks and reports via debug_report.
            if std::env::var("GIZMOBIT_SELFTEST").is_ok() {
                let h = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(4));
                    let _ = h.emit_to("main", "self-test", ());
                });
            }

            let show = MenuItem::with_id(app, "show", "Show Gizmobit", true, None::<&str>)?;
            let quick = MenuItem::with_id(app, "launcher", "Quick launcher", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quick, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("Gizmobit")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main(app),
                    "launcher" => toggle_launcher(app),
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Keep running in the tray when the main window is closed (macOS / Windows).
            // Linux tray support varies by desktop, so there closing the window quits.
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
            #[cfg(not(any(target_os = "macos", target_os = "windows")))]
            let _ = (window, event);
        })
        .run(tauri::generate_context!())
        .expect("error while running Gizmobit");
}
