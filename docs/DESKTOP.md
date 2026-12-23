# Desktop notes
| Feature | Status |
| --- | --- |
| **OS-level wheel (main flow)** | Select files in any file manager, press `Cmd+Shift+Space` (macOS) / `Ctrl+Shift+Space` (Windows, Linux). The wheel opens at the cursor (centred, clamped to the monitor under the cursor, mixed-DPI safe). With nothing selected the system wheel opens. The selection is read on a worker thread with hard timeouts, never on the UI thread. See "How the selection is read" below. The shortcut is configurable (see below). |
| **Drag + hold a key** | While a file drag is in progress, holding the drag key (Shift by default; Fn, Option, Control or Command in Settings > Wheel) brings the wheel under the pointer. Release over a move to run it, over the centre to open the wheel with the file, anywhere else to cancel. macOS reads `CGEventSourceFlagsState` and the drag pasteboard; Windows and X11 use "button held + moved + key". The hit-testing is covered by `e2e/dock-drag.spec.ts`; **a real OS drag is UNVERIFIED by hand**. Disable with `GIZMOBIT_NO_DRAGWHEEL=1` (this also disables the tap keys). |
| **Tap keys** | Press the chord (macOS default Fn+Shift; off by default elsewhere) and let go within 0.7 s with no other key or click: the wheel opens on the selected files, or empty so a file can be dropped or chosen. Tap again to close. **UNVERIFIED on real hardware** (the logic is unit-tested in `triggers.rs`). |
| Edge dock | A thin tab on the right screen edge (toggle in Settings). Dragging a file onto it opens the wheel; dropping on a move runs it. **Never dragged by hand** (OS drag cannot be automated here); Wayland may not deliver drags to a thin always-on-top window. |
| Right-click actions | macOS: 7 Finder Quick Actions installed from Settings (generated files are lint-checked and their shell body is round-trip tested on awkward file names). Linux: Nautilus scripts + KDE service menu. Windows: registry entries from the installer (`installer-hooks.nsh`). **None has been clicked in a real file manager.** |
| Open with / deep link / command line | `gizmobit --action compress a.png b.png`, `gizmobit://act?action=…&path=…`, and file associations (images, PDF, JSON, CSV). Verified from the command line on macOS; the rest unverified. |
| Save next to original | Results are written beside the source as `name.ext`, then `name (2).ext`; never overwrites. Only files that arrived through the routes above can be read or written beside (allowlist). Verified. |
| Global quick launcher | Same shortcut as the wheel. If another app owns it, the app still starts and logs a warning; pick another with `set_shortcut`. |
| Native save dialog | Yes (dialog + fs plugins; write only to the picked path). |
| Native open / drag-and-drop | Standard file inputs and HTML5 drop (Tauri's own drop interception is turned off so the web drop zone works). |
| Tray / menu bar | Yes. Closing the main window hides it to the tray on macOS and Windows; on Linux closing quits (tray support varies by desktop). |
| Offline | Yes. All assets, including fonts, are bundled; no tool uses the network. |
| Batch | Multi-file tools process files one after another, isolate failures per file, and report progress per file. No per-file retry UI yet. |
| Not in beta | Auto-update, code signing/notarisation, notifications, file-manager context menu, background job queue. |

Large files: saving goes through the fs plugin's binary IPC, which is fine for typical files; behaviour with multi-hundred-MB outputs is **UNVERIFIED**.

## How the selection is read (any file manager)

| OS | Method | Needs |
| --- | --- | --- |
| macOS | Wait for modifiers to be released, post Cmd+C with CoreGraphics (`CGEvent`), poll `NSPasteboard.changeCount` (max 700 ms), read `public.file-url` items, then **restore the previous clipboard** (all items and types). Works in Finder, Path Finder, ForkLift, Commander One, Mail, etc. If Accessibility is not granted and Finder is frontmost, Finder is asked through AppleScript (2.5 s timeout; this triggers the Automation prompt). | **Accessibility** (System Settings > Privacy & Security). |
| Windows | One PowerShell run (3.5 s timeout): the foreground Explorer window's `Shell.Application` selection (no clipboard); else wait for modifiers up, `SendKeys ^c`, read the file drop list, restore the clipboard object. Falls back to files already on the clipboard. | Nothing. |
| Linux | `xdotool key ctrl+c` (X11) or `wtype` (wlroots), then `text/uri-list` or `x-special/gnome-copied-files` via `xclip` / `wl-paste`. If no key tool exists (GNOME Wayland), only files already on the clipboard are used: copy first, then press the shortcut. | Optional: `xdotool` or `wtype`, `xclip` or `wl-clipboard`. |

If the macOS copy is blocked, the app shows the system Accessibility dialog once per launch and emits the Tauri event **`needs-permission`** (`{kind: "accessibility", message}`) to every window; the command `open_permission_settings` opens the right System Settings pane. The frontend should listen for the event and show a notice.

## Configuring the shortcut

Default `Super+Shift+Space` (macOS) / `Control+Shift+Space`. Kept because neither is a system default (macOS input-source switching is `Ctrl+Space` / `Ctrl+Opt+Space`, Spotlight is `Cmd+Space`) and it matches earlier betas. If it clashes, set another with any of:
- `{"shortcut": "Alt+Shift+Space"}` in `settings.json` in the app config folder;
- the `GIZMOBIT_SHORTCUT` environment variable;
- the `set_shortcut` command (`invoke("set_shortcut", { shortcut })`; persists, re-registers, restores the old one on failure); `get_shortcut` returns the active one.

## Window and host markers

Every webview gets, before first paint, `html[data-host="desktop"]` and `html[data-os="mac|win|linux"]`. The main window uses `tauri.macos.conf.json` (overlay title bar, hidden title, inset traffic lights, transparent with the `sidebar` vibrancy material) and `tauri.windows.conf.json` (transparent with Mica); the page background must be transparent where vibrancy should show through. `data-tauri-drag-region` works (the `start-dragging` permission is granted). The main window keeps `dragDropEnabled: false` because the web drop zone relies on HTML5 drops; the dock window keeps Tauri's drag events, which it needs.

## What was verified and what was not

Verified (this Mac, `cargo check` and `cargo test`, 20 tests): `file://` / `text/uri-list` / GNOME clipboard parsing; subprocess timeout kill; modifier settle loop; NSPasteboard snapshot, restore and file-URL read on a private named pasteboard (the real clipboard is never touched); window clamping on negative-origin and mixed-DPI monitors; shortcut strings parse; the per-OS window configs are accepted by `tauri-build`.

**Not verified, honestly:** the Cmd+C simulation and Accessibility flow end to end (granting a permission needs a human click); the shortcut keypress itself; the drag + Shift wheel (OS drags cannot be automated here; the assumption that the drag pasteboard's change count moves when a drag starts, and that a window shown mid-drag receives the drag-enter, is untested); vibrancy and traffic-light rendering; everything on Windows and Linux (the code is written but was not compiled for those targets); restoring non-file clipboard contents is lossless only for data types readable as bytes (promised/lazy data is not).

## Wheel scope, haptics, Dock
- The wheel/editor window opens only through `files::deliver`, i.e. when files exist: the shortcut with a selection, Finder Quick Actions / Services / deep links, "Open with" / dropping on the Dock icon, command-line args, and the tray item "Wheel for selected files". With nothing selected the shortcut opens the system wheel (since 2026-12-23; before, the quick launcher). Drag + Shift and the edge dock use the separate dock window.
- Drag + Shift hardening: the release clean-up runs on its own thread after 450 ms and is skipped if a newer drag wheel appeared (generation counter), so the watcher never stalls and a fast second drag is not hidden.
- Haptics: Tauri command `haptic(kind)` with `tick` (Alignment), `pick` (Generic), `success` (LevelChange) via `NSHapticFeedbackManager`; only trackpads respond. Windows and Linux have no OS haptics API for touchpads, so the command is a silent no-op (no sound). On the web `navigator.vibrate` is used where supported. The frontend (`apps/web/src/lib/haptics.ts`) honours the `hapticsStore` toggle and reduced motion. Not felt by hand here (no trackpad access in the build environment).
- The app stays a normal Dock app (ActivationPolicy::Regular); closing the main window hides it to the tray/menu bar and the wheel keeps working.

## Releasing and auto-update
Installed apps check `https://github.com/Proxyy587/flick/releases/latest/download/latest.json` 20 seconds after start, then every 30 minutes (release builds only; set `GIZMOBIT_NO_UPDATE=1` to disable).
- **Major** version up (1.x to 2.0): the app asks first ("Update now" / "Later").
- **Minor / patch** (1.2 to 1.3, 1.2.3 to 1.2.4): installed without asking, only while the Flick window is hidden, then Flick restarts (the wheel is back in a few seconds).

To ship: `node scripts/bump-version.mjs patch|minor|major`, commit, push to main. `.github/workflows/release.yml` sees the new version, builds mac (Apple silicon + Intel), Windows and Linux, signs the update files and publishes the release with `latest.json`. Same version again = no release.

One-time setup: add the repo secrets `TAURI_SIGNING_PRIVATE_KEY` (contents of `~/.tauri/flick-updater.key` on the machine that generated it) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (empty). The matching public key is in `tauri.conf.json`. Lose the private key and existing installs can never update again, so back it up. Local signed builds: `TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/flick-updater.key)" pnpm tauri build`.
Apps built before this feature have no updater: those users must install once by hand. Not verified: a real update from one published version to the next, on any OS.

## Your own wheel moves (0.2.0)
A user-added move has the id `tool:<toolId>`. It opens the tool's options sheet with the files loaded. The host accepts it from the dock, the command line and the app, never from a `gizmobit://` link. Saved in `gb:wheel-prefs:v1` under `added`, per file type.

## System moves (2026-12-23)
- `system_moves` returns the ids this computer supports; `system_run {id, arg}` runs one and answers with a short line or data, or a sentence saying what to do. Code: `src/system.rs` (shared and macOS), `src/system_win.rs` (Windows, **never compiled or run here**).
- `helper/main.swift` becomes the sidecar `flick-native` on macOS. It moves windows, reads text on screen, picks colours, transcribes and translates. `build.rs` compiles it with `swiftc`, so a Mac build needs Xcode or its command line tools.
- Permissions are asked for when a move needs one, never at launch: Accessibility (windows, hidden files), Screen Recording (screenshot, copy text), Speech Recognition (transcribe), Microphone (record audio). A refusal gives a sentence that names the setting.
- Uninstall, Cleaner, Eject, Quit all and Clear clipboard ask first. Uninstall and Cleaner use the Trash.
- Clipboard history is off by default, kept in memory, and skips entries marked concealed or transient.

## macOS signing and Gatekeeper
- Today the app is signed ad hoc (`signingIdentity: "-"`). A downloaded copy shows "Apple could not verify"; the user allows it once under System Settings > Privacy & Security > Open Anyway. 0.2.0 and earlier were not sealed at all and show as damaged.
- To open with no warning it must be signed with a "Developer ID Application" certificate and notarized, which needs a paid Apple Developer membership. Then add the repository secrets `APPLE_CERTIFICATE` (base64 of the exported .p12), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` (app-specific) and `APPLE_TEAM_ID`; the release workflow picks them up.
