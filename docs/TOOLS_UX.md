# Making every tool easy to understand

Status: **done in code for all 636 tools**, on `feat/tools-ux`, not merged. 623 tools have a page made for their kind of job; 13 have their own editor, which was gone through too. The short version for the owner is `docs/TOOLS_UX_REVIEW.md`.

## What the old pages got wrong

From looking at 30 tools of every kind at 1280 and 390 px wide.

1. **One page for every job.** A loan calculator, a bill and a PDF merger all had the same input, options, Run and Result blocks.
2. **"Run" says nothing.** The button did not name the task, and on phones it was often below the fold.
3. **Results were hard to spot.** Calculators answered in a block of code-style text. File tools buried the one useful fact ("pages: 5", "saved: 0%") in small grey chips.
4. **Options were shown as stored.** "Max width (0 = keep)", "Items, one per line: name | quantity | price", and the first six options visible whatever they were.
5. **Documents opened filled with a made-up shop or employee**, which could end up on a real bill.
6. **The Background Remover asked about models first.** Quality modes, cut-off and softness came before the photo.
7. **The feedback button was small grey text**, and on phones it was inside the menu.

Broken things found on the way:

| Problem | State |
|---|---|
| Merge PDF scrolled sideways by 180 px on a phone once it had a result | fixed |
| Short PDFs showed "Preview unavailable for this PDF" (seen on Salary Slip): the preview asked for pages that do not exist | fixed for all tools |
| The Image Compressor example saved 0% | fixed |
| EMI heading started with a small letter | fixed |
| Merge PDF, Image Compressor and others told people to "Run it" in the search text | fixed everywhere; a test looks for "Run" in all copy |
| Two Image Compressor answers were wrong: they said a PNG never stays a PNG | fixed |
| Contrast Checker cannot run its own example | open, for its category |
| PDF to Images, previews and other tools that draw PDF pages: embedded fonts came out as wrong letters or not at all | fixed at the source (`pdfjs.ts`), with a browser test |
| Password Strength Checker said "Fair" for a password that falls in 3 seconds | fixed, with a test |
| `tranche5.spec` "XML to JSON" fails now and then (4 of 60 runs on the untouched build) | open, was there before |

## How it works now

- `packages/core/src/types.ts`: `ToolDefinition.ui` (layout, button name, words), `OptionField.ui` (control, unit, help, group, required, more, showIf) and `ToolOutput.view` (answer, verdict, list, headline). All optional. `text`, `files` and `meta` did not change, so workflows and the wheel are unaffected.
- `packages/tools/src/ui/<category>.ts`: one entry per tool. Every tool needs one: the old page is deleted and `ui.test.ts` fails when an entry is missing. Option keys and defaults are never changed here, so presets and saved links keep working.
- `packages/tools/src/ui/layouts.ts`: the layout of all 636 tools. `ui.test.ts` fails if a tool is missing, listed twice, or disagrees with its entry.
- `apps/web/src/components/tool/`: `use-session.ts` (behaviour), `fields.tsx` (controls), `results.tsx`, `page.tsx` (layouts), `after.tsx` (feedback question, errors, next steps).

For a new tool see `docs/ADDING_A_TOOL.md`.

## Try-out by a fresh agent

An agent that knew nothing about the design did one task in each of the first eight tools, going only by what was on screen. It finished all eight. **This is not user testing**: it is a model, using scripts and screenshots.

| It got stuck on | What changed |
|---|---|
| Garbled or blank PDF previews | the font fault above |
| An old password or EMI could be copied just after a change | Copy waits and the old result dims until the new one is there |
| "ABC", "123", "#$&" | Capitals, Numbers, Symbols |
| "How many at once" hidden under More settings | now visible |
| JSON error below the fold on a phone, its marker out of line, no mention of the extra comma | shorter input box, fixed-width marker, plain wording |
| The bill total was rounded without saying so | "Rounded from ₹52.50" next to the total |
| Two WebP choices that sounded the same | "Pick for me: WebP where possible" and "WebP" |
| "Pick a mode" pointed at nothing on screen | names More settings and Quality |
| "Fair" for a weak password, advice that missed the cause | new thresholds, tips match the problems |

The coffee card used to open 2.5 seconds after the first visit and cover the bottom of a phone screen. It is now one fixed row in the sidebar and never opens by itself.

## Not tested

- The 94 MB and 451 MB background models: the test machine cannot reach Hugging Face. Only the 42 MB model ran for real. The larger ones were checked up to the download and its fallback.
- Safari, Firefox, the desktop app and real phones. Everything ran in Chromium.
- There is no search data in this repository, so the search copy is based on clear wording, not on volumes.

## The layouts

- **file**: a big drop area, then files on the left and the result on the right.
- **visual**: the picture or page is the main thing, with a live preview.
- **text**: two boxes side by side, live.
- **calculator**: a few inputs, one large answer, the breakdown below.
- **generator**: the result first, "Make another" next to Copy.
- **document**: a form in sections with a live preview. A marked sample is shown until the person types; it cannot be downloaded.
- **check**: the verdict first, then why, then how to fix it.
- **lookup** (added to the seven): six reference lists such as HTTP status codes, which only need a search box.
- **editor**: the 13 tools with their own full screen.

| Layout | Tools |
|---|---|
| file | 108 |
| visual | 120 |
| text | 148 |
| calculator | 110 |
| generator | 39 |
| document | 21 |
| check | 71 |
| lookup | 6 |
| editor | 13 |
| **Total** | **636** |

## Every tool

**What changed** is read from the tool's definition before and after, so it cannot claim something that is not there. No option key and no default changed in any of the 636 tools: presets, workflows and saved links give what they gave before.

**Checked** means:
- **page check**: opened in Chromium at 1280 and 390 px, the example run, and looked for a result, the main button, errors in the console and sideways scrolling. Then given junk text, 150,000 characters, a wrong file or a damaged file, whichever it takes. A picture of the page was looked at in a contact sheet, which finds broken layouts but not every detail.
- **browser test**: named in a test in `e2e/`, which uses the page the way a person does and checks what comes out.
- **one by one**: also opened by itself in Chromium with other input, and its pictures looked at closely. No person has tried it yet.
- **editor test**: the 13 editors, opened at 1280 and 390 px with their sample.

What each tool works out is covered by the unit tests in `packages/tools`.

### developer (89)

