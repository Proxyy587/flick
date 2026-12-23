//! macOS specifics: reading the selection from any app (simulated Cmd+C + NSPasteboard) and spotting a file drag.
//! Only public AppKit / CoreGraphics / ApplicationServices API is used.
#![allow(unused_unsafe)]
use crate::selection::{file_url_to_path, keep_files, run_with_timeout, settle, Selection};
use core_graphics::event::{CGEvent, CGEventFlags, CGEventTapLocation};
use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};
use objc2::{rc::Retained, runtime::ProtocolObject};
use objc2_app_kit::{NSHapticFeedbackManager, NSHapticFeedbackPattern, NSHapticFeedbackPerformanceTime, NSHapticFeedbackPerformer, NSPasteboardWriting, NSEvent, NSEventModifierFlags, NSPasteboard, NSPasteboardItem, NSWorkspace};
use objc2_foundation::{NSArray, NSData, NSString, NSURL};
use std::{path::PathBuf, process::Command, time::{Duration, Instant}};

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" { fn AXIsProcessTrusted() -> bool; }

const FILE_URL: &str = "public.file-url";
const DRAG_PASTEBOARD: &str = "Apple CFPasteboard drag"; // value of NSPasteboardNameDrag
const KEY_C: u16 = 8;

/// Trackpad tap: Alignment for a tick between petals, Generic for a pick, LevelChange for completion.
pub fn haptic(kind: crate::haptics::Kind) {
    use crate::haptics::Kind;
    let pattern = match kind { Kind::Tick => NSHapticFeedbackPattern::Alignment, Kind::Pick => NSHapticFeedbackPattern::Generic, Kind::Success => NSHapticFeedbackPattern::LevelChange };
    NSHapticFeedbackManager::defaultPerformer().performFeedbackPattern_performanceTime(pattern, NSHapticFeedbackPerformanceTime::Now);
}

pub fn accessibility_granted() -> bool { unsafe { AXIsProcessTrusted() } }

/// Shows the system "Flick would like to control this computer" dialog (once per launch; macOS itself remembers the answer).
pub fn request_accessibility() {
    use core_foundation_sys::{base::CFRelease, dictionary::*, number::kCFBooleanTrue, string::*};
    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" { fn AXIsProcessTrustedWithOptions(o: CFDictionaryRef) -> bool; static kAXTrustedCheckOptionPrompt: CFStringRef; }
    unsafe {
        let keys = [kAXTrustedCheckOptionPrompt as *const _]; let vals = [kCFBooleanTrue as *const _];
        let d = CFDictionaryCreate(std::ptr::null(), keys.as_ptr(), vals.as_ptr(), 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
        AXIsProcessTrustedWithOptions(d); CFRelease(d as *const _);
    }
}

pub fn open_privacy(kind: &str) {
    let pane = match kind { "screen" => "Privacy_ScreenCapture", "speech" => "Privacy_SpeechRecognition", "automation" => "Privacy_Automation", _ => "Privacy_Accessibility" };
    let _ = Command::new("/usr/bin/open").arg(format!("x-apple.systempreferences:com.apple.preference.security?{pane}")).spawn();
}

fn frontmost_bundle() -> Option<String> {
    NSWorkspace::sharedWorkspace().frontmostApplication()?.bundleIdentifier().map(|s| s.to_string())
}

pub fn frontmost_pid() -> i64 {
    let me = std::process::id() as i64;
    NSWorkspace::sharedWorkspace().frontmostApplication().map(|a| a.processIdentifier() as i64).filter(|p| *p != me).unwrap_or(0)
}

const PLAIN: &str = "public.utf8-plain-text";
pub fn clip_stamp() -> u64 { NSPasteboard::generalPasteboard().changeCount() as u64 }
/// The copied text and every type name on the clipboard (password managers mark theirs there).
pub fn clip_read() -> (Option<String>, Vec<String>) { read_text(&NSPasteboard::generalPasteboard()) }
fn read_text(pb: &NSPasteboard) -> (Option<String>, Vec<String>) {
    let types: Vec<String> = pb.types().map(|t| t.iter().map(|x| x.to_string()).collect()).unwrap_or_default();
    (pb.stringForType(&type_str(PLAIN)).map(|s| s.to_string()), types)
}
/// None empties it. `private` adds the mark clipboard managers agree on, so a password is not kept by any of them.
pub fn clip_write(t: Option<&str>, private: bool) { write_text(&NSPasteboard::generalPasteboard(), t, private) }
fn write_text(pb: &NSPasteboard, t: Option<&str>, private: bool) {
    pb.clearContents(); let Some(t) = t else { return };
    pb.setString_forType(&NSString::from_str(t), &type_str(PLAIN));
    if private { pb.setString_forType(&NSString::from_str(""), &type_str("org.nspasteboard.ConcealedType")); }
}

fn modifiers_down() -> bool {
    let f = NSEvent::modifierFlags_class();
    f.intersects(NSEventModifierFlags::Command | NSEventModifierFlags::Shift | NSEventModifierFlags::Option | NSEventModifierFlags::Control)
}
#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventSourceFlagsState(state: i32) -> u64;
    fn CGEventSourceSecondsSinceLastEventType(state: i32, event_type: u32) -> f64;
}
/// The login session's state, so it is right even while another app is in front. Needs no permission.
const SESSION: i32 = 0;

