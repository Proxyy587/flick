# STATE: Flick
Updated: 2026-12-28 (T-42, tool pages for all 636 tools; on `feat/tools-ux`, not merged).

## Read order (new agent: do this first)
1. This file  2. `docs/SPEC.md`  3. `docs/DESIGN.md` (frontend only)  4. only the code the ticket touches

## Repo rules
- pnpm + turbo monorepo. Packages export TS source (no build step). `pnpm test`, `pnpm typecheck`, `pnpm build`.
- Branch per ticket (`feat/<topic>`), one commit per task, `CHANGELOG.md` under Unreleased, merge `--no-ff` into `main` locally. **Do not push, deploy, publish or buy domains without asking.**
- Dusk (DuskBotAI/duskbot) is PolyForm Noncommercial: study only, never copy code or art. Reference clone lives outside the repo.
- Only real things on screen. A tool counts only when it works and has tests. Unknowns are written UNVERIFIED.
- UI: tokens only, no hard-coded colours; follow `quiet-ui-taste`; pixel personality limited to display type, dither divider, mascot, icon set.
- Tools are pure `run(input, options, ctx)` functions in `packages/tools`; UI never contains processing logic.

## Board
| ID | Title | Layer | Status | Blocked by | Branch |
|----|-------|-------|--------|-----------|--------|
| T-00 | Scaffold, core types, registry, detect | infra | done | – | main |
| T-01 | Spec, design doc, ledger, skills | docs | done | T-00 | main |
| T-02 | Tools: developer + text + security + utilities (text-based) | be | done | T-00 | feat/tools-text |
| T-03 | Tools: files + PDF (pdf-lib) | be | done | T-00 | feat/tools-pdf |
| T-04 | Tools: image (canvas) | be | done | T-00 | feat/tools-image |
| T-05 | Web app + design system (tokens, pixel kit, shell, home, palette, category, tool page, drop) | fe | done | T-02 | feat/web-app |
| T-06 | Workflows (engine + UI + import/export) | fe+be | done | T-05 | feat/workflows |
| T-07 | Desktop (Tauri 2: launcher, dialogs, tray, shortcuts) | desktop | done (macOS verified; Win/Linux CI-only) | T-05 | feat/desktop |
| T-08 | QA: Playwright, screenshots, a11y/contrast, fixes | qa | done | T-06 | fix/qa-pass |
| T-09 | Release: CI matrix mac/win/linux, docs, README, changelog | infra | done (CI never run) | T-07 | docs/release |

| T-10 | Fix: sidebar search squashed in a short window | fe | done | – | feat/dusk-landing-dropflow |
| T-11 | Landing, tools and download pages redesigned (one grid, accordion, scroll panel) | fe | done | T-05 | feat/dusk-landing-dropflow |
| T-12 | Wheel only in the desktop floating window; web drops use upload card + Open with | fe | done | T-05 | feat/dusk-landing-dropflow |
| T-13 | Shortcut always opens the wheel (empty state asks for a file); native shell matches web | desktop | done (built; shortcut not hand-tested) | T-07 | feat/dusk-landing-dropflow |
| T-14 | Background: open at login, start hidden, hide Dock icon, close-to-tray | desktop | done (compiles; not hand-tested) | T-07 | feat/dusk-landing-dropflow |
| T-15 | Settings: record a new wheel shortcut; accent colour presets | fe+desktop | done | T-14 | feat/dusk-landing-dropflow |
| T-16 | Launch: changelog, push to the owner's new repo (Proxyy587/flick, public) | infra | done | T-15 | main |
| T-17 | Security audit (deps, deep links, file writes, navigation, headers) | sec | done | T-16 | main |
| T-18 | CI green on mac, linux, windows, web (allowBuilds, Windows path fix) | infra | done once the latest run passes | T-16 | main |
| T-19 | Landing spec-sheet section | fe | done | T-11 | main |
| T-20 | Code signing and notarisation, published installers | release | blocked: Apple/Windows certificates (owner) | T-18 | – |
| T-21 | Release pass: examples reach the UI, SVG/browser-info on main thread, wheel survives quitting Flick | fe+desktop | done (Cmd+Q behaviour not hand-tested) | T-18 | main |
| T-22 | Auto-update from GitHub releases, signed release workflow | release | done in code; first release and real update NOT yet verified | T-18 | main |

