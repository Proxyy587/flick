//! Trackpad haptics for the wheel. Only macOS has a public API (NSHapticFeedbackManager); it does nothing on a mouse or
//! an external keyboard-only Mac. Windows has no OS haptics API for precision touchpads, and Linux has none either, so
//! there the command is a deliberate silent no-op (no sound is played instead).

/// The three feelings the wheel uses.
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Kind { Tick, Pick, Success }

pub fn parse(kind: &str) -> Option<Kind> {
    match kind { "tick" => Some(Kind::Tick), "pick" => Some(Kind::Pick), "success" => Some(Kind::Success), _ => None }
}

#[tauri::command]
pub fn haptic(kind: String) {
    let Some(k) = parse(&kind) else { return };
    #[cfg(target_os = "macos")]
    crate::mac::haptic(k);
    #[cfg(not(target_os = "macos"))]
    let _ = k;
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn parses_known_kinds_only() {
        assert_eq!(parse("tick"), Some(Kind::Tick)); assert_eq!(parse("pick"), Some(Kind::Pick)); assert_eq!(parse("success"), Some(Kind::Success));
        assert_eq!(parse("bzzt"), None); assert_eq!(parse(""), None);
    }
}