| Tool | Id | Layout | What changed | Checked |
|---|---|---|---|---|
| JSON Formatter | `json-formatter` | text | “Format JSON” instead of Run, live; 3 clearer labels | page check, browser test, one by one |
| Base64 Encode / Decode | `base64` | text | “Convert” instead of Run, live; 2 clearer labels | page check, browser test |
| URL Encode / Decode | `url-encoder` | text | “Convert” instead of Run, live; 2 clearer labels | page check |
| HTML Entities | `html-entities` | text | “Convert” instead of Run, live; 2 clearer labels | page check |
| UUID Generator | `uuid-generator` | generator | “New UUID” instead of Run, live; 5 clearer labels; − / + buttons; 4 under More settings | page check, browser test |
| JWT Decoder | `jwt-decoder` | check | “Read token” instead of Run, live | page check |
| Regex Tester | `regex-tester` | check | “Test pattern” instead of Run, live | page check, browser test, one by one |
| Timestamp Converter | `timestamp-converter` | calculator | “Convert” instead of Run, live | page check |
| Text Diff | `text-diff` | check | “Compare” instead of Run, live; 1 clearer label | page check |
| YAML ⇄ JSON | `yaml-json` | text | “Convert” instead of Run, live | page check |
| Number Base Converter | `number-base-converter` | calculator | “Convert” instead of Run, live; 1 clearer label | page check |
| Regex Patterns | `regex-patterns` | lookup | “Find a pattern” instead of Run, live; starts with sample words | page check |
| Base64 Decoder | `base64-decoder` | text | “Decode Base64” instead of Run, live; 1 clearer label | page check |
| URL Decoder | `url-decoder` | text | “Decode link” instead of Run, live; 2 clearer labels | page check |
| HTML Encoder | `html-encoder` | text | “Encode HTML” instead of Run, live; 2 clearer labels | page check |
| HTML Decoder | `html-decoder` | text | “Decode HTML” instead of Run, live | page check |
| Nano ID Generator | `nano-id-generator` | generator | “New ID” instead of Run, live; 2 clearer labels; slider, − / + buttons; 1 under More settings | page check |
| SQL Formatter | `sql-formatter` | text | “Format SQL” instead of Run, live; 2 clearer labels | page check |
| SQL Minifier | `sql-minifier` | text | “Shrink SQL” instead of Run, live | page check |
| XML Formatter | `xml-formatter` | text | “Format XML” instead of Run, live; 3 clearer labels | page check |
| XML Validator | `xml-validator` | check | “Check XML” instead of Run, live | page check |
| YAML Formatter | `yaml-formatter` | text | “Tidy YAML” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| Cron Expression Helper | `cron-expression-helper` | calculator | “Explain schedule” instead of Run, live; 2 clearer labels; − / + buttons | page check |
| HTTP Status Codes | `http-status-codes` | lookup | “Look it up” instead of Run, live | page check, browser test |
| MIME Type Lookup | `mime-type-lookup` | lookup | “Look it up” instead of Run, live | page check |
| User-Agent Inspector | `user-agent-inspector` | check | “Read it” instead of Run, live | page check |
| Browser Info | `browser-info` | check | “Show details” instead of Run, live | page check |
| Hex Encoder | `hex-encoder` | text | “Convert to hex” instead of Run, live; 2 clearer labels | page check |
| Hex Decoder | `hex-decoder` | text | “Decode hex” instead of Run, live | page check |
| Text to Binary Converter | `text-binary-converter` | text | “Convert” instead of Run, live | page check |
| Text to ASCII Codes | `text-ascii-codes` | text | “Convert” instead of Run, live; 1 clearer label | page check |
| Text to Octal Converter | `text-octal-converter` | text | “Convert” instead of Run, live | page check |
| Unicode Escape Converter | `unicode-escape-converter` | text | “Convert” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| Text to Unicode Code Points | `text-unicode-code-points` | text | “Convert” instead of Run, live | page check |
| Base32 Encode / Decode | `base32-encode-decode` | text | “Convert” instead of Run, live; 1 clearer label | page check |
| ROT13 | `rot13` | text | “Scramble text” instead of Run, live; 1 clearer label; slider | page check |
| Morse Code Translator | `morse-code-translator` | text | “Translate” instead of Run, live | page check |
| Unicode Character Inspector | `unicode-character-inspector` | check | “Inspect characters” instead of Run, live | page check |
| URL Parser | `url-parser` | check | “Split link” instead of Run, live | page check |
| URL Cleaner | `url-cleaner` | text | “Clean links” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| UTM Cleaner | `utm-cleaner` | text | “Remove UTM tags” instead of Run, live | page check |
| Query String Builder | `query-string-builder` | text | “Build query” instead of Run, live; 2 clearer labels | page check |
| Query String Parser | `query-string-parser` | text | “Read parameters” instead of Run, live | page check |
| UTM Link Builder | `utm-link-builder` | generator | “Copy link” instead of Run, live; 6 clearer labels; 3 under More settings | page check |
| cURL Converter | `curl-converter` | text | “Convert command” instead of Run, live; 1 clearer label | page check |
| cURL Generator | `curl-generator` | generator | “Copy command” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| fetch() Code Generator | `fetch-code-generator` | text | “Write fetch code” instead of Run, live | page check |
| Axios Code Generator | `axios-code-generator` | text | “Write Axios code” instead of Run, live | page check |
| HTTPie Command Generator | `httpie-command-generator` | text | “Write command” instead of Run, live | page check |
| HTTP Headers Reference | `http-headers-reference` | lookup | “Look it up” instead of Run, live; 1 clearer label | page check |
| Git Command Reference | `git-command-reference` | lookup | “Find a command” instead of Run, live | page check |
| ASCII Table | `ascii-table` | lookup | “Look it up” instead of Run, live; 1 clearer label | page check |
| Gitignore Generator | `gitignore-generator` | document | “Copy .gitignore” instead of Run, live; 2 clearer labels | page check |
| Conventional Commit Builder | `conventional-commit-builder` | document | “Copy message” instead of Run, live; 4 clearer labels | page check |
| Git Branch Name Generator | `git-branch-name-generator` | generator | “Copy name” instead of Run, live; 3 clearer labels; 1 under More settings | page check |
| SemVer Calculator | `semver-calculator` | calculator | “Work it out” instead of Run, live; 2 clearer labels | page check |
| SemVer Parser | `semver-parser` | check | “Read version” instead of Run, live | page check |
| GitHub URL Parser | `github-url-parser` | check | “Read link” instead of Run, live | page check |
| SQL INSERT Generator | `sql-insert-generator` | text | “Write INSERTs” instead of Run, live; 2 clearer labels; 3 under More settings | page check |
| SQL IN Clause Generator | `sql-in-clause-generator` | text | “Write IN list” instead of Run, live; 3 clearer labels; 3 under More settings | page check |
| Regex Escape | `regex-escape` | text | “Escape text” instead of Run, live; 2 clearer labels | page check |
| Regex Splitter | `regex-splitter` | text | “Split text” instead of Run, live; 6 clearer labels; 2 under More settings | page check |
| Regex Match Extractor | `regex-match-extractor` | text | “Pull out matches” instead of Run, live; 4 clearer labels; 1 under More settings | page check |
| chmod Calculator | `chmod-calculator` | calculator | “Work it out” instead of Run, live; 13 clearer labels; 4 under More settings | page check |
| HTML Formatter | `html-formatter` | text | “Format HTML” instead of Run, live; 1 clearer label | page check |
| HTML Minifier | `html-minifier` | text | “Shrink HTML” instead of Run, live; 1 clearer label | page check |
| CSS Formatter | `css-formatter` | text | “Format CSS” instead of Run, live; 3 clearer labels | page check |
| CSS Minifier | `css-minifier` | text | “Shrink CSS” instead of Run, live; 1 clearer label | page check |
| JWT Generator / Signer | `jwt-signer` | text | “Sign token” instead of Run, live; 5 clearer labels; 3 under More settings | page check |
| Subnet / CIDR Calculator | `subnet-cidr-calculator` | calculator | “Work it out” instead of Run, live | page check |
| Subnet Splitter | `subnet-splitter` | calculator | “Split network” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| IP Range to CIDR | `ip-range-to-cidr` | calculator | “Convert range” instead of Run, live | page check |
| IPv6 Calculator | `ipv6-calculator` | calculator | “Work it out” instead of Run, live | page check |
| IP Address Converter | `ip-address-converter` | calculator | “Convert” instead of Run, live | page check |
| Code to Image | `code-to-image` | visual | “Download picture” instead of Run, live; 5 clearer labels; colour picker, slider; 3 under More settings | page check |
| Card Number Validator (Luhn) | `luhn-checker` | check | “Check the number” instead of Run, live | page check |
| JSON to Go Struct | `json-to-go` | text | “Write Go code” instead of Run, live; 1 clearer label | page check |
| JSON to Python Dataclass | `json-to-python` | text | “Write Python code” instead of Run, live; 1 clearer label | page check |
| JSON to Swift Codable | `json-to-swift` | text | “Write Swift code” instead of Run, live; 1 clearer label | page check |
| JSON to Kotlin Data Class | `json-to-kotlin` | text | “Write Kotlin code” instead of Run, live; 2 clearer labels | page check |
| Open Graph Tag Generator | `open-graph-generator` | document | “Copy tags” instead of Run, live; 6 clearer labels; starts with sample words | page check |
| Meta Tag Generator | `meta-tag-generator` | document | “Copy tags” instead of Run, live; 3 clearer labels; colour picker; starts with sample words | page check |
| Robots.txt Generator | `robots-txt-generator` | document | “Download robots.txt” instead of Run, live; 6 clearer labels; starts with sample words | page check |
| .env File Formatter | `env-file-formatter` | text | “Tidy file” instead of Run, live; 2 clearer labels | page check, browser test |
| SVG to React Component | `svg-to-jsx` | text | “Make component” instead of Run, live; 2 clearer labels; 1 under More settings | page check, browser test |
| Content Security Policy Builder | `csp-builder` | document | “Copy policy” instead of Run, live; 15 clearer labels; starts with sample words | page check, browser test |
| XML to JSON | `xml-to-json` | text | “Convert to JSON” instead of Run, live; 3 clearer labels; 1 under More settings | page check, browser test |
| JSON to XML | `json-to-xml` | text | “Convert to XML” instead of Run, live; 3 clearer labels; 1 under More settings | page check |
| CSV to Markdown Table | `csv-to-markdown-table` | text | “Make table” instead of Run, live; 3 clearer labels; 1 under More settings | page check |

### data (44)

| Tool | Id | Layout | What changed | Checked |
|---|---|---|---|---|
| JSON to CSV | `json-to-csv` | text | “Convert to CSV” instead of Run, live; 1 clearer label | page check |
| CSV to JSON | `csv-to-json` | text | “Convert to JSON” instead of Run, live; 2 clearer labels | page check |
| CSV Studio | `csv-studio` | text | “Clean the CSV” instead of Run, live; 7 clearer labels; 1 under More settings | page check |
| JSON Studio | `json-studio` | text | “Convert the JSON” instead of Run, live; 1 clearer label | page check |
| CSV Analyzer | `csv-analyzer` | check | “Look at the columns” instead of Run, live; 1 clearer label; 1 under More settings | page check |
| CSV Cleaner | `csv-cleaner` | text | “Clean the CSV” instead of Run, live; 8 clearer labels; 4 under More settings | page check |
| CSV Charts | `csv-charts` | visual | “Download chart” instead of Run, live; 6 clearer labels; slider; 1 under More settings | page check |
| Duplicate Row Finder | `duplicate-row-finder` | check | “Find repeated rows” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| Missing Value Analyzer | `missing-value-analyzer` | check | “Find the gaps” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| Column Splitter | `column-splitter` | text | “Split the column” instead of Run, live; 4 clearer labels; 2 under More settings | page check |
| Column Merger | `column-merger` | text | “Join the columns” instead of Run, live; 4 clearer labels; 1 under More settings | page check |
| Sort & Filter Data | `sort-filter-data` | text | “Sort and filter” instead of Run, live; 5 clearer labels; 2 under More settings | page check |
| JSON Validator | `json-validator` | check | “Check JSON” instead of Run, live | page check |
| JSON Viewer | `json-viewer` | text | “Show as a tree” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| JSON Schema Generator | `json-schema-generator` | text | “Write the schema” instead of Run, live; 2 clearer labels | page check |
| JSON Diff | `json-diff` | check | “Compare” instead of Run, live | page check |
| TSV to CSV | `tsv-to-csv` | text | “Convert to CSV” instead of Run, live | page check |
| CSV to TSV | `csv-to-tsv` | text | “Convert to TSV” instead of Run, live; 1 clearer label; 1 under More settings | page check |
| CSV Delimiter Converter | `csv-delimiter-converter` | text | “Change the separator” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| CSV Validator | `csv-validator` | check | “Check CSV” instead of Run, live; 1 clearer label; 1 under More settings | page check |
| CSV Formatter | `csv-formatter` | text | “Tidy the CSV” instead of Run, live; 4 clearer labels; 2 under More settings | page check |
| Statistics Calculator | `statistics-calculator` | calculator | “Work it out” instead of Run, live | page check |
| Standard Deviation Calculator | `standard-deviation-calculator` | calculator | “Work it out” instead of Run, live | page check |
| Percentile Calculator | `percentile-calculator` | calculator | “Work it out” instead of Run, live; 1 clearer label | page check |
| JSON Minifier | `json-minifier` | text | “Make it compact” instead of Run, live | page check |
| JSON Sort Keys | `json-sort-keys` | text | “Sort the keys” instead of Run, live; 3 clearer labels; 1 under More settings | page check |
| JSON Flatten | `json-flatten` | text | “Flatten JSON” instead of Run, live; 3 clearer labels; 1 under More settings | page check |
| JSON Unflatten | `json-unflatten` | text | “Rebuild JSON” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| JSON Escape | `json-escape` | text | “Escape the text” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| JSON Unescape | `json-unescape` | text | “Unescape the text” instead of Run, live | page check |
| JSONPath Tester | `jsonpath-tester` | text | “Find matches” instead of Run, live | page check |
| JSON to TypeScript | `json-to-typescript` | text | “Write the types” instead of Run, live | page check |
| CSV to SQL INSERT | `csv-to-sql-insert` | text | “Write the SQL” instead of Run, live; 4 clearer labels; 3 under More settings | page check |
| JSON to SQL INSERT | `json-to-sql-insert` | text | “Write the SQL” instead of Run, live; 3 clearer labels; 2 under More settings | page check |
| Mock Data Generator | `mock-data-generator` | generator | “Copy the data” instead of Run, live; 4 clearer labels; slider; 1 under More settings | page check |
| Mock JSON Generator | `mock-json-generator` | generator | “Copy the JSON” instead of Run, live; 2 clearer labels; slider; 1 under More settings | page check |
| Mock CSV Generator | `mock-csv-generator` | generator | “Copy the CSV” instead of Run, live; 4 clearer labels; slider; 2 under More settings | page check |
| CSV to Excel | `csv-to-excel` | text | “Convert to Excel” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| Excel to CSV | `excel-to-csv` | file | “Convert to CSV” instead of Run; 2 clearer labels; 1 under More settings | page check |
| Compare Two CSVs | `csv-compare` | check | “Compare the files” instead of Run, live; 1 clearer label; starts with sample words | page check, browser test |
| Transpose CSV (Rows to Columns) | `csv-transpose` | text | “Flip the table” instead of Run, live; 1 clearer label; 1 under More settings | page check, browser test |
| Unpivot CSV (Wide to Long) | `csv-unpivot` | text | “Turn columns into rows” instead of Run, live; 6 clearer labels; 2 under More settings; starts with sample words | page check, browser test |
| CSV Group By and Pivot | `csv-group-by` | text | “Add it up” instead of Run, live; 4 clearer labels; 1 under More settings; starts with sample words | page check, browser test |
| Join Two CSVs (VLOOKUP) | `csv-join` | file | “Join the files” instead of Run; 4 clearer labels; 1 under More settings; starts with sample words | page check |

### security (23)

