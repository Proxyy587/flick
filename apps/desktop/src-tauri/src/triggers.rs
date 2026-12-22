//! The two ways to summon the wheel from the keyboard, as plain data and logic (tested without a display):
//! * the **drag key**: held while dragging a file, the wheel appears under the cursor;
//! * the **tap chord**: modifiers pressed together and released (no other key, no click) open the wheel.
use std::time::{Duration, Instant};

pub const SHIFT: u8 = 1;
pub const CONTROL: u8 = 2;
pub const OPTION: u8 = 4;
pub const COMMAND: u8 = 8;
pub const FUNCTION: u8 = 16;

/// A tap held longer than this is somebody resting on the keys, not asking for the wheel.
pub const MAX_TAP: Duration = Duration::from_millis(700);

pub const DRAG_KEYS: &[(&str, u8)] = &[("shift", SHIFT), ("fn", FUNCTION), ("option", OPTION), ("control", CONTROL), ("command", COMMAND)];
pub const CHORDS: &[(&str, u8)] = &[
    ("off", 0), ("fn+shift", FUNCTION | SHIFT), ("fn+control", FUNCTION | CONTROL), ("fn+option", FUNCTION | OPTION),
    ("control+option", CONTROL | OPTION), ("shift+option", SHIFT | OPTION), ("control+shift", CONTROL | SHIFT),
];

pub fn default_chord() -> &'static str { if cfg!(target_os = "macos") { "fn+shift" } else { "off" } }
/// Only macOS reports the Fn (globe) key to apps.
fn allowed(bits: u8) -> bool { cfg!(target_os = "macos") || bits & FUNCTION == 0 }
pub fn drag_key(name: &str) -> Option<u8> { DRAG_KEYS.iter().find(|(n, b)| *n == name && allowed(*b)).map(|x| x.1) }
pub fn chord(name: &str) -> Option<u8> { CHORDS.iter().find(|(n, b)| *n == name && allowed(*b)).map(|x| x.1) }

#[derive(Default)]
pub struct Tap { armed: Option<Instant>, spoiled: bool }

impl Tap {
    /// Feed one poll. `since_input` is how long ago the last key press, click or scroll happened.
    /// Returns true once, at the moment a clean tap of `chord` is released.
    pub fn step(&mut self, mods: u8, chord: u8, mouse_down: bool, since_input: Duration, now: Instant) -> bool {
        if chord == 0 { *self = Tap::default(); return false; }
        let interrupted = self.armed.map_or(false, |t| since_input < now.duration_since(t));
        if mods == 0 {
            let fire = !self.spoiled && !interrupted && self.armed.map_or(false, |t| now.duration_since(t) <= MAX_TAP);
            *self = Tap::default();
            return fire;
        }
        if mouse_down || mods & !chord != 0 || interrupted { self.spoiled = true; }
        if !self.spoiled && self.armed.is_none() && mods == chord { self.armed = Some(now); }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const LONG: Duration = Duration::from_secs(60);
    const C: u8 = FUNCTION | SHIFT;
    fn ms(t: Instant, n: u64) -> Instant { t + Duration::from_millis(n) }
    fn run(steps: &[(u8, bool, Duration, u64)]) -> bool {
        let (t, mut tap) = (Instant::now(), Tap::default());
        steps.iter().map(|&(m, d, i, at)| tap.step(m, C, d, i, ms(t, at))).fold(false, |a, b| a | b)
    }
    #[test] fn a_clean_tap_fires_even_when_keys_go_down_and_up_one_at_a_time() {
        assert!(run(&[(SHIFT, false, LONG, 0), (C, false, LONG, 30), (FUNCTION, false, LONG, 90), (0, false, LONG, 120)]));
    }
    #[test] fn another_modifier_a_key_or_a_click_spoils_it() {
        assert!(!run(&[(C, false, LONG, 0), (C | COMMAND, false, LONG, 30), (0, false, LONG, 60)]));
        assert!(!run(&[(C, false, LONG, 0), (C, false, Duration::from_millis(5), 100), (0, false, LONG, 130)]));   // Shift+arrow
        assert!(!run(&[(C, false, LONG, 0), (C, true, LONG, 30), (0, false, LONG, 60)]));
        assert!(!run(&[(C, false, LONG, 0), (0, false, Duration::from_millis(5), 100)]));                            // key between two polls
    }
    #[test] fn holding_or_a_single_key_does_nothing() {
        assert!(!run(&[(C, false, LONG, 0), (0, false, LONG, 900)]));
        assert!(!run(&[(SHIFT, false, LONG, 0), (0, false, LONG, 60)]));
    }
    #[test] fn a_spoiled_press_stays_spoiled_until_everything_is_released() {
        assert!(!run(&[(C, true, LONG, 0), (C, false, LONG, 30), (0, false, LONG, 60)]));
        assert!(run(&[(C, true, LONG, 0), (0, false, LONG, 30), (C, false, LONG, 60), (0, false, LONG, 90)]));
    }
    #[test] fn names_round_trip() {
        assert_eq!(drag_key("shift"), Some(SHIFT)); assert_eq!(chord("off"), Some(0)); assert_eq!(chord("x"), None);
        assert!(chord(default_chord()).is_some());
    }
}
