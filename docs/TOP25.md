# Top 25 per category: the "paid app" plan

Source: the ~700-tool Mac toolbox list the owner pasted (2026-12-21), compared with Flick's 550+ tools. Flick already has most of the list by name. The work is therefore **depth**, not breadth: each tool below must reach the bar of the paid app it replaces, then we add the gaps.

Legend: ✅ exists, raise to the bar · ➕ missing, build · ⚠ needs a heavy dependency (decision needed) · tranche = build order (1 shipped, 2 next, 3 later).

## The bar: what "feels like a paid app" means here
A tool is **done** only when all of these are true:
1. **First click works.** An example fills in, the default options give a good result, and the result is shown before any setting is touched.
2. **Honest and exact.** Output is checked against a known answer (tests). Limits are said in plain words on the page ("text stays selectable", "format check only, not proof").
3. **Every state designed.** Empty, working (progress + cancel), error (what went wrong, what to do), partial (some files failed), huge input, offline.
4. **Fast on real files.** Runs in a Worker where possible, streams big files, never freezes the page. Budget in `docs/PERFORMANCE.md`.
5. **Private by construction.** Local only; if anything touches the network the page says so.
6. **Output you can use.** Copy, save, save beside the original (desktop), batch where the paid app batches, sensible file names.
7. **Keyboard and accessibility.** Full keyboard path, axe clean, contrast checked.
8. **Taste.** Tokens only, one primary action, calm (see `quiet-ui-taste`). No pixel clutter outside the brand spots.
9. **Findable.** SEO page copy, keyword landing pages, in ⌘K, in workflows.

Per-tool upgrade checklist = the nine points above; track it in the table's "Gap to bar" column when a tool is picked up.

## What NOT to add (and why)
| Pasted tool group | Decision | Reason |
|---|---|---|
| Battery health, disk speed, eject disks, keep awake, DNS flush, display control, dead-pixel test, clean keyboard, hidden settings, login items, uninstall app | **Skip on web. Maybe a small desktop-only "Mac" tray set later** | Need OS access the Tauri shell may give, but they are not file tools and dilute the brand. |
| Download Video / YouTube, Instagram, X, LinkedIn, TikTok downloaders and "to Audio/Text" | **Skip** | Needs a server and yt-dlp, breaks site terms, and Flick's promise is "nothing leaves your device". |
| AI dubbing, vocal/stem split, isolate voice, remove music (LALAL, ElevenLabs keys) | **Skip** | Paid third-party APIs; uploads audio. Contradicts the privacy promise. |
| Ask a PDF / Ask a Document with an LLM key | **Skip for now** | Same. A local keyword "find the passage" tool is fine (tranche 3). |
| Record Screen, Scrolling Screenshot, Colour Picker from screen | **Screen recorder exists. Picker via the EyeDropper API only** | Browsers cannot scroll other windows. |
| Subtitle generation, Transcribe, Podcast transcript, Auto subtitles | **⚠ Decide: Whisper-in-WASM (~75 MB model, same hosting pattern as OCR)** | Real value, real size. Needs the owner's yes on hosting weight. |
| Translate | **⚠ Skip until a local model is affordable** | Browser Translator API is Chrome-only. |
| Convert HEIC, MP4/MOV/MKV/WebM, MP3/FLAC/Opus, AVIF encode | **⚠ Decide: ffmpeg.wasm (GPL, ~30 MB) vs LGPL custom build** | The single biggest unlock for media: ~40 pasted tools become options of one converter. Licence review first. |
| "Fix app is damaged", Wi-Fi password, Clipboard history | **Skip** | System tools, not Flick's job. |

## Tranche 3 (shipped, 7 tools, 23 unit tests, 4 checked in a real browser)
Compress PDF to size, Auto-redact PII, Find duplicate images, Crop to square / story / 4:5 / 16:9.
Finding: **OCR of scanned PDFs already existed** (Image to Text opens PDFs, 26 languages, builds a searchable PDF), so no new tool was built. Only the stale "Flick does not have OCR" error was fixed.
`e2e/tranche3.spec.ts` is written but NOT run: Playwright's Chromium is not installed here. The same flows were checked by hand in the built-in browser on a fresh build.

