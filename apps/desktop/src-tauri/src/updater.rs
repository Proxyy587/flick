//! Self-update. A signed `latest.json` is published with every release (see .github/workflows/release.yml).
//!
//! Policy (shown to the user, never silent while the window is open):
//!   * BIG update  (a higher major, or on 0.x a higher minor: 0.1.x -> 0.2.0)  -> a dialog asks first.
//!   * SMALL update (patch, or a minor once we are past 1.0)                  -> a non-blocking alert with "Update and restart".
//! If Flick is only living in the tray (no window open), a small update installs and restarts on its own.
//! Every failure is returned to the UI, so "it did not update" always has a visible reason.
use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

const CHECK_EVERY: Duration = Duration::from_secs(30 * 60);

#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Info { pub version: String, pub current: String, pub big: bool, pub notes: Option<String> }

fn parts(v: &str) -> Vec<u64> { v.trim_start_matches('v').split(['.', '-', '+']).map_while(|n| n.parse().ok()).collect() }
/// Big = a higher major, or (while major is 0) a higher minor. Everything else is small. Unreadable versions are small.
pub fn is_big(current: &str, new: &str) -> bool {
    let (c, n) = (parts(current), parts(new));
    let g = |p: &Vec<u64>, i: usize| p.get(i).copied().unwrap_or(0);
    if n.is_empty() || c.is_empty() { return false; }
    g(&n, 0) > g(&c, 0) || (g(&c, 0) == 0 && g(&n, 0) == g(&c, 0) && g(&n, 1) > g(&c, 1))
}

fn info(u: &Update) -> Info { Info { version: u.version.clone(), current: u.current_version.clone(), big: is_big(&u.current_version, &u.version), notes: u.body.clone().filter(|s| !s.trim().is_empty()) } }

fn main_visible(app: &AppHandle) -> bool {
    app.get_webview_window("main").map_or(false, |w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false))
}

/// Looks for an update and remembers it. Ok(None) means "up to date".
async fn find(app: &AppHandle) -> Result<Option<Info>, String> {
    let updater = app.updater().map_err(|e| format!("Updates are unavailable here: {e}"))?;
    let found = updater.check().await.map_err(|e| format!("Could not check for updates ({e}). Are you online?"))?;
    let pending = app.state::<Pending>();
    let mut slot = pending.0.lock().unwrap();
    Ok(match found { Some(u) => { let i = info(&u); *slot = Some(u); Some(i) } None => { *slot = None; None } })
}

async fn install(app: &AppHandle) -> Result<(), String> {
    let u = app.state::<Pending>().0.lock().unwrap().clone().ok_or("No update is waiting.")?;
    let handle = app.clone();
    let mut got: u64 = 0;
    u.download_and_install(
        move |chunk, total| { got += chunk as u64; let _ = handle.emit("update-progress", serde_json::json!({ "done": got, "total": total })); },
        || {},
    ).await.map_err(|e| format!("The update could not be installed ({e}). Download the latest version from useflick.site/download and open it."))?;
    app.restart();
}

#[tauri::command] pub fn update_status(p: State<Pending>) -> Option<Info> { p.0.lock().unwrap().as_ref().map(info) }
#[tauri::command] pub async fn update_check(app: AppHandle) -> Result<Option<Info>, String> { find(&app).await }
#[tauri::command] pub async fn update_install(app: AppHandle) -> Result<(), String> { install(&app).await }

pub fn start(app: AppHandle) {
    app.manage(Pending::default());
    tauri::async_runtime::spawn(async move {
        sleep(Duration::from_secs(6)).await; // let the app finish starting first
        loop {
            match find(&app).await {
                Ok(Some(i)) => {
                    let _ = app.emit("update-available", i.clone());
                    // Nobody is looking at the app (tray only): a small update just happens. A big one waits until the window opens.
                    if !i.big && !main_visible(&app) { if let Err(e) = install(&app).await { eprintln!("flick: update failed: {e}"); } }
                }
                Ok(None) => {}
                Err(e) => eprintln!("flick: {e}"),
            }
            sleep(CHECK_EVERY).await;
        }
    });
}
async fn sleep(d: Duration) { let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(d)).await; }

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn big_means_major_or_zero_x_minor() {
        assert!(is_big("1.9.3", "2.0.0"));
        assert!(is_big("0.1.2", "0.2.0"));
        assert!(is_big("0.1.2.0", "0.2.0.0"));
        assert!(!is_big("0.1.2", "0.1.3"));
        assert!(!is_big("0.1.0.0", "0.1.0.1"));
        assert!(!is_big("1.2.0", "1.3.0"));
        assert!(!is_big("1.2.3", "1.2.4"));
        assert!(!is_big("2.0.0", "1.9.0"));
        assert!(!is_big("1.0.0", "garbage"));
    }
}
