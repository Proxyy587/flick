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


## Revision 3 (warm paper, dither)
Theme: calm and organised, pixelated only through dither, halftone and mono type. Not heavy pixel fonts.
- **Colour (tokens.css).** Light = warm paper: page `#f4f1ec`, card `#fff`, inset `#ebe7e0`, ink `#1c1b19`, ink-2 `#57544e`, ink-3 `#6d6a64` (4.5:1 on the page; safe for small text), hairline 8% ink. Dark: page `#141311`, card `#1c1b19`, ink `#efece6`. Primary actions are ink-black pills (`--on-ink` text). One signal blue (`--accent` `#2f54ff`) only for focus, selection and progress highlights. Twelve desaturated category hues (`--cat-*`) colour the small rounded icon tiles (`.ico[data-cat]`), mixed into the surface so they work in both themes.
- **Type.** Geist 400 and 500 only (no 600/700 anywhere), Geist Mono for file names, sizes, counts and kbd. App density 13-14px. The native desktop shell (`html[data-host=desktop]`) keeps the system font stack; web uses Geist.
- **Surfaces.** Tonal, few borders: cards are white on paper with no outline, sidebar is a darker paper tone with no divider, the active nav row is a solid ink pill. Radii 6/8/12/16/20/28.
- **Dither kit (`components/dither.tsx`).** `DitherReveal` (canvas, 8x8 Bayer): an image resolves from a coarse 1-bit ink-on-paper dither, to a fine 4-level colour dither, to the real picture, scanning top to bottom as `progress` goes 0..1; non-decodable sources use a seeded placeholder; reduced motion jumps to the final state. `DitherBurst` is the radial halo behind the drop icon (grows while dragging over). `UploadCard` = reveal + mono name + "x of y MB" + speed/eta + 28-segment bar + green done line + X. `useProgress` returns real runner progress, else an eased estimate that never reaches 100% on its own. `DragPill` follows the pointer during a file drag (file icon while dragging, thumbnail and name after the drop). Hidden when the wheel is open.
- **Drop card.** Warm paper, dotted halftone background, dashed rounded outline, white rounded upload icon, "Drop to upload" / "or browse".
- **Wheel scope.** The wheel never appears as decoration in the app; only for a selected file (shortcut, right-click) or while dragging a file.
- **Desktop.** No marketing, no download links (`data-web-only`), no web footers. Home is file-first: badge, headline, one drop card, search, recent and favourites, categories.
- **Motion.** 120-240ms ease-out hover/press, the dither reveal, the wheel. No idle loops.
