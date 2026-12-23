//! Flick desktop shell. All tool logic lives in the web frontend (shared with the website);
//! this crate only adds what a browser cannot do: a global shortcut, a quick-launcher window,
//! a tray icon, and native save dialogs.
mod context;
mod files;
mod selection;
mod layout;
mod drag;
mod triggers;
mod haptics;
mod latex;
#[cfg(target_os = "macos")]
mod mac;
mod updater;
mod system;
#[cfg(any(windows, test))]
#[cfg_attr(not(windows), allow(dead_code, non_snake_case))]
mod system_win;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use std::sync::{atomic::{AtomicBool, Ordering}, Mutex};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

const LAUNCHER: &str = "launcher";

pub(crate) fn show_main(app: &AppHandle) {
    dock_icon(app, true);   // the Dock icon comes back while the window is open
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

pub(crate) const EDITOR: &str = "editor";
#[derive(Default)]
pub struct EditorMode(pub std::sync::Mutex<String>);

/// The cursor in logical points. On macOS the windowing layer reports it scaled by the *primary* screen, whichever screen it is on,
/// so dividing by that screen's factor is the only way to get it right with two displays of different density.
fn cursor_logical(app: &AppHandle) -> Option<(f64, f64)> {
    let c = app.cursor_position().ok()?;
    let sf = if cfg!(target_os = "macos") { app.primary_monitor().ok().flatten().map(|m| m.scale_factor()) } else { monitor_at(app, c.x, c.y).map(|m| m.1) }.unwrap_or(1.0);
    Some(layout::to_logical(c.x, c.y, sf))
}
/// The monitor under the cursor, as a logical rectangle.
fn monitor_under_cursor(app: &AppHandle) -> Option<layout::Rect> {
    if cfg!(target_os = "macos") {
        let (cx, cy) = cursor_logical(app)?;
        let rects: Vec<layout::Rect> = app.available_monitors().unwrap_or_default().iter().map(|m| { let s = m.scale_factor(); (m.position().x as f64 / s, m.position().y as f64 / s, m.size().width as f64 / s, m.size().height as f64 / s) }).collect();
        return layout::pick_monitor(cx, cy, &rects).map(|i| rects[i]);
    }
    let c = app.cursor_position().ok()?;
    monitor_at(app, c.x, c.y).map(|m| m.0)
}

/// Monitor under the physical point (else the primary one) as (logical rect, scale factor).
fn monitor_at(app: &AppHandle, px: f64, py: f64) -> Option<(layout::Rect, f64)> {
    let mons = app.available_monitors().unwrap_or_default();
    let phys: Vec<(f64, f64, f64, f64)> = mons.iter().map(|m| (m.position().x as f64, m.position().y as f64, m.size().width as f64, m.size().height as f64)).collect();
    let m = layout::pick_monitor(px, py, &phys).and_then(|i| mons.get(i).cloned()).or_else(|| app.primary_monitor().ok().flatten())?;
    let sf = m.scale_factor();
    Some(((m.position().x as f64 / sf, m.position().y as f64 / sf, m.size().width as f64 / sf, m.size().height as f64 / sf), sf))
}

/// The floating wheel/editor: a transparent borderless window that appears at the cursor, with no app chrome around it.
fn place_editor(app: &AppHandle, mode: &str) {
    let Some(w) = app.get_webview_window(EDITOR) else { return };
    let Some(mon) = monitor_under_cursor(app).or_else(|| monitor_at(app, 0.0, 0.0).map(|m| m.0)) else { return };
    let (mx, my, mw, mh) = mon;
    let ring = mode != "sheet";
    let (ww, wh) = if mode == "card" { (440.0, 300.0) } else if mode == "note" { (560.0, 72.0) } else if ring { (500.0, 500.0) } else { (700.0_f64.min(mw - 20.0), 860.0_f64.min(mh - 40.0)) };
    let (x, y) = if ring {
        let (cx, cy) = cursor_logical(app).unwrap_or((mx + mw / 2.0, my + mh / 2.0));
        layout::centred_on(cx, cy, ww, wh, mon)
    } else { (mx + (mw - ww) / 2.0, my + (mh - wh) / 2.0) };
    let _ = w.set_size(LogicalSize::new(ww, wh));
    let _ = w.set_position(LogicalPosition::new(x, y));
    *app.state::<EditorMode>().0.lock().unwrap() = mode.to_string();
}
pub(crate) fn show_editor(app: &AppHandle, mode: &str) {
    if app.get_webview_window(EDITOR).map_or(false, |w| !w.is_visible().unwrap_or(false)) { system::remember_front(); }
    place_editor(app, mode);
    if let Some(w) = app.get_webview_window(EDITOR) { let _ = w.show(); let _ = w.set_focus(); }
}
#[tauri::command]
fn editor_layout(app: AppHandle, mode: String) {
    if !["wheel", "empty", "sheet", "card", "note"].contains(&mode.as_str()) { return; }
    place_editor(&app, &mode);
    // A result can arrive after the wheel has gone (a screenshot, a measurement): bring the window back for it. A passing note never takes the keyboard.
    if let Some(w) = app.get_webview_window(EDITOR) { if !w.is_visible().unwrap_or(true) { let _ = w.show(); if mode != "note" { let _ = w.set_focus(); } } }
}
#[tauri::command]
fn hide_editor(app: AppHandle) { if let Some(w) = app.get_webview_window(EDITOR) { let _ = w.hide(); } }
/// Nothing is selected: the wheel of what the computer itself can do.
fn show_system_wheel(app: &AppHandle) {
    show_editor(app, "wheel");
    let _ = app.emit_to(EDITOR, "system-wheel", ());
}

const DOCK: &str = "dock";
const DOCK_TAB: (f64, f64) = (14.0, 260.0);
const DOCK_OPEN: (f64, f64) = (500.0, 500.0);

/// Where the expanded dock sits while a drag-with-Shift wheel is up (logical cursor position), else on the screen edge.
#[derive(Default)]
pub struct DockAnchor(pub Mutex<Option<(f64, f64)>>);
static DOCK_ENABLED: AtomicBool = AtomicBool::new(false);   // the edge tab is opt-in (Settings); the Shift-drag wheel still borrows the window
/// Bumped each time a drag wheel appears, so a late "mouse released" clean-up from the previous drag cannot hide a new one.
static DRAG_GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

fn place_dock(app: &AppHandle, expanded: bool) {
    let Some(w) = app.get_webview_window(DOCK) else { return };
    let (dw, dh) = if expanded { DOCK_OPEN } else { DOCK_TAB };
    let anchor = if expanded { *app.state::<DockAnchor>().0.lock().unwrap() } else { None };
    let _ = w.set_size(LogicalSize::new(dw, dh));
    if let Some((cx, cy)) = anchor {
        if let Some(mon) = monitor_under_cursor(app).or_else(|| monitor_at(app, 0.0, 0.0).map(|m| m.0)) { let (x, y) = layout::centred_on(cx, cy, dw, dh, mon); let _ = w.set_position(LogicalPosition::new(x, y)); return; }
    }
    let Ok(Some(m)) = w.current_monitor().or_else(|_| app.primary_monitor()) else { return };
    let sf = m.scale_factor(); let (mw, mh) = (m.size().width as f64 / sf, m.size().height as f64 / sf);
    let (mx, my) = (m.position().x as f64 / sf, m.position().y as f64 / sf);
    let _ = w.set_position(LogicalPosition::new(mx + mw - dw, my + (mh - dh) / 2.0));
}

/// Drag + Shift: bring the wheel up under the cursor without stealing focus from the drag.
pub(crate) fn begin_drag_wheel(app: &AppHandle) {
    let Some(w) = app.get_webview_window(DOCK) else { return };
    let Some(c) = cursor_logical(app) else { return };
    *app.state::<DockAnchor>().0.lock().unwrap() = Some(c);
    DRAG_GEN.fetch_add(1, Ordering::SeqCst);
    place_dock(app, true);
    let _ = w.show();
    // Tell the wheel straight away what is being dragged. Waiting for the OS "drag entered" event is what made it fail: the window
    // appears under a drag that is already in progress, so that event may never come, and the wheel stayed a thin tab.
    #[cfg(target_os = "macos")]
    let paths: Vec<String> = mac::dragged_paths().iter().map(|p| p.to_string_lossy().into_owned()).collect();
    #[cfg(not(target_os = "macos"))]
    let paths: Vec<String> = vec![];
    let _ = app.emit_to(DOCK, "dock-begin", paths);
}
/// While the Shift-drag wheel is up: where the pointer is, relative to the wheel window's top-left, in CSS pixels. The page does the hit
/// test and the host says when the button is released, so picking a move never depends on the OS delivering drag events to a window
/// that appeared in the middle of a drag.
pub(crate) fn dock_cursor(app: &AppHandle) {
    let Some(w) = app.get_webview_window(DOCK) else { return };
    let (Ok(c), Ok(p), Ok(sf)) = (app.cursor_position(), w.outer_position(), w.scale_factor()) else { return };
    // Both points in logical units before subtracting (see `cursor_logical` for why macOS needs the primary screen's factor).
    let (x, y) = if cfg!(target_os = "macos") {
        let Some((cx, cy)) = cursor_logical(app) else { return };
        (cx - p.x as f64 / sf, cy - p.y as f64 / sf)
    } else { ((c.x - p.x as f64) / sf, (c.y - p.y as f64) / sf) };
    let _ = app.emit_to(DOCK, "dock-cursor", serde_json::json!({ "x": x, "y": y }));
}
/// The mouse was released. If the drop already ran, the dock has collapsed itself; otherwise put it away.
pub(crate) fn end_drag_wheel(app: &AppHandle) {
    dock_cursor(app);
    let _ = app.emit_to(DOCK, "dock-release", ());
    // Waits off the watcher thread (so polling never stalls) and only acts if no newer drag wheel has appeared meanwhile.
    let gen = DRAG_GEN.load(Ordering::SeqCst);
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(450));
        if DRAG_GEN.load(Ordering::SeqCst) != gen { return; }
        if app.state::<DockAnchor>().0.lock().map(|mut a| a.take().is_some()).unwrap_or(false) {
            if DOCK_ENABLED.load(Ordering::Relaxed) { place_dock(&app, false); } else if let Some(w) = app.get_webview_window(DOCK) { let _ = w.hide(); }
        }
    });
}

