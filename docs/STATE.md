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
| T-07 | Desktop (Tauri 2: launcher, dialogs, tray, shortcuts) | desktop | review | T-05 | feat/desktop |
| T-08 | QA: Playwright, screenshots, a11y/contrast, fixes | qa | doing | T-06 | fix/qa-pass |
| T-09 | Release: CI matrix mac/win/linux, docs, README, changelog | infra | doing | T-07 | docs/release |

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
Last session: all tool packages, web app, workflows, desktop shell, CI files, docs. 48 tools; unit tests in core/tools/workflows/web; 22 Playwright tests; contrast script passes. Next: verify the macOS .app launches (T-07 review), final QA pass, `docs/COMPATIBILITY.md` update from real results. Gotchas: Windows/Linux never run, only compiled in CI (CI has not run: nothing pushed). `apps/web/out` is deleted and recreated by every build, so restart any static server after building. Nothing has been pushed, published, deployed or bought.
