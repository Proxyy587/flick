# Per-tool SEO copy brief (read fully)

You write the search-facing page copy for a slice of tools in Gizmobit (a free, private, on-device toolbox; brand name "Flick" in the UI). Your slice is `docs/catalog/seo/slice-NN.json` (an array of tools: id, name, category, description, keywords, what it takes, options). `all-ids.json` lists every tool id (id, name, category) for `related`.

## Output
Replace the stub `apps/web/src/lib/seo/tools-sNN.ts` (NN = your slice) with `export const TOOL_SEO_SNN: Record<string, PageCopy> = { "<tool-id>": {...}, ... }` containing EVERY tool in your slice. `PageCopy` is in `apps/web/src/lib/seo/types.ts`; see `tools-a.ts` for three finished examples in the right voice. Edit only your own `tools-sNN.ts`. No git.

## Fields and hard limits (tests enforce these)
- `keyword`: the exact phrase people type into Google for this job, lowercase (e.g. "jwt decoder", "jpg to png", "compress image", "loan calculator", "word to pdf"). Think search intent, not the internal tool name.
- `more`: 3 to 6 genuine related searches (long-tail, synonyms, "online", "free", file-type variants).
- `title`: at most 60 characters, aim 45 to 58. Starts with the primary keyword in natural title case, then a short benefit. Example: "JWT Decoder: Read Token Claims Online, Free". Unique across the whole site.
- `desc`: 120 to 155 characters (hard max 155). Contains the keyword, says what you get and one real differentiator (runs on your device / no upload / no sign-up / specific options). Written as a sentence a person wants to click. Unique across the site.
- `h1`: natural-language heading, lowercase style like the examples, different from `title`, unique across the site (not equal to any other h1).
- `intro`: 2 to 4 sentences, 200 to 420 characters. First sentence answers the query directly using the keyword. Then what makes it useful, then the privacy fact if true.
- `steps`: 3 to 5 concrete how-to steps that match the tool's real options and flow (name real option labels).
- `faq`: 3 to 5 [question, answer] pairs. Real questions searchers ask about THIS job (formats, limits, accuracy, privacy, what it cannot do). Answers are specific, factual, 1 to 3 sentences, no fluff.
- `related`: 3 or 4 ids that exist in `all-ids.json`, same family first.

## Quality rules (these decide whether pages rank, and they protect users)
1. Accuracy over hype. Read the tool before writing: find it with `grep -rn 'id: "<id>"' packages/tools/src` and read its options and behaviour. Never claim a feature, format, size limit or output the tool does not have. State real limits (for example "tables become rows of text", "PNG output only", "needs a recent browser", "WebP depends on your browser").
2. Privacy claim is true only because tools run on the device. Say "runs on your device / nothing is uploaded" naturally, not in every sentence; vary the wording.
3. No keyword stuffing, no emojis, no ALL CAPS, no "best", "fastest", "#1", "number one", no fake numbers, ratings or reviews, no mention of competitors.
4. Vary phrasing. Do not use one template for every tool. Different openings, different FAQ questions. Google treats near-duplicate pages as thin content.
5. Plain, warm, concrete voice. Short sentences. Spell out jargon once.
6. UK/US spelling: use US spelling.

## Check your work
From `apps/web`: `pnpm vitest run src/lib/seo/seo.test.ts` (about 2 seconds). Other agents fill other slices at the same time, so ignore failures about ids that are not yours; every failure that names one of your ids or your slice must be fixed. Also run `pnpm exec tsc --noEmit 2>&1 | grep tools-s<NN>` and make sure it prints nothing.

## Report (short)
Count written, any tool you could not describe accurately and why, anything odd you noticed in a tool's behaviour or name (bugs are valuable: list tool id and what looks wrong).
