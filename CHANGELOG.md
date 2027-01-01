# Changelog
## 0.1.6
- Shift-drag wheel: the app now reads the pointer and the release itself, so you can pick a move while dragging (macOS).
- Drop style: solid disc with a liquid highlight that follows the pointer.
- Moves with choices (Convert) float them beside the slice; drop on one to pick the format.
- Wheel size slider; themes and wheel look sync live across windows.

## 0.1.5
- Shift-drag wheel: the desktop host now tells the wheel what is being dragged the moment it appears, so it opens as a full wheel you can drop on (before, it waited for an OS event that never came for a drag already in progress).
- The shortcut does nothing when no file is selected (no empty wheel).
- Wheel is smaller; Drop style has a liquid blob that follows the pointer; Ring highlight is a soft tinted slice.
- Settings > Wheel redesigned: live preview, style/material/tone/colour, and moves reorder by drag and drop (Alt+arrows for the keyboard).
- Releases publish only after every platform is uploaded, so installed apps never see a half-built `latest.json`.

## [Unreleased]
- **Licence**: Flick is now under its own no-copy licence (`LICENSE.md`, PolyForm Strict 1.0.0 plus our terms). Using it stays free, at home and at work. Copies given out earlier keep the MIT License.
- **Search engines**: canonicals, the sitemap, `robots.txt` and structured data use `https://www.useflick.site`, the address the site is really served from. Before, every page named an address that redirects.
- **Simpler pages**: a file page has one clear **Choose files** button, the sidebar lost its counts and loud boxes, questions under a tool fold, and the steps come first.
- **Home page**: the demo sits on a Mac screen, and the wheel plays by itself when you reach it: it opens on a photo, makes it smaller, then opens on a PDF. Touch it and it is yours.
- **Resume Builder**: starts empty beside a marked example, shows one step at a time with **Next**, and keeps backups and the example under **More**.
- Home: after you drop a file, a search bar asks what you want to do with it. It understands plain requests like "make it smaller", only offers tools that open that file, and keeps the file when you pick one. The long list shows only if you ask for it.
- Loan Calculator: the Balance column is in view again.

### Every tool is easier
- **All 636 tools were gone through.** 623 have a new page made for their kind of job, and the 13 with their own editor were tidied. The button names the task, the answer or preview changes as you type, rare settings are under **More settings**, and nothing says "Run" any more.
- **Pictures, PDFs, CSS and web pages show the result large**, with the settings beside it. Draw a box to crop or hide something, press pages to choose them, drag them into order, drag two handles to trim.
- **Calculators** show the answer in large type with the working under it. **Bills and letters** start empty beside a marked sample. **Checkers** give the verdict first. **Reference lists** are searchable cards.
- **Try an example** works almost everywhere, also for video, Excel and Word tools. The samples are made on your device.
- Countdowns, the world clock and 2FA codes tick by themselves. Switching between kg and lb, or cm and inches, converts what you typed.
- Passwords and secret keys are hidden while you type, with **Show**.
- Joined pictures can be put in order. A ZIP of pictures shows the pictures. Long threads can be copied one post at a time. Shuffle and filler text have **Try another**.
- **Background Remover**: drop a photo and it starts. Before a large model is downloaded it says how big it is and lets you choose. **Fix the edges** opens the brush.
- **Feedback**: a clear button in the sidebar, and in the top bar on phones. After a result you can say it did not work, and an error can be reported with the tool filled in. File names and typed text are left out, and you see what is sent.
- **Coffee** has a quiet, fixed place in the sidebar. It no longer opens by itself.
- Guides on every page follow the page: the steps are written from the same labels and buttons.

### Fixed on the way
- **PDF to Images and every other tool that draws PDF pages could turn text into the wrong letters or leave lines out** when the PDF carries its own fonts, as most do. The same fault garbled previews.
- Password Strength Checker called a password "Fair" that falls in seconds. The verdict now follows the time, and the advice answers the problems found.
- Social pictures no longer cut a word in two when it does not fit; the text gets smaller.
- JSON to Kotlin with Gson now imports the type it uses for unknown values.
- Letter and emoji favicons use the chosen font in the SVG icon too.
- Compare tools accept two files, or a second file after the first.
- Merge PDF, Resume and Invoice scrolled sideways on phones. Previews of short PDFs said "Preview unavailable".
- Notes that tools gave along with a picture or key were not shown: skipped files, "may look soft", the public half of an SSH key.
- JSON to Go, Python, Swift, Kotlin and XML name the line and the mistake when the JSON is broken.
- JSON errors say "There is an extra comma here" where that is the mistake. Two video errors told people to press a Run button.

### 0.2.2
The background remover, the feedback form and the audit fixes below.

