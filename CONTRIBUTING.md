# Contributing

Thanks for helping. The fastest way to contribute is **a new tool**: you only need to touch `packages/tools`.

1. Read [`docs/ADDING_A_TOOL.md`](docs/ADDING_A_TOOL.md) (about five minutes).
2. Branch: `feat/tool-<name>`. Commits: Conventional Commits (`feat(tools): add X`).
3. Your tool needs: a real implementation, option definitions, clear errors, and tests that include empty, invalid and large-ish input.
4. Run `pnpm typecheck && pnpm test` (and `pnpm e2e` if you touched the UI).
5. Add a line under *Unreleased* in `CHANGELOG.md`. Open a PR using the template.

Rules: a tool counts only when it works; no placeholders. No network calls from a tool marked `local`. No code or art copied from other products; check the licence of every dependency (MIT/Apache-2.0/BSD/ISC are fine; GPL/AGPL are not).
By sending a change you agree to section 2.5 of [`LICENSE.md`](LICENSE.md).
Be kind; see [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md). Security issues: [`SECURITY.md`](SECURITY.md).
