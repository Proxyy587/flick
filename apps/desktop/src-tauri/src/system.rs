//! The wheel's system moves: what Flick can do with the computer itself when no file is selected.
//! `system_moves` says which ones this computer has, `system_run` does one. Ids match `apps/web/src/lib/system-wheel.ts`.
//! macOS work that needs AppKit, Vision or Speech is in the `flick-native` helper (`helper/main.swift`); Windows is in `system_win.rs`.
//! Rules: nothing is deleted, only moved to the Trash; paths from the page are checked against lists made here; errors are sentences for the user.
use crate::selection::run_with_timeout;
use serde_json::{json, Value};
use std::{collections::HashSet, fs, path::{Path, PathBuf}, process::Command, sync::{atomic::{AtomicBool, AtomicI64, AtomicU64, Ordering}, Mutex}, time::{Duration, Instant, SystemTime}};
use tauri::{AppHandle, Manager};

pub type Res = Result<Value, String>;
/// The app (macOS) or window (Windows) that was in front before the wheel appeared: the one "Left half" is about.
pub static FRONT: AtomicI64 = AtomicI64::new(0);
pub fn remember_front() {
    #[cfg(target_os = "macos")] let id = crate::mac::frontmost_pid();
    #[cfg(windows)] let id = crate::system_win::foreground();
    #[cfg(all(unix, not(target_os = "macos")))] let id = 0;
    if id > 0 { FRONT.store(id, Ordering::Relaxed); }
}

const COMMON: &[&str] = &["win-left", "win-right", "win-top", "win-bottom", "win-third-left", "win-third-right", "win-center", "win-full", "cap-screenshot", "cap-text", "cap-color", "clip-history", "clip-password", "clip-clear",
    "find-path", "find-terminal", "find-new", "find-icons", "find-hidden", "sw-theme", "sw-awake", "sw-present", "sw-clean", "sw-displays", "sw-eject", "sw-quit", "mac-storage", "mac-clean", "mac-uninstall", "mac-login", "mac-wifi", "mac-disk"];
const MAC_ONLY: &[&str] = &["cap-video", "mac-net", "mac-fix", "transcribe", "ringtone"];

/// The moves this computer can do. Linux has none yet, so its wheel only offers Flick's own tools.
#[tauri::command]
pub async fn system_moves() -> Vec<String> {
    if cfg!(target_os = "linux") { return vec![]; }
    let mut v: Vec<String> = COMMON.iter().map(|s| s.to_string()).collect();
    if battery().is_ok() { v.push("mac-battery".into()); }
    if cfg!(target_os = "macos") {
        v.extend(MAC_ONLY.iter().map(|s| s.to_string()));
        if mac_version() >= 26 { v.extend(["clip-translate".to_string(), "translate".to_string()]); }
    }
    v
}
fn mac_version() -> u32 { text("/usr/bin/sw_vers", &["-productVersion"], 3).ok().and_then(|s| s.split('.').next().and_then(|n| n.trim().parse().ok())).unwrap_or(0) }

#[tauri::command]
pub async fn system_run(app: AppHandle, id: String, arg: Value) -> Res {
    // These act on what is under the wheel, so it has to be gone first.
    if id.starts_with("win-") || id.starts_with("cap-") || id.starts_with("find-") || matches!(id.as_str(), "sw-clean" | "sw-quit") {
        if let Some(w) = app.get_webview_window(crate::EDITOR) { let _ = w.hide(); }
    }
    tauri::async_runtime::spawn_blocking(move || run(&app, &id, &arg)).await.map_err(|_| "That stopped unexpectedly.".to_string())?
}

fn said(s: impl Into<String>) -> Res { Ok(Value::String(s.into())) }
fn arg_str<'a>(a: &'a Value, k: &str) -> Result<&'a str, String> { a.get(k).and_then(|v| v.as_str()).ok_or_else(|| format!("missing {k}")) }

fn run(app: &AppHandle, id: &str, arg: &Value) -> Res {
    match id {
        "clip-history" => { let on = HISTORY_ON.load(Ordering::Relaxed); Ok(json!({ "on": on, "items": if on { CLIPS.lock().unwrap().clone() } else { vec![] } })) }
        "clip-history-set" => { let on = arg.get("on").and_then(Value::as_bool).unwrap_or(false); crate::write_setting(app, "clipHistory", json!(on)); set_history(app, on); Ok(Value::Null) }
        "clip-copy" => { let id = arg.get("id").and_then(Value::as_u64).unwrap_or(0); let t = CLIPS.lock().unwrap().iter().find(|c| c.id == id).map(|c| c.text.clone()).ok_or("That is no longer in the history.")?; write_clipboard(&t, false); Ok(Value::Null) }
        "clip-password" => { let t = arg_str(arg, "text")?; *PRIVATE.lock().unwrap() = Some(t.into()); write_clipboard(t, true); said("New password copied") }
        "clip-clear" => { clear_clipboard(); CLIPS.lock().unwrap().clear(); said("Clipboard cleared") }
        "mac-storage" => storage(app, arg.get("path").and_then(Value::as_str)),
        "mac-clean" => Ok(Value::Array(junk(app).iter().map(|j| json!({ "id": j.id, "label": j.label, "detail": j.detail, "size": j.size, "count": j.paths.len() })).collect())),
        "mac-clean-run" => {
            let want: HashSet<&str> = arg.get("ids").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
            // Looked up again here: the page only ever sends group names, never paths.
            let paths: Vec<PathBuf> = junk(app).into_iter().filter(|j| want.contains(j.id)).flat_map(|j| j.paths).collect();
            if paths.is_empty() { return said("Nothing to move."); }
            let (moved, failed) = trash(&paths)?;
            said(format!("Moved {moved} item{} to the {}.{}", plural(moved), BIN, if failed > 0 { format!(" {failed} in use were left alone.") } else { String::new() }))
        }
        "mac-disk" => disk_speed(app),
        "mac-battery" => battery(),
        "reveal" => { let p = PathBuf::from(arg_str(arg, "path")?); if !p.exists() { return Err("That is no longer there.".into()); } reveal(&p); Ok(Value::Null) }
        "sw-present" => {
            let on = !PRESENTING.load(Ordering::Relaxed); desktop_icons(Some(!on))?; awake(on)?; PRESENTING.store(on, Ordering::Relaxed);
            said(if on { "Presentation on: the screen stays awake and desktop icons are hidden" } else { "Presentation off" })
        }
        "sw-awake" => { let on = !AWAKE.load(Ordering::Relaxed); awake(on)?; said(if on { "This computer stays awake until you turn this off or quit Flick" } else { "It can sleep again" }) }
        "find-icons" => { let hidden = desktop_icons(None)?; said(if hidden { "Desktop icons hidden" } else { "Desktop icons shown" }) }
        _ => os::run(app, id, arg),
    }
}
fn plural(n: usize) -> &'static str { if n == 1 { "" } else { "s" } }
const BIN: &str = if cfg!(windows) { "Recycle Bin" } else { "Trash" };

