//! Gizmobit desktop shell. All tool logic lives in the web frontend (shared with the website);
//! this crate only adds what a browser cannot do: a global shortcut, a quick-launcher window,
//! a tray icon, and native save dialogs.
mod context;
mod files;
mod selection;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

const LAUNCHER: &str = "launcher";

pub(crate) fn show_main(app: &AppHandle) {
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

const EDITOR: &str = "editor";
#[derive(Default)]
pub struct EditorMode(pub std::sync::Mutex<String>);

/// The floating wheel/editor: a transparent borderless window that appears at the cursor, with no app chrome around it.
fn place_editor(app: &AppHandle, mode: &str) {
    let Some(w) = app.get_webview_window(EDITOR) else { return };
    let cursor = app.cursor_position().ok();
    let mon = cursor.as_ref().and_then(|c| app.monitor_from_point(c.x, c.y).ok().flatten()).or_else(|| app.primary_monitor().ok().flatten());
    let Some(m) = mon else { return };
    let sf = m.scale_factor();
    let (mx, my, mw, mh) = (m.position().x as f64 / sf, m.position().y as f64 / sf, m.size().width as f64 / sf, m.size().height as f64 / sf);
    let (ww, wh) = if mode == "wheel" { (460.0, 460.0) } else { (700.0_f64.min(mw - 20.0), 860.0_f64.min(mh - 40.0)) };
    let (x, y) = if mode == "wheel" {
        let (cx, cy) = cursor.map(|c| (c.x / sf, c.y / sf)).unwrap_or((mx + mw / 2.0, my + mh / 2.0));
        ((cx - ww / 2.0).clamp(mx, mx + mw - ww), (cy - wh / 2.0).clamp(my, my + mh - wh))
    } else { (mx + (mw - ww) / 2.0, my + (mh - wh) / 2.0) };
    let _ = w.set_size(LogicalSize::new(ww, wh));
    let _ = w.set_position(LogicalPosition::new(x, y));
    *app.state::<EditorMode>().0.lock().unwrap() = mode.to_string();
}
pub(crate) fn show_editor(app: &AppHandle, mode: &str) {
    place_editor(app, mode);
    if let Some(w) = app.get_webview_window(EDITOR) { let _ = w.show(); let _ = w.set_focus(); }
}
#[tauri::command]
fn editor_layout(app: AppHandle, mode: String) { if mode == "wheel" || mode == "sheet" { place_editor(&app, &mode); } }
#[tauri::command]
fn hide_editor(app: AppHandle) { if let Some(w) = app.get_webview_window(EDITOR) { let _ = w.hide(); } }

const DOCK: &str = "dock";
const DOCK_TAB: (f64, f64) = (14.0, 260.0);
const DOCK_OPEN: (f64, f64) = (460.0, 460.0);

fn place_dock(app: &AppHandle, expanded: bool) {
    let Some(w) = app.get_webview_window(DOCK) else { return };
    let Ok(Some(m)) = w.current_monitor().or_else(|_| app.primary_monitor()) else { return };
    let sf = m.scale_factor(); let (mw, mh) = (m.size().width as f64 / sf, m.size().height as f64 / sf);
    let (mx, my) = (m.position().x as f64 / sf, m.position().y as f64 / sf);
    let (dw, dh) = if expanded { DOCK_OPEN } else { DOCK_TAB };
    let _ = w.set_size(LogicalSize::new(dw, dh));
    let _ = w.set_position(LogicalPosition::new(mx + mw - dw, my + (mh - dh) / 2.0));
}

/// The dock is a thin tab on the screen edge. Dragging a file onto it expands it into the wheel.
#[tauri::command]
fn dock_expand(app: AppHandle, expanded: bool) { place_dock(&app, expanded); }

#[tauri::command]
fn set_dock_enabled(app: AppHandle, enabled: bool) {
    if let Some(w) = app.get_webview_window(DOCK) { if enabled { place_dock(&app, false); let _ = w.show(); } else { let _ = w.hide(); } }
}

#[tauri::command]
fn install_context_actions(app: AppHandle) -> Result<String, String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    context::install(&home, None)
}