/// The dock is a thin tab on the screen edge. Dragging a file onto it expands it into the wheel.
#[tauri::command]
fn dock_expand(app: AppHandle, expanded: bool) {
    if !expanded { app.state::<DockAnchor>().0.lock().unwrap().take(); }
    place_dock(&app, expanded);
    if !expanded && !DOCK_ENABLED.load(Ordering::Relaxed) { if let Some(w) = app.get_webview_window(DOCK) { let _ = w.hide(); } }
}

#[tauri::command]
fn set_dock_enabled(app: AppHandle, enabled: bool) {
    DOCK_ENABLED.store(enabled, Ordering::Relaxed);
    if let Some(w) = app.get_webview_window(DOCK) { if enabled { place_dock(&app, false); let _ = w.show(); } else { let _ = w.hide(); } }
}

#[tauri::command]
fn install_context_actions(app: AppHandle) -> Result<String, String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    context::install(&home, None)
}


// ---- trigger: shortcut, selection, permission -------------------------------------------------------------------
/// Default: Cmd+Shift+Space (macOS) / Ctrl+Shift+Space. Neither is a system default (input-source switching is Ctrl+Space
/// and Ctrl+Opt+Space; Spotlight is Cmd+Space). Change it in `settings.json` in the app config folder (`{"shortcut": "Alt+Shift+Space"}`),
/// with the GIZMOBIT_SHORTCUT environment variable, or through the `set_shortcut` command.
#[cfg(target_os = "macos")]
const DEFAULT_SHORTCUT: &str = "Super+Shift+Space";
#[cfg(not(target_os = "macos"))]
const DEFAULT_SHORTCUT: &str = "Control+Shift+Space";

