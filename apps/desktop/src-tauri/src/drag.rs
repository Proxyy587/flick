//! Watches the keyboard and mouse for the two wheel triggers (see `triggers.rs`): the drag key held during a file drag, and the tap chord.
//! macOS: public API only (NSEvent mouse buttons and Shift, plus the system drag pasteboard, so it knows a file is really being dragged).
//! Windows and Linux (X11): the OS offers no "a file is being dragged" signal, so the trigger is "left button down, Shift held, pointer moved
//! past a small threshold" (see `Press`). The wheel then simply hides again if nothing is dropped on it. Wayland hides global input from apps,
//! so there the Shift-drag wheel does nothing; the shortcut and the right-click entries still work.
//! The wheel is the edge dock's webview moved under the cursor, so releasing over a petal is handled by its
//! existing drop code. See docs/DESKTOP.md for what is and is not verified.
use crate::triggers::{Tap, SHIFT};
use std::{sync::atomic::{AtomicBool, AtomicU8, Ordering}, time::{Duration, Instant}};
use tauri::AppHandle;

pub static ENABLED: AtomicBool = AtomicBool::new(true);
/// Modifier bits from `triggers.rs`. `CHORD` 0 means the tap chord is off.
pub static DRAG_KEY: AtomicU8 = AtomicU8::new(SHIFT);
pub static CHORD: AtomicU8 = AtomicU8::new(0);

/// How long the watcher sleeps between polls: fast while a button is held (so the wheel follows a drag promptly),
/// slow when idle (no CPU burn), slowest when the feature is switched off.
pub fn poll_interval(enabled: bool, mouse_down: bool) -> Duration {
    Duration::from_millis(if !enabled { 250 } else if mouse_down { 25 } else { 100 })
}

#[cfg(target_os = "macos")]
pub fn start(app: AppHandle) {
    use crate::mac::{drag_change_count, left_mouse_down, modifiers, since_input};
    std::thread::Builder::new().name("gizmobit-drag-watch".into()).spawn(move || {
        let mut baseline = drag_change_count();
        let (mut dragging, mut shown) = (false, false);
        let mut tap = Tap::default();
        loop {
            let (drag_on, chord) = (ENABLED.load(Ordering::Relaxed), CHORD.load(Ordering::Relaxed));
            if !drag_on && chord == 0 && !shown { std::thread::sleep(poll_interval(false, false)); continue; }
            let (down, mods) = (left_mouse_down(), modifiers());
            let tapped = tap.step(mods, chord, down, since_input(), Instant::now());
            if !down {
                if shown { crate::end_drag_wheel(&app); }
                (dragging, shown) = (false, false);
                baseline = drag_change_count();
                if tapped { crate::chord_wheel(&app); }
                // A tap can be over in 80 ms, so look more often while the chord is switched on.
                std::thread::sleep(if chord != 0 { Duration::from_millis(30) } else { poll_interval(true, false) });
                continue;
            }
            // Button is down: a new drag-pasteboard generation holding file URLs means a file drag has started.
            if drag_on && !dragging && drag_change_count() != baseline && crate::mac::dragged_files() > 0 { dragging = true; }
            if dragging && !shown && mods & DRAG_KEY.load(Ordering::Relaxed) != 0 { shown = true; crate::begin_drag_wheel(&app); }
            if shown { crate::dock_cursor(&app); std::thread::sleep(Duration::from_millis(16)); continue; }
            std::thread::sleep(poll_interval(true, true));
        }
    }).ok();
}

#[cfg_attr(target_os = "macos", allow(dead_code))]
/// Tracks one left-button press on Windows/Linux and decides when it has become "a drag with Shift held".
#[derive(Default)]
pub struct Press { origin: Option<(i32, i32)>, since: Option<std::time::Instant>, shown: bool }
#[cfg_attr(target_os = "macos", allow(dead_code))]
pub const MIN_MOVE_PX: f64 = 12.0;
#[cfg_attr(target_os = "macos", allow(dead_code))]
pub const MIN_HOLD: Duration = Duration::from_millis(120);

