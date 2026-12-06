# QA and UX pass (read fully)

You already wrote a batch of tools. Now make every one of them easy to use, correct and testable. Same file rules as BRIEF.md (own files only, no git, no new dependencies). Do NOT run the manifest generator; the lead does.

## 1. Add `example` to EVERY tool in your batch
`example: { text?: string; options?: Options; file?: "png" | "pdf" | "wav" | "zip" | "csv" | "json" | "text" | [...] }` (type `ToolExample` in packages/core/src/types.ts). It powers the "Try an example" button, so it must be realistic, tiny and must succeed on first click with the tool's default options plus `example.options`. Text tools: give real sample text a person would paste (not "test"). File tools: pick the matching sample kind (`exampleFile` in packages/tools/src/example-files.ts builds them; image tools use "png", PDF tools "pdf", audio "wav", archives "zip", data "csv"/"json"). Tools that take two inputs follow their own separator convention. Tools that need the browser still get an example.
Run `npx vitest run src/examples.test.ts` from packages/tools. It runs every example of every tool that does not need a browser, so failures from other batches can appear; fix only your own ids. A failing example is a real bug: fix the tool, not the example, unless the example is unrealistic.

## 2. Fix the known issues
`docs/catalog/bugs.md` lists problems found by the SEO writers. Fix every item that names one of your tools (grep your ids). Confirm in code first; if an item is wrong, skip it and say so. Add or extend a test for each fix.

## 3. UX review of every tool in your batch (this matters a lot)
- Option labels: plain words, US spelling (color, center), units in the label ("Width (px)"), no jargon without a hint. Default values must give a good result with zero tweaking.
- Option count: a person should never face a wall of settings; put the common ones first (the UI collapses options after the first 6), keep the rest optional.
- Input: if a tool needs a specific format (two documents, key: value lines), say so in the example and in the option/hint text; make errors say what to do next ("Add a second document after a line containing only ===").
- Failure messages: plain sentences that tell the user how to fix it. Never leak stack traces or "undefined".
- Output: clear, copyable, with units and no raw object dumps. File outputs get sensible names derived from the input name.
- Size: set `accepts.maxBytes` on tools that decode into memory (images, audio) when the safe limit is below the default (images 256 MB, pdf 384 MB, others 512 MB). Document limits in the description when they are tight.
- Anything you find broken, confusing or inconsistent that is not in bugs.md: fix it and mention it in the report.

## 4. Report (short)
Examples added (count), bugs fixed (ids), items from bugs.md you rejected (why), other UX fixes, and anything you could not resolve.