pub fn run() {
    // `gizmobit --install-actions <dir>` writes the file-manager entries to <dir> and exits (used by tests and packagers).
    let argv: Vec<String> = std::env::args().collect();
    if let Some(i) = argv.iter().position(|a| a == "--install-actions") {
        let dir = argv.get(i + 1).map(std::path::PathBuf::from);
        let home = std::env::var("HOME").map(std::path::PathBuf::from).unwrap_or_default();
        match context::install(&home, dir) { Ok(m) => { println!("{m}"); std::process::exit(0) } Err(e) => { eprintln!("{e}"); std::process::exit(1) } }
    }

    // Cmd/Ctrl + Shift + Space. Fixed in the beta; see docs/DESKTOP.md.
    let shortcut = Shortcut::new(Some(Modifiers::SUPER | Modifiers::SHIFT), Code::Space);
    #[cfg(not(target_os = "macos"))]
    let shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space);

    let app = tauri::Builder::default()
        .manage(files::Allowed::default())
        .manage(files::Pending::default())
        .manage(EditorMode::default())
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let (paths, action) = files::parse_args(&argv);
            if paths.is_empty() { show_main(app); } else { files::deliver(app, paths, action); }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, sc, event| {
                    if sc == &shortcut && event.state() == ShortcutState::Pressed {
                        // Selected files (Finder, or copied files) get the wheel at the cursor; with nothing selected the search launcher opens.
                        let app = app.clone();
                        std::thread::spawn(move || {
                            let files = selection::selected_files();
                            if files.is_empty() { toggle_launcher(&app); } else { files::deliver(&app, files, Some("wheel".into())); }
                        });
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![hide_launcher, open_route, debug_report, files::take_pending, files::open_files, files::read_file, editor_layout, hide_editor, files::save_next_to, dock_expand, set_dock_enabled, install_context_actions])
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

            // The floating wheel/editor window, created hidden so the shortcut feels instant.
            let editor = WebviewWindowBuilder::new(app, EDITOR, WebviewUrl::App("editor/".into()))
                .title("Gizmobit").inner_size(460.0, 460.0).resizable(false).decorations(false).transparent(true)
                .always_on_top(true).skip_taskbar(true).shadow(false).visible(false).build()?;
            let ed = editor.clone(); let eh = app.handle().clone();
            editor.on_window_event(move |e| {
                // A wheel dismisses itself when you click elsewhere; an open editor stays until you close it.
                if let WindowEvent::Focused(false) = e { if eh.state::<EditorMode>().0.lock().unwrap().as_str() == "wheel" { let _ = ed.hide(); } }
            });

            // Edge dock: a thin always-on-top tab that turns into the wheel when a file is dragged onto it.
            if std::env::var("GIZMOBIT_NO_DOCK").is_err() {
                let dock = WebviewWindowBuilder::new(app, DOCK, WebviewUrl::App("dock/".into()))
                    .title("Gizmobit dock").inner_size(DOCK_TAB.0, DOCK_TAB.1).resizable(false).decorations(false)
                    .always_on_top(true).skip_taskbar(true).focused(false).shadow(false).visible(true).build()?;
                let _ = dock.set_ignore_cursor_events(false);
                place_dock(app.handle(), false);
            }

            // Files from deep links (Finder actions) and from the command line this instance was started with.
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let h = app.handle().clone();
                app.deep_link().on_open_url(move |e| {
                    let (mut paths, mut action) = (vec![], None);
                    for u in e.urls() { if let Some((a, p)) = files::parse_url(u.as_str()) { paths.push(p); if a.is_some() { action = a; } } }
                    files::deliver(&h, paths, action);
                });
            }
            let (paths, action) = files::parse_args(&std::env::args().collect::<Vec<_>>());
            if !paths.is_empty() { files::deliver(app.handle(), paths, action); }

            // Opt-in smoke test of the real webview: the frontend runs checks and reports via debug_report.
            if std::env::var("GIZMOBIT_SELFTEST").is_ok() {
                let h = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(4));
                    let _ = h.emit_to("main", "self-test", std::env::var("GIZMOBIT_SELFTEST_FILE").ok());
                });
            }

            let show = MenuItem::with_id(app, "show", "Show Gizmobit", true, None::<&str>)?;
            let quick = MenuItem::with_id(app, "launcher", "Quick launcher", true, None::<&str>)?;
            let wheelm = MenuItem::with_id(app, "wheel", "Wheel for selected files", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &wheelm, &quick, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("Gizmobit")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main(app),
                    "launcher" => toggle_launcher(app),
                    "wheel" => { let app = app.clone(); std::thread::spawn(move || { let f = selection::selected_files(); if f.is_empty() { toggle_launcher(&app) } else { files::deliver(&app, f, Some("wheel".into())) } }); }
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
        .build(tauri::generate_context!())
        .expect("error while building Gizmobit");

    app.run(|handle, event| {
        // macOS "Open with Gizmobit" / drop on the Dock icon
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = &event {
            let paths: Vec<std::path::PathBuf> = urls.iter().filter_map(|u| files::parse_url(u.as_str()).map(|(_, p)| p)).collect();
            files::deliver(handle, paths, None);
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (handle, event);
    });
}