## Tranche 2 (shipped, 15 tools, 38 tests)
Split PDF by size / at a word, Remove blank pages, CSV to Excel, Excel to CSV, Password strength, Tints and shades, Age in days, Birthday countdown, Leap year, Zodiac, BMR, Ideal weight, Due date, Download time.
Built in tranche 3 (below): Compress PDF to size, OCR a scanned PDF, Auto-redact PII (need the PDF rewrite and OCR wiring done properly, not rushed), Find duplicate images and crop presets (browser canvas, need Playwright checks).

## Tranche 1 (shipped on `feat/tranche-1`, 10 tools, 23 tests)
Subtitle Converter, Resync Subtitles, JSON to Go / Python / Swift / Kotlin, Open Graph Tag Generator, Meta Tag Generator, Robots.txt Generator, Privacy Risk Scanner (text and PDF; Aadhaar by Verhoeff, PAN, cards by Luhn, GSTIN, IFSC, email, phone; masked in the report).

---

## PDF (58 today). Top 25
Ranked by search demand and by how far the paid app (Acrobat, Sejda, iLovePDF, PDF Expert) leads.
1. ✅ Merge PDFs: bookmarks kept, drag-reorder, page thumbnails
2. ✅ Compress PDF: add **Compress to size** (target KB/MB) and presets Low/Recommended/Extreme with a before/after size
3. ✅ Split PDF: add split by **size**, by **word**, by **bookmark** (➕ tranche 2)
4. ✅ PDF Editor: real font-preserving text edit is the known gap
5. ✅ PDF to Images/JPG/PNG: resolution picker, ZIP out
6. ✅ Images to PDF: page size, margins, order (in Images)
7. ✅ Rotate · 8. ✅ Delete pages · 9. ✅ Extract pages · 10. ✅ Organize pages (thumbnail drag)
11. ✅ Protect PDF · 12. ✅ Unlock PDF (qpdf): AES-256, permissions
13. ✅ Sign PDF: draw/type/upload, place, date
14. ✅ Watermark · 15. ✅ Page numbers · 16. ✅ Headers/footers/Bates
17. ✅ Redact PDF (real removal) + ➕ **Auto-redact PII** (reuse the Privacy Scanner patterns, tranche 2)
18. ✅ Compare PDFs: side-by-side highlight
19. ➕ **OCR a scanned PDF / Make searchable**: OCR engine exists; wire it to PDFs (tranche 2, high value)
20. ➕ **PDF to Word / Excel / PowerPoint** (text-based, honest about layout): tranche 2
21. ✅ Word/PowerPoint/HTML/Markdown/Text to PDF; ➕ Excel, CSV, RTF, EPUB to PDF
22. ➕ Scan document: camera/photos to straightened PDF (tranche 3)
23. ➕ Invert colours · PDF to grayscale (render pages, tranche 2)
24. ✅ Flatten forms; ➕ **Fill PDF form** as its own simple page over the editor
25. ➕ Remove blank pages (the pasted list has it, Flick does not)

## Images (90 today). Top 25
1. ✅ Image Compressor: add **exact-size target** is there; add "smallest with identical pixels" mode
2. ✅ Resize: presets, percent, longest edge
3. ✅ Convert: add **HEIC in** ⚠ (libheif-wasm ~1.5 MB, LGPL) and AVIF/TIFF/BMP/GIF out
4. ✅ Background Remover: add hair-edge refine and bulk
5. ✅ Crop: add **square / 9:16 / 4:5 presets** (one-click, tranche 2)
6. ✅ Rotate/Flip · 7. ✅ Add border/padding (➕ padding to square)
8. ✅ Photo Editor: brightness, contrast, saturation, sharpness, curves later
9. ✅ Screenshot Studio (Beautify): backgrounds, shadows, frames: the strongest brand moment
10. ✅ Blur & Redact: ➕ **auto face blur** (browser FaceDetector or a small model)
11. ✅ Remove metadata · 12. ✅ EXIF Viewer
13. ✅ Image to Text (OCR)
14. ✅ Favicon / App icon generator
15. ✅ Watermark · 16. ✅ Add text/caption · 17. ✅ Meme maker
18. ✅ Images to GIF / GIF maker
19. ✅ Passport photo · 20. ✅ Compress to exact KB
21. ➕ **Find duplicate images** (perceptual hash, group, keep best), tranche 2
22. ➕ **Is this safe to share?** (EXIF + OCR + PII scan in one verdict), tranche 2, built on the Privacy Scanner
23. ➕ **Annotate screenshot** (box, arrow, text); partly in Screenshot Studio
24. ➕ Rename by date (needs desktop file access; desktop only)
25. ✅ Filters pack (grayscale, sepia, invert, posterize, vignette, emboss, sketch): make it one "Effects" page with live preview instead of 12 pages