/// Runs a program and returns what it printed, or its failure as None-like text.
pub(crate) fn text(bin: &str, args: &[&str], secs: u64) -> Result<String, String> {
    let mut c = Command::new(bin); c.args(args); hide_console(&mut c);
    run_with_timeout(c, Duration::from_secs(secs)).map(|o| String::from_utf8_lossy(&o.stdout).trim_end_matches(['\n', '\r']).to_string()).ok_or_else(|| "That didn’t finish.".to_string())
}
pub(crate) fn hide_console(_c: &mut Command) { #[cfg(windows)] { use std::os::windows::process::CommandExt; _c.creation_flags(0x0800_0000); } }

// ---- keep awake --------------------------------------------------------------------------------------------------
static AWAKE: AtomicBool = AtomicBool::new(false);
static PRESENTING: AtomicBool = AtomicBool::new(false);
fn awake(on: bool) -> Result<(), String> { os::awake(on)?; AWAKE.store(on, Ordering::Relaxed); Ok(()) }
/// `show`: Some(true/false) sets it, None flips it. Returns whether icons are now hidden.
fn desktop_icons(show: Option<bool>) -> Result<bool, String> { os::desktop_icons(show) }

// ---- clipboard ---------------------------------------------------------------------------------------------------
#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct Clip { pub id: u64, pub text: String, pub at: u64 }
pub const KEEP: usize = 50;
const MAX_CLIP: usize = 100_000;
static CLIPS: Mutex<Vec<Clip>> = Mutex::new(vec![]);
static HISTORY_ON: AtomicBool = AtomicBool::new(false);
static NEXT_ID: AtomicU64 = AtomicU64::new(1);
/// A password Flick made: never kept, whatever the clipboard says about it.
static PRIVATE: Mutex<Option<String>> = Mutex::new(None);

/// Newest first, no repeats, at most `KEEP`.
fn remember(list: &mut Vec<Clip>, text: String, id: u64, at: u64) {
    if text.trim().is_empty() || text.len() > MAX_CLIP { return; }
    list.retain(|c| c.text != text); list.insert(0, Clip { id, text, at }); list.truncate(KEEP);
}
/// Password managers mark what they copy. Anything marked is skipped (nspasteboard.org types; Windows' own exclusion formats).
pub fn is_private(formats: &[String]) -> bool {
    const MARKS: &[&str] = &["org.nspasteboard.concealedtype", "org.nspasteboard.transienttype", "org.nspasteboard.autogeneratedtype", "com.agilebits.onepassword", "excludeclipboardcontentfrommonitorprocessing", "clipboard viewer ignore"];
    formats.iter().any(|f| MARKS.contains(&f.to_ascii_lowercase().as_str()))
}
/// Opt-in. A small watcher that runs only while history is on, and keeps text in memory only.
pub fn set_history(_app: &AppHandle, on: bool) {
    let was = HISTORY_ON.swap(on, Ordering::SeqCst);
    if !on { CLIPS.lock().unwrap().clear(); return; }
    if was { return; }
    std::thread::Builder::new().name("flick-clipboard".into()).spawn(|| {
        let mut seen = os::clipboard_stamp();
        while HISTORY_ON.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(700));
            // Reading the selection borrows the clipboard for a moment and puts it back: that is not something the user copied.
            if crate::GRABBING.load(Ordering::SeqCst) { while crate::GRABBING.load(Ordering::SeqCst) { std::thread::sleep(Duration::from_millis(50)); } seen = os::clipboard_stamp(); continue; }
            let now = os::clipboard_stamp(); if now == seen { continue; } seen = now;
            let (text, formats) = os::clipboard_read(); if is_private(&formats) { continue; }
            let Some(text) = text else { continue }; if PRIVATE.lock().unwrap().as_deref() == Some(text.as_str()) { continue; }
            let at = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
            if HISTORY_ON.load(Ordering::SeqCst) { remember(&mut CLIPS.lock().unwrap(), text, NEXT_ID.fetch_add(1, Ordering::Relaxed), at); }
        }
    }).ok();
}
fn write_clipboard(t: &str, private: bool) { os::clipboard_write(Some(t), private) }
fn clear_clipboard() { os::clipboard_write(None, false) }
#[tauri::command]
pub async fn clipboard_text() -> Option<String> { tauri::async_runtime::spawn_blocking(|| os::clipboard_read().0).await.ok().flatten() }

// ---- handing files from the wheel to the main window, and to macOS -----------------------------------------------
#[derive(Default)]
pub struct Handoff(pub Mutex<Vec<(String, String, Vec<u8>)>>);
fn header(r: &tauri::ipc::Request, k: &str) -> String { r.headers().get(k).and_then(|v| v.to_str().ok()).map(crate::files::pct_decode).unwrap_or_default() }
#[tauri::command]
pub fn handoff_put(app: AppHandle, request: tauri::ipc::Request) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(b) = request.body() else { return Err("no data".into()) };
    app.state::<Handoff>().0.lock().unwrap().push((header(&request, "name"), header(&request, "type"), b.clone())); Ok(())
}
#[tauri::command]
pub fn handoff_list(app: AppHandle) -> Vec<Value> { app.state::<Handoff>().0.lock().unwrap().iter().map(|(n, t, _)| json!({ "name": n, "type": t })).collect() }
#[tauri::command]
pub fn handoff_bytes(app: AppHandle, index: usize) -> Result<tauri::ipc::Response, String> { app.state::<Handoff>().0.lock().unwrap().get(index).map(|f| tauri::ipc::Response::new(f.2.clone())).ok_or_else(|| "That file is no longer waiting.".into()) }
#[tauri::command]
pub fn handoff_clear(app: AppHandle) { app.state::<Handoff>().0.lock().unwrap().clear(); }