| T-23 | PDF Editor (visual, redact, forms, pages, protected PDFs) | fe | done, browser-tested | – | main |
| T-24 | LaTeX Editor (web WASM + desktop local TeX) | fe+desktop | done; web and Rust tests pass; packaged app not hand-tested | – | main |
| T-25 | Protect/Unlock/Repair PDF, real Compress PDF, Image Compressor keeps format | be | done | – | main |

| T-26 | Landing first-impression fixes (no placeholder text, honest hero/CTA, 12 categories, open-source meta) | fe | done | – | main |
| T-27 | Image to Text (OCR), 26 languages, searchable PDF | fe | done, browser-tested (4 e2e) | – | main |
| T-28 | Background Remover (ONNX in a worker, brush, backgrounds, batch) | fe | done, browser-tested (3 e2e) | – | main |
| T-29 | Screen Recorder (audio mix, webcam bubble, pause, size cap, WebM duration fix) | fe | done; tested with a mocked screen (6 e2e) | – | main |
| T-30 | Resume Builder + document engine (preview = PDF, Noto fonts, Devanagari) | fe+be | done, browser-tested (5 e2e) | – | main |
| T-31 | Invoice Generator (GST/CGST/SGST, lakh grouping, words, UPI QR, logo) | fe+be | done, browser-tested (6 e2e) | T-30 | main |
| T-32 | Flashcards and Quiz Maker (spaced repetition, quiz, match, share link) | fe | done, browser-tested (6 e2e) | – | main |
| T-33 | Fix: video/audio tools failed in the app (ran in a Worker); WebM with no length | fe | done, browser-audited (7 e2e) | – | main |
| T-34 | Rename Gizmobit to Flick in code and docs (bundle id, binary, deep-link scheme kept); legacy workflow files still import | all | done | – | main |
| T-35 | 14 PDF keyword pages; drag-to-reorder files, page-wide drop overlay, magnetic dropzone icon; growth plan + backlog in `docs/GROWTH.md` | fe+seo | done, browser-tested (7 e2e) | – | main |
| T-36 | 10 long-tail tools + 13 keyword pages (compress to KB, passport photo, GST, HRA, PAN, GSTIN, Luhn, text tools) | be+seo | done, browser-tested (3 e2e) | – | main |
| T-37 | Tool pages: input left, result right from 1100px (sticky, empty state); roomier spacing; pointer cursor on every clickable row; resume/invoice spacing | fe | done, browser-tested (3 e2e, axe clean) | – | main |
| T-38 | Wheel for everything: system wheel, regrouped file wheels, 3 looks, native Mac moves, 16 tools (`docs/WHEEL.md`) | all | done, merged; browser and unit tested; hand-tested on a Mac: opening the wheel, Left half, Pick a colour, Battery; other native moves NOT hand-tested; Windows UNVERIFIED | – | main |
| T-39 | Audit: 368 text and data tools run on odd input, file/PDF/media code read, SEO copy for 16 tools, wheel and UI review | all | done | T-38 | main |
| T-40 | Feedback form to a private Discord channel (`docs/FEEDBACK.md`) | web, desktop | done in code; one real message delivered from a Mac; the deployed site and the desktop app UNVERIFIED | – | main |
| T-41 | Background remover on BiRefNet with a download choice of Quick, Better edges and Finest edges, fallbacks, second look, clean edge colour | web, desktop | done in code; checked in one Chromium browser on an M4 Mac with and without its graphics card; Safari, Firefox, Windows, phones and the desktop app UNVERIFIED | – | main |
| T-42 | Tool pages by kind of tool: 623 tools on eight layouts, the 13 editors reviewed, feedback, search copy (`docs/TOOLS_UX.md`, review in `docs/TOOLS_UX_REVIEW.md`) | fe+be | done in code; checked in Chromium only; Safari, Firefox, the desktop app and real phones UNVERIFIED | – | feat/tools-ux |

