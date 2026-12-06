# Gizmobit beta spec

## One line
A free, open-source (MIT) toolbox of everyday file, image, PDF, developer and text tools that runs on the web and as a native app on macOS, Windows and Linux. Files are processed on the device.

## Who and what for
Developers, designers and everyday users who want to drop a file and do one thing to it quickly. Primary action on every screen: **drop a file or type what you need** (⌘K).

## Beta cut line
IN
- Web app (static export, works offline once loaded) and Tauri 2 desktop app on macOS, Windows, Linux (same UI).
- 12 categories in the sidebar, honest per-category counts of tools that really work.
- ⌘K command palette and home search; universal drop that detects type from bytes and lists only implemented tools.
- ≥ 30 real tools (developer, text, image, PDF, files, security, utilities) each with options, progress, errors, export, tests.
- Favorites and recent (local storage; names only, never file contents).
- Sequential workflows: chain compatible tools, reorder, run, cancel, save, import/export JSON.
- Desktop: global shortcut quick launcher, native open/save dialogs, drag-and-drop from the OS, tray icon.
- Light and dark themes, keyboard-first, responsive down to phone width.

OUT (roadmap, not advertised)
- Video/audio transcoding (needs ffmpeg and a licence review), OCR, AI features, accounts, sync, paid tiers, plugins, auto-update, code signing / notarisation.
- The ~550 tool long tail. The roadmap lists them; the product only shows what works.

## Privacy rules
- Every tool declares `processing: "local" | "network"`. Beta ships **no** network tools. UI says "Runs on this device" only for local tools.
- Analytics: only cookie-free page-view counts on the website (Umami); none in the desktop app. No file contents stored. Recent/favorites hold ids and names.
- Never claim zero-risk: parsing untrusted files can fail; we cap input sizes and surface errors.

## Quality bar
Typecheck, unit tests per tool, Playwright pass over home/search/tool/workflow in light and dark at desktop and phone size, production build for web and for macOS desktop. Windows/Linux builds come from CI (cannot be built or run on this Mac; documented as untested until CI runs).

## Risks
- Tauri bundles for Windows/Linux can't be produced locally. Mitigation: GitHub Actions matrix workflow, committed but not run.
- Image tools need a browser canvas; tests for them run in Playwright, not Node.