### Background Remover
- Much better cut-outs with a new model (BiRefNet), and three modes: **Auto** picks for your computer, **Lite** is a 94 MB download, **Full** is 451 MB and keeps the most detail. The model is downloaded once from Hugging Face; pictures stay on your device.
- Uses the graphics card in Chrome, Edge and similar browsers. If a model cannot be downloaded or started, the next smaller one takes over.
- Hair and fur keep their soft edges, small subjects get a second, closer look, and **Clean edge colour** takes the old background's tint out of the edges.

### Feedback
- **Send feedback** from the sidebar, Settings, search (⌘K), or the top bar and footer of the website: say what broke or what you would like, add pictures, PDFs or text files, and leave an email if you want a reply. Pictures are made smaller and lose hidden data such as location. Nothing is sent until you press Send.

### Audit
- Privacy: removing PDF metadata now also clears what is stored on single pages and pictures. Share Safely covers card numbers written without spaces and American Express numbers.
- Security: on Windows and Linux, a web page's `gizmobit://` link can no longer start a move by itself.
- Safety: a double-click in Cleaner no longer also answers its "Yes, move" question. A late Wi-Fi password can no longer appear under another network's name.
- PDF redaction puts the box in the right place after letters such as "İ", and finds phrases with non-breaking spaces.
- Excel to PDF no longer cuts off very tall rows. One unreadable file no longer stops a whole batch in Waveform, Spectrogram or Color Extractor.
- GST rounds half-paisa amounts up. Time zones handle hours skipped by a clock change. IBAN Validator knows 13 more countries. List to lines keeps brackets inside items.
- Very long lines no longer freeze the email checks or the user agent inspector.
- Wheel: Enter runs a move once, Back answers to Enter, and errors that were hidden are shown. The voice recorder always releases the microphone.
- Pages for the 16 newest tools have their own guides and links from related tools. Pages that said Flick has no text recognition or no PDF to Word are corrected.

### 0.2.1
- macOS: the app bundle is now sealed, so a download is no longer reported as damaged.

### SEO
- One address per tool: `/tools/` duplicates of keyword pages redirect permanently. Ten converter pages now run the dedicated tool.
- Sitemap dates show when each page last changed, not when the site was built.

### The wheel for everything
- **Press the shortcut with nothing selected** and a wheel for your computer opens: windows, capture, clipboard, Finder, switches, this Mac, a file, or every tool. It shows only what works on that computer.
- Every file wheel has been regrouped: up to eight moves, small groups one level down, never more than nine slices. New wheels for video, audio and Office files. Start typing on any wheel to search its moves and all Flick tools.
- Three new looks: Dither (the new default), Drawer and Dial. A look you chose before stays.
- Settings > Wheel covers the new wheels, and each group can be opened to switch off single moves.
- Mac moves: window halves, thirds, centre and fill; copy path, open in Terminal, new file, desktop icons, hidden files; screenshot, copy text on screen, pick a colour; dark or light, keep awake, presentation, clean screen, eject disks, quit all apps; storage, cleaner, uninstall, battery, Wi-Fi password and QR, speed tests, and help with an app macOS calls damaged. Anything disruptive asks first, and removals go to the Trash.
- Clipboard history is off until you turn it on. It is kept in memory only and skips passwords.
- On-device transcription and translation, using what macOS provides.
- 16 new tools: Annotate Image, Share Safely, Scan to PDF, Burn In Subtitles, Read Aloud, Voice Recorder, Fit Video Under a Size, Clean Up Video Sound, Merge Videos, Clean Up Audio, Audio Compressor, Document to Text, Document Summarizer, PDF to Word, Office to PDF, ZIP with Password.
- All tools: the five collection cards are gone, so the page goes straight to the tools.
- Fixed: re-encoding a video could stay stuck near the end when its sound ran longer than its picture.
- Fixed: a `gizmobit://` link can no longer start Compress on anything but a picture.

#### 0.2.0: the wheel
- Put any tool on the wheel: Settings > Wheel > "Add any tool", or "Add to wheel" on a tool's page (desktop app). Up to nine moves per file type.
- Several files of one type get that type's wheel (three photos = image wheel); one-file tools now run once per file.
- All tools: five collections for common jobs.

### Wheel: drag and keys
- Dropping a dragged file on a move now runs that move. 13 moves (Extract, Reorder, Format, Sort and others) were missing from the desktop app's list and only reopened the wheel.
- Fixed: submenu choices vanishing as you moved to them, wrong pointer position with two displays of different density, Finder file-reference URLs losing the file's name, and drops on the empty wheel doing nothing. Releasing away from the wheel now cancels.
- New: pick the key to hold while dragging (Shift, Fn, Option, Control, Command), and tap a key pair (Fn+Shift on macOS) to open the wheel. Settings > Wheel.

