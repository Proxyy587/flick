//! Compiles a LaTeX project with the TeX installation on this computer (TeX Live, MacTeX, MiKTeX, TinyTeX or Tectonic).
//!
//! The web app compiles in the browser; the desktop app uses the real thing, which is faster and has every package.
//! Safety: files are written only inside a private folder, names with `..` or absolute paths are refused, shell escape is
//! switched off, TeX may only write below the project folder, and a build that runs too long is killed.
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const TIMEOUT: Duration = Duration::from_secs(240);
const MAX_FILES: usize = 600;
const MAX_BYTES: usize = 200 * 1024 * 1024;

#[derive(Deserialize)]
pub struct InFile { path: String, b64: String }
#[derive(Deserialize)]
pub struct CompileReq { id: String, files: Vec<InFile>, main: String, engine: String }
#[derive(Serialize, Default)]
pub struct CompileOut { ok: bool, pdf_b64: Option<String>, log: String, tool: String, message: Option<String> }
#[derive(Serialize)]
pub struct TexInfo { found: bool, tool: String, hint: String }

/// A relative path made only of plain names, or None.
pub fn safe_rel(p: &str) -> Option<PathBuf> {
    let p = p.replace('\\', "/");
    if p.is_empty() || p.len() > 240 || p.contains('\0') || p.starts_with('/') || p.chars().nth(1) == Some(':') { return None; }
    let mut out = PathBuf::new();
    for c in Path::new(&p).components() {
        match c { Component::Normal(s) => { let s = s.to_str()?; if s.is_empty() || s.chars().any(|ch| "<>:\"|?*".contains(ch)) { return None; } out.push(s) } _ => return None }
    }
    if out.as_os_str().is_empty() { None } else { Some(out) }
}

fn extra_dirs() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = Vec::new();
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")).map(PathBuf::from);
    #[cfg(target_os = "macos")]
    { for d in ["/Library/TeX/texbin", "/usr/local/bin", "/opt/homebrew/bin", "/opt/local/bin"] { v.push(d.into()); } if let Some(h) = &home { v.push(h.join("Library/TinyTeX/bin/universal-darwin")); v.push(h.join(".TinyTeX/bin/universal-darwin")); v.push(h.join("Library/TinyTeX/bin/arm64-darwin")); } }
    #[cfg(target_os = "linux")]
    { for d in ["/usr/bin", "/usr/local/bin", "/snap/bin"] { v.push(d.into()); } if let Some(h) = &home { v.push(h.join(".TinyTeX/bin/x86_64-linux")); v.push(h.join(".TinyTeX/bin/aarch64-linux")); v.push(h.join(".local/bin")); } }
    #[cfg(target_os = "windows")]
    {
        for k in ["LOCALAPPDATA", "ProgramFiles", "ProgramFiles(x86)"] { if let Some(b) = std::env::var_os(k) { let b = PathBuf::from(b); v.push(b.join("Programs/MiKTeX/miktex/bin/x64")); v.push(b.join("MiKTeX/miktex/bin/x64")); v.push(b.join("MiKTeX/miktex/bin")); } }
        if let Some(a) = std::env::var_os("APPDATA") { v.push(PathBuf::from(a).join("TinyTeX/bin/windows")); }
        if let Some(h) = &home { v.push(h.join("AppData/Roaming/TinyTeX/bin/windows")); }
    }
    // TeX Live keeps one folder per year and platform: /usr/local/texlive/2026/bin/<platform>, C:\texlive\2026\bin\windows
    for root in ["/usr/local/texlive", "/opt/texlive", "C:\\texlive", "D:\\texlive"] {
        if let Ok(years) = fs::read_dir(root) { let mut ys: Vec<PathBuf> = years.flatten().map(|e| e.path()).collect(); ys.sort(); ys.reverse();
            for y in ys { if let Ok(plats) = fs::read_dir(y.join("bin")) { for p in plats.flatten() { v.push(p.path()); } } } }
    }
    v
}
fn search_path() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    for d in extra_dirs() { if !v.contains(&d) { v.push(d); } }
    v
}
pub fn find_tool(name: &str) -> Option<PathBuf> {
    let exts: &[&str] = if cfg!(windows) { &[".exe", ".bat", ".cmd", ""] } else { &[""] };
    for d in search_path() { for e in exts { let p = d.join(format!("{name}{e}")); if p.is_file() { return Some(p); } } }
    None
}
fn tool_env() -> Vec<(String, String)> {
    let path = std::env::join_paths(search_path()).map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
    // no shell escape, and TeX may write only below the project folder
    vec![("PATH".into(), path), ("shell_escape".into(), "f".into()), ("shell_escape_commands".into(), "".into()), ("openout_any".into(), "p".into()), ("TEXMFOUTPUT".into(), ".".into())]
}