#[derive(Default)]
pub struct CurrentShortcut(pub Mutex<String>);
pub(crate) static GRABBING: AtomicBool = AtomicBool::new(false);
static ASKED_ACCESSIBILITY: AtomicBool = AtomicBool::new(false);

fn settings_path(app: &AppHandle) -> Option<std::path::PathBuf> { app.path().app_config_dir().ok().map(|d| d.join("settings.json")) }

fn read_settings(app: &AppHandle) -> serde_json::Value {
    settings_path(app).and_then(|p| std::fs::read_to_string(p).ok()).and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_else(|| serde_json::json!({}))
}
/// Sets one key in settings.json without losing the others.
fn write_setting(app: &AppHandle, key: &str, value: serde_json::Value) {
    let mut v = read_settings(app);
    if let Some(o) = v.as_object_mut() { o.insert(key.to_string(), value); }
    if let Some(p) = settings_path(app) { let _ = p.parent().map(std::fs::create_dir_all); let _ = std::fs::write(p, v.to_string()); }
}

/// Background behaviour: the app already lives in the tray when its window is closed. These two options make it feel like part of the OS.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Background { hide_dock: bool, start_hidden: bool, supports_dock: bool }

#[tauri::command]
fn get_background(app: AppHandle) -> Background {
    let v = read_settings(&app);
    Background { hide_dock: v.get("hideDock").and_then(|x| x.as_bool()).unwrap_or(false), start_hidden: v.get("startHidden").and_then(|x| x.as_bool()).unwrap_or(false), supports_dock: cfg!(target_os = "macos") }
}
#[tauri::command]
fn set_hide_dock(app: AppHandle, hidden: bool) {
    write_setting(&app, "hideDock", serde_json::json!(hidden));
    apply_dock_policy(&app, hidden);
}
/// "Hold Shift while dragging a file" wheel: on by default, switchable in Settings.
#[tauri::command]
fn get_drag_wheel(app: AppHandle) -> bool { read_settings(&app).get("dragWheel").and_then(|x| x.as_bool()).unwrap_or(true) }
#[tauri::command]
fn set_drag_wheel(app: AppHandle, enabled: bool) {
    drag::ENABLED.store(enabled, Ordering::Relaxed);
    write_setting(&app, "dragWheel", serde_json::json!(enabled));
}
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Triggers { drag_wheel: bool, drag_key: String, chord: String, has_fn: bool }

