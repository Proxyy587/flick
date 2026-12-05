//! "Drag a file, hold Shift": while a file drag is in progress the wheel appears at the cursor.
//! macOS only, public API only: NSEvent (mouse buttons, Shift) and the system drag pasteboard.
//! The wheel is the edge dock's webview moved under the cursor, so releasing over a petal is handled by its
//! existing drop code. See docs/DESKTOP.md for what is and is not verified.
use std::{sync::atomic::{AtomicBool, Ordering}, time::Duration};
use tauri::AppHandle;

pub static ENABLED: AtomicBool = AtomicBool::new(true);

#[cfg(target_os = "macos")]
pub fn start(app: AppHandle) {
    use crate::mac::{drag_change_count, left_mouse_down, shift_down};
    std::thread::Builder::new().name("gizmobit-drag-watch".into()).spawn(move || {
        let mut baseline = drag_change_count();
        let (mut dragging, mut shown) = (false, false);
        loop {
            if !ENABLED.load(Ordering::Relaxed) { std::thread::sleep(Duration::from_millis(250)); continue; }
            if !left_mouse_down() {
                if shown { crate::end_drag_wheel(&app); }
                (dragging, shown) = (false, false);
                baseline = drag_change_count();
                std::thread::sleep(Duration::from_millis(80));
                continue;
            }
            // Button is down: a new drag-pasteboard generation holding file URLs means a file drag has started.
            if !dragging && drag_change_count() != baseline && crate::mac::dragged_files() > 0 { dragging = true; }
            if dragging && !shown && shift_down() { shown = true; crate::begin_drag_wheel(&app); }
            std::thread::sleep(Duration::from_millis(25));
        }
    }).ok();
}

#[cfg(not(target_os = "macos"))]
pub fn start(_app: AppHandle) {}