## Media (36 today). Top 25
Blocked mostly on the ffmpeg decision above.
1. ✅ Video compress (**target size** next) · 2. ✅ Trim · 3. ➕ **Convert to MP4 / MOV / MKV / WebM** ⚠ · 4. ➕ MOV to MP4 (the iPhone case) ⚠
5. ✅ Extract audio · 6. ➕ Convert to MP3/M4A/FLAC/Opus/WAV/AIFF ⚠ (WAV exists)
7. ✅ Video to GIF · 8. ➕ GIF to MP4 · 9. ✅ Resize (720p/1080p presets) · 10. ✅ Crop
11. ✅ Speed · 12. ✅ Rotate/flip · 13. ✅ Mute · 14. ➕ Join videos ⚠ · 15. ➕ Split video ⚠
16. ✅ Audio trim/fade/normalise/silence · 17. ➕ Join/Split audio
18. ✅ Frame extractor/thumbnails · 19. ➕ Contact sheet of video
20. ➕ **Burn-in subtitles** ⚠ · 21. ✅ **Subtitle converter/resync (shipped)**
22. ✅ Screen recorder · 23. ➕ iPhone ringtone (M4R) ⚠
24. ➕ Loop / Boomerang / Reverse video
25. ➕ Whisper transcription ⚠

## Developer (77 today). Top 25
1. ✅ JSON formatter · 2. ✅ Base64 · 3. ✅ URL encode · 4. ✅ JWT decode (+ generator) · 5. ✅ Regex tester (add explain)
6. ✅ Timestamp · 7. ✅ UUID/Nano ID · 8. ✅ Hash · 9. ✅ Diff (add side-by-side + word diff) · 10. ✅ Cron explainer (add next-run list)
11. ✅ cURL converter · 12. ✅ SQL/HTML/CSS/XML formatters · 13. ➕ **JavaScript minifier/formatter** (needs a real parser; ⚠ small dep)
14. ✅ **JSON to Go/Python/Swift/Kotlin (shipped)** · 15. ✅ JSON to TypeScript
16. ✅ **OG, Meta, Robots generators (shipped)** · 17. ➕ .htaccess/.env formatter
18. ✅ Subnet/CIDR · 19. ✅ chmod · 20. ✅ Gitignore · 21. ✅ Conventional commit · 22. ✅ SemVer
23. ✅ Code to Image (the polish target: Carbon-grade themes and fonts)
24. ➕ HTML/CSS/JS playground (sandboxed iframe)
25. ✅ Hex viewer · ASCII table · Unicode inspector

## Data (37). Top 25
CSV Studio and JSON Studio are the hero tools; everything else should open *inside* them.
1. ✅ CSV Studio · 2. ✅ JSON Studio · 3-4. ✅ CSV↔JSON · 5. ✅ CSV cleaner · 6. ✅ Dedupe · 7. ✅ Missing values · 8. ✅ Analyzer
9. ✅ Sort/filter · 10. ✅ Split/merge columns · 11. ✅ Delimiter · 12. ✅ Validator · 13. ✅ JSON validator/viewer/diff/schema
14. ✅ JSONPath · 15. ✅ Flatten/unflatten · 16. ✅ YAML↔JSON · 17. ✅ CSV/JSON to SQL · 18. ✅ Mock data
19. ✅ Charts · 20. ✅ Statistics · 21. ➕ **Excel (.xlsx) ↔ CSV** (zip + XML, no dep) · 22. ➕ XML ↔ JSON · 23. ➕ Pivot/group-by
24. ➕ Join two CSVs (VLOOKUP) · 25. ➕ Regex column extract