| Tool | Id | Layout | What changed | Checked |
|---|---|---|---|---|
| Hash Generator | `hash-generator` | text | “Make hashes” instead of Run, live; 1 clearer label | page check |
| Password Generator | `password-generator` | generator | “Make another” instead of Run, live; 4 clearer labels; slider, − / + buttons; 1 under More settings; starts with sample words | page check, browser test, one by one |
| Secret Key Generator | `secret-key-generator` | generator | “Make another” instead of Run, live; 2 clearer labels; slider | page check |
| Encrypt Text | `encrypt-text` | text | “Lock text” instead of Run | page check |
| Decrypt Text | `decrypt-text` | text | “Unlock text” instead of Run | page check |
| Passphrase Generator | `passphrase-generator` | generator | “Make another” instead of Run, live; 5 clearer labels; slider, − / + buttons; starts with sample words | page check |
| Random String Generator | `random-string-generator` | generator | “Make another” instead of Run, live; 6 clearer labels; slider, − / + buttons; 2 under More settings; starts with sample words | page check |
| EXIF Viewer | `exif-viewer` | check | “Check photos” instead of Run, live | page check |
| EXIF Remover | `exif-remover` | file | “Remove hidden details” instead of Run; 2 clearer labels | page check, browser test |
| Text Redactor | `text-redactor` | text | “Hide private details” instead of Run, live; 4 clearer labels | page check |
| Token Inspector | `token-inspector` | check | “Check the token” instead of Run, live; 2 clearer labels; 2 under More settings | page check |
| Random Hex Generator | `random-hex-generator` | generator | “Make another” instead of Run, live; 4 clearer labels; slider, − / + buttons; starts with sample words | page check |
| Random Base64 / Key Generator | `random-base64-key-generator` | generator | “Make another” instead of Run, live; 4 clearer labels; slider, − / + buttons; 1 under More settings; starts with sample words | page check |
| PIN Generator | `pin-generator` | generator | “Make another” instead of Run, live; 3 clearer labels; − / + buttons; starts with sample words | page check |
| Encrypt File | `encrypt-file` | file | “Lock files” instead of Run | page check |
| Decrypt File | `decrypt-file` | file | “Unlock files” instead of Run | page check |
| 2FA Code Generator (TOTP) | `totp-generator` | generator | “Copy” instead of Run, live; 4 clearer labels; − / + buttons; 4 under More settings | page check |
| Key Pair Generator | `key-pair-generator` | generator | “Make a key pair” instead of Run; 1 clearer label | page check |
| SSH Key Generator | `ssh-key-generator` | generator | “Make SSH keys” instead of Run; 1 clearer label | page check |
| RSA Key Generator | `rsa-key-generator` | generator | “Make RSA keys” instead of Run; 1 clearer label | page check |
| Privacy Risk Scanner | `privacy-risk-scanner` | check | “Check for private details” instead of Run, live | page check |
| Password Strength Checker | `password-strength-checker` | check | “Check password” instead of Run, live | page check, browser test, one by one |
| HMAC Generator | `hmac-generator` | text | “Sign message” instead of Run, live; 3 clearer labels; 2 under More settings | page check |

### text (72)

| Tool | Id | Layout | What changed | Checked |
|---|---|---|---|---|
| Case Converter | `case-converter` | text | “Change the style” instead of Run, live; 1 clearer label | page check |
| Slug Generator | `slug-generator` | text | “Make slugs” instead of Run, live; 1 clearer label | page check, browser test |
| Word Counter | `word-counter` | check | “Count the words” instead of Run, live | page check |
| Sort Lines | `sort-lines` | text | “Sort the list” instead of Run, live; 1 clearer label; 1 under More settings | page check |
| Remove Duplicate Lines | `remove-duplicate-lines` | text | “Remove repeats” instead of Run, live; 1 clearer label | page check |
| Remove Empty Lines | `remove-empty-lines` | text | “Remove empty lines” instead of Run, live; 1 clearer label | page check |
| Reverse Lines | `reverse-lines` | text | “Reverse the list” instead of Run, live | page check |
| Find and Replace | `find-replace` | text | “Replace all” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| Extract Emails | `extract-emails` | text | “Find emails” instead of Run, live; 1 clearer label | page check |
| Extract URLs | `extract-urls` | text | “Find links” instead of Run, live; 1 clearer label | page check |
| Markdown Editor | `markdown-editor` | text | “Convert to HTML” instead of Run, live; 1 clearer label | page check |
| Markdown Preview | `markdown-preview` | text | “Make a web page” instead of Run, live | page check |
| Text Cleaner | `text-cleaner` | text | “Clean the text” instead of Run, live; 6 clearer labels | page check |
| Text Analyzer | `text-analyzer` | check | “Look at the text” instead of Run, live | page check |
| Character Counter | `character-counter` | check | “Count characters” instead of Run, live | page check |
| Reading Time | `reading-time-calculator` | check | “Work out the time” instead of Run, live; 2 clearer labels; slider | page check |
| Extract Hashtags | `extract-hashtags` | text | “Find hashtags” instead of Run, live; 2 clearer labels | page check |
| Extract Mentions | `extract-mentions` | text | “Find mentions” instead of Run, live; 2 clearer labels | page check |
| camelCase | `camelcase-converter` | text | “Change to camelCase” instead of Run, live | page check |
| PascalCase | `pascalcase-converter` | text | “Change to PascalCase” instead of Run, live | page check |
| snake_case | `snakecase-converter` | text | “Change to snake_case” instead of Run, live | page check |
| kebab-case | `kebabcase-converter` | text | “Change to kebab-case” instead of Run, live | page check |
| CONSTANT_CASE | `constant-case-converter` | text | “Change to CONSTANT_CASE” instead of Run, live | page check |
| dot.case | `dotcase-converter` | text | “Change to dot.case” instead of Run, live | page check |
| path/case | `pathcase-converter` | text | “Change to path/case” instead of Run, live | page check |
| lowercase | `lowercase-converter` | text | “Make it lowercase” instead of Run, live | page check |
| UPPERCASE | `uppercase-converter` | text | “Make it uppercase” instead of Run, live | page check |
| Title Case | `title-case-converter` | text | “Capitalise each word” instead of Run, live | page check |
| Sentence case | `sentence-case-converter` | text | “Fix the capitals” instead of Run, live | page check |
| Lorem Ipsum | `lorem-ipsum-generator` | generator | “Copy the text” instead of Run, live; 2 clearer labels; − / + buttons; 1 under More settings | page check |
| Line Numbers | `line-numbers` | text | “Number the lines” instead of Run, live; 3 clearer labels; 1 under More settings | page check |
| Whitespace Visualizer | `whitespace-visualizer` | text | “Show hidden characters” instead of Run, live | page check |
| Markdown to HTML | `markdown-to-html` | text | “Convert to HTML” instead of Run, live; 1 clearer label | page check |
| HTML to Markdown | `html-to-markdown` | text | “Convert to Markdown” instead of Run, live | page check |
| Markdown TOC Generator | `markdown-toc-generator` | text | “Make the contents list” instead of Run, live; 3 clearer labels; − / + buttons | page check |
| Markdown Link Extractor | `markdown-link-extractor` | text | “Find links” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| Markdown Formatter | `markdown-formatter` | text | “Tidy the Markdown” instead of Run, live | page check |
| Duplicate Word Finder | `duplicate-word-finder` | check | “Find repeated words” instead of Run, live; 2 clearer labels; − / + buttons | page check |
| Repeated Phrase Finder | `repeated-phrase-finder` | check | “Find repeated phrases” instead of Run, live; 2 clearer labels; − / + buttons | page check |
| Shuffle Lines | `shuffle-lines` | text | “Shuffle the list” instead of Run, live; 2 clearer labels | page check |
| Trim Whitespace | `trim-whitespace` | text | “Trim the lines” instead of Run, live; 1 clearer label | page check |
| Remove Extra Spaces | `remove-extra-spaces` | text | “Remove extra spaces” instead of Run, live; 2 clearer labels | page check |
| Strip HTML Tags | `strip-html-tags` | text | “Get the text” instead of Run, live; 1 clearer label | page check |
| Smart Quotes to Straight | `smart-quotes-to-straight` | text | “Straighten the quotes” instead of Run, live; 1 clearer label | page check |
| Extract Numbers | `extract-numbers` | text | “Find numbers” instead of Run, live; 2 clearer labels | page check |
| Extract Phone Numbers | `extract-phone-numbers` | text | “Find phone numbers” instead of Run, live; 2 clearer labels | page check |
| Sentence Counter | `sentence-counter` | check | “Count sentences” instead of Run, live | page check |
| Paragraph Counter | `paragraph-counter` | check | “Count paragraphs” instead of Run, live | page check |
| Line Counter | `line-counter` | check | “Count lines” instead of Run, live | page check |
| Markdown Diff | `markdown-diff` | check | “Compare” instead of Run, live; 1 clearer label | page check |
| Fancy Text Generator | `fancy-text-generator` | text | “Copy a style” instead of Run, live | page check |
| Bold Text Generator | `bold-text-generator` | text | “Make it bold” instead of Run, live | page check |
| Italic Text Generator | `italic-text-generator` | text | “Make it italic” instead of Run, live | page check |
| Cursive Text Generator | `cursive-text-generator` | text | “Make it cursive” instead of Run, live | page check |
| Strikethrough Text | `strikethrough-text` | text | “Cross it out” instead of Run, live | page check |
| Upside Down Text | `upside-down-text` | text | “Turn it upside down” instead of Run, live | page check |
| Small Caps Text | `small-caps-text` | text | “Make small capitals” instead of Run, live | page check |
| Bubble Text | `bubble-text` | text | “Put letters in bubbles” instead of Run, live | page check |
| Fancy Text to Plain Text | `fancy-text-to-plain-text` | text | “Make it plain” instead of Run, live | page check |
| Read Aloud | `read-aloud` | editor | A sample to try | browser test |
| Remove Line Breaks | `remove-line-breaks` | text | “Join the lines” instead of Run, live; 3 clearer labels; 1 under More settings | page check, browser test |
| Reverse Text | `reverse-text` | text | “Reverse the text” instead of Run, live | page check |
| Text Repeater | `text-repeater` | text | “Repeat the text” instead of Run, live; 2 clearer labels; slider | page check |
| Text Summarizer | `text-summarizer` | text | “Shorten the text” instead of Run, live; slider | page check, browser test |
| Readability Score | `readability-score` | check | “Check the text” instead of Run, live | page check, browser test |
| Remove Accents | `remove-accents` | text | “Remove the accents” instead of Run, live; 1 clearer label | page check |
| Document to Text | `document-to-text` | file | “Get the text” instead of Run | page check |
| Document Summarizer | `document-summarizer` | file | “Summarise the document” instead of Run; slider | page check |
| Word Frequency Counter | `word-frequency-counter` | check | “Count each word” instead of Run, live; 3 clearer labels; − / + buttons; 2 under More settings | page check |
| Palindrome Checker | `palindrome-checker` | check | “Check it” instead of Run, live | page check |
| Add Text to Start or End of Each Line | `add-prefix-suffix-to-lines` | text | “Add to each line” instead of Run, live; 2 clearer labels; 2 under More settings; starts with sample words | page check |
| Lines to Comma Separated List | `lines-to-comma-list` | text | “Make the list” instead of Run, live; 6 clearer labels; 2 under More settings | page check, browser test |

### utilities (83)

