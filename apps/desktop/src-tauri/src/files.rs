//! Files that reach the app from outside (dock drop, deep link, "Open with", command line, Finder actions).
//! Only paths that arrived through one of those routes may be read, and results are written next to the original.
use serde::Serialize;
use std::{collections::HashSet, fs, path::{Path, PathBuf}, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Default)]
pub struct Allowed(pub Mutex<HashSet<PathBuf>>);
#[derive(Default)]
pub struct Pending(pub Mutex<Vec<Delivery>>);

#[derive(Serialize, Clone, Debug)]
pub struct Delivery { pub paths: Vec<String>, pub action: Option<String> }

pub const MAX_BYTES: u64 = 512 * 1024 * 1024;
pub const ACTIONS: &[&str] = &["wheel", "compress", "to-jpg", "to-png", "to-webp", "crop", "resize", "background", "metadata", "rotate", "split", "to-txt", "merge", "zip", "inspect", "hash"];

pub fn pct_decode(s: &str) -> String {
    let b = s.as_bytes(); let mut out = Vec::with_capacity(b.len()); let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Some(v) = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()) { out.push(v); i += 3; continue; }
        }
        out.push(if b[i] == b'+' { b' ' } else { b[i] }); i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// `gizmobit://act?action=compress&path=%2FUsers%2F...` -> (action, path)
pub fn parse_url(u: &str) -> Option<(Option<String>, PathBuf)> {
    if let Some(rest) = u.strip_prefix("file://") { return Some((None, PathBuf::from(pct_decode(rest)))); }
    let q = u.strip_prefix("gizmobit://")?.split_once('?')?.1;
    let (mut action, mut path) = (None, None);
    for kv in q.split('&') { if let Some((k, v)) = kv.split_once('=') { match k { "action" => action = Some(pct_decode(v)), "path" => path = Some(PathBuf::from(pct_decode(v))), _ => {} } } }
    Some((action.filter(|a| ACTIONS.contains(&a.as_str())), path?))
}

/// Command-line / second-instance arguments: `--action compress /a.png /b.png`, deep-link URLs, or bare paths.
pub fn parse_args(args: &[String]) -> (Vec<PathBuf>, Option<String>) {
    let (mut paths, mut action) = (vec![], None); let mut it = args.iter().skip(1);
    while let Some(a) = it.next() {
        if a == "--action" { if let Some(v) = it.next() { if ACTIONS.contains(&v.as_str()) { action = Some(v.clone()); } } }
        else if a.starts_with("gizmobit://") || a.starts_with("file://") { if let Some((act, p)) = parse_url(a) { paths.push(p); if act.is_some() { action = act; } } }
        else if !a.starts_with("--") { paths.push(PathBuf::from(a)); }
    }
    (paths, action)
}

fn allow(app: &AppHandle, p: &Path) -> Option<String> {
    let meta = fs::metadata(p).ok()?; if !meta.is_file() || meta.len() > MAX_BYTES { return None; }
    let canon = p.canonicalize().ok()?;
    app.state::<Allowed>().0.lock().unwrap().insert(canon.clone());
    Some(canon.to_string_lossy().into_owned())
}

/// Queue files for the main window and wake it. The window pulls them with `take_pending`, so nothing is lost on a cold start.
pub fn deliver(app: &AppHandle, paths: Vec<PathBuf>, action: Option<String>) {
    let ok: Vec<String> = paths.iter().filter_map(|p| allow(app, p)).collect();
    if ok.is_empty() { return; }
    app.state::<Pending>().0.lock().unwrap().push(Delivery { paths: ok, action: action.clone() });
    // Everything that arrives from outside opens in the floating editor, never in the full app window.
    let mode = if action.as_deref().map_or(true, |a| a == "wheel") { "wheel" } else { "sheet" };
    crate::show_editor(app, mode);
    let _ = app.emit_to("editor", "files-pending", ());
}

#[tauri::command]
pub fn take_pending(app: AppHandle) -> Vec<Delivery> { std::mem::take(&mut *app.state::<Pending>().0.lock().unwrap()) }

#[tauri::command]
pub fn open_files(app: AppHandle, paths: Vec<String>, action: Option<String>) {
    deliver(&app, paths.into_iter().map(PathBuf::from).collect(), action.filter(|a| ACTIONS.contains(&a.as_str())));
}

#[tauri::command]
pub fn read_file(app: AppHandle, path: String) -> Result<tauri::ipc::Response, String> {
    let p = PathBuf::from(&path).canonicalize().map_err(|_| "That file is no longer there.".to_string())?;
    if !app.state::<Allowed>().0.lock().unwrap().contains(&p) { return Err("That file was not opened through Gizmobit.".into()); }
    let meta = fs::metadata(&p).map_err(|e| e.to_string())?;
    if meta.len() > MAX_BYTES { return Err("That file is larger than 512 MB.".into()); }
    Ok(tauri::ipc::Response::new(fs::read(&p).map_err(|e| e.to_string())?))
}

/// Writes a result beside the original as "name.ext", "name (2).ext", ... Never overwrites.
#[tauri::command]
pub fn save_next_to(app: AppHandle, request: tauri::ipc::Request) -> Result<String, String> {
    let h = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).map(pct_decode).ok_or(format!("missing {k}"));
    let src = PathBuf::from(h("src")?).canonicalize().map_err(|_| "The original file is no longer there.".to_string())?;
    if !app.state::<Allowed>().0.lock().unwrap().contains(&src) { return Err("That file was not opened through Gizmobit.".into()); }
    let name = Path::new(&h("name")?).file_name().and_then(|n| n.to_str()).map(String::from).ok_or("bad name")?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("no data".into()) };
    let dir = src.parent().ok_or("no folder")?;
    let (stem, ext) = match name.rsplit_once('.') { Some((s, e)) if !s.is_empty() => (s.to_string(), format!(".{e}")), _ => (name.clone(), String::new()) };
    let mut target = dir.join(&name); let mut i = 2;
    while target.exists() { target = dir.join(format!("{stem} ({i}){ext}")); i += 1; }
    fs::write(&target, bytes).map_err(|e| e.to_string())?;
    Ok(target.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn decodes_percent_and_plus() { assert_eq!(pct_decode("%2FUsers%2Fa%20b.png"), "/Users/a b.png"); assert_eq!(pct_decode("100%"), "100%"); assert_eq!(pct_decode("%zz"), "%zz"); }
    #[test] fn parses_deep_link() {
        let (a, p) = parse_url("gizmobit://act?action=compress&path=%2Ftmp%2Fa%20b.png").unwrap();
        assert_eq!(a.as_deref(), Some("compress")); assert_eq!(p, PathBuf::from("/tmp/a b.png"));
        assert_eq!(parse_url("gizmobit://act?action=rm-rf&path=%2Fx").unwrap().0, None);   // unknown actions are dropped
        assert!(parse_url("https://evil.example/x").is_none()); assert!(parse_url("gizmobit://act?action=compress").is_none());
    }
    #[test] fn parses_argv() {
        let a = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let (p, act) = parse_args(&a(&["gizmobit", "--action", "crop", "/a.png", "/b.png"])); assert_eq!(p.len(), 2); assert_eq!(act.as_deref(), Some("crop"));
        let (_, act) = parse_args(&a(&["gizmobit", "--action", "evil", "/a.png"])); assert_eq!(act, None);
        let (p, _) = parse_args(&a(&["gizmobit", "--flag", "file:///tmp/x%20y.pdf"])); assert_eq!(p, vec![PathBuf::from("/tmp/x y.pdf")]);
    }
}
