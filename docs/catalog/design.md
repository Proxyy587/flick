# design  (category: design unless noted. Existing: color-converter aspect-ratio-calculator)
Color Picker | convert HEX, RGB, HSL, HSV, OKLCH from one input (all outputs)
Palette Generator | harmonies, shades, tints, full scales (CSS vars output)
Gradient Generator | linear, radial, conic CSS
Shadow Generator | layered box-shadows CSS
Border Radius | per-corner CSS
Contrast Checker | WCAG 2 ratio, AA/AAA for text and UI [+developer]
Type Scale | modular scale CSS
Font Pairing | suggest heading/body pairs from a built-in list (write a small curated table; include CSS)
Font Preview | preview a font file as a specimen PNG (needsBrowser, FontFace API)
SVG Viewer | summarise and render safely: strip scripts/handlers, output sanitized SVG file + facts
SVG Optimizer | minify, strip editor metadata
SVG Inspector | viewBox, dimensions, element counts, safety report
Spacing Calculator | px⇄rem and spacing scales as CSS tokens
Text Shadow Generator | layered, 3D, neo-brutal
Glassmorphism Generator | CSS
Neumorphism Generator | CSS
Neo-Brutalism Generator | CSS
CSS Button Generator | solid, outline, soft, neo-brutal with hover states
CSS Blob Generator | border-radius blobs (seedable)
CSS Noise Generator | grain as an inline SVG data URI
CSS clamp() Generator | fluid sizes between two viewport widths [+developer]
Responsive Font Calculator | clamp() from min/max
px ⇄ rem / em Converter | [+developer,utilities]
Viewport Unit Calculator | vw/vh/vmin/vmax to px [+developer,utilities]
8px Grid Calculator | snap to a grid [+developer,utilities]
Golden Ratio Calculator | split by φ, build type scale [+developer,utilities]
CSS Pattern Generator | patterns as pure CSS backgrounds [+images]
DPI & Print Size | pixels, inches, DPI [+utilities]
Hex Viewer | SKIP (owned by files batch)
Notes: tests use known colour conversions (e.g. #ff0000 -> hsl(0 100% 50%)); contrast #000/#fff = 21.