Critical path: T-02 → T-05 → T-06/T-07 → T-08 → T-09. T-03 and T-04 are parallel-safe with T-02 (disjoint folders).

## Decisions log
- 2026-12-05: Name "Flick" (working; domains unverified, none bought).
- 2026-12-05: One `@flick/tools` package instead of per-category packages (less overhead; folders per category).
- 2026-12-05: Next.js static export so the same build is the web site and the Tauri frontend.
- 2026-12-05: Beta ships no network tools and no analytics.
- 2026-12-06: The website (not the desktop app, not localhost) counts page views with Umami Cloud: cookie-free, honours Do Not Track (data-do-not-track), no file data. Disclosed in the footer. `_headers` CSP allows cloud.umami.is (script) and gateway.umami.is (beacon) only. Turn off with `NEXT_PUBLIC_UMAMI_ID=""`.
- 2026-12-05: Windows/Linux binaries only via CI; not buildable on this Mac.

- 2026-12-20: Update popup (supersedes the line below). `updater.rs` only finds and remembers the update, emits `update-available`, and exposes `update_status`, `update_check`, `update_install`. The UI (`update-watcher.tsx`) shows a dialog for big updates (higher major, or higher minor while major is 0) and an alert banner for small ones; tray-only small updates install themselves. Errors reach the UI. Earlier policy: Major version bump asks the user; minor/patch install silently only while the Flick window is hidden, then restart. Check runs in Rust (`updater.rs`) 20 s after start and every 30 min, release builds only. Endpoint `releases/latest/download/latest.json`.
- 2026-12-06: Releases are now PUBLISHED (not draft) by `.github/workflows/release.yml` on a push to main whose `tauri.conf.json` version has no release yet. No version change = no release. Bump with `node scripts/bump-version.mjs patch|minor|major`.
- 2026-12-06: Cmd+Q closes only the Flick window; the wheel and shortcut keep running. Cmd+Alt+Q or tray "Quit Flick and the wheel" stops everything. All windows hide instead of closing.
- 2026-12-06: Tools run in a Worker except `MAIN_THREAD_IDS` (browser-info and anything accepting SVG), which need the DOM.

- 2026-12-10: Heavy assets (OCR engine and 26 language models, ONNX runtime and the small segmentation model) are served from this site under `/ocr` and `/bg`, copied or downloaded (SHA-256 pinned) by `scripts/copy-*-assets.mjs` at predev/prebuild and git-ignored. That model is 44 MB, split in two files. Changed 2026-12-27: the BiRefNet models (94 and 451 MB) are too big for this and come from Hugging Face at a pinned revision, checked by SHA-256 (T-41). Build needs network once for the models (`.cache/models`); `REQUIRE_MODELS=1` makes a missing model fail the build.
- 2026-12-10: Resume and invoice share a layout engine whose drawing commands feed both the on-screen SVG preview and the PDF export (`packages/tools/src/docs`). Fonts: Noto Sans and Noto Sans Devanagari (OFL) in `apps/web/public/fonts/noto`. Characters outside those fonts are reported, not dropped.
- 2026-12-10: Studio tools get `{preset, heading, blurb}` from `StudioFor` so keyword pages can preselect (the Hindi OCR page selects Hindi).
- 2026-12-10: Media tools (`media-a`, `media-b`) run on the main thread: a Worker has no `<video>`, MediaRecorder or Web Audio.
- 2026-12-10: The old text-based Invoice Generator was replaced by the studio under the same id; Receipt, Quote, Proforma and the other text document tools stay.

- 2026-12-18: Tool pages use a two-column split from 1100px (`.tool-split`, styles in `tool-page.css`); below that the result stacks under the input and scrolls into view. Wheel work is deferred by the owner.

