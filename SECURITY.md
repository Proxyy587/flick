# Security policy
**Reporting.** Please do not open a public issue for a vulnerability. Use GitHub's private vulnerability reporting on the repository (enable it in repo settings), or email the maintainers (address to be set before the first public release).

**Scope.** Parsing untrusted files and text (PDF, images, JSON, YAML, CSV, workflows), the desktop shell's permissions, and the Content Security Policy.

**What the app does to limit risk**
- Inputs are size-capped (text 5 MB, PDF 200 MB, images 100 MP, files 512 MB) and tools run in a Web Worker that can be terminated.
- File types are detected from contents, not names.
- Imported workflows are validated against each tool's option schema; share links never run anything on open.
- Desktop: strict CSP, no remote content, write access only to a path the user picks in a save dialog, only in-app paths accepted from the launcher.
- Beta ships no network tools and no analytics.

**Known limits.** Regex Tester runs user-supplied patterns; a pathological pattern can hang its worker (the UI stays responsive and Cancel terminates it). PDF/image libraries have had parser bugs historically; keep dependencies updated (`pnpm audit`). No claim is made that a malicious file cannot crash a tool.