| Tool | Id | Layout | What changed | Checked |
|---|---|---|---|---|
| Unit Converter | `unit-converter` | calculator | “Convert” instead of Run, live; 3 clearer labels | page check |
| Scientific Calculator Pro | `scientific-calculator-pro` | calculator | “Work it out” instead of Run, live; 1 clearer label; − / + buttons; 1 under More settings | page check |
| Scientific Calculator | `scientific-calculator` | calculator | “Work it out” instead of Run, live | page check |
| Length Converter | `length-converter` | calculator | “Convert” instead of Run, live; 2 clearer labels | page check |
| Weight Converter | `weight-converter` | calculator | “Convert” instead of Run, live; 2 clearer labels | page check |
| Temperature Converter | `temperature-converter` | calculator | “Convert” instead of Run, live; 2 clearer labels | page check |
| Speed Converter | `speed-converter` | calculator | “Convert” instead of Run, live; 2 clearer labels | page check |
| Area Converter | `area-converter` | calculator | “Convert” instead of Run, live; 2 clearer labels | page check |
| Volume Converter | `volume-converter` | calculator | “Convert” instead of Run, live; 2 clearer labels | page check |
| Bytes Converter | `bytes-converter` | calculator | “Convert” instead of Run, live; 2 clearer labels | page check |
| Percentage Calculator | `percentage-calculator` | calculator | “Work it out” instead of Run, live; 1 clearer label | page check |
| Percentage Change | `percentage-change-calculator` | calculator | “Work it out” instead of Run, live | page check |
| Ratio Calculator | `ratio-calculator` | calculator | “Work it out” instead of Run, live; 3 clearer labels | page check |
| Compound Interest | `compound-interest-calculator` | calculator | “Calculate growth” instead of Run, live; 4 clearer labels; 1 under More settings | page check |
| CAGR Calculator | `cagr-calculator` | calculator | “Calculate growth rate” instead of Run, live; 3 clearer labels | page check |
| Loan Calculator | `loan-calculator` | calculator | “Calculate payment” instead of Run, live; 5 clearer labels | page check |
| EMI Calculator | `emi-calculator` | calculator | “Calculate EMI” instead of Run, live; 5 clearer labels | page check, browser test, one by one |
| Discount Calculator | `discount-calculator` | calculator | “Calculate price” instead of Run, live; 1 clearer label | page check |
| Tip Calculator | `tip-calculator` | calculator | “Calculate tip” instead of Run, live; 2 clearer labels; − / + buttons | page check |
| Resolution Calculator | `resolution-calculator` | calculator | “Work it out” instead of Run, live; 3 clearer labels | page check |
| Simple Interest | `simple-interest-calculator` | calculator | “Calculate interest” instead of Run, live; 2 clearer labels | page check |
| SIP Calculator | `sip-calculator` | calculator | “Calculate returns” instead of Run, live; 3 clearer labels | page check |
| Inflation Calculator | `inflation-calculator` | calculator | “Calculate” instead of Run, live; 4 clearer labels | page check |
| Savings Goal Calculator | `savings-goal-calculator` | calculator | “Calculate deposit” instead of Run, live; 3 clearer labels | page check |
| Rule of 72 | `rule-of-72-calculator` | calculator | “Work it out” instead of Run, live; 1 clearer label | page check |
| Unit Price Comparison | `unit-price-comparison` | calculator | “Compare prices” instead of Run, live | page check |
| VAT / GST / Sales Tax | `vat-gst-sales-tax-calculator` | calculator | “Calculate tax” instead of Run, live; 3 clearer labels | page check |
| Average Calculator | `average-calculator` | calculator | “Work it out” instead of Run, live | page check |
| Weighted Average | `weighted-average-calculator` | calculator | “Work it out” instead of Run, live | page check |
| Prime Number Checker | `prime-number-checker` | check | “Check the number” instead of Run, live | page check |
| GCD & LCM Calculator | `gcd-lcm-calculator` | calculator | “Work it out” instead of Run, live | page check |
| Factorial Calculator | `factorial-calculator` | calculator | “Work it out” instead of Run, live; 1 clearer label | page check |
| Exponent & Root Calculator | `exponent-root-calculator` | calculator | “Work it out” instead of Run, live; 3 clearer labels | page check |
| Logarithm Calculator | `logarithm-calculator` | calculator | “Work it out” instead of Run, live; 1 clearer label | page check |
| Modulo Calculator | `modulo-calculator` | calculator | “Find the remainder” instead of Run, live; 2 clearer labels | page check |
| Quadratic Equation Solver | `quadratic-equation-solver` | calculator | “Solve” instead of Run, live; 3 clearer labels | page check |
| Fraction Calculator | `fraction-calculator` | calculator | “Work it out” instead of Run, live; 1 clearer label | page check |
| Split Bill Calculator | `split-bill-calculator` | calculator | “Split the bill” instead of Run, live; 2 clearer labels; − / + buttons; 1 under More settings | page check |
| Proportion Calculator | `proportion-calculator` | calculator | “Find x” instead of Run, live | page check |
| Mortgage Calculator | `mortgage-calculator` | calculator | “Calculate payment” instead of Run, live; 3 clearer labels; 3 under More settings | page check |
| Roman Numeral Converter | `roman-numeral-converter` | calculator | “Convert” instead of Run, live; 1 clearer label; 1 under More settings | page check |
| Number to Words | `number-to-words-converter` | calculator | “Write it in words” instead of Run, live; 2 clearer labels | page check |
| Amount in Words (Cheque Writer) | `amount-in-words-cheque-writer` | calculator | “Copy the words” instead of Run, live; 4 clearer labels | page check |
| BMI Calculator | `bmi-calculator` | calculator | “Calculate BMI” instead of Run, live; 3 clearer labels | page check |
| Calorie Calculator (TDEE) | `calorie-calculator-tdee` | calculator | “Calculate calories” instead of Run, live; 6 clearer labels | page check |
| Age Calculator | `age-calculator` | calculator | “Calculate age” instead of Run, live; 2 clearer labels; date picker; 1 under More settings | page check |
| Fuel Cost Calculator | `fuel-cost-calculator` | calculator | “Calculate cost” instead of Run, live; 5 clearer labels | page check |
| Electricity Cost Calculator | `electricity-cost-calculator` | calculator | “Calculate cost” instead of Run, live; 3 clearer labels; − / + buttons | page check |
| Running Pace Calculator | `running-pace-calculator` | calculator | “Calculate pace” instead of Run, live; 2 clearer labels | page check |
| Time Calculator | `time-calculator` | calculator | “Work out the time” instead of Run, live; 1 clearer label; − / + buttons; 1 under More settings | page check |
| Date Difference | `date-difference` | calculator | “Count the days” instead of Run, live | page check, browser test |
| Time Zone Converter | `time-zone-converter` | calculator | “Convert time” instead of Run, live; 2 clearer labels | page check |
| World Clock | `world-clock` | calculator | “Show the times” instead of Run, live; 1 clearer label; 1 under More settings | page check |
| QR Code Generator | `qr-code-generator` | generator | “Download QR code” instead of Run, live; 4 clearer labels; colour picker, − / + buttons; 4 under More settings | page check, browser test |
| Wi-Fi QR Code | `wifi-qr-code` | generator | “Download QR code” instead of Run, live; 8 clearer labels; colour picker, − / + buttons; 7 under More settings | page check |
| Contact QR Code (vCard) | `contact-qr-code` | generator | “Download QR code” instead of Run, live; 6 clearer labels; colour picker, − / + buttons; 9 under More settings | page check |
| Barcode Generator | `barcode-generator` | generator | “Download barcode” instead of Run, live; 2 clearer labels; slider | page check |
| EAN-13 Barcode | `ean-13-barcode` | generator | “Download barcode” instead of Run, live; 1 clearer label; slider | page check |
| UPC-A Barcode | `upc-a-barcode` | generator | “Download barcode” instead of Run, live; 1 clearer label; slider | page check |
| Week Number | `week-number` | calculator | “Find the week” instead of Run, live | page check |
| ISO 8601 Formatter | `iso-8601-formatter` | calculator | “Write the date” instead of Run, live; 1 clearer label | page check |
| Relative Time | `relative-time` | calculator | “Say it in words” instead of Run, live; 1 clearer label; 1 under More settings | page check |
| Countdown | `countdown` | calculator | “Count down” instead of Run, live; 1 clearer label; 1 under More settings | page check |
| Duration Calculator | `duration-calculator` | calculator | “Add it up” instead of Run, live | page check |
| Working Days Calculator | `working-days-calculator` | calculator | “Count working days” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| Add / Subtract Days | `add-subtract-days` | calculator | “Find the date” instead of Run, live; 3 clearer labels | page check |
| Random Number Generator | `random-number-generator` | generator | “New number” instead of Run, live; 2 clearer labels; − / + buttons; 2 under More settings | page check |
| Random Color Generator | `random-color-generator` | generator | “New colour” instead of Run, live; 1 clearer label; − / + buttons | page check |
| Random Name Generator | `random-name-generator` | generator | “New name” instead of Run, live; 1 clearer label; − / + buttons | page check |
| Random Picker | `random-picker` | generator | “Pick again” instead of Run, live; 1 clearer label; − / + buttons | page check |
| Dice Roller & Coin Flip | `dice-roller-coin-flip` | generator | “Roll again” instead of Run, live; 1 clearer label | page check |
| Flashcards and Quiz Maker | `flashcard-maker` | editor | A sample to try; Download named the same | browser test |
| Age in Days Calculator | `age-in-days` | calculator | “Count the days” instead of Run, live; 1 clearer label; date picker; 1 under More settings | page check |
| Birthday Countdown | `birthday-countdown` | calculator | “Count the days” instead of Run, live; 1 clearer label; date picker; 1 under More settings | page check |
| Leap Year Checker | `leap-year-checker` | check | “Check the year” instead of Run, live | page check |
| Zodiac Sign Calculator | `zodiac-sign-calculator` | calculator | “Find the sign” instead of Run, live | page check |
| BMR Calculator | `bmr-calculator` | calculator | “Calculate BMR” instead of Run, live; 3 clearer labels | page check |
| Ideal Weight Calculator | `ideal-weight-calculator` | calculator | “Calculate range” instead of Run, live; 1 clearer label | page check |
| Due Date Calculator | `due-date-calculator` | calculator | “Find the due date” instead of Run, live; 2 clearer labels; date picker; 1 under More settings | page check |
| Download Time Calculator | `download-time-calculator` | calculator | “Calculate time” instead of Run, live; 4 clearer labels; 1 under More settings | page check |
| ISBN Validator and Converter | `isbn-validator` | check | “Check the ISBN” instead of Run, live | page check |
| Indian Number Format (Lakh, Crore) | `indian-number-format` | calculator | “Format numbers” instead of Run, live | page check |
| Day of the Week Finder | `day-of-week-finder` | calculator | “Find the day” instead of Run, live; 1 clearer label | page check |

### design (42)

