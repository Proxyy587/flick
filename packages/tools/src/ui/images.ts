import type { UiEntry, UiFile } from "./types";

type F = NonNullable<UiEntry["fields"]>[string];
const saveAs: F = { label: "Save as", more: true, choices: { auto: "Same type", "image/png": "PNG", "image/jpeg": "JPG", "image/webp": "WebP" }, help: "Same type keeps a JPG as JPG. Everything else becomes PNG." };
const saveAsOne: F = { ...saveAs, choices: { ...saveAs.choices, auto: "Automatic" }, help: "PNG is sharpest. JPG is smaller but cannot be see-through." };
const zip: F = { label: "Put several in one ZIP", more: true };
const colour = (label: string, rest: F = {}): F => ({ label, control: "color", ...rest });
const slide = (label: string, min: number, max: number, rest: F = {}, step = 1, ends?: [string, string]): F => ({ label, control: "slider", slider: { min, max, step, ...(ends ? { ends } : {}) }, ...rest });
const fonts = { sans: "Plain", serif: "Serif", mono: "Typewriter", impact: "Meme", rounded: "Rounded" };
/** A live effect: drop pictures, see one change, download them all. */
const effect = (e: Omit<UiEntry, "layout" | "action"> & { drop: string; action?: string }): UiEntry => {
  const { drop, action = "Download picture", ...rest } = e;
  return { layout: "visual", action, live: true, each: true, input: { label: drop, more: "Add more pictures" }, ...rest };
};

const turns = { "0": "Not at all", "90": "Right", "180": "Upside down", "270": "Left" };
const keep: F = { label: "Part to keep", choices: { "0": "Top or left", "0.5": "Middle", "1": "Bottom or right" } };
/** On file pages the results come as a list to save one by one or all together. */
const separate = { zip: false };
const quality = (rest: F = {}): F => slide("Quality", 10, 100, { help: "90 suits most pictures.", ...rest }, 1, ["Smaller file", "Better picture"]);
/** One file type in, another out. */
const convert = (from: string, to: string, empty: string, next: string[], description: string): UiEntry => ({
  layout: "file", action: `Convert to ${to}`, working: `Making ${to} files`, start: separate,
  input: { label: `Drop your ${from} pictures`, more: `Add more ${from} pictures` }, empty, next, description,
  fields: { ...(to === "PNG" ? {} : { quality: quality() }), ...(to === "JPG" ? { bg: colour("Fill see-through parts with", { more: true, help: "JPG cannot be see-through." }) } : {}), zip },
});
/** Crops to one fixed shape, keeping the part you name. */
const cropTo = (drop: string, empty: string, next: string[], description: string): UiEntry => effect({
  drop, working: "Cropping", empty, next, description,
  fields: { focus: { label: "Part to keep", choices: { center: "Middle", top: "Top", bottom: "Bottom", left: "Left", right: "Right" }, help: "Top suits faces and titles." }, width: { label: "Width", choices: { keep: "Keep every pixel" } } },
});

