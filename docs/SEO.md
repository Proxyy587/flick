# SEO

Static export, so everything below is rendered to HTML at build time. Run the production build and grep `out/` to confirm (dev checks only).

## Where things live
- `apps/web/src/lib/seo/` copy and helpers: `tools-a.ts`, `tools-b.ts` (per-tool copy, all registry tools), `landings-a.ts`, `landings-b.ts`, `landings.ts` (keyword pages and the /pdf-editor/ hub), `pages.ts` (home, static pages, categories), `site.ts` (routes, canonical rule, sitemap list), `meta.ts` (generateMetadata helper), `jsonld.ts`.
- `apps/web/src/components/seo-block.tsx`, `seo-json-ld.tsx`; styles in `src/styles/seo.css` (hidden when `html[data-host="desktop"]`).
- `app/sitemap.ts`, `app/robots.ts`, `app/manifest.ts`, `public/og.png` (Open Graph image, contains the product name as text: regenerate after a rename).
- Test: `lib/seo/seo.test.ts` (limits, uniqueness, related ids, sitemap coverage).

## Canonical rule
Keyword pages (`/<slug>/`) are self-canonical. `/tools/<id>/` canonicalises to the tool's `primary` keyword page when it has one, otherwise to itself. Only self-canonical, indexable URLs are in the sitemap. App-only screens (home, favorites, recent, settings, launcher, editor, dock) are `noindex`; empty categories (media, business) are `noindex` and not in the sitemap.

## Adding a page
Add copy to a `landings-*.ts` file (slug, tool id, optional `preset`, title <= 60, description <= 155, unique h1) or a tool entry in `tools-*.ts`. Run `pnpm --filter @gizmobit/web test`. New registry tools fail the test until they get copy.

## Keyword pages and presets
pdf-to-jpg, pdf-to-png, pdf-to-text, jpg-to-png, png-to-jpg, webp-to-jpg, webp-to-png, jpg-to-webp, png-to-webp, compress-image, resize-image, crop-image, rotate-image, flip-image, remove-exif-data, merge-pdf, split-pdf, rotate-pdf, extract-pdf-pages, reorder-pdf-pages, remove-pdf-metadata, json-formatter, json-minifier, json-validator, jwt-decoder, base64-encode, base64-decode, uuid-generator, sha256-generator, password-generator, csv-to-json, json-to-csv, yaml-to-json, json-to-yaml, unix-timestamp-converter, diff-checker, regex-tester, word-counter, pdf-editor (hub, no single tool).

Presets reach the tool through the optional `preset`, `heading` and `blurb` props added to `ToolView`.

## Skipped (not supported by the tools today)
heic-to-jpg (no HEIC decoding), compress-pdf (no PDF compression), compress-png (output would be WebP or JPEG, not PNG), pdf-to-word, ocr, image-to-pdf, a true PDF text/image editor (pdf-editor is an honest page organiser hub), mp3/mp4 tools (media category is empty).

## Environment
Set `NEXT_PUBLIC_SITE_URL` at deploy time so canonicals, sitemap and Open Graph URLs use the real origin.
