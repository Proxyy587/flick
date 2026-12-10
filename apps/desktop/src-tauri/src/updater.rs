//! Self-update. A signed `latest.json` is published with every release (see .github/workflows/release.yml).
//!
//! Policy: a MAJOR version change asks first; minor and patch updates download and install on their own right away,
//! even while the Flick window is open. Only the restart waits until the window is hidden, so nothing restarts under
//! someone who is using the app. The wheel and the shortcut are back a few seconds after the restart.
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_updater::UpdaterExt;

const CHECK_EVERY: Duration = Duration::from_secs(30 * 60);

/// "2.4.1" -> 2. Anything unreadable counts as 0.
pub fn major(v: &str) -> u64 { v.trim_start_matches('v').split('.').next().and_then(|n| n.parse().ok()).unwrap_or(0) }
/// Only a higher MAJOR number asks the user; minor and patch updates do not.
pub fn needs_consent(current: &str, new: &str) -> bool { major(new) > major(current) }

pub fn start(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio_sleep(Duration::from_secs(20)).await; // let the app finish starting first
        loop {
            check_once(&app).await;
            tokio_sleep(CHECK_EVERY).await;
        }
    });
}

async fn tokio_sleep(d: Duration) { let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(d)).await; }

fn main_visible(app: &AppHandle) -> bool {
    app.get_webview_window("main").map_or(false, |w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false))
}

async fn check_once(app: &AppHandle) {
    let updater = match app.updater() { Ok(u) => u, Err(e) => { eprintln!("gizmobit: updater unavailable: {e}"); return } };
    let update = match updater.check().await {
        Ok(Some(u)) => u,
        Ok(None) => return,   // already on the latest
        Err(e) => { eprintln!("gizmobit: update check failed: {e}"); return }   // offline, or the release has no build for this machine yet
    };
    if needs_consent(&update.current_version, &update.version) {
        let a = app.clone(); let v = update.version.clone(); let cur = update.current_version.clone();
        let yes = tauri::async_runtime::spawn_blocking(move || {
            a.dialog().message(format!("Flick {v} is available (you have {cur}). It is a big update, so we are asking first. Flick will restart to finish."))
                .title("Update Flick").buttons(MessageDialogButtons::OkCancelCustom("Update now".into(), "Later".into())).blocking_show()
        }).await.unwrap_or(false);
        if !yes { return; }
    }
    if let Err(e) = update.download_and_install(|_, _| {}, || {}).await { eprintln!("gizmobit: update install failed: {e}"); return; }
    // Installed. Restart now if the window is hidden, otherwise as soon as it is (a quiet update never interrupts work).
    while main_visible(app) { tokio_sleep(Duration::from_secs(5)).await; }
    app.restart();
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn only_a_higher_major_asks() {
        assert!(needs_consent("1.9.3", "2.0.0"));
        assert!(!needs_consent("1.2.0", "1.3.0"));
        assert!(!needs_consent("1.2.3", "1.2.4"));
        assert!(!needs_consent("2.0.0", "1.9.0"));
        assert!(!needs_consent("1.0.0", "garbage"));
    }
}
