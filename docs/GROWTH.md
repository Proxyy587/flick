# Growth plan and tool backlog

Updated 2026-12-18. Decision from the owner: **two channels, two kinds of tools.**

## Strategy
| Channel | What we lead with | Why |
|---|---|---|
| **Google search** | Small, specific, long-tail tools (avif to png, hex viewer, macOS window frame, exif remover, ...) | Big head terms ("pdf to jpg", "merge pdf") are owned by ilovepdf, smallpdf, Adobe. A page for a niche job can reach the top 3 within weeks, and the people searching convert. Early analytics agree: the first real visitors landed on `/tools/macos-window-frame/`, `/tools/hex-viewer/`, `/tools/avif-to-png/`, not on head terms. |
| **Twitter / X** | Famous tools (PDF suite, Image to Text, Background Remover, Screen Recorder, Resume Builder) | Familiar names are easy to explain in one post, and demo clips of drag and drop, "no upload" and speed travel well. |

We keep building **many more small tools**. Not all now; this is the standing direction. A tool counts only when it works and has tests (see `STATE.md`).

## Rules for a long-tail tool page
1. One job, one page, one h1 that is the exact search phrase ("AVIF to PNG converter").
2. Works with no setup in under 10 seconds: drop, result, save. Has an example (`Try an example`).
3. Honest copy about limits. Own keyword page in `apps/web/src/lib/seo/landings-*.ts` (see `docs/SEO.md`).
4. Internal links to 3 to 5 related tools; add to `lib/popular.ts` only if it is a head term.
5. After deploy: submit sitemap, watch Search Console for impressions, then improve the title for pages with impressions but no clicks.

## Done 2026-12-18
- Renamed Gizmobit to Flick everywhere in code and docs (see "Rename notes").
- 13 new keyword pages for tools that already worked but had no landing page: compress pdf, jpg to pdf, protect pdf, unlock pdf, watermark pdf, add page numbers to pdf, crop pdf, sign pdf, html to pdf, word to pdf, powerpoint to pdf, repair pdf, compare pdf, redact pdf.

## Done 2026-12-18 (second pass): long-tail tools
10 new tools (`packages/tools/src/more/longtail*.ts`, tested) and 13 keyword pages (`landings-e.ts`): Remove Line Breaks, Reverse Text, Text Repeater, PAN Validator (format only), GSTIN Validator (real check character), Card Number Validator (Luhn, masked output), GST Calculator India (CGST/SGST/IGST), HRA Exemption Calculator (old regime), Compress Image to KB (pages for 20, 50, 100 KB), Passport Photo Resizer (mm at DPI, optional KB cap that never changes the size in mm).

## Backlog: famous PDF tools we do not have yet (from the ilovepdf list)
Higher priority first. "Honest" means we only ship it when output is correct, not a text-only approximation.
- PDF to Word (DOCX), PDF to PowerPoint, PDF to Excel (hard; layout recovery. Start with text and tables.)
- Excel to PDF
- Scan to PDF (camera capture on mobile, then images to PDF with deskew)
- OCR PDF is covered by Image to Text (searchable PDF); add a PDF-first entry page
- PDF/A conversion
- PDF forms: detect fields, create fillable PDFs, fill (editor has partial support)
- PDF to Markdown (good fit for the LLM crowd on Twitter)
- Translate PDF, AI Summarizer (need a model; would break "no upload", so only as an opt-in)
- Workflows exist (T-06); add one-click presets such as "Scan, OCR, compress"
- Image watermark for PDFs (text watermark exists)

## Backlog: long-tail tool ideas (Google)
Image formats: heic to jpg (needs a decoder), avif to jpg, bmp to png, gif to png, tiff to jpg, svg to jpg, ico to png, png to ico, jpg to svg trace.
Mockups and design: macOS window frame (exists), browser mockup frame, iPhone mockup, social card maker, round corners, add border, add noise, duotone, pixelate, blur faces.
Developer: hex viewer (exists), hex to text, binary to text, ascii table, html entities, url slug, user agent parser, mime type lookup, http status codes, cron explainer, semver compare, timestamp diff, jsonpath tester, xml formatter, toml to json, ini to json, ndjson to json, sql to csv, env to json.
Text: remove line breaks, text to speech clipping, reading time, repeat text, reverse text, text to binary, morse code, roman numerals, number to words (Indian format), whitespace remover.
Files: file hash compare, zip size estimator, rename files in bulk, split big file, join split files, csv splitter, csv merger, csv deduplicate, excel column letter converter.
Audio/video: mp3 trimmer (needs encoder), video to mp3, mute video, video speed changer, extract audio, gif speed changer, gif to mp4.
India-focused (low competition, high intent): IFSC lookup (needs data), signature resize to KB (preset of the KB tool), exam-form photo presets (verify each exam's rules before naming one), rent receipt generator, salary slip generator, TDS calculator, PF calculator, GST invoice number checker. Built already: GST, HRA, PAN, GSTIN, passport photo, compress to KB, EMI, SIP, number to words. The "compress to X KB" and "photo size for exam form" searches are huge and mostly served by spammy sites.

## Twitter plan (low effort, repeatable)
- Post a 10 to 15 second screen recording per famous tool, same format: drop a file, result, "no upload". One a day for two weeks.
- Pin a thread: "I built a free, private alternative to ilovepdf. Every tool runs in your browser."
- Reply helpfully to people complaining about upload limits, watermarks and paywalls on PDF tools.
- Product Hunt badge is already in the footer; schedule a launch once the PDF set above is stronger.
- Do not claim features we do not have (Word to PDF is text only; say so).

## Rename notes (Gizmobit to Flick)
Changed: package scope `@gizmobit/*` to `@flick/*`, root package name, all docs and UI text, workflow export format `flick-workflow` (files exported as `gizmobit-workflow` still import).
Deliberately **not** changed, because changing them would break installed apps or auto-update: Tauri bundle identifier `dev.gizmobit.app`, Rust crate and binary name (`gizmobit`), `gizmobit://` deep link scheme, `GIZMOBIT_*` environment variables, Windows context-menu registry keys. Rename these together in a separate release with a migration if wanted.
Still needs the owner: regenerate `public/og.png` only if the visible name changes (it already says Flick), rename the local folder if wanted.
