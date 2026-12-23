//! Windows half of `system.rs`. Window moves call user32 directly (they have to feel instant); everything else is one short PowerShell run
//! or a Settings page. Written against the documented API and compiled in CI, but NOT yet tried on a real Windows computer (docs/WHEEL.md).
use crate::system::{hide_console, text, Junk, Res};
use crate::selection::run_with_timeout;
use serde_json::{json, Value};
use std::{ffi::c_void, fs, path::{Path, PathBuf}, process::Command, sync::atomic::Ordering, time::Duration};
use tauri::AppHandle;

#[repr(C)] #[derive(Clone, Copy, Default, Debug, PartialEq)] pub struct Rect { pub left: i32, pub top: i32, pub right: i32, pub bottom: i32 }
#[repr(C)] struct MonitorInfo { size: u32, monitor: Rect, work: Rect, flags: u32 }
type Handle = *mut c_void;
#[cfg_attr(windows, link(name = "user32"))]
extern "system" {
    fn GetForegroundWindow() -> Handle; fn IsWindow(w: Handle) -> i32; fn IsZoomed(w: Handle) -> i32; fn ShowWindow(w: Handle, cmd: i32) -> i32; fn SetForegroundWindow(w: Handle) -> i32;
    fn GetWindowRect(w: Handle, r: *mut Rect) -> i32; fn MonitorFromWindow(w: Handle, flags: u32) -> Handle; fn GetMonitorInfoW(m: Handle, i: *mut MonitorInfo) -> i32;
    fn SetWindowPos(w: Handle, after: Handle, x: i32, y: i32, cx: i32, cy: i32, flags: u32) -> i32; fn GetClipboardSequenceNumber() -> u32;
}
#[cfg_attr(windows, link(name = "dwmapi"))]
extern "system" { fn DwmGetWindowAttribute(w: Handle, attr: u32, out: *mut c_void, size: u32) -> i32; }
#[cfg_attr(windows, link(name = "kernel32"))]
extern "system" { fn GetDiskFreeSpaceExW(dir: *const u16, mine: *mut u64, total: *mut u64, free: *mut u64) -> i32; fn SetThreadExecutionState(flags: u32) -> u32; }

pub fn foreground() -> i64 { unsafe { GetForegroundWindow() as i64 } }

/// Where a window goes inside a monitor's work area. `border` is the invisible frame Windows draws around a window, so edges really meet.
pub fn place(spot: &str, work: Rect, win: Rect, border: Rect) -> Option<Rect> {
    let (w, h) = (work.right - work.left, work.bottom - work.top); let (l, t) = (work.left, work.top);
    let r = match spot {
        "left" => Rect { left: l, top: t, right: l + w / 2, bottom: work.bottom }, "right" => Rect { left: l + w / 2, top: t, right: work.right, bottom: work.bottom },
        "top" => Rect { left: l, top: t, right: work.right, bottom: t + h / 2 }, "bottom" => Rect { left: l, top: t + h / 2, right: work.right, bottom: work.bottom },
        "third-left" => Rect { left: l, top: t, right: l + w / 3, bottom: work.bottom }, "third-right" => Rect { left: work.right - w / 3, top: t, right: work.right, bottom: work.bottom },
        "center" => { let (cw, ch) = ((win.right - win.left).min(w), (win.bottom - win.top).min(h)); let (x, y) = (l + (w - cw) / 2, t + (h - ch) / 2); return Some(Rect { left: x, top: y, right: x + cw, bottom: y + ch }); }
        _ => return None,
    };
    Some(Rect { left: r.left - border.left, top: r.top - border.top, right: r.right + border.right, bottom: r.bottom + border.bottom })
}
fn move_window(spot: &str) -> Res {
    let w = crate::system::FRONT.load(Ordering::Relaxed) as Handle;
    unsafe {
        if w.is_null() || IsWindow(w) == 0 { return Err("Click a window first, then open the wheel.".into()); }
        const MAXIMIZE: i32 = 3; const RESTORE: i32 = 9; const NEAREST: u32 = 2; const FRAME: u32 = 9; const NO_ZORDER: u32 = 0x4;
        if spot == "full" { ShowWindow(w, MAXIMIZE); SetForegroundWindow(w); return Ok(Value::Null); }
        if IsZoomed(w) != 0 { ShowWindow(w, RESTORE); }
        let mut info = MonitorInfo { size: std::mem::size_of::<MonitorInfo>() as u32, monitor: Rect::default(), work: Rect::default(), flags: 0 };
        let (mut win, mut seen) = (Rect::default(), Rect::default());
        if GetMonitorInfoW(MonitorFromWindow(w, NEAREST), &mut info) == 0 || GetWindowRect(w, &mut win) == 0 { return Err("That window can’t be moved.".into()); }
        let border = if DwmGetWindowAttribute(w, FRAME, &mut seen as *mut _ as *mut c_void, std::mem::size_of::<Rect>() as u32) == 0 { Rect { left: seen.left - win.left, top: seen.top - win.top, right: win.right - seen.right, bottom: win.bottom - seen.bottom } } else { Rect::default() };
        let to = place(spot, info.work, win, border).ok_or("unknown place")?;
        if SetWindowPos(w, std::ptr::null_mut(), to.left, to.top, to.right - to.left, to.bottom - to.top, NO_ZORDER) == 0 { return Err("That window doesn’t let other apps move it.".into()); }
        SetForegroundWindow(w);
    }
    Ok(Value::Null)
}