| Tool | Id | Layout | What changed | Checked |
|---|---|---|---|---|
| Color Converter | `color-converter` | calculator | “Convert colour” instead of Run, live | page check |
| Aspect Ratio Calculator | `aspect-ratio-calculator` | calculator | “Work out the ratio” instead of Run, live; 2 clearer labels | page check |
| Browser Mockup | `browser-mockup` | visual | “Download picture” instead of Run, live; 4 clearer labels; colour picker, slider; 1 under More settings | page check |
| macOS Window Frame | `macos-window-frame` | visual | “Download picture” instead of Run, live; 5 clearer labels; colour picker, slider; 1 under More settings | page check |
| Windows Window Frame | `windows-window-frame` | visual | “Download picture” instead of Run, live; 5 clearer labels; colour picker, slider; 1 under More settings | page check |
| Phone Mockup | `phone-mockup` | visual | “Download picture” instead of Run, live; 3 clearer labels; colour picker, slider; 1 under More settings | page check |
| Laptop Mockup | `laptop-mockup` | visual | “Download picture” instead of Run, live; 3 clearer labels; colour picker, slider; 1 under More settings | page check |
| Letter / Emoji Favicon | `letter-emoji-favicon` | visual | “Download icons” instead of Run, live; 1 clearer label; colour picker; 3 under More settings | page check |
| Background Generator | `background-generator` | visual | “Download picture” instead of Run, live; 9 clearer labels; slider; 4 under More settings | page check |
| Mesh Gradient Generator | `mesh-gradient-generator` | visual | “Download picture” instead of Run, live; 8 clearer labels; slider; 5 under More settings | page check |
| Pattern Generator | `pattern-generator` | visual | “Download picture” instead of Run, live; 7 clearer labels; colour picker, slider; 4 under More settings | page check |
| Noise Texture Generator | `noise-texture-generator` | visual | “Download picture” instead of Run, live; 7 clearer labels; slider, colour picker; 4 under More settings | page check |
| Color Picker | `color-picker` | calculator | “Show the codes” instead of Run, live; 1 clearer label; colour picker | page check |
| Palette Generator | `palette-generator` | visual | “Copy CSS” instead of Run, live; 3 clearer labels; colour picker; 1 under More settings | page check |
| Gradient Generator | `css-gradient-generator` | visual | “Copy CSS” instead of Run, live; 4 clearer labels; slider; 2 under More settings | page check, browser test |
| Shadow Generator | `box-shadow-generator` | visual | “Copy CSS” instead of Run, live; 6 clearer labels; slider, colour picker, − / + buttons; 3 under More settings | page check |
| Border Radius | `border-radius-generator` | visual | “Copy CSS” instead of Run, live; slider | page check |
| Contrast Checker | `contrast-checker` | check | “Check contrast” instead of Run, live; colour picker | page check |
| Type Scale | `type-scale-generator` | calculator | “Copy CSS” instead of Run, live; 7 clearer labels; − / + buttons; 2 under More settings | page check |
| Font Pairing | `font-pairing` | generator | “Show pairs” instead of Run, live | page check |
| Font Preview | `font-preview` | visual | “Download picture” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| SVG Viewer | `svg-viewer` | visual | “Download safe SVG” instead of Run, live | page check |
| SVG Optimizer | `svg-optimizer` | text | “Make it smaller” instead of Run, live; 3 clearer labels; − / + buttons; 1 under More settings | page check |
| SVG Inspector | `svg-inspector` | check | “Check the SVG” instead of Run, live | page check |
| Spacing Calculator | `spacing-scale-generator` | calculator | “Copy CSS” instead of Run, live; 4 clearer labels; − / + buttons; 1 under More settings | page check |
| Text Shadow Generator | `text-shadow-generator` | visual | “Copy CSS” instead of Run, live; 1 clearer label; colour picker, slider | page check |
| Glassmorphism Generator | `glassmorphism-generator` | visual | “Copy CSS” instead of Run, live; 6 clearer labels; colour picker, slider; 2 under More settings | page check |
| Neumorphism Generator | `neumorphism-generator` | visual | “Copy CSS” instead of Run, live; 5 clearer labels; colour picker, slider; 1 under More settings | page check |
| Neo-Brutalism Generator | `neo-brutalism-generator` | visual | “Copy CSS” instead of Run, live; 4 clearer labels; colour picker, slider | page check |
| CSS Button Generator | `css-button-generator` | visual | “Copy CSS” instead of Run, live; 3 clearer labels; colour picker, slider | page check |
| CSS Blob Generator | `css-blob-generator` | visual | “Copy CSS” instead of Run, live; 3 clearer labels; slider, colour picker | page check |
| CSS Noise Generator | `css-noise-generator` | visual | “Copy CSS” instead of Run, live; 5 clearer labels; slider, − / + buttons; 3 under More settings | page check |
| CSS clamp() Generator | `css-clamp-generator` | calculator | “Copy CSS” instead of Run, live; 5 clearer labels; 1 under More settings | page check |
| Responsive Font Calculator | `responsive-font-calculator` | calculator | “Copy CSS” instead of Run, live; 5 clearer labels; 2 under More settings | page check |
| px / rem / em Converter | `px-rem-em-converter` | calculator | “Convert” instead of Run, live; 3 clearer labels; 2 under More settings | page check |
| Viewport Unit Calculator | `viewport-unit-calculator` | calculator | “Convert” instead of Run, live; 2 clearer labels | page check |
| 8px Grid Calculator | `pixel-grid-calculator` | calculator | “Round to the grid” instead of Run, live; 1 clearer label | page check |
| Golden Ratio Calculator | `golden-ratio-calculator` | calculator | “Work it out” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| CSS Pattern Generator | `css-pattern-generator` | visual | “Copy CSS” instead of Run, live; 2 clearer labels; colour picker, slider | page check |
| DPI & Print Size | `dpi-print-size` | calculator | “Work out the size” instead of Run, live; 2 clearer labels | page check |
| Tints and Shades Generator | `tints-and-shades` | calculator | “Copy the shades” instead of Run, live; 1 clearer label | page check |
| Colour Harmony Finder | `colour-harmony` | visual | “Copy the colours” instead of Run, live; 2 clearer labels; colour picker | page check |

### pdf (69)

| Tool | Id | Layout | What changed | Checked |
|---|---|---|---|---|
| Merge PDF | `pdf-merge` | file | “Merge PDFs” instead of Run | page check, browser test, one by one |
| Split PDF | `pdf-split` | file | “Split PDF” instead of Run; 1 clearer label; − / + buttons | page check, browser test |
| Extract PDF Pages | `pdf-extract-pages` | file | “Save these pages” instead of Run; 1 clearer label; choose on the pages | page check |
| Rotate PDF Pages | `pdf-rotate` | visual | “Download PDF” instead of Run, live; 2 clearer labels; choose on the pages | page check |
| Reorder PDF Pages | `pdf-reorder-pages` | visual | “Download PDF” instead of Run, live; 1 clearer label; choose on the pages | page check |
| PDF Metadata | `pdf-metadata` | check | “Read the details” instead of Run, live; 1 clearer label | page check |
| PDF to Text | `pdf-to-text` | file | “Get the text” instead of Run; 1 clearer label | page check |
| PDF to Images | `pdf-to-images` | file | “Make pictures” instead of Run; 3 clearer labels; slider; 1 under More settings | page check, browser test |
| PDF Editor | `pdf-editor` | visual | “Add to the PDF” instead of Run; 9 clearer labels; slider, colour picker; 5 under More settings | page check, browser test |
| PDF Studio | `pdf-studio` | visual | “Mark my PDF” instead of Run; 5 clearer labels; colour picker, slider; 1 under More settings | page check |
| Compress PDF | `pdf-compress` | file | “Make it smaller” instead of Run; 2 clearer labels; 1 under More settings | page check, browser test |
| Delete PDF Pages | `pdf-delete-pages` | file | “Delete these pages” instead of Run; choose on the pages | page check |
| Duplicate PDF Pages | `pdf-duplicate-pages` | file | “Duplicate pages” instead of Run; 1 clearer label; − / + buttons; choose on the pages | page check, one by one |
| Reverse PDF Pages | `pdf-reverse-pages` | file | “Reverse the pages” instead of Run | page check |
| PDF Page Organizer | `pdf-page-organizer` | visual | “Download PDF” instead of Run, live; 1 clearer label | page check |
| PDF Annotator | `pdf-annotator` | visual | “Download PDF” instead of Run, live; 2 clearer labels; colour picker | page check |
| Sign PDF | `pdf-sign` | visual | “Sign PDF” instead of Run; 8 clearer labels; slider, colour picker; 4 under More settings | page check |
| Remove PDF Metadata | `pdf-remove-metadata` | file | “Remove the details” instead of Run | page check |
| PDF Size Analyzer | `pdf-size-analyzer` | check | “See what takes space” instead of Run, live; 1 clearer label; − / + buttons; 1 under More settings | page check |
| Add Watermark to PDF | `pdf-add-watermark` | visual | “Download PDF” instead of Run, live; 5 clearer labels; colour picker, slider; 2 under More settings | page check |
| Add Page Numbers to PDF | `pdf-add-page-numbers` | visual | “Download PDF” instead of Run, live; 4 clearer labels; − / + buttons, colour picker; 4 under More settings | page check |
| Extract PDF Images | `pdf-extract-images` | file | “Save the pictures” instead of Run | page check |
| PDF Screenshot | `pdf-screenshot` | visual | “Take the picture” instead of Run; 5 clearer labels; − / + buttons, slider; 4 under More settings | page check |
| Remove Pages by Range | `pdf-remove-page-range` | file | “Remove these pages” instead of Run; 1 clearer label; choose on the pages | page check |
| Compare PDFs | `pdf-compare` | check | “Compare PDFs” instead of Run, live; − / + buttons; 1 under More settings | page check |
| Redact PDF (secure) | `pdf-redact` | visual | “Black out these words” instead of Run; 3 clearer labels; slider; 2 under More settings | page check |
| PDF Header & Footer | `pdf-header-footer` | visual | “Download PDF” instead of Run, live; 9 clearer labels; date picker, colour picker; 8 under More settings | page check |
| Add Date to PDF | `pdf-add-date` | visual | “Download PDF” instead of Run, live; 5 clearer labels; date picker, colour picker; 3 under More settings | page check |
| Bates Numbering for PDF | `pdf-bates-numbering` | file | “Number the pages” instead of Run; 5 clearer labels; − / + buttons, colour picker; 3 under More settings; starts with sample words | page check |
| Flatten PDF Form | `pdf-flatten-form` | file | “Lock the answers” instead of Run | page check |
| PDF Structure Inspector | `pdf-structure-inspector` | check | “Look inside” instead of Run, live | page check |
| PDF Page Counter | `pdf-page-counter` | check | “Count pages” instead of Run, live | page check |
| PDF Page Size & Orientation | `pdf-page-size-orientation` | check | “Measure the pages” instead of Run, live | page check |
| PDF Version Checker | `pdf-version-checker` | check | “Check the version” instead of Run, live | page check |
| PDF Font Inspector | `pdf-font-inspector` | check | “List the fonts” instead of Run, live | page check |
| PDF Attachment Extractor | `pdf-attachment-extractor` | file | “Get the attached files” instead of Run; 1 clearer label; 1 under More settings | page check |
| PDF Color Space Inspector | `pdf-color-space-inspector` | check | “Check the colours” instead of Run, live | page check |
| Text to PDF | `text-to-pdf` | text | “Download PDF” instead of Run, live; 4 clearer labels; − / + buttons; 1 under More settings | page check |
| Markdown to PDF | `markdown-to-pdf` | text | “Download PDF” instead of Run, live; 4 clearer labels; − / + buttons; 1 under More settings | page check |
| Word to PDF | `word-to-pdf` | file | “Make a PDF” instead of Run; 4 clearer labels; − / + buttons; 2 under More settings | page check, browser test |
| PowerPoint to PDF | `powerpoint-to-pdf` | file | “Make a PDF” instead of Run | page check |
| HTML to PDF | `html-to-pdf` | text | “Download PDF” instead of Run, live; 4 clearer labels; − / + buttons; 1 under More settings | page check |
| PDF Word Counter | `pdf-word-counter` | check | “Count the words” instead of Run, live; 1 clearer label; 1 under More settings | page check |
| PDF to HTML | `pdf-to-html` | file | “Make a web page” instead of Run | page check |
| PDF to WebP | `pdf-to-webp` | file | “Make WebP pictures” instead of Run; 3 clearer labels; slider; 1 under More settings | page check |
| PDF to JPG | `pdf-to-jpg` | file | “Make JPG pictures” instead of Run; 3 clearer labels; slider; 1 under More settings | page check, browser test |
| PDF to PNG | `pdf-to-png` | file | “Make PNG pictures” instead of Run; 2 clearer labels; slider; 1 under More settings | page check, browser test |
| Extract Odd or Even Pages | `pdf-odd-even-pages` | file | “Take out these pages” instead of Run; 1 clearer label | page check |
| N-up PDF (Pages per Sheet) | `pdf-n-up` | visual | “Download PDF” instead of Run, live; 6 clearer labels; 3 under More settings | page check |
| PDF Booklet Maker | `pdf-booklet-maker` | file | “Make a booklet” instead of Run; 3 clearer labels | page check |
| Crop PDF | `pdf-crop` | visual | “Download PDF” instead of Run, live; 8 clearer labels; 1 under More settings | page check |
| Resize PDF Pages | `pdf-resize-pages` | file | “Change the page size” instead of Run; 3 clearer labels | page check |
| Add Margins to PDF | `pdf-add-margins` | visual | “Download PDF” instead of Run, live; 5 clearer labels; 1 under More settings | page check |
| Merge Front & Back Scans | `pdf-merge-front-back` | file | “Put the pages together” instead of Run; 1 clearer label | page check |
| Unlock PDF | `pdf-unlock` | file | “Unlock PDF” instead of Run; 1 clearer label | page check, browser test |
| Protect PDF | `pdf-protect` | file | “Lock PDF” instead of Run; 5 clearer labels; 2 under More settings | page check, browser test |
| Repair PDF | `pdf-repair` | file | “Repair PDF” instead of Run | page check, browser test |
| LaTeX Editor | `latex-editor` | editor | A sample to try; Download named the same; fits a phone | browser test |
| Scan to PDF | `scan-to-pdf` | editor | A sample to try; Download named the same | browser test |
| Split PDF by Size | `pdf-split-by-size` | file | “Split PDF” instead of Run; 1 clearer label | page check |
| Split PDF at a Word | `pdf-split-at-word` | file | “Split at this word” instead of Run; 3 clearer labels; 3 under More settings | page check |
| Remove Blank Pages from PDF | `pdf-remove-blank-pages` | file | “Remove blank pages” instead of Run; 1 clearer label | page check |
| Compress PDF to Size | `pdf-compress-to-size` | file | “Make it fit” instead of Run; 2 clearer labels; 1 under More settings | page check, browser test |
| Auto-Redact PII in PDF | `pdf-auto-redact-pii` | file | “Find and black out” instead of Run; 7 clearer labels; slider; 2 under More settings | page check, browser test |
| PDF Redaction Checker | `pdf-redaction-checker` | check | “Check for hidden text” instead of Run; 1 clearer label | page check, browser test |
| Invert PDF Colours | `pdf-invert-colours` | file | “Invert the colours” instead of Run; 1 clearer label; 1 under More settings | page check, browser test |
| PDF to Grayscale | `pdf-to-grayscale` | file | “Remove the colour” instead of Run; 2 clearer labels; slider; 1 under More settings | page check, browser test |
| PDF to Word | `pdf-to-word` | file | “Make a Word file” instead of Run | page check, browser test |
| Office to PDF | `office-to-pdf` | file | “Make PDFs” instead of Run; 1 clearer label | page check |

