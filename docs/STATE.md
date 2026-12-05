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
Beta complete on this machine. 48 tools; 112 unit tests; 47 Playwright tests (23 functional + 24 axe a11y); contrast script passes; `pnpm audit --prod` clean; macOS .app (6.5 MB) and .dmg (4.1 MB) built and launched, self-test inside the real WKWebView passed. NOT done: anything on Windows or Linux (compiled only by CI that has never run), code signing/notarisation, Safari/Firefox, real-device phone testing, visual/GUI check of the desktop window (no screenshot taken on purpose), tray and global shortcut exercised by hand. Nothing pushed, published, deployed or bought. Next ideas: run CI by pushing to a private repo, expand tools from docs/TOOL_ROADMAP.md, configurable launcher shortcut, WebP encoder fallback, per-file retry in batch UI. Gotchas: `apps/web/out` is recreated by every build (restart static servers); chain `&&` on test results before commits.
