# Flick

Free toolbox: **500+ tools** for PDFs, images, LaTeX, code, text and more. Drop a file, get it done.
Use it in the browser at **[useflick.site](https://www.useflick.site)** or as a native app for macOS, Windows and Linux.
Your files are processed on your device. Nothing is uploaded and there are no accounts.

## Highlights
- **PDF Editor.** Edit a PDF like in Sejda or iLovePDF: change existing text, add text, whiteout, **redact** (really removes the text), highlight, draw, add shapes, pictures and signatures, fill forms, rotate, delete, reorder and merge pages. Opens password-protected PDFs.
- **LaTeX Editor.** An Overleaf-style editor with live PDF preview: multi-file projects, templates (article, report, slides, letter, CV, maths), bibliography, autocomplete, and errors that jump to the line. The desktop app compiles with the TeX on your computer; the browser compiles in WebAssembly (the engine is downloaded once, your document is never uploaded).
- **PDF tools.** Merge, split, compress (recompresses pictures), protect, unlock, repair, watermark, page numbers, crop, compare, convert to images and text, and more.
- **Image tools.** Compress (keeps JPEG as JPEG, shrinks PNGs with real colour reduction), resize, convert, crop, remove backgrounds, favicons, EXIF removal.
- **Developer, text, data, security, design, media and business tools**, each with an example you can run in one click.
- **The wheel (desktop).** Drag a file over the window or press the global shortcut and a wheel of actions opens at your cursor.
- **Workflows.** Chain tools, save them, share them by link.
- **⌘K / Ctrl+K** command palette, favorites, recent tools.

## Get it
- **Web:** open [useflick.site](https://www.useflick.site). Nothing to install.
- **Desktop:** download the installer for your system from the [Releases](https://github.com/Proxyy587/flick/releases) page (macOS `.dmg`, Windows `.exe`, Linux AppImage). The app updates itself. Installers are not code-signed yet, so your system shows a security warning on first launch.
- **LaTeX on desktop** needs a TeX distribution: [MacTeX/TeX Live](https://tug.org/texlive/), [MiKTeX](https://miktex.org) or [TinyTeX](https://yihui.org/tinytex/).

## Privacy
Files are read and processed on your device. The website counts page views with a cookie-free, Do-Not-Track-respecting analytics script and never sends file data. The feedback form sends only what you type and attach, when you press Send. Every tool says whether it runs locally.

## Run it from source
```sh
pnpm install
pnpm dev                                   # web app on http://localhost:3100
pnpm test && pnpm typecheck                # unit tests and types
pnpm e2e                                   # build + Playwright against the static export
pnpm --filter @flick/desktop tauri dev  # desktop app (needs Rust + platform deps)
pnpm --filter @flick/desktop tauri build
```
Requirements: Node 24, pnpm, and for the desktop app [Rust](https://rustup.rs) plus [Tauri's prerequisites](https://tauri.app/start/prerequisites/).

No settings are needed. To host your own copy or switch on the feedback form, see [`apps/web/.env.example`](apps/web/.env.example) and [`docs/FEEDBACK.md`](docs/FEEDBACK.md).

## Layout
```
apps/web          Next.js static export: the website AND the desktop UI
apps/desktop      Tauri 2 shell (Rust): launcher, tray, shortcut, save dialogs, local LaTeX compile
packages/core     tool types, registry, search, content-based file detection
packages/tools    every tool, pure functions, no UI (PDF editor engine, LaTeX helpers)
packages/workflows workflow engine, validation, import/export
docs/             state and to-do list, architecture, tool guide, desktop notes, compatibility
```

## Status
Beta. Everything listed above is tested; what has and has not been tried on each platform is in [`docs/COMPATIBILITY.md`](docs/COMPATIBILITY.md), and open work is in [`docs/STATE.md`](docs/STATE.md). Not built yet: OCR, PDF to Word, PDF/A.

## Contributing
Issues and pull requests are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`docs/ADDING_A_TOOL.md`](docs/ADDING_A_TOOL.md). A tool counts only when it works and has tests.

## Support
If Flick saves you time, you can [buy me a coffee](https://buymeacoffee.com/proxyy).

## Licence
[The Flick License](LICENSE.md): free to use, at home and at work. Where the code is published you may read it, but you may not copy, sell, publish or reuse the code, design or artwork. Flick is not open source. Third-party licences are in [`docs/THIRD_PARTY.md`](docs/THIRD_PARTY.md). This project was inspired by public products (see [`docs/COMPETITIVE_ANALYSIS.md`](docs/COMPETITIVE_ANALYSIS.md)) but contains none of their code, art or copy.
