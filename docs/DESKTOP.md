# Desktop notes
| Feature | Status |
| --- | --- |
| **OS-level wheel (main flow)** | Select files, press `Cmd+Shift+Space` (macOS) / `Ctrl+Shift+Space` (Windows, Linux). A transparent floating window opens the wheel at the cursor; picking a move opens a floating editor. No app window, no Dock activation. Selection comes from **Finder** on macOS (asks for Automation permission once) and from **files on the clipboard** everywhere (copy a file in any file manager first). With nothing selected the shortcut opens the search launcher. Verified: file/`--action` launch opens the floating editor with the right wheel/editor, reported from the real webview. **Not hand-tested:** the shortcut keypress itself, Finder selection, the permission prompt, transparency rendering. Windows/Linux clipboard path unverified. |
| Edge dock | A thin tab on the right screen edge (toggle in Settings). Dragging a file onto it opens the wheel; dropping on a move runs it in the main window. **Never dragged by hand** (OS drag cannot be automated here); Wayland may not deliver drags to a thin always-on-top window. |
| Right-click actions | macOS: 7 Finder Quick Actions installed from Settings (generated files are lint-checked and their shell body is round-trip tested on awkward file names). Linux: Nautilus scripts + KDE service menu. Windows: registry entries from the installer (`installer-hooks.nsh`). **None has been clicked in a real file manager.** |
| Open with / deep link / command line | `gizmobit --action compress a.png b.png`, `gizmobit://act?action=…&path=…`, and file associations (images, PDF, JSON, CSV). Verified from the command line on macOS; the rest unverified. |
| Save next to original | Results are written beside the source as `name.ext`, then `name (2).ext`; never overwrites. Only files that arrived through the routes above can be read or written beside (allowlist). Verified. |
| Global quick launcher | `Cmd+Shift+Space` (macOS), `Ctrl+Shift+Space` (Windows/Linux). Fixed in beta. If another app owns the shortcut, the app still starts and logs a warning. |
| Native save dialog | Yes (dialog + fs plugins; write only to the picked path). |
| Native open / drag-and-drop | Standard file inputs and HTML5 drop (Tauri's own drop interception is turned off so the web drop zone works). |
| Tray / menu bar | Yes. Closing the main window hides it to the tray on macOS and Windows; on Linux closing quits (tray support varies by desktop). |
| Offline | Yes. All assets, including fonts, are bundled; no tool uses the network. |
| Batch | Multi-file tools process files one after another, isolate failures per file, and report progress per file. No per-file retry UI yet. |
| Not in beta | Auto-update, code signing/notarisation, notifications, file-manager context menu, configurable shortcut, background job queue. |

Large files: saving goes through the fs plugin's binary IPC, which is fine for typical files; behaviour with multi-hundred-MB outputs is **UNVERIFIED**.