### Tool review
- Privacy: removed pages could stay inside PDF output; PDF and image metadata removal left some data behind; .env masking could leak secrets.
- Many correctness, large-input and error-message fixes across image, PDF, developer, security, text, data, utility, business, design and media tools; long integers are no longer rounded.
- Tool pages: stale results are marked, cancel and paste are more reliable, text results can be downloaded, passwords are masked.
- SEO: fixed inaccurate auto-written copy on 86 pages, self-links and missing headings.
- GST rates updated (5, 18, 40%; 12 and 28% kept for older bills) and the HRA 50% city list.
- `exif-remover` now drops anything appended after the picture, including Motion Photo video and HDR gain maps.

### Changed (UI)
- All tools: the cylinder accordion and the separate "New" section are gone. The moving strip under the heading now mixes new and most-used tools, and every pill opens its tool. "New" and "Most used" are filter chips next to the categories.
- Tool pages: headings in the About / How to use / Questions / Related block had lost their top spacing; restored.
- All tools: "Most used" now sits above "New" and is a rotating, cylindrical accordion. The row facing you is open; drag, use the arrows or keys, or click a row to turn it. Falls back to a plain list without JavaScript.
- Wheel: the lit slice now follows the pointer's angle on every move, so it always matches where the cursor is.
- Download progress: updates now show a real progress bar (a sliding bar while the size is unknown) instead of only text.

### Removed
- The "Drop" wheel look: its liquid highlight was heavy and drifted off the slice. A saved Drop look switches to Ring.

### Added (tranche 6)
- File Splitter and File Joiner: numbered parts (.001, .002 …), rebuilt in order, with a clear message if one is missing or doubled.
- .env File Formatter (sort, de-duplicate, .env.example and masked copies, problem report), SVG to React Component, Content Security Policy Builder with warnings.
- Offer Letter and Experience Letter generators (exact length of service), Business Card Maker (single card or A4 sheet of ten with crop marks and a contact QR).
- Late Payment Interest Calculator (grace days, flat fee, simple or compounded) and Text Summarizer (extractive, on-device).
- Option-only tools (Colour Harmony and the new generators) no longer show an empty text box.

### Added (tranche 5)
- XML to JSON and JSON to XML: attributes, repeated elements, CDATA and entities; XML mistakes are pointed out by line.
- CSV Group By and Pivot, and Join Two CSVs (VLOOKUP) with matched and unmatched counts.
- HMAC Generator (SHA-1/256/384/512, hex or base64, signature check including the `sha256=` prefix).
- Remove Accents (Latin letters only; Hindi, Arabic and other scripts are left alone), Colour Harmony Finder.
- Pad Image to Square, Carousel Splitter (seamless 2 to 10 slides).
- PDF Redaction Checker: finds text still hidden under black boxes.

### Added (tranche 4)
- Rent Receipt Generator: up to 24 monthly receipts in one PDF, three to a page, with the landlord's PAN (checked), the amount in words and an optional revenue-stamp box.
- POS Bill Generator: an 80 mm counter bill as a PDF, with CGST/SGST split, inclusive or added tax, discount, round-off and a UPI pay QR.
- Salary Slip Generator: earnings and deductions side by side, gross, net pay and net in words.
- Invert PDF Colours and PDF to Grayscale (with a contrast control), rebuilt page by page in your browser.

## Added (tranche 3: 7 tools)
- **Compress PDF to Size:** name a limit (KB or MB, counted the way upload portals count) and get the best-quality file under it: tidy first, then pictures shrink only as far as needed. Says plainly when the limit cannot be reached.
- **Auto-Redact PII in PDF:** finds Aadhaar, PAN, cards, GSTIN, IFSC, emails and phones, including numbers split across text runs, and burns black boxes into the pages (affected pages become pictures). Report-only mode, masked values.
- **Find Duplicate Images:** byte-identical, same-picture-resized/recompressed, or merely similar (perceptual hash); names the best copy and can ZIP one of each. Nothing is deleted.
- **Crop to Square, Story (9:16), 4:5 Portrait and 16:9:** choose which part survives (middle, top, bottom, left, right) and an output width.
- Changed: Redact PDF's page-burning step is now shared (`burnRedactions`); the "no text layer" message on PDF to Text now points to Image to Text (OCR), which already reads scanned PDFs and makes searchable copies.

### Added (tranche 2: 15 tools)
- **PDF:** Split PDF by Size (parts under a portal limit, oversize pages flagged), Split PDF at a Word (one file per invoice), Remove Blank Pages.
- **Excel:** CSV to Excel (bold frozen header, widths, leading zeros kept) and Excel to CSV (every sheet, dates as dates). No new dependency.
- **Security and design:** Password Strength Checker (patterns, crack-time estimate), Tints and Shades Generator (50 to 950 as CSS, Tailwind or a contrast list).
- **Calculators:** Age in Days, Birthday Countdown, Leap Year Checker, Zodiac Sign, BMR, Ideal Weight, Due Date, Download Time.