## Text (66). Top 25
1. ✅ Word counter (platform limits) · 2. ✅ Case converter · 3. ✅ Find/replace (regex) · 4. ✅ Sort/dedupe/clean lines · 5. ✅ Slug
6. ✅ Markdown editor + preview · 7. ✅ Markdown ↔ HTML · 8. ✅ Lorem ipsum · 9. ✅ Diff · 10. ✅ Fancy text (➕ gothic, monospace, wide, underline)
11. ✅ Extractors (email, URL, phone, hashtag) · 12. ✅ Text analyzer/readability · 13. ✅ Remove line breaks · 14. ✅ Text cleaner (Word/PDF paste)
15. ➕ Summarize (extractive, local) · 16. ➕ Text to speech (Web Speech, play only; saving needs desktop) · 17. ➕ Remove accents · 18. ➕ Text to handwriting (image)
19-25. ✅ Word frequency, keyword density, palindrome, repeater, reverse, trim, number lines

## Design (40). Top 25
1. ✅ Colour converter/picker (EyeDropper) · 2. ✅ Palette · 3. ✅ Gradient · 4. ✅ Mesh gradient · 5. ✅ Shadow · 6. ✅ Contrast checker
7. ✅ Glass/Neumorphism/Neo-brutalism · 8. ✅ Border radius · 9. ✅ Type scale · 10. ✅ Font pairing · 11. ✅ clamp()
12. ✅ SVG optimize/view/inspect · 13. ✅ Mockups · 14. ✅ Patterns/noise · 15. ✅ Blob · 16. ✅ px/rem · 17. ✅ Spacing · 18. ✅ Golden ratio
19. ➕ Tints/shades (CSS variables) · 20. ➕ Complementary/triadic finder · 21. ➕ Tailwind colour mapper · 22. ➕ SVG to React/JSX · 23. ➕ Button/UI states preview
24. ➕ Colour-blind palette check (exists for images) · 25. ➕ Image placeholder (exists in images)

## Utilities (75). Top 25
1. ✅ Unit converter (the "5 ft in cm" parser is the hero) · 2. ✅ Percentage · 3. ✅ Scientific calc · 4. ✅ Loan/EMI/Mortgage · 5. ✅ SIP/CAGR/compound
6. ✅ Age/date diff/countdown · 7. ✅ Time zone/world clock · 8. ✅ QR (add logo + dots styles) · 9. ✅ Barcode · 10. ✅ BMI/TDEE
11. ✅ GST/VAT/discount/tip/split · 12. ✅ Random picker/dice · 13. ➕ Birthday countdown, age in days, leap year, zodiac · 14. ➕ Due date, BMR, ideal weight
15. ✅ Roman/number to words · 16. ✅ Working days · 17. ➕ Download time · 18. ➕ Read a QR from an image (pairs with Images) · 19. ➕ Stopwatch/timer/pomodoro
20-25. ✅ Fractions, quadratic, primes, GCD, log, factorial

## Business (30). Top 25
1. ✅ Invoice (GST) studio · 2. ✅ Receipt · 3. ✅ Quote · 4. ✅ Proforma · 5. ✅ Credit note · 6. ✅ PO · 7. ✅ Timesheet to invoice · 8. ✅ Packing slip · 9. ✅ Expense report
10. ✅ Resume builder (add photo + two templates) · 11. ➕ **POS/thermal bill** (80 mm) · 12. ✅ Margin/markup/break-even · 13. ✅ ROI/ROAS/CTR/CPM/CPC
14. ✅ PAN/GSTIN/Aadhaar validators · 15. ✅ HRA · 16. ➕ GST filing prep (split under portal limit; build on Compress + Split by size)
17. ➕ Salary slip · 18. ➕ Rent receipt (HRA proof, huge India demand) · 19. ➕ Offer/experience letter templates · 20. ➕ Business card maker
21. ➕ Cheque/amount in words (✅ in utilities) · 22. ➕ TDS/income-tax regime calculator · 23. ➕ Late fee/interest calculator · 24. ➕ Stamp duty basics (state tables are risky, UNVERIFIED) · 25. ➕ Invoice numbering helper

