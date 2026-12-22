import { ToolError, type FileInput, type OptionField, type Options, type ToolDefinition, type ToolInput } from "@flick/core";
import { defineTool, getText, optB, optN, optS, MAX_TEXT } from "../util";
import {
  contrastRatio, flatten, fmt, mix, parseAnyColor, readableOn, rgbToHsl, rotateHue, round, seeded,
  toHex, toHslCss, toHsvCss, toOklchCss, toRgbCss, withAlpha, type Color,
} from "./design-color";
import { inspectSvg, optimizeSvg, sanitizeSvg } from "./design-svg";

// ---------- option helpers ----------
const T = (key: string, label: string, def: string, placeholder?: string): OptionField => ({ kind: "text", key, label, default: def, ...(placeholder ? { placeholder } : {}) });
const N = (key: string, label: string, def: number, min?: number, max?: number, step?: number): OptionField => ({ kind: "number", key, label, default: def, ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}), ...(step !== undefined ? { step } : {}) });
const B = (key: string, label: string, def: boolean): OptionField => ({ kind: "boolean", key, label, default: def });
const S = (key: string, label: string, def: string, opts: [string, string][]): OptionField => ({ kind: "select", key, label, default: def, options: opts.map(([value, label]) => ({ value, label })) });

const TEXT = { text: true } as const;
const px = (n: number) => (n === 0 ? "0" : `${fmt(n, 2)}px`);
const colorOpt = (o: Options, key: string) => parseAnyColor(optS(o, key));
const nextTo = (input: ToolInput, o: Options, key: string) => (getText(input).trim() || optS(o, key));
function numIn(o: Options, key: string, label: string, lo: number, hi: number): number {
  const v = optN(o, key);
  if (!Number.isFinite(v) || v < lo || v > hi) throw new ToolError(`${label} must be a number between ${lo} and ${hi}.`);
  return v;
}

// ---------- 1. Color picker ----------
export function colorFormats(c: Color): Record<string, string> {
  return { HEX: toHex(c), RGB: toRgbCss(c), HSL: toHslCss(c), HSV: toHsvCss(c), OKLCH: toOklchCss(c) };
}
export const colorPicker = defineTool({
  id: "color-picker", name: "Color Picker", category: "design", alsoIn: ["developer"],
  description: "Type one colour, get HEX, RGB, HSL, HSV and OKLCH.", keywords: ["color", "colour", "hex", "rgb", "hsl", "oklch", "hsv"],
  accepts: TEXT, processing: "local",
  options: [T("color", "Colour (used if the box above is empty)", "#3b82f6", "#3b82f6")],
  async run(input, o) {
    const c = parseAnyColor(nextTo(input, o, "color"));
    const f = colorFormats(c);
    return { text: Object.entries(f).map(([k, v]) => `${k.padEnd(6)}${v}`).join("\n"), meta: { Preview: toHex(c) } };
  },
});

// ---------- 2. Palette generator ----------
const SCALE: [string, number, "w" | "k"][] = [["50", 0.92, "w"], ["100", 0.82, "w"], ["200", 0.64, "w"], ["300", 0.45, "w"], ["400", 0.22, "w"], ["500", 0, "w"], ["600", 0.15, "k"], ["700", 0.3, "k"], ["800", 0.48, "k"], ["900", 0.64, "k"], ["950", 0.8, "k"]];
const HARMONY: Record<string, number[]> = { complementary: [0, 180], analogous: [-30, 0, 30], triadic: [0, 120, 240], tetradic: [0, 90, 180, 270], "split-complementary": [0, 150, 210] };
export function paletteColors(base: Color, mode: string): [string, Color][] {
  const white: Color = { r: 255, g: 255, b: 255, a: 1 }, black: Color = { r: 0, g: 0, b: 0, a: 1 };
  if (mode === "scale") return SCALE.map(([n, t, k]) => [n, mix(base, k === "w" ? white : black, t)]);
  if (mode === "monochromatic") return [["1", mix(base, black, 0.5)], ["2", mix(base, black, 0.25)], ["3", base], ["4", mix(base, white, 0.3)], ["5", mix(base, white, 0.6)]];
  const offs = HARMONY[mode];
  if (!offs) throw new ToolError("Pick a palette type from the list.");
  return offs.map((d, i) => [String(i + 1), rotateHue(base, d)]);
}
export const paletteGenerator = defineTool({
  id: "palette-generator", name: "Palette Generator", category: "design",
  description: "Build a colour scale or harmony from one colour, as CSS variables.", keywords: ["palette", "scale", "shades", "tints", "harmony", "css variables"],
  accepts: TEXT, processing: "local",
  options: [
    T("color", "Base colour (used if the box above is empty)", "#3b82f6"),
    S("mode", "Palette type", "scale", [["scale", "Full scale (50 to 950)"], ["complementary", "Complementary"], ["analogous", "Analogous"], ["triadic", "Triadic"], ["tetradic", "Tetradic"], ["split-complementary", "Split complementary"], ["monochromatic", "Monochromatic"]]),
    T("prefix", "Variable name prefix", "color"),
  ],
  async run(input, o) {
    const base = parseAnyColor(nextTo(input, o, "color"));
    const prefix = optS(o, "prefix").replace(/[^\w-]/g, "") || "color";
    const cols = paletteColors(base, optS(o, "mode"));
    return { text: `:root {\n${cols.map(([n, c]) => `  --${prefix}-${n}: ${toHex(c)};`).join("\n")}\n}`, meta: { Colours: cols.length } };
  },
});