### Added (tranche 7)
- Compare Two CSVs (rows matched by an ID column: added, removed, changed), Transpose CSV, Unpivot CSV (wide to long), Readability Score (Flesch plus five grade levels), Photo Collage Maker, Link-in-Bio Page Generator (one script-free HTML file).

### Added (tranche 1: 10 tools, plan in `docs/TOP25.md`)
- **Subtitle Converter** (SRT and WebVTT both ways) and **Resync Subtitles** (shift, stretch, clip).
- **JSON to Go, Python, Swift and Kotlin**: nested types, merged list shapes, optional and null fields, CodingKeys / SerialName only where names differ.
- **Open Graph, Meta Tag and Robots.txt generators**: escaped output, length warnings, AI-crawler block list.
- **Privacy Risk Scanner** for text and PDFs: Aadhaar (checksum), PAN, cards (Luhn), GSTIN, IFSC, email, phone; values masked in the report.

### Changed (wheel, Dock)
- **New wheel.** Clean outline icons, the move's name in the centre, a lit slice that glides to your pointer and settles, the icon under it leans toward the pointer, and a soft light follows the pointer inside the glass.
- **Make it yours** (Settings > Wheel): five styles (Ring, Orbit, Petals, Drop, Halo), three materials (Clear, Frosted, Solid), Dark / Light / Match system, and a highlight colour (six presets or any colour). The old theme list is replaced; every combination works.
- **The Dock icon follows the window (macOS).** Close the window and Flick leaves the Dock; only the menu-bar icon, the shortcut and the wheel stay. Open it again from the menu bar or the shortcut and the icon returns. "Hide Dock icon" in Settings still keeps it hidden even while the window is open.
### Fixed (desktop app did not update)
- The old updater downloaded in silence, waited for the window to hide before restarting, and logged failures only to stderr, so an open app stayed old with no clue why. Updates are now **shown**: a **dialog** for a big update (a higher major, or on 0.x a higher minor such as 0.1.x to 0.2.0) with Update now / Later, and an **alert banner** with "Update and restart" for a small one. Download progress and any error are shown. If Flick is only in the tray, a small update installs and restarts by itself. Settings has a version line and **Check for updates**. The first check runs 6 s after launch (was 20 s). Apps older than 0.1.3 keep the old behaviour for the update to 0.1.3: they install it when the window is hidden or on the next launch.
### Added (everyday tools, 10 more)
- Aadhaar Validator (Verhoeff), IBAN Validator, ISBN Validator and 10/13 converter, Indian Number Format (lakh, crore), Word Frequency Counter, Palindrome Checker, Day of the Week Finder, CSV to Markdown Table, Add Text to Each Line (with {n} numbering), Lines to Comma Separated List (quotes, brackets, both ways). Each has a search page.
- UUID Generator: up to 5000 at once, wrap in quotes or braces, comma or line separators.
- A **New** section on Home and All tools, and a "New" tag on cards (`apps/web/src/lib/new-tools.ts`).
### Changed (Resume Builder)
- Two new templates, **Bold** (colour header band) and **Minimal**, a "basics filled in" meter, and **Fit to one page**, which tightens spacing, margins and text size in steps (never cutting content) and says when it cannot.
### Added (long-tail tools)
- **10 new tools:** Compress Image to KB (pages for 20, 50 and 100 KB), Passport Photo Resizer (35x45 mm, 2x2 in, custom; keeps the size in mm when you set a KB cap), GST Calculator (India), HRA Exemption Calculator, GSTIN Validator (checks the real check character), PAN Validator (format), Card Number Validator (Luhn, masked), Remove Line Breaks, Reverse Text, Text Repeater. Each has a search page.
### Changed (tool page layout)
- **Input on the left, result on the right** on screens 1100px and wider; the result stays in view while you scroll, with an empty state before you run. On smaller screens it stacks and scrolls to the result.
- More space everywhere on tool pages (header, cards, options, buttons), and the favourite star sits at the right.
- **Pointer cursor** on everything clickable, including the text inside tool rows (it used to show a text cursor), and in the desktop app.
- Resume Builder and Invoice Generator: roomier form, clearer sections, softer paper shadow.
### Changed (rename, tools UX, SEO)
- **Gizmobit is now Flick** in all code and docs (`@flick/*` packages). Workflows export as `.flick-workflow.json`; older `gizmobit-workflow` files still import. Bundle id, binary name and `gizmobit://` links are unchanged so installed apps keep updating.
- **Multi-file tools** (Merge PDF, Images to PDF, ...): drag files to reorder, or use the up/down buttons; the order is kept in the output.
- **Drop a file anywhere** on a tool page: a full-page overlay appears and the file is added. The drop card's icon now leans toward the pointer.
- **14 new search pages** for PDF jobs that already worked: compress, jpg to pdf, protect, unlock, watermark, page numbers, crop, sign, html to pdf, word to pdf, powerpoint to pdf, repair, compare, redact. Word/PowerPoint copy says plainly they are text-only.
- Growth plan and a backlog of small and famous tools to add: `docs/GROWTH.md`.
### Changed (brand, wheel, landing)
- **New logo and app icons** (macOS, Windows, Linux, web favicon): the wheel itself, a ring of four petals on a blue tile with one petal lit.
- **Wheel themes** (Glass, Midnight, Paper, Mono, Aurora, Forest, Sunset, Accent) and **customisable moves** per file type (show/hide, reorder, live preview) in Settings > Wheel.
- **Shift-drag wheel on Windows and Linux (X11)**, not only macOS: left button + Shift + movement. New Settings switch to turn it off. Linux builds need libx11, libxi, libxtst and libxcb dev packages (added to CI and release). Not yet run on real Windows/Linux.
- Landing: tags (compress, merge, split, convert, crop) under the heading, "Download for Mac" is the primary button, "open in browser" is secondary, custom globe/apple/arrow icons, "open app" has an arrow, headline on two lines. Buy-me-a-coffee left the navbar; on the web a coffee card now appears once at the start, then after 15, 30 and 45 minutes, then hourly while the page is open (a click stops it for good); the desktop app has no popup, only the sidebar coffee icon.
### Fixed (video and audio tools)
- **Every video and audio tool was failing in the web app** with "This browser can't record video files" (Trim, Compress, Video to GIF, Video Converter, Frame Extractor, Resize, Crop, Speed, Extract Audio, the audio tools): they need a `<video>` element, MediaRecorder or Web Audio, which a Worker does not have, and they were being run in one. They now run on the page (`MAIN_THREAD_IDS` includes the `media-a` and `media-b` groups). A new browser audit (`e2e/media-audit.spec.ts`) runs a real clip through them.
- Video files with no length in them (WebM from MediaRecorder: other screen recorders, browsers) are now readable; the length is found by seeking to the end instead of rejecting the file.
### Added (Flashcards and Quiz Maker)
- **Flashcards and Quiz Maker**: decks saved in the browser, spaced-repetition **Study** (Again/Hard/Good/Easy with the next gap shown on each button, 10-minute relearn, new-cards-per-day limit, keyboard 1-4 and Space, practice mode that does not touch the schedule), **Quiz** (multiple choice with distractors from your own deck, typed answers that ignore case/accents/punctuation, accept "a / b" and optional "(text)" and call a small slip "almost" so you decide, true or false, either direction, results with a review and "retry the missed"), **Match** game with timer and best time, a card editor (inline edit, hints, swap sides, search, paste many cards with separator detection), import from text/CSV/Quizlet/Anki exports and deck files, export CSV / Anki text / deck file, share a deck as a **link** (compressed into the URL, up to ~9 KB), three starter decks (Indian states and capitals, World capitals, Spanish basics), a progress bar per deck (mastered / learning / new).
- Keyword pages `/flashcard-maker/`, `/quiz-maker/`, `/quizlet-alternative/`, `/spaced-repetition-flashcards/`.
### Fixed
- In the new editors a label wrapping a button group renamed the first button ("Text size Small"); button groups are no longer inside labels.
### Added (Invoice Generator)
- **Invoice Generator** is now a full editor (it replaces the old text-based one; Receipt, Quote, Proforma and the others keep the text form). Live preview that is exactly the PDF; three templates (Clean, Bold, Minimal) with accent colour; your logo; document type (Invoice, Tax Invoice, Quotation, ...); items with detail lines, HSN/SAC and a per-item tax rate; GST/VAT/any tax added on top or already included, **CGST + SGST split**; percent or fixed discount, shipping, deposit paid, **balance due**; 24 currencies with correct digits and **lakh/crore grouping for rupees**; **amount in words** (Indian system for rupees); **UPI "Scan to pay" QR** for the balance due; bank details, notes, terms; stamps (Paid, Draft, Overdue); A4/Letter; pagination with a repeated table header; autosave, "New invoice" (next number, keeps your business details), backup file.
- Keyword pages `/invoice-generator/`, `/gst-invoice-generator/`, `/invoice-template/`, `/freelance-invoice-generator/`.
### Fixed
- The text-based document tools (Receipt, Quote, ...) printed "?" for the rupee sign; they now write "Rs.".
### Added (Resume Builder and the document engine)
- **Resume Builder**: form on the left, live preview on the right, PDF download. Three single-column ATS-friendly templates (Classic, Modern, Compact), accent colour, text size, spacing, margins, A4 or Letter, sections you can rename, hide and reorder, jobs/projects/education/skills/certifications/languages/extra sections, "Fix before you send" advice (missing details, bullets without numbers, too many pages), autosave in the browser, backup file save/open, mobile Edit/Preview tabs. Real selectable text and clickable links in the PDF.
- New shared **document engine** (`packages/tools/src/docs`): layout produces drawing commands that both the on-screen preview and the PDF exporter replay, so the preview is exactly the file. Embeds **Noto Sans** (Regular, Bold, Italic) and **Noto Sans Devanagari** (OFL, in `apps/web/public/fonts/noto`) through fontkit, so the rupee sign, accents, Greek, Cyrillic and Hindi work; characters no font has are reported instead of dropped.
- Keyword pages `/resume-builder/`, `/cv-maker/`, `/ats-resume-builder/`.
### Added (Screen Recorder)
- **Screen Recorder**: record the screen, a window or a tab in the browser (`getDisplayMedia` + `MediaRecorder`), saved on the device with no watermark or time limit. Computer audio and microphone (mixed), webcam bubble (mirrored, any corner, three sizes, drawn on a canvas driven by a worker clock so it keeps its pace when you look at another window), countdown, pause/resume, quality presets, frame rate, size cap (480/720/1080p), MP4 where the browser can record it. WebM recordings get a duration written in (`fixWebmDuration`) so they show a length and seek. After recording: preview, rename, download, or hand the file to Trim Video, Video to GIF, Compress Video or Video Converter. Clear message where the browser cannot share the screen (phones, the desktop app's webview).
- Keyword pages `/screen-recorder/` and `/record-screen-and-webcam/`. `Permissions-Policy` now allows camera, microphone and display capture for the site itself.
- Verified with a mocked screen and webcam in Chromium (headless has no screen to share). NOT verified: a real screen picker, system audio, Safari/Firefox, and the desktop app.
### Added (Background Remover)
- **Background Remover**: one-click cut-out that runs on the device (ONNX Runtime WebAssembly in a worker, no upload, no watermark, no limit). Two models, **Best quality** (silueta, 44 MB) and **Fast** (U²-Net-P, 4.5 MB), served from `/bg` (downloaded and checksum-verified at build by `scripts/copy-bg-assets.mjs`, large model split in two so each file is under 25 MB). Erase/Restore brush with soft edge and unlimited undo, edge cutoff/softness/grow-shrink, backgrounds (transparent, colour, gradient, blurred original, your photo), soft shadow, crop to subject, PNG/WebP/JPG, size cap, copy to clipboard, batch of up to 40 with ZIP download, paste from clipboard.
- Keyword pages: `/remove-background/`, `/transparent-background-maker/`, `/remove-bg-free/`.
### Added (Image to Text, OCR)
- **Image to Text (OCR)**: read text from photos, screenshots, scans and PDFs on the device (Tesseract in WebAssembly, no upload). 26 languages (English, Hindi, Bengali, Tamil, Telugu, Marathi and more; combine up to three), layout presets, contrast boost and black-and-white clean-up, rotate, multi-page, paste from the clipboard, word boxes with low-confidence highlighting, editable result, join wrapped lines / fix split words, copy, .txt, and **Searchable PDF**. Engine, core and language models are copied to `/ocr` at build (`scripts/copy-ocr-assets.mjs`) so nothing comes from a third party.
- Keyword pages: `/image-to-text/`, `/ocr-online/`, `/pdf-ocr/`, `/hindi-ocr/` (Hindi preselected). Desktop CSP now allows WebAssembly.
### Fixed (first impression)
- The landing page never shows literal "…" or "0 items" any more: previews show a shimmer while the real tool runs, and the file-manager window shows its four sample files straight away (also with JavaScript off).
- Headline is now "Free file tools. No upload, no signup."; the page title and meta description say it is free and open source. The hero's main button is **Open on the web**; the desktop download is secondary, and the page says plainly the desktop app is beta for macOS, Windows and Linux.
- The footer links all 12 categories, and the tool count is described as including small one-click utilities (the "every one tested" claim is gone).
### Added (PDF Editor, LaTeX Editor, PDF security)
- **PDF Editor** is now a real visual editor (web and desktop): click existing text to change it, add text, whiteout, **redact** (the page becomes a picture, so the text is really gone), highlight/underline/strike with snapping to text lines, draw, shapes, arrows, images, signatures (draw, type or upload), fill and flatten forms, page organiser (rotate, delete, duplicate, blank page, drag to reorder, add pages from another PDF), undo/redo, shortcuts, and password-protected PDFs. Deleted pages are removed from the file. Export engine in `packages/tools/src/pdf-edit` (rotation-exact, tested with pdf.js).
- **LaTeX Editor** (Overleaf-style): CodeMirror source with completion for commands, labels, citation keys and files, `\begin` auto-close, multi-file projects with folders, ZIP import/export, 7 templates (all compile on real TeX), outline, errors/warnings that jump to the line, PDF preview. Desktop compiles with the local TeX (latexmk, pdfLaTeX/XeLaTeX/LuaLaTeX or Tectonic; sandboxed, no shell escape). Web compiles in a WebAssembly engine (@siglum/engine, MIT) fetched once from packages.siglum.org and cached; the document is never uploaded.
- New tools **Protect PDF**, **Unlock PDF**, **Repair PDF** (qpdf WebAssembly, with a pdf-lib fallback for repair).
### Changed
- **Compress PDF** now recompresses pictures (Recommended / High / Extreme / lossless), instead of only re-saving.
- **Image Compressor** keeps the original format by default and compresses PNGs with real colour reduction (transparency kept); it no longer turns transparent PNGs into JPEG on Safari and the macOS app.
- `/pdf-editor/` is the editor itself (the old "what these tools cannot do" page is gone).
### Not done / UNVERIFIED
- LaTeX native compile verified by Rust tests on macOS with TeX Live; not hand-tested in the packaged desktop app, Windows or Linux.
- Browser compile needs a network connection the first time.
### Changed (downloads)
- The Download buttons now start the installer straight away: `.dmg` on macOS (Apple silicon, with an Intel link), `.exe` on Windows, AppImage on Linux. No GitHub account or terminal needed. Links are read from the latest GitHub release (`lib/releases.ts`), falling back to the releases page. The download page explains the unsigned-installer warning; build-from-source is now labelled for developers.
### Fixed (home overflow)
- The drop card's dither halo is clipped inside the dashed outline instead of spilling past it. The drop card now reacts to hover: darker outline, a faint tint, the icon lifts and the halo grows (mouse only, not on touch).
- Dropping a file on Home no longer stretches the "Open with" list past its card when a tool description is long (File Checksum). The result grid now has a `minmax(0, 1fr)` column, so descriptions truncate instead of widening the layout.
### Changed (domain)
- The site's real origin is `https://useflick.site` (default in `BRAND.site`). Canonicals, sitemap, robots, `llms.txt`, Open Graph and JSON-LD now use it instead of the `flick.example` placeholder; `security.txt` gets a `Canonical` line. `NEXT_PUBLIC_SITE_URL` still overrides it (preview deploys). The "not set" build warning is gone. SEO checklist updated.
### Added (analytics)
- Umami Cloud page-view stats on the website. Cookie-free, honours Do Not Track, no file data, never loaded in the desktop app or on localhost, and disclosed in the footer. The CSP in `public/_headers` allows only cloud.umami.is (script) and gateway.umami.is (beacon). `BRAND.umami`; set `NEXT_PUBLIC_UMAMI_ID=""` to disable.
### Added (support link)
- A "buy me a coffee" link where people can see it: a button in the website nav (an icon on phones), a coffee button in the app sidebar, and the website footer. The URL lives in `BRAND.support`.
- A quiet "Enjoying Flick?" card, shown rarely after real use: the first time after 4-7 successful runs, then every 12-25 runs, at most 3 times, never twice within 10 minutes, and never again once someone clicks the coffee button. Dismiss or ignore it and it goes away. Schedule is unit tested (`lib/support.ts`).
- Desktop: new `open_support` command opens the support page in the browser. The webview still refuses to navigate to the internet; the shell opens one fixed URL. Reaches desktop users with the next release.
### Added (auto-update)
- The desktop app updates itself from GitHub releases: major versions ask first, minor and patch install silently while the window is hidden. `scripts/bump-version.mjs` bumps the version; pushing it to main publishes signed releases for mac, Windows and Linux. See docs/DESKTOP.md.
### Fixed (release pass)
- "Try an example" never showed on the website or the app: the generated tool list had no examples. It now does (514 tools), and a browser test runs the example of every canvas/audio tool.
- SVG to PNG and every tool that reads an SVG, plus Browser Info, failed on the web because they ran in a worker that has no DOM. They now run on the main thread.
- Desktop: closing the Flick window or quitting it (Cmd+Q, Dock > Quit) no longer stops the wheel and the Cmd+Shift+Space shortcut. Only "Quit Flick and the wheel" in the tray menu does. Clicking the Dock icon brings the window back. Linux closes to the tray too.
- macOS: Cmd+Q now closes only the Flick window (own app menu, Edit and Window menus kept). Cmd+Alt+Q or the tray's Quit stops the wheel too. Launcher, wheel and dock windows are hidden, never destroyed, when closed.
- Sample JPEG was not decodable by the browser; examples for JPG tools use a real photo. Meme, caption, text, redact and app icon examples have the inputs they need.
### Added (examples)
- "Try an example" now works on 514 of 528 tools: realistic sample text per tool, and sample files (PNG, JPEG with EXIF, GIF, PDF, PDF form, WAV, ZIP, encrypted file, CSV, JSON). 387 run in the test suite. Not covered: 12 video tools and Word/PowerPoint to PDF (no sample file builder).
### Fixed
- 28 option-only tools (shadow and CSS generators, business calculators) showed a disabled Run button; they now show Generate.
### Added (SEO, ordering and big files)
- Hand-written SEO copy (title, description, h1, intro, steps, FAQ, related tools) for every tool, plus JSON-LD, sitemap priorities, robots, `llms.txt`, 404 page, security headers and `security.txt`. See `docs/SEO.md` for the launch checklist (domain, Search Console).
- Most used tools come first: a Most used section on the tools page, a Most used / A-Z / Recently used switch, and search that puts the popular tool first among equal matches. Categories show 12 tools with Show all (N more).
- Tools load one at a time (a small manifest instead of all 528 tools in one bundle), so pages open faster.
- Big files: files are passed to the worker by reference and never copied. File Checksum, File Inspector, File Compare, Duplicate File Finder, File Size Analyzer, Folder Overview and Hex Viewer read in slices, so a multi-GB file works (a 2 GB file hashes in about 9 s). Other tools get an honest size limit per kind of file, with a message naming the tools that can take more.
### Fixed
- Placeholder art could throw a canvas error for some seeds (negative radius).
- Search for "json" or "base64" opened an obscure tool first.
### Added (catalog expansion: 51 to 528 tools)
- 477 new tools across all 12 categories (images 107, developer 149, text 83, utilities 89, design 57, pdf 55, data 46, media 37, business 37, social 32, security 32, files 16; tools listed in several categories count in each). Each batch lives in `packages/tools/src/more/<batch>.ts` with its own tests (790 tool tests in total, all pass).
- Every new tool runs on the device and has a known-answer test. Tools that need a browser (canvas, audio decode, video) are marked `needsBrowser`; their pure maths is tested in Node, their browser glue is UNVERIFIED (see `docs/catalog/` for the batch briefs).
- Per-tool SEO pages are generated from each tool's own definition for tools without hand-written copy; category titles and descriptions refreshed.
- Not included, on purpose: live tools (recorders, stopwatch/timers, viewers, playgrounds), HTTP Client (network), QR Code Scanner, PDF Unlock/Protect/Change password/Restrict permissions (no honest implementation without a PDF security handler), and the Career category.
### Added (launch round)
- Landing, tools and download pages redesigned on one grid: feature cards with real previews, tool tape, accordion FAQ, scroll-grown hero panel, readable closing panel, footer.
- Web drops show the upload card (real read progress) and an "Open with" list. The wheel opens only in the desktop floating window.
- Desktop: the shortcut always opens the wheel (with nothing selected it asks for a file); background options (open at login, start hidden, hide Dock icon); the edge dock is opt-in.
- Settings: record a new wheel shortcut; accent colour presets next to light/dark/system.
### Security
- Deep links never run instant moves; result writes use create-new (no overwrite, no symlink follow); webview navigation guard; `+` in `file://` paths; web `_headers`. Audit log in SECURITY.md.
### Fixed
- Short desktop windows squashed the sidebar search; the sidebar now scrolls.
- Native shell uses the web fonts and solid surfaces.
### Changed
- Redesign: Geist + Geist Pixel fonts, white/near-black palette with a cobalt accent, toolbox logo (mascot removed), landing rebuilt around a desktop-wallpaper demo with the real shortcut.
- Desktop: shortcut with selected files opens a floating wheel/editor window at the cursor (Finder selection or clipboard files); incoming files no longer open the full app window.
### Added
- Landing page with a live demo that runs the real tools; halftone art sections.
- Action wheel: appears on file drag, per-file-type moves, sub-wheel, keyboard control, chaining ("Keep going").
- Editors: compress (live size), visual crop, add background (live preview), generic options; dithered image reveal and progress.
- Tools: Add Background, PDF to text, PDF to images (51 total).
- Desktop: edge dock, deep link, "Open with", single instance, allowlisted file read, save next to original, Finder/Linux right-click installers, Windows installer hooks.
### Fixed
- `"bytes" in file` is true for real Files in new browsers (Blob.bytes); pdf.js hijacked the tool worker's message channel; runner ignored-foreign-message hardening; desktop main window opened the landing page.
- 48 tools: developer, text, security, utilities, PDF, files, images (all with tests).
- Content-based file detection and a universal drop that offers only tools that accept the file.
- Pixel-inspired design system: tokens, light/dark, pixel icon set, mascot, ordered-dither divider.
- ⌘K / Ctrl+K command palette, favorites, recent tools.
- Workflows: sequential builder, MIME-aware step picker, run/cancel, save, duplicate, import/export, share links.
- Desktop app (Tauri 2): global quick launcher, tray, native save dialog, strict CSP.
- Playwright end-to-end suite (22 tests), token contrast checker, CI and draft-release workflows.
- Docs: architecture, adding a tool, desktop notes, compatibility matrix, roadmap, security policy.
