//! "Which files does the user mean right now?" Works from any file manager.
//!
//! * macOS (`mac.rs`): simulated Cmd+C, then the file URLs on NSPasteboard (the previous clipboard is restored).
//!   Needs the Accessibility permission. Without it, Finder is asked through AppleScript instead.
//! * Windows: Explorer's own shell selection (no clipboard), else simulated Ctrl+C and the file drop list.
//! * Linux: simulated Ctrl+C (xdotool on X11) and `text/uri-list` from xclip / wl-paste; if none of those exist,
//!   whatever files are already on the clipboard.
//!
//! Everything here is blocking and bounded by timeouts; callers run it on a worker thread, never on the UI thread.
use std::{path::PathBuf, process::{Command, Output, Stdio}, time::{Duration, Instant}};

#[derive(Debug, PartialEq)]
pub enum Selection {
    Files(Vec<PathBuf>),
    /// Nothing selected, or the app has no selection to copy.
    Nothing,
    /// The OS blocked the simulated copy (macOS Accessibility).
    NeedsPermission,
}

/// Turn a `file://` URL (any host-less form, percent-encoded) into a path. None for anything else.
pub fn file_url_to_path(url: &str) -> Option<PathBuf> {
    let u = url.trim().trim_matches('\0');
    let rest = u.strip_prefix("file://")?;
    // file://localhost/Users/a -> /Users/a ; file:///C:/x -> C:/x on Windows
    let rest = rest.strip_prefix("localhost").unwrap_or(rest);
    let decoded = percent_decode(rest);
    #[cfg(windows)]
    let decoded = decoded.trim_start_matches('/').replace('/', "\\");
    if decoded.is_empty() { return None; }
    Some(PathBuf::from(decoded))
}

/// Strict percent decoding (no `+` -> space; that is for query strings, not URLs).
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes(); let mut out = Vec::with_capacity(b.len()); let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Some(v) = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()) { out.push(v); i += 3; continue; }
        }
        out.push(b[i]); i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// `text/uri-list` (RFC 2483) and GNOME's `x-special/gnome-copied-files` ("copy\nfile:///a\nfile:///b").
/// Comments, blank lines, the copy/cut verb and non-file URLs are skipped.
#[allow(dead_code)]
pub fn parse_uri_list(text: &str) -> Vec<PathBuf> {
    text.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with('#')).filter_map(file_url_to_path).collect()
}

/// Keep only regular files (the wheel converts files, not folders) and drop duplicates, preserving order.
pub fn keep_files(paths: Vec<PathBuf>) -> Vec<PathBuf> {
    let mut seen = std::collections::HashSet::new();
    paths.into_iter().filter(|p| p.is_file() && seen.insert(p.clone())).collect()
}

/// Run a command, kill it if it takes longer than `limit`. None on spawn failure, timeout or non-zero exit.
pub fn run_with_timeout(mut cmd: Command, limit: Duration) -> Option<Output> {
    let mut child = cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(st)) => { let out = child.wait_with_output().ok()?; return st.success().then_some(out); }
            Ok(None) if start.elapsed() < limit => std::thread::sleep(Duration::from_millis(8)),
            _ => { let _ = child.kill(); let _ = child.wait(); return None; }
        }
    }
}

/// Wait until the user has let go of the shortcut's modifier keys, so a synthetic Ctrl/Cmd+C is not read as Ctrl/Cmd+Shift+C.
#[allow(dead_code)]
pub fn settle<F: Fn() -> bool>(modifiers_down: F, limit: Duration) {
    let start = Instant::now();
    while modifiers_down() && start.elapsed() < limit { std::thread::sleep(Duration::from_millis(10)); }
}

pub fn selected_files() -> Selection {
    #[cfg(target_os = "macos")] { return crate::mac::selection(); }
    #[cfg(target_os = "windows")] { return win::selection(); }
    #[cfg(all(unix, not(target_os = "macos")))] { return linux::selection(); }
    #[allow(unreachable_code)]
    Selection::Nothing
}