export const imagesUi: UiFile = {
  "image-compressor": {
    layout: "file", action: "Compress images", working: "Making your images smaller",
    input: { label: "Drop the images you want to make smaller", more: "Add more images" },
    empty: "The same pictures in smaller files, ready to email or upload.",
    next: ["image-resizer", "image-converter", "remove-image-metadata"],
    fields: {
      quality: { label: "Quality", control: "slider", slider: { min: 10, max: 100, step: 1, ends: ["Smaller file", "Better picture"] }, help: "75 looks the same to most people." },
      format: { label: "Save as", more: true, choices: { keep: "Same type as the original", auto: "Pick for me: WebP where possible", "image/jpeg": "JPG", "image/webp": "WebP", "image/png": "PNG with fewer colours" } },
      maxWidth: { label: "Shrink pictures wider than", more: true, unit: "px", blank: 0, placeholder: "Keep the size", help: "Leave empty to keep the size. 1920 fills most screens." },
    },
  },
  "image-cropper": {
    layout: "visual", action: "Download picture", working: "Cropping", live: true, each: true,
    input: { label: "Drop a picture to crop", more: "Add more pictures" }, picker: { kind: "box", x: "x", y: "y", w: "w", h: "h", when: { key: "mode", is: ["rect"] } },
    empty: "Just the part of the picture you want.", next: ["image-resizer", "image-compressor"],
    fields: { mode: { label: "How to crop", choices: { ratio: "Set shape", rect: "Draw it" } }, ratio: { label: "Shape", showIf: { key: "mode", is: ["ratio"] } }, x: { label: "From left", unit: "px", more: true, showIf: { key: "mode", is: ["rect"] } }, y: { label: "From top", unit: "px", more: true, showIf: { key: "mode", is: ["rect"] } }, w: { label: "Width", unit: "px", more: true, showIf: { key: "mode", is: ["rect"] } }, h: { label: "Height", unit: "px", more: true, showIf: { key: "mode", is: ["rect"] } } },
  },
  "blur-redact-image": {
    layout: "visual", action: "Download picture", working: "Hiding the areas", live: true, each: true,
    input: { label: "Drop a picture with something to hide", more: "Add more pictures" }, picker: { kind: "boxes", key: "regions" },
    empty: "The same picture with the private parts covered.", next: ["pixelate-region", "remove-image-metadata"],
    fields: { mode: { label: "Hide with", choices: { box: "Solid box", blur: "Blur" }, help: "A solid box is safest. Some blurs can be undone." }, color: { label: "Box colour", control: "color", showIf: { key: "mode", is: ["box"] } }, radius: { label: "Blur strength", control: "slider", slider: { min: 1, max: 100, step: 1 }, showIf: { key: "mode", is: ["blur"] } }, regions: { label: "Exact areas", more: true, help: "One per line: left, top, width, height." }, format: { label: "Save as", more: true } },
  },
  "image-background": effect({
    drop: "Drop a picture or screenshot", working: "Adding the background",
    empty: "Your picture on a colourful background, as a PNG.", next: ["screenshot-studio", "browser-mockup", "image-resizer"],
    description: "Put a picture or screenshot on a coloured background with space, round corners and a shadow.",
    fields: { background: { label: "Background" }, padding: slide("Space around it", 0, 600, { unit: "px" }, 10), radius: slide("Round corners", 0, 200, { unit: "px" }), shadow: slide("Shadow", 0, 200, { unit: "px", more: true }), ratio: { label: "Shape", more: true, choices: { auto: "Fit the picture" } }, scale: { label: "Picture size", more: true, help: "1 is full size, 0.5 is half." } },
  }),
  "image-resizer": effect({
    drop: "Drop the pictures you want to resize", working: "Resizing",
    empty: "The same picture at the size you choose.", next: ["image-compressor", "image-cropper", "image-converter"],
    description: "Change the size of pictures in pixels or percent, without stretching them.",
    fields: {
      mode: { label: "How to resize", choices: { fit: "Fit a size", percent: "By percent", exact: "Exact size" } },
      width: { label: "Width", unit: "px", blank: 0, placeholder: "Automatic", showIf: { key: "mode", is: ["fit", "exact"] } },
      height: { label: "Height", unit: "px", blank: 0, placeholder: "Automatic", showIf: { key: "mode", is: ["fit", "exact"] }, help: "Leave one side empty to keep the shape." },
      percent: slide("New size", 1, 400, { unit: "%", showIf: { key: "mode", is: ["percent"] }, help: "100 is the size it has now." }),
      noUpscale: { label: "Never make it larger", more: true, showIf: { key: "mode", is: ["fit"] } },
    },
  }),
  "image-converter": {
    layout: "file", action: "Convert pictures", working: "Converting your pictures",
    input: { label: "Drop the pictures you want to convert", more: "Add more pictures" },
    empty: "The same pictures as PNG, JPG or WebP files.", next: ["image-compressor", "image-resizer", "images-to-pdf"],
    description: "Turn pictures into PNG, JPG or WebP. Opens GIF and BMP too.",
    fields: { format: { label: "Turn into", choices: { "image/jpeg": "JPG" } }, quality: slide("Quality", 10, 100, { showIf: { key: "format", is: ["image/jpeg", "image/webp"] } }, 1, ["Smaller file", "Better picture"]), background: colour("Fill see-through parts with", { showIf: { key: "format", is: ["image/jpeg"] }, help: "JPG cannot be see-through." }) },
  },
  "image-rotate-flip": effect({
    drop: "Drop the pictures you want to turn", working: "Turning",
    empty: "Your picture turned or mirrored.", next: ["image-cropper", "image-resizer", "batch-rotate"],
    description: "Turn a picture a quarter at a time, or mirror it.",
    fields: { angle: { label: "Turn", choices: { "0": "Not at all", "90": "Right", "180": "Upside down", "270": "Left" } }, flipH: { label: "Mirror left to right" }, flipV: { label: "Mirror top to bottom" } },
  }),
  "color-palette-extractor": {
    layout: "check", action: "Copy colours", working: "Finding the colours", live: true, show: "text",
    input: { label: "Drop a picture to see its colours" },
    empty: "The main colours of your picture, ready to copy.", next: ["palette-from-image", "palette-generator", "contrast-checker"],
    description: "Find the main colours in a picture, with their HEX codes.",
    fields: { count: { label: "How many colours", control: "stepper" } },
  },
  "image-metadata": {
    layout: "check", action: "Check the photo", working: "Reading the photo", live: true, key: "GPS location",
    input: { label: "Drop a photo to see what is hidden in it" },
    empty: "Whether the photo holds a location, and its camera, date and size.", next: ["remove-image-metadata", "image-dimensions", "blur-redact-image"],
    description: "See if a photo holds a location, camera details or a date, and save a clean copy.",
    fields: { strip: { label: "Also make a clean copy", help: "A copy saved again without the hidden details." } },
  },
  "photo-editor": effect({
    drop: "Drop a photo to edit", working: "Editing", action: "Download photo",
    empty: "Your photo with the light, colour and crop you choose.", next: ["image-film-filters", "image-compressor", "add-text-to-image"],
    description: "Crop a photo, change its light and colour, and add a film look or a line of text.",
    fields: {
      brightness: slide("Brightness", -100, 100, {}, 1, ["Darker", "Lighter"]), contrast: slide("Contrast", -100, 100, {}, 1, ["Softer", "Stronger"]), saturation: slide("Colour", -100, 100, {}, 1, ["Grey", "Vivid"]),
      look: { label: "Film look", choices: { noir: "Black and white", matte: "Matte", fade: "Faded" } }, crop: { label: "Crop to", help: "Cut from the middle." },
      exposure: slide("Exposure", -3, 3, { more: true }, 0.1, ["Darker", "Lighter"]), text: { label: "Text on the photo", more: true, placeholder: "No text" }, textPos: { label: "Text position", more: true }, textSize: slide("Text size", 1, 40, { more: true, unit: "%", help: "Share of the photo's height." }), textColor: colour("Text colour", { more: true }), format: saveAs,
    },
  }),
  "screenshot-studio": effect({
    drop: "Drop a screenshot", working: "Framing the screenshot",
    empty: "Your screenshot on a clean background, ready to share.", next: ["browser-mockup", "image-background", "phone-mockup"],
    description: "Put a screenshot on a coloured background with round corners, a shadow and a window bar.",
    fields: {
      background: { label: "Background", choices: { custom: "My own colour" } }, custom: colour("Your colour", { showIf: { key: "background", is: ["custom"] } }), padding: slide("Space around it", 0, 600, { unit: "px" }, 8), bar: { label: "Add a window bar with dots" },
      radius: slide("Round corners", 0, 200, { unit: "px", more: true }), shadow: slide("Shadow", 0, 200, { unit: "px", more: true }), ratio: { label: "Shape", more: true, choices: { auto: "Fit" } }, scale: { label: "Picture size", more: true, help: "1 is full size, 0.5 is half." },
    },
  }),
  "remove-image-metadata": {
    layout: "file", action: "Remove hidden details", working: "Cleaning your photos",
    input: { label: "Drop the photos you want to clean", more: "Add more photos" },
    empty: "The same photos without location, camera details or notes.", next: ["image-metadata", "blur-redact-image", "image-compressor"],
    description: "Take the location, camera details and notes out of photos. The picture itself is not changed.",
  },
  "image-optimizer": {
    layout: "file", action: "Make them web ready", working: "Making your pictures lighter",
    input: { label: "Drop the pictures for your website", more: "Add more pictures" },
    empty: "Lighter pictures that load faster on a web page.", next: ["image-compressor", "image-resizer", "svg-optimizer"],
    description: "Make pictures lighter for a website: saved as WebP where possible, and not too wide.",
    fields: { quality: slide("Quality", 10, 100, { help: "80 suits most photos." }, 1, ["Smaller file", "Better picture"]), maxWidth: { label: "Shrink pictures wider than", unit: "px", blank: 0, placeholder: "Keep the size" } },
  },
  "batch-image-resize": {
    layout: "file", action: "Resize all", working: "Resizing your pictures",
    input: { label: "Drop all the pictures you want to resize", more: "Add more pictures" },
    empty: "A ZIP with every picture at the new size.", next: ["batch-image-compressor", "batch-image-converter", "batch-crop-to-ratio"],
    description: "Resize many pictures in one go and get them back in one ZIP.",
    fields: {
      mode: { label: "How to resize", choices: { fit: "Fit a size", percent: "By percent", exact: "Exact size" } },
      width: { label: "Width", unit: "px", blank: 0, placeholder: "Automatic", showIf: { key: "mode", is: ["fit", "exact"] } }, height: { label: "Height", unit: "px", blank: 0, placeholder: "Automatic", showIf: { key: "mode", is: ["fit", "exact"] }, help: "Leave one side empty to keep the shape." },
      percent: slide("New size", 1, 400, { unit: "%", showIf: { key: "mode", is: ["percent"] }, help: "100 is the size they have now." }), noUpscale: { label: "Never make them larger", more: true, showIf: { key: "mode", is: ["fit"] } }, format: saveAs,
    },
  },
  "batch-image-converter": {
    layout: "file", action: "Convert all", working: "Converting your pictures",
    input: { label: "Drop all the pictures you want to convert", more: "Add more pictures" },
    empty: "A ZIP with every picture in the new file type.", next: ["batch-image-compressor", "batch-image-resize", "images-to-pdf"],
    description: "Turn many pictures into PNG, JPG or WebP in one go and get one ZIP.",
    fields: { format: { label: "Turn into", choices: { "image/jpeg": "JPG" } }, quality: slide("Quality", 10, 100, { showIf: { key: "format", is: ["image/jpeg", "image/webp"] } }, 1, ["Smaller file", "Better picture"]), background: colour("Fill see-through parts with", { showIf: { key: "format", is: ["image/jpeg"] }, help: "JPG cannot be see-through." }) },
  },
  "batch-image-compressor": {
    layout: "file", action: "Compress all", working: "Making your pictures smaller",
    input: { label: "Drop all the pictures you want to make smaller", more: "Add more pictures" },
    empty: "A ZIP with a smaller file for every picture.", next: ["batch-image-resize", "batch-image-converter", "compress-image-to-kb"],
    description: "Make many pictures smaller with one setting and get them back in one ZIP.",
    fields: { quality: slide("Quality", 10, 100, { help: "75 looks the same to most people." }, 1, ["Smaller file", "Better picture"]), format: { label: "Save as", choices: { webp: "WebP (smallest)", jpeg: "JPG" }, help: "If your browser cannot save WebP, you get JPG or PNG." }, maxWidth: { label: "Shrink pictures wider than", more: true, unit: "px", blank: 0, placeholder: "Keep the size" } },
  },
  "pixelate-region": effect({
    drop: "Drop a picture with something to hide", working: "Pixelating", picker: { kind: "boxes", key: "regions" },
    empty: "The same picture with the areas you draw turned into blocks.", next: ["blur-redact-image", "pixelate-image", "remove-image-metadata"],
    description: "Turn faces, names or number plates in a picture into blocks. Draw a box over each one.",
    fields: { block: slide("Block size", 2, 100, { unit: "px", help: "Larger blocks hide more. For passwords, a solid box is safer." }), regions: { label: "Exact areas", more: true, placeholder: "The whole picture", help: "One per line: left, top, width, height. Empty means the whole picture." }, format: saveAs },
  }),
  "image-splitter": effect({
    drop: "Drop a picture to cut into tiles", working: "Cutting", action: "Download tiles",
    empty: "A ZIP of equal tiles that fit back together.", next: ["carousel-splitter", "image-cropper", "crop-to-square"],
    description: "Cut a picture into a grid of equal tiles, such as 3 by 3.",
    fields: { cols: { label: "Tiles across", control: "stepper" }, rows: { label: "Tiles down", control: "stepper" }, format: saveAs },
  }),
  "image-combiner": {
    layout: "visual", action: "Download picture", working: "Joining your pictures", live: true,
    input: { label: "Drop the pictures you want to join", more: "Add more pictures" },
    empty: "One picture made of all of them, in the order you add them.", next: ["photo-collage-maker", "contact-sheet", "image-resizer"],
    description: "Join pictures side by side or on top of each other into one.",
    fields: { direction: { label: "Arrange", choices: { vertical: "On top of each other" } }, gap: slide("Gap between them", 0, 200, { unit: "px" }), background: colour("Background"), padding: slide("Border around", 0, 200, { unit: "px", more: true }), format: saveAsOne },
  },
  "contact-sheet": {
    layout: "visual", action: "Download sheet", working: "Laying out your pictures", live: true,
    input: { label: "Drop the pictures for the sheet", more: "Add more pictures" },
    empty: "One picture with small versions of all of them, and their names.", next: ["photo-collage-maker", "images-to-pdf", "find-duplicate-images"],
    description: "See many pictures at once as small previews on one sheet, with their file names.",
    fields: { cols: { label: "Pictures per row", control: "stepper" }, size: slide("Preview size", 60, 800, { unit: "px" }, 10), captions: { label: "Show file names" }, gap: slide("Gap", 0, 100, { unit: "px", more: true }), background: colour("Background", { more: true }) },
  },
  "image-color-extractor": {
    layout: "check", action: "Copy colours", working: "Finding the colours", live: true, show: "list",
    input: { label: "Drop pictures to list their colours", more: "Add more pictures" },
    empty: "The main colours of each picture as HEX codes.", next: ["palette-from-image", "color-palette-extractor", "contrast-checker"],
    description: "List the main colours of one or more pictures as HEX codes.",
    fields: { count: { label: "Colours per picture", control: "stepper" }, share: { label: "Show how much each colour covers" } },
  },
  "palette-from-image": {
    layout: "check", action: "Copy code", working: "Finding the colours", live: true, show: "text",
    input: { label: "Drop a picture to take colours from" },
    empty: "The picture's colours as code to paste into your project.", next: ["color-palette-extractor", "palette-generator", "contrast-checker"],
    description: "Turn the colours of a picture into CSS, SCSS or JSON you can paste into a project.",
    fields: { count: { label: "How many colours", control: "stepper" }, fmt: { label: "Write as", choices: { css: "CSS", scss: "SCSS", json: "JSON" } }, prefix: { label: "Start of each name", more: true, help: "“color” gives color-1, color-2 and so on." } },
  },
  "image-dimensions": {
    layout: "check", action: "Check the size", working: "Reading the sizes", live: true,
    input: { label: "Drop pictures to see their size", more: "Add more pictures" },
    empty: "Width, height, shape and file size of each picture.", next: ["image-resizer", "image-metadata", "image-cropper"],
    description: "See how many pixels wide and tall your pictures are, with their shape and file size.",
  },
  "image-compare": {
    layout: "check", action: "Compare pictures", working: "Comparing", live: true,
    input: { label: "Drop the two pictures you want to compare" },
    empty: "How much changed, and a picture with the differences in red.", next: ["find-duplicate-images", "image-combiner", "image-dimensions"],
    description: "Find what changed between two pictures. The differences are marked in red.",
    fields: { tolerance: slide("Ignore small differences", 0, 100, { help: "Raise it if noise from saving is marked as a change." }, 1, ["Mark everything", "Only big changes"]) },
  },
  "image-watermark": effect({
    drop: "Drop the pictures you want to mark", working: "Adding your watermark",
    empty: "Your pictures with your name or text across them.", next: ["add-text-to-image", "image-resizer", "image-compressor"],
    description: "Put your name or any text across your pictures so people know they are yours.",
    fields: { text: { label: "Your text", placeholder: "© Your name" }, layout: { label: "Where", choices: { tiled: "All over", center: "Centre", corner: "Bottom right" } }, opacity: slide("Strength", 5, 100, { unit: "%" }, 1, ["Faint", "Solid"]), size: slide("Text size", 1, 30, { unit: "%", more: true, help: "Share of the picture's width." }, 0.5), angle: slide("Tilt", -90, 90, { unit: "°", more: true, showIf: { key: "layout", is: ["tiled", "center"] } }), color: colour("Text colour", { more: true }), format: saveAs },
  }),
  "image-film-filters": effect({
    drop: "Drop photos to give a film look", working: "Adding the look", action: "Download photo",
    empty: "Your photo with a film look.", next: ["photo-editor", "film-grain", "image-vignette"],
    description: "Give photos a film look: black and white, warm, matte, faded or cool.",
    fields: { look: { label: "Look", choices: { noir: "Black and white", matte: "Matte", fade: "Faded" } }, strength: slide("Strength", 0, 100, { unit: "%" }, 1, ["Original", "Full"]), format: saveAs },
  }),
  "image-effects": effect({
    drop: "Drop pictures to try effects on", working: "Adding the effect",
    empty: "Your picture with the effect you pick.", next: ["image-film-filters", "photo-editor", "duotone-effect"],
    description: "Try 18 effects on a picture: pencil sketch, comic dots, two colours, blur and more.",
    fields: {
      effect: { label: "Effect", choices: { duotone: "Two colours", halftone: "Comic dots", emboss: "Raised relief", edges: "Outlines", posterize: "Poster", pixelate: "Blocks", threshold: "Pure black and white", solarize: "Partly negative", grayscale: "Greyscale", sepia: "Old photo", invert: "Negative", vignette: "Dark edges", colorize: "Tint", hue: "Shift the colours" } },
      amount: slide("Strength", 1, 100, { showIf: { key: "effect", is: ["halftone", "sketch", "edges", "posterize", "pixelate", "threshold", "solarize", "vignette", "grain", "blur", "sharpen", "colorize", "hue"] } }),
      c1: colour("Dark parts or tint", { showIf: { key: "effect", is: ["duotone", "colorize"] } }), c2: colour("Light parts", { showIf: { key: "effect", is: ["duotone"] } }), format: saveAs,
    },
  }),
  "grayscale-image": effect({
    drop: "Drop pictures to make black and white", working: "Taking out the colour",
    empty: "The same picture in shades of grey.", next: ["image-threshold-bw", "sepia-filter", "colorize-image"],
    description: "Turn colour pictures into black and white.", fields: { format: saveAs },
  }),
  "sepia-filter": effect({
    drop: "Drop photos to make look old", working: "Adding brown tones", action: "Download photo",
    empty: "Your photo in the warm brown of an old print.", next: ["film-grain", "image-vignette", "image-film-filters"],
    description: "Give photos the warm brown tones of an old print.", fields: { format: saveAs },
  }),
  "invert-colors": effect({
    drop: "Drop pictures to turn into negatives", working: "Flipping the colours",
    empty: "The same picture with every colour reversed.", next: ["solarize-image", "hue-shift", "grayscale-image"],
    description: "Reverse every colour in a picture, like a photo negative.", fields: { format: saveAs },
  }),
  "duotone-effect": effect({
    drop: "Drop pictures to recolour", working: "Mixing two colours",
    empty: "Your picture in the two colours you choose.", next: ["colorize-image", "halftone-generator", "posterize-image"],
    description: "Recolour a picture with two colours: one for the dark parts, one for the light.",
    fields: { dark: colour("Dark parts"), light: colour("Light parts"), format: saveAs },
  }),
  "posterize-image": effect({
    drop: "Drop pictures to turn into a poster", working: "Flattening the colours",
    empty: "Your picture in a few flat colours, like a printed poster.", next: ["halftone-generator", "pixelate-image", "duotone-effect"],
    description: "Give a picture flat areas of colour, like a printed poster.",
    fields: { levels: slide("Shades per colour", 2, 16, {}, 1, ["Bolder", "Closer to the photo"]), format: saveAs },
  }),
  "image-threshold-bw": effect({
    drop: "Drop pictures to make pure black and white", working: "Splitting black from white",
    empty: "Your picture in only black and white, with no greys.", next: ["grayscale-image", "signature-extractor", "halftone-generator"],
    description: "Make a picture pure black and white, with no greys. Good for scans and drawings.",
    fields: { cutoff: slide("Balance", 0, 255, {}, 1, ["More white", "More black"]), format: { ...saveAs, help: "PNG keeps the edges clean." } },
  }),
  "emboss-effect": effect({
    drop: "Drop pictures to emboss", working: "Raising the shapes",
    empty: "Your picture as a raised grey relief, as if pressed into stone.", next: ["edge-detection", "photo-to-pencil-sketch", "image-effects"],
    description: "Make a picture look like a raised grey relief, as if pressed into stone.", fields: { format: saveAs },
  }),
  "edge-detection": effect({
    drop: "Drop pictures to outline", working: "Finding the outlines",
    empty: "The outlines of your picture as bright lines on black.", next: ["photo-to-pencil-sketch", "emboss-effect", "invert-colors"],
    description: "Show only the outlines of a picture, as bright lines on black.",
    fields: { gain: slide("How many lines", 0.1, 10, {}, 0.1, ["Only strong edges", "Faint ones too"]), format: saveAs },
  }),
  "photo-to-pencil-sketch": effect({
    drop: "Drop photos to turn into a drawing", working: "Sketching", action: "Download sketch",
    empty: "Your photo as a pencil drawing.", next: ["edge-detection", "halftone-generator", "image-to-ascii-art"],
    description: "Make a photo look like a pencil drawing.",
    fields: { softness: slide("Lines", 1, 30, {}, 1, ["Fine", "Soft"]), format: saveAs },
  }),
  "halftone-generator": effect({
    drop: "Drop pictures to turn into dots", working: "Printing the dots",
    empty: "Your picture made of dots, like an old comic.", next: ["posterize-image", "duotone-effect", "pixelate-image"],
    description: "Turn a picture into printed dots, like an old comic or newspaper.",
    fields: { size: slide("Dot size", 3, 60, { unit: "px" }, 1, ["More detail", "Bolder"]), color: { label: "Coloured dots" }, format: saveAs },
  }),
  "pixelate-image": effect({
    drop: "Drop pictures to pixelate", working: "Making blocks",
    empty: "Your whole picture in square blocks.", next: ["pixelate-region", "posterize-image", "blur-image"],
    description: "Turn a whole picture into square blocks, like an old video game.",
    fields: { block: slide("Block size", 2, 100, { unit: "px" }), format: { ...saveAs, help: "PNG keeps the blocks sharp." } },
  }),
  "colorize-image": effect({
    drop: "Drop pictures to tint", working: "Adding the tint",
    empty: "Your picture washed in one colour.", next: ["duotone-effect", "hue-shift", "sepia-filter"],
    description: "Tint a picture with one colour. Light and dark parts stay.",
    fields: { color: colour("Colour"), strength: slide("Strength", 0, 100, { unit: "%" }, 1, ["Original", "Full tint"]), format: saveAs },
  }),
  "image-vignette": effect({
    drop: "Drop photos to darken the edges", working: "Darkening the edges", action: "Download photo",
    empty: "Your photo with darker edges, so the middle stands out.", next: ["film-grain", "image-film-filters", "photo-editor"],
    description: "Darken the edges of a photo so the middle stands out.",
    fields: { strength: slide("Darkness", 0, 100, { unit: "%" }), format: saveAs },
  }),
  "film-grain": effect({
    drop: "Drop photos to add grain", working: "Adding grain", action: "Download photo",
    empty: "Your photo with the fine speckle of film.", next: ["image-vignette", "image-film-filters", "sepia-filter"],
    description: "Add the fine speckle of old film to a photo.",
    fields: { amount: slide("Grain", 1, 100, {}, 1, ["Fine", "Rough"]), seed: { label: "Pattern number", more: true, help: "Another number gives another speckle." }, format: saveAs },
  }),
  "blur-image": effect({
    drop: "Drop pictures to blur", working: "Blurring",
    empty: "Your whole picture, softened as much as you like.", next: ["blur-redact-image", "sharpen-image", "pixelate-image"],
    description: "Blur a whole picture, a little or a lot.",
    fields: { radius: slide("Blur", 1, 100, { unit: "px" }, 1, ["A little", "A lot"]), format: saveAs },
  }),
  "sharpen-image": effect({
    drop: "Drop soft pictures to sharpen", working: "Sharpening",
    empty: "The same picture with crisper detail.", next: ["photo-editor", "gamma-correction", "image-resizer"],
    description: "Make fine detail in a soft picture look crisper.",
    fields: { amount: slide("Sharpness", 0.1, 5, { help: "Lower it if edges look harsh." }, 0.1, ["A little", "A lot"]), format: saveAs },
  }),
  "gamma-correction": effect({
    drop: "Drop pictures that are too dark or too light", working: "Adjusting the light",
    empty: "The same picture, lighter or darker, with black and white kept.", next: ["photo-editor", "sharpen-image", "image-film-filters"],
    description: "Lighten or darken a picture without washing out the brightest parts.",
    fields: { gamma: slide("Light", 0.1, 3, { help: "1 changes nothing." }, 0.1, ["Darker", "Lighter"]), format: saveAs },
  }),
  "hue-shift": effect({
    drop: "Drop pictures to change their colours", working: "Shifting the colours",
    empty: "The same picture in different colours.", next: ["colorize-image", "duotone-effect", "invert-colors"],
    description: "Shift all the colours in a picture at once, for example red to green.",
    fields: { degrees: slide("Shift the colours", -180, 180, { unit: "°", help: "0 changes nothing. 180 gives the opposite colours." }), format: saveAs },
  }),
  "solarize-image": effect({
    drop: "Drop pictures to solarize", working: "Flipping the light parts",
    empty: "Your picture with only its light parts turned negative.", next: ["invert-colors", "posterize-image", "hue-shift"],
    description: "Turn only the light parts of a picture negative, for a strange darkroom look.",
    fields: { cutoff: slide("How much to flip", 0, 255, {}, 1, ["Most of it", "Only the brightest"]), format: saveAs },
  }),
  "color-blindness-check-image": effect({
    drop: "Drop a picture or design to check", working: "Drawing the five views",
    empty: "Your picture beside how it looks with four kinds of colour blindness.", next: ["color-blindness-simulator", "contrast-checker", "palette-generator"],
    description: "See a picture next to how it looks with four kinds of colour blindness.",
    fields: { size: slide("Size of each view", 120, 900, { unit: "px" }, 10) },
  }),
  "color-blindness-simulator": effect({
    drop: "Colours to test", working: "Changing the colours",
    input: { label: "Colours to test", more: "Or add a picture", placeholder: "#e11d48, #16a34a", help: "Paste HEX codes, or add a picture below instead." },
    empty: "Your picture or colours as someone with that colour blindness sees them.", next: ["color-blindness-check-image", "contrast-checker", "palette-generator"],
    description: "See a picture or a list of colours the way someone with colour blindness does.",
    fields: { type: { label: "Type of colour blindness", choices: { protanopia: "No red (protanopia)", deuteranopia: "No green (deuteranopia)", tritanopia: "No blue (tritanopia)", achromatopsia: "No colour at all (achromatopsia)" } }, format: saveAs },
  }),
  "rotate-flip-crop-batch": {
    layout: "file", action: "Change all pictures", working: "Turning and cropping", start: separate,
    input: { label: "Drop the pictures you want to turn or crop", more: "Add more pictures" },
    empty: "Every picture turned, mirrored and cropped the same way.", next: ["batch-image-resize", "batch-image-compressor", "batch-image-converter"],
    description: "Turn, mirror and crop one picture or hundreds, all the same way.",
    fields: { angle: { label: "Turn", choices: turns }, ratio: { label: "Crop to", choices: { none: "No crop" } }, anchor: { ...keep, showIf: { key: "ratio", is: ["1:1", "4:5", "5:4", "3:4", "4:3", "3:2", "2:3", "16:9", "9:16", "21:9", "2:1", "1:2"] } }, flipH: { label: "Mirror left to right" }, flipV: { label: "Mirror top to bottom" }, zip },
  },
  "image-flipper": effect({
    drop: "Drop the pictures you want to mirror", working: "Mirroring",
    empty: "Your picture as seen in a mirror.", next: ["image-rotate-flip", "image-cropper", "image-resizer"],
    fields: { direction: { label: "Mirror", choices: { both: "Both ways" } }, zip },
  }),
  "batch-rotate": {
    layout: "file", action: "Turn all pictures", working: "Turning your pictures", start: separate,
    input: { label: "Drop the pictures you want to turn", more: "Add more pictures" },
    empty: "Every picture turned the same way.", next: ["rotate-flip-crop-batch", "batch-image-resize", "images-to-pdf"],
    description: "Turn or mirror many pictures at once.",
    fields: { angle: { label: "Turn", choices: turns }, flipH: { label: "Mirror left to right" }, flipV: { label: "Mirror top to bottom" }, zip },
  },
  "batch-crop-to-ratio": {
    layout: "file", action: "Crop all pictures", working: "Cropping your pictures", start: separate,
    input: { label: "Drop the pictures you want to crop", more: "Add more pictures" },
    empty: "Every picture cropped to the same shape.", next: ["batch-image-resize", "image-cropper", "batch-image-compressor"],
    description: "Crop many pictures to the same shape, such as square or 16:9.",
    fields: { ratio: { label: "Shape", choices: { "1:1": "1:1 square", custom: "My own shape" } }, custom: { label: "Your shape", showIf: { key: "ratio", is: ["custom"] }, help: "Width, a colon, then height: 3:1." }, anchor: keep, zip },
  },
  "add-border-frame": effect({
    drop: "Drop the pictures you want to frame", working: "Adding the frame",
    empty: "Your picture with a border around it, as a PNG.", next: ["rounded-corners", "image-background", "photo-collage-maker"],
    description: "Put a border around a picture, with space inside it, round corners and a shadow.",
    fields: { border: slide("Border", 0, 200, { unit: "px" }), borderColor: colour("Border colour"), padding: slide("Space inside the border", 0, 200, { unit: "px" }), paddingColor: colour("Space colour", { more: true }), radius: slide("Round corners", 0, 300, { unit: "px", more: true }), shadow: slide("Shadow", 0, 200, { unit: "px", more: true }), outer: colour("Colour outside the frame", { more: true, help: "Type transparent for none." }), zip },
  }),
  "rounded-corners": effect({
    drop: "Drop the pictures you want to round", working: "Rounding the corners",
    empty: "Your picture with round, see-through corners, as a PNG.", next: ["circle-crop", "add-border-frame", "image-background"],
    fields: { radius: slide("How round", 0, 50, { unitFrom: { key: "unit" }, help: "50% turns a square into a circle." }), unit: { label: "Measured in", choices: { percent: "%", px: "px" } }, zip },
  }),
  "circle-crop": effect({
    drop: "Drop a photo to cut into a circle", working: "Cutting the circle",
    empty: "The middle of your photo in a circle, as a see-through PNG.", next: ["crop-to-square", "rounded-corners", "image-resizer"],
    description: "Cut a photo into a circle for a profile picture.",
    fields: { size: { label: "Width", unit: "px", blank: 0, placeholder: "As large as possible" }, zip },
  }),
  "stitch-screenshots-vertical": {
    layout: "visual", action: "Download picture", working: "Joining your screenshots", live: true,
    input: { label: "Drop the screenshots, top one first", more: "Add more screenshots" },
    empty: "One long picture with your screenshots under each other.", next: ["image-cropper", "image-compressor", "image-splitter"],
    description: "Join screenshots under each other into one long picture.",
    fields: { gap: slide("Space between them", 0, 200, { unit: "px" }), bg: colour("Background"), fit: { label: "Make them all the same width" }, align: { label: "Line up", showIf: { key: "fit", is: [false] } } },
  },
  "stitch-images-side-by-side": {
    layout: "visual", action: "Download picture", working: "Joining your pictures", live: true,
    input: { label: "Drop the pictures, left one first", more: "Add more pictures" },
    empty: "One wide picture with yours next to each other.", next: ["photo-collage-maker", "image-combiner", "image-compressor"],
    description: "Join pictures next to each other into one wide picture.",
    fields: { gap: slide("Space between them", 0, 200, { unit: "px" }), bg: colour("Background"), fit: { label: "Make them all the same height" }, align: { label: "Line up", showIf: { key: "fit", is: [false] } } },
  },
  "jpg-to-png": convert("JPG", "PNG", "The same pictures as PNG files.", ["png-to-jpg", "remove-solid-background", "image-compressor"], "Turn JPG pictures into PNG files, one or many."),
  "png-to-jpg": convert("PNG", "JPG", "The same pictures as JPG files, which most forms and apps accept.", ["image-compressor", "png-to-webp", "images-to-pdf"], "Turn PNG pictures into JPG files, one or many."),
  "jpg-to-webp": convert("JPG", "WebP", "The same pictures as WebP files for the web.", ["webp-to-jpg", "image-optimizer", "png-to-webp"], "Turn JPG pictures into WebP files for the web, one or many."),
  "png-to-webp": convert("PNG", "WebP", "The same pictures as WebP files for the web.", ["webp-to-png", "image-optimizer", "jpg-to-webp"], "Turn PNG pictures into WebP files for the web, one or many."),
  "webp-to-jpg": convert("WebP", "JPG", "The same pictures as JPG files that open almost anywhere.", ["webp-to-png", "image-compressor", "images-to-pdf"], "Turn WebP pictures into JPG files that open almost anywhere."),
  "webp-to-png": convert("WebP", "PNG", "The same pictures as PNG files, with see-through parts kept.", ["webp-to-jpg", "image-compressor", "image-resizer"], "Turn WebP pictures into PNG files. See-through parts are kept."),
  "avif-to-jpg": convert("AVIF", "JPG", "The same pictures as JPG files that open almost anywhere.", ["avif-to-png", "image-compressor", "images-to-pdf"], "Turn AVIF pictures into JPG files. Needs a recent browser."),
  "avif-to-png": convert("AVIF", "PNG", "The same pictures as PNG files, with see-through parts kept.", ["avif-to-jpg", "image-compressor", "image-resizer"], "Turn AVIF pictures into PNG files. Needs a recent browser."),
  "bmp-to-png": convert("BMP", "PNG", "The same pictures as PNG files, usually much smaller.", ["png-to-jpg", "image-compressor", "image-resizer"], "Turn BMP pictures into PNG files without losing quality."),
  "gif-to-png": convert("GIF", "PNG", "The first picture of each GIF as a PNG file.", ["gif-frame-extractor", "png-to-jpg", "image-resizer"], "Save the first picture of a GIF as a PNG file."),
  "gif-maker": {
    layout: "file", action: "Make the GIF", working: "Putting your GIF together",
    input: { label: "Drop the pictures for your GIF, in order", more: "Add more pictures" },
    empty: "A moving GIF that plays your pictures in order.", next: ["gif-frame-extractor", "video-to-gif", "image-resizer"],
    description: "Turn a row of pictures into a moving GIF.",
    fields: { delay: slide("Time per picture", 50, 3000, { unit: "ms", help: "1000 is one second." }, 50, ["Faster", "Slower"]), maxWidth: { label: "Width", unit: "px", blank: 0, placeholder: "Same as the first picture" }, loops: { label: "How often it repeats", more: true, blank: 0, placeholder: "Forever" } },
  },
  "favicon-generator": {
    layout: "file", action: "Make the icons", working: "Making every size",
    input: { label: "Drop your logo, or type a letter", more: "Use a letter instead of a logo", placeholder: "A" },
    empty: "A ZIP with every icon a website needs, and the code to add them.", next: ["app-icon-generator", "image-to-ico", "letter-emoji-favicon"],
    description: "Make the small icon for a browser tab, in every size a website needs, from a logo or a letter.",
    fields: {
      appName: { label: "Name of your site" }, padding: slide("Space around the logo", 0, 40, { unit: "%" }), letterBg: colour("Colour behind a letter", { help: "Used when you type a letter." }),
      letterColor: colour("Letter colour", { more: true }), shape: { label: "Shape behind a letter", more: true, choices: { rounded: "Round corners" } }, font: { label: "Letter style", more: true, choices: fonts },
      themeColor: colour("Browser bar colour", { more: true, help: "Some phones colour the bar around your site with it." }), flat: colour("Fill see-through parts of a logo", { more: true, help: "Only for the Apple icon." }),
    },
  },
  "image-to-ico": {
    layout: "file", action: "Make the icon", working: "Making the icon",
    input: { label: "Drop the pictures you want as icons", more: "Add more pictures" },
    empty: "An .ico file that holds your picture in several sizes.", next: ["favicon-generator", "app-icon-generator", "image-resizer"],
    description: "Turn a picture into an .ico icon file for Windows or a website.",
    fields: { sizes: { label: "Sizes inside the icon", more: true, placeholder: "16, 32, 48", help: "In pixels, up to 256, with commas between them." } },
  },
  "app-icon-generator": {
    layout: "file", action: "Make all icons", working: "Making every size",
    input: { label: "Drop your app icon" },
    empty: "A ZIP with every icon size for iOS and Android.", next: ["favicon-generator", "image-to-ico", "phone-mockup"],
    description: "Make every iOS and Android icon size from one picture. It must be at least 512 × 512 pixels.",
    fields: { iosBg: colour("Colour behind the iOS icon", { help: "iOS icons cannot be see-through." }) },
  },
  "remove-solid-background": effect({
    drop: "Drop pictures with a plain background", working: "Removing the background",
    empty: "Your subject on a see-through background, as a PNG.", next: ["background-remover", "remove-white-background", "image-background"],
    description: "Remove a plain, one-colour background from a picture and keep the rest.",
    fields: { tolerance: slide("How much to remove", 0, 100, { help: "Raise it if some background is left." }, 1, ["Less", "More"]), color: colour("Background colour", { help: "Leave empty to find it for you." }), soften: { label: "Soft edges", more: true }, zip },
  }),
  "remove-white-background": effect({
    drop: "Drop pictures with a white background", working: "Removing the white",
    empty: "The same picture with all white see-through, as a PNG.", next: ["remove-solid-background", "background-remover", "image-background"],
    description: "Make all the white in a picture see-through, also inside letters.",
    fields: { tolerance: slide("How much to remove", 0, 100, {}, 1, ["Pure white only", "Light greys too"]), softness: slide("Soft edges", 0, 100, {}, 1, ["Sharp", "Soft"]), zip },
  }),
  "signature-extractor": effect({
    drop: "Drop a photo of your signature", working: "Lifting the ink", action: "Download signature",
    empty: "Only your signature, on a see-through background.", next: ["pdf-sign", "remove-white-background", "image-cropper"],
    description: "Take a signature from a photo of paper, ready to place on a document.",
    fields: { sensitivity: slide("Thin lines", 0, 100, {}, 1, ["Bold lines only", "Keep faint lines"]), ink: colour("Ink colour"), trim: { label: "Cut away the empty paper", more: true }, zip },
  }),
  "green-screen-remover": effect({
    drop: "Drop photos taken in front of a green screen", working: "Removing the screen",
    empty: "Your subject without the screen, on a see-through background.", next: ["background-remover", "image-background", "remove-solid-background"],
    description: "Remove a green or blue screen from a photo and keep what is in front of it.",
    fields: { key: { label: "Screen colour" }, tolerance: slide("How much to remove", 0, 100, { help: "Lower it if parts of your subject vanish." }, 1, ["Less", "More"]), softness: slide("Soft edges", 0, 100, { more: true }), spill: slide("Take the screen's glow off the edges", 0, 100, { more: true }), zip },
  }),
  "meme-generator": effect({
    drop: "Drop a picture for your meme", working: "Writing the text", action: "Download meme",
    empty: "Your picture with big text at the top and bottom.", next: ["add-text-to-image", "add-caption-to-image", "image-compressor"],
    description: "Put big text at the top and bottom of a picture, like a classic meme.",
    fields: { top: { label: "Top text", placeholder: "When the tool" }, bottom: { label: "Bottom text", placeholder: "Just works", help: "Fill in at least one of the two." }, upper: { label: "All capitals", more: true }, font: { label: "Letter style", more: true, choices: fonts }, color: colour("Text colour", { more: true }), outline: colour("Outline colour", { more: true }), zip },
  }),
  "add-caption-to-image": effect({
    drop: "Drop a picture to put a caption on", working: "Adding the caption",
    empty: "Your picture with a bar of text above or below it.", next: ["add-text-to-image", "meme-generator", "image-watermark"],
    description: "Add a bar with your text above or below a picture, so nothing is covered.",
    fields: { text: { label: "Caption", required: true, placeholder: "What is in the picture?" }, position: { label: "Place it", choices: { below: "Below", above: "Above" } }, size: slide("Text size", 1, 20, { unit: "%", help: "Share of the picture's width." }, 0.5), bg: colour("Bar colour", { more: true }), color: colour("Text colour", { more: true }), align: { label: "Line up the text", more: true }, font: { label: "Letter style", more: true, choices: fonts }, zip },
  }),
  "add-text-to-image": effect({
    drop: "Drop a picture to write on", working: "Writing the text",
    empty: "Your picture with your words on it.", next: ["image-watermark", "add-caption-to-image", "meme-generator"],
    description: "Write on a picture. Choose the place, size, colour and letter style.",
    fields: {
      text: { label: "Your text", required: true, placeholder: "Type something" }, position: { label: "Where", choices: { "top-center": "Top centre", "middle-center": "Middle", "bottom-center": "Bottom centre" } }, size: slide("Text size", 1, 40, { unit: "%", help: "Share of the picture's width." }, 0.5), color: colour("Text colour"),
      font: { label: "Letter style", more: true, choices: fonts }, bold: { label: "Bold", more: true }, outline: colour("Outline colour", { more: true, help: "Leave empty for no outline." }), outlineWidth: slide("Outline thickness", 0, 50, { more: true, unit: "%" }), margin: slide("Distance from the edge", 0, 30, { more: true, unit: "%" }), zip,
    },
  }),
  "image-to-ascii-art": {
    layout: "file", action: "Copy text art", working: "Turning it into text", live: true, show: "text",
    input: { label: "Drop a picture to turn into text" },
    empty: "Your picture drawn with letters and signs, ready to copy.", next: ["photo-to-pencil-sketch", "halftone-generator", "image-threshold-bw"],
    description: "Draw a picture with letters and signs that you can paste anywhere.",
    fields: { columns: slide("Characters per line", 10, 300, {}, 5, ["Smaller", "More detail"]), mode: { label: "Style", choices: { plain: "Letters and signs", blocks: "Shaded blocks", html: "Coloured (HTML)" } }, invert: { label: "For a dark background", help: "Turn on if you paste it as light text on dark." } },
  },
  "sprite-sheet-generator": {
    layout: "visual", action: "Download sprite sheet", working: "Packing your icons", live: true,
    input: { label: "Drop the icons or frames to pack", more: "Add more icons" },
    empty: "One picture with all your icons, plus the CSS and JSON to use it.", next: ["svg-optimizer", "image-to-base64", "favicon-generator"],
    description: "Pack icons or animation frames into one picture, with the CSS and JSON to use it.",
    fields: { layout: { label: "Arrange", choices: { grid: "Even grid", packed: "As small as fits" } }, columns: { label: "Icons per row", blank: 0, placeholder: "Automatic", showIf: { key: "layout", is: ["grid"] } }, padding: slide("Space between them", 0, 50, { unit: "px" }), prefix: { label: "Start of each CSS name", more: true } },
  },
  "placeholder-image-generator": {
    layout: "generator", action: "Download picture", working: "Drawing the picture", live: true,
    empty: "A plain stand-in picture at the size you type.", next: ["image-resizer", "css-gradient-generator", "pattern-generator"],
    description: "Make a plain stand-in picture of any size for a design or a web page.",
    fields: { width: { label: "Width", unit: "px" }, height: { label: "Height", unit: "px" }, label: { label: "Text on it", placeholder: "Shows the size" }, bg: colour("Background", { more: true }), color: colour("Text colour", { more: true }), cross: { label: "Draw a cross", more: true }, format: { label: "File type", choices: { "image/svg+xml": "SVG" }, more: true, help: "SVG stays sharp at any size." } },
  },
  "image-to-base64": {
    layout: "file", action: "Copy code", working: "Writing the code", live: true, show: "text",
    input: { label: "Drop the pictures you want as code", more: "Add more pictures" },
    empty: "Your picture as text to paste into HTML or CSS.", next: ["image-compressor", "svg-optimizer", "base64"],
    description: "Turn a picture into Base64 text you can paste straight into HTML or CSS.",
    fields: { as: { label: "Write it as", choices: { uri: "Data URI", css: "CSS background", html: "HTML image tag", raw: "Base64 only" } } },
  },
  "batch-image-processor": {
    layout: "file", action: "Change all pictures", working: "Working through your pictures",
    input: { label: "Drop all your pictures", more: "Add more pictures" },
    empty: "A ZIP with every picture resized, converted and compressed.", next: ["batch-image-compressor", "image-optimizer", "find-duplicate-images"],
    description: "Resize, convert and compress many pictures in one go. You get one ZIP.",
    fields: { width: { label: "No wider than", unit: "px", blank: 0, placeholder: "Any width" }, height: { label: "No taller than", unit: "px", blank: 0, placeholder: "Any height" }, format: { label: "Save as", choices: { keep: "Same type" }, help: "Same type keeps a JPG as JPG. Everything else becomes PNG." }, quality: quality({ help: "For JPG and WebP.", showIf: { key: "format", is: ["keep", "image/jpeg", "image/webp"] } }) },
  },
  "images-to-pdf": {
    layout: "file", action: "Make the PDF", working: "Putting your pictures on pages",
    input: { label: "Drop the pictures for your PDF, in order", more: "Add more pictures" },
    empty: "One PDF with a page for each picture.", next: ["pdf-compress", "pdf-reorder-pages", "pdf-merge"],
    description: "Put pictures into one PDF, one on each page, in the order you add them.",
    fields: { page: { label: "Page size", choices: { fit: "Same as picture" } }, margin: slide("White edge", 0, 200, { unit: "pt", help: "72 is one inch." }) },
  },
  "svg-to-png": {
    layout: "file", action: "Convert to PNG", working: "Drawing your picture", start: separate,
    input: { label: "Drop your SVG, or paste its code", placeholder: "<svg …>" },
    empty: "Your SVG as a sharp PNG at the size you need.", next: ["svg-optimizer", "image-to-ico", "png-to-jpg"],
    description: "Turn an SVG drawing into a PNG picture at any size.",
    fields: { width: { label: "Width", unit: "px", blank: 0, placeholder: "The SVG's own size" }, scale: { label: "Times larger", help: "2 is double. Used when Width is empty.", showIf: { key: "width", is: [0] } }, bg: colour("Background", { help: "Type transparent for none." }), zip },
  },
  "gif-frame-extractor": {
    layout: "file", action: "Get the pictures", working: "Taking the GIF apart",
    input: { label: "Drop the GIFs you want to take apart", more: "Add more GIFs" },
    empty: "A ZIP with every picture of the GIF as a PNG.", next: ["gif-maker", "gif-to-png", "sprite-sheet-generator"],
    description: "Save every picture of a moving GIF as a separate PNG.",
    fields: { maxFrames: { label: "Stop after", unit: "pictures", more: true } },
  },
  "compress-image-to-kb": {
    layout: "file", action: "Fit the size", working: "Finding the best quality that fits",
    input: { label: "Drop the photo that is too large", more: "Add more photos" },
    empty: "Your photo under the size limit, as sharp as that allows.", next: ["passport-photo-maker", "image-compressor", "image-resizer"],
    description: "Make a photo smaller than a limit you set, such as 50 KB, for forms and uploads.",
    fields: { kb: { label: "Largest size allowed", unit: "KB", help: "Use the limit on your form." }, format: { label: "Save as", choices: { "image/jpeg": "JPG", "image/webp": "WebP" }, help: "Most forms want JPG." } },
  },
  "passport-photo-maker": {
    layout: "visual", action: "Download photo", working: "Cutting to size", live: true,
    input: { label: "Drop a portrait photo" },
    empty: "Your photo cropped to the exact size, ready to print or upload.", next: ["background-remover", "compress-image-to-kb", "image-cropper"],
    description: "Crop a photo to passport, visa or ID size. It does not check the official rules.",
    fields: {
      preset: { label: "Photo size", choices: { "india-35x45": "India, 35 × 45 mm", "us-51x51": "US, 2 × 2 inches", "eu-35x45": "UK, Schengen, Australia, 35 × 45 mm", "pan-25x35": "Small ID, 25 × 35 mm", "stamp-20x25": "Stamp, 20 × 25 mm", custom: "My own size" }, help: "Check background, pose and size with the office you apply to." },
      w: { label: "Width", unit: "mm", showIf: { key: "preset", is: ["custom"] } }, h: { label: "Height", unit: "mm", showIf: { key: "preset", is: ["custom"] } }, focus: { label: "Part to keep", choices: { upper: "Top, for faces", middle: "Middle" } },
      maxKb: { label: "Largest size allowed", unit: "KB", blank: 0, placeholder: "No limit", more: true, help: "Check the size under the photo. Very low limits may not be reached." }, dpi: { label: "Print sharpness", unit: "DPI", more: true, help: "300 suits printing." },
    },
  },
  "find-duplicate-images": {
    layout: "check", action: "Find duplicates", working: "Comparing your pictures",
    input: { label: "Drop the pictures you want to check", more: "Add more pictures" },
    empty: "Which pictures are the same, and which copy is best to keep.", next: ["duplicate-file-finder", "contact-sheet", "batch-image-compressor"],
    description: "Find pictures you have more than once, also when one was made smaller. Nothing is deleted.",
    fields: { match: { label: "Count as the same", choices: { exact: "Only identical files", same: "Same picture, also if resized", similar: "Pictures that look alike" } }, zip: { label: "Make a ZIP with one of each" } },
  },
  "crop-to-square": cropTo("Drop the pictures you want square", "The part you keep as a square picture.", ["circle-crop", "pad-to-square", "image-compressor"], "Crop pictures to a square for profiles and grids. You choose the part to keep."),
  "crop-to-story": cropTo("Drop pictures for a story or reel", "An upright 9:16 picture that fills a phone screen.", ["crop-to-portrait", "instagram-story-maker", "add-text-to-image"], "Crop pictures to the tall 9:16 shape of Stories, Reels and Shorts."),
  "crop-to-portrait": cropTo("Drop pictures for your feed", "An upright 4:5 picture for a feed post.", ["crop-to-square", "crop-to-story", "carousel-splitter"], "Crop pictures to the upright 4:5 shape of a feed post."),
  "crop-to-widescreen": cropTo("Drop pictures to make widescreen", "A wide 16:9 picture for videos and slides.", ["youtube-thumbnail-maker", "crop-to-square", "add-text-to-image"], "Crop pictures to the wide 16:9 shape of video covers and slides."),
  "photo-collage-maker": {
    layout: "visual", action: "Download collage", working: "Laying out your photos", live: true,
    input: { label: "Drop the photos for your collage", more: "Add more photos" },
    empty: "One picture with all your photos in a neat grid.", next: ["contact-sheet", "image-combiner", "image-compressor"],
    description: "Put 2 to 25 photos in a neat grid and save it as one picture.",
    fields: { columns: { label: "Photos per row", choices: { auto: "Choose for me" } }, shape: { label: "Shape of each photo", choices: { "4:3": "Wide 4:3", "3:2": "Wide 3:2", "16:9": "Extra wide 16:9", "3:4": "Upright 3:4", "9:16": "Tall 9:16" } }, gap: slide("Gap between photos", 0, 200, { unit: "px" }, 2), bg: { label: "Background", choices: { "#f3ead9": "Warm paper", transparent: "See-through" } }, radius: slide("Round corners", 0, 200, { unit: "px", more: true }, 2), margin: slide("Edge around it", 0, 300, { unit: "px", more: true }, 2), width: { label: "Width", more: true }, format: { label: "Save as", more: true, choices: { jpeg: "JPG" }, showIf: { key: "bg", is: ["white", "black", "#f3ead9"] } } },
  },
  "pad-to-square": effect({
    drop: "Drop pictures to fit in a square", working: "Adding the bars",
    empty: "Your whole picture in a square, with nothing cut off.", next: ["crop-to-square", "image-background", "circle-crop"],
    description: "Make a picture square without cutting anything off, by adding bars at the sides.",
    fields: { bg: { label: "Bars", choices: { transparent: "See-through", average: "Match the picture" } }, margin: slide("Extra space around it", 0, 40, { unit: "%" }), size: { label: "Size", choices: { keep: "Keep" } } },
  }),
};
