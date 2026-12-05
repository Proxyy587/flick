# Security policy
**Reporting.** Please do not open a public issue for a vulnerability. Use GitHub's private vulnerability reporting on the repository (enable it in repo settings), or email the maintainers (address to be set before the first public release).

**Scope.** Parsing untrusted files and text (PDF, images, JSON, YAML, CSV, workflows), the desktop shell's permissions, and the Content Security Policy.

**What the app does to limit risk**
- Inputs are size-capped (text 5 MB, PDF 200 MB, images 100 MP, files 512 MB) and tools run in a Web Worker that can be terminated.
- File types are detected from contents, not names.
- Imported workflows are validated against each tool's option schema; share links never run anything on open.
- Desktop: strict CSP, no remote content, write access only to a path the user picks in a save dialog, only in-app paths accepted from the launcher.
- Beta ships no network tools and no analytics.
- Desktop deep links (`gizmobit://`) can be opened by any web page, so they never run a move: instant conversions are dropped and the file only opens the wheel or an edit sheet. Command-line arguments (your own shell, the installer, Linux/Windows file-manager entries) stay trusted.
- Results are written with create-new semantics next to the original (`name (2).ext`): they never overwrite a file or write through a symlink.
- The desktop webview refuses to navigate anywhere except Flick's own pages.
- The web build ships `apps/web/public/_headers` (CSP, nosniff, frame denial, referrer and permissions policy). Hosts that ignore `_headers` must set the same values.

**Audit log (2026-12-05).** `pnpm audit --prod`: no known vulnerabilities. `cargo audit`: no vulnerabilities, 4 "unmaintained" notices (chrono, zbus_names, zvariant, zvariant_derive; transitive through Tauri's Linux stack, no advisory). Fixed in this pass: drive-by instant actions through deep links, symlink-following result write, `+` decoded as a space in `file://` paths, no navigation guard, no web security headers. Not done: code signing and notarisation (needs Apple and Windows certificates), so the first launch shows the OS "unidentified developer" warning.

**Known limits.** Regex Tester runs user-supplied patterns; a pathological pattern can hang its worker (the UI stays responsive and Cancel terminates it). PDF/image libraries have had parser bugs historically; keep dependencies updated (`pnpm audit`). No claim is made that a malicious file cannot crash a tool.