## Social (17). Top 25
1. ✅ Social image maker/resizer (all presets) · 2. ✅ Character counters · 3. ✅ Hashtag formatter · 4. ✅ Thread splitter · 5. ✅ Line-break formatter
6. ✅ OG image maker · 7. ✅ YouTube thumbnail · 8. ✅ Profile picture · 9. ✅ Banner presets · 10. ➕ Carousel maker (split image into slides)
11. ➕ Caption + hashtag counter per platform · 12. ➕ Fancy bio text · 13. ➕ Safe-zone overlay for Reels/Stories · 14. ➕ Emoji picker/meaning
15. ➕ Best time to post (needs data: skip) · 16. ➕ UTM builder (✅ in developer) · 17. ➕ Link-in-bio page generator · 18-25. ➕ per-platform previews (LinkedIn, X, IG card mock-ups)

## Security (20). Top 25
1. ✅ Password generator · 2. ➕ **Password strength checker** (zxcvbn-style, local) · 3. ✅ Passphrase · 4. ✅ Hash · 5. ✅ Encrypt/Decrypt text and file
6. ✅ TOTP · 7. ✅ Key pairs (RSA, SSH) · 8. ✅ EXIF viewer/remover · 9. ✅ Token inspector · 10. ✅ PIN/API key/random
11. ✅ **Privacy Risk Scanner (shipped)** · 12. ➕ Auto-redact PII (tranche 2) · 13. ➕ Redaction checker (find hidden text under black boxes)
14. ➕ Breach check (k-anonymity API: ⚠ network, label clearly) · 15. ➕ HMAC · 16. ➕ Bcrypt/argon2 hash · 17. ➕ Secure note link (fragment-encrypted)
18. ➕ File shredder note (impossible on SSD: do not ship) · 19. ➕ Metadata scrub for Office docs · 20-25. ➕ CSP builder, JWT verify, SSH fingerprint, TLS cert decoder, hash identifier, checksum verify

## Files (11). Top 25
Smallest category, biggest desktop upside because the desktop app can touch real folders.
1. ✅ ZIP create/extract/browse · 2. ✅ Checksum · 3. ✅ Duplicate finder · 4. ✅ Batch rename (➕ rename images by EXIF date) · 5. ✅ File inspector/type detect
6. ✅ File compare · 7. ✅ Folder overview/size analyzer · 8. ✅ Hex viewer · 9. ➕ Large-file finder · 10. ➕ Empty-item finder
11. ➕ Organize Downloads (plan first, desktop) · 12. ➕ 7z/tar/gz/rar extract (fflate covers gz/zip/tar) · 13. ➕ Split/join big file · 14. ➕ File encryption (✅ in security)
15-25. ➕ Quick Look, reveal in Finder, spec check ("will WhatsApp take this?"), chain tools (✅ Workflows), saved searches, clean-up rules, unzip each, PDF to ZIP, file touch/date set, line-ending converter, BOM remover.

---

## Build order
- **Tranche 1 (done):** 10 tools above.
- **Tranche 2 (next, no new dependency):** Split PDF by size/word/bookmark · Compress PDF to size · OCR scanned PDF + Make searchable (OCR engine exists) · Auto-redact PII · Remove blank pages · PDF invert/grayscale · Crop to square/story presets · Find duplicate images · Is this safe to share · Password strength · Rent receipt · POS bill · Excel ↔ CSV · Tints/shades · Date/health calculators.
- **Tranche 3 (needs an owner decision):** ffmpeg.wasm for converters and join/split/burn-in; HEIC; Whisper; face blur model; scan-to-PDF camera flow.

## Questions for the owner
1. ffmpeg.wasm (LGPL custom build, ~30 MB, loaded on demand like OCR): yes or no? It unlocks ~40 pasted media tools.
2. HEIC in (libheif-wasm, ~1.5 MB): yes or no?
3. Whisper-tiny/base in the browser (75 MB) for subtitles and transcripts: yes or no?
4. Do we keep the "Mac-only utilities" out of Flick for good, or add a small desktop-only "Mac" group later?
