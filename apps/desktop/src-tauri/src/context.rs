//! "Right-click, then pick a move": installs file-manager entries that call back into the app with `gizmobit://act?...`.
//! macOS: Finder Quick Actions (Automator workflows). Linux: Nautilus scripts and KDE service menus.
//! Windows entries are written by the installer (see `installer-hooks.nsh`).
//! None of this has been exercised by a real right-click yet; it is written and linted, not click-tested.
use std::{fs, io, path::{Path, PathBuf}};

pub const MENU: &[(&str, &str)] = &[("wheel", "Open in Gizmobit"), ("compress", "Compress with Gizmobit"), ("to-jpg", "Convert to JPG with Gizmobit"), ("crop", "Crop with Gizmobit"), ("background", "Add background with Gizmobit"), ("split", "Split PDF with Gizmobit"), ("to-txt", "PDF to text with Gizmobit")];

/// Shell body used by every entry. Percent-encodes each byte so any file name survives the URL.
fn shell_body(action: &str) -> String {
    format!("for f in \"$@\"; do\n  enc=$(printf '%s' \"$f\" | /usr/bin/od -An -v -tx1 | /usr/bin/tr -d ' \\n' | /usr/bin/sed 's/../%&/g')\n  /usr/bin/open \"gizmobit://act?action={action}&path=$enc\"\ndone\n")
}
fn xml_escape(s: &str) -> String { s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;") }

pub fn write_macos_workflows(services_dir: &Path) -> io::Result<Vec<String>> {
    let mut made = vec![];
    for (action, title) in MENU {
        let bundle = services_dir.join(format!("{title}.workflow")); let contents = bundle.join("Contents");
        fs::create_dir_all(&contents)?;
        fs::write(contents.join("Info.plist"), format!(r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
 <key>NSServices</key><array><dict>
  <key>NSMenuItem</key><dict><key>default</key><string>{t}</string></dict>
  <key>NSMessage</key><string>runWorkflowAsService</string>
  <key>NSRequiredContext</key><dict><key>NSApplicationIdentifier</key><string>com.apple.finder</string></dict>
  <key>NSSendFileTypes</key><array><string>public.item</string></array>
 </dict></array>
</dict></plist>
"#, t = xml_escape(title)))?;
        fs::write(contents.join("document.wflow"), format!(r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
 <key>AMApplicationBuild</key><string>523</string>
 <key>AMApplicationVersion</key><string>2.10</string>
 <key>AMDocumentVersion</key><string>2</string>
 <key>actions</key><array><dict><key>action</key><dict>
  <key>AMAccepts</key><dict><key>Container</key><string>List</string><key>Optional</key><true/><key>Types</key><array><string>com.apple.cocoa.string</string></array></dict>
  <key>AMActionVersion</key><string>2.0.3</string>
  <key>AMApplication</key><array><string>Automator</string></array>
  <key>AMParameterProperties</key><dict><key>COMMAND_STRING</key><dict/><key>CheckedForUserDefaultShell</key><dict/><key>inputMethod</key><dict/><key>shell</key><dict/><key>source</key><dict/></dict>
  <key>AMProvides</key><dict><key>Container</key><string>List</string><key>Types</key><array><string>com.apple.cocoa.string</string></array></dict>
  <key>ActionBundlePath</key><string>/System/Library/Automator/Run Shell Script.action</string>
  <key>ActionName</key><string>Run Shell Script</string>
  <key>ActionParameters</key><dict>
   <key>COMMAND_STRING</key><string>{body}</string>
   <key>CheckedForUserDefaultShell</key><true/>
   <key>inputMethod</key><integer>1</integer>
   <key>shell</key><string>/bin/bash</string>
   <key>source</key><string></string>
  </dict>
  <key>BundleIdentifier</key><string>com.apple.RunShellScript</string>
  <key>CFBundleVersion</key><string>2.0.3</string>
  <key>CanShowSelectedItemsWhenRun</key><false/>
  <key>CanShowWhenRun</key><true/>
  <key>Category</key><array><string>AMCategoryUtilities</string></array>
  <key>Class Name</key><string>RunShellScriptAction</string>
  <key>InputUUID</key><string>3A2F1C80-0000-4000-8000-000000000001</string>
  <key>OutputUUID</key><string>3A2F1C80-0000-4000-8000-000000000002</string>
  <key>UUID</key><string>3A2F1C80-0000-4000-8000-000000000003</string>
  <key>isViewVisible</key><true/>
 </dict></dict></array>
 <key>connectors</key><dict/>
 <key>workflowMetaData</key><dict>
  <key>serviceInputTypeIdentifier</key><string>com.apple.Automator.fileSystemObject</string>
  <key>serviceOutputTypeIdentifier</key><string>com.apple.Automator.nothing</string>
  <key>serviceProcessesInput</key><integer>0</integer>
  <key>workflowTypeIdentifier</key><string>com.apple.Automator.servicesMenu</string>
 </dict>
</dict></plist>
"#, body = xml_escape(&shell_body(action))))?;
        made.push(title.to_string());
    }
    Ok(made)
}

#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn write_linux_actions(home: &Path) -> io::Result<Vec<String>> {
    let mut made = vec![];
    // Nautilus / Nemo / Caja "Scripts" (selected files arrive as arguments)
    let scripts = home.join(".local/share/nautilus/scripts"); fs::create_dir_all(&scripts)?;
    for (action, title) in MENU {
        let f = scripts.join(title);
        fs::write(&f, format!("#!/bin/sh\nexec gizmobit --action {action} \"$@\"\n"))?;
        #[cfg(unix)] { use std::os::unix::fs::PermissionsExt; fs::set_permissions(&f, fs::Permissions::from_mode(0o755))?; }
        made.push(title.to_string());
    }
    // KDE Dolphin service menu
    let kde = home.join(".local/share/kio/servicemenus"); fs::create_dir_all(&kde)?;
    let ids: Vec<&str> = MENU.iter().map(|(a, _)| *a).collect();
    let mut d = format!("[Desktop Entry]\nType=Service\nMimeType=image/*;application/pdf;application/json;text/csv;inode/directory;\nActions={};\nX-KDE-Priority=TopLevel\n\n", ids.join(";"));
    for (a, t) in MENU { d += &format!("[Desktop Action {a}]\nName={t}\nExec=gizmobit --action {a} %F\n\n"); }
    fs::write(kde.join("gizmobit.desktop"), d)?;
    Ok(made)
}

pub fn install(home: &Path, override_dir: Option<PathBuf>) -> Result<String, String> {
    #[cfg(target_os = "macos")] {
        let dir = override_dir.unwrap_or_else(|| home.join("Library/Services"));
        let made = write_macos_workflows(&dir).map_err(|e| e.to_string())?;
        return Ok(format!("Added {} Finder Quick Actions to {}. If they do not appear, enable them in System Settings > Keyboard > Keyboard Shortcuts > Services.", made.len(), dir.display()));
    }
    #[cfg(target_os = "linux")] {
        let base = override_dir.unwrap_or_else(|| home.to_path_buf());
        let made = write_linux_actions(&base).map_err(|e| e.to_string())?;
        return Ok(format!("Added {} file-manager actions (Nautilus scripts and a KDE service menu). Restart your file manager to see them.", made.len()));
    }
    #[allow(unreachable_code)] { let _ = (home, override_dir); Err("On Windows the right-click entries are added by the installer.".into()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn every_menu_action_is_a_known_action() { for (a, _) in MENU { assert!(crate::files::ACTIONS.contains(a), "{a}"); } }
    #[test] fn shell_body_encodes_every_byte() { let b = shell_body("compress"); assert!(b.contains("od -An -v -tx1") && b.contains("action=compress")); }
    #[test] fn macos_workflows_are_written_with_both_plists() {
        let d = std::env::temp_dir().join(format!("gz-wf-{}", std::process::id())); let _ = fs::remove_dir_all(&d);
        let made = write_macos_workflows(&d).unwrap(); assert_eq!(made.len(), MENU.len());
        for (_, t) in MENU { assert!(d.join(format!("{t}.workflow/Contents/Info.plist")).exists()); assert!(d.join(format!("{t}.workflow/Contents/document.wflow")).exists()); }
        let _ = fs::remove_dir_all(&d);
    }
}