fn stored<'a>(v: &'a serde_json::Value, key: &str, default: &'a str, valid: fn(&str) -> Option<u8>) -> &'a str {
    v.get(key).and_then(|x| x.as_str()).filter(|s| valid(s).is_some()).unwrap_or(default)
}
/// The drag key and tap chord that summon the wheel (Settings > Wheel).
#[tauri::command]
fn get_wheel_triggers(app: AppHandle) -> Triggers {
    let v = read_settings(&app);
    Triggers { drag_wheel: get_drag_wheel(app.clone()), drag_key: stored(&v, "dragKey", "shift", triggers::drag_key).into(), chord: stored(&v, "chord", triggers::default_chord(), triggers::chord).into(), has_fn: cfg!(target_os = "macos") }
}
fn apply_triggers(app: &AppHandle) {
    let t = get_wheel_triggers(app.clone());
    drag::ENABLED.store(t.drag_wheel, Ordering::Relaxed);
    drag::DRAG_KEY.store(triggers::drag_key(&t.drag_key).unwrap_or(triggers::SHIFT), Ordering::Relaxed);
    drag::CHORD.store(triggers::chord(&t.chord).unwrap_or(0), Ordering::Relaxed);
}
#[tauri::command]
fn set_wheel_triggers(app: AppHandle, drag_key: Option<String>, chord: Option<String>) -> Result<Triggers, String> {
    if let Some(k) = drag_key { triggers::drag_key(&k).ok_or("That key can't be used here.")?; write_setting(&app, "dragKey", serde_json::json!(k)); }
    if let Some(c) = chord { triggers::chord(&c).ok_or("Those keys can't be used here.")?; write_setting(&app, "chord", serde_json::json!(c)); }
    apply_triggers(&app);
    Ok(get_wheel_triggers(app))
}

