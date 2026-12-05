# images-a  (category: images unless noted; canvas-based tools use needsBrowser; accepts image files; many support several files at once)
Photo Editor | Crop, adjust (brightness, contrast, saturation, exposure), filter and annotate text on a photo in one pass
Screenshot Studio | Frame a screenshot with a background, padding, rounded corners and a shadow [+design]
Remove Metadata | Strip EXIF/GPS by re-saving without re-encoding where possible (JPEG segment stripping; PNG chunk stripping) [+security]
Image Optimizer | One-click WebP optimization for the web
Batch Resize | Resize dozens of images at once, output as ZIP
Batch Converter | Convert many images to one format, ZIP
Batch Compressor | Compress a whole set of images, ZIP
Blur & Redact | Blur or black-box rectangles given as coordinates/percentages [+security]
Pixelate | Pixelate a chosen region
Image Splitter | Cut an image into a grid of tiles, ZIP
Image Combiner | Join images side by side or stacked
Contact Sheet | Lay many images out in a captioned grid [+files]
Color Extractor | Dominant colours as HEX list [+design]
Palette from Image | CSS-ready palette (custom properties) from a photo [+design]
Image Dimensions | Width, height, aspect ratio, megapixels (no decode needed where headers suffice)
Image Compare | Difference view between two images (diff image + % changed)
Image Watermark | Stamp text across one or many images
Image Filters | Film looks: Noir, Warm, Matte, Fade, Cool
Image Effects | Many effects in one tool: duotone, halftone, sketch, emboss, edges, posterize and more (share the pure pixel functions below)
Grayscale Image | Black and white
Sepia Filter | Warm vintage tones
Invert Colors | Negative
Duotone Effect | Map shadows/highlights to two colours
Posterize Image | Reduce to a few levels
Black & White Threshold | Pure black/white, adjustable cutoff
Emboss Effect | Raised relief
Edge Detection | Sobel outlines
Photo to Pencil Sketch | Pencil drawing look
Halftone Generator | Comic-style dot screens
Pixelate Image | Blocky pixel-art look for the whole image
Colorize Image | Tint with one colour
Vignette | Darken edges
Film Grain | Analog grain
Blur Image | Whole-image blur
Sharpen Image | Crisper detail
Gamma Correction | Brighten/darken midtones
Hue Shift | Rotate hues
Solarize | Partial inversion
Color Blindness Check (Image) | Preview an image under protanopia, deuteranopia, tritanopia, achromatopsia [+design]
Color Blindness Simulator | Same simulation for images and palettes (text palette input allowed) [+design]
Image Viewer | SKIP (live viewer)
Notes: put pixel maths (per-pixel functions over RGBA Uint8ClampedArray) in exported pure functions and test them in Node with synthetic pixel arrays; only the decode/encode glue needs the browser.
