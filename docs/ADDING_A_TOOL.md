# Adding a tool

A tool is one object with a pure `run` function. The UI, search, drop detection, workflows and desktop app pick it up automatically.

```ts
// packages/tools/src/text.ts
import { defineTool, needText, optS } from "./util";
import { ToolError } from "@gizmobit/core";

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