### files (14)

| Tool | Id | Layout | What changed | Checked |
|---|---|---|---|---|
| File Checksum | `file-checksum` | check | “Work out the checksum” instead of Run, live; 1 clearer label | page check |
| File Inspector | `file-inspector` | check | “Find the file type” instead of Run, live | page check |
| Batch File Renamer | `batch-file-renamer` | file | “Rename the files” instead of Run; 6 clearer labels; − / + buttons; 1 under More settings | page check |
| ZIP Creator | `zip-creator` | file | “Make a ZIP” instead of Run | page check |
| ZIP Extractor | `zip-extractor` | file | “Open the ZIP” instead of Run; 1 clearer label; 1 under More settings | page check |
| Archive Browser | `archive-browser` | check | “Look inside” instead of Run, live | page check |
| File Size Analyzer | `file-size-analyzer` | file | “See what takes space” instead of Run, live; 1 clearer label; − / + buttons | page check |
| Duplicate File Finder | `duplicate-file-finder` | check | “Find the copies” instead of Run, live | page check |
| File Compare | `file-compare` | check | “Compare the files” instead of Run, live | page check |
| Folder Overview | `folder-overview` | check | “Count the files” instead of Run, live | page check |
| Hex Viewer | `hex-viewer` | file | “Show the bytes” instead of Run, live; 3 clearer labels; 1 under More settings | page check |
| File Splitter | `file-splitter` | file | “Split the file” instead of Run; 2 clearer labels | page check, browser test |
| File Joiner | `file-joiner` | file | “Join the parts” instead of Run | page check, browser test |
| ZIP with Password | `zip-with-password` | file | “Lock in a ZIP” instead of Run | page check, browser test |

### images (99)

