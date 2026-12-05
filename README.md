# Gizmobit

Free, open-source toolbox for images, PDFs, code and text. Drop a file, get it done.
Runs in the browser and as a native app on macOS, Windows and Linux. Files are processed on your device.

> **Beta.** 51 tools work today and every one has tests. The roadmap in [`docs/TOOL_ROADMAP.md`](docs/TOOL_ROADMAP.md) is much longer; nothing on it is shown in the app until it works.

## What you get
- **The wheel.** Drag any file over the window and a wheel of moves opens at your cursor (Compress, Convert, Crop, Add BG, Split, To text…). Drop on a move to run it, or drop anywhere and click. Keys 1–9 and arrows work too. The moves depend on what the file really is (read from its contents, not its name).
- **Works like part of the OS.** Select a file, press the shortcut, and the wheel opens at your cursor over whatever you are doing; the editor floats too. No app window.
- **Desktop entry points.** Edge dock (drag a file to the screen edge), global launcher, Finder/file-manager right-click actions, "Open with", and results saved next to the original.
- **⌘K / Ctrl+K** command palette, favorites, recent tools.
- **Workflows.** Chain tools (resize → compress → WebP), save, duplicate, import, export, share by link.
- **Desktop app** (Tauri 2): global quick launcher (`Cmd/Ctrl+Shift+Space`), native save dialogs, tray icon, works offline.
- **Local-first.** No uploads, no accounts, no analytics in the beta. Every tool declares whether it runs locally.

## Tools (51)
Developer & data: JSON formatter, JSON⇄CSV, CSV→JSON, YAML⇄JSON, Base64, URL encode, HTML entities, UUID (v4/v7), hashes, JWT decoder, regex tester, timestamp converter, text diff, number bases · Text: case converter, slugs, word counter, sort/dedupe/clean/reverse lines, find & replace, extract emails/URLs · Security: password and key generators, AES-GCM text encrypt/decrypt · Images: compress, resize, convert, crop, rotate/flip, add background, palette, metadata (strip EXIF/GPS) · PDF: merge, split, extract, rotate, reorder, metadata, to text, to images · Files: checksum, inspector, batch rename, ZIP · Design/utility: colour converter, aspect ratio, unit converter.

## Run it
```sh
pnpm install
pnpm dev                                   # web app on http://localhost:3100
pnpm test && pnpm typecheck                # unit tests and types
pnpm e2e                                   # build + Playwright against the static export
pnpm --filter @gizmobit/desktop tauri dev  # desktop app (needs Rust + platform deps)
pnpm --filter @gizmobit/desktop tauri build
```
Requirements: Node 24, pnpm, and for desktop [Rust](https://rustup.rs) plus [Tauri's platform prerequisites](https://tauri.app/start/prerequisites/).

## Layout
```
apps/web          Next.js static export: the website AND the desktop UI
apps/desktop      Tauri 2 shell (Rust): launcher window, tray, shortcut, save dialogs
packages/core     tool types, registry, search, content-based file detection
packages/tools    every tool, pure functions, no UI
packages/workflows workflow engine, validation, import/export
docs/             architecture, tool guide, desktop notes, compatibility, roadmap
```

## Honest status
See [`docs/COMPATIBILITY.md`](docs/COMPATIBILITY.md) for exactly what has and has not been tested on each platform.

## Licence
MIT. Third-party licences are listed in [`docs/THIRD_PARTY.md`](docs/THIRD_PARTY.md). This project was inspired by public products (see [`docs/COMPETITIVE_ANALYSIS.md`](docs/COMPETITIVE_ANALYSIS.md)) but contains none of their code, art or copy.