/// The tap chord: opens the wheel on the selected files, or the system wheel when nothing is selected. Tapping again closes it.
pub(crate) fn chord_wheel(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(EDITOR) {
        let ring = app.state::<EditorMode>().0.lock().unwrap().as_str() != "sheet";
        if w.is_visible().unwrap_or(false) { if ring { let _ = w.hide(); let _ = app.emit_to(EDITOR, "wheel-hidden", ()); } else { let _ = w.set_focus(); } return; }
    }
    if GRABBING.swap(true, Ordering::SeqCst) { return; }
    let app = app.clone();
    std::thread::spawn(move || {
        let result = selection::selected_files();
        GRABBING.store(false, Ordering::SeqCst);
        match result {
            selection::Selection::Files(f) => files::deliver(&app, f, Some("wheel".into())),
            other => {
                show_system_wheel(&app);
                if other == selection::Selection::NeedsPermission { ask_for_accessibility(&app); }
            }
        }
    });
}

fn ask_for_accessibility(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    if !ASKED_ACCESSIBILITY.swap(true, Ordering::SeqCst) { mac::request_accessibility(); }
    let _ = app.emit("needs-permission", serde_json::json!({
        "kind": "accessibility",
        "message": "Allow Flick under Privacy & Security > Accessibility so it can see the files you selected.",
    }));
}

#[tauri::command]
fn set_start_hidden(app: AppHandle, hidden: bool) { write_setting(&app, "startHidden", serde_json::json!(hidden)); }

/// macOS: with the Dock icon hidden Flick is a menu-bar utility (tray, shortcut and wheel only). Elsewhere this does nothing.
fn apply_dock_policy(app: &AppHandle, hidden: bool) {
    #[cfg(target_os = "macos")]
    { let _ = app.set_activation_policy(if hidden { tauri::ActivationPolicy::Accessory } else { tauri::ActivationPolicy::Regular }); }
    #[cfg(not(target_os = "macos"))]
    { let _ = (app, hidden); }
}

/// macOS: the Dock icon follows the window. Open window = icon in the Dock; closed (hidden) window = no Dock icon, only the menu-bar icon,
/// the shortcut and the wheel. "Hide Dock icon" in Settings keeps it hidden even while the window is open.
pub(crate) fn dock_icon(app: &AppHandle, window_open: bool) {
    let always_hidden = read_settings(app).get("hideDock").and_then(|x| x.as_bool()).unwrap_or(false);
    apply_dock_policy(app, !window_open || always_hidden);
}

fn configured_shortcut(app: &AppHandle) -> String {
    if let Ok(v) = std::env::var("GIZMOBIT_SHORTCUT") { if v.parse::<Shortcut>().is_ok() { return v; } }
    settings_path(app).and_then(|p| std::fs::read_to_string(p).ok()).and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| v.get("shortcut").and_then(|s| s.as_str()).map(String::from)).filter(|s| s.parse::<Shortcut>().is_ok())
        .unwrap_or_else(|| DEFAULT_SHORTCUT.to_string())
}

#[tauri::command]
fn get_shortcut(app: AppHandle) -> String { app.state::<CurrentShortcut>().0.lock().unwrap().clone() }

/// Change the global shortcut (e.g. "Alt+Shift+Space"). Persists to settings.json. Returns the active shortcut.
#[tauri::command]
fn set_shortcut(app: AppHandle, shortcut: String) -> Result<String, String> {
    let new: Shortcut = shortcut.parse().map_err(|e| format!("That is not a valid shortcut: {e}"))?;
    let old = app.state::<CurrentShortcut>().0.lock().unwrap().clone();
    if let Ok(o) = old.parse::<Shortcut>() { let _ = app.global_shortcut().unregister(o); }
    if let Err(e) = app.global_shortcut().register(new) {
        if let Ok(o) = old.parse::<Shortcut>() { let _ = app.global_shortcut().register(o); }
        return Err(format!("Could not use {shortcut}: {e}"));
    }
    *app.state::<CurrentShortcut>().0.lock().unwrap() = shortcut.clone();
    write_setting(&app, "shortcut", serde_json::json!(shortcut));
    Ok(shortcut)
}

/// Opens the support page in the user's browser. The webview itself refuses to navigate to the internet (see `on_navigation`),
/// so this is the one fixed URL the shell opens for it; nothing from the page can change the address.
#[tauri::command]
fn open_support() {
    const URL: &str = "https://buymeacoffee.com/proxyy";
    #[cfg(target_os = "macos")] let _ = std::process::Command::new("open").arg(URL).spawn();
    #[cfg(target_os = "windows")] let _ = std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", URL]).spawn();
    #[cfg(all(unix, not(target_os = "macos")))] let _ = std::process::Command::new("xdg-open").arg(URL).spawn();
}

