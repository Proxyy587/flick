# Every tool easier to use: review

Branch `feat/tools-ux`. Nothing is merged, deployed or released. The full table of all 636 tools, with what changed in each and how it was checked, is in [TOOLS_UX.md](TOOLS_UX.md).

## 1. The five changes that matter most

1. **Each kind of job has its own page.** 636 tools used to share one form with options, Run and Result. Now 623 use one of eight layouts, and 13 have their own editor.
2. **The button says what happens.** "Merge PDFs", "Compress images", "Download bill". Most tools need no press at all: the answer or picture changes while you type or move a slider.
3. **You see the result, not a description of it.** Pictures, PDF pages, CSS and web pages are shown large. Calculators give one big answer. Checkers give the verdict first.
4. **Few choices in view.** Rare settings sit under **More settings**, which lists what is inside. Nothing was removed, and no default changed.
5. **Background Remover starts by itself.** Drop a photo and it works. Before a large download it asks, shows the sizes and lets the person choose.

## 2. Before and after

Each pair is the same tool with the same example, 1280 px wide.

**File in, file out (Merge PDF)**

![File in, file out (Merge PDF)](ux/file.webp)

**Judged by eye (Image Cropper)**

![Judged by eye (Image Cropper)](ux/visual.webp)

**Text (JSON Formatter)**

![Text (JSON Formatter)](ux/text.webp)

**Calculator (EMI Calculator)**

![Calculator (EMI Calculator)](ux/calculator.webp)

**Something new each time (Password Generator)**

![Something new each time (Password Generator)](ux/generator.webp)

**Bills and letters (Receipt Generator)**

![Bills and letters (Receipt Generator)](ux/document.webp)

**Is this right? (Password Strength Checker)**

![Is this right? (Password Strength Checker)](ux/check.webp)

**Reference list (HTTP Status Codes)**

![Reference list (HTTP Status Codes)](ux/lookup.webp)

**Background Remover, first screen**

![Background Remover, first screen](ux/background.webp)

**Background Remover, step by step**

![Background Remover, step by step](ux/background-steps.webp)

## 3. All changes by category

