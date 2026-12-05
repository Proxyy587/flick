# Third-party software
| Package | Licence | Used for |
| --- | --- | --- |
| next, react, react-dom | MIT | UI |
| pdf-lib | MIT | PDF merge/split/rotate/metadata |
| fflate | MIT | ZIP |
| yaml | ISC | YAML ⇄ JSON |
| tauri, tauri plugins | MIT / Apache-2.0 | Desktop shell |
| geist (Geist, Geist Mono, Geist Pixel) | SIL OFL 1.1 | Fonts, self-hosted via the `geist` package |
| clipboard-rs | MIT / Apache-2.0 | Reading copied files for the desktop wheel |
| vitest, @playwright/test, typescript, turbo | MIT / Apache-2.0 | Dev tooling |
Pixel icons and the toolbox logo were drawn for this project. The four halftone images were supplied by the owner (provenance and licence to be confirmed before publishing). Dusk (`DuskBotAI/duskbot`, PolyForm Noncommercial) was studied for ideas only; none of its code or art is included.

## Build-time and test-only (not shipped)
- `@img/sharp-libvips-*` (LGPL-3.0-or-later) comes with Next.js for its image optimiser. Images are unoptimised in the static export, and it is absent from the web output and the desktop app (checked by searching the output for `libvips`).
- `axe-core`, `@axe-core/playwright` (MPL-2.0) are used only by the accessibility tests.
- `caniuse-lite` (CC-BY-4.0) is data used by the build.
`pnpm audit --prod` reported no known vulnerabilities on 2026-12-05.