/// macOS: open System Settings at Privacy > Accessibility (the frontend's "needs-permission" notice links here).
#[tauri::command]
fn open_permission_settings(kind: Option<String>) {
    #[cfg(target_os = "macos")] mac::open_privacy(kind.as_deref().unwrap_or("accessibility"));
    #[cfg(not(target_os = "macos"))] let _ = kind;
}

/// Grab the selection from whatever app is in front and open the wheel for it (or the system wheel if nothing is selected).
/// Runs on a worker thread, never the UI thread; a second press while one is running is ignored.
pub(crate) fn trigger_wheel(app: &AppHandle) {
    if GRABBING.swap(true, Ordering::SeqCst) { return; }
    let app = app.clone();
    std::thread::spawn(move || {
        let result = selection::selected_files();
        GRABBING.store(false, Ordering::SeqCst);
        match result {
            selection::Selection::Files(f) => files::deliver(&app, f, Some("wheel".into())),
            selection::Selection::Nothing => show_system_wheel(&app),
            // Without permission Flick can't tell whether something is selected: still open the system wheel, and ask (once) for the rest.
            selection::Selection::NeedsPermission => { let first = !ASKED_ACCESSIBILITY.load(Ordering::SeqCst); show_system_wheel(&app); if first { ask_for_accessibility(&app); } }
        }
    });
}

/// Runs before the page paints, in every window: lets CSS and the frontend tell the desktop shell apart.
fn host_script() -> String {
    let os = if cfg!(target_os = "macos") { "mac" } else if cfg!(target_os = "windows") { "win" } else { "linux" };
    format!("(function(){{var set=function(){{var d=document.documentElement;d.dataset.host='desktop';d.dataset.os='{os}';}};if(document.documentElement){{set();}}else{{new MutationObserver(function(_,o){{if(document.documentElement){{set();o.disconnect();}}}}).observe(document,{{childList:true}});}}}})();")
}