/// `args` reach the script as $env:F0, $env:F1 … so nothing from the user is ever part of the code.
fn ps(script: &str, args: &[&str], secs: u64) -> Result<String, String> {
    let mut c = Command::new("powershell.exe"); hide_console(&mut c);
    c.args(["-NoProfile", "-NonInteractive", "-STA", "-WindowStyle", "Hidden", "-Command"]).arg(format!("$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; {script}"));
    for (i, a) in args.iter().enumerate() { c.env(format!("F{i}"), a); }
    run_with_timeout(c, Duration::from_secs(secs)).map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).ok_or_else(|| "Windows didn’t let Flick do that.".into())
}
fn open(uri: &str) -> Res { let mut c = Command::new("explorer.exe"); c.arg(uri).spawn().map_err(|e| e.to_string())?; Ok(Value::Null) }
fn lines(s: &str) -> Vec<String> { s.lines().map(str::trim).filter(|l| !l.is_empty()).map(String::from).collect() }

/// The front Explorer window's folder (the desktop if none), and what is selected in it.
const EXPLORER: &str = "$h=[long]$env:F0; $w=(New-Object -ComObject Shell.Application).Windows() | Where-Object { $_.HWND -eq $h -and $_.Document.Folder } | Select-Object -First 1; $dir=if($w){$w.Document.Folder.Self.Path}else{[Environment]::GetFolderPath('Desktop')}; ";
fn explorer(tail: &str) -> Result<Vec<String>, String> { let h = crate::system::FRONT.load(Ordering::Relaxed).to_string(); ps(&format!("{EXPLORER}{tail}"), &[&h], 10).map(|s| lines(&s)) }