fn temp_dir() -> PathBuf { std::env::temp_dir().join("flick-work") }
/// Emptied at every start, so nothing a file move needed for a moment stays behind.
pub fn tidy_temp() { let _ = fs::remove_dir_all(temp_dir()); }
/// A file that has no path (made by a tool, or picked in the page), written where the computer's own tools can open it.
#[tauri::command]
pub fn temp_file(app: AppHandle, request: tauri::ipc::Request) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(b) = request.body() else { return Err("no data".into()) };
    let name = header(&request, "name"); let ext: String = Path::new(&name).extension().and_then(|e| e.to_str()).unwrap_or("bin").chars().filter(char::is_ascii_alphanumeric).take(8).collect();
    fs::create_dir_all(temp_dir()).map_err(|e| e.to_string())?;
    let p = temp_dir().join(format!("{}-{}.{ext}", std::process::id(), NEXT_ID.fetch_add(1, Ordering::Relaxed)));
    fs::write(&p, b).map_err(|e| e.to_string())?;
    let p = p.canonicalize().map_err(|e| e.to_string())?;
    app.state::<crate::files::Allowed>().0.lock().unwrap().insert(p.clone());
    Ok(p.to_string_lossy().into_owned())
}
fn allowed(app: &AppHandle, p: &str) -> Result<PathBuf, String> {
    let c = PathBuf::from(p).canonicalize().map_err(|_| "That file is no longer there.".to_string())?;
    if app.state::<crate::files::Allowed>().0.lock().unwrap().contains(&c) { Ok(c) } else { Err("That file was not opened through Flick.".into()) }
}
/// First free name: "a.txt", "a 2.txt", …
fn free_name(dir: &Path, stem: &str, ext: &str) -> PathBuf {
    let mut p = dir.join(format!("{stem}.{ext}")); let mut i = 2;
    while p.exists() { p = dir.join(format!("{stem} {i}.{ext}")); i += 1; }
    p
}

