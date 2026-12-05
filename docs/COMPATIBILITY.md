# Compatibility matrix
Only what has actually been run is marked tested. Last updated 2026-12-05.

| Target | Status | Evidence |
| --- | --- | --- |
| Web, Chromium (Playwright, macOS host) | **Tested** | 22 end-to-end tests pass against the production static export |
| Web, Safari / Firefox | Untested | Image tools use `OffscreenCanvas`/`createImageBitmap`; WebP *encoding* is not available in Safari canvas (the tool says so instead of failing silently) |
| Desktop macOS (Apple silicon) | See `PROJECT STATUS` in `docs/STATE.md` | Built and launched locally |
| Desktop Windows | **Untested** | Compiles in CI only; never run on Windows (WebView2) |
| Desktop Linux | **Untested** | Compiles in CI only; never run (WebKitGTK; `OffscreenCanvas` support depends on the distro's WebKitGTK version, so image tools may not work there) |
| Phone browsers | Layout checked at 390 px in Chromium only | |
