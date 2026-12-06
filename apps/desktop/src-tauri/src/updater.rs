//! Self-update. A signed `latest.json` is published with every release (see .github/workflows/release.yml).
//!
//! Policy: a MAJOR version change asks first; minor and patch updates install on their own, but only while the
//! Flick window is hidden, so nothing restarts under someone who is using the app. The wheel and the shortcut are
//! back a few seconds after the restart.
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
    let Ok(updater) = app.updater() else { return };
    let Ok(Some(update)) = updater.check().await else { return }; // offline or no release yet: try again later
    let consent = needs_consent(&update.current_version, &update.version);
    if consent {
        let a = app.clone(); let v = update.version.clone(); let cur = update.current_version.clone();
        let yes = tauri::async_runtime::spawn_blocking(move || {
            a.dialog().message(format!("Flick {v} is available (you have {cur}). It is a big update, so we are asking first. Flick will restart to finish."))
                .title("Update Flick").buttons(MessageDialogButtons::OkCancelCustom("Update now".into(), "Later".into())).blocking_show()
        }).await.unwrap_or(false);
        if !yes { return; }
    } else if main_visible(app) {
        return; // quiet updates wait until the window is hidden; the next check (30 minutes) tries again
    }
    if update.download_and_install(|_, _| {}, || {}).await.is_ok() { app.restart(); }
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