/// Runs a program in `dir`, output to a file (no pipe can fill up), killed after the time limit. Returns (exit code, timed out).
fn run(program: &Path, args: &[&str], dir: &Path, out: &Path, budget: Duration) -> Result<(Option<i32>, bool), String> {
    let log = fs::File::create(out).map_err(|e| e.to_string())?;
    let mut cmd = Command::new(program);
    cmd.args(args).current_dir(dir).stdin(Stdio::null()).stdout(log.try_clone().map_err(|e| e.to_string())?).stderr(log);
    for (k, v) in tool_env() { cmd.env(k, v); }
    #[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    let mut child = cmd.spawn().map_err(|e| format!("could not start {}: {e}", program.display()))?;
    let t0 = Instant::now();
    loop {
        match child.try_wait().map_err(|e| e.to_string())? {
            Some(st) => return Ok((st.code(), false)),
            None => { if t0.elapsed() > budget { let _ = child.kill(); let _ = child.wait(); return Ok((None, true)); } std::thread::sleep(Duration::from_millis(40)); }
        }
    }
}

fn work_dir(id: &str) -> Result<PathBuf, String> {
    let id: String = id.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').take(40).collect();
    if id.is_empty() { return Err("bad project id".into()); }
    let d = std::env::temp_dir().join("flick-latex").join(id);
    fs::create_dir_all(&d).map_err(|e| e.to_string())?; Ok(d)
}
const MANIFEST: &str = ".flick-sources";

/// Writes the project files, only touching ones whose content changed (so latexmk can see what is new), and removes sources the user deleted.
fn sync_files(dir: &Path, files: &[InFile]) -> Result<BTreeSet<String>, String> {
    if files.len() > MAX_FILES { return Err(format!("too many files (limit {MAX_FILES})")); }
    let mut total = 0usize; let mut names = BTreeSet::new();
    for f in files {
        let rel = safe_rel(&f.path).ok_or_else(|| format!("unsafe file name: {}", f.path))?;
        let bytes = B64.decode(&f.b64).map_err(|_| format!("bad data for {}", f.path))?;
        total += bytes.len(); if total > MAX_BYTES { return Err("project is larger than 200 MB".into()); }
        let target = dir.join(&rel);
        if let Some(p) = target.parent() { fs::create_dir_all(p).map_err(|e| e.to_string())?; }
        if fs::read(&target).map(|old| old != bytes).unwrap_or(true) { fs::write(&target, &bytes).map_err(|e| e.to_string())?; }
        names.insert(rel.to_string_lossy().replace('\\', "/"));
    }
    if let Ok(old) = fs::read_to_string(dir.join(MANIFEST)) { for n in old.lines() { if !names.contains(n) { if let Some(r) = safe_rel(n) { let _ = fs::remove_file(dir.join(r)); } } } }
    let _ = fs::write(dir.join(MANIFEST), names.iter().cloned().collect::<Vec<_>>().join("\n"));
    Ok(names)
}