/// Opens Windows' own snipping bar and waits for the picture it puts on the clipboard.
fn snip(to: &Path) -> Result<bool, String> {
    let before = clipboard_stamp(); open("ms-screenclip:")?;
    for _ in 0..240 {
        std::thread::sleep(Duration::from_millis(500)); if clipboard_stamp() == before { continue; }
        let r = ps("Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $i=[Windows.Forms.Clipboard]::GetImage(); if($i){$i.Save($env:F0,[Drawing.Imaging.ImageFormat]::Png); 'yes'}", &[&to.to_string_lossy()], 15)?;
        return Ok(r == "yes" && to.exists());
    }
    Ok(false)
}
const OCR: &str = r#"
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]; $null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]; $null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics,ContentType=WindowsRuntime]
$m=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($t,$r){ $k=$m.MakeGenericMethod($r).Invoke($null,@($t)); $k.Wait(-1) | Out-Null; $k.Result }
$f=Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:F0)) ([Windows.Storage.StorageFile])
$s=Await ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$d=Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])
$b=Await ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$e=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages(); $o=Await ($e.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult]); $s.Dispose()
$o.Lines | ForEach-Object { $_.Text }"#;
/// A full-size picture of the screen under a crosshair: the click picks the colour of that pixel. Esc cancels.
const COLOUR: &str = r#"
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$v=[Windows.Forms.SystemInformation]::VirtualScreen; $b=New-Object Drawing.Bitmap $v.Width,$v.Height; $g=[Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($v.Location,[Drawing.Point]::Empty,$v.Size)
$f=New-Object Windows.Forms.Form; $f.FormBorderStyle='None'; $f.StartPosition='Manual'; $f.Bounds=$v; $f.TopMost=$true; $f.KeyPreview=$true; $f.Cursor=[Windows.Forms.Cursors]::Cross; $f.BackgroundImage=$b; $f.ShowInTaskbar=$false
$f.Add_KeyDown({ if($_.KeyCode -eq 'Escape'){ $f.Close() } }); $f.Add_MouseClick({ $c=$b.GetPixel($_.X,$_.Y); [Console]::WriteLine('#{0:X2}{1:X2}{2:X2}' -f $c.R,$c.G,$c.B); $f.Close() }); $null=$f.ShowDialog()"#;
const CLEAN: &str = r#"
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$v=[Windows.Forms.SystemInformation]::VirtualScreen; $f=New-Object Windows.Forms.Form; $f.FormBorderStyle='None'; $f.StartPosition='Manual'; $f.Bounds=$v; $f.TopMost=$true; $f.BackColor='Black'; $f.KeyPreview=$true; $f.ShowInTaskbar=$false
$l=New-Object Windows.Forms.Label; $l.Text='Wipe away. Press Esc when you are done.'; $l.ForeColor='Gray'; $l.AutoSize=$true; $l.Font=New-Object Drawing.Font('Segoe UI',14); $l.Location=New-Object Drawing.Point(40,40); $f.Controls.Add($l)
$f.Add_KeyDown({ if($_.KeyCode -eq 'Escape'){ $f.Close() } else { $_.Handled=$true; $_.SuppressKeyPress=$true } }); $t=New-Object Windows.Forms.Timer; $t.Interval=180000; $t.Add_Tick({ $f.Close() }); $t.Start(); $null=$f.ShowDialog()"#;
/// Explorer reads these settings when told that they changed.
const REFRESH: &str = "Add-Type -Namespace F -Name U -MemberDefinition '[DllImport(\"user32.dll\")] public static extern IntPtr SendMessageTimeout(IntPtr h,uint m,IntPtr w,string l,uint f,uint t,out IntPtr r); [DllImport(\"shell32.dll\")] public static extern void SHChangeNotify(int e,uint f,IntPtr a,IntPtr b);'; $r=[IntPtr]::Zero; ";
const ADV: &str = "$k='HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced'; ";

pub fn run(app: &AppHandle, id: &str, arg: &Value) -> Res {
    let copy = |t: &str| clipboard_write(Some(t), false);
    let s = |t: String| Ok(Value::String(t));
    match id {
        w if w.starts_with("win-") => move_window(&w[4..]),
        "cap-screenshot" => {
            let dir = tauri::Manager::path(app).picture_dir().map_err(|e| e.to_string())?.join("Screenshots"); fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let t = ps("Get-Date -Format 'yyyy-MM-dd HH.mm.ss'", &[], 10)?; let p = dir.join(format!("Screenshot {t}.png"));
            if snip(&p)? { crate::system::deliver_shot(app, p); } Ok(Value::Null)
        }
        "cap-text" => {
            let p = std::env::temp_dir().join(format!("flick-text-{}.png", std::process::id())); if !snip(&p)? { return Ok(Value::Null); }
            let t = ps(OCR, &[&p.to_string_lossy()], 40); let _ = fs::remove_file(&p); let t = t?;
            if t.is_empty() { return Err("No text was found there.".into()); } copy(&t); s(format!("Copied {} words", t.split_whitespace().count()))
        }
        "cap-color" => { let c = ps(COLOUR, &[], 300)?; if c.is_empty() { Ok(Value::Null) } else { copy(&c); s(format!("Copied {c}")) } }
        "find-path" => { let l = explorer("$n=0; if($w){ foreach($i in $w.Document.SelectedItems()){ $i.Path; $n++ } }; if($n -eq 0){ $dir }")?; copy(&l.join("\r\n")); s(if l.len() == 1 { format!("Copied {}", l[0]) } else { format!("Copied {} paths", l.len()) }) }
        "find-terminal" => { let d = explorer("$dir")?.into_iter().next().ok_or("No folder is open.")?; if Command::new("wt.exe").args(["-d", &d]).spawn().is_err() { Command::new("cmd.exe").args(["/c", "start", "powershell.exe", "-NoExit"]).current_dir(&d).spawn().map_err(|e| e.to_string())?; } Ok(Value::Null) }
        "find-new" => { let l = explorer("$i=1; do { $n=if($i -eq 1){'Untitled.txt'}else{\"Untitled $i.txt\"}; $p=Join-Path $dir $n; $i++ } while(Test-Path -LiteralPath $p); $null=New-Item -ItemType File -Path $p; $p")?; if let Some(p) = l.first() { reveal(Path::new(p)); } Ok(Value::Null) }
        "find-hidden" => { ps(&format!("{REFRESH}{ADV}$v=if((Get-ItemProperty $k).Hidden -eq 1){{2}}else{{1}}; Set-ItemProperty $k Hidden $v; [F.U]::SHChangeNotify(0x8000000,0,[IntPtr]::Zero,[IntPtr]::Zero); (New-Object -ComObject Shell.Application).Windows() | ForEach-Object {{ $_.Refresh() }}"), &[], 15)?; Ok(Value::Null) }
        "sw-theme" => { ps(&format!("{REFRESH}$k='HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'; $v=if((Get-ItemProperty $k).AppsUseLightTheme -eq 0){{1}}else{{0}}; Set-ItemProperty $k AppsUseLightTheme $v; Set-ItemProperty $k SystemUsesLightTheme $v; $null=[F.U]::SendMessageTimeout([IntPtr]0xffff,0x1A,[IntPtr]::Zero,'ImmersiveColorSet',2,2000,[ref]$r)"), &[], 15)?; Ok(Value::Null) }
        "sw-clean" => { ps(CLEAN, &[], 200)?; Ok(Value::Null) }
        "sw-displays" => open("ms-settings:display"), "mac-login" => open("ms-settings:startupapps"), "mac-uninstall" => open("ms-settings:appsfeatures"),
        "sw-eject" => { let l = lines(&ps("$n=(New-Object -ComObject Shell.Application).Namespace(17); Get-CimInstance Win32_DiskDrive | Where-Object { $_.InterfaceType -eq 'USB' } | Get-CimAssociatedInstance -ResultClassName Win32_DiskPartition | Get-CimAssociatedInstance -ResultClassName Win32_LogicalDisk | ForEach-Object { $n.ParseName($_.DeviceID).InvokeVerb('Eject'); $_.DeviceID }; Start-Sleep 2", &[], 60)?); s(if l.is_empty() { "No disks to eject".into() } else { format!("Asked Windows to eject {}", l.join(", ")) }) }
        "sw-quit" => { let n = ps("$me=[int]$env:F0; $a=@(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Id -ne $me -and $_.ProcessName -notin 'explorer','ApplicationFrameHost','TextInputHost','SystemSettings' }); $a | ForEach-Object { $null=$_.CloseMainWindow() }; $a.Count", &[&std::process::id().to_string()], 30)?; s(if n == "0" { "No other apps are open".into() } else { format!("Asked {n} apps to quit") }) }
        "mac-wifi" => { let l = wifi()?; if l.is_empty() { Err("No saved networks were found.".into()) } else { Ok(json!(l)) } }
        "wifi-password" => { let name = arg.get("name").and_then(Value::as_str).unwrap_or(""); if !wifi()?.iter().any(|n| n == name) { return Err("That network isn’t saved on this computer.".into()); }
            // Windows only gives it out as a file: written to a private folder, read, and removed at once.
            ps("$d=Join-Path $env:TEMP ([guid]::NewGuid()); $null=New-Item -ItemType Directory $d; try { $null=netsh wlan export profile name=\"$env:F0\" key=clear folder=\"$d\"; $x=[xml](Get-Content -Raw -LiteralPath (Get-ChildItem $d -Filter *.xml | Select-Object -First 1).FullName); $x.WLANProfile.MSM.security.sharedKey.keyMaterial } finally { Remove-Item -Recurse -Force -LiteralPath $d }", &[name], 20).map(Value::String) }
        _ => Err("Flick can’t do that on this computer.".into()),
    }
}
fn wifi() -> Result<Vec<String>, String> { Ok(profiles(&text("netsh.exe", &["wlan", "show", "profiles"], 10).map_err(|_| "This computer has no Wi-Fi.".to_string())?)) }
/// `netsh` answers in the user's language, so only the shape is used: indented lines with "label : name".
pub fn profiles(s: &str) -> Vec<String> { s.lines().filter(|l| l.starts_with(' ')).filter_map(|l| l.split_once(" : ").map(|(_, n)| n.trim().to_string())).filter(|n| !n.is_empty()).collect() }

/// The request belongs to the thread that made it, so one thread holds it for as long as it is on.
pub fn awake(on: bool) -> Result<(), String> {
    use std::sync::{mpsc, Mutex}; static HOLD: Mutex<Option<mpsc::Sender<()>>> = Mutex::new(None);
    let mut h = HOLD.lock().unwrap(); *h = None; if !on { return Ok(()); }
    let (tx, rx) = mpsc::channel::<()>(); std::thread::spawn(move || unsafe { SetThreadExecutionState(0x8000_0003); let _ = rx.recv(); SetThreadExecutionState(0x8000_0000); }); *h = Some(tx); Ok(())
}
pub fn desktop_icons(show: Option<bool>) -> Result<bool, String> {
    let want = match show { Some(true) => "0", Some(false) => "1", None => "" };
    // 0x7402 is the desktop's own "Show desktop icons" command, sent only when the setting differs.
    let r = ps(&format!("{ADV}$now=[int]((Get-ItemProperty $k).HideIcons); $to=if($env:F0 -ne ''){{[int]$env:F0}}else{{1-$now}}; if($to -ne $now){{ Add-Type -Namespace F -Name D -MemberDefinition '[DllImport(\"user32.dll\",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p,IntPtr a,string c,string n); [DllImport(\"user32.dll\")] public static extern IntPtr SendMessage(IntPtr h,uint m,IntPtr w,IntPtr l);'; $z=[IntPtr]::Zero; $v=[F.D]::FindWindowEx([F.D]::FindWindowEx($z,$z,'Progman',$null),$z,'SHELLDLL_DefView',$null); $q=$z; while($v -eq $z){{ $q=[F.D]::FindWindowEx($z,$q,'WorkerW',$null); if($q -eq $z){{break}}; $v=[F.D]::FindWindowEx($q,$z,'SHELLDLL_DefView',$null) }}; $null=[F.D]::SendMessage($v,0x111,[IntPtr]0x7402,$z) }}; $to"), &[want], 15)?;
    Ok(r == "1")
}
pub fn clipboard_stamp() -> u64 { unsafe { GetClipboardSequenceNumber() as u64 } }
#[cfg(windows)]
pub fn clipboard_read() -> (Option<String>, Vec<String>) { use clipboard_rs::{Clipboard, ClipboardContext}; let Ok(c) = ClipboardContext::new() else { return (None, vec![]) }; (c.get_text().ok(), c.available_formats().unwrap_or_default()) }
#[cfg(windows)]
pub fn clipboard_write(t: Option<&str>, _private: bool) { use clipboard_rs::{Clipboard, ClipboardContext}; if let Ok(c) = ClipboardContext::new() { let _ = match t { Some(t) => c.set_text(t.to_string()), None => c.clear() }; } }
#[cfg(not(windows))] pub fn clipboard_write(_: Option<&str>, _: bool) {}

pub fn disk_space(p: &Path) -> Result<(u64, u64), String> {
    let w: Vec<u16> = p.to_string_lossy().encode_utf16().chain([0]).collect(); let (mut mine, mut total, mut free) = (0, 0, 0);
    if unsafe { GetDiskFreeSpaceExW(w.as_ptr(), &mut mine, &mut total, &mut free) } == 0 { Err("The disk size could not be read.".into()) } else { Ok((total, mine)) }
}
pub fn junk(_home: &Path) -> Vec<Junk> {
    vec![Junk { id: "temp", label: "Temporary files", detail: "Left behind by apps and installers, more than a week old", size: 0, paths: crate::system::entries(&std::env::temp_dir(), |p, _| crate::system::older_than(p, 7)) }]
}
pub fn trash(paths: &[PathBuf]) -> Result<(usize, usize), String> {
    let list = std::env::temp_dir().join(format!("flick-bin-{}.txt", std::process::id())); fs::write(&list, paths.iter().map(|p| p.to_string_lossy().trim_start_matches(r"\\?\").to_string()).collect::<Vec<_>>().join("\n")).map_err(|e| e.to_string())?;
    let r = ps("Add-Type -AssemblyName Microsoft.VisualBasic; $n=0; foreach($p in [IO.File]::ReadAllLines($env:F0)){ try { if([IO.Directory]::Exists($p)){ [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p,'OnlyErrorDialogs','SendToRecycleBin') } else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p,'OnlyErrorDialogs','SendToRecycleBin') }; $n++ } catch {} }; $n", &[&list.to_string_lossy()], 600);
    let _ = fs::remove_file(&list); let n: usize = r?.parse().unwrap_or(0); Ok((n, paths.len().saturating_sub(n)))
}
pub fn uncached(p: &Path, write: bool) -> std::io::Result<fs::File> {
    let mut o = fs::OpenOptions::new(); if write { o.write(true).create(true).truncate(true); } else { o.read(true); }
    #[cfg(windows)] { use std::os::windows::fs::OpenOptionsExt; o.custom_flags(0x2000_0000 | if write { 0x8000_0000 } else { 0 }); }   // no buffering, write through
    o.open(p)
}
pub fn battery() -> Result<Vec<(String, String)>, String> {
    let l = lines(&ps("$b=Get-CimInstance Win32_Battery | Select-Object -First 1; if($b){ $b.EstimatedChargeRemaining; $f=(Get-CimInstance -Namespace root/wmi -ClassName BatteryFullChargedCapacity -ErrorAction SilentlyContinue | Select-Object -First 1).FullChargedCapacity; $d=(Get-CimInstance -Namespace root/wmi -ClassName BatteryStaticData -ErrorAction SilentlyContinue | Select-Object -First 1).DesignedCapacity; if($f -and $d){ [math]::Round(100*$f/$d) } }", &[], 15)?);
    let mut r = vec![]; if let Some(c) = l.first() { r.push(("Charge now".to_string(), format!("{c}%"))); } if let Some(h) = l.get(1) { r.push(("Holds, compared to new".into(), format!("{h}%"))); } Ok(r)
}
pub fn reveal(p: &Path) { let mut c = Command::new("explorer.exe"); #[cfg(windows)] { use std::os::windows::process::CommandExt; c.raw_arg(format!("/select,\"{}\"", p.display())); } #[cfg(not(windows))] c.arg(p); let _ = c.spawn(); }

#[cfg(test)]
mod tests {
    use super::*;
    const W: Rect = Rect { left: -1920, top: 0, right: 1, bottom: 1040 };
    #[test] fn halves_meet_and_stay_on_their_monitor() {
        let z = Rect::default(); let (l, r) = (place("left", W, z, z).unwrap(), place("right", W, z, z).unwrap()); assert_eq!(l.right, r.left); assert_eq!((l.left, r.right), (W.left, W.right));
        let c = place("center", W, Rect { left: 0, top: 0, right: 9000, bottom: 9000 }, z).unwrap(); assert_eq!(c, W); assert_eq!(place("nowhere", W, z, z), None);
        let b = Rect { left: 7, top: 0, right: 7, bottom: 7 }; assert_eq!(place("left", W, z, b).unwrap().left, W.left - 7);
    }
    #[test] fn reads_wifi_names_in_any_language() { assert_eq!(profiles("Profile auf Schnittstelle WLAN:\n\nBenutzerprofile\n-------\n    Profil für alle Benutzer : Café 5G\n    All User Profile     : a : b\n"), vec!["Café 5G", "a : b"]); }
}
