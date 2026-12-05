//! "Drag a file, hold Shift": while a file drag is in progress the wheel appears at the cursor.
//! macOS only, public API only: NSEvent (mouse buttons, Shift) and the system drag pasteboard.
//! The wheel is the edge dock's webview moved under the cursor, so releasing over a petal is handled by its
//! existing drop code. See docs/DESKTOP.md for what is and is not verified.
use std::{sync::atomic::{AtomicBool, Ordering}, time::Duration};
use tauri::AppHandle;

pub static ENABLED: AtomicBool = AtomicBool::new(true);

/// How long the watcher sleeps between polls: fast while a button is held (so the wheel follows a drag promptly),
/// slow when idle (no CPU burn), slowest when the feature is switched off.
pub fn poll_interval(enabled: bool, mouse_down: bool) -> Duration {
    Duration::from_millis(if !enabled { 250 } else if mouse_down { 25 } else { 100 })
}

#[cfg(target_os = "macos")]
pub fn start(app: AppHandle) {
    use crate::mac::{drag_change_count, left_mouse_down, shift_down};
    std::thread::Builder::new().name("gizmobit-drag-watch".into()).spawn(move || {
        let mut baseline = drag_change_count();
        let (mut dragging, mut shown) = (false, false);
        loop {
            if !ENABLED.load(Ordering::Relaxed) { std::thread::sleep(poll_interval(false, false)); continue; }
            if !left_mouse_down() {
                if shown { crate::end_drag_wheel(&app); }
                (dragging, shown) = (false, false);
                baseline = drag_change_count();
                std::thread::sleep(poll_interval(true, false));
                continue;
            }
            // Button is down: a new drag-pasteboard generation holding file URLs means a file drag has started.
            if !dragging && drag_change_count() != baseline && crate::mac::dragged_files() > 0 { dragging = true; }
            if dragging && !shown && shift_down() { shown = true; crate::begin_drag_wheel(&app); }
            std::thread::sleep(poll_interval(true, true));
        }
    }).ok();
}

#[cfg(not(target_os = "macos"))]
pub fn start(_app: AppHandle) {}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn polls_fast_only_while_the_button_is_down() {
        assert!(poll_interval(true, true) <= Duration::from_millis(30));
        assert!(poll_interval(true, false) >= Duration::from_millis(80));
        assert!(poll_interval(false, true) >= Duration::from_millis(200));
    }
}
