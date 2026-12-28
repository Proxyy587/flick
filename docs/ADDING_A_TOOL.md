# Adding a tool

A tool is one object with a pure `run` function. The UI, search, drop detection, workflows and desktop app pick it up automatically.

```ts
// packages/tools/src/text.ts
import { defineTool, needText, optS } from "./util";
import { ToolError } from "@flick/core";

export const reverseText = defineTool({
  id: "reverse-text",                 // kebab-case, unique; becomes /tools/reverse-text/
  name: "Reverse Text",
  description: "Flip a string back to front.",
  category: "text",                   // one of the 12 categories; alsoIn: ["developer"] to list it twice
  keywords: ["reverse", "mirror"],    // what people would search for
  accepts: { text: true },            // and/or { mime: ["image/png", ...], min: 1, max: 20 }
  processing: "local",                // "network" if it ever calls out (the UI then says so)
  options: [{ kind: "boolean", key: "words", label: "Reverse word order instead", default: false }],
  async run(input, options, ctx) {
    const t = needText(input);        // throws a friendly ToolError when empty
    if (t.length > 1_000_000) throw new ToolError("That is too long for this tool.");
    return { text: options.words ? t.split(/\s+/).reverse().join(" ") : [...t].reverse().join("") };
  },
});
```
1. Put it in the right file (or a new one) and add it to that file's exported array.
2. **Rules for `run`:** pure (no DOM unless `needsBrowser: true`); throw `ToolError` with a plain-language message; report progress with `ctx.onProgress(0..1)` for long work; check `throwIfAborted(ctx)` between units of work; never mutate `input.files[].bytes`; return files as `{ name, mime, bytes }`.
3. **Tests** go next to it (`*.test.ts`, vitest). Cover: normal use, every option, empty input, invalid input, and anything size-related. Image tools keep their maths in `image-math.ts` so it's testable in Node; their canvas parts are covered by Playwright (`e2e/`).
4. `pnpm test && pnpm typecheck`. The registry test checks every tool has a description and keywords.
5. The web page, ⌘K entry, category count, drop matching and the workflow step picker appear on their own. On desktop nothing extra is needed.

**Workflow compatibility** is derived: text tools hand text on; file-only tools hand files on. If your tool is a report (not a new file), add its id to `REPORT_ONLY` in `packages/workflows/src/engine.ts`.

## Its page
Every tool needs an entry in `packages/tools/src/ui/<category>.ts` and a place in `packages/tools/src/ui/layouts.ts`; `ui.test.ts` fails without them. The entry gives the layout, the name of the button, the words for the input, better labels and controls, and what sits under More settings. `docs/DESIGN.md` has the rules and `docs/TOOLS_UX.md` the layout of every tool. Then run `pnpm --filter @flick/tools gen:manifest`. The how-to steps on the page are written from the entry (`apps/web/src/lib/seo/steps.ts`); the intro and questions go in `apps/web/src/lib/seo/pages-new/<category>.ts`.

## A tool with its own editor (a studio)
Some tools are a whole screen, not an options form (OCR, Background Remover, Screen Recorder, Resume, Invoice, Flashcards, PDF and LaTeX editors).
1. Define it in `packages/tools/src/more/studio.ts` with `studio: true` and a `run` that only throws a friendly error, then `pnpm --filter @flick/tools gen:manifest`.
2. Put the maths in `packages/tools/src/<name>/` as pure functions with vitest tests; the component only draws and wires.
3. Add the component to `apps/web/src/components/studios.tsx` (it receives `{ preset, heading, blurb }`).
4. Copy: a page entry in `lib/seo/tools-s16.ts` and keyword pages in `lib/seo/landings-c.ts` (title <= 60, description <= 155, checked by `seo.test.ts`).
5. Browser test in `e2e/` (drop a real file, check what comes out, run axe with the wcag2a and wcag2aa tags). Heavy assets go through a `scripts/copy-*-assets.mjs` step, not git.
Keep button groups out of `<label>` elements (a label renames the first button).