// ---------- 3. Gradient generator ----------
export function splitTop(s: string): string[] {
  const out: string[] = []; let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++; else if (ch === ")") depth = Math.max(0, depth - 1);
    if ((ch === "," || ch === "\n") && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}
/** A stop is a colour followed by up to two positions. */
const STOP_POS = /^(.*?)(?:\s+-?[\d.]+(?:%|px|rem|em|deg|turn)?)*$/s;
function checkStop(stop: string) {
  const m = stop.match(STOP_POS);
  const col = (m?.[1] ?? stop).trim();
  if (/^#|\(/.test(col)) parseAnyColor(col);
  else if (!/^[a-z]+$/i.test(col)) throw new ToolError(`"${stop}" is not a colour stop. Use something like #ff6a00 or rgb(0 0 0) 40%.`);
}
export function gradientCss(type: string, stops: string[], angle: number, shape: string, pos: string): string {
  if (stops.length < 2) throw new ToolError("Add at least two colours, separated by commas.");
  stops.forEach(checkStop);
  const list = stops.join(", ");
  if (type === "linear") return `linear-gradient(${fmt(angle, 2)}deg, ${list})`;
  if (type === "radial") return `radial-gradient(${shape} at ${pos}, ${list})`;
  if (type === "conic") return `conic-gradient(from ${fmt(angle, 2)}deg at ${pos}, ${list})`;
  throw new ToolError("Pick linear, radial or conic.");
}
export const gradientGenerator = defineTool({
  id: "css-gradient-generator", name: "Gradient Generator", category: "design",
  description: "Make linear, radial or conic CSS gradients.", keywords: ["gradient", "linear", "radial", "conic", "css background"],
  accepts: TEXT, processing: "local",
  options: [
    S("type", "Type", "linear", [["linear", "Linear"], ["radial", "Radial"], ["conic", "Conic"]]),
    T("stops", "Colours (comma separated, optional % positions)", "#ff6a00, #ee0979"),
    N("angle", "Angle (degrees)", 135, 0, 360, 1),
    S("shape", "Radial shape", "circle", [["circle", "Circle"], ["ellipse", "Ellipse"]]),
    S("pos", "Centre", "center", [["center", "Centre"], ["top", "Top"], ["bottom", "Bottom"], ["left", "Left"], ["right", "Right"], ["top left", "Top left"], ["top right", "Top right"], ["bottom left", "Bottom left"], ["bottom right", "Bottom right"]]),
  ],
  async run(input, o) {
    const stops = splitTop(getText(input).trim() || optS(o, "stops"));
    const g = gradientCss(optS(o, "type"), stops, numIn(o, "angle", "Angle", -360, 360), optS(o, "shape"), optS(o, "pos"));
    return { text: `background-color: ${stops[0]!.match(STOP_POS)![1]};\nbackground-image: ${g};` };
  },
});

// ---------- 4. Shadow generator ----------
export function layeredShadow(x: number, y: number, blur: number, spread: number, color: Color, opacity: number, layers: number, inset: boolean): string {
  const out: string[] = [];
  for (let i = 0; i < layers; i++) {
    const f = layers === 1 ? 1 : 2 ** i / 2 ** (layers - 1);
    const a = layers === 1 ? opacity : opacity / Math.sqrt(layers);
    out.push(`${inset ? "inset " : ""}${px(round(x * f, 1))} ${px(round(y * f, 1))} ${px(round(blur * f, 1))} ${px(round(spread * f, 1))} ${toRgbCss(withAlpha(color, a))}`);
  }
  return out.join(",\n    ");
}
export const shadowGenerator = defineTool({
  id: "box-shadow-generator", name: "Shadow Generator", category: "design",
  description: "Make smooth, layered box-shadow CSS.", keywords: ["box-shadow", "shadow", "layered", "elevation", "css"],
  accepts: TEXT, processing: "local",
  options: [
    N("x", "Horizontal offset (px)", 0, -200, 200, 1), N("y", "Vertical offset (px)", 4, -200, 200, 1),
    N("blur", "Blur (px)", 8, 0, 300, 1), N("spread", "Spread (px)", 0, -100, 100, 1),
    T("color", "Shadow colour", "#000000"), N("opacity", "Opacity (0 to 1)", 0.2, 0, 1, 0.05),
    N("layers", "Layers (more is smoother)", 1, 1, 6, 1), B("inset", "Inner shadow", false),
  ],
  async run(_i, o) {
    const css = layeredShadow(numIn(o, "x", "Horizontal offset", -2000, 2000), numIn(o, "y", "Vertical offset", -2000, 2000), Math.max(0, numIn(o, "blur", "Blur", -2000, 2000)), numIn(o, "spread", "Spread", -2000, 2000), colorOpt(o, "color"), numIn(o, "opacity", "Opacity", 0, 1), Math.round(numIn(o, "layers", "Layers", 1, 6)), optB(o, "inset"));
    return { text: `box-shadow: ${css};` };
  },
});

// ---------- 5. Border radius ----------
export function radiusShorthand(tl: number, tr: number, br: number, bl: number, unit: string): string {
  const u = (n: number) => (n === 0 ? "0" : `${fmt(n, 2)}${unit}`);
  if (tl === tr && tr === br && br === bl) return u(tl);
  if (tl === br && tr === bl) return `${u(tl)} ${u(tr)}`;
  if (tr === bl) return `${u(tl)} ${u(tr)} ${u(br)}`;
  return `${u(tl)} ${u(tr)} ${u(br)} ${u(bl)}`;
}
export const borderRadius = defineTool({
  id: "border-radius-generator", name: "Border Radius", category: "design",
  description: "Set each corner's radius and get the CSS.", keywords: ["border-radius", "rounded", "corners", "css"],
  accepts: TEXT, processing: "local",
  options: [
    N("tl", "Top left", 16, 0, 999, 1), N("tr", "Top right", 16, 0, 999, 1), N("br", "Bottom right", 16, 0, 999, 1), N("bl", "Bottom left", 16, 0, 999, 1),
    S("unit", "Unit", "px", [["px", "px"], ["%", "%"], ["rem", "rem"]]),
  ],
  async run(_i, o) {
    const v = ["tl", "tr", "br", "bl"].map((k) => numIn(o, k, "Each corner", 0, 999)) as [number, number, number, number];
    return { text: `border-radius: ${radiusShorthand(...v, optS(o, "unit"))};` };
  },
});

// ---------- 6. Contrast checker ----------
export function contrastReport(fg: Color, bg: Color) {
  const f = fg.a < 1 ? flatten(fg, bg) : fg;
  const ratio = contrastRatio(f, bg);
  return { ratio, aaText: ratio >= 4.5, aaLarge: ratio >= 3, aaaText: ratio >= 7, aaaLarge: ratio >= 4.5, ui: ratio >= 3 };
}
export const contrastChecker = defineTool({
  id: "contrast-checker", name: "Contrast Checker", category: "design", alsoIn: ["developer"],
  description: "WCAG 2 contrast ratio with AA and AAA results.", keywords: ["contrast", "wcag", "accessibility", "a11y", "aa", "aaa"],
  accepts: TEXT, processing: "local",
  options: [T("fg", "Text colour", "#000000"), T("bg", "Background colour", "#ffffff")],
  async run(_i, o) {
    // A see-through background is judged as it would look on a white page.
    const bg = flatten(colorOpt(o, "bg"), { r: 255, g: 255, b: 255, a: 1 }), r = contrastReport(colorOpt(o, "fg"), bg);
    const yn = (b: boolean) => (b ? "Pass" : "Fail");
    const floor = Math.floor(r.ratio * 100) / 100;
    return {
      text: [`Contrast ratio  ${floor.toFixed(2)}:1`, `Normal text, AA (4.5)   ${yn(r.aaText)}`, `Normal text, AAA (7)    ${yn(r.aaaText)}`, `Large text, AA (3)      ${yn(r.aaLarge)}`, `Large text, AAA (4.5)   ${yn(r.aaaLarge)}`, `UI parts and icons (3)  ${yn(r.ui)}`].join("\n"),
      meta: { Ratio: `${floor.toFixed(2)}:1`, "AA text": yn(r.aaText) },
    };
  },
});

// ---------- 7. Type scale ----------
export const RATIOS: [string, string][] = [["1.067", "Minor second (1.067)"], ["1.125", "Major second (1.125)"], ["1.2", "Minor third (1.2)"], ["1.25", "Major third (1.25)"], ["1.333", "Perfect fourth (1.333)"], ["1.414", "Augmented fourth (1.414)"], ["1.5", "Perfect fifth (1.5)"], ["1.618", "Golden ratio (1.618)"], ["2", "Octave (2)"]];
export function typeScale(base: number, ratio: number, below: number, above: number): { step: number; px: number }[] {
  const out = [];
  for (let s = -below; s <= above; s++) out.push({ step: s, px: base * ratio ** s });
  return out;
}
export const typeScaleGen = defineTool({
  id: "type-scale-generator", name: "Type Scale", category: "design", alsoIn: ["developer"],
  description: "Modular type scale as CSS variables.", keywords: ["type scale", "modular scale", "font size", "typography", "rem"],
  accepts: TEXT, processing: "local",
  options: [
    N("base", "Base size (px)", 16, 6, 100, 0.5), S("ratio", "Ratio", "1.25", RATIOS), N("custom", "Custom ratio (0 to use the list)", 0, 0, 4, 0.001),
    N("below", "Steps below base", 2, 0, 6, 1), N("above", "Steps above base", 6, 0, 12, 1),
    N("root", "Root font size (px)", 16, 8, 32, 1), S("unit", "Output unit", "rem", [["rem", "rem"], ["px", "px"]]),
  ],
  async run(_i, o) {
    const custom = optN(o, "custom"), ratio = custom > 1 ? custom : Number(optS(o, "ratio"));
    if (!(ratio > 1)) throw new ToolError("The ratio must be above 1.");
    const rows = typeScale(numIn(o, "base", "Base size", 6, 100), ratio, Math.round(numIn(o, "below", "Steps below", 0, 6)), Math.round(numIn(o, "above", "Steps above", 0, 12)));
    const root = numIn(o, "root", "Root size", 8, 32), rem = optS(o, "unit") === "rem";
    return { text: `:root {\n${rows.map((r) => `  --step-${r.step}: ${rem ? fmt(r.px / root, 3) + "rem" : fmt(r.px, 2) + "px"};`).join("\n")}\n}`, meta: { Steps: rows.length } };
  },
});

// ---------- 8. Font pairing ----------
interface Pair { heading: string; body: string; hk: string; bk: string; mood: string; note: string }
export const PAIRS: Pair[] = [
  { heading: "Playfair Display", body: "Source Sans 3", hk: "serif", bk: "sans-serif", mood: "editorial", note: "Classic magazine feel" },
  { heading: "Merriweather", body: "Open Sans", hk: "serif", bk: "sans-serif", mood: "editorial", note: "Readable long-form articles" },
  { heading: "Lora", body: "Inter", hk: "serif", bk: "sans-serif", mood: "elegant", note: "Warm serif headings, neutral body" },
  { heading: "Cormorant Garamond", body: "Montserrat", hk: "serif", bk: "sans-serif", mood: "elegant", note: "Fashion and boutique brands" },
  { heading: "DM Serif Display", body: "DM Sans", hk: "serif", bk: "sans-serif", mood: "elegant", note: "High-contrast display with a clean body" },
  { heading: "Inter", body: "Inter", hk: "sans-serif", bk: "sans-serif", mood: "modern", note: "One family, weights do the work" },
  { heading: "Poppins", body: "Roboto", hk: "sans-serif", bk: "sans-serif", mood: "modern", note: "Friendly geometric headings" },
  { heading: "Space Grotesk", body: "Work Sans", hk: "sans-serif", bk: "sans-serif", mood: "modern", note: "Startup and product pages" },
  { heading: "Manrope", body: "Inter", hk: "sans-serif", bk: "sans-serif", mood: "modern", note: "Calm SaaS look" },
  { heading: "Fredoka", body: "Nunito", hk: "sans-serif", bk: "sans-serif", mood: "playful", note: "Rounded and cheerful" },
  { heading: "Baloo 2", body: "Quicksand", hk: "sans-serif", bk: "sans-serif", mood: "playful", note: "Kids and community sites" },
  { heading: "Pacifico", body: "Lato", hk: "cursive", bk: "sans-serif", mood: "playful", note: "Script accent, use for short headings only" },
  { heading: "JetBrains Mono", body: "IBM Plex Sans", hk: "monospace", bk: "sans-serif", mood: "technical", note: "Developer docs and tools" },
  { heading: "IBM Plex Mono", body: "IBM Plex Serif", hk: "monospace", bk: "serif", mood: "technical", note: "Cohesive family, technical tone" },
  { heading: "Roboto Slab", body: "Roboto", hk: "serif", bk: "sans-serif", mood: "technical", note: "Sturdy slab headings" },
  { heading: "Libre Baskerville", body: "Libre Franklin", hk: "serif", bk: "sans-serif", mood: "editorial", note: "News and essays" },
];
export const fontStack = (name: string, kind: string) => `"${name}", ${kind === "sans-serif" ? "system-ui, " : kind === "serif" ? "Georgia, " : ""}${kind}`;
export function pickPairs(mood: string, filter: string): Pair[] {
  const f = filter.trim().toLowerCase();
  const r = PAIRS.filter((p) => (mood === "any" || p.mood === mood) && (!f || p.heading.toLowerCase().includes(f) || p.body.toLowerCase().includes(f)));
  if (!r.length) throw new ToolError("No pairs match that. Try a different style or clear the font name.");
  return r;
}
export const fontPairing = defineTool({
  id: "font-pairing", name: "Font Pairing", category: "design",
  description: "Suggested heading and body font pairs, with CSS.", keywords: ["font", "pairing", "typography", "google fonts", "heading", "body"],
  accepts: TEXT, processing: "local",
  options: [S("mood", "Style", "any", [["any", "Any"], ["modern", "Modern"], ["editorial", "Editorial"], ["elegant", "Elegant"], ["playful", "Playful"], ["technical", "Technical"]])],
  async run(input, o) {
    const ps = pickPairs(optS(o, "mood"), getText(input));
    return {
      text: ps.map((p) => `${p.heading} + ${p.body}  (${p.mood}) - ${p.note}\n:root {\n  --font-heading: ${fontStack(p.heading, p.hk)};\n  --font-body: ${fontStack(p.body, p.bk)};\n}`).join("\n\n") + "\n\nType a font name above to find pairs that use it. Load the fonts yourself, for example from your own server or a font host you trust.",
      meta: { Pairs: ps.length },
    };
  },
});

// ---------- 9. Font preview (browser) ----------
export function specimenLayout(sample: string, sizes: number[]): { lines: { text: string; size: number; y: number }[]; height: number } {
  const margin = 48, rows = [
    { text: "ABCDEFGHIJKLMNOPQRSTUVWXYZ", size: 44 }, { text: "abcdefghijklmnopqrstuvwxyz", size: 44 }, { text: "0123456789 !?&@#%()[]{}", size: 44 },
    ...sizes.map((s) => ({ text: sample, size: s })),
  ];
  let y = margin + 64;
  const lines = rows.map((r) => { y += Math.round(r.size * 1.4); return { ...r, y }; });
  return { lines, height: y + margin };
}
const FONT_EXT = /\.(ttf|otf|woff2?)$/i;
export const fontPreview = defineTool({
  id: "font-preview", name: "Font Preview", category: "design",
  description: "Turn a font file into a specimen PNG.", keywords: ["font", "specimen", "ttf", "otf", "woff", "preview"],
  accepts: { mime: ["*/*"], min: 1, max: 1 }, processing: "local", needsBrowser: true,
  options: [T("sample", "Sample sentence", "The quick brown fox jumps over the lazy dog"), N("width", "Image width (px)", 1200, 600, 3000, 50)],
  async run(input, o) {
    const f = input.files?.[0];
    if (!f) throw new ToolError("Add a font file (.ttf, .otf, .woff or .woff2).");
    if (!FONT_EXT.test(f.name)) throw new ToolError("That is not a font file. Use .ttf, .otf, .woff or .woff2.");
    type FaceSet = { add(f: unknown): void; delete(f: unknown): void };
    const g = globalThis as unknown as { FontFace?: new (n: string, d: BufferSource) => { load(): Promise<unknown> }; fonts?: FaceSet; document?: { fonts?: FaceSet }; };
    const set = g.fonts ?? g.document?.fonts;
    if (!g.FontFace || !set || typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't load fonts here. Try a recent Chrome, Edge, Firefox or Safari.");
    // A new family name each run, or the browser may keep drawing with the previous file.
    const family = `FlickPreview-${Math.random().toString(36).slice(2)}`;
    const face = new g.FontFace(family, f.bytes.slice().buffer);
    try { await face.load(); } catch { throw new ToolError("That font file could not be read. It may be damaged."); }
    set.add(face);
    const W = Math.round(numIn(o, "width", "Width", 600, 3000)), sample = optS(o, "sample").trim() || "The quick brown fox jumps over the lazy dog";
    const lay = specimenLayout(sample, [72, 48, 32, 24, 16]);
    const c = new OffscreenCanvas(W, lay.height), ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, lay.height);
    ctx.fillStyle = "#6b6b6b"; ctx.font = "20px sans-serif"; ctx.textBaseline = "alphabetic";
    ctx.fillText(f.name, 48, 64);
    ctx.fillStyle = "#111111";
    for (const l of lay.lines) {
      let size = l.size;
      ctx.font = `${size}px "${family}"`;
      while (ctx.measureText(l.text).width > W - 96 && size > 8) { size -= 2; ctx.font = `${size}px "${family}"`; }
      ctx.fillText(l.text, 48, l.y);
    }
    set.delete(face);
    const blob = await c.convertToBlob({ type: "image/png" });
    return { files: [{ name: f.name.replace(/\.[^.]+$/, "") + "-specimen.png", mime: "image/png", bytes: new Uint8Array(await blob.arrayBuffer()) }], meta: { Size: `${W} x ${lay.height}` } };
  },
});

// ---------- 10-12. SVG tools ----------
function svgSource(input: ToolInput): { src: string; name: string } {
  const f: FileInput | undefined = input.files?.[0];
  if (f) {
    if (f.size > MAX_TEXT) throw new ToolError("That SVG is more than 5 MB. Try a smaller file.");
    return { src: new TextDecoder().decode(f.bytes), name: f.name.replace(/\.[^.]+$/, "") };
  }
  const t = getText(input);
  if (!t.trim()) throw new ToolError("Paste SVG code or add an .svg file first.");
  return { src: t, name: "image" };
}
const SVG_ACCEPTS = { text: true, mime: ["image/svg+xml", "text/xml", "text/plain"], min: 0, max: 1 };
const svgFile = (name: string, svg: string) => ({ name, mime: "image/svg+xml", bytes: new TextEncoder().encode(svg) });

export const svgViewer = defineTool({
  id: "svg-viewer", name: "SVG Viewer", category: "design", alsoIn: ["developer"],
  description: "Strip scripts and handlers from an SVG, then get a safe copy and facts.", keywords: ["svg", "sanitize", "viewer", "xss", "clean", "safe"],
  accepts: SVG_ACCEPTS, processing: "local", options: [],
  async run(input) {
    const { src, name } = svgSource(input);
    const r = sanitizeSvg(src), facts = inspectSvg(r.svg);
    const lines = [`Size  ${facts.pixelSize}`, `Elements  ${facts.total}`, `viewBox  ${facts.viewBox || "none"}`, r.ok ? "Nothing risky found." : `Removed:\n${r.removed.map((x) => "  - " + x).join("\n")}`];
    return { text: lines.join("\n"), files: [svgFile(`${name}-safe.svg`, r.svg)], meta: { Removed: r.removed.length, Elements: facts.total } };
  },
});

export const svgOptimizer = defineTool({
  id: "svg-optimizer", name: "SVG Optimizer", category: "design", alsoIn: ["developer"],
  description: "Minify an SVG and strip editor metadata.", keywords: ["svg", "minify", "optimize", "compress", "inkscape", "metadata"],
  accepts: SVG_ACCEPTS, processing: "local",
  options: [N("precision", "Decimal places in paths", 2, 0, 6, 1), B("keepTitle", "Keep title and description (good for accessibility)", true), B("removeIds", "Remove ids nothing refers to", true)],
  async run(input, o) {
    const { src, name } = svgSource(input);
    const out = optimizeSvg(src, { precision: Math.round(numIn(o, "precision", "Decimal places", 0, 6)), keepTitle: optB(o, "keepTitle"), removeIds: optB(o, "removeIds") });
    const before = new TextEncoder().encode(src).length, after = new TextEncoder().encode(out).length;
    return { text: out, files: [svgFile(`${name}.min.svg`, out)], meta: { Before: `${before} B`, After: `${after} B`, Saved: `${before ? Math.max(0, Math.round((1 - after / before) * 100)) : 0}%` } };
  },
});

export const svgInspector = defineTool({
  id: "svg-inspector", name: "SVG Inspector", category: "design", alsoIn: ["developer"],
  description: "Read an SVG's size, viewBox, element counts and safety.", keywords: ["svg", "inspect", "viewbox", "dimensions", "elements", "audit"],
  accepts: SVG_ACCEPTS, processing: "local", options: [],
  async run(input) {
    const { src } = svgSource(input);
    const f = inspectSvg(src);
    let safety: string[];
    try { const r = sanitizeSvg(src); safety = r.ok ? ["Looks safe: no scripts, handlers or external links."] : ["Risky parts found (the SVG Viewer can remove them):", ...r.removed.map((x) => "  - " + x)]; } catch { safety = ["Could not check."]; }
    const counts = Object.entries(f.counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${k}: ${v}`);
    return {
      text: [`File size  ${f.bytes} bytes`, `width  ${f.width || "not set"}`, `height  ${f.height || "not set"}`, `viewBox  ${f.viewBox || "not set"}`, `Rendered size  ${f.pixelSize}`, `xmlns  ${f.xmlns ? "present" : "missing (needed when used as a file)"}`, `Ids  ${f.ids}`, `External links  ${f.refs.length ? f.refs.join(", ") : "none"}`, "", `Elements (${f.total}):`, ...counts, "", ...safety].join("\n"),
      meta: { Elements: f.total, Size: f.pixelSize },
    };
  },
});

// ---------- 13. Spacing calculator ----------
export function spacingScale(base: number, kind: string, steps: number): { name: string; px: number }[] {
  if (kind === "geometric") return Array.from({ length: steps + 1 }, (_, i) => ({ name: String(i), px: round(base * 1.5 ** (i - 2), 2) }));
  const mult = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32].slice(0, steps);
  return mult.map((m) => ({ name: String(m).replace(".", "-"), px: round(m * base, 2) }));
}
export const spacingCalculator = defineTool({
  id: "spacing-scale-generator", name: "Spacing Calculator", category: "design", alsoIn: ["developer"],
  description: "Spacing scale as CSS tokens in rem or px.", keywords: ["spacing", "scale", "tokens", "rem", "padding", "margin"],
  accepts: TEXT, processing: "local",
  options: [
    N("base", "Base unit (px)", 4, 1, 32, 0.5), S("kind", "Scale", "linear", [["linear", "Linear (4, 8, 12 ...)"], ["geometric", "Geometric (x1.5)"]]),
    N("steps", "Number of steps", 12, 3, 15, 1), N("root", "Root font size (px)", 16, 8, 32, 1), S("unit", "Output unit", "rem", [["rem", "rem"], ["px", "px"]]),
  ],
  async run(_i, o) {
    const rows = spacingScale(numIn(o, "base", "Base unit", 1, 32), optS(o, "kind"), Math.round(numIn(o, "steps", "Steps", 3, 15)));
    const root = numIn(o, "root", "Root size", 8, 32), rem = optS(o, "unit") === "rem";
    return { text: `:root {\n${rows.map((r) => `  --space-${r.name}: ${rem ? fmt(r.px / root, 4) + "rem" : fmt(r.px, 2) + "px"}; /* ${fmt(r.px, 2)}px */`).join("\n")}\n}` };
  },
});

// ---------- 14. Text shadow ----------
export function textShadowCss(style: string, color: Color, size: number): string {
  const c = (a: number) => toRgbCss(withAlpha(color, a));
  switch (style) {
    case "soft": return `0 ${px(round(size / 2, 1))} ${px(size)} ${c(0.35)}`;
    case "glow": return [0.25, 0.5, 1, 2].map((m, i) => `0 0 ${px(round(size * m, 1))} ${c(1 - i * 0.15)}`).join(", ");
    case "3d": { const d = mix(color, { r: 0, g: 0, b: 0, a: 1 }, 0.45); return Array.from({ length: Math.max(1, Math.round(size)) }, (_, i) => `${i + 1}px ${i + 1}px 0 ${toRgbCss(d)}`).join(", "); }
    case "neo-brutal": return `${px(size)} ${px(size)} 0 ${toRgbCss(color)}`;
    case "retro": return `${px(size)} ${px(size)} 0 ${c(1)}, ${px(size * 2)} ${px(size * 2)} 0 ${c(0.5)}`;
    default: throw new ToolError("Pick a style from the list.");
  }
}
export const textShadowGen = defineTool({
  id: "text-shadow-generator", name: "Text Shadow Generator", category: "design",
  description: "Soft, glow, 3D, retro and neo-brutal text shadows.", keywords: ["text-shadow", "glow", "3d text", "neo brutalism", "css"],
  accepts: TEXT, processing: "local",
  options: [
    S("style", "Style", "soft", [["soft", "Soft"], ["glow", "Neon glow (layered)"], ["3d", "3D extrude"], ["retro", "Retro double"], ["neo-brutal", "Neo-brutal hard shadow"]]),
    T("color", "Shadow colour", "#000000"), N("size", "Size (px)", 4, 1, 40, 1),
  ],
  async run(_i, o) { return { text: `text-shadow: ${textShadowCss(optS(o, "style"), colorOpt(o, "color"), numIn(o, "size", "Size", 1, 40))};` }; },
});

// ---------- 15. Glassmorphism ----------
export function glassCss(tint: Color, alpha: number, blur: number, sat: number, borderA: number, radius: number): string {
  const bf = `blur(${fmt(blur, 1)}px) saturate(${fmt(sat, 0)}%)`;
  return [`background: ${toRgbCss(withAlpha(tint, alpha))};`, `backdrop-filter: ${bf};`, `-webkit-backdrop-filter: ${bf};`, `border: 1px solid ${toRgbCss(withAlpha({ r: 255, g: 255, b: 255, a: 1 }, borderA))};`, `border-radius: ${fmt(radius, 1)}px;`, `box-shadow: 0 8px 32px rgba(0, 0, 0, 0.12);`].join("\n");
}
export const glassGen = defineTool({
  id: "glassmorphism-generator", name: "Glassmorphism Generator", category: "design",
  description: "Frosted-glass CSS with backdrop blur.", keywords: ["glassmorphism", "glass", "backdrop-filter", "blur", "frosted", "css"],
  accepts: TEXT, processing: "local",
  options: [T("tint", "Glass tint", "#ffffff"), N("alpha", "Tint opacity (0 to 1)", 0.25, 0, 1, 0.05), N("blur", "Blur (px)", 12, 0, 60, 1), N("sat", "Saturation (%)", 140, 50, 300, 10), N("border", "Border opacity (0 to 1)", 0.35, 0, 1, 0.05), N("radius", "Corner radius (px)", 16, 0, 80, 1)],
  async run(_i, o) { return { text: glassCss(colorOpt(o, "tint"), numIn(o, "alpha", "Tint opacity", 0, 1), numIn(o, "blur", "Blur", 0, 60), numIn(o, "sat", "Saturation", 50, 300), numIn(o, "border", "Border opacity", 0, 1), numIn(o, "radius", "Radius", 0, 80)) + "\n\n/* Put it over a colourful or image background so the blur shows. */" }; },
});

// ---------- 16. Neumorphism ----------
export function neuCss(base: Color, dist: number, blur: number, intensity: number, pressed: boolean, radius: number): string {
  const light = mix(base, { r: 255, g: 255, b: 255, a: 1 }, Math.min(1, intensity * 2)), dark = mix(base, { r: 0, g: 0, b: 0, a: 1 }, intensity);
  const ins = pressed ? "inset " : "";
  return [`background: ${toHex(base)};`, `border-radius: ${fmt(radius, 1)}px;`, `box-shadow: ${ins}${px(dist)} ${px(dist)} ${px(blur)} ${toHex(dark)},\n  ${ins}${px(-dist)} ${px(-dist)} ${px(blur)} ${toHex(light)};`].join("\n");
}
export const neuGen = defineTool({
  id: "neumorphism-generator", name: "Neumorphism Generator", category: "design",
  description: "Soft-UI raised or pressed CSS from a base colour.", keywords: ["neumorphism", "soft ui", "box-shadow", "css", "emboss"],
  accepts: TEXT, processing: "local",
  options: [T("color", "Base colour", "#e0e5ec"), N("dist", "Distance (px)", 8, 1, 60, 1), N("blur", "Blur (px)", 16, 0, 120, 1), N("intensity", "Intensity (0.05 to 0.4)", 0.15, 0.05, 0.4, 0.01), S("shape", "Shape", "flat", [["flat", "Raised"], ["pressed", "Pressed in"]]), N("radius", "Corner radius (px)", 20, 0, 100, 1)],
  async run(_i, o) { return { text: neuCss(colorOpt(o, "color"), numIn(o, "dist", "Distance", 1, 60), numIn(o, "blur", "Blur", 0, 120), numIn(o, "intensity", "Intensity", 0.05, 0.4), optS(o, "shape") === "pressed", numIn(o, "radius", "Radius", 0, 100)) }; },
});

// ---------- 17. Neo-brutalism ----------
export function neoBrutalCss(bg: Color, border: Color, bw: number, off: number, radius: number): string {
  const b = toHex(border);
  return [`.card {`, `  background: ${toHex(bg)};`, `  color: ${toHex(readableOn(bg))};`, `  border: ${px(bw)} solid ${b};`, `  border-radius: ${px(radius)};`, `  box-shadow: ${px(off)} ${px(off)} 0 ${b};`, `  transition: transform 0.1s, box-shadow 0.1s;`, `}`, `.card:hover {`, `  transform: translate(${px(off / 2)}, ${px(off / 2)});`, `  box-shadow: ${px(off / 2)} ${px(off / 2)} 0 ${b};`, `}`].join("\n");
}
export const neoBrutalGen = defineTool({
  id: "neo-brutalism-generator", name: "Neo-Brutalism Generator", category: "design",
  description: "Chunky borders and hard shadows as CSS, with hover.", keywords: ["neo brutalism", "brutalist", "hard shadow", "css", "card"],
  accepts: TEXT, processing: "local",
  options: [T("bg", "Fill colour", "#ffde59"), T("border", "Border colour", "#000000"), N("bw", "Border width (px)", 3, 0, 12, 1), N("off", "Shadow offset (px)", 6, 0, 24, 1), N("radius", "Corner radius (px)", 0, 0, 40, 1)],
  async run(_i, o) { return { text: neoBrutalCss(colorOpt(o, "bg"), colorOpt(o, "border"), numIn(o, "bw", "Border width", 0, 12), numIn(o, "off", "Offset", 0, 24), numIn(o, "radius", "Radius", 0, 40)) }; },
});

// ---------- 18. CSS button ----------
export function buttonCss(style: string, color: Color, radius: number, py: number, pxx: number): string {
  const black: Color = { r: 0, g: 0, b: 0, a: 1 }, white: Color = { r: 255, g: 255, b: 255, a: 1 };
  const hex = toHex(color);
  let base: string[], hover: string[];
  switch (style) {
    case "solid": base = [`background: ${hex};`, `color: ${toHex(readableOn(color))};`, `border: 2px solid ${hex};`]; hover = [`background: ${toHex(mix(color, black, 0.12))};`, `border-color: ${toHex(mix(color, black, 0.12))};`]; break;
    case "outline": base = [`background: transparent;`, `color: ${hex};`, `border: 2px solid ${hex};`]; hover = [`background: ${hex};`, `color: ${toHex(readableOn(color))};`]; break;
    case "soft": base = [`background: ${toHex(mix(color, white, 0.85))};`, `color: ${toHex(mix(color, black, 0.4))};`, `border: 2px solid transparent;`]; hover = [`background: ${toHex(mix(color, white, 0.72))};`]; break;
    case "neo-brutal": base = [`background: ${hex};`, `color: ${toHex(readableOn(color))};`, `border: 2px solid #000000;`, `box-shadow: 4px 4px 0 #000000;`]; hover = [`transform: translate(2px, 2px);`, `box-shadow: 2px 2px 0 #000000;`]; break;
    default: throw new ToolError("Pick a style from the list.");
  }
  const blk = (sel: string, lines: string[]) => `${sel} {\n${lines.map((l) => "  " + l).join("\n")}\n}`;
  return [
    blk(".btn", [...base, `padding: ${px(py)} ${px(pxx)};`, `border-radius: ${px(radius)};`, `font: inherit;`, `font-weight: 600;`, `cursor: pointer;`, `transition: background 0.15s, color 0.15s, transform 0.1s, box-shadow 0.1s;`]),
    blk(".btn:hover", hover), blk(".btn:active", [`transform: translate(2px, 2px);`]), blk(".btn:focus-visible", [`outline: 3px solid ${hex};`, `outline-offset: 2px;`]),
  ].join("\n\n");
}
export const buttonGen = defineTool({
  id: "css-button-generator", name: "CSS Button Generator", category: "design",
  description: "Button CSS in solid, outline, soft or neo-brutal styles with hover.", keywords: ["button", "css", "hover", "outline", "neo brutalism", "ui"],
  accepts: TEXT, processing: "local",
  options: [S("style", "Style", "solid", [["solid", "Solid"], ["outline", "Outline"], ["soft", "Soft"], ["neo-brutal", "Neo-brutal"]]), T("color", "Colour", "#6366f1"), N("radius", "Corner radius (px)", 8, 0, 60, 1), N("py", "Vertical padding (px)", 10, 0, 40, 1), N("pxx", "Horizontal padding (px)", 20, 0, 80, 1)],
  async run(_i, o) { return { text: buttonCss(optS(o, "style"), colorOpt(o, "color"), numIn(o, "radius", "Radius", 0, 60), numIn(o, "py", "Padding", 0, 40), numIn(o, "pxx", "Padding", 0, 80)) + `\n\n/* <button class="btn">Button</button> */` }; },
});

// ---------- 19. Blob ----------
export function blobRadius(seed: number): string {
  const r = seeded(seed), v = () => 30 + Math.floor(r() * 41);
  const a = Array.from({ length: 4 }, v), b = Array.from({ length: 4 }, v);
  return `${a.map((n) => n + "%").join(" ")} / ${b.map((n) => n + "%").join(" ")}`;
}
export const blobGen = defineTool({
  id: "css-blob-generator", name: "CSS Blob Generator", category: "design",
  description: "Organic blob shapes from border-radius. Same seed, same blob.", keywords: ["blob", "shape", "border-radius", "organic", "css", "seed"],
  accepts: TEXT, processing: "local",
  options: [N("seed", "Seed (any whole number)", 1, 0, 999999, 1), N("size", "Size (px)", 240, 20, 2000, 1), T("fill", "Fill (colour or gradient)", "#8b5cf6")],
  async run(_i, o) {
    const size = numIn(o, "size", "Size", 20, 2000);
    return { text: `width: ${px(size)};\nheight: ${px(size)};\nbackground: ${optS(o, "fill").replace(/[;{}<>]/g, "")};\nborder-radius: ${blobRadius(Math.round(optN(o, "seed")))};` };
  },
});

// ---------- 20. Noise ----------
export function noiseSvg(freq: number, octaves: number, opacity: number, seed: number, kind: string, size: number): string {
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><filter id='n'><feTurbulence type='${kind === "turbulence" ? "turbulence" : "fractalNoise"}' baseFrequency='${fmt(freq, 3)}' numOctaves='${octaves}' seed='${seed}' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(#n)' opacity='${fmt(opacity, 3)}'/></svg>`;
}
export const noiseGen = defineTool({
  id: "css-noise-generator", name: "CSS Noise Generator", category: "design",
  description: "Film-grain background as an inline SVG data URI.", keywords: ["noise", "grain", "texture", "svg", "data uri", "css"],
  accepts: TEXT, processing: "local",
  options: [N("freq", "Grain size (0.2 coarse to 2 fine)", 0.8, 0.1, 3, 0.05), N("octaves", "Detail layers", 3, 1, 6, 1), N("opacity", "Strength (0 to 1)", 0.15, 0.01, 1, 0.01), N("seed", "Seed", 1, 0, 9999, 1), S("kind", "Look", "fractalNoise", [["fractalNoise", "Soft grain"], ["turbulence", "Rough"]]), N("size", "Tile size (px)", 200, 50, 800, 10)],
  async run(_i, o) {
    const svg = noiseSvg(numIn(o, "freq", "Grain size", 0.1, 3), Math.round(numIn(o, "octaves", "Detail", 1, 6)), numIn(o, "opacity", "Strength", 0.01, 1), Math.round(optN(o, "seed")), optS(o, "kind"), Math.round(numIn(o, "size", "Tile size", 50, 800)));
    return { text: `background-image: url("data:image/svg+xml,${encodeURIComponent(svg)}");\nbackground-size: ${Math.round(optN(o, "size"))}px;`, meta: { Bytes: svg.length } };
  },
});

// ---------- 21/22. clamp ----------
export function clampCss(min: number, max: number, minVw: number, maxVw: number, root: number): { css: string; slope: number; intercept: number } {
  if (!(maxVw > minVw)) throw new ToolError("The largest screen width must be bigger than the smallest.");
  if (![min, max, minVw, maxVw].every(Number.isFinite)) throw new ToolError("Fill in all the sizes and screen widths as numbers.");
  if (min < 0 || max < 0) throw new ToolError("Sizes cannot be negative.");
  const slope = (max - min) / (maxVw - minVw), intercept = min - slope * minVw;
  const lo = Math.min(min, max), hi = Math.max(min, max);
  const css = slope === 0 ? `${fmt(min / root, 4)}rem` : `clamp(${fmt(lo / root, 4)}rem, ${fmt(intercept / root, 4)}rem + ${fmt(slope * 100, 4)}vw, ${fmt(hi / root, 4)}rem)`;
  return { css, slope, intercept };
}
const CLAMP_OPTS = (): OptionField[] => [N("min", "Smallest size (px)", 16, 0, 1000, 0.5), N("max", "Largest size (px)", 32, 0, 1000, 0.5), N("minVw", "Smallest screen width (px)", 320, 100, 5000, 10), N("maxVw", "Largest screen width (px)", 1280, 200, 8000, 10), N("root", "Root font size (px)", 16, 8, 32, 1)];
export const clampGen = defineTool({
  id: "css-clamp-generator", name: "CSS clamp() Generator", category: "design", alsoIn: ["developer"],
  description: "Fluid sizes that scale between two screen widths.", keywords: ["clamp", "fluid", "responsive", "vw", "typography", "css"],
  accepts: TEXT, processing: "local", options: [...CLAMP_OPTS(), T("prop", "CSS property", "font-size")],
  async run(_i, o) {
    const r = clampCss(optN(o, "min"), optN(o, "max"), optN(o, "minVw"), optN(o, "maxVw"), numIn(o, "root", "Root size", 8, 32));
    return { text: `${optS(o, "prop").replace(/[^\w-]/g, "") || "font-size"}: ${r.css};` };
  },
});
export const responsiveFont = defineTool({
  id: "responsive-font-calculator", name: "Responsive Font Calculator", category: "design", alsoIn: ["developer"],
  description: "Fluid font-size from min and max, with a size table.", keywords: ["responsive", "font size", "fluid typography", "clamp", "viewport"],
  accepts: TEXT, processing: "local", options: [...CLAMP_OPTS().map((f) => (f.key === "min" ? { ...f, default: 18 } : f.key === "max" ? { ...f, default: 40 } : f) as OptionField), N("lh", "Line height", 1.3, 0.8, 3, 0.05)],
  async run(_i, o) {
    const min = optN(o, "min"), max = optN(o, "max"), a = optN(o, "minVw"), b = optN(o, "maxVw"), root = numIn(o, "root", "Root size", 8, 32);
    const r = clampCss(min, max, a, b, root);
    const at = (w: number) => Math.min(Math.max(min, max), Math.max(Math.min(min, max), r.intercept + r.slope * w));
    const rows = [320, 768, 1024, 1280, 1920].map((w) => `  ${String(w).padStart(5)}px screen  ->  ${fmt(at(w), 2)}px`);
    return { text: `font-size: ${r.css};\nline-height: ${fmt(optN(o, "lh"), 2)};\n\nResulting size:\n${rows.join("\n")}` };
  },
});

// ---------- 23. px/rem/em ----------
const UNIT_RE = /(-?\d*\.?\d+)\s*(px|rem|em|pt)?/gi;
export function convertCssUnits(text: string, root: number, parent: number, dflt: string): { value: number; unit: string; px: number; rem: number; em: number; pt: number }[] {
  const rest = text.replace(UNIT_RE, "").replace(/[\s,;]+/g, "");
  const items = [...text.matchAll(UNIT_RE)];
  if (rest || !items.length) throw new ToolError("Enter values like 16px, 1.5rem, 2em or 12pt, separated by spaces or commas.");
  return items.map((m) => {
    const value = Number(m[1]), unit = (m[2] ?? dflt).toLowerCase();
    const p = unit === "rem" ? value * root : unit === "em" ? value * parent : unit === "pt" ? (value * 96) / 72 : value;
    return { value, unit, px: p, rem: p / root, em: p / parent, pt: (p * 72) / 96 };
  });
}
export const pxRemConverter = defineTool({
  id: "px-rem-em-converter", name: "px / rem / em Converter", category: "design", alsoIn: ["developer", "utilities"],
  description: "Convert between px, rem, em and pt.", keywords: ["px to rem", "rem to px", "em", "pt", "css units", "convert"],
  accepts: TEXT, processing: "local",
  options: [N("root", "Root font size (px)", 16, 1, 100, 1), N("parent", "Parent font size for em (px)", 16, 1, 100, 1), S("dflt", "Unit for plain numbers", "px", [["px", "px"], ["rem", "rem"], ["em", "em"], ["pt", "pt"]])],
  async run(input, o) {
    const rows = convertCssUnits(getText(input), numIn(o, "root", "Root size", 1, 100), numIn(o, "parent", "Parent size", 1, 100), optS(o, "dflt"));
    return { text: rows.map((r) => `${fmt(r.value)}${r.unit} = ${fmt(r.px, 3)}px = ${fmt(r.rem, 4)}rem = ${fmt(r.em, 4)}em = ${fmt(r.pt, 3)}pt`).join("\n") };
  },
});

// ---------- 24. Viewport units ----------
const VU_RE = /(-?\d*\.?\d+)\s*(vmin|vmax|vw|vh|px)?/gi;
export function convertViewport(text: string, w: number, h: number): string[] {
  const rest = text.replace(VU_RE, "").replace(/[\s,;]+/g, "");
  const items = [...text.matchAll(VU_RE)];
  if (rest || !items.length) throw new ToolError("Enter values like 50vw, 80vh, 10vmin, 5vmax or 320px.");
  const base: Record<string, number> = { vw: w / 100, vh: h / 100, vmin: Math.min(w, h) / 100, vmax: Math.max(w, h) / 100 };
  return items.map((m) => {
    const v = Number(m[1]), u = (m[2] ?? "px").toLowerCase();
    if (u === "px") return `${fmt(v)}px = ${fmt((v / w) * 100, 4)}vw = ${fmt((v / h) * 100, 4)}vh = ${fmt((v / Math.min(w, h)) * 100, 4)}vmin = ${fmt((v / Math.max(w, h)) * 100, 4)}vmax`;
    return `${fmt(v)}${u} = ${fmt(v * base[u]!, 3)}px`;
  });
}
export const viewportCalc = defineTool({
  id: "viewport-unit-calculator", name: "Viewport Unit Calculator", category: "design", alsoIn: ["developer", "utilities"],
  description: "Turn vw, vh, vmin and vmax into pixels, and back.", keywords: ["vw", "vh", "vmin", "vmax", "viewport", "css units"],
  accepts: TEXT, processing: "local",
  options: [N("w", "Viewport width (px)", 1440, 1, 20000, 1), N("h", "Viewport height (px)", 900, 1, 20000, 1)],
  async run(input, o) { return { text: convertViewport(getText(input), numIn(o, "w", "Width", 1, 20000), numIn(o, "h", "Height", 1, 20000)).join("\n") }; },
});

// ---------- 25. Grid snap ----------
export function snapToGrid(v: number, grid: number, mode: string): number {
  const q = v / grid;
  return grid * (mode === "up" ? Math.ceil(q - 1e-9) : mode === "down" ? Math.floor(q + 1e-9) : Math.round(q));
}
export const gridCalc = defineTool({
  id: "pixel-grid-calculator", name: "8px Grid Calculator", category: "design", alsoIn: ["developer", "utilities"],
  description: "Snap sizes to an 8px (or any) grid.", keywords: ["8px grid", "snap", "spacing", "design system", "round", "grid"],
  accepts: TEXT, processing: "local",
  options: [N("grid", "Grid size (px)", 8, 1, 100, 1), S("mode", "Round", "nearest", [["nearest", "To nearest"], ["up", "Up"], ["down", "Down"]])],
  async run(input, o) {
    const vals = getText(input).split(/[\s,;]+/).filter(Boolean).map((s) => Number(s.replace(/px$/i, "")));
    if (!vals.length || vals.some((v) => !Number.isFinite(v))) throw new ToolError("Enter numbers separated by spaces or commas, like 13 22 150.");
    const g = numIn(o, "grid", "Grid size", 1, 100);
    return { text: vals.map((v) => { const s = snapToGrid(v, g, optS(o, "mode")); return `${fmt(v)} -> ${fmt(s)}  (${s - v >= 0 ? "+" : ""}${fmt(s - v)})`; }).join("\n") };
  },
});

// ---------- 26. Golden ratio ----------
export const PHI = (1 + Math.sqrt(5)) / 2;
export function goldenSplit(n: number, as: string): { total: number; long: number; short: number } {
  if (as === "long") return { total: n * PHI, long: n, short: n / PHI };
  if (as === "short") return { total: n * PHI + n, long: n * PHI, short: n };
  return { total: n, long: n / PHI, short: n - n / PHI };
}
export const goldenRatio = defineTool({
  id: "golden-ratio-calculator", name: "Golden Ratio Calculator", category: "design", alsoIn: ["developer", "utilities"],
  description: "Split a length by the golden ratio and build a scale.", keywords: ["golden ratio", "phi", "1.618", "proportion", "layout", "type scale"],
  accepts: TEXT, processing: "local",
  options: [S("as", "The number is the", "total", [["total", "Whole length"], ["long", "Longer part"], ["short", "Shorter part"]]), B("scale", "Also list a golden type scale", true)],
  async run(input, o) {
    const n = Number(getText(input).trim().replace(/px$/i, ""));
    if (!getText(input).trim() || !Number.isFinite(n) || n <= 0) throw new ToolError("Enter a number above zero, like 960.");
    const r = goldenSplit(n, optS(o, "as"));
    const lines = [`Whole   ${fmt(r.total, 4)}`, `Longer  ${fmt(r.long, 4)}`, `Shorter ${fmt(r.short, 4)}`, `Ratio   ${fmt(PHI, 6)}`];
    if (optB(o, "scale")) { lines.push("", "Scale (each step x 1.618):"); for (let i = -3; i <= 5; i++) lines.push(`  ${i >= 0 ? "+" : ""}${i}  ${fmt(n * PHI ** i, 3)}`); }
    return { text: lines.join("\n") };
  },
});

// ---------- 27. CSS pattern ----------
export function patternCss(kind: string, size: number, thick: number, fg: Color, bg: Color): string {
  const f = toHex(fg), b = toHex(bg), s = fmt(size, 2), t = fmt(thick, 2), h = fmt(size / 2, 2);
  let img: string, sz = `${s}px ${s}px`, pos = "";
  switch (kind) {
    case "dots": img = `radial-gradient(circle, ${f} ${t}px, transparent ${t}px)`; break;
    case "grid": img = `linear-gradient(to right, ${f} ${t}px, transparent ${t}px), linear-gradient(to bottom, ${f} ${t}px, transparent ${t}px)`; break;
    case "stripes": img = `repeating-linear-gradient(45deg, ${f} 0 ${t}px, transparent ${t}px ${s}px)`; sz = "auto"; break;
    case "lines": img = `linear-gradient(to bottom, ${f} ${t}px, transparent ${t}px)`; break;
    case "checker": img = `conic-gradient(${f} 25%, transparent 0 50%, ${f} 0 75%, transparent 0)`; break;
    case "zigzag": img = [135, 225, 315, 45].map((d) => `linear-gradient(${d}deg, ${f} 25%, transparent 25%)`).join(", "); pos = `-${h}px 0, -${h}px 0, 0 0, 0 0`; break;
    default: throw new ToolError("Pick a pattern from the list.");
  }
  return `background-color: ${b};\nbackground-image: ${img};${pos ? `\nbackground-position: ${pos};` : ""}${sz ? `\nbackground-size: ${sz};` : ""}`;
}
export const patternGen = defineTool({
  id: "css-pattern-generator", name: "CSS Pattern Generator", category: "design", alsoIn: ["images"],
  description: "Dots, grids, stripes, checks and zigzags in pure CSS.", keywords: ["pattern", "background", "dots", "stripes", "checkerboard", "zigzag", "css"],
  accepts: TEXT, processing: "local",
  options: [S("kind", "Pattern", "dots", [["dots", "Dots"], ["grid", "Grid"], ["lines", "Lines"], ["stripes", "Diagonal stripes"], ["checker", "Checkerboard"], ["zigzag", "Zigzag"]]), N("size", "Tile size (px)", 24, 4, 400, 1), N("thick", "Thickness (px)", 2, 0.5, 100, 0.5), T("fg", "Pattern colour", "#94a3b8"), T("bg", "Background colour", "#f8fafc")],
  async run(_i, o) { return { text: patternCss(optS(o, "kind"), numIn(o, "size", "Tile size", 4, 400), numIn(o, "thick", "Thickness", 0.5, 100), colorOpt(o, "fg"), colorOpt(o, "bg")) }; },
});

// ---------- 28. DPI & print size ----------
export function parseDims(s: string): [number, number | null] {
  const m = s.trim().match(/^(\d*\.?\d+)\s*(?:[x×*,]\s*(\d*\.?\d+))?$/i);
  if (!m) throw new ToolError("Enter a size like 3000x2000 (or just one number).");
  return [Number(m[1]), m[2] === undefined ? null : Number(m[2])];
}
const TO_IN: Record<string, number> = { in: 1, cm: 1 / 2.54, mm: 1 / 25.4 };
export function printSize(dims: [number, number | null], unit: string, dpi: number): string[] {
  const one = (px: number) => px / dpi;
  const fmt2 = (inch: number) => `${fmt(inch, 3)} in = ${fmt(inch * 2.54, 2)} cm = ${fmt(inch * 25.4, 1)} mm`;
  const [a, b] = dims;
  const lines: string[] = [];
  if (unit === "px") {
    lines.push(`At ${dpi} DPI the print is:`, `  width  ${fmt2(one(a))}`);
    if (b !== null) lines.push(`  height ${fmt2(one(b))}`);
    lines.push("", "Largest print size by quality:");
    for (const [d, q] of [[72, "screen"], [150, "draft"], [300, "photo quality"], [600, "fine art"]] as [number, string][]) lines.push(`  ${String(d).padStart(3)} DPI (${q}): ${fmt((a / d) * 2.54, 1)}${b !== null ? ` x ${fmt((b / d) * 2.54, 1)}` : ""} cm`);
  } else {
    const k = TO_IN[unit]; if (!k) throw new ToolError("Pick a unit from the list.");
    const inA = a * k, inB = b === null ? null : b * k;
    lines.push(`Pixels needed at ${dpi} DPI:`, `  width  ${Math.round(inA * dpi)} px${inB !== null ? `\n  height ${Math.round(inB * dpi)} px` : ""}`, "", "By quality:");
    for (const d of [72, 150, 300, 600]) lines.push(`  ${String(d).padStart(3)} DPI: ${Math.round(inA * d)}${inB !== null ? ` x ${Math.round(inB * d)}` : ""} px`);
  }
  return lines;
}
export const dpiPrint = defineTool({
  id: "dpi-print-size", name: "DPI & Print Size", category: "design", alsoIn: ["utilities"],
  description: "Work out print size from pixels, or pixels from print size.", keywords: ["dpi", "ppi", "print size", "resolution", "pixels", "inches"],
  accepts: TEXT, processing: "local",
  options: [S("unit", "The numbers are in", "px", [["px", "Pixels"], ["in", "Inches"], ["cm", "Centimetres"], ["mm", "Millimetres"]]), N("dpi", "DPI", 300, 1, 5000, 1)],
  async run(input, o) {
    const d = parseDims(getText(input));
    if (d[0] <= 0 || (d[1] !== null && d[1] <= 0)) throw new ToolError("Sizes must be above zero.");
    return { text: printSize(d, optS(o, "unit"), numIn(o, "dpi", "DPI", 1, 5000)).join("\n") };
  },
});

export const designMoreTools: ToolDefinition[] = [
  colorPicker, paletteGenerator, gradientGenerator, shadowGenerator, borderRadius, contrastChecker, typeScaleGen, fontPairing, fontPreview,
  svgViewer, svgOptimizer, svgInspector, spacingCalculator, textShadowGen, glassGen, neuGen, neoBrutalGen, buttonGen, blobGen, noiseGen,
  clampGen, responsiveFont, pxRemConverter, viewportCalc, gridCalc, goldenRatio, patternGen, dpiPrint,
];