| Tool | Id | Layout | What changed | Checked |
|---|---|---|---|---|
| Add Background | `image-background` | visual | “Download picture” instead of Run, live; 4 clearer labels; slider; 3 under More settings | page check |
| Image Compressor | `image-compressor` | file | “Compress images” instead of Run; 3 clearer labels; slider; 2 under More settings | page check, browser test, one by one |
| Image Resizer | `image-resizer` | visual | “Download picture” instead of Run, live; 5 clearer labels; slider; 1 under More settings | page check, browser test |
| Image Converter | `image-converter` | file | “Convert pictures” instead of Run; 3 clearer labels; slider, colour picker | page check, browser test |
| Image Cropper | `image-cropper` | visual | “Download picture” instead of Run, live; 6 clearer labels; 4 under More settings; draw the area on it | page check, browser test |
| Rotate and Flip Image | `image-rotate-flip` | visual | “Download picture” instead of Run, live; 3 clearer labels | page check |
| Color Palette Extractor | `color-palette-extractor` | check | “Copy colours” instead of Run, live; 1 clearer label; − / + buttons | page check, browser test |
| Image Metadata | `image-metadata` | check | “Check the photo” instead of Run, live; 1 clearer label | page check |
| Photo Editor | `photo-editor` | visual | “Download photo” instead of Run, live; 6 clearer labels; slider, colour picker; 6 under More settings | page check, browser test |
| Screenshot Studio | `screenshot-studio` | visual | “Download picture” instead of Run, live; 6 clearer labels; colour picker, slider; 4 under More settings | page check, browser test |
| Remove Metadata | `remove-image-metadata` | file | “Remove hidden details” instead of Run | page check |
| Image Optimizer | `image-optimizer` | file | “Make them web ready” instead of Run; 2 clearer labels; slider | page check |
| Batch Resize | `batch-image-resize` | file | “Resize all” instead of Run; 5 clearer labels; slider; 2 under More settings | page check |
| Batch Converter | `batch-image-converter` | file | “Convert all” instead of Run; 3 clearer labels; slider, colour picker | page check |
| Batch Compressor | `batch-image-compressor` | file | “Compress all” instead of Run; 3 clearer labels; slider; 1 under More settings | page check |
| Blur & Redact | `blur-redact-image` | visual | “Download picture” instead of Run, live; 2 clearer labels; colour picker, slider; 2 under More settings; choose on the preview | page check |
| Pixelate | `pixelate-region` | visual | “Download picture” instead of Run, live; 2 clearer labels; slider; 2 under More settings; choose on the preview | page check |
| Image Splitter | `image-splitter` | visual | “Download tiles” instead of Run, live; 2 clearer labels; − / + buttons; 1 under More settings | page check |
| Image Combiner | `image-combiner` | visual | “Download picture” instead of Run, live; 3 clearer labels; slider, colour picker; 2 under More settings | page check |
| Contact Sheet | `contact-sheet` | visual | “Download sheet” instead of Run, live; 4 clearer labels; − / + buttons, slider, colour picker; 2 under More settings | page check |
| Color Extractor | `image-color-extractor` | check | “Copy colours” instead of Run, live; 2 clearer labels; − / + buttons | page check |
| Palette from Image | `palette-from-image` | check | “Copy code” instead of Run, live; 3 clearer labels; − / + buttons; 1 under More settings | page check |
| Image Dimensions | `image-dimensions` | check | “Check the size” instead of Run, live | page check |
| Image Compare | `image-compare` | check | “Compare pictures” instead of Run, live; 1 clearer label; slider | page check |
| Image Watermark | `image-watermark` | visual | “Download picture” instead of Run, live; 5 clearer labels; slider, colour picker; 4 under More settings | page check |
| Image Filters | `image-film-filters` | visual | “Download photo” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Image Effects | `image-effects` | visual | “Download picture” instead of Run, live; 3 clearer labels; slider, colour picker; 1 under More settings | page check |
| Grayscale Image | `grayscale-image` | visual | “Download picture” instead of Run, live; 1 under More settings | page check |
| Sepia Filter | `sepia-filter` | visual | “Download photo” instead of Run, live; 1 under More settings | page check |
| Invert Colors | `invert-colors` | visual | “Download picture” instead of Run, live; 1 under More settings | page check |
| Duotone Effect | `duotone-effect` | visual | “Download picture” instead of Run, live; 2 clearer labels; colour picker; 1 under More settings | page check |
| Posterize Image | `posterize-image` | visual | “Download picture” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Black & White Threshold | `image-threshold-bw` | visual | “Download picture” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Emboss Effect | `emboss-effect` | visual | “Download picture” instead of Run, live; 1 under More settings | page check |
| Edge Detection | `edge-detection` | visual | “Download picture” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Photo to Pencil Sketch | `photo-to-pencil-sketch` | visual | “Download sketch” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Halftone Generator | `halftone-generator` | visual | “Download picture” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Pixelate Image | `pixelate-image` | visual | “Download picture” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Colorize Image | `colorize-image` | visual | “Download picture” instead of Run, live; 2 clearer labels; colour picker, slider; 1 under More settings | page check |
| Vignette | `image-vignette` | visual | “Download photo” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Film Grain | `film-grain` | visual | “Download photo” instead of Run, live; 1 clearer label; slider; 2 under More settings | page check |
| Blur Image | `blur-image` | visual | “Download picture” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Sharpen Image | `sharpen-image` | visual | “Download picture” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Gamma Correction | `gamma-correction` | visual | “Download picture” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Hue Shift | `hue-shift` | visual | “Download picture” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Solarize | `solarize-image` | visual | “Download picture” instead of Run, live; 1 clearer label; slider; 1 under More settings | page check |
| Color Blindness Check (Image) | `color-blindness-check-image` | visual | “Download picture” instead of Run, live; 1 clearer label; slider | page check |
| Color Blindness Simulator | `color-blindness-simulator` | visual | “Download picture” instead of Run, live; 1 under More settings | page check |
| Rotate, Flip & Crop (Batch) | `rotate-flip-crop-batch` | file | “Change all pictures” instead of Run; 4 clearer labels; 1 under More settings; starts with sample words | page check |
| Image Flipper | `image-flipper` | visual | “Download picture” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| Batch Rotate | `batch-rotate` | file | “Turn all pictures” instead of Run; 2 clearer labels; 1 under More settings; starts with sample words | page check |
| Batch Crop to Ratio | `batch-crop-to-ratio` | file | “Crop all pictures” instead of Run; 4 clearer labels; 1 under More settings; starts with sample words | page check |
| Add Border & Frame | `add-border-frame` | visual | “Download picture” instead of Run, live; 6 clearer labels; slider, colour picker; 5 under More settings | page check |
| Rounded Corners | `rounded-corners` | visual | “Download picture” instead of Run, live; 2 clearer labels; slider; 1 under More settings | page check |
| Circle Crop | `circle-crop` | visual | “Download picture” instead of Run, live; 2 clearer labels; 1 under More settings | page check, browser test |
| Stitch Screenshots (Vertical) | `stitch-screenshots-vertical` | visual | “Download picture” instead of Run, live; 3 clearer labels; slider, colour picker | page check |
| Stitch Images (Side by Side) | `stitch-images-side-by-side` | visual | “Download picture” instead of Run, live; 3 clearer labels; slider, colour picker | page check |
| JPG to PNG | `jpg-to-png` | file | “Convert to PNG” instead of Run; 1 clearer label; 1 under More settings; starts with sample words | page check, browser test |
| PNG to JPG | `png-to-jpg` | file | “Convert to JPG” instead of Run; 3 clearer labels; slider, colour picker; 2 under More settings; starts with sample words | page check, browser test |
| JPG to WebP | `jpg-to-webp` | file | “Convert to WebP” instead of Run; 2 clearer labels; slider; 1 under More settings; starts with sample words | page check, browser test |
| PNG to WebP | `png-to-webp` | file | “Convert to WebP” instead of Run; 2 clearer labels; slider; 1 under More settings; starts with sample words | page check, browser test |
| WebP to JPG | `webp-to-jpg` | file | “Convert to JPG” instead of Run; 3 clearer labels; slider, colour picker; 2 under More settings; starts with sample words | page check, browser test |
| WebP to PNG | `webp-to-png` | file | “Convert to PNG” instead of Run; 1 clearer label; 1 under More settings; starts with sample words | page check |
| AVIF to JPG | `avif-to-jpg` | file | “Convert to JPG” instead of Run; 3 clearer labels; slider, colour picker; 2 under More settings; starts with sample words | page check |
| AVIF to PNG | `avif-to-png` | file | “Convert to PNG” instead of Run; 1 clearer label; 1 under More settings; starts with sample words | page check |
| BMP to PNG | `bmp-to-png` | file | “Convert to PNG” instead of Run; 1 clearer label; 1 under More settings; starts with sample words | page check |
| GIF to PNG | `gif-to-png` | file | “Convert to PNG” instead of Run; 1 clearer label; 1 under More settings; starts with sample words | page check |
| GIF Maker | `gif-maker` | file | “Make the GIF” instead of Run; 3 clearer labels; slider; 1 under More settings | page check |
| Favicon Generator | `favicon-generator` | file | “Make the icons” instead of Run; 7 clearer labels; slider, colour picker; 5 under More settings | page check |
| Image to ICO | `image-to-ico` | file | “Make the icon” instead of Run; 1 clearer label; 1 under More settings | page check, browser test |
| App Icon Generator | `app-icon-generator` | file | “Make all icons” instead of Run; 1 clearer label; colour picker | page check |
| Remove Solid Background | `remove-solid-background` | visual | “Download picture” instead of Run, live; 4 clearer labels; slider, colour picker; 2 under More settings | page check |
| Remove White Background | `remove-white-background` | visual | “Download picture” instead of Run, live; 3 clearer labels; slider; 1 under More settings | page check |
| Signature Extractor | `signature-extractor` | visual | “Download signature” instead of Run, live; 3 clearer labels; slider, colour picker; 2 under More settings | page check |
| Green Screen Remover | `green-screen-remover` | visual | “Download picture” instead of Run, live; 4 clearer labels; slider; 3 under More settings | page check |
| Meme Generator | `meme-generator` | visual | “Download meme” instead of Run, live; 3 clearer labels; colour picker; 5 under More settings | page check |
| Add Caption to Image | `add-caption-to-image` | visual | “Download picture” instead of Run, live; 5 clearer labels; slider, colour picker; 5 under More settings | page check |
| Add Text to Image | `add-text-to-image` | visual | “Download picture” instead of Run, live; 8 clearer labels; slider, colour picker; 6 under More settings | page check |
| Image to ASCII Art | `image-to-ascii-art` | file | “Copy text art” instead of Run, live; 1 clearer label; slider | page check |
| Sprite Sheet Generator | `sprite-sheet-generator` | visual | “Download sprite sheet” instead of Run, live; 4 clearer labels; slider; 1 under More settings | page check |
| Placeholder Image Generator | `placeholder-image-generator` | generator | “Download picture” instead of Run, live; 5 clearer labels; colour picker; 4 under More settings | page check |
| Image to Base64 | `image-to-base64` | file | “Copy code” instead of Run, live; 1 clearer label | page check |
| Batch Image Processor | `batch-image-processor` | file | “Change all pictures” instead of Run; 3 clearer labels; slider | page check |
| Images to PDF | `images-to-pdf` | file | “Make the PDF” instead of Run; 1 clearer label; slider | page check, browser test |
| SVG to PNG | `svg-to-png` | file | “Convert to PNG” instead of Run; 4 clearer labels; colour picker; 1 under More settings; starts with sample words | page check, browser test |
| GIF Frame Extractor | `gif-frame-extractor` | file | “Get the pictures” instead of Run; 1 clearer label; 1 under More settings | page check |
| Image to Text (OCR) | `image-to-text` | editor | A sample to try; choices in plain words | browser test |
| Background Remover | `background-remover` | editor | Starts by itself on drop; asks before a large download, with sizes; before/after slider; Fix the edges | browser test, one by one |
| Annotate Image | `image-annotator` | editor | A sample to try; Download named the same | browser test |
| Share Safely | `share-safely` | editor | A sample to try; what was found comes first | browser test |
| Compress Image to Exact KB | `compress-image-to-kb` | file | “Fit the size” instead of Run; 1 clearer label | page check |
| Passport Photo Resizer | `passport-photo-maker` | visual | “Download photo” instead of Run, live; 6 clearer labels; 2 under More settings | page check |
| Find Duplicate Images | `find-duplicate-images` | check | “Find duplicates” instead of Run; 2 clearer labels | page check, browser test |
| Crop to Square | `crop-to-square` | visual | “Download picture” instead of Run, live; 2 clearer labels | page check |
| Crop to Story | `crop-to-story` | visual | “Download picture” instead of Run, live; 2 clearer labels | page check, browser test |
| Crop to 4:5 Portrait | `crop-to-portrait` | visual | “Download picture” instead of Run, live; 2 clearer labels | page check |
| Crop to 16:9 Widescreen | `crop-to-widescreen` | visual | “Download picture” instead of Run, live; 2 clearer labels | page check |
| Photo Collage Maker | `photo-collage-maker` | visual | “Download collage” instead of Run, live; 7 clearer labels; slider; 4 under More settings | page check, browser test |
| Pad Image to Square | `pad-to-square` | visual | “Download picture” instead of Run, live; 3 clearer labels; slider | page check, browser test |

### business (37)

| Tool | Id | Layout | What changed | Checked |
|---|---|---|---|---|
| Receipt Generator | `receipt-generator` | document | “Download receipt” instead of Run, live; 4 clearer labels; starts with sample words | page check, browser test |
| Quote / Estimate Generator | `quote-generator` | document | “Download quote” instead of Run, live; 5 clearer labels; starts with sample words | page check |
| Simple Bill Generator | `simple-bill-generator` | document | “Download bill” instead of Run, live; 4 clearer labels; starts with sample words | page check |
| Expense Report | `expense-report-generator` | document | “Download report” instead of Run, live; 2 clearer labels; starts with sample words | page check |
| Packing Slip | `packing-slip-generator` | document | “Download packing slip” instead of Run, live; 2 clearer labels; starts with sample words | page check |
| Timesheet to Invoice | `timesheet-to-invoice` | document | “Download invoice” instead of Run, live; 4 clearer labels; starts with sample words | page check |
| Purchase Order Generator | `purchase-order-generator` | document | “Download purchase order” instead of Run, live; 4 clearer labels; starts with sample words | page check |
| Proforma Invoice | `proforma-invoice-generator` | document | “Download proforma” instead of Run, live; 4 clearer labels; starts with sample words | page check |
| Credit Note | `credit-note-generator` | document | “Download credit note” instead of Run, live; 4 clearer labels; starts with sample words | page check |
| Profit Margin Calculator | `profit-margin-calculator` | calculator | “Work out the margin” instead of Run, live; 2 clearer labels | page check |
| Markup Calculator | `markup-calculator` | calculator | “Work out the price” instead of Run, live; 2 clearer labels | page check |
| Break-even Calculator | `break-even-calculator` | calculator | “Work it out” instead of Run, live; 2 clearer labels | page check |
| Revenue Calculator | `revenue-calculator` | calculator | “Work it out” instead of Run, live; 3 clearer labels; − / + buttons | page check |
| Commission Calculator | `commission-calculator` | calculator | “Work it out” instead of Run, live; 4 clearer labels; 2 under More settings | page check |
| Hourly to Annual Salary | `hourly-annual-salary` | calculator | “Convert pay” instead of Run, live; 2 clearer labels | page check |
| ROI Calculator | `roi-calculator` | calculator | “Work out the return” instead of Run, live; 2 clearer labels | page check |
| ROAS Calculator | `roas-calculator` | calculator | “Work it out” instead of Run, live; 2 clearer labels | page check |
| Conversion Rate Calculator | `conversion-rate-calculator` | calculator | “Work out the rate” instead of Run, live | page check |
| CTR Calculator | `ctr-calculator` | calculator | “Work out the rate” instead of Run, live; 1 clearer label | page check |
| CPM Calculator | `cpm-calculator` | calculator | “Work out the cost” instead of Run, live; 2 clearer labels | page check |
| CPC Calculator | `cpc-calculator` | calculator | “Work out the cost” instead of Run, live; 1 clearer label | page check |
| Freelance Rate Calculator | `freelance-rate-calculator` | calculator | “Work out my rate” instead of Run, live; 4 clearer labels; 2 under More settings | page check |
| Resume Builder | `resume-builder` | editor | A sample to try; no sideways scroll on phones | browser test |
| Invoice Generator | `invoice-generator` | editor | A sample to try; no sideways scroll on phones | browser test |
| PAN Card Validator | `pan-validator` | check | “Check PAN” instead of Run, live | page check |
| GSTIN Validator | `gstin-validator` | check | “Check GST number” instead of Run, live | page check, browser test |
| GST Calculator (India) | `gst-calculator` | calculator | “Work out GST” instead of Run, live; 3 clearer labels | page check, browser test |
| HRA Exemption Calculator | `hra-calculator` | calculator | “Work out my HRA” instead of Run, live; 4 clearer labels | page check |
| Late Payment Interest Calculator | `late-payment-interest-calculator` | calculator | “Work out the interest” instead of Run, live; 7 clearer labels; date picker; 5 under More settings; starts with sample words | page check, browser test |
| Offer Letter Generator | `offer-letter-generator` | document | “Download letter” instead of Run, live; 9 clearer labels; date picker | page check, browser test |
| Experience Letter Generator | `experience-letter-generator` | document | “Download letter” instead of Run, live; 7 clearer labels; date picker | page check, browser test |
| Business Card Maker | `business-card-maker` | visual | “Download PDF” instead of Run, live; 4 clearer labels; colour picker; 5 under More settings; starts with sample words | page check, browser test |
| Rent Receipt Generator | `rent-receipt-generator` | document | “Download receipts” instead of Run, live; 6 clearer labels; − / + buttons | page check, browser test |
| POS Bill Generator | `pos-bill-generator` | document | “Download bill” instead of Run, live; 10 clearer labels; rows to fill in, date picker, time picker; starts with sample words | page check, browser test, one by one |
| Salary Slip Generator | `salary-slip-generator` | document | “Download payslip” instead of Run, live; 7 clearer labels; rows to fill in, date picker; starts with sample words | page check, browser test |
| Aadhaar Number Validator | `aadhaar-validator` | check | “Check Aadhaar number” instead of Run, live | page check |
| IBAN Validator | `iban-validator` | check | “Check IBAN” instead of Run, live | page check |