#[cfg_attr(target_os = "macos", allow(dead_code))]
impl Press {
    pub fn is_shown(&self) -> bool { self.shown }
    /// Feed one poll. Returns Some(true) when the wheel should appear now, Some(false) when the button was released after it appeared.
    pub fn step(&mut self, down: bool, shift: bool, pos: (i32, i32), now: std::time::Instant) -> Option<bool> {
        if !down {
            let was = self.shown; *self = Press::default();
            return if was { Some(false) } else { None };
        }
        let (origin, since) = (*self.origin.get_or_insert(pos), *self.since.get_or_insert(now));
        if self.shown || !shift { return None; }
        let moved = (((pos.0 - origin.0) as f64).powi(2) + ((pos.1 - origin.1) as f64).powi(2)).sqrt();
        if moved >= MIN_MOVE_PX && now.duration_since(since) >= MIN_HOLD { self.shown = true; return Some(true); }
        None
    }
}

#[cfg(not(target_os = "macos"))]
pub fn start(app: AppHandle) {
    use crate::triggers::{COMMAND, CONTROL, OPTION};
    use device_query::{DeviceQuery, DeviceState, Keycode};
    std::thread::Builder::new().name("gizmobit-drag-watch".into()).spawn(move || {
        // On a Linux session without X11 (Wayland) this can fail or report nothing; then the watcher simply never fires.
        let Ok(dev) = std::panic::catch_unwind(DeviceState::new) else { return };
        let mut press = Press::default();
        let mut tap = Tap::default();
        let mut typed: Option<Instant> = None;
        loop {
            let (drag_on, chord) = (ENABLED.load(Ordering::Relaxed), CHORD.load(Ordering::Relaxed));
            if !drag_on && chord == 0 && !press.is_shown() { press = Press::default(); std::thread::sleep(poll_interval(false, false)); continue; }
            let m = dev.get_mouse();
            let down = m.button_pressed.get(1).copied().unwrap_or(false);
            let mut mods = 0u8;
            for k in dev.get_keys() {
                match k {
                    Keycode::LShift | Keycode::RShift => mods |= SHIFT,
                    Keycode::LControl | Keycode::RControl => mods |= CONTROL,
                    Keycode::LAlt | Keycode::RAlt => mods |= OPTION,
                    Keycode::LMeta | Keycode::RMeta => mods |= COMMAND,
                    _ => typed = Some(Instant::now()),
                }
            }
            let now = Instant::now();
            let since = typed.map_or(Duration::from_secs(3600), |t| now.duration_since(t));
            if tap.step(mods, chord, down, since, now) { crate::chord_wheel(&app); }
            match press.step(down, drag_on && mods & DRAG_KEY.load(Ordering::Relaxed) != 0, m.coords, now) {
                Some(true) => crate::begin_drag_wheel(&app),
                None if press.is_shown() => crate::dock_cursor(&app),
                Some(false) => crate::end_drag_wheel(&app),
                None => {}
            }
            std::thread::sleep(if chord != 0 { Duration::from_millis(30) } else { poll_interval(true, down) });
        }
    }).ok();
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn press_needs_shift_movement_and_time() {
        let t0 = std::time::Instant::now(); let later = t0 + Duration::from_millis(200);
        let mut p = Press::default();
        assert_eq!(p.step(true, false, (0, 0), t0), None);
        assert_eq!(p.step(true, false, (50, 0), later), None);          // moved, but no Shift
        assert_eq!(p.step(true, true, (50, 0), later), Some(true));     // Shift now held: appears once
        assert_eq!(p.step(true, true, (80, 0), later), None);
        assert_eq!(p.step(false, true, (80, 0), later), Some(false));   // released: put it away
        let mut q = Press::default();
        assert_eq!(q.step(true, true, (0, 0), t0), None);
        assert_eq!(q.step(true, true, (3, 3), later), None);            // a click with a wobble is not a drag
        assert_eq!(q.step(true, true, (40, 0), t0 + Duration::from_millis(50)), None);   // too soon
    }
    #[test] fn polls_fast_only_while_the_button_is_down() {
        assert!(poll_interval(true, true) <= Duration::from_millis(30));
        assert!(poll_interval(true, false) >= Duration::from_millis(80));
        assert!(poll_interval(false, true) >= Duration::from_millis(200));
    }
}
