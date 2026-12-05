# Competitive analysis

Research date: 2026-12-05. Method: fetched public pages (text only, no rendering) plus the owner's screenshots.
Anything marked **unverified** was not observed directly.

## 1. Reference products

| Product | Role | What we take | What we do NOT take |
| --- | --- | --- | --- |
| JellyKit (jellykit.site) | Direct competitor | Category model, universal file drop, quick actions, local-first claim | Branding, copy, code, tool UIs |
| backbencher.site | Layout reference (screenshots only; page is client-rendered, fetch returned an empty shell) | Sidebar + search-first IA, pixel-dither section dividers | Name, logo, copy, dither art |
| dusk.bot | Visual personality | Pixel sprites as brand mascots inside a clean modern UI | Code, sprites, logo |

### Dusk licence finding
The source repo is `DuskBotAI/duskbot` (not `dusk-labs/dusk`). Its licence is **PolyForm Noncommercial 1.0.0**, with
commercial use needing a separate licence. Gizmobit is MIT, so **no Dusk code or art may be copied or adapted into this repo**.
A reference clone lives outside the repo at `~/Developer/Projects/_refs/dusk-ref` for personal study only and is never vendored.
Our pixel engine is written from scratch.

## 2. JellyKit observed structure

- Left sidebar with 12 categories (+1 empty "Career"), counts per category, ⌘K search.
- Hero: "Everything you need. Right in your browser." Claims 546 tools, "3,000,000+ users" (**unverified claim by them**).
- **Universal drop** card: accepts Image, PDF, CSV, JSON, ZIP, Text, Audio, Video, SVG, Font; "Choose file" and paste.
- Home sections: Quick actions (12), Recent files, Favorites, Most used (16), Browse, per-category featured rows, privacy block.
- Category pages: featured cards, popular list, sort (Recommended / Popular / Recently used / A–Z), "works with" filter chips.
- Routes `/tools/<slug>/`, `/<category>/`, a `/zh/` locale tree, build-time sitemap (~2 MB). robots.txt blocks `/settings/ /favorites/ /recent/`.
- Sponsor strip with 10 sponsors (revenue model).
- No desktop app or installer found on any page read. **This is our main opening.**
- Privacy copy: "Nothing leaves your device", "Works offline". Contradicted by its own HTTP Client tool (network by nature).
  We will label network tools explicitly instead of making a blanket claim.

### Category counts (as displayed; tools are cross-listed so the sum is ~696 for ~546 unique)

| Category | JellyKit | backbencher (screenshot) |
| --- | --- | --- |
| Images | 99 | 99 |
| PDF | 61 | 61 |
| Media | 41 | 41 |
| Developer | 134 | 134 |
| Data | 38 | 38 |
| Text | 68 | 68 |
| Design | 45 | 45 |
| Utilities | 91 | 91 |
| Business | 32 | 32 |
| Social | 33 | 33 |
| Security | 36 | 36 |
| Files | 17 | 17 |

The two catalogues are numerically identical, which tells us the 12-category / ~547-tool shape is the market baseline.
Matching the *shape* is fine; our tool list, naming, and implementations are our own.

## 3. Tool inventory (full lists observed for Images, PDF, Developer, Security; partial for the rest)

Full names are in `docs/TOOL_ROADMAP.md`. Observed clusters:

- **Images (99):** editor, compress/convert/resize/crop/rotate, metadata, batch variants, filters (~20), mockups, favicon/app-icon, ASCII, sprite sheet, GIF, remove background (solid colour only), format pairs (JPG↔PNG↔WebP↔AVIF).
- **PDF (61):** merge/split/extract/reorder/rotate, compress, annotate, sign, watermark, page numbers, redact, protect/unlock, inspectors, N-up, booklet, to/from images/text/HTML.
- **Developer (134):** JSON/YAML/XML/SQL/CSS/HTML formatters, encoders (Base64/URL/HTML/hex/Unicode), hashes/IDs, JWT, regex, cron, cURL converters, git helpers, network calculators, case converters, CSS calculators.
- **Security (36):** password/passphrase/secret generators, EXIF remove, encrypt/decrypt, TOTP, key pairs, redaction.
- **Media (41, partial):** audio trim/fade/volume/spectrogram, video trim/crop/compress/to-GIF/thumbnails.
- **Data, Text, Design, Utilities, Business, Social, Files:** only 5–15 names each seen on the home page (CSV Studio, Markdown editor, word counter, gradient/shadow generators, unit converters, QR, invoice generator, social image sizes, ZIP tools).

## 4. Gaps and our differentiation

| Opportunity | Why it matters |
| --- | --- |
| **Native desktop apps (macOS / Windows / Linux)** | No competitor ships one. Gives global launcher, real filesystem, true batch jobs, background work. |
| **Honest per-tool privacy labels** (Local / Needs network) | Competitor makes a blanket claim that its own tools contradict. |
| **Sequential workflows** (chain tools, save, share) | Competitor tools are one-shot; chaining is the power-user gap. |
| **Universal drop that only offers implemented actions** | Never show dead buttons. |
| **Open source (MIT)** | Competitor is closed; contributors can add tools. |
| **Mascot-driven pixel identity** | Memorable, shareable screenshots. |

## 5. Implementation priorities

1. Foundation: registry, engine, file detection, design system, web shell, search, drop.
2. 25 real tools (developer + image + PDF + file) with tests. Honest count, no placeholders.
3. Desktop (Tauri 2): launcher, native files, batch.
4. Workflows.
5. Catalogue expansion toward the ~550 roadmap, category by category. Each tool only counts when functional.

## 6. Risks

- ~550 tools is a long tail. Plan: generate families of simple tools from shared engines (case converters, unit converters, social sizes, format pairs) and count them only once working and tested.
- Heavy media (video) needs ffmpeg.wasm (web) or native ffmpeg (desktop); licensing (LGPL/GPL build flags) must be checked before adoption.
- JellyKit's public claims (users, tool count) are unverified and not repeated in our marketing.