- 2026-12-23: System moves live in `apps/web/src/lib/system-wheel.ts` (what the wheel shows) and `apps/desktop/src-tauri/src/system.rs` (what the computer does). The host's `system_moves` list decides what appears, so an unsupported move is hidden, never greyed out. `system-wheel.test.ts` fails if the two lists drift or if a listed capability is on no wheel.
- 2026-12-23: Mac-only work that needs AppKit, Vision, Speech or Translation is in a small Swift helper, `flick-native` (`src-tauri/helper/main.swift`), compiled by `build.rs` and shipped as a sidecar. No new model downloads or services; the network speed test uses macOS `networkQuality` and says so first.
- 2026-12-28: One page per kind of tool. `ToolDefinition.ui`, `OptionField.ui` and `ToolOutput.view` describe it; `packages/tools/src/ui` holds one entry per tool. Option keys and defaults never change there, so presets, workflows and saved links keep working. The old general page is deleted.
- 2026-12-28: Background Remover asks before a large download. The choice shows the sizes (94 MB suggested, 42 MB quick) and is remembered. Coffee has one fixed row in the sidebar and never opens by itself (owner's wish).
- 2026-12-28: Web pages that a tool writes are previewed in a sandboxed frame with a content policy, so a preview cannot fetch anything.

## Open questions
- Final product name and domain (owner).
- Code signing / notarisation certificates (owner, out of beta).

## Handoff note
Pivot done: file-first experience. Landing page `/` (Dusk-style layout, own assets), app at `/home/`, global wheel (drag a file over the window), sheets, dock + right-click + save-beside on desktop. 51 tools; 128 JS unit tests, 6 Rust tests, 58 browser tests (incl. simulated drag and axe), all green. macOS build verified with a real file via the command line. NOT verified by hand: the edge dock (real OS drag), Finder right-click entries, tray, global shortcut, Windows, Linux, Safari/Firefox. Halftone art supplied by the owner: confirm its licence before publishing. Nothing pushed or published. Gotchas: never `rm -rf` a shell variable (blocked by a safety check); gate commits on test output; static server must be restarted after each web build.


## Release and auto-update (read before touching releases)
- Signing: the updater key pair was generated on the owner's Mac (`~/.tauri/flick-updater.key`, empty password). Public key is in `tauri.conf.json`; the private key is the repo secret `TAURI_SIGNING_PRIVATE_KEY` (no password secret needed). If the private key is lost, installed apps can never update again: never regenerate or change the public key casually.
- Only builds that include the updater (v0.1.0 from the release, or later) can self-update. Older local builds cannot.
- Linux: only the AppImage self-updates; .deb/.rpm do not.
- Mac/Windows installers are still unsigned by Apple/Microsoft (T-20): first installs show a security warning. Updates themselves are verified with the Tauri key.
- NOT verified: a real v0.1.0 to v0.1.1 update on any OS; Cmd+Q behaviour on the real app; Windows and Linux wheel/tray at runtime. First thing to do after the first release: bump to 0.1.1, push, confirm an installed 0.1.0 updates itself.
- Local signed build: `TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/flick-updater.key)" pnpm tauri build --bundles app` with `~/.cargo/bin` on PATH. Make the DMG with `hdiutil` (Tauri's DMG step asks for Finder automation: do not approve it).
- Details for users and flow: `docs/DESKTOP.md` section "Releasing and auto-update".


## Left to do (2026-12-25, the audit)
- Not or barely reviewed: `images-b*`, `media-a-dsp`, `media-b-gif`, `image-quant`, `stream-*`, `system_win.rs`, most of `main.swift` and `lib.rs`. Partly: `image`, `pdf-a`, `pdf-b`, `images-a`, `media-a`.
- Compress PDF returns the original, metadata included, when it cannot make the file smaller, even with "Remove metadata" on (it says so).
- GST with an odd number of paise splits unevenly between CGST and SGST: a product decision.
- Thread Splitter takes about 5 s on one 100,000-character word.
- The wheel ignores folders and files over 512 MB without saying so. A failed hand-over to the main window can open a tool empty.
- A deep link can still load any local file into the wheel, without running anything. On Windows, check that a `\\server\share` path cannot trigger a network login.

## Left to do (2026-12-23, the wheel)
- Hand-test on a Mac, with the packaged app: every system move, the Accessibility, Screen Recording, Microphone and Speech prompts, and refusing each one. Opening the wheel, Left half, Pick a colour and Battery were confirmed on a Mac (2026-12-23); the rest were not.
- Translation was never run for real: no language pack was installed.
- Windows: `system_win.rs` was not even compiled here (no Windows target installed). Let CI build it, then test each move.
- Linux has no system moves; its wheel shows the choices that need none.
- Summaries pick key sentences; they are not written by a model. Office to PDF keeps text and tables, not the original layout. PDF to Word keeps text and paragraphs, not columns or pictures.
- Presentation cannot switch on Do Not Disturb (no public API). Displays and Login items open System Settings.
- Safari and Firefox were not tested with the new media tools, nor the app's own web view (WKWebView).

## Left to do (2026-12-10, after the new tools)
- Not hand-tested: the Screen Recorder with a real screen picker, system audio, Safari and Firefox, and in the desktop app (WKWebView has no screen capture: the page says so). Webcam and size cap were tested with mocked streams only.
- The desktop CSP now allows WebAssembly (`script-src 'self' 'wasm-unsafe-eval' blob:`); OCR and the background remover were only tested in the browser, not in the packaged app.
- Models are fetched from GitHub releases at build time (`danielgatis/rembg v0.0.0`): if that URL ever goes away, the build needs another source (checksums are pinned).
- Static hosts: `/ocr` is 52 MB and `/bg` about 60 MB. Check the host's total size limit; each single file is under 25 MB.
- Not built from the owner's wish list: an ffmpeg-in-the-browser universal converter (CloudConvert-style: ffmpeg.wasm core is GPL with x264 and about 30 MB; the existing Video Converter re-encodes to WebM or MP4 through the browser's own encoder), audio to MP3, a true digital (certificate) PDF signature.
- Resume Builder: no photo, no multi-column or sidebar template, scripts other than Latin, Greek, Cyrillic and Devanagari fall back to "?" (and the page says which characters).
- Flashcards: no sync between devices (share by link or file), no images or audio on cards, quiz results do not feed the spaced-repetition schedule.

## Left to do (2026-12-07)
- Hand-test the LaTeX editor in the packaged desktop app (Mac, Windows, Linux): local TeX discovery, compile, error jump. Only Rust unit tests on macOS were run, and `cargo test` was not re-run after the last edits.
- Desktop CSP blocks network, so with no TeX installed the desktop LaTeX editor cannot fall back to the browser engine; consider offering a TinyTeX install hint or a CSP exception.
- LaTeX web engine depends on packages.siglum.org (third party). Decide whether to self-host the runtime (docs in @siglum/engine). Biber is not supported in the browser engine; LuaLaTeX is desktop only.
- Add `https://packages.siglum.org` to `connect-src` in `apps/web/public/_headers` (CSP) before deploying, or the browser compile is blocked.
- PDF editor: no OCR, no true font-preserving text edit, no comments/stamps, no real digital (certificate) signatures, no link editing. Redact makes the page an image (text not searchable).
- Tool gaps vs ilovepdf: OCR, PDF to Word/Excel/PowerPoint, Word to PDF quality, PDF/A, scan to PDF, HTML to PDF.
- Audit beyond the ~50 most-used tools was not done (video/audio tools, business, social, security categories not exercised with real files).
- Image Compressor: GIF input becomes PNG (animation lost); AVIF not handled.
- Compress PDF cannot recompress CCITT/JBIG2/JPX or CMYK pictures (skipped, reported).
- First release with these features and the auto-update check (T-22) are still unverified end to end.

## SEO: one URL per tool, real sitemap dates (2026-12-23, branch seo/one-url-and-lastmod)
- `/tools/<id>/` 301s to its keyword page (`apps/web/vercel.json`); ten pages now run the dedicated tool. Sitemap dates come from `lastmod.json`.
- NOT verified: the redirects on Vercel (assumes the project's root directory is `apps/web`). Check with `curl -sI <preview>/tools/pdf-to-jpg/`.
- Owner: make `useflick.site` the primary domain in Vercel and redirect www to it (today it is the other way round, against every canonical).
- Not merged: loan vs EMI calculator, batch vs single image tools. Next: titles and descriptions on the top 20, structured data gaps, speed, IndexNow.

