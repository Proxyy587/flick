# Desktop notes
| Feature | Status |
| --- | --- |
| Global quick launcher | `Cmd+Shift+Space` (macOS), `Ctrl+Shift+Space` (Windows/Linux). Fixed in beta. If another app owns the shortcut, the app still starts and logs a warning. |
| Native save dialog | Yes (dialog + fs plugins; write only to the picked path). |
| Native open / drag-and-drop | Standard file inputs and HTML5 drop (Tauri's own drop interception is turned off so the web drop zone works). |
| Tray / menu bar | Yes. Closing the main window hides it to the tray on macOS and Windows; on Linux closing quits (tray support varies by desktop). |
| Offline | Yes. All assets, including fonts, are bundled; no tool uses the network. |
| Batch | Multi-file tools process files one after another, isolate failures per file, and report progress per file. No per-file retry UI yet. |
| Not in beta | Auto-update, code signing/notarisation, notifications, file-manager context menu, configurable shortcut, background job queue. |

Large files: saving goes through the fs plugin's binary IPC, which is fine for typical files; behaviour with multi-hundred-MB outputs is **UNVERIFIED**.
