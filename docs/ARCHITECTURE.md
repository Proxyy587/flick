# Architecture
```
 UI (apps/web, React)  ──▶  runTool() ──▶ Web Worker ──▶ registry.get(id).run()   (packages/tools)
        │                                                  ▲
        ├── drop ─▶ detectFile (bytes) ─▶ registry.forFile (packages/core)
        └── workflows ─▶ runWorkflow ─▶ runTool per step (packages/workflows)
 Desktop (apps/desktop, Rust/Tauri) wraps the same static export and adds: global shortcut,
 launcher window, tray, native save dialog.
```
- **One frontend.** Next.js `output: "export"` produces static files used by the website and bundled into the desktop app, so there is a single UI to maintain.
- **Tools are pure** `run(input, options, ctx) → output`. They know nothing about React or Tauri, so they are unit-tested in Node and run in a Worker in the app. Cancel = terminate the Worker.
- **Platform differences** live in one file, `apps/web/src/lib/platform.ts` (save file, copy). Desktop is detected via `window.__TAURI__`.
- **State** is localStorage only (favorites, recent names, workflows, theme). File contents are never stored. A one-shot in-memory handoff passes dropped files from Home to a tool page.
- **Search** is a small weighted matcher (name > keywords > description); no dependency.
- **Design tokens** are CSS custom properties in `apps/web/src/styles/tokens.css`; light/dark/system and reduced motion are attribute-driven. See `docs/DESIGN.md`.
- **Desktop security**: strict CSP, minimal capabilities (`apps/desktop/src-tauri/capabilities/default.json`), launcher only forwards in-app paths.