pub fn compile_blocking(req: CompileReq) -> CompileOut {
    let mut out = CompileOut::default();
    let engine = match req.engine.as_str() { "pdflatex" | "xelatex" | "lualatex" => req.engine.as_str(), _ => { out.message = Some("Unknown engine.".into()); return out; } };
    let main_rel = match safe_rel(&req.main) { Some(m) if m.extension().and_then(|e| e.to_str()) == Some("tex") => m, _ => { out.message = Some("The main file must be a .tex file inside the project.".into()); return out; } };
    let dir = match work_dir(&req.id) { Ok(d) => d, Err(e) => { out.message = Some(e); return out; } };
    if let Err(e) = sync_files(&dir, &req.files) { out.message = Some(e); return out; }
    let main = main_rel.to_string_lossy().replace('\\', "/");
    let stem = main.trim_end_matches(".tex").to_string();
    // build next to the main file's folder so \input paths work as written
    let sub = Path::new(&main).parent().map(|p| p.to_path_buf()).unwrap_or_default();
    let (run_dir, main_arg) = (dir.clone(), main.clone());
    let outdir = if sub.as_os_str().is_empty() { ".".to_string() } else { sub.to_string_lossy().replace('\\', "/") };
    let console = dir.join(".console.txt");
    let mut tool = String::new();
    let mut timed_out = false;

    if let Some(latexmk) = find_tool("latexmk") {
        let kind = match engine { "xelatex" => "-xelatex", "lualatex" => "-lualatex", _ => "-pdf" };
        let args = [kind, "-interaction=nonstopmode", "-file-line-error", "-synctex=1", "-f", "-outdir=.", main_arg.as_str()];
        let outarg = format!("-outdir={outdir}");
        let args: Vec<&str> = args.iter().map(|a| if a.starts_with("-outdir") { outarg.as_str() } else { *a }).collect();
        match run(&latexmk, &args, &run_dir, &console, TIMEOUT) { Ok((_, to)) => { timed_out = to; tool = format!("latexmk ({engine})"); } Err(e) => { out.message = Some(e); } }
        if tool.is_empty() || (!dir.join(format!("{stem}.pdf")).exists() && !dir.join(format!("{stem}.log")).exists()) { tool.clear(); }   // latexmk could not run (for example no Perl): fall through
    }
    if tool.is_empty() {
        if let Some(bin) = find_tool(engine) {
            let outopt = format!("-output-directory={outdir}");
            let args = ["-interaction=nonstopmode", "-file-line-error", "-synctex=1", outopt.as_str(), main_arg.as_str()];
            let mut bibbed = false; let mut pass = 0;
            while pass < 4 {
                pass += 1;
                match run(&bin, &args, &run_dir, &console, TIMEOUT) { Ok((_, to)) => { if to { timed_out = true; break; } } Err(e) => { out.message = Some(e); break; } }
                let log = fs::read_to_string(dir.join(format!("{stem}.log"))).unwrap_or_default();
                let aux = fs::read_to_string(dir.join(format!("{stem}.aux"))).unwrap_or_default();
                if !bibbed && aux.contains("\\bibdata") { if let Some(bt) = find_tool("bibtex") { let _ = run(&bt, &[stem.as_str()], &run_dir, &dir.join(".bibtex.txt"), Duration::from_secs(60)); bibbed = true; continue; } }
                if log.contains("Rerun to get") || log.contains("Label(s) may have changed") || log.contains("There were undefined references") && pass < 2 { continue; }
                break;
            }
            tool = engine.to_string();
        } else if let Some(t) = find_tool("tectonic") {
            if let Ok((_, to)) = run(&t, &["-X", "compile", "--synctex", "--outdir", outdir.as_str(), main_arg.as_str()], &run_dir, &console, TIMEOUT) { timed_out = to; }
            tool = "tectonic".into();
        } else {
            out.message = Some("No TeX installation was found on this computer. Install TeX Live, MacTeX, MiKTeX or TinyTeX, then press Compile again.".into());
            return out;
        }
    }
    out.tool = tool;
    let log = fs::read_to_string(dir.join(format!("{stem}.log"))).unwrap_or_default();
    let console_text = fs::read_to_string(&console).unwrap_or_default();
    out.log = if log.is_empty() { console_text } else { log };
    if out.log.len() > 3_000_000 { out.log.truncate(3_000_000); }
    if let Ok(pdf) = fs::read(dir.join(format!("{stem}.pdf"))) { if pdf.starts_with(b"%PDF") { out.pdf_b64 = Some(B64.encode(pdf)); out.ok = true; } }
    if timed_out { out.message = Some("The build took longer than four minutes and was stopped.".into()); }
    out
}

pub fn info() -> TexInfo {
    if let Some(p) = find_tool("latexmk") { return TexInfo { found: true, tool: format!("latexmk at {}", p.display()), hint: String::new() }; }
    for n in ["pdflatex", "xelatex", "lualatex", "tectonic"] { if let Some(p) = find_tool(n) { return TexInfo { found: true, tool: format!("{n} at {}", p.display()), hint: String::new() }; } }
    TexInfo { found: false, tool: String::new(), hint: "Install TeX Live, MacTeX, MiKTeX or TinyTeX to compile on this computer.".into() }
}

