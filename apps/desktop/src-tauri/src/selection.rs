//! "Which files does the user mean right now?" Finder selection on macOS, otherwise files on the clipboard
//! (copy a file in any file manager, press the shortcut). The clipboard route needs no permissions and works on every OS.
use std::path::PathBuf;

fn from_clipboard() -> Vec<PathBuf> {
    use clipboard_rs::{Clipboard, ClipboardContext};
    let Ok(ctx) = ClipboardContext::new() else { return vec![] };
    ctx.get_files().unwrap_or_default().into_iter().map(|f| {
        let f = f.strip_prefix("file://").unwrap_or(&f).to_string();
        PathBuf::from(crate::files::pct_decode(&f))
    }).filter(|p| p.is_file()).collect()
}

#[cfg(target_os = "macos")]
fn finder_is_frontmost() -> bool {
    use std::process::Command;
    let asn = Command::new("/usr/bin/lsappinfo").arg("front").output().ok().map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).unwrap_or_default();
    if asn.is_empty() { return false; }
    Command::new("/usr/bin/lsappinfo").args(["info", "-only", "bundleid", &asn]).output().map(|o| String::from_utf8_lossy(&o.stdout).contains("com.apple.finder")).unwrap_or(false)
}

#[cfg(target_os = "macos")]
fn from_finder() -> Vec<PathBuf> {
    if !finder_is_frontmost() { return vec![]; }
    let script = "tell application \"Finder\"\nset out to \"\"\nrepeat with f in (get selection as alias list)\nset out to out & POSIX path of f & linefeed\nend repeat\nreturn out\nend tell";
    let Ok(o) = std::process::Command::new("/usr/bin/osascript").args(["-e", script]).output() else { return vec![] };
    String::from_utf8_lossy(&o.stdout).lines().map(str::trim).filter(|l| !l.is_empty()).map(PathBuf::from).filter(|p| p.is_file()).collect()
}

pub fn selected_files() -> Vec<PathBuf> {
    #[cfg(target_os = "macos")] { let v = from_finder(); if !v.is_empty() { return v; } }
    from_clipboard()
}