/// Files already on the clipboard (copy in any file manager first). Needs no permission anywhere.
#[cfg(not(target_os = "macos"))]
fn clipboard_files() -> Vec<PathBuf> {
    use clipboard_rs::{Clipboard, ClipboardContext};
    let Ok(ctx) = ClipboardContext::new() else { return vec![] };
    let raw = ctx.get_files().unwrap_or_default();
    keep_files(raw.iter().filter_map(|f| if f.starts_with("file://") { file_url_to_path(f) } else { Some(PathBuf::from(f)) }).collect())
}

#[cfg(target_os = "windows")]
mod win {
    use super::*;
    /// One PowerShell run: Explorer's selection if the foreground window is an Explorer window; otherwise wait for the
    /// modifier keys to be released, press Ctrl+C and read the file drop list (the old clipboard object is put back).
    const SCRIPT: &str = r#"
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public class GB { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k); }
'@
$fg = [GB]::GetForegroundWindow().ToInt64()
$sh = New-Object -ComObject Shell.Application
foreach ($w in $sh.Windows()) { if ($w.HWND -eq $fg) { $n = 0; foreach ($i in $w.Document.SelectedItems()) { $i.Path; $n++ }; if ($n -gt 0) { exit 0 } } }
$t = 0; while ($t -lt 40 -and (@(0x10,0x11,0x12,0x5B,0x5C) | Where-Object { [GB]::GetAsyncKeyState($_) -band 0x8000 })) { Start-Sleep -Milliseconds 10; $t++ }
$old = [System.Windows.Forms.Clipboard]::GetDataObject()
[System.Windows.Forms.Clipboard]::Clear()
[System.Windows.Forms.SendKeys]::SendWait('^c')
$d = 0; while ($d -lt 30 -and -not [System.Windows.Forms.Clipboard]::ContainsFileDropList()) { Start-Sleep -Milliseconds 10; $d++ }
if ([System.Windows.Forms.Clipboard]::ContainsFileDropList()) { [System.Windows.Forms.Clipboard]::GetFileDropList() | ForEach-Object { $_ } }
if ($old -ne $null) { [System.Windows.Forms.Clipboard]::SetDataObject($old, $true) }
"#;
    pub fn selection() -> Selection {
        let mut cmd = Command::new("powershell.exe");
        cmd.args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", SCRIPT]);
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        let out = run_with_timeout(cmd, Duration::from_millis(3500));
        let paths: Vec<PathBuf> = out.map(|o| String::from_utf8_lossy(&o.stdout).lines().map(str::trim).filter(|l| !l.is_empty()).map(PathBuf::from).collect()).unwrap_or_default();
        let files = keep_files(paths);
        if !files.is_empty() { return Selection::Files(files); }
        let c = clipboard_files();
        if c.is_empty() { Selection::Nothing } else { Selection::Files(c) }
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
mod linux {
    use super::*;
    fn have(bin: &str) -> bool { run_with_timeout({ let mut c = Command::new("which"); c.arg(bin); c }, Duration::from_millis(300)).is_some() }
    fn wayland() -> bool { std::env::var("XDG_SESSION_TYPE").map_or(false, |v| v == "wayland") || std::env::var("WAYLAND_DISPLAY").is_ok() && std::env::var("DISPLAY").is_err() }
    fn read_clipboard() -> Option<String> {
        let tries: Vec<(&str, Vec<&str>)> = if wayland() {
            vec![("wl-paste", vec!["--no-newline", "-t", "text/uri-list"]), ("wl-paste", vec!["--no-newline", "-t", "x-special/gnome-copied-files"])]
        } else {
            vec![("xclip", vec!["-selection", "clipboard", "-o", "-t", "text/uri-list"]), ("xclip", vec!["-selection", "clipboard", "-o", "-t", "x-special/gnome-copied-files"])]
        };
        for (bin, args) in tries {
            let mut c = Command::new(bin); c.args(args);
            if let Some(o) = run_with_timeout(c, Duration::from_millis(600)) { let s = String::from_utf8_lossy(&o.stdout).into_owned(); if s.contains("file://") { return Some(s); } }
        }
        None
    }
    fn write_clipboard(text: &str) {
        use std::io::Write;
        let mut c = if wayland() { let mut c = Command::new("wl-copy"); c.args(["-t", "text/plain"]); c } else { let mut c = Command::new("xclip"); c.args(["-selection", "clipboard", "-i"]); c };
        if let Ok(mut ch) = c.stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() {
            if let Some(mut i) = ch.stdin.take() { let _ = i.write_all(text.as_bytes()); }
            let _ = ch.wait();
        }
    }
    pub fn selection() -> Selection {
        // Simulated copy only where a synthetic key tool exists. xdotool works on X11 (not on Wayland); wtype only on wlroots compositors.
        let before = read_clipboard();
        let sent = if !wayland() && have("xdotool") { run_with_timeout({ let mut c = Command::new("xdotool"); c.args(["key", "--clearmodifiers", "ctrl+c"]); c }, Duration::from_millis(800)).is_some() }
            else if wayland() && have("wtype") { run_with_timeout({ let mut c = Command::new("wtype"); c.args(["-M", "ctrl", "c", "-m", "ctrl"]); c }, Duration::from_millis(800)).is_some() }
            else { false };
        if sent {
            let start = Instant::now();
            while start.elapsed() < Duration::from_millis(500) {
                std::thread::sleep(Duration::from_millis(40));
                if let Some(now) = read_clipboard() { if before.as_deref() != Some(now.as_str()) { let f = keep_files(parse_uri_list(&now)); if !f.is_empty() { return Selection::Files(f); } } }
            }
        }
        // No synthetic copy available or nothing new: use files that are already on the clipboard.
        let f = before.map(|b| keep_files(parse_uri_list(&b))).unwrap_or_default();
        let f = if f.is_empty() { clipboard_files() } else { f };
        let _ = write_clipboard; // reserved: restoring text clipboards is not attempted on Linux (only file lists are touched)
        if f.is_empty() { Selection::Nothing } else { Selection::Files(f) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn file_urls() {
        assert_eq!(file_url_to_path("file:///Users/a%20b/x%2B.png"), Some(PathBuf::from("/Users/a b/x+.png")));
        assert_eq!(file_url_to_path("file://localhost/tmp/a.pdf\0"), Some(PathBuf::from("/tmp/a.pdf")));
        assert_eq!(file_url_to_path("file:///tmp/%E2%82%AC.txt"), Some(PathBuf::from("/tmp/€.txt")));
        assert_eq!(file_url_to_path("https://x/y"), None); assert_eq!(file_url_to_path("file://"), None);
        assert_eq!(file_url_to_path("file:///tmp/100%"), Some(PathBuf::from("/tmp/100%")));
    }
    #[test] fn uri_lists() {
        let l = parse_uri_list("# comment\r\nfile:///a/b.png\r\n\r\nhttps://x.y/z\r\nfile:///c%20d.pdf\r\n");
        assert_eq!(l, vec![PathBuf::from("/a/b.png"), PathBuf::from("/c d.pdf")]);
        assert_eq!(parse_uri_list("copy\nfile:///x.png\nfile:///y.png"), vec![PathBuf::from("/x.png"), PathBuf::from("/y.png")]);
        assert!(parse_uri_list("").is_empty());
    }
    #[test] fn keeps_only_existing_files_once() {
        let d = std::env::temp_dir().join(format!("gb-sel-{}", std::process::id())); std::fs::create_dir_all(&d).unwrap();
        let f = d.join("a.txt"); std::fs::write(&f, "x").unwrap();
        assert_eq!(keep_files(vec![f.clone(), f.clone(), d.clone(), d.join("missing")]), vec![f]);
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[cfg(unix)] #[test] fn timeout_kills_slow_commands() {
        let t = Instant::now();
        assert!(run_with_timeout({ let mut c = Command::new("sleep"); c.arg("5"); c }, Duration::from_millis(150)).is_none());
        assert!(t.elapsed() < Duration::from_secs(2));
        let o = run_with_timeout({ let mut c = Command::new("echo"); c.arg("hi"); c }, Duration::from_secs(2)).unwrap();
        assert_eq!(String::from_utf8_lossy(&o.stdout).trim(), "hi");
    }
    #[test] fn settle_returns_after_release_or_limit() {
        let n = std::cell::Cell::new(0); settle(|| { n.set(n.get() + 1); n.get() < 3 }, Duration::from_secs(1)); assert_eq!(n.get(), 3);
        let t = Instant::now(); settle(|| true, Duration::from_millis(60)); assert!(t.elapsed() < Duration::from_millis(500));
    }
}