#[tauri::command]
pub async fn latex_compile(req: CompileReq) -> Result<CompileOut, String> { tauri::async_runtime::spawn_blocking(move || compile_blocking(req)).await.map_err(|e| e.to_string()) }
#[tauri::command]
pub fn latex_info() -> TexInfo { info() }
#[tauri::command]
pub fn latex_forget(id: String) { if let Ok(d) = work_dir(&id) { if d.starts_with(std::env::temp_dir().join("flick-latex")) { let _ = fs::remove_dir_all(d); } } }

#[cfg(test)]
mod tests {
    use super::*;
    fn req(id: &str, main: &str, src: &str, engine: &str) -> CompileReq { CompileReq { id: id.into(), main: main.into(), engine: engine.into(), files: vec![InFile { path: main.into(), b64: B64.encode(src) }] } }

    #[test] fn paths_must_be_plain_relative() {
        for ok in ["a.tex", "dir/a.tex", "x/y/z.png"] { assert!(safe_rel(ok).is_some(), "{ok}"); }
        for bad in ["", "/etc/passwd", "../x", "a/../../x", "C:\\x", "a/./b/../c", "a\0b", "a/b?.tex"] { assert!(safe_rel(bad).is_none(), "{bad}"); }
    }
    #[test] fn refuses_an_unsafe_main_file_and_unknown_engine() {
        assert!(compile_blocking(req("t-bad", "../x.tex", "x", "pdflatex")).message.is_some());
        assert!(compile_blocking(req("t-bad", "a.txt", "x", "pdflatex")).message.is_some());
        assert!(compile_blocking(req("t-bad", "a.tex", "x", "rm -rf")).message.is_some());
    }
    #[test] fn compiles_a_document_and_reports_errors() {
        if find_tool("pdflatex").is_none() && find_tool("latexmk").is_none() { eprintln!("no TeX installed: skipped"); return; }
        let ok = compile_blocking(req("t-ok", "main.tex", "\\documentclass{article}\\begin{document}Hello \\LaTeX\\end{document}", "pdflatex"));
        assert!(ok.ok, "{:?} {}", ok.message, ok.log); assert!(ok.pdf_b64.unwrap().len() > 500);
        let bad = compile_blocking(req("t-err", "main.tex", "\\documentclass{article}\\begin{document}\\nosuchcommand\\end{document}", "pdflatex"));
        assert!(bad.log.contains("Undefined control sequence"), "{}", bad.log);
        latex_forget("t-ok".into()); latex_forget("t-err".into());
    }
    #[test] fn builds_a_main_file_that_lives_in_a_folder() {
        if find_tool("pdflatex").is_none() && find_tool("latexmk").is_none() { return; }
        let r = compile_blocking(CompileReq { id: "t-sub".into(), main: "paper/main.tex".into(), engine: "pdflatex".into(), files: vec![
            InFile { path: "paper/main.tex".into(), b64: B64.encode("\\documentclass{article}\\begin{document}\\input{paper/part}\\end{document}") },
            InFile { path: "paper/part.tex".into(), b64: B64.encode("Part two.") }] });
        assert!(r.ok, "{:?} {}", r.message, r.log); latex_forget("t-sub".into());
    }
    #[test] fn shell_escape_is_off() {
        if find_tool("pdflatex").is_none() && find_tool("latexmk").is_none() { return; }
        let src = "\\documentclass{article}\\begin{document}\\immediate\\write18{touch pwned.txt}x\\end{document}";
        let r = compile_blocking(req("t-sh", "main.tex", src, "pdflatex"));
        assert!(!work_dir("t-sh").unwrap().join("pwned.txt").exists(), "shell escape ran! {}", r.log);
        latex_forget("t-sh".into());
    }
    #[test] fn deleted_sources_disappear_from_the_build_folder() {
        let id = "t-del"; let dir = work_dir(id).unwrap();
        let mk = |p: &str| InFile { path: p.into(), b64: B64.encode("x") };
        sync_files(&dir, &[mk("a.tex"), mk("b.tex")]).unwrap(); assert!(dir.join("b.tex").exists());
        sync_files(&dir, &[mk("a.tex")]).unwrap(); assert!(!dir.join("b.tex").exists()); assert!(dir.join("a.tex").exists());
        latex_forget(id.into());
    }
}