/// Modifier keys held right now, as the bits in `triggers.rs`.
pub fn modifiers() -> u8 {
    use crate::triggers::*;
    let f = unsafe { CGEventSourceFlagsState(SESSION) };
    [(0x2_0000, SHIFT), (0x4_0000, CONTROL), (0x8_0000, OPTION), (0x10_0000, COMMAND), (0x80_0000, FUNCTION)]
        .iter().filter(|(mask, _)| f & mask != 0).fold(0, |acc, (_, bit)| acc | bit)
}
/// Time since the last key press, click or scroll anywhere. Only the age is read, never which key.
pub fn since_input() -> Duration {
    const KEY_DOWN: u32 = 10; const LEFT_DOWN: u32 = 1; const RIGHT_DOWN: u32 = 3; const SCROLL: u32 = 22; const OTHER_DOWN: u32 = 25;
    let s = [KEY_DOWN, LEFT_DOWN, RIGHT_DOWN, SCROLL, OTHER_DOWN].iter().map(|&t| unsafe { CGEventSourceSecondsSinceLastEventType(SESSION, t) }).fold(f64::MAX, f64::min);
    Duration::from_secs_f64(s.clamp(0.0, 3600.0))
}
pub fn left_mouse_down() -> bool { NSEvent::pressedMouseButtons() & 1 == 1 }

fn type_str(t: &str) -> Retained<NSString> { NSString::from_str(t) }

/// File URLs on a pasteboard, in order.
fn pasteboard_files(pb: &NSPasteboard) -> Vec<PathBuf> {
    let Some(items) = (unsafe { pb.pasteboardItems() }) else { return vec![] };
    let t = type_str(FILE_URL);
    let raw: Vec<PathBuf> = items.iter().filter_map(|it| {
        let data = unsafe { it.dataForType(&t) }?;
        resolve_file_url(&String::from_utf8_lossy(data.to_vec().as_slice()))
    }).collect();
    keep_files(raw)
}

/// Finder often puts a *file reference* URL (`file:///.file/id=...`) on the pasteboard, which has no name or extension.
/// Ask Foundation for the real path, so the wheel knows what is being dragged.
fn resolve_file_url(url: &str) -> Option<PathBuf> {
    let text = url.trim().trim_matches('\0');
    if !text.starts_with("file:") { return None; }
    let real = NSURL::URLWithString(&NSString::from_str(text)).and_then(|u| u.filePathURL()).and_then(|u| u.path());
    real.map(|p| PathBuf::from(p.to_string())).or_else(|| file_url_to_path(text))
}

type Snapshot = Vec<Vec<(String, Vec<u8>)>>;
fn snapshot(pb: &NSPasteboard) -> Snapshot {
    let Some(items) = (unsafe { pb.pasteboardItems() }) else { return vec![] };
    items.iter().map(|it| unsafe { it.types() }.iter().filter_map(|ty| { let d = unsafe { it.dataForType(&ty) }?; Some((ty.to_string(), d.to_vec())) }).collect()).collect()
}
fn restore(pb: &NSPasteboard, snap: &Snapshot) {
    unsafe {
        pb.clearContents();
        if snap.is_empty() { return; }
        let items: Vec<Retained<ProtocolObject<dyn NSPasteboardWriting>>> = snap.iter().map(|types| {
            let it = NSPasteboardItem::new();
            for (ty, bytes) in types { it.setData_forType(&NSData::with_bytes(bytes), &type_str(ty)); }
            ProtocolObject::from_retained(it)
        }).collect();
        let arr = NSArray::from_retained_slice(&items);
        pb.writeObjects(&arr);
    }
}

fn post_cmd_c() -> bool {
    let Ok(src) = CGEventSource::new(CGEventSourceStateID::CombinedSessionState) else { return false };
    for down in [true, false] {
        let Ok(ev) = CGEvent::new_keyboard_event(src.clone(), KEY_C, down) else { return false };
        ev.set_flags(CGEventFlags::CGEventFlagCommand);
        ev.post(CGEventTapLocation::HID);
    }
    true
}

/// Copy whatever is selected in the frontmost app and read the files from the pasteboard. Restores the clipboard.
fn via_copy() -> Selection {
    let pb = NSPasteboard::generalPasteboard();
    let before = unsafe { pb.changeCount() };
    let saved = snapshot(&pb);
    settle(modifiers_down, Duration::from_millis(600));
    if !post_cmd_c() { return Selection::Nothing; }
    let start = Instant::now();
    let mut files = vec![];
    while start.elapsed() < Duration::from_millis(700) {
        std::thread::sleep(Duration::from_millis(15));
        if unsafe { pb.changeCount() } != before { std::thread::sleep(Duration::from_millis(20)); files = pasteboard_files(&pb); break; }
    }
    if unsafe { pb.changeCount() } != before { restore(&pb, &saved); }
    if files.is_empty() { Selection::Nothing } else { Selection::Files(files) }
}

