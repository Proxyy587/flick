# SEO

Static export, so everything below is rendered to HTML at build time. Run the production build and grep `out/` to confirm (dev checks only).

## Where things live
- `apps/web/src/lib/seo/` copy and helpers: `tools-a.ts`, `tools-b.ts` (hand-written copy, the first tools), `tools-s01.ts` to `tools-s14.ts` (hand-written copy for the other tools, merged in `tools.ts`; `tools-auto.ts` is only a safety net), `landings-a.ts` to `landings-f.ts`, merged in `landings.ts` (keyword pages), `pages.ts` (home, static pages, categories), `site.ts` (routes, canonical rule, sitemap list), `meta.ts` (generateMetadata helper), `jsonld.ts`.
- `apps/web/src/components/seo-block.tsx`, `seo-json-ld.tsx`; styles in `src/styles/seo.css` (hidden when `html[data-host="desktop"]`).
- `app/sitemap.ts`, `app/robots.ts`, `app/manifest.ts`, `public/og.png` (Open Graph image, contains the product name as text: regenerate after a rename).
- Test: `lib/seo/seo.test.ts` (limits, uniqueness, related ids, sitemap coverage).

## Canonical rule
Keyword pages (`/<slug>/`) are self-canonical. `/tools/<id>/` canonicalises to the tool's `primary` keyword page when it has one, otherwise to itself, and `vercel.json` 301s it there. A keyword page named after a tool runs that tool. Only self-canonical, indexable URLs are in the sitemap.

After changing SEO copy run `pnpm --filter @flick/web gen:seo`: it rewrites `apps/web/vercel.json` (redirects) and `lib/seo/lastmod.json` (each sitemap page's last change). A test fails if either is stale. App-only screens (home, favorites, recent, settings, launcher, editor, dock) are `noindex`; a category with no tools would be `noindex`.

## Adding a page
Add copy to a `landings-*.ts` file (slug, tool id, optional `preset`, title <= 60, description <= 155, unique h1) or a tool entry in `tools-*.ts`. Run `pnpm --filter @flick/web test`. New registry tools fail the test until they get copy.

## Keyword pages and presets
pdf-to-jpg, pdf-to-png, pdf-to-text, jpg-to-png, png-to-jpg, webp-to-jpg, webp-to-png, jpg-to-webp, png-to-webp, compress-image, resize-image, crop-image, rotate-image, flip-image, remove-exif-data, merge-pdf, split-pdf, rotate-pdf, extract-pdf-pages, reorder-pdf-pages, remove-pdf-metadata, json-formatter, json-minifier, json-validator, jwt-decoder, base64-encode, base64-decode, uuid-generator, sha256-generator, password-generator, csv-to-json, json-to-csv, yaml-to-json, json-to-yaml, unix-timestamp-converter, diff-checker, regex-tester, word-counter, pdf-editor (runs the real PDF editor).

Presets reach the tool through the optional `preset`, `heading` and `blurb` props added to `ToolView`.

### PDF job pages (`landings-d.ts`)
compress-pdf, jpg-to-pdf, protect-pdf, unlock-pdf, watermark-pdf, add-page-numbers-to-pdf, crop-pdf, sign-pdf, html-to-pdf, word-to-pdf, powerpoint-to-pdf, repair-pdf, compare-pdf, redact-pdf. Word and PowerPoint to PDF are text-only and the copy says so. Growth direction and the long-tail tool backlog live in `docs/GROWTH.md`.

### Pages for the full tools (`landings-c.ts`, tool copy in `tools-s16.ts`)
image-to-text, ocr-online, pdf-ocr, hindi-ocr; remove-background, transparent-background-maker, remove-bg-free; screen-recorder, record-screen-and-webcam; resume-builder, cv-maker, ats-resume-builder; invoice-generator, gst-invoice-generator, invoice-template, freelance-invoice-generator; flashcard-maker, quiz-maker, quizlet-alternative, spaced-repetition-flashcards. Studios receive `heading` and `blurb` from the keyword page, so each page has its own h1.

## Skipped (not supported by the tools today)
heic-to-jpg (no HEIC decoding), compress-png (output would be WebP or JPEG, not PNG), mp3 (the browser cannot encode MP3).

PDF to Word is a tool now (`/tools/pdf-to-word/`, text only, no pictures, tables or exact layout). It has no separate keyword page because the tool page already targets that search.

## Environment
The bare domain redirects to www (set in Vercel), so www is the one address. If that is ever switched, change `lib/brand.ts` with it: a canonical must never point at a redirect.

The real origin is `https://www.useflick.site` (default in `lib/brand.ts`). Canonicals, sitemap, robots, `llms.txt` and Open Graph URLs all derive from it; set `NEXT_PUBLIC_SITE_URL` only to override it (for example a preview deploy).

## Technical set (all generated at build time)
- Per page: unique title and description, canonical, Open Graph and Twitter cards, and JSON-LD: BreadcrumbList, SoftwareApplication, HowTo, FAQPage (tools); ItemList (categories); WebSite with SearchAction and Organization (home).
- `sitemap.xml` with priorities, `robots.txt`, `llms.txt` (for AI crawlers), `.well-known/security.txt`, a real 404 page, and `public/_headers` (long cache for hashed assets, security headers).
- Most-used tools are ordered first (`lib/popular.ts`), so the pages people search for most are the easiest to reach and the most linked internally. Every tool page links to related tools.

## Launch checklist (needs the owner)
1. The domain is `https://www.useflick.site`. Point DNS at the host and make sure the production build does not override `NEXT_PUBLIC_SITE_URL`.
2. Add the site to Google Search Console and Bing Webmaster Tools. Set `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` and `NEXT_PUBLIC_BING_SITE_VERIFICATION` to the tokens they give, rebuild, then submit `/sitemap.xml`.
3. Optionally ping IndexNow (Bing, Yandex) after each deploy.
4. Regenerate `public/og.png` if the name changes. Watch Search Console for "Duplicate" or "Crawled, not indexed" and adjust the copy for the pages it names.
No one can promise a ranking; this removes every technical obstacle and gives each tool its own page that answers the search.