### social (19)

| Tool | Id | Layout | What changed | Checked |
|---|---|---|---|---|
| Social Image Maker | `social-image-maker` | visual | “Download picture” instead of Run, live; 5 clearer labels; colour picker, slider; 4 under More settings | page check |
| Social Image Resizer | `social-image-resizer` | visual | “Download picture” instead of Run, live; 3 clearer labels; colour picker; 1 under More settings | page check |
| Instagram Post (1080x1080) | `instagram-post-maker` | visual | “Download post” instead of Run, live; 3 clearer labels; colour picker, slider; 4 under More settings | page check |
| Instagram Story (1080x1920) | `instagram-story-maker` | visual | “Download story” instead of Run, live; 6 clearer labels; colour picker, slider; 4 under More settings | page check |
| X / Twitter Post Image (1600x900) | `x-post-image-maker` | visual | “Download picture” instead of Run, live; 5 clearer labels; colour picker, slider; 4 under More settings | page check |
| X / Twitter Header (1500x500) | `x-header-maker` | visual | “Download header” instead of Run, live; 6 clearer labels; colour picker, slider; 4 under More settings | page check |
| LinkedIn Post (1200x627) | `linkedin-post-image-maker` | visual | “Download picture” instead of Run, live; 5 clearer labels; colour picker, slider; 4 under More settings | page check |
| LinkedIn Banner (1584x396) | `linkedin-banner-maker` | visual | “Download banner” instead of Run, live; 5 clearer labels; colour picker, slider; 4 under More settings | page check |
| YouTube Thumbnail (1280x720) | `youtube-thumbnail-maker` | visual | “Download thumbnail” instead of Run, live; 5 clearer labels; colour picker, slider; 4 under More settings | page check |
| YouTube Banner (2560x1440) | `youtube-banner-maker` | visual | “Download banner” instead of Run, live; 6 clearer labels; colour picker, slider; 4 under More settings | page check |
| Open Graph Image (1200x630) | `open-graph-image-maker` | visual | “Download picture” instead of Run, live; 5 clearer labels; colour picker, slider; 4 under More settings | page check |
| Profile Picture Maker | `profile-picture-maker` | visual | “Download picture” instead of Run, live; 4 clearer labels; slider, colour picker; 3 under More settings | page check |
| Social Character Counter | `social-character-counter` | check | “Count” instead of Run, live | page check, one by one |
| Caption Formatter | `caption-formatter` | text | “Tidy the caption” instead of Run, live; 2 clearer labels; 1 under More settings | page check |
| Line Break Formatter | `line-break-formatter` | text | “Keep line breaks” instead of Run, live; 2 clearer labels | page check |
| Hashtag Formatter | `hashtag-formatter` | text | “Make hashtags” instead of Run, live; 3 clearer labels; 2 under More settings | page check |
| Thread Splitter | `thread-splitter` | text | “Split into posts” instead of Run, live; 2 clearer labels | page check |
| Link-in-Bio Page Generator | `link-in-bio-page-generator` | document | “Download page” instead of Run, live; 3 clearer labels; rows to fill in, colour picker; starts with sample words | page check, browser test |
| Carousel Splitter | `carousel-splitter` | visual | “Download slides” instead of Run, live; 2 clearer labels; − / + buttons; 3 under More settings; starts with sample words | page check, browser test |

### media (45)

| Tool | Id | Layout | What changed | Checked |
|---|---|---|---|---|
| Audio Inspector | `audio-inspector` | check | “Read sound details” instead of Run | page check |
| Waveform Viewer | `audio-waveform-viewer` | visual | “Draw the waveform” instead of Run; 4 clearer labels; 2 under More settings | page check |
| Audio Trimmer | `audio-trimmer` | visual | “Trim audio” instead of Run; 2 clearer labels; 3 under More settings; choose on the preview | page check |
| Audio Spectrogram | `audio-spectrogram` | visual | “Draw the spectrogram” instead of Run; 2 clearer labels; slider; 1 under More settings | page check |
| Extract Audio from Video | `extract-audio-from-video` | file | “Take out the sound” instead of Run; 1 under More settings | page check, browser test |
| Change Audio Volume | `change-audio-volume` | file | “Change the volume” instead of Run; 3 clearer labels; slider; 4 under More settings | page check |
| Audio Fade In / Out | `audio-fade-in-out` | file | “Add fades” instead of Run; 2 clearer labels; slider; 2 under More settings | page check |
| Change Audio Speed | `change-audio-speed` | file | “Change the speed” instead of Run; 1 clearer label; slider; 1 under More settings | page check |
| Change Tempo (Keep Pitch) | `change-audio-tempo` | file | “Change the tempo” instead of Run; 1 clearer label; slider; 1 under More settings | page check |
| Pitch Shifter | `audio-pitch-shifter` | file | “Change the pitch” instead of Run; 1 clearer label; slider; 1 under More settings | page check |
| Audio Cleaner | `audio-cleaner` | file | “Clean up the sound” instead of Run; 1 clearer label; 1 under More settings | page check, browser test |
| Audio Compressor | `audio-compressor` | file | “Make it smaller” instead of Run; 1 clearer label | page check, browser test |
| Reverse Audio | `reverse-audio` | file | “Reverse the sound” instead of Run; 1 under More settings | page check |
| Normalize Audio | `normalize-audio` | file | “Set the volume” instead of Run; 1 clearer label; slider; 1 under More settings | page check |
| Remove Silence | `remove-silence-audio` | file | “Cut the silences” instead of Run; 3 clearer labels; slider; 2 under More settings | page check |
| Stereo ↔ Mono | `stereo-mono-converter` | file | “Convert channels” instead of Run; 1 under More settings | page check |
| Audio to WAV Converter | `audio-to-wav` | file | “Convert to WAV” instead of Run; 1 under More settings | page check |
| Audio Joiner | `audio-joiner` | file | “Join the sounds” instead of Run; 2 clearer labels; 1 under More settings | page check |
| Tone Generator | `audio-tone-generator` | generator | “Download tone” instead of Run, live; 4 clearer labels; slider, − / + buttons; 3 under More settings | page check |
| White / Pink / Brown Noise | `white-pink-brown-noise` | generator | “Download noise” instead of Run, live; 3 clearer labels; slider; 3 under More settings | page check |
| Frequency Sweep | `audio-frequency-sweep` | generator | “Download sweep” instead of Run, live; 4 clearer labels; − / + buttons, slider; 3 under More settings | page check |
| Binaural Beats | `binaural-beats-generator` | generator | “Download beats” instead of Run, live; 4 clearer labels; slider; 2 under More settings; starts with sample words | page check |
| DTMF Tone Generator | `dtmf-tone-generator` | generator | “Download tones” instead of Run, live; 3 clearer labels; slider; 3 under More settings | page check |
| Metronome | `metronome-click-track` | generator | “Download click track” instead of Run, live; 3 clearer labels; slider, − / + buttons; 2 under More settings | page check |
| Video Metadata | `video-metadata` | check | “Read video details” instead of Run; 1 clearer label; 1 under More settings | page check |
| Video Frame Extractor | `video-frame-extractor` | file | “Save the pictures” instead of Run; 6 clearer labels; − / + buttons; 2 under More settings | page check, browser test |
| Video Thumbnails | `video-thumbnails` | file | “Make the overview” instead of Run; 5 clearer labels; − / + buttons; 2 under More settings | page check |
| Video to GIF | `video-to-gif` | file | “Make a GIF” instead of Run; 4 clearer labels; slider; 2 under More settings | page check, browser test |
| Trim Video | `trim-video` | visual | “Trim video” instead of Run; 4 clearer labels; 5 under More settings; choose on the preview | page check, browser test |
| Crop Video | `crop-video` | visual | “Crop video” instead of Run; 3 clearer labels; slider; 3 under More settings | page check |
| Compress Video | `compress-video` | file | “Make it smaller” instead of Run; 3 clearer labels; 2 under More settings | page check, browser test |
| Resize Video | `resize-video` | visual | “Resize video” instead of Run; 4 clearer labels; 3 under More settings | page check |
| Remove Audio from Video | `remove-audio-from-video` | file | “Remove the sound” instead of Run; 2 clearer labels; 3 under More settings | page check |
| Images to GIF | `image-sequence-to-gif` | file | “Make a GIF” instead of Run; 4 clearer labels; slider; 2 under More settings | page check |
| Rotate / Flip Video | `rotate-flip-video` | visual | “Turn the video” instead of Run; 3 clearer labels; 3 under More settings | page check |
| Change Video Speed | `change-video-speed` | file | “Change the speed” instead of Run; 5 clearer labels; slider; 5 under More settings | page check |
| Video Converter (WebM / MP4) | `video-converter` | file | “Convert video” instead of Run; 2 clearer labels; 2 under More settings | page check, browser test |
| Fit Video Under a Size | `video-to-size` | file | “Make it fit” instead of Run; 2 clearer labels; 1 under More settings | page check, browser test |
| Clean Up Video Sound | `video-sound-cleaner` | file | “Clean up the sound” instead of Run; 1 clearer label; 1 under More settings | page check, browser test |
| Merge Videos | `video-joiner` | file | “Merge videos” instead of Run; 1 clearer label; 2 under More settings | page check, browser test |
| Screen Recorder | `screen-recorder` | editor | Clear first step; Download named the same | browser test |
| Burn In Subtitles | `burn-subtitles` | editor | A sample to try; Download named the same | browser test |
| Voice Recorder | `audio-recorder` | editor | Clear first step; Download named the same | browser test |
| Subtitle Converter | `subtitle-converter` | text | “Convert subtitles” instead of Run, live | page check |
| Resync Subtitles | `subtitle-resync` | text | “Fix the timing” instead of Run, live; 2 clearer labels; slider; 1 under More settings | page check |