/// Finder only, no permission beyond Automation: asks Finder for its selection.
fn via_finder() -> Vec<PathBuf> {
    let script = "tell application \"Finder\"\nset out to \"\"\nrepeat with f in (get selection as alias list)\nset out to out & POSIX path of f & linefeed\nend repeat\nreturn out\nend tell";
    let mut c = Command::new("/usr/bin/osascript"); c.args(["-e", script]);
    let Some(o) = run_with_timeout(c, Duration::from_millis(2500)) else { return vec![] };
    keep_files(String::from_utf8_lossy(&o.stdout).lines().map(str::trim).filter(|l| !l.is_empty()).map(PathBuf::from).collect())
}

pub fn selection() -> Selection {
    if accessibility_granted() {
        // Works in Finder, Path Finder, ForkLift, Pixelmator, Mail, Safari downloads... anything that copies files.
        return via_copy();
    }
    if frontmost_bundle().as_deref() == Some("com.apple.finder") {
        let f = via_finder();
        if !f.is_empty() { return Selection::Files(f); }
    }
    Selection::NeedsPermission
}

/// Files being dragged right now (read from the system drag pasteboard). Empty if no file drag is in progress.
/// The files being dragged right now (empty if none), so the wheel can pick the right moves before the drag even reaches it.
pub fn dragged_paths() -> Vec<PathBuf> { pasteboard_files(&NSPasteboard::pasteboardWithName(&type_str(DRAG_PASTEBOARD))) }
pub fn dragged_files() -> usize {
    let pb = NSPasteboard::pasteboardWithName(&type_str(DRAG_PASTEBOARD));
    pasteboard_files_count(&pb)
}
fn pasteboard_files_count(pb: &NSPasteboard) -> usize {
    let Some(items) = (unsafe { pb.pasteboardItems() }) else { return 0 };
    let t = type_str(FILE_URL);
    items.iter().filter(|it| unsafe { it.dataForType(&t) }.is_some()).count()
}
pub fn drag_change_count() -> isize { unsafe { NSPasteboard::pasteboardWithName(&type_str(DRAG_PASTEBOARD)).changeCount() } }

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn a_finder_file_reference_url_resolves_to_the_real_name() {
        let f = std::env::temp_dir().join(format!("gb ref {}.png", std::process::id())); std::fs::write(&f, "x").unwrap();
        let url = NSURL::fileURLWithPath(&NSString::from_str(&f.to_string_lossy()));
        let reference = url.fileReferenceURL().and_then(|u| u.absoluteString()).expect("a reference URL").to_string();
        assert!(reference.contains("/.file/id="), "{reference}");
        assert_eq!(resolve_file_url(&reference).unwrap().file_name(), f.file_name());
        std::fs::remove_file(f).unwrap();
    }
    #[test] fn a_private_password_is_marked_and_clearing_empties() {
        let pb = NSPasteboard::pasteboardWithName(&NSString::from_str("dev.gizmobit.test.private"));
        write_text(&pb, Some("hunter2"), true); let (t, k) = read_text(&pb); assert_eq!(t.as_deref(), Some("hunter2")); assert!(crate::system::is_private(&k), "{k:?}");
        write_text(&pb, Some("plain"), false); assert!(!crate::system::is_private(&read_text(&pb).1));
        write_text(&pb, None, false); assert_eq!(read_text(&pb).0, None);
    }
    /// Uses a private named pasteboard, so the user's clipboard is never touched and no permission is needed.
    #[test] fn pasteboard_roundtrip_and_file_urls() {
        let f = std::env::temp_dir().join(format!("gb pb {}.txt", std::process::id())); std::fs::write(&f, "x").unwrap();
        let pb = NSPasteboard::pasteboardWithName(&NSString::from_str("dev.gizmobit.test"));
        let url = format!("file://{}", f.to_string_lossy().replace(' ', "%20"));
        let mk = |t: &str, b: &[u8]| (t.to_string(), b.to_vec());
        let snap: Snapshot = vec![vec![mk(FILE_URL, url.as_bytes()), mk("public.utf8-plain-text", b"hello")]];
        restore(&pb, &snap);
        assert_eq!(pasteboard_files(&pb), vec![f.clone()]);
        let again = snapshot(&pb);
        assert_eq!(again.len(), 1); assert!(again[0].iter().any(|(t, d)| t == "public.utf8-plain-text" && d == b"hello"));
        pb.clearContents(); assert!(pasteboard_files(&pb).is_empty());
        std::fs::remove_file(f).unwrap();
    }
}
