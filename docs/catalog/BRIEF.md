# Catalog expansion brief (read fully before writing code)

Goal: grow Gizmobit from 51 to roughly 550 real tools. You own ONE batch (a manifest file in `docs/catalog/`). Work only in your own files.

## Files you may create
- `packages/tools/src/more/<key>.ts` exporting `export const <camelKey>Tools: ToolDefinition[]` (key = your batch key, e.g. `images-a`). Helper files must be named `packages/tools/src/more/<key>-*.ts`.
- `packages/tools/src/more/<key>.test.ts` (vitest).
Do NOT edit `index.ts`, `package.json`, the web app, SEO files, core, other batches' files, or existing tool files (importing from them is fine). Do not run git commands that change state (no commit, checkout, stash). The lead wires and commits everything.

## How tools look
Read `packages/core/src/types.ts` (ToolDefinition, OptionField, Accepts), `packages/tools/src/util.ts` (defineTool, needText, optS/optN/optB, base64 and hex helpers), and skim `utilities.ts`, `developer.ts`, `text.ts`, `image.ts`, `pdf.ts`, `files.ts` for the house style. A tool is `defineTool({ id, name, description, category, alsoIn?, keywords, accepts, options, processing: "local", needsBrowser?, run })`. `run` is pure: `(input, options, ctx) => { text?, files?, meta? }`. Throw `ToolError` with a plain, friendly sentence for bad input. Put real logic in exported pure functions and have `run` call them.
- `id`: kebab-case from the tool name, globally unique. Existing ids are listed at the bottom; other batches run at the same time, so if your id could plausibly collide, make it specific. If an existing tool already does exactly what a manifest line asks, skip that line and say so in your report; if it is a variant (e.g. "Base64 Decoder" vs existing `base64`), still add it as its own tool sharing the code.
- `category` is the batch's category given per line; `alsoIn` as noted `[+cat]` in the manifest. Categories: images pdf media developer data text design utilities business social security files.
- `accepts`: `{ text: true }` for text/number input, `{ mime: [...], min, max }` for files, both when it makes sense.
- Options: sensible defaults so the tool works on first click. Every option has a label a non-expert understands.
- `description`: one plain sentence (under 100 chars), honest about what it does. `keywords`: at least 3 real search words.

## Hard rules
- Everything runs locally. No network calls, no telemetry, no `eval`/`new Function`, no `innerHTML`. Any HTML you produce is text output and must escape user content.
- No new dependencies (no pnpm/npm install). Available: `fflate`, `pdf-lib`, `pdfjs-dist` (see `pdfjs.ts`), `yaml`, plus Web APIs. Write small algorithms yourself (QR, barcodes, ICO, GIF encoder, markdown, SQL formatting and so on are fine to implement in compact form).
- Never copy code or art from JellyKit, Dusk or other products. Names and one-line ideas in the manifest are all you take; write the implementation yourself.
- Only real things. No stubs, no placeholder output, no tool that pretends. If a manifest line cannot honestly be one-shot (a live recorder, a ticking timer, a webcam capture, something needing a service), SKIP it and list it in your report with the reason. A tool that needs the browser (canvas, `OffscreenCanvas`, `AudioContext`, `<video>`) sets `needsBrowser: true`; keep its pure maths in exported functions and unit-test those; list the browser-only parts as UNVERIFIED in your report.
- Output files must have safe names (reuse `uniqueName` from `../files` when producing several).
- Large input guard: reuse `MAX_TEXT` behaviour via `getText`/`needText`.
- Quality bar: each tool needs at least one known-answer test (input -> exact or clearly bounded output) and one failure-path test where it can fail. Group tests by tool in one file with `describe`. Avoid flaky randomness: for random generators test shape and bounds.

## Commands (from `packages/tools`)
- Test only your file: `npx vitest run src/more/<key>.test.ts` (do not run the whole suite; it is slow).
- Typecheck: `npx tsc --noEmit 2>&1 | grep "src/more/<key>"` (other batches have unfinished files; ignore their errors). Your own files must have zero errors.
- Never `rm -rf` a shell variable.

## Report (your final message, keep it short)
1. Ids implemented (count + list). 2. Manifest lines skipped and why. 3. UNVERIFIED items. 4. Anything the lead must wire (should be nothing beyond adding your exported array to `index.ts`).

## Existing ids (do not reuse)
json-formatter json-to-csv csv-to-json base64 url-encoder html-entities uuid-generator hash-generator jwt-decoder regex-tester timestamp-converter text-diff yaml-json case-converter slug-generator word-counter find-replace password-generator secret-key-generator encrypt-text decrypt-text unit-converter number-base-converter color-converter aspect-ratio-calculator pdf-merge pdf-split pdf-extract-pages pdf-rotate pdf-reorder-pages pdf-metadata pdf-to-text pdf-to-images file-checksum file-inspector batch-file-renamer zip-creator image-compressor image-resizer image-converter image-cropper image-rotate-flip color-palette-extractor image-metadata image-background
