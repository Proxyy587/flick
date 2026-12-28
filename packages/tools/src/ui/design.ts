import type { UiEntry, UiFile } from "./types";

type Fields = NonNullable<UiEntry["fields"]>;
/** Settings every window and device frame shares. */
const frame = (first: Fields): Fields => ({
  ...first,
  bg: { label: "Background colour", control: "color", help: "Type transparent for no background." },
  padding: { label: "Space around it", unit: "px", control: "slider", slider: { min: 0, max: 300, step: 5 } },
  shadow: { label: "Soft shadow" },
  zip: { label: "Put several pictures in one ZIP", more: true },
});
const THEME: Fields = { theme: { label: "Window colour" } };
/** Size and file type of a drawn picture. */
const savedAs: Fields = {
  format: { label: "Save as", more: true },
  quality: { label: "Quality", more: true, control: "slider", slider: { min: 10, max: 100, step: 1, ends: ["Smaller file", "Better picture"] }, showIf: { key: "format", is: ["image/jpeg", "image/webp"] } },
};
const size = (more: boolean): Fields => ({ width: { label: "Width", unit: "px", more }, height: { label: "Height", unit: "px", more } });
const variation = (more: boolean): Fields[string] => ({ label: "Variation", more, control: "slider", slider: { min: 0, max: 200, step: 1 }, help: "Each number gives a different look." });
const ownColours: Fields[string] = { label: "Your own colours", control: "colors", more: true, help: "Add two or more to use them instead of the ready-made set." };
const px = (label: string, min: number, max: number, more = false): Fields[string] => ({ label, unit: "px", control: "slider", slider: { min, max, step: 1 }, more });
const rootSize: Fields[string] = { label: "Root font size", unit: "px", more: true, help: "16 in most browsers." };
const fluid: Fields = { min: { label: "Smallest size", unit: "px" }, max: { label: "Largest size", unit: "px" }, minVw: { label: "Smallest screen width", unit: "px" }, maxVw: { label: "Largest screen width", unit: "px" } };

