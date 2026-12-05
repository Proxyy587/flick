# Compatibility matrix
Only what has actually been run is marked tested. Last updated 2026-12-05.

| Target | Status | Evidence |
| --- | --- | --- |
| Web, Chromium (Playwright, macOS host) | **Tested** | 58 browser tests (32 functional including a simulated file drag, 26 axe accessibility scans) pass against the production static export, repeated runs |
| Web, Safari / Firefox | Untested | Safari's engine is the same WebKit as the macOS app (see below), so expect no WebP *encoding*; "Auto" format falls back to JPEG |
| Desktop macOS 15+ (Apple silicon, WKWebView) | **Built and run** | `Gizmobit.app` (6.5 MB) and a plain `.dmg` (4.1 MB) built locally; the app was launched from the mounted image; idle ~100 MB RSS / ~0.3% CPU. Opt-in self-test (also a real file passed on the command line: allowlisted read, tool run, saved beside the original with a collision-safe name, unlisted path refused) (`GIZMOBIT_SELFTEST=1`) ran inside the real webview: UI mounted, **0 CSP violations**, Worker tool runs OK, OffscreenCanvas OK, PNG/JPEG encode OK, **WebP encode not supported**, image compressor/resizer/palette/metadata-strip OK. Window rendering was not screenshotted; the global shortcut and tray were not exercised by hand. |
| Desktop Windows (WebView2) | **Untested** | Compiles in CI only; CI has not run. Chromium-based, so behaviour should match the Chromium web results, but that is an expectation, not a test. |
| Desktop Linux (WebKitGTK) | **Untested** | Compiles in CI only. WebKitGTK versions vary; `OffscreenCanvas` support depends on the distro, so image tools may not work on older ones. |
| Phone browsers | Layout checked at 390 px in Chromium only | Touch behaviour untested on a real device |

Reproduce the desktop self-test: build, then `GIZMOBIT_SELFTEST=1 ./apps/desktop/src-tauri/target/release/gizmobit` and read the `[frontend]` lines on stderr.

**Installer note.** Tauri's own DMG step scripts Finder for window layout and needs macOS *Automation* permission, which is not granted in the build environment used here; a plain `hdiutil` DMG was made instead. The release workflow uses the standard Tauri bundler on GitHub's macOS runners (**never run yet**). The app is **not code-signed or notarised**, so macOS Gatekeeper will warn on first open.
