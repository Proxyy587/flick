# STATE: Gizmobit
Updated: 2026-12-05 by main session (owner asked to run the whole board without stopping).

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

Critical path: T-02 → T-05 → T-06/T-07 → T-08 → T-09. T-03 and T-04 are parallel-safe with T-02 (disjoint folders).

## Decisions log
- 2026-12-05: Name "Gizmobit" (working; domains unverified, none bought).
- 2026-12-05: One `@gizmobit/tools` package instead of per-category packages (less overhead; folders per category).
- 2026-12-05: Next.js static export so the same build is the web site and the Tauri frontend.
- 2026-12-05: Beta ships no network tools and no analytics.
- 2026-12-05: Windows/Linux binaries only via CI; not buildable on this Mac.

## Open questions
- Final product name and domain (owner).
- Code signing / notarisation certificates (owner, out of beta).

## Handoff note
Pivot done: file-first experience. Landing page `/` (Dusk-style layout, own assets), app at `/home/`, global wheel (drag a file over the window), sheets, dock + right-click + save-beside on desktop. 51 tools; 128 JS unit tests, 6 Rust tests, 58 browser tests (incl. simulated drag and axe), all green. macOS build verified with a real file via the command line. NOT verified by hand: the edge dock (real OS drag), Finder right-click entries, tray, global shortcut, Windows, Linux, Safari/Firefox. Halftone art supplied by the owner: confirm its licence before publishing. Nothing pushed or published. Gotchas: never `rm -rf` a shell variable (blocked by a safety check); gate commits on test output; static server must be restarted after each web build.