export const designUi: UiFile = {
  "color-converter": {
    layout: "calculator", action: "Convert colour", working: "Converting", live: true, show: "list",
    input: { label: "Colour", control: "line", start: "#3b82f6", placeholder: "#3b82f6", help: "Also reads rgb(59, 130, 246) and hsl(217, 91%, 60%)." },
    empty: "The same colour as HEX, RGB and HSL, each ready to copy.", next: ["color-picker", "contrast-checker", "tints-and-shades"],
  },
  "aspect-ratio-calculator": {
    layout: "calculator", action: "Work out the ratio", working: "Working it out", live: true, key: "Ratio",
    description: "Find the shape of a picture or screen, such as 16:9, and the matching height for a new width.",
    input: { label: "Width and height", control: "line", start: "1920x1080", placeholder: "1920x1080" },
    empty: "The ratio, and the size that keeps the same shape.", next: ["image-resizer", "image-cropper"],
    fields: { newWidth: { label: "New width", blank: 0, placeholder: "Optional", help: "Shows the matching height." }, newHeight: { label: "New height", blank: 0, placeholder: "Optional", help: "Shows the matching width." } },
  },
  "browser-mockup": {
    layout: "visual", action: "Download picture", working: "Drawing the window", live: true, each: true,
    input: { label: "Drop a screenshot to frame", more: "Add more screenshots" },
    empty: "Your screenshot inside a browser window.", next: ["laptop-mockup", "macos-window-frame", "image-compressor"],
    fields: frame({ ...THEME, url: { label: "Address bar text", placeholder: "example.com" } }),
  },
  "macos-window-frame": {
    layout: "visual", action: "Download picture", working: "Drawing the window", live: true, each: true,
    description: "Put a screenshot in a Mac-style window with the three round buttons.",
    input: { label: "Drop a screenshot to frame", more: "Add more screenshots" },
    empty: "Your screenshot inside a Mac-style window.", next: ["windows-window-frame", "browser-mockup"],
    fields: frame({ ...THEME, title: { label: "Window title", placeholder: "Optional" } }),
  },
  "windows-window-frame": {
    layout: "visual", action: "Download picture", working: "Drawing the window", live: true, each: true,
    input: { label: "Drop a screenshot to frame", more: "Add more screenshots" },
    empty: "Your screenshot inside a Windows-style window.", next: ["macos-window-frame", "browser-mockup"],
    fields: frame({ ...THEME, title: { label: "Window title", placeholder: "Optional" } }),
  },
  "phone-mockup": {
    layout: "visual", action: "Download picture", working: "Drawing the phone", live: true, each: true,
    description: "Show a screenshot on the screen of a plain smartphone.",
    input: { label: "Drop a phone screenshot", more: "Add more screenshots" },
    empty: "Your screenshot on a phone.", next: ["laptop-mockup", "browser-mockup"],
    fields: frame({ color: { label: "Phone colour" } }),
  },
  "laptop-mockup": {
    layout: "visual", action: "Download picture", working: "Drawing the laptop", live: true, each: true,
    input: { label: "Drop a wide screenshot", more: "Add more screenshots" },
    empty: "Your screenshot on a laptop.", next: ["phone-mockup", "browser-mockup"],
    fields: frame({ color: { label: "Laptop colour" } }),
  },
  "letter-emoji-favicon": {
    layout: "visual", action: "Download icons", working: "Drawing the icons", live: true,
    description: "Make the small browser-tab icon for a website from a letter, initials or an emoji.",
    empty: "A ZIP with every icon size a website needs, and the code to add them.", next: ["favicon-generator", "app-icon-generator"],
    fields: {
      letters: { label: "Letter, initials or emoji", placeholder: "G", help: "Up to 3 characters." }, shape: { label: "Shape" },
      letterBg: { label: "Background colour", control: "color" }, letterColor: { label: "Letter colour", control: "color" },
      font: { label: "Font", more: true, choices: { sans: "Clean", serif: "Classic", mono: "Typewriter", impact: "Heavy", rounded: "Rounded" } },
      appName: { label: "Site or app name", more: true }, themeColor: { label: "Theme colour", more: true, control: "color", help: "Some phones colour the browser bar with it." },
    },
  },
  "background-generator": {
    layout: "visual", action: "Download picture", working: "Painting the background", live: true,
    description: "Make a wallpaper or background picture at any size, from soft gradients to patterns.",
    empty: "A background picture at the size you choose.", next: ["mesh-gradient-generator", "pattern-generator"],
    fields: {
      style: { label: "Style" }, palette: { label: "Colours" }, seed: { ...variation(false), showIf: { key: "style", is: ["mesh", "noise"] } },
      angle: { label: "Direction", unit: "°", control: "slider", slider: { min: 0, max: 360, step: 5 }, showIf: { key: "style", is: ["linear", "stripes"] } },
      size: { ...px("Pattern size", 4, 200), showIf: { key: "style", is: ["dots", "grid", "stripes", "waves", "zigzag", "checks", "diamonds", "crosses"] } },
      ...size(false), colors: ownColours,
      grain: { label: "Grain", more: true, control: "slider", slider: { min: 0, max: 100, step: 1, ends: ["Smooth", "Grainy"] }, showIf: { key: "style", is: ["mesh", "linear", "radial", "dots", "grid", "stripes", "waves", "zigzag", "checks", "diamonds", "crosses"] } }, ...savedAs,
    },
  },
  "mesh-gradient-generator": {
    layout: "visual", action: "Download picture", working: "Blending the colours", live: true,
    description: "Make a soft picture of colours melting into each other, for wallpapers and backgrounds.",
    empty: "A soft, many-coloured background picture.", next: ["css-gradient-generator", "background-generator"],
    fields: {
      palette: { label: "Colours" }, seed: variation(false), ...size(false), colors: ownColours,
      points: { label: "Colour blobs", more: true, blank: 0, placeholder: "One per colour" },
      grain: { label: "Grain", more: true, control: "slider", slider: { min: 0, max: 100, step: 1, ends: ["Smooth", "Grainy"] } }, ...savedAs,
    },
  },
  "pattern-generator": {
    layout: "visual", action: "Download picture", working: "Drawing the pattern", live: true,
    description: "Make a picture of dots, stripes, waves, checks and other repeating patterns.",
    empty: "A picture filled with your pattern.", next: ["css-pattern-generator", "background-generator"],
    fields: {
      kind: { label: "Pattern" }, fg: { label: "Pattern colour", control: "color" }, bg: { label: "Background colour", control: "color" }, size: px("Pattern size", 4, 200),
      thickness: { label: "Thickness", unit: "%", control: "slider", slider: { min: 1, max: 100, step: 1, ends: ["Thin", "Thick"] }, showIf: { key: "kind", is: ["dots", "grid", "stripes", "waves", "zigzag", "crosses"] } },
      angle: { label: "Direction", unit: "°", control: "slider", slider: { min: 0, max: 180, step: 5 }, showIf: { key: "kind", is: ["stripes"] } }, ...size(true), ...savedAs,
    },
  },
  "noise-texture-generator": {
    layout: "visual", action: "Download picture", working: "Making the grain", live: true,
    description: "Make a grainy texture picture to lay over photos and designs.",
    empty: "A picture of fine grain.", next: ["css-noise-generator", "film-grain"],
    fields: {
      intensity: { label: "Strength", control: "slider", slider: { min: 0, max: 100, step: 1, ends: ["Faint", "Strong"] } }, grain: px("Grain size", 1, 32),
      base: { label: "Base colour", control: "color" }, ...size(false), colored: { label: "Coloured noise", more: true }, seed: variation(true), ...savedAs,
    },
  },
  "color-picker": {
    layout: "calculator", action: "Show the codes", working: "Reading the colour", live: true, show: "list",
    description: "Pick a colour and copy its HEX, RGB, HSL, HSV or OKLCH code.",
    empty: "The code of your colour in five formats.", next: ["palette-generator", "contrast-checker", "color-palette-extractor"],
    fields: { color: { label: "Colour", control: "color", help: "Press the square to pick one, or type a code or a name." } },
  },
  "palette-generator": {
    layout: "visual", action: "Copy CSS", working: "Mixing the palette", live: true, preview: "colors",
    description: "Start from one colour and get a full set of shades or matching colours, as CSS.",
    empty: "A set of colours that go with yours.", next: ["contrast-checker", "tints-and-shades", "colour-harmony"],
    fields: { color: { label: "Your colour", control: "color" }, mode: { label: "Palette", choices: { scale: "Light to dark, 11 shades", complementary: "Opposite colour", analogous: "Neighbouring colours", triadic: "Three evenly spread", tetradic: "Four evenly spread", "split-complementary": "Two near the opposite", monochromatic: "One colour, 5 steps" } }, prefix: { label: "Name in the CSS", more: true, placeholder: "color" } },
  },
  "css-button-generator": {
    layout: "visual", action: "Copy CSS", working: "Styling the button", live: true, preview: "button",
    empty: "A button style to paste into your site.", next: ["box-shadow-generator"],
    fields: { style: { label: "Style" }, color: { label: "Colour", control: "color" }, radius: { label: "Round corners", control: "slider", slider: { min: 0, max: 40, step: 1 }, unit: "px" }, py: { label: "Height", control: "slider", slider: { min: 2, max: 30, step: 1 }, unit: "px" }, pxx: { label: "Width", control: "slider", slider: { min: 4, max: 60, step: 1 }, unit: "px" } },
  },
  "css-gradient-generator": {
    layout: "visual", action: "Copy CSS", working: "Mixing colours", live: true, preview: "background",
    empty: "A smooth blend of colours to paste into your site.", next: ["mesh-gradient-generator"],
    fields: { stops: { label: "Colours", control: "colors" }, type: { label: "Shape" }, angle: { label: "Direction", control: "slider", slider: { min: 0, max: 360, step: 5 }, unit: "°", showIf: { key: "type", is: ["linear", "conic"] } }, shape: { label: "Round or oval", more: true, showIf: { key: "type", is: ["radial"] } }, pos: { label: "Centre", more: true, showIf: { key: "type", is: ["radial", "conic"] } } },
  },
  "box-shadow-generator": {
    layout: "visual", action: "Copy CSS", working: "Casting the shadow", live: true, preview: "box",
    description: "Move sliders to make a shadow for a box, then copy the CSS.",
    empty: "A shadow to paste into your site.", next: ["border-radius-generator", "text-shadow-generator"],
    fields: { x: px("Left or right", -100, 100), y: px("Up or down", -100, 100), blur: px("Softness", 0, 150), opacity: { label: "Strength", control: "slider", slider: { min: 0, max: 1, step: 0.05, ends: ["Faint", "Dark"] } }, color: { label: "Shadow colour", control: "color" }, spread: px("Grow or shrink", -50, 50, true), layers: { label: "Layers", more: true, control: "stepper", help: "More layers fade out more smoothly." }, inset: { label: "Inner shadow", more: true } },
  },
  "border-radius-generator": {
    layout: "visual", action: "Copy CSS", working: "Rounding the corners", live: true, preview: "box",
    description: "Round each corner of a box with a slider, then copy the CSS.",
    empty: "Rounded corners to paste into your site.", next: ["box-shadow-generator", "css-blob-generator"],
    fields: { tl: { label: "Top left", control: "slider", slider: { min: 0, max: 100, step: 1 } }, tr: { label: "Top right", control: "slider", slider: { min: 0, max: 100, step: 1 } }, br: { label: "Bottom right", control: "slider", slider: { min: 0, max: 100, step: 1 } }, bl: { label: "Bottom left", control: "slider", slider: { min: 0, max: 100, step: 1 } }, unit: { label: "Unit" } },
  },
  "contrast-checker": {
    layout: "check", action: "Check contrast", working: "Comparing the colours", live: true, key: "Contrast ratio", swap: ["fg", "bg"],
    description: "See whether text is easy to read on its background, by the WCAG AA and AAA rules.",
    empty: "How well the two colours stand apart, and which rules they pass.", next: ["color-picker", "color-blindness-simulator"],
    fields: { fg: { label: "Text colour", control: "color" }, bg: { label: "Background colour", control: "color" } },
  },
  "type-scale-generator": {
    layout: "calculator", action: "Copy CSS", working: "Working out the sizes", live: true,
    description: "Get a set of matching text sizes, from small print to big headings, as CSS.",
    empty: "A list of text sizes that belong together.", next: ["css-clamp-generator", "spacing-scale-generator"],
    fields: { base: { label: "Normal text size", unit: "px" }, ratio: { label: "Growth per step", help: "A larger ratio makes headings much bigger than the text." }, above: { label: "Larger sizes", control: "stepper" }, below: { label: "Smaller sizes", control: "stepper" }, unit: { label: "Write sizes in" }, custom: { label: "Your own ratio", more: true, blank: 0, placeholder: "Use the list", help: "Any number above 1 replaces the list." }, root: { ...rootSize, showIf: { key: "unit", is: ["rem"] } } },
  },
  "font-pairing": {
    layout: "generator", action: "Show pairs", working: "Finding pairs", live: true,
    description: "Find a heading font and a text font that look good together, with the CSS.",
    input: { label: "Font you already like", control: "line", optional: true, placeholder: "Inter", help: "Leave empty to see every pair." },
    empty: "Font pairs with a short note on each.", next: ["font-preview", "type-scale-generator"],
    fields: { mood: { label: "Style" } },
  },
  "font-preview": {
    layout: "visual", action: "Download picture", working: "Drawing the letters", live: true,
    description: "See what a font file looks like: every letter, and your own sentence in five sizes.",
    input: { label: "Drop a font file (TTF, OTF, WOFF or WOFF2)" },
    empty: "A picture of the font's letters and your sentence.", next: ["font-pairing"],
    fields: { sample: { label: "Your sentence" }, width: { label: "Picture width", unit: "px", more: true } },
  },
  "svg-viewer": {
    layout: "visual", action: "Download safe SVG", working: "Cleaning the SVG", live: true,
    description: "See an SVG picture and download a copy without scripts or outside links.",
    input: { label: "SVG code", more: "Add an SVG file", placeholder: "<svg …>" },
    empty: "The picture, and a safe copy of it.", next: ["svg-inspector", "svg-optimizer", "svg-to-png"],
  },
  "svg-optimizer": {
    layout: "text", action: "Make it smaller", working: "Tidying the SVG", live: true,
    description: "Make an SVG file smaller by removing what drawing apps leave behind.",
    input: { label: "Your SVG code", placeholder: "<svg …>" },
    empty: "The same picture in less code.", next: ["svg-to-png", "svg-to-jsx", "svg-viewer"],
    fields: { precision: { label: "Decimal places in shapes", control: "stepper", help: "Fewer is smaller. 2 looks the same in most pictures." }, keepTitle: { label: "Keep the title and description", help: "Screen readers use them." }, removeIds: { label: "Remove unused ids", more: true } },
  },
  "svg-inspector": {
    layout: "check", action: "Check the SVG", working: "Reading the SVG", live: true, key: "Rendered size",
    description: "See the size of an SVG, what it is made of, and whether it hides scripts or outside links.",
    input: { label: "SVG code", placeholder: "<svg …>" },
    empty: "Its size, its parts and whether it looks safe.", next: ["svg-viewer", "svg-optimizer"],
  },
  "spacing-scale-generator": {
    layout: "calculator", action: "Copy CSS", working: "Working out the steps", live: true,
    description: "Get a set of matching gaps and margins for a design, as CSS.",
    empty: "A list of spacing sizes that belong together.", next: ["type-scale-generator", "pixel-grid-calculator"],
    fields: { base: { label: "Smallest unit", unit: "px" }, kind: { label: "How it grows", choices: { linear: "Even steps", geometric: "1.5 times each step" }, control: "select" }, steps: { label: "Number of steps", control: "stepper" }, unit: { label: "Write sizes in" }, root: { ...rootSize, showIf: { key: "unit", is: ["rem"] } } },
  },
  "text-shadow-generator": {
    layout: "visual", action: "Copy CSS", working: "Casting the shadow", live: true, preview: "text",
    description: "Give text a soft shadow, a neon glow or a 3D look, then copy the CSS.",
    empty: "A text effect to paste into your site.", next: ["box-shadow-generator", "css-button-generator"],
    fields: { style: { label: "Style", choices: { soft: "Soft", glow: "Neon glow", "3d": "3D", retro: "Retro double", "neo-brutal": "Hard shadow" } }, color: { label: "Shadow colour", control: "color" }, size: px("Size", 1, 40) },
  },
  "glassmorphism-generator": {
    layout: "visual", action: "Copy CSS", working: "Frosting the glass", live: true, preview: "box",
    description: "Make a panel that looks like frosted glass, then copy the CSS.",
    empty: "A frosted glass panel to paste into your site.", next: ["neumorphism-generator", "mesh-gradient-generator"],
    fields: { tint: { label: "Glass colour", control: "color" }, alpha: { label: "How solid", control: "slider", slider: { min: 0, max: 1, step: 0.05, ends: ["Clear", "Solid"] } }, blur: { ...px("Frosting", 0, 60), help: "Shows once the panel sits over a picture or gradient." }, radius: px("Round corners", 0, 80), sat: { label: "Colour behind the glass", unit: "%", more: true, control: "slider", slider: { min: 50, max: 300, step: 10, ends: ["Dull", "Vivid"] } }, border: { label: "Edge strength", more: true, control: "slider", slider: { min: 0, max: 1, step: 0.05 } } },
  },
  "neumorphism-generator": {
    layout: "visual", action: "Copy CSS", working: "Shaping the surface", live: true, preview: "box",
    description: "Make a soft panel that looks raised from the page or pressed into it, then copy the CSS.",
    empty: "A soft raised or pressed panel to paste into your site.", next: ["glassmorphism-generator", "neo-brutalism-generator"],
    fields: { shape: { label: "Shape" }, color: { label: "Colour", control: "color", help: "Give your page the same background colour." }, dist: px("Depth", 1, 60), intensity: { label: "Strength", control: "slider", slider: { min: 0.05, max: 0.4, step: 0.01, ends: ["Faint", "Strong"] } }, radius: px("Round corners", 0, 100), blur: px("Softness", 0, 120, true) },
  },
  "neo-brutalism-generator": {
    layout: "visual", action: "Copy CSS", working: "Drawing the card", live: true, preview: "box",
    description: "Make a bold card with a thick border and a hard shadow, then copy the CSS.",
    empty: "A bold card style to paste into your site.", next: ["css-button-generator", "box-shadow-generator"],
    fields: { bg: { label: "Fill colour", control: "color" }, border: { label: "Border and shadow colour", control: "color" }, bw: px("Border thickness", 0, 12), off: px("Shadow distance", 0, 24), radius: px("Round corners", 0, 40) },
  },
  "css-blob-generator": {
    layout: "visual", action: "Copy CSS", working: "Shaping the blob", live: true, preview: "blob",
    description: "Make a soft, uneven round shape, then copy the CSS.",
    empty: "A soft shape to paste into your site.", next: ["border-radius-generator", "css-gradient-generator"],
    fields: { seed: { label: "Shape", control: "slider", slider: { min: 0, max: 200, step: 1 }, help: "Each number is a different blob." }, fill: { label: "Colour", control: "color", help: "You can also type a CSS gradient." }, size: px("Size", 20, 600) },
  },
  "css-noise-generator": {
    layout: "visual", action: "Copy CSS", working: "Making the grain", live: true, preview: "background",
    description: "Add a film-grain texture to a web page with CSS, no picture file needed.",
    empty: "A grainy background to paste into your site.", next: ["noise-texture-generator", "css-pattern-generator"],
    fields: { opacity: { label: "Strength", control: "slider", slider: { min: 0.01, max: 1, step: 0.01, ends: ["Faint", "Strong"] } }, freq: { label: "Grain size", control: "slider", slider: { min: 0.1, max: 3, step: 0.05, ends: ["Coarse", "Fine"] } }, kind: { label: "Look" }, octaves: { label: "Detail", more: true, control: "stepper" }, seed: { label: "Variation", more: true, help: "Each number gives a different grain." }, size: { ...px("Tile size", 50, 800, true), help: "The grain repeats after this distance." } },
  },
  "css-clamp-generator": {
    layout: "calculator", action: "Copy CSS", working: "Working it out", live: true,
    description: "Get one line of CSS that makes text or spacing grow smoothly with the screen.",
    empty: "One line of CSS that grows with the screen.", next: ["responsive-font-calculator", "type-scale-generator"],
    fields: { ...fluid, prop: { label: "CSS property", suggest: ["font-size", "padding", "margin", "gap"] }, root: rootSize },
  },
  "responsive-font-calculator": {
    layout: "calculator", action: "Copy CSS", working: "Working it out", live: true,
    description: "Get CSS for text that grows with the screen, and see its size on phones, tablets and desktops.",
    empty: "The CSS, and the text size at five screen widths.", next: ["css-clamp-generator", "type-scale-generator"],
    fields: { ...fluid, lh: { label: "Line height", more: true }, root: rootSize },
  },
  "px-rem-em-converter": {
    layout: "calculator", action: "Convert", working: "Converting", live: true,
    input: { label: "Size", control: "line", start: "16px", placeholder: "16px, 1.5rem or 12pt", help: "Put a space between sizes to convert several." },
    empty: "The same size in px, rem, em and pt.", next: ["css-clamp-generator", "viewport-unit-calculator"],
    fields: { root: { label: "Root font size", unit: "px", help: "16 in most browsers." }, dflt: { label: "A number alone means", more: true }, parent: { label: "Parent font size", unit: "px", more: true, help: "Only em depends on it." } },
  },
  "viewport-unit-calculator": {
    layout: "calculator", action: "Convert", working: "Converting", live: true,
    description: "Turn screen-based CSS sizes (vw, vh, vmin, vmax) into pixels, and pixels back.",
    input: { label: "Size", control: "line", start: "50vw", placeholder: "50vw, 100vh or 320px", help: "Put a space between sizes to convert several." },
    empty: "The size in pixels, or pixels in every screen unit.", next: ["px-rem-em-converter", "css-clamp-generator"],
    fields: { w: { label: "Screen width", unit: "px" }, h: { label: "Screen height", unit: "px" } },
  },
  "pixel-grid-calculator": {
    layout: "calculator", action: "Round to the grid", working: "Rounding", live: true, show: "list",
    description: "Round sizes to the nearest step of an 8 px grid, or any grid you choose.",
    input: { label: "Sizes in pixels", control: "line", start: "13 30 45", placeholder: "13 30 45", help: "Put a space or a comma between them." },
    empty: "Each size moved to your grid, and by how much.", next: ["spacing-scale-generator", "px-rem-em-converter"],
    fields: { grid: { label: "Grid size", unit: "px" }, mode: { label: "Round" } },
  },
  "golden-ratio-calculator": {
    layout: "calculator", action: "Work it out", working: "Working it out", live: true,
    description: "Split a length into two parts by the golden ratio, 1.618.",
    input: { label: "Length", control: "line", start: "100", placeholder: "960" },
    empty: "The whole, the longer part and the shorter part.", next: ["aspect-ratio-calculator", "type-scale-generator"],
    fields: { as: { label: "This number is the" }, scale: { label: "Also list larger and smaller steps", more: true } },
  },
  "css-pattern-generator": {
    layout: "visual", action: "Copy CSS", working: "Drawing the pattern", live: true, preview: "background",
    description: "Make a dotted, striped or checked page background with CSS, no picture needed.",
    empty: "A repeating background to paste into your site.", next: ["pattern-generator", "css-gradient-generator"],
    fields: { kind: { label: "Pattern" }, fg: { label: "Pattern colour", control: "color" }, bg: { label: "Background colour", control: "color" }, size: px("Pattern size", 4, 200), thick: { label: "Thickness", unit: "px", control: "slider", slider: { min: 0.5, max: 50, step: 0.5 }, showIf: { key: "kind", is: ["dots", "grid", "lines", "stripes"] } } },
  },
  "dpi-print-size": {
    layout: "calculator", action: "Work out the size", working: "Working it out", live: true,
    description: "See how large a picture can be printed, or how many pixels a print needs.",
    input: { label: "Width and height", control: "line", start: "3000x2000", placeholder: "3000x2000" },
    empty: "The print size, or the pixels you need.", next: ["image-resizer", "aspect-ratio-calculator"],
    fields: { unit: { label: "Measured in" }, dpi: { label: "Print quality", unit: "DPI", help: "300 suits photos. 150 is fine for posters seen from a distance." } },
  },
  "tints-and-shades": {
    layout: "calculator", action: "Copy the shades", working: "Mixing the shades", live: true,
    description: "Get 11 lighter and darker steps of one colour, for CSS or Tailwind.",
    input: { label: "Your colour", control: "line", start: "#3b82f6", placeholder: "#3b82f6", help: "A hex code." },
    empty: "Eleven steps of your colour, from very light to very dark.", next: ["palette-generator", "contrast-checker"],
    fields: { format: { label: "Write them as", choices: { css: "CSS variables", tailwind: "Tailwind config", list: "Simple list" }, help: "The simple list also shows whether black or white text reads better." }, name: { label: "Colour name", placeholder: "brand", showIf: { key: "format", is: ["css", "tailwind"] } } },
  },
  "colour-harmony": {
    layout: "visual", action: "Copy the colours", working: "Matching colours", live: true, preview: "colors",
    description: "Pick one colour and see the colours that go with it, with CSS to paste.",
    empty: "Colours that go well with yours.", next: ["palette-generator", "contrast-checker"],
    fields: { color: { label: "Your colour", control: "color" }, scheme: { label: "Kind of match", choices: { all: "Show all", complementary: "Opposite", split: "Two near the opposite", triadic: "Three evenly spread", tetradic: "Two opposite pairs", square: "Four evenly spread", analogous: "Neighbours" } } },
  },
};
