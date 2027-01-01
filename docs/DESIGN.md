# Design

Reference inputs (study only): backbencher.site and dusk.bot screenshots supplied by the owner (not stored in repo).
Rule: layout and feel only. No copied logo, art, copy, or code. Dusk's source is PolyForm Noncommercial and is never reused.

## Idea
A calm, quiet tool app (`quiet-ui-taste`) with **one** personality moment: pixels. Pixel display type for big headings, a dithered pixel divider, and a small pixel mascot ("Bit", a cog-headed robot) used in empty/working/success states and the app icon. Everything else is plain, tonal, borderless.

Differences from references: warm paper neutrals, ink-black buttons and one signal blue; the mascot is ours; headings are a pixel sans, not a pixel serif; no sponsor strip; no numbered 01/02/03 eyebrows.

Colours, type and radii are in **Revision 3** below and in `apps/web/src/styles/tokens.css`. The first version used tangerine; nothing does any more.

## Screens
1. **Shell:** left sidebar (logo, search field with ⌘K, Home / All tools / Favorites / Recent, 12 categories with live counts, footer: "Runs on this device", theme toggle). Main area scrolls. Under 860px the sidebar becomes a drawer.
2. **Home:** pixel headline ("Drop a file. Get it done."), one large search/drop card (drop zone + "Choose file" + paste), detected-file result list, Quick actions row, Recent, Favorites, category list rows (not a card grid), pixel dither divider between hero and content, Download desktop app + GitHub links.
3. **Category / All tools:** title, count, filter input, sort (A–Z, Recent), list rows with icon, name, one-line description, local badge.
4. **Tool page:** see **Tool pages** at the end. There is no general page with input, options and Run any more.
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
- **Drop card.** Warm paper, dotted halftone background, dashed rounded outline, white rounded upload icon, a title and one solid "Choose files" button.
- **Wheel scope.** The wheel never appears as decoration in the app; only for a selected file (shortcut, right-click) or while dragging a file.
- **Desktop.** No marketing, no download links (`data-web-only`), no web footers. Home is file-first: badge, headline, one drop card, search, recent and favourites, categories.
- **Motion.** 120-240ms ease-out hover/press, the dither reveal, the wheel. No idle loops.

## Tool pages
A page is described in `packages/tools/src/ui/<category>.ts` and drawn by `apps/web/src/components/tool/`. Nothing about one tool is written in a component.

| Layout | For | The page |
|---|---|---|
| file | files in, files out | One big drop area. Then the files on the left, the finished file and Download on the right. |
| visual | anything you judge by eye | The picture, page or CSS large on the left, controls on the right, live. **Show the original** flips back. |
| text | text in, text out | Two boxes side by side, live. Settings are one row above them. |
| calculator | a few inputs, one answer | The answer large, the working below it. |
| generator | something new each time | The result first, Copy and **Make another** under it, settings last. |
| document | bills, letters, forms | A form in sections, the page beside it. A marked sample until the required fields are filled; it cannot be downloaded. |
| check | is this right? | The verdict, then why, then what to do. |
| lookup | reference lists | A search box and cards, each with Copy. |
| editor | 13 tools with their own screen | Drop or **Try with a sample**, then the editor. |

Rules
- **One main button**, black, named after the job: "Compress images", never "Run". Where the answer is live, the button is Copy or Download.
- **One to three choices in view.** The rest sit under **More settings**, which lists what is inside. Something required is never in there.
- **The right control.** Two to four short choices are a segmented row, longer lists a select, amounts a slider with a number box, colours a swatch, lists real rows, dates a date picker, passwords hidden with **Show**.
- **Labels say what you get**, with the unit inside the field. A help line only where the label cannot carry it.
- **Files are the one coloured moment**: a green mark, the size or the saving, Download, and "What next?" which hands the file on.
- **Errors** say what is wrong and what to do, keep everything typed, and offer a report that leaves out file names and text.
- **Phones**: one column, targets of 44 px, no sideways scrolling, and the result is scrolled into view.
- **Motion** is 120 to 240 ms and stops with reduced motion.