Every tool is named here. What changed in each one, line by line, is in [TOOLS_UX.md](TOOLS_UX.md#every-tool).

**Developer (89).** Two boxes side by side, live. Codes and commands can be copied one by one. Six reference lists became searchable cards.

JSON Formatter, Base64 Encode / Decode, URL Encode / Decode, HTML Entities, UUID Generator, JWT Decoder, Regex Tester, Timestamp Converter, Text Diff, YAML ⇄ JSON, Number Base Converter, Regex Patterns, Base64 Decoder, URL Decoder, HTML Encoder, HTML Decoder, Nano ID Generator, SQL Formatter, SQL Minifier, XML Formatter, XML Validator, YAML Formatter, Cron Expression Helper, HTTP Status Codes, MIME Type Lookup, User-Agent Inspector, Browser Info, Hex Encoder, Hex Decoder, Text to Binary Converter, Text to ASCII Codes, Text to Octal Converter, Unicode Escape Converter, Text to Unicode Code Points, Base32 Encode / Decode, ROT13, Morse Code Translator, Unicode Character Inspector, URL Parser, URL Cleaner, UTM Cleaner, Query String Builder, Query String Parser, UTM Link Builder, cURL Converter, cURL Generator, fetch() Code Generator, Axios Code Generator, HTTPie Command Generator, HTTP Headers Reference, Git Command Reference, ASCII Table, Gitignore Generator, Conventional Commit Builder, Git Branch Name Generator, SemVer Calculator, SemVer Parser, GitHub URL Parser, SQL INSERT Generator, SQL IN Clause Generator, Regex Escape, Regex Splitter, Regex Match Extractor, chmod Calculator, HTML Formatter, HTML Minifier, CSS Formatter, CSS Minifier, JWT Generator / Signer, Subnet / CIDR Calculator, Subnet Splitter, IP Range to CIDR, IPv6 Calculator, IP Address Converter, Code to Image, Card Number Validator (Luhn), JSON to Go Struct, JSON to Python Dataclass, JSON to Swift Codable, JSON to Kotlin Data Class, Open Graph Tag Generator, Meta Tag Generator, Robots.txt Generator, .env File Formatter, SVG to React Component, Content Security Policy Builder, XML to JSON, JSON to XML, CSV to Markdown Table.

**Data (44).** Tables are shown as tables. Errors name the line.

JSON to CSV, CSV to JSON, CSV Studio, JSON Studio, CSV Analyzer, CSV Cleaner, CSV Charts, Duplicate Row Finder, Missing Value Analyzer, Column Splitter, Column Merger, Sort & Filter Data, JSON Validator, JSON Viewer, JSON Schema Generator, JSON Diff, TSV to CSV, CSV to TSV, CSV Delimiter Converter, CSV Validator, CSV Formatter, Statistics Calculator, Standard Deviation Calculator, Percentile Calculator, JSON Minifier, JSON Sort Keys, JSON Flatten, JSON Unflatten, JSON Escape, JSON Unescape, JSONPath Tester, JSON to TypeScript, CSV to SQL INSERT, JSON to SQL INSERT, Mock Data Generator, Mock JSON Generator, Mock CSV Generator, CSV to Excel, Excel to CSV, Compare Two CSVs, Transpose CSV (Rows to Columns), Unpivot CSV (Wide to Long), CSV Group By and Pivot, Join Two CSVs (VLOOKUP).

**Security (23).** Secrets are hidden while typed. Generators have the result ready on opening.

Hash Generator, Password Generator, Secret Key Generator, Encrypt Text, Decrypt Text, Passphrase Generator, Random String Generator, EXIF Viewer, EXIF Remover, Text Redactor, Token Inspector, Random Hex Generator, Random Base64 / Key Generator, PIN Generator, Encrypt File, Decrypt File, 2FA Code Generator (TOTP), Key Pair Generator, SSH Key Generator, RSA Key Generator, Privacy Risk Scanner, Password Strength Checker, HMAC Generator.

**Text (72).** Two boxes side by side, live. Lists of finds have Copy on each line. Counters give the number first.

Case Converter, Slug Generator, Word Counter, Sort Lines, Remove Duplicate Lines, Remove Empty Lines, Reverse Lines, Find and Replace, Extract Emails, Extract URLs, Markdown Editor, Markdown Preview, Text Cleaner, Text Analyzer, Character Counter, Reading Time, Extract Hashtags, Extract Mentions, camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, dot.case, path/case, lowercase, UPPERCASE, Title Case, Sentence case, Lorem Ipsum, Line Numbers, Whitespace Visualizer, Markdown to HTML, HTML to Markdown, Markdown TOC Generator, Markdown Link Extractor, Markdown Formatter, Duplicate Word Finder, Repeated Phrase Finder, Shuffle Lines, Trim Whitespace, Remove Extra Spaces, Strip HTML Tags, Smart Quotes to Straight, Extract Numbers, Extract Phone Numbers, Sentence Counter, Paragraph Counter, Line Counter, Markdown Diff, Fancy Text Generator, Bold Text Generator, Italic Text Generator, Cursive Text Generator, Strikethrough Text, Upside Down Text, Small Caps Text, Bubble Text, Fancy Text to Plain Text, Remove Line Breaks, Reverse Text, Text Repeater, Text Summarizer, Readability Score, Remove Accents, Document to Text, Document Summarizer, Word Frequency Counter, Palindrome Checker, Add Text to Start or End of Each Line, Lines to Comma Separated List. With their own editor: Read Aloud.

**Utilities (83).** One big answer with the working under it. Clocks tick. Units convert what was typed.

Unit Converter, Scientific Calculator Pro, Scientific Calculator, Length Converter, Weight Converter, Temperature Converter, Speed Converter, Area Converter, Volume Converter, Bytes Converter, Percentage Calculator, Percentage Change, Ratio Calculator, Compound Interest, CAGR Calculator, Loan Calculator, EMI Calculator, Discount Calculator, Tip Calculator, Resolution Calculator, Simple Interest, SIP Calculator, Inflation Calculator, Savings Goal Calculator, Rule of 72, Unit Price Comparison, VAT / GST / Sales Tax, Average Calculator, Weighted Average, Prime Number Checker, GCD & LCM Calculator, Factorial Calculator, Exponent & Root Calculator, Logarithm Calculator, Modulo Calculator, Quadratic Equation Solver, Fraction Calculator, Split Bill Calculator, Proportion Calculator, Mortgage Calculator, Roman Numeral Converter, Number to Words, Amount in Words (Cheque Writer), BMI Calculator, Calorie Calculator (TDEE), Age Calculator, Fuel Cost Calculator, Electricity Cost Calculator, Running Pace Calculator, Time Calculator, Date Difference, Time Zone Converter, World Clock, QR Code Generator, Wi-Fi QR Code, Contact QR Code (vCard), Barcode Generator, EAN-13 Barcode, UPC-A Barcode, Week Number, ISO 8601 Formatter, Relative Time, Countdown, Duration Calculator, Working Days Calculator, Add / Subtract Days, Random Number Generator, Random Color Generator, Random Name Generator, Random Picker, Dice Roller & Coin Flip, Age in Days Calculator, Birthday Countdown, Leap Year Checker, Zodiac Sign Calculator, BMR Calculator, Ideal Weight Calculator, Due Date Calculator, Download Time Calculator, ISBN Validator and Converter, Indian Number Format (Lakh, Crore), Day of the Week Finder. With their own editor: Flashcards and Quiz Maker.

**Design (42).** The colour, shadow or pattern is shown at its real look, with the CSS under it.

Color Converter, Aspect Ratio Calculator, Browser Mockup, macOS Window Frame, Windows Window Frame, Phone Mockup, Laptop Mockup, Letter / Emoji Favicon, Background Generator, Mesh Gradient Generator, Pattern Generator, Noise Texture Generator, Color Picker, Palette Generator, Gradient Generator, Shadow Generator, Border Radius, Contrast Checker, Type Scale, Font Pairing, Font Preview, SVG Viewer, SVG Optimizer, SVG Inspector, Spacing Calculator, Text Shadow Generator, Glassmorphism Generator, Neumorphism Generator, Neo-Brutalism Generator, CSS Button Generator, CSS Blob Generator, CSS Noise Generator, CSS clamp() Generator, Responsive Font Calculator, px / rem / em Converter, Viewport Unit Calculator, 8px Grid Calculator, Golden Ratio Calculator, CSS Pattern Generator, DPI & Print Size, Tints and Shades Generator, Colour Harmony Finder.

**PDF (69).** Pages are shown, pressed to choose, dragged into order and dragged to crop. The finished PDF is shown beside Download.

Merge PDF, Split PDF, Extract PDF Pages, Rotate PDF Pages, Reorder PDF Pages, PDF Metadata, PDF to Text, PDF to Images, PDF Editor, PDF Studio, Compress PDF, Delete PDF Pages, Duplicate PDF Pages, Reverse PDF Pages, PDF Page Organizer, PDF Annotator, Sign PDF, Remove PDF Metadata, PDF Size Analyzer, Add Watermark to PDF, Add Page Numbers to PDF, Extract PDF Images, PDF Screenshot, Remove Pages by Range, Compare PDFs, Redact PDF (secure), PDF Header & Footer, Add Date to PDF, Bates Numbering for PDF, Flatten PDF Form, PDF Structure Inspector, PDF Page Counter, PDF Page Size & Orientation, PDF Version Checker, PDF Font Inspector, PDF Attachment Extractor, PDF Color Space Inspector, Text to PDF, Markdown to PDF, Word to PDF, PowerPoint to PDF, HTML to PDF, PDF Word Counter, PDF to HTML, PDF to WebP, PDF to JPG, PDF to PNG, Extract Odd or Even Pages, N-up PDF (Pages per Sheet), PDF Booklet Maker, Crop PDF, Resize PDF Pages, Add Margins to PDF, Merge Front & Back Scans, Unlock PDF, Protect PDF, Repair PDF, Split PDF by Size, Split PDF at a Word, Remove Blank Pages from PDF, Compress PDF to Size, Auto-Redact PII in PDF, PDF Redaction Checker, Invert PDF Colours, PDF to Grayscale, PDF to Word, Office to PDF. With their own editor: LaTeX Editor, Scan to PDF.

**Files (14).** Says what was found, what was skipped and how large the result is.

File Checksum, File Inspector, Batch File Renamer, ZIP Creator, ZIP Extractor, Archive Browser, File Size Analyzer, Duplicate File Finder, File Compare, Folder Overview, Hex Viewer, File Splitter, File Joiner, ZIP with Password.

**Images (99).** The picture is large and changes while you move a slider. Crop, blur and pixelate are drawn on it. Converters say what became of the file and its size.

Add Background, Image Compressor, Image Resizer, Image Converter, Image Cropper, Rotate and Flip Image, Color Palette Extractor, Image Metadata, Photo Editor, Screenshot Studio, Remove Metadata, Image Optimizer, Batch Resize, Batch Converter, Batch Compressor, Blur & Redact, Pixelate, Image Splitter, Image Combiner, Contact Sheet, Color Extractor, Palette from Image, Image Dimensions, Image Compare, Image Watermark, Image Filters, Image Effects, Grayscale Image, Sepia Filter, Invert Colors, Duotone Effect, Posterize Image, Black & White Threshold, Emboss Effect, Edge Detection, Photo to Pencil Sketch, Halftone Generator, Pixelate Image, Colorize Image, Vignette, Film Grain, Blur Image, Sharpen Image, Gamma Correction, Hue Shift, Solarize, Color Blindness Check (Image), Color Blindness Simulator, Rotate, Flip & Crop (Batch), Image Flipper, Batch Rotate, Batch Crop to Ratio, Add Border & Frame, Rounded Corners, Circle Crop, Stitch Screenshots (Vertical), Stitch Images (Side by Side), JPG to PNG, PNG to JPG, JPG to WebP, PNG to WebP, WebP to JPG, WebP to PNG, AVIF to JPG, AVIF to PNG, BMP to PNG, GIF to PNG, GIF Maker, Favicon Generator, Image to ICO, App Icon Generator, Remove Solid Background, Remove White Background, Signature Extractor, Green Screen Remover, Meme Generator, Add Caption to Image, Add Text to Image, Image to ASCII Art, Sprite Sheet Generator, Placeholder Image Generator, Image to Base64, Batch Image Processor, Images to PDF, SVG to PNG, GIF Frame Extractor, Compress Image to Exact KB, Passport Photo Resizer, Find Duplicate Images, Crop to Square, Crop to Story, Crop to 4:5 Portrait, Crop to 16:9 Widescreen, Photo Collage Maker, Pad Image to Square. With their own editor: Image to Text (OCR), Background Remover, Annotate Image, Share Safely.

**Business (37).** Bills and letters start empty beside a marked sample. Tax and number checks give the verdict first.

Receipt Generator, Quote / Estimate Generator, Simple Bill Generator, Expense Report, Packing Slip, Timesheet to Invoice, Purchase Order Generator, Proforma Invoice, Credit Note, Profit Margin Calculator, Markup Calculator, Break-even Calculator, Revenue Calculator, Commission Calculator, Hourly to Annual Salary, ROI Calculator, ROAS Calculator, Conversion Rate Calculator, CTR Calculator, CPM Calculator, CPC Calculator, Freelance Rate Calculator, PAN Card Validator, GSTIN Validator, GST Calculator (India), HRA Exemption Calculator, Late Payment Interest Calculator, Offer Letter Generator, Experience Letter Generator, Business Card Maker, Rent Receipt Generator, POS Bill Generator, Salary Slip Generator, Aadhaar Number Validator, IBAN Validator. With their own editor: Resume Builder, Invoice Generator.

**Social (19).** The post is shown while you type. Limits of every platform are one table.

Social Image Maker, Social Image Resizer, Instagram Post (1080x1080), Instagram Story (1080x1920), X / Twitter Post Image (1600x900), X / Twitter Header (1500x500), LinkedIn Post (1200x627), LinkedIn Banner (1584x396), YouTube Thumbnail (1280x720), YouTube Banner (2560x1440), Open Graph Image (1200x630), Profile Picture Maker, Social Character Counter, Caption Formatter, Line Break Formatter, Hashtag Formatter, Thread Splitter, Link-in-Bio Page Generator, Carousel Splitter.

**Media (45).** Two handles to trim. The result plays on the page. Sample video and sound are made on the device.

Audio Inspector, Waveform Viewer, Audio Trimmer, Audio Spectrogram, Extract Audio from Video, Change Audio Volume, Audio Fade In / Out, Change Audio Speed, Change Tempo (Keep Pitch), Pitch Shifter, Audio Cleaner, Audio Compressor, Reverse Audio, Normalize Audio, Remove Silence, Stereo ↔ Mono, Audio to WAV Converter, Audio Joiner, Tone Generator, White / Pink / Brown Noise, Frequency Sweep, Binaural Beats, DTMF Tone Generator, Metronome, Video Metadata, Video Frame Extractor, Video Thumbnails, Video to GIF, Trim Video, Crop Video, Compress Video, Resize Video, Remove Audio from Video, Images to GIF, Rotate / Flip Video, Change Video Speed, Video Converter (WebM / MP4), Fit Video Under a Size, Clean Up Video Sound, Merge Videos, Subtitle Converter, Resync Subtitles. With their own editor: Screen Recorder, Burn In Subtitles, Voice Recorder.

## 4. Shared parts and new fields, and why

A page is data, not a component. That is what makes 623 pages possible to keep in order.

| What | Where | Why |
|---|---|---|
| `ToolDefinition.ui` | `packages/core/src/types.ts` | Layout, button name, words for the input, what to show, what comes next |
| `OptionField.ui` | same | The right control, unit, help, "only when", "under More settings" |
| `ToolOutput.view` | same | A result a page can show well: an answer, a verdict, a list, entries, a headline. `text`, `files` and `meta` are unchanged |
| One file per category | `packages/tools/src/ui/` | One entry per tool. A test fails when a tool has none |
| `ui/report.ts` | same | Turns the text most tools already gave into a laid-out answer. A test checks that no word is lost |
| Layouts, controls, results | `apps/web/src/components/tool/` | Slider with a number box, colour, rows, dates, hidden secrets, crop box, page picker, trim handles |
| `lib/example-art.ts` | `apps/web/src` | Makes the sample pictures, video, spreadsheet and Word file on the device |
| `lib/seo/steps.ts` | `apps/web/src` | Writes the how-to steps from the same labels as the page |

All fields are optional and only about looks, so workflows, presets, the wheel and saved links are not affected. No new dependency was added.

## 5. Feedback, coffee and search copy

**Feedback**
- A clear button in the sidebar, and in the top bar on phones.
- "Did this work for you?" after a result. **No** opens the form with the tool filled in. **Yes** only says thanks: counting it would need tracking or a new service, and you asked for neither.
- An error can be reported from where it happens. File names, typed text and results are left out, and the person sees what is sent.
- Tested against a made-up address. Nothing was sent to the real channel.

**Coffee**
- One fixed row in the sidebar with its own tint, and a cup in the top bar on phones. It never opens by itself. The old timer and its four tests are gone, because there is no timer left to test.

**Search copy**
- Steps on every tool page are written from the page's own labels, so they cannot say "press Run" any more. A test looks for that in all copy.
- Headings, intros and questions were gone through for all tools. 38 headings had lost their capitals ("url", "sql", "github").
- No address was changed or removed, and `vercel.json` was not touched.
- There is no search data in the repository. The words were chosen for clear wording, **not** from search volumes.

## 6. Bugs found and fixed

**Wrong results**

| Tool | What was wrong |
|---|---|
| PDF to Images and all tools that draw PDF pages | Text could come out as wrong letters or be missing when the PDF carries its own fonts, as most do |
| Password Strength Checker | Said "Fair" for a password that falls in 3 seconds |
| JSON to Kotlin | With Gson it used a type without importing it, so the code did not compile |
| Social picture makers | A long word was cut in two instead of making the text smaller |
| Letter and Emoji Favicon | The SVG icon ignored the chosen font |

**Broken or confusing**
- Sideways scrolling on phones: Merge PDF, Resume, Invoice, Social Character Counter.
- Short PDFs said "Preview unavailable".
- Notes some tools give along with a file were never shown, such as "skipped 2 files" or "may look soft".
- Columns ran together in the colour, revenue, video and sentence reports.
- The Image Compressor example saved 0%.
- The bill total was rounded without saying so, and printed "Paid by upi".
- JSON errors did not say when the mistake is an extra comma.
- Two video errors told people to press a Run button.
- The copy said Image Compressor never returns a PNG, which is wrong.
- PDF previews could not be scrolled with the keyboard, and progress bars had no name.

**Found in the new pages while testing, and fixed before you saw them**
- The before/after slider put a turned picture next to an upright one.
- On a phone the result pulled the page to itself on every move of a slider.
- The Search label ran over its button on a phone.
- A Markdown preview could load pictures from other people's servers. The preview now blocks that.
- Error messages could repeat everything that was pasted. They now quote a few words.
- An error stayed on screen after the box was emptied.
- A damaged picture showed a broken-image icon. It now says what is wrong.
- JSON to Go, Python, Swift, Kotlin and XML said "Unexpected token". They now name the line and the mistake.
- A table row with thousands of cells made the page very slow.
- A live tool that takes long, such as a runaway pattern in Regex Tester, had no Cancel.
- The Resume form was cut off at the right on phones once the example was loaded.

## 7. What was tested, and the results

Everything ran on a Linux machine in Chromium.

| Check | Result |
|---|---|
| Unit tests | core 7, workflows 16, web 126, tools 1,965 passed. 7 in tools skipped |
| Type checks, web build | pass |
| Browser tests | 446 tests: 444 pass, 2 skipped (they were skipped before) |
| Every tool page at 390 px, light: opens, example runs, result shows, main button is named, no console error, nothing scrolls sideways | all 622 pass (PDF Editor, the 623rd, has its own browser test). PowerPoint to PDF has no sample, so only its first screen was checked |
| Every tool page at 1280 px, light, same check | all 622 opened. What it found is fixed |
| Junk text, 150,000 characters, an emptied box, a file of the wrong kind and a damaged file, in every tool that takes them (622 pages) | no crash, no lost input. Five things found and fixed, listed in section 6 |
| 110 tools at 1280 px, dark | pass, and looked at |
| 12 tools, at least one of each layout, at 390, 768, 1280 and 1600 px | pass |
| Accessibility scan (axe, WCAG 2 A and AA) on the main pages, each layout and the editors, light and dark | nothing found |
| Background Remover: ask, remove, colour, fix edges, download, at 1280 and 390 px | pass with the 42 MB model |
| The 13 editors at 390 px | open, sample loads, nothing scrolls sideways. A cut-off Resume form was found and fixed |
| Options | No key and no default changed in any tool, compared with `main` |

**What this does not prove.** The page check shows that a tool runs on its example. It does not prove that each answer is right: that is the job of the unit tests, which most but not all tools have for more than one input. The pictures were looked at in contact sheets, so a small flaw in a single tool can still be there. Close looks, one tool at a time with other input, were done for the 11 tools marked "one by one" in `TOOLS_UX.md`, **not for five tools in every category** as the brief asked. Scripts covered the rest. No real person has tried the new pages yet, as far as I know.

**Changed tests.** Tests that pressed "Run" or read the old result block now use the new pages through one helper, `e2e/tool.ts`. They still open the saved files and check the content. Four tests of the coffee timer were removed together with the timer. No test was skipped or weakened to pass.

## 8. Not done, not tested or uncertain

**Not tested**
- Safari, Firefox, the desktop app and real phones. Everything ran in Chromium on Linux, with the phone size emulated.
- The 94 MB and 451 MB background models. The test machine cannot reach Hugging Face. Only the 42 MB one ran for real; the larger ones were checked up to the download and its fallback.
- Real people. An agent that did not know the design tried the first eight tools. That is a model, not user testing.
- The effect on search traffic. Nobody can know that before it is live.

**Known limits, left as they are**
- Contrast Checker does not run its own example.
- PowerPoint to PDF has no example, because nothing here can make a PowerPoint file.
- JSON to Swift uses `AnyCodable`, which Swift does not have by itself.
- The currency choice in Packing Slip changes nothing.
- The guides in the social picture makers are drawn into the download. The label now says so.
- A signature is placed by numbers, not by dragging on the page.
- Page Organizer and PDF Annotator still take a typed list.
- Video to GIF, Change Video Speed and Video Frame Extractor have no drag handles for start and end.
- Text Diff compares two texts in one box, with `===` between them, or two files.
- File Joiner cannot notice that the last part is missing.
- `tranche5.spec` "XML to JSON" failed now and then before this branch (4 of 60 runs).

**Facts to have checked by someone who knows.** They were in the tools or written from general knowledge, not looked up in the law: the revenue stamp above ₹5,000, the landlord's PAN above ₹1 lakh rent a year, and HRA relief only under the old tax regime.

## 9. Decisions for you

1. **Merge?** `release.yml` runs on each push to `main` and publishes desktop builds when the repository has no release for the current version, 0.2.2. If Actions is on where you merge, merging can start a release.
2. **Count "Yes" answers?** Options: leave it as it is; count on the device only, which you would never see; or count page events in the Umami account you already use, which has to be written in the privacy text.
3. **The three tax facts above.** Keep, reword or remove.
4. **Coffee.** It is visible all the time now. If it is still too quiet or too loud, the colour of one row decides it.

## 10. Ten minutes to try it yourself

Open the preview, or run `pnpm --filter @flick/web build` and serve `apps/web/out`.

| Minute | Page | Try |
|---|---|---|
| 1 | `/tools/background-remover/` | Drop a photo. Move the slider. Press **Fix the edges** |
| 2 | `/tools/image-cropper/` | **Try an example**, choose **Draw it**, drag the box |
| 3 | `/tools/pdf-reorder-pages/` | Drop a PDF and drag the pages |
| 4 | `/tools/emi-calculator/` | Move a slider. Change years to months |
| 5 | `/tools/receipt-generator/` | It opens empty beside a sample. Fill in one line |
| 6 | `/tools/totp-generator/` | **Try an example** and watch the code count down |
| 7 | `/tools/json-formatter/` | Paste broken JSON and read what it says |
| 8 | `/tools/http-status-codes/` | Type 404 |
| 9 | Any tool, on your phone | Is the button there without scrolling? Try dark mode |
| 10 | Any tool | Press **No** under "Did this work for you?" and see what would be sent. Look at the coffee row |