// ---- storage -----------------------------------------------------------------------------------------------------
/// Bytes under a folder, without following links, until `until`. Returns (size, everything was read).
fn size_of(p: &Path, until: Instant) -> (u64, bool) {
    let Ok(m) = fs::symlink_metadata(p) else { return (0, false) };
    if m.is_symlink() { return (0, true); }
    if !m.is_dir() { return (on_disk(&m), true); }
    let (mut total, mut whole, mut stack) = (0u64, true, vec![p.to_path_buf()]);
    while let Some(d) = stack.pop() {
        if Instant::now() > until { return (total, false); }
        if private_folder(&d) { whole = false; continue; }
        let Ok(list) = fs::read_dir(&d) else { whole = false; continue };
        for e in list.flatten() { let Ok(m) = e.metadata() else { continue }; if m.is_symlink() { continue; } if m.is_dir() { stack.push(e.path()); } else { total += on_disk(&m); } }
    }
    (total, whole)
}
#[cfg(unix)] fn on_disk(m: &fs::Metadata) -> u64 { use std::os::unix::fs::MetadataExt; m.blocks() * 512 }
#[cfg(not(unix))] fn on_disk(m: &fs::Metadata) -> u64 { m.len() }
/// Folders macOS guards with a prompt of their own (other apps' data, photo libraries). Never opened just to count bytes.
fn private_folder(p: &Path) -> bool {
    if !cfg!(target_os = "macos") { return false; }
    let s = p.to_string_lossy();
    ["/Library/Containers", "/Library/Group Containers", "/Library/Mail", "/Library/Messages", "/Library/Safari", "/Library/Calendars", "/Library/Application Support/AddressBook", ".photoslibrary", ".musiclibrary", ".tvlibrary"].iter().any(|x| s.ends_with(x))
}
fn storage(app: &AppHandle, path: Option<&str>) -> Res {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    let dir = path.map(PathBuf::from).unwrap_or(home).canonicalize().map_err(|_| "That folder is no longer there.".to_string())?;
    let kids: Vec<PathBuf> = fs::read_dir(&dir).map_err(|_| "Flick isn’t allowed to look in that folder.".to_string())?.flatten().map(|e| e.path()).collect();
    let until = Instant::now() + Duration::from_secs(25); let next = std::sync::atomic::AtomicUsize::new(0); let out = Mutex::new(vec![]);
    std::thread::scope(|s| for _ in 0..4 { s.spawn(|| loop { let Some(p) = kids.get(next.fetch_add(1, Ordering::Relaxed)) else { break }; let r = size_of(p, until); out.lock().unwrap().push((p.clone(), r)); }); });
    let mut items = out.into_inner().unwrap(); items.sort_by(|a, b| b.1 .0.cmp(&a.1 .0));
    let partial = items.iter().any(|i| !i.1 .1); let (total, free) = os::disk_space(&dir)?;
    Ok(json!({ "path": show_path(&dir), "parent": dir.parent().map(show_path), "total": total, "free": free, "partial": partial,
        "items": items.iter().filter(|i| i.1 .0 > 0).take(60).map(|(p, (n, _))| json!({ "name": p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), "path": show_path(p), "size": n, "dir": p.is_dir() && !p.extension().map_or(false, |e| e == "app") })).collect::<Vec<_>>() }))
}
/// Without the `\\?\` that Windows puts in front of canonical paths.
fn show_path(p: &Path) -> String { let s = p.to_string_lossy(); s.strip_prefix(r"\\?\").unwrap_or(&s).to_string() }

// ---- cleaner -----------------------------------------------------------------------------------------------------
pub struct Junk { pub id: &'static str, pub label: &'static str, pub detail: &'static str, pub size: u64, pub paths: Vec<PathBuf> }
const DAY: u64 = 86_400;
pub(crate) fn older_than(p: &Path, days: u64) -> bool { fs::symlink_metadata(p).and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).map_or(false, |d| d.as_secs() > days * DAY) }
/// The entries of a folder that `keep` accepts. Links are never listed, so nothing outside the folder can be reached.
pub(crate) fn entries(dir: &Path, keep: impl Fn(&Path, &str) -> bool) -> Vec<PathBuf> {
    fs::read_dir(dir).map(|l| l.flatten().filter(|e| !e.file_type().map_or(true, |t| t.is_symlink())).map(|e| e.path()).filter(|p| p.file_name().and_then(|n| n.to_str()).map_or(false, |n| keep(p, n))).collect()).unwrap_or_default()
}
fn is_installer(name: &str) -> bool { let n = name.to_ascii_lowercase(); [".dmg", ".pkg", ".msi", ".msix"].iter().any(|e| n.ends_with(e)) }
fn junk(app: &AppHandle) -> Vec<Junk> {
    let Ok(home) = app.path().home_dir() else { return vec![] };
    let mut v = os::junk(&home);
    v.push(Junk { id: "installers", label: "Old installers", detail: "App installers in Downloads from more than 30 days ago", size: 0, paths: entries(&home.join("Downloads"), |p, n| is_installer(n) && p.is_file() && older_than(p, 30)) });
    let until = Instant::now() + Duration::from_secs(20);
    for j in &mut v { j.size = j.paths.iter().map(|p| size_of(p, until).0).sum(); }
    v
}
/// To the Trash, never deleted. Returns (moved, failed).
fn trash(paths: &[PathBuf]) -> Result<(usize, usize), String> { os::trash(paths) }

// ---- speed and battery ---------------------------------------------------------------------------------------------
fn disk_speed(app: &AppHandle) -> Res {
    const MB: usize = 1024 * 1024; const N: usize = 128; const CHUNK: usize = 4 * MB;
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?; fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    if os::disk_space(&dir)?.1 < 2 << 30 { return Err("There is less than 2 GB free, so Flick won’t run this test.".into()); }
    let p = dir.join("speed-test.tmp"); let r = speed(&p, N, CHUNK); let _ = fs::remove_file(&p);
    let (w, rd) = r.map_err(|e| format!("The test could not finish: {e}"))?; let total = (N * CHUNK) as f64 / 1e6;
    Ok(json!([["Write", format!("{:.0} MB/s", total / w)], ["Read", format!("{:.0} MB/s", total / rd)]]))
}
/// Seconds to write and to read back `n` chunks, past the system's cache (otherwise this would measure memory).
fn speed(p: &Path, n: usize, chunk: usize) -> std::io::Result<(f64, f64)> {
    use std::io::{Read, Write};
    // Unbuffered access on Windows needs the memory aligned to the disk's sectors.
    let mut raw = vec![0u8; chunk + 4096]; let off = raw.as_ptr().align_offset(4096); let buf = &mut raw[off..off + chunk];
    let mut x = 0x9E37_79B9_7F4A_7C15u64; for b in buf.chunks_exact_mut(8) { x ^= x << 13; x ^= x >> 7; x ^= x << 17; b.copy_from_slice(&x.to_le_bytes()); }   // not compressible
    let mut f = os::uncached(p, true)?; let t = Instant::now(); for _ in 0..n { f.write_all(buf)?; } f.sync_all()?; let w = t.elapsed().as_secs_f64(); drop(f);
    let mut f = os::uncached(p, false)?; let t = Instant::now(); for _ in 0..n { f.read_exact(buf)?; } Ok((w, t.elapsed().as_secs_f64()))
}
fn battery() -> Res { let v = os::battery()?; if v.is_empty() { Err("This computer has no battery.".into()) } else { Ok(json!(v)) } }
fn reveal(p: &Path) { os::reveal(p) }

/// A picture of the screen was taken: open the wheel on it, so annotate, compress and the rest are one flick away.
pub(crate) fn deliver_shot(app: &AppHandle, p: PathBuf) { let a = app.clone(); let _ = app.run_on_main_thread(move || crate::files::deliver(&a, vec![p], Some("wheel".into()))); }

#[cfg(windows)] use crate::system_win as os;

#[cfg(all(unix, not(target_os = "macos")))]
mod os {
    use super::*;
    const NO: &str = "This isn’t available on Linux yet.";
    pub fn run(_: &AppHandle, _: &str, _: &Value) -> Res { Err(NO.into()) }
    pub fn awake(_: bool) -> Result<(), String> { Err(NO.into()) }
    pub fn desktop_icons(_: Option<bool>) -> Result<bool, String> { Err(NO.into()) }
    pub fn clipboard_stamp() -> u64 { 0 }
    pub fn clipboard_read() -> (Option<String>, Vec<String>) { use clipboard_rs::{Clipboard, ClipboardContext}; (ClipboardContext::new().ok().and_then(|c| c.get_text().ok()), vec![]) }
    pub fn clipboard_write(_: Option<&str>, _: bool) {}
    pub fn disk_space(_: &Path) -> Result<(u64, u64), String> { Err(NO.into()) }
    pub fn junk(_: &Path) -> Vec<Junk> { vec![] }
    pub fn trash(_: &[PathBuf]) -> Result<(usize, usize), String> { Err(NO.into()) }
    pub fn uncached(p: &Path, write: bool) -> std::io::Result<fs::File> { if write { fs::File::create(p) } else { fs::File::open(p) } }
    pub fn battery() -> Result<Vec<(String, String)>, String> { Err(NO.into()) }
    pub fn reveal(_: &Path) {}
}

#[cfg(target_os = "macos")]
mod os {
    use super::*;
    use std::process::Child;

    /// Runs the bundled helper. It sits next to the app's own program.
    pub fn helper(cmd: &str, arg: Value, secs: u64) -> Res {
        let exe = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join("flick-native"))).filter(|p| p.exists()).ok_or("A part of Flick is missing. Reinstall it to use this.")?;
        // Its answer is read even when it reports a failure, so this cannot use run_with_timeout.
        let mut child = Command::new(exe).arg(cmd).arg(arg.to_string()).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null()).spawn().map_err(|e| e.to_string())?;
        let mut out = child.stdout.take().ok_or("no output")?; let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || { let mut s = String::new(); let _ = std::io::Read::read_to_string(&mut out, &mut s); let _ = tx.send(s); });
        let got = rx.recv_timeout(Duration::from_secs(secs)); if got.is_err() { let _ = child.kill(); } let _ = child.wait();
        answer(&got.map_err(|_| "That took too long, so Flick stopped it.".to_string())?)
    }
    pub fn answer(s: &str) -> Res {
        let v: Value = serde_json::from_str(s).map_err(|_| "That didn’t work, and macOS didn’t say why.".to_string())?;
        match v.get("error").and_then(Value::as_str) { Some(e) => Err(e.into()), None => Ok(v.get("ok").cloned().unwrap_or(Value::Null)) }
    }
    fn script(s: &str, secs: u64) -> Result<String, String> {
        let o = Command::new("/usr/bin/osascript"); let mut o = o; o.args(["-e", s]);
        run_with_timeout(o, Duration::from_secs(secs)).map(|o| String::from_utf8_lossy(&o.stdout).trim_end().to_string()).ok_or_else(|| "Allow Flick under Privacy & Security > Automation, then try again.".into())
    }
    fn settings(pane: &str) { let _ = Command::new("/usr/bin/open").arg(format!("x-apple.systempreferences:{pane}")).spawn(); }
    /// The selected folder or file in Finder, else the folder its front window shows (the desktop if none is open).
    fn finder_items() -> Result<Vec<PathBuf>, String> {
        let s = script("tell application \"Finder\"\nset s to selection as alias list\nif s is {} then set s to {insertion location as alias}\nset out to \"\"\nrepeat with f in s\nset out to out & POSIX path of f & linefeed\nend repeat\nreturn out\nend tell", 30)?;
        Ok(s.lines().filter(|l| !l.is_empty()).map(|l| PathBuf::from(if l.len() > 1 { l.trim_end_matches('/') } else { l })).collect())
    }
    fn finder_folder() -> Result<PathBuf, String> { Ok(PathBuf::from(script("tell application \"Finder\" to return POSIX path of (insertion location as alias)", 30)?)) }
    fn need_accessibility(why: &str) -> Result<(), String> {
        if crate::mac::accessibility_granted() { return Ok(()); }
        crate::mac::request_accessibility(); Err(format!("Allow Flick under Privacy & Security > Accessibility so it can {why}."))
    }
    fn stamp() -> String { text("/bin/date", &["+%Y-%m-%d at %H.%M.%S"], 2).unwrap_or_else(|_| "now".into()) }
    fn shots_dir(app: &AppHandle) -> PathBuf {
        let set = text("/usr/bin/defaults", &["read", "com.apple.screencapture", "location"], 2).ok().map(|s| if let Some(r) = s.strip_prefix("~/") { app.path().home_dir().unwrap_or_default().join(r) } else { PathBuf::from(s) }).filter(|p| p.is_dir());
        set.or_else(|| app.path().desktop_dir().ok()).unwrap_or_else(std::env::temp_dir)
    }
    const DAMAGED_ROOTS: &str = "/Applications";
    /// The app at `path`, only if it is one the list shows: a real .app directly in an Applications folder.
    fn installed(app: &AppHandle, path: &str) -> Result<Value, String> {
        let list = helper("apps", json!({ "keep": app.config().identifier }), 20)?;
        let found = list.as_array().and_then(|l| l.iter().find(|a| a["path"] == path)).cloned().ok_or(format!("That app is not in {DAMAGED_ROOTS}."))?;
        if fs::symlink_metadata(path).map_or(true, |m| m.is_symlink()) { return Err("That is a link to an app somewhere else.".into()); }
        Ok(found)
    }
    /// What an app keeps outside itself. Exact names only: the bundle id, or the app's own name in the folders apps use it in.
    pub fn leftovers(home: &Path, id: &str, name: &str) -> Vec<PathBuf> {
        let lib = home.join("Library"); let ok = |s: &str| s.len() > 2 && !s.contains('/') && !s.starts_with('.');
        let mut v = vec![];
        if ok(id) && id.contains('.') {
            for d in ["Application Support", "Caches", "HTTPStorages", "WebKit", "Logs", "Application Scripts"] { v.push(lib.join(d).join(id)); }
            v.push(lib.join("Preferences").join(format!("{id}.plist"))); v.push(lib.join("Saved Application State").join(format!("{id}.savedState")));
            v.push(lib.join("LaunchAgents").join(format!("{id}.plist"))); v.push(lib.join("Containers").join(id));
        }
        if ok(name) { for d in ["Application Support", "Caches", "Logs"] { v.push(lib.join(d).join(name)); } }
        v.retain(|p| fs::symlink_metadata(p).map_or(false, |m| !m.is_symlink())); v.dedup(); v
    }
    fn wifi_names() -> Result<Vec<String>, String> {
        let ports = text("/usr/sbin/networksetup", &["-listallhardwareports"], 5)?; let dev = wifi_device(&ports).ok_or("This Mac has no Wi-Fi.")?;
        Ok(text("/usr/sbin/networksetup", &["-listpreferredwirelessnetworks", &dev], 5)?.lines().skip(1).map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect())
    }
    pub fn wifi_device(ports: &str) -> Option<String> {
        let mut l = ports.lines(); while let Some(x) = l.next() { if x.starts_with("Hardware Port:") && (x.contains("Wi-Fi") || x.contains("AirPort")) { return l.next()?.strip_prefix("Device: ").map(|d| d.trim().to_string()); } } None
    }

    pub fn run(app: &AppHandle, id: &str, arg: &Value) -> Res {
        match id {
            w if w.starts_with("win-") => {
                need_accessibility("move windows")?;
                helper("move", json!({ "spot": &w[4..], "pid": FRONT.load(Ordering::Relaxed) }), 8)
            }
            "cap-screenshot" => {
                std::thread::sleep(Duration::from_millis(180));   // let the wheel fade from the screen first
                let p = free_name(&shots_dir(app), &format!("Screenshot {}", stamp()), "png");
                if helper("snap", json!({ "path": p }), 600)? == json!(true) { deliver_shot(app, p); } Ok(Value::Null)
            }
            // Apple's own recorder: it asks for its own permissions and saves where screenshots go.
            "cap-video" => { let _ = Command::new("/usr/bin/open").args(["-b", "com.apple.screenshot.launcher"]).spawn(); Ok(Value::Null) }
            "cap-text" => {
                std::thread::sleep(Duration::from_millis(180)); fs::create_dir_all(temp_dir()).map_err(|e| e.to_string())?;
                let v = helper("snap-text", json!({ "path": temp_dir().join("text.png") }), 600)?;
                match v.as_str() { None => Ok(Value::Null), Some(t) if t.trim().is_empty() => Err("No text was found there.".into()), Some(t) => { write_clipboard(t, false); let n = t.split_whitespace().count(); said(format!("Copied {n} word{}", plural(n))) } }
            }
            "cap-color" => match helper("colour", json!({}), 300)?.as_str() { Some(h) => { write_clipboard(h, false); said(format!("Copied {h}")) } None => Ok(Value::Null) },
            "find-path" => { let l = finder_items()?; write_clipboard(&l.iter().map(|p| p.to_string_lossy().into_owned()).collect::<Vec<_>>().join("\n"), false); said(if l.len() == 1 { format!("Copied {}", l[0].display()) } else { format!("Copied {} paths", l.len()) }) }
            "find-terminal" => { let one = finder_items()?.into_iter().next().filter(|p| p.is_dir()); let dir = match one { Some(d) => d, None => finder_folder()? }; Command::new("/usr/bin/open").args(["-a", "Terminal"]).arg(dir).spawn().map_err(|e| e.to_string())?; Ok(Value::Null) }
            "find-new" => {
                let p = free_name(&finder_folder()?, "Untitled", "txt"); fs::OpenOptions::new().write(true).create_new(true).open(&p).map_err(|_| "Flick isn’t allowed to make files in that folder.".to_string())?; reveal(&p); Ok(Value::Null)
            }
            "find-hidden" => { need_accessibility("press Finder’s own keys")?; helper("hidden-files", json!({}), 8) }
            "sw-theme" => { script("tell application \"System Events\" to tell appearance preferences to set dark mode to not dark mode", 30)?; Ok(Value::Null) }
            "sw-clean" => helper("clean-screen", json!({}), 200),
            "sw-displays" => { settings("com.apple.Displays-Settings.extension"); Ok(Value::Null) }
            "mac-login" => { settings("com.apple.LoginItems-Settings.extension"); Ok(Value::Null) }
            "sw-eject" => { let v = helper("eject", json!({}), 60)?; said(ejected(&v)) }
            "sw-quit" => { let n = helper("quit-all", json!({ "keep": app.config().identifier }), 20)?.as_u64().unwrap_or(0) as usize; said(if n == 0 { "No other apps are open".into() } else { format!("Asked {n} app{} to quit", plural(n)) }) }
            "apps" => helper("apps", json!({ "keep": app.config().identifier }), 20),
            "app-details" => {
                let a = installed(app, arg_str(arg, "path")?)?; let until = Instant::now() + Duration::from_secs(20); let home = app.path().home_dir().map_err(|e| e.to_string())?;
                let left = leftovers(&home, a["id"].as_str().unwrap_or(""), a["name"].as_str().unwrap_or(""));
                Ok(json!({ "size": size_of(Path::new(a["path"].as_str().unwrap_or("")), until).0, "running": a["running"], "leftovers": left.iter().map(|p| json!({ "name": p.file_name().map(|n| n.to_string_lossy().into_owned()), "path": p, "size": size_of(p, until).0, "dir": p.is_dir() })).collect::<Vec<_>>() }))
            }
            "app-uninstall" => {
                let a = installed(app, arg_str(arg, "path")?)?; if a["running"] == json!(true) { return Err(format!("Quit {} first.", a["name"].as_str().unwrap_or("the app"))); }
                let home = app.path().home_dir().map_err(|e| e.to_string())?; let main = PathBuf::from(a["path"].as_str().unwrap_or(""));
                let (n, _) = trash(&[main])?; if n == 0 { return Err("macOS didn’t let Flick move this app. Drag it to the Trash in Finder instead.".into()); }
                // Only files this side finds again itself; the page can leave some out but never add any.
                let want: HashSet<&str> = arg.get("leftovers").and_then(Value::as_array).map(|l| l.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
                let left: Vec<PathBuf> = leftovers(&home, a["id"].as_str().unwrap_or(""), a["name"].as_str().unwrap_or("")).into_iter().filter(|p| want.contains(p.to_string_lossy().as_ref())).collect();
                let (_, bad) = if left.is_empty() { (0, 0) } else { trash(&left)? };
                said(format!("{} is in the Trash.{}", a["name"].as_str().unwrap_or("The app"), if bad > 0 { format!(" {bad} of its files could not be moved.") } else { String::new() }))
            }
            "app-fix" => {
                let a = installed(app, arg_str(arg, "path")?)?; let p = a["path"].as_str().unwrap_or("");
                let _ = text("/usr/bin/xattr", &["-dr", "com.apple.quarantine", p], 60);
                if installed(app, p)?["quarantined"] == json!(true) { return Err("macOS didn’t let Flick change this app. It may belong to another user on this Mac.".into()); }
                said(format!("Done. Try opening {} again.", a["name"].as_str().unwrap_or("it")))
            }
            "mac-wifi" => { let n = wifi_names()?; if n.is_empty() { Err("No saved networks were found.".into()) } else { Ok(json!(n)) } }
            "wifi-password" => {
                let name = arg_str(arg, "name")?; if !wifi_names()?.iter().any(|n| n == name) { return Err("That network isn’t saved on this Mac.".into()); }
                text("/usr/bin/security", &["find-generic-password", "-D", "AirPort network password", "-wa", name], 120).map(Value::String).map_err(|_| "macOS didn’t give Flick this password. It may be saved in iCloud Keychain only, or you chose not to allow it. You can see it in System Settings > Wi-Fi.".into())
            }
            "mac-net" => {
                let v: Value = serde_json::from_str(&text("/usr/bin/networkQuality", &["-c"], 60).map_err(|_| "The test could not reach Apple’s servers. Check your connection.".to_string())?).map_err(|_| "The test gave no answer.".to_string())?;
                Ok(json!(network(&v)))
            }
            "transcribe-languages" => helper(id, json!({}), 30), "translate-languages" => helper(id, json!({}), 30),
            "transcribe" => helper(id, json!({ "path": allowed(app, arg_str(arg, "path")?)?, "lang": arg_str(arg, "lang")? }), 3 * 3600),
            "translate" => helper(id, json!({ "text": arg_str(arg, "text")?, "to": arg_str(arg, "to")? }), 600),
            "ringtone" => {
                let wav = allowed(app, arg_str(arg, "wav")?)?; let name: String = arg_str(arg, "name")?.chars().filter(|c| !"/\\:".contains(*c)).take(80).collect();
                let beside = arg.get("src").and_then(Value::as_str).and_then(|s| allowed(app, s).ok()).and_then(|p| p.parent().map(Path::to_path_buf));
                let out = free_name(&beside.or_else(|| app.path().download_dir().ok()).unwrap_or_else(temp_dir), if name.trim().is_empty() { "Ringtone" } else { name.trim() }, "m4r");
                let r = text("/usr/bin/afconvert", &[&wav.to_string_lossy(), &out.to_string_lossy(), "-f", "m4af", "-d", "aac", "-b", "192000"], 120); let _ = fs::remove_file(&wav);
                if r.is_err() || !out.exists() { return Err("macOS couldn’t make a ringtone from this sound.".into()); }
                reveal(&out); said(out.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default())
            }
            _ => Err("Flick can’t do that on this Mac.".into()),
        }
    }
    pub fn ejected(v: &Value) -> String {
        let l = |k: &str| v[k].as_array().map(|a| a.iter().filter_map(Value::as_str).map(String::from).collect::<Vec<_>>()).unwrap_or_default(); let (ok, busy) = (l("ejected"), l("busy"));
        match (ok.len(), busy.len()) { (0, 0) => "No disks to eject".into(), (_, 0) => format!("Ejected {}", ok.join(", ")), (0, _) => format!("Still in use: {}", busy.join(", ")), _ => format!("Ejected {}. Still in use: {}", ok.join(", "), busy.join(", ")) }
    }
    pub fn network(v: &Value) -> Vec<(String, String)> {
        let mbps = |k: &str| v[k].as_f64().map(|b| format!("{:.0} Mbps", b / 1e6)); let mut r = vec![];
        if let Some(d) = mbps("dl_throughput") { r.push(("Download".into(), d)); } if let Some(u) = mbps("ul_throughput") { r.push(("Upload".into(), u)); }
        if let Some(t) = v["base_rtt"].as_f64() { r.push(("Idle delay".into(), format!("{t:.0} ms"))); }
        if let Some(n) = v["responsiveness"].as_f64() { r.push(("Delay while busy".into(), format!("{:.0} ms ({})", 60_000.0 / n.max(1.0), if n < 200.0 { "slow" } else if n < 1000.0 { "fair" } else { "good" }))); }
        r
    }

    static CAFFEINE: Mutex<Option<Child>> = Mutex::new(None);
    pub fn awake(on: bool) -> Result<(), String> {
        let mut c = CAFFEINE.lock().unwrap(); if let Some(mut old) = c.take() { let _ = old.kill(); let _ = old.wait(); }
        // -w: ends with Flick, even if Flick crashes.
        if on { *c = Some(Command::new("/usr/bin/caffeinate").args(["-di", "-w", &std::process::id().to_string()]).spawn().map_err(|e| e.to_string())?); } Ok(())
    }
    /// macOS 14 has a switch of its own that applies at once. Before that, Finder must restart to notice.
    pub fn desktop_icons(show: Option<bool>) -> Result<bool, String> {
        let (domain, key, hidden_is) = if mac_version() >= 14 { ("com.apple.WindowManager", "StandardHideDesktopIcons", true) } else { ("com.apple.finder", "CreateDesktop", false) };
        let now = text("/usr/bin/defaults", &["read", domain, key], 3).ok().map_or(false, |v| matches!(v.trim(), "1" | "true" | "YES") == hidden_is);
        let hide = show.map_or(!now, |s| !s); if hide == now { return Ok(now); }
        text("/usr/bin/defaults", &["write", domain, key, "-bool", if hide == hidden_is { "true" } else { "false" }], 3)?;
        if domain == "com.apple.finder" { let _ = text("/usr/bin/killall", &["Finder"], 3); } Ok(hide)
    }
    pub fn clipboard_stamp() -> u64 { crate::mac::clip_stamp() }
    pub fn clipboard_read() -> (Option<String>, Vec<String>) { crate::mac::clip_read() }
    pub fn clipboard_write(t: Option<&str>, private: bool) { crate::mac::clip_write(t, private) }
    pub fn disk_space(p: &Path) -> Result<(u64, u64), String> { let o = text("/bin/df", &["-k", &p.to_string_lossy()], 5)?; df(&o).ok_or_else(|| "The disk size could not be read.".into()) }
    pub fn df(o: &str) -> Option<(u64, u64)> { let l = o.lines().last()?; let n: Vec<u64> = l.split_whitespace().filter_map(|x| x.parse().ok()).collect(); Some((n.first()? * 1024, n.get(2)? * 1024)) }
    pub fn junk(home: &Path) -> Vec<Junk> {
        let lib = home.join("Library"); let open: HashSet<String> = helper("running", json!({}), 20).ok().and_then(|v| v.as_array().map(|l| l.iter().filter_map(Value::as_str).map(str::to_lowercase).collect())).unwrap_or_default();
        vec![
            Junk { id: "caches", label: "App caches", detail: "Copies that apps make again when they need them. Open apps are skipped", size: 0, paths: entries(&lib.join("Caches"), |_, n| cache_ok(n, &open)) },
            Junk { id: "logs", label: "Logs", detail: "Notes that apps write about themselves, more than a week old", size: 0, paths: entries(&lib.join("Logs"), |p, _| older_than(p, 7)) },
            Junk { id: "xcode", label: "Xcode build files", detail: "Xcode makes these again the next time you build", size: 0, paths: entries(&lib.join("Developer/Xcode/DerivedData"), |_, _| true) },
        ]
    }
    /// Leaves the system's own caches, Flick's, and those of apps that are open (by id or by name, whole word) alone.
    pub fn cache_ok(name: &str, open: &HashSet<String>) -> bool {
        let n = name.to_lowercase(); if n.starts_with('.') || n.starts_with("com.apple.") || n.contains("gizmobit") || ["cloudkit", "familycircle", "geoservices", "gamekit", "passkit", "askpermissiond", "ms-playwright"].contains(&n.as_str()) { return false; }
        !open.iter().any(|o| !o.is_empty() && (n == *o || n.starts_with(&format!("{o}.")) || o.split('.').nth(1).map_or(false, |vendor| vendor.len() > 2 && (n == vendor || n.starts_with(&format!("com.{vendor}."))))))
    }
    pub fn trash(paths: &[PathBuf]) -> Result<(usize, usize), String> {
        let v = helper("trash", json!({ "paths": paths }), 300)?; Ok((v["moved"].as_u64().unwrap_or(0) as usize, v["failed"].as_array().map_or(0, Vec::len)))
    }
    pub fn uncached(p: &Path, write: bool) -> std::io::Result<fs::File> {
        use std::os::fd::AsRawFd; extern "C" { fn fcntl(fd: i32, cmd: i32, ...) -> i32; } const F_NOCACHE: i32 = 48;
        let f = if write { fs::File::create(p)? } else { fs::File::open(p)? }; unsafe { fcntl(f.as_raw_fd(), F_NOCACHE, 1i32); } Ok(f)
    }
    pub fn battery() -> Result<Vec<(String, String)>, String> { Ok(battery_facts(&text("/usr/sbin/system_profiler", &["SPPowerDataType"], 15)?)) }
    pub fn battery_facts(s: &str) -> Vec<(String, String)> {
        let get = |k: &str| s.lines().find_map(|l| l.trim().strip_prefix(k).and_then(|r| r.strip_prefix(':')).map(|v| v.trim().to_string())); let mut r = vec![];
        if let Some(v) = get("Cycle Count") { r.push(("Charge cycles".to_string(), v)); } else { return r; }
        if let Some(v) = get("Condition") { r.push(("Condition".into(), v)); } if let Some(v) = get("Maximum Capacity") { r.push(("Holds, compared to new".into(), v)); }
        if let Some(v) = get("State of Charge (%)") { r.push(("Charge now".into(), format!("{v}%"))); } if let Some(v) = get("Charging") { r.push(("Charging".into(), v)); } r
    }
    pub fn reveal(p: &Path) { let _ = Command::new("/usr/bin/open").arg("-R").arg(p).spawn(); }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test] fn reads_what_macos_prints() {
            assert_eq!(wifi_device("\nHardware Port: Ethernet Adapter (en3)\nDevice: en3\nEthernet Address: x\n\nHardware Port: Wi-Fi\nDevice: en0\n").as_deref(), Some("en0"));
            assert_eq!(df("Filesystem 1024-blocks Used Available Capacity iused ifree %iused Mounted on\n/dev/disk3s5 1000 400 600 40% 1 2 0% /System/Volumes/Data"), Some((1_024_000, 614_400)));
            let b = battery_facts("  Health Information:\n   Cycle Count: 120\n   Condition: Normal\n   Maximum Capacity: 94%\n  State of Charge (%): 53\n"); assert_eq!(b[0], ("Charge cycles".into(), "120".into())); assert_eq!(b[2].1, "94%"); assert!(battery_facts("Power:\n").is_empty());
            let n = network(&json!({ "dl_throughput": 123_400_000.0, "ul_throughput": 20e6, "base_rtt": 18.2, "responsiveness": 600.0 })); assert_eq!(n[0].1, "123 Mbps"); assert_eq!(n[3].1, "100 ms (fair)");
        }
        #[test] fn helper_answers() { assert_eq!(answer("{\"ok\":[1]}"), Ok(json!([1]))); assert_eq!(answer("{\"error\":\"No.\"}"), Err("No.".into())); assert!(answer("").is_err()); }
        #[test] fn caches_of_open_apps_and_the_system_are_left_alone() {
            let open: HashSet<String> = ["com.google.chrome", "google chrome"].iter().map(|s| s.to_string()).collect();
            for n in ["com.apple.Safari", "Google", "com.google.Chrome", "com.google.Keystone", "dev.gizmobit.app", ".hidden"] { assert!(!cache_ok(n, &open), "{n}"); }
            assert!(cache_ok("com.spotify.client", &open)); assert!(cache_ok("pip", &open));
        }
        #[test] fn leftovers_are_exact_names_only() {
            let h = std::env::temp_dir().join(format!("flick-left-{}", std::process::id())); let l = h.join("Library");
            for p in ["Caches/com.acme.pen", "Caches/com.acme.pencil", "Application Support/Pen", "Application Support/Pencil"] { fs::create_dir_all(l.join(p)).unwrap(); }
            fs::create_dir_all(l.join("Preferences")).unwrap(); fs::write(l.join("Preferences/com.acme.pen.plist"), "x").unwrap();
            let v = leftovers(&h, "com.acme.pen", "Pen"); assert_eq!(v.len(), 3, "{v:?}"); assert!(v.iter().all(|p| !p.to_string_lossy().contains("encil")));
            assert!(leftovers(&h, "", "").is_empty()); assert!(leftovers(&h, "../..", "..").is_empty()); fs::remove_dir_all(h).unwrap();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn history_is_newest_first_without_repeats_and_bounded() {
        let mut v = vec![]; for i in 0..60 { remember(&mut v, format!("t{i}"), i, 0); } assert_eq!(v.len(), KEEP); assert_eq!(v[0].text, "t59");
        remember(&mut v, "t30".into(), 99, 0); assert_eq!(v[0].id, 99); assert_eq!(v.iter().filter(|c| c.text == "t30").count(), 1);
        remember(&mut v, "  \n".into(), 100, 0); remember(&mut v, "x".repeat(MAX_CLIP + 1), 101, 0); assert_eq!(v[0].id, 99);
    }
    #[test] fn passwords_marked_private_are_skipped() {
        let f = |s: &[&str]| is_private(&s.iter().map(|x| x.to_string()).collect::<Vec<_>>());
        assert!(f(&["public.utf8-plain-text", "org.nspasteboard.ConcealedType"])); assert!(f(&["ExcludeClipboardContentFromMonitorProcessing"])); assert!(!f(&["public.utf8-plain-text", "public.html"]));
    }
    #[test] fn sizes_skip_links_and_names_never_collide() {
        let d = std::env::temp_dir().join(format!("flick-size-{}", std::process::id())); fs::create_dir_all(d.join("in")).unwrap(); fs::write(d.join("in/a.bin"), vec![1u8; 20_000]).unwrap();
        #[cfg(unix)] std::os::unix::fs::symlink("/usr", d.join("in/link")).unwrap();
        let (n, whole) = size_of(&d, Instant::now() + Duration::from_secs(5)); assert!(whole && n >= 20_000 && n < 200_000, "{n}");
        assert_eq!(entries(&d.join("in"), |_, _| true).len(), 1);
        assert_eq!(free_name(&d.join("in"), "a", "bin"), d.join("in/a 2.bin")); fs::remove_dir_all(d).unwrap();
    }
    #[test] fn only_installers_count_as_installers() { assert!(is_installer("App.DMG") && is_installer("x.pkg")); assert!(!is_installer("photos.zip") && !is_installer("setup.exe") && !is_installer("dmg")); }
    #[test] fn disk_test_measures_and_reads_back() { let p = std::env::temp_dir().join(format!("flick-speed-{}", std::process::id())); let (w, r) = speed(&p, 2, 1 << 20).unwrap(); fs::remove_file(p).unwrap(); assert!(w > 0.0 && r > 0.0); }
    /// Every id the wheel offers has code behind it: the web list and this one are compared by a web test, which reads these two constants.
    #[test] fn move_ids_are_unique() { let all: Vec<_> = COMMON.iter().chain(MAC_ONLY).collect(); assert_eq!(all.iter().collect::<HashSet<_>>().len(), all.len()); }
}
