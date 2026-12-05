# Design

Reference inputs (study only): backbencher.site and dusk.bot screenshots supplied by the owner (not stored in repo).
Rule: layout and feel only. No copied logo, art, copy, or code. Dusk's source is PolyForm Noncommercial and is never reused.

## Idea
A calm, quiet tool app (`quiet-ui-taste`) with **one** personality moment: pixels. Pixel display type for big headings, a dithered pixel divider, and a small pixel mascot ("Bit", a cog-headed robot) used in empty/working/success states and the app icon. Everything else is plain, tonal, borderless.

Differences from references: warm paper neutrals and a single tangerine accent (reference uses cobalt); mascot is ours; headline font is a pixel sans, not a pixel serif; no sponsor strip; no numbered 01/02/03 eyebrows.

## Tokens
- Surfaces (light): app `#f6f4ef`, panel `#efece5`, raised `#fbfaf7`, control `#e9e5dc`, inset `#e3dfd5`.
- Surfaces (dark): app `#141312`, panel `#0f0e0d`, raised `#1d1b19`, control `#262321`, inset `#191715`.
- Ink: light `#1d1a16`, dark `#f2efe9`; secondary 66%, tertiary 56% (contrast-checked).
- Accent: tangerine `#e8590c` (light) / `#ff7a2f` (dark), `accent-text` variants, ink-on-accent `#fff` / `#1a0d03`.
- Status: ok `#2f9e6b`, danger `#d6334a`, warn `#c77700`.
- Radius ladder 6 · 8 · 12 · 14 · 16 · pill. Spacing 4-based. Type: Geist (UI), Geist Mono (data), Pixelify Sans (display only, ≥ 28px). Weights 400/500/600.
- Motion tokens 100/150/200/300 ms, default out `cubic-bezier(0.22,1,0.36,1)`, `--motion-scale`, reduced-motion = fades only.
- Focus ring neutral 2px, offset 2px.

## Screens
1. **Shell:** left sidebar (logo, search field with ⌘K, Home / All tools / Favorites / Recent, 12 categories with live counts, footer: "Runs on this device", theme toggle). Main area scrolls. Under 860px the sidebar becomes a drawer.
2. **Home:** pixel headline ("Drop a file. Get it done."), one large search/drop card (drop zone + "Choose file" + paste), detected-file result list, Quick actions row, Recent, Favorites, category list rows (not a card grid), pixel dither divider between hero and content, Download desktop app + GitHub links.
3. **Category / All tools:** title, count, filter input, sort (A–Z, Recent), list rows with icon, name, one-line description, local badge.
4. **Tool page:** header (name, description, favorite, "Runs on this device"), input area (text and/or drop), options card, primary button, result with copy/download and meta, related tools, supported-format line.
5. **Workflows:** list of saved workflows + builder: ordered steps, add step picker, per-step options, Run/Cancel, per-step progress, export/import.
6. **Command palette (⌘K):** centered 560px, grouped results, arrow/enter, recent first.
7. **Desktop launcher:** compact 640×84+results window opened by global shortcut (⌥Space), same palette component.
8. **Settings:** theme, reduced motion, launcher shortcut (desktop), clear local data.

## Components (each built once)
Button (primary pill inverted ink / secondary / ghost), IconButton, Input, Textarea, Select, Switch, Segmented, Chip, Badge, Kbd, Tooltip, Dialog, Popover/Menu, Toast, Progress (pixel-segment bar), DropZone, ToolRow, SectionTitle, DitherDivider, Sprite (canvas pixel renderer), EmptyState (mascot), ErrorNotice, Skeleton.

## States
Empty, loading (skeleton with final layout), error (what happened + retry), long names (truncate + title), disabled with reason, offline (tools keep working), reduced motion.

## Icons
Custom pixel icon set (16×16 grid, 1 colour) drawn as strings in code: one per category plus common actions. One stroke grid, no emoji.

## Audit
Playwright screenshots: home, category, tool, workflow, palette, settings × light/dark × 1280 and 390 wide. Contrast script for ink tokens. Fix defects, then save the approved set as baseline.


## Revision 2 (landing and app)
Reference check (rendered pages): Dusk is a white page with clean grotesk text, one saturated panel and restrained pixel accents; JellyKit is calm and functional. Gizmobit now: white / near-black neutrals, one cobalt accent, **Geist** for text and **Geist Pixel** (Square for headings, Grid for the giant "local.") for display. Logo: a pixel toolbox (the earlier mascot read as a character, not a toolset). Images have one job each: blue halftone = the desktop wallpaper the demo runs on; rust = privacy statement; teal = final call to action.