pub fn run() {
    // `gizmobit --install-actions <dir>` writes the file-manager entries to <dir> and exits (used by tests and packagers).
    let argv: Vec<String> = std::env::args().collect();
    if let Some(i) = argv.iter().position(|a| a == "--install-actions") {
        let dir = argv.get(i + 1).map(std::path::PathBuf::from);
        let home = std::env::var("HOME").map(std::path::PathBuf::from).unwrap_or_default();
        match context::install(&home, dir) { Ok(m) => { println!("{m}"); std::process::exit(0) } Err(e) => { eprintln!("{e}"); std::process::exit(1) } }
    }

    let app = tauri::Builder::default()
        .manage(files::Allowed::default())
        .manage(files::Pending::default())
        .manage(EditorMode::default())
        .manage(DockAnchor::default())
        .manage(CurrentShortcut::default())
        .manage(system::Handoff::default())
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let (paths, action) = files::parse_args(&argv);
            if paths.is_empty() { show_main(app); } else { files::deliver(app, paths, action); }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--background"])))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, _sc, event| {
                    if event.state() == ShortcutState::Pressed { trigger_wheel(app); }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![hide_launcher, open_route, debug_report, files::take_pending, files::open_files, files::read_file, editor_layout, hide_editor, files::save_next_to, dock_expand, set_dock_enabled, get_drag_wheel, set_drag_wheel, get_wheel_triggers, set_wheel_triggers, install_context_actions, get_shortcut, set_shortcut, get_background, set_hide_dock, set_start_hidden, open_permission_settings, open_support, system::system_moves, system::system_run, system::clipboard_text, system::handoff_put, system::handoff_list, system::handoff_bytes, system::handoff_clear, system::temp_file, haptics::haptic, latex::latex_compile, latex::latex_info, latex::latex_forget, updater::update_status, updater::update_check, updater::update_install])
        .on_menu_event(|app, event| match event.id.as_ref() {
            "close-main" => { if let Some(w) = app.get_webview_window("main") { let _ = w.hide(); } }
            "quit-all" => app.exit(0),
            _ => {}
        })
        .setup(move |app| {
            // macOS: the default Cmd+Q ends the whole process (and the wheel with it). Replace it: Cmd+Q closes only the Flick window,
            // and a separate item quits everything.
            #[cfg(target_os = "macos")]
            {
                use tauri::menu::{PredefinedMenuItem, Submenu};
                let close = MenuItem::with_id(app, "close-main", "Close Flick Window", true, Some("CmdOrCtrl+Q"))?;
                let quit_all = MenuItem::with_id(app, "quit-all", "Quit Flick and the Wheel", true, Some("CmdOrCtrl+Alt+Q"))?;
                let sep = || PredefinedMenuItem::separator(app);
                let app_menu = Submenu::with_items(app, "Flick", true, &[&PredefinedMenuItem::about(app, None, None)?, &sep()?, &PredefinedMenuItem::hide(app, None)?, &PredefinedMenuItem::hide_others(app, None)?, &sep()?, &close, &quit_all])?;
                let edit = Submenu::with_items(app, "Edit", true, &[&PredefinedMenuItem::undo(app, None)?, &PredefinedMenuItem::redo(app, None)?, &sep()?, &PredefinedMenuItem::cut(app, None)?, &PredefinedMenuItem::copy(app, None)?, &PredefinedMenuItem::paste(app, None)?, &PredefinedMenuItem::select_all(app, None)?])?;
                let window = Submenu::with_items(app, "Window", true, &[&PredefinedMenuItem::minimize(app, None)?, &PredefinedMenuItem::close_window(app, None)?])?;
                app.set_menu(Menu::with_items(app, &[&app_menu, &edit, &window])?)?;
            }
            // The main window comes from tauri.conf.json (plus per-OS overrides) so the host script can run before first paint.
            if let Some(cfg) = app.config().app.windows.iter().find(|w| w.label == "main") {
                // Started at login (--background) or "start hidden" is on: stay in the tray, the shortcut and wheel are ready.
                let st = read_settings(app.handle());
                let quiet = std::env::args().any(|a| a == "--background") || st.get("startHidden").and_then(|x| x.as_bool()).unwrap_or(false);
                WebviewWindowBuilder::from_config(app.handle(), cfg)?.initialization_script(&host_script()).visible(!quiet)
                    // The webview only ever shows Flick's own pages; a stray link or redirect to the internet is refused.
                    .on_navigation(|url| matches!(url.scheme(), "tauri" | "about" | "blob" | "data") || url.host_str().map_or(false, |h| h == "tauri.localhost" || (cfg!(debug_assertions) && h == "localhost")))
                    .build()?;
                if quiet || st.get("hideDock").and_then(|x| x.as_bool()).unwrap_or(false) { apply_dock_policy(app.handle(), true); }
            }

            // Created hidden at start so the shortcut feels instant.
            let launcher = WebviewWindowBuilder::new(app, LAUNCHER, WebviewUrl::App("launcher/".into()))
                .initialization_script(&host_script())
                .title("Flick quick launcher")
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
            let sc = configured_shortcut(app.handle());
            match sc.parse::<Shortcut>().map(|s| app.global_shortcut().register(s)) {
                Ok(Ok(())) => { *app.state::<CurrentShortcut>().0.lock().unwrap() = sc; }
                Ok(Err(e)) => eprintln!("gizmobit: could not register the shortcut {sc}: {e}"),
                Err(e) => eprintln!("gizmobit: invalid shortcut {sc}: {e}"),
            }

            // The floating wheel/editor window, created hidden so the shortcut feels instant.
            let editor = WebviewWindowBuilder::new(app, EDITOR, WebviewUrl::App("editor/".into()))
                .initialization_script(&host_script()).title("Flick").inner_size(460.0, 460.0).resizable(false).decorations(false).transparent(true)
                .always_on_top(true).visible_on_all_workspaces(true).skip_taskbar(true).shadow(false).visible(false)
                // Tauri's own file-drop interception would swallow drops: the wheel is a web page and takes them itself.
                .disable_drag_drop_handler().build()?;
            let ed = editor.clone(); let eh = app.handle().clone();
            editor.on_window_event(move |e| {
                // A wheel dismisses itself when you click elsewhere; an open editor stays until you close it.
                if let WindowEvent::Focused(false) = e { if eh.state::<EditorMode>().0.lock().unwrap().as_str() == "wheel" { let _ = ed.hide(); let _ = eh.emit_to(EDITOR, "wheel-hidden", ()); } }
            });

            // Edge dock: a thin always-on-top tab that turns into the wheel when a file is dragged onto it.
            if std::env::var("GIZMOBIT_NO_DOCK").is_err() {
                let dock = WebviewWindowBuilder::new(app, DOCK, WebviewUrl::App("dock/".into()))
                    .initialization_script(&host_script()).title("Flick dock").inner_size(DOCK_TAB.0, DOCK_TAB.1).resizable(false).decorations(false).transparent(true)
                    .always_on_top(true).visible_on_all_workspaces(true).skip_taskbar(true).focused(false).shadow(false).visible(false).build()?;
                let _ = dock.set_ignore_cursor_events(false);
            }

            system::tidy_temp();
            system::set_history(app.handle(), read_settings(app.handle()).get("clipHistory").and_then(|x| x.as_bool()).unwrap_or(false));
            apply_triggers(app.handle());
            if std::env::var("GIZMOBIT_NO_DRAGWHEEL").is_err() { drag::start(app.handle().clone()); }

            // Files from deep links (Finder actions) and from the command line this instance was started with.
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let h = app.handle().clone();
                app.deep_link().on_open_url(move |e| {
                    let (mut paths, mut action) = (vec![], None);
                    for u in e.urls() { if let Some((a, p)) = files::parse_url_untrusted(u.as_str()) { paths.push(p); if a.is_some() { action = a; } } }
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

            // Look for new versions in the background (release builds only).
            if !cfg!(debug_assertions) && std::env::var("GIZMOBIT_NO_UPDATE").is_err() { updater::start(app.handle().clone()); }

            let show = MenuItem::with_id(app, "show", "Show Flick", true, None::<&str>)?;
            let quick = MenuItem::with_id(app, "launcher", "Quick launcher", true, None::<&str>)?;
            let wheelm = MenuItem::with_id(app, "wheel", "Open the wheel", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Flick and the wheel", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &wheelm, &quick, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("Flick")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main(app),
                    "launcher" => toggle_launcher(app),
                    "wheel" => trigger_wheel(app),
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
            // Closing the Flick window never stops the wheel and the shortcut: the window just hides.
            // Only "Quit" in the tray menu ends the background part.
            // The launcher, wheel and dock are never destroyed either: they are hidden so the shortcut can show them again.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
                if window.label() == "main" { dock_icon(window.app_handle(), false); }   // closing the window also removes the Dock icon
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Flick");

    app.run(|handle, event| {
        // Cmd+Q / Quit from the Dock / the last window closing only close the Flick window. The wheel and the
        // shortcut keep running until you choose Quit in the tray menu (which exits with an explicit code).
        if let tauri::RunEvent::ExitRequested { code, api, .. } = &event {
            if code.is_none() {
                api.prevent_exit();
                if let Some(w) = handle.get_webview_window("main") { let _ = w.hide(); }
                dock_icon(handle, false);
            }
        }
        // Clicking the Dock icon brings the Flick window back.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { has_visible_windows, .. } = &event {
            if !*has_visible_windows { show_main(handle); }
        }
        // macOS "Open with Flick" / drop on the Dock icon
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = &event {
            let paths: Vec<std::path::PathBuf> = urls.iter().filter_map(|u| files::parse_url(u.as_str()).map(|(_, p)| p)).collect();
            files::deliver(handle, paths, None);
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (handle, event);
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn default_shortcut_parses() { assert!(DEFAULT_SHORTCUT.parse::<Shortcut>().is_ok()); assert!("Alt+Shift+Space".parse::<Shortcut>().is_ok()); assert!("Nonsense+".parse::<Shortcut>().is_err()); }
    #[test] fn host_script_marks_the_shell() { let s = host_script(); assert!(s.contains("dataset.host='desktop'") && s.contains("dataset.os=")); }
}
