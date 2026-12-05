# Changelog
## [Unreleased]
### Added (launch round)
- Landing, tools and download pages redesigned on one grid: feature cards with real previews, tool tape, accordion FAQ, scroll-grown hero panel, readable closing panel, footer.
- Web drops show the upload card (real read progress) and an "Open with" list. The wheel opens only in the desktop floating window.
- Desktop: the shortcut always opens the wheel (with nothing selected it asks for a file); background options (open at login, start hidden, hide Dock icon); the edge dock is opt-in.
- Settings: record a new wheel shortcut; accent colour presets next to light/dark/system.
### Security
- Deep links never run instant moves; result writes use create-new (no overwrite, no symlink follow); webview navigation guard; `+` in `file://` paths; web `_headers`. Audit log in SECURITY.md.
### Fixed
- Short desktop windows squashed the sidebar search; the sidebar now scrolls.
- Native shell uses the web fonts and solid surfaces.
### Changed
- Redesign: Geist + Geist Pixel fonts, white/near-black palette with a cobalt accent, toolbox logo (mascot removed), landing rebuilt around a desktop-wallpaper demo with the real shortcut.
- Desktop: shortcut with selected files opens a floating wheel/editor window at the cursor (Finder selection or clipboard files); incoming files no longer open the full app window.
### Added
- Landing page with a live demo that runs the real tools; halftone art sections.
- Action wheel: appears on file drag, per-file-type moves, sub-wheel, keyboard control, chaining ("Keep going").
- Editors: compress (live size), visual crop, add background (live preview), generic options; dithered image reveal and progress.
- Tools: Add Background, PDF to text, PDF to images (51 total).
- Desktop: edge dock, deep link, "Open with", single instance, allowlisted file read, save next to original, Finder/Linux right-click installers, Windows installer hooks.
### Fixed
- `"bytes" in file` is true for real Files in new browsers (Blob.bytes); pdf.js hijacked the tool worker's message channel; runner ignored-foreign-message hardening; desktop main window opened the landing page.
- 48 tools: developer, text, security, utilities, PDF, files, images (all with tests).
- Content-based file detection and a universal drop that offers only tools that accept the file.
- Pixel-inspired design system: tokens, light/dark, pixel icon set, mascot, ordered-dither divider.
- ⌘K / Ctrl+K command palette, favorites, recent tools.
- Workflows: sequential builder, MIME-aware step picker, run/cancel, save, duplicate, import/export, share links.
- Desktop app (Tauri 2): global quick launcher, tray, native save dialog, strict CSP.
- Playwright end-to-end suite (22 tests), token contrast checker, CI and draft-release workflows.
- Docs: architecture, adding a tool, desktop notes, compatibility matrix, roadmap, security policy.
