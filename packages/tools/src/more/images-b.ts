import { PDFDocument, degrees } from "pdf-lib";
import { readImageFacts } from "../image-math";
import { ToolError, throwIfAborted, type FileInput, type OptionField, type Options, type OutputFile, type ToolContext, type ToolDefinition, type ToolInput, type ToolOutput } from "@flick/core";
import { defineTool, formatBytes, optB, optN, optS } from "../util";
import { zipOutputs } from "../files";
import {
  addBorderFrame, chromaKey, circleCrop, composite, containResize, cropToRatio, encodePng, extractSignature, flip, imageToAscii, isGif, isJpeg, isPng, isWebp, makeBitmap, parseColor, parseRatio, parseSizes, removeSolidBackground,
  removeWhite, resize, rotate, roundCorners, stitch, fitText, wrapLines, buildIco, flatten, colorHex, cssRgba, type Bitmap, type RGBA, type TextJob,
} from "./images-b-core";
import { decodeGif, encodeGif, MAX_GIF_PIXELS } from "./images-b-gif";
import {
  PALETTES, PATTERN_KINDS, appIconFiles, browserMockup, dataUri, esc, faviconSet, laptopMockup, letterIcon, letterIconSvg, linearGradient, macosMockup, meshGradient, noiseTexture, packSprites,
  parsePalette, parseSizeLine, patternBitmap, phoneMockup, placeholderBitmap, placeholderSvg, pngFile, presentMockup, radialGradient, addGrain, safeStem, spriteCss, spriteJson, svgSize, windowsMockup,
  PHONE_COLORS, type IconShape, type Mockup, type PatternKind,
} from "./images-b-gen";
import { EXT, FONT_OPTIONS, decodeImage, encodeImage, isSvgFile, rasterizeSvg, renderTexts, textMeasurer } from "./images-b-canvas";

const RASTER = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp", "image/avif"];
const IMG = { mime: RASTER, min: 1, max: 200 };
const IMG_SVG = { mime: [...RASTER, "image/svg+xml"], min: 1, max: 200 };
const ZIP: OptionField = { kind: "boolean", key: "zip", label: "Put several results in one ZIP", default: true };
const RATIOS = ["1:1", "4:5", "5:4", "3:4", "4:3", "3:2", "2:3", "16:9", "9:16", "21:9", "2:1", "1:2"].map((v) => ({ value: v, label: v }));
const FORMATS: { value: string; label: string }[] = [{ value: "image/png", label: "PNG" }, { value: "image/jpeg", label: "JPG" }, { value: "image/webp", label: "WebP" }];

/* ------------------------------ shared plumbing ------------------------------ */

const need = (i: ToolInput, n = 1) => {
  const f = i.files ?? [];
  if (f.length < n) throw new ToolError(n === 1 ? "Add an image first." : `Add at least ${n} images first.`);
  return f;
};
type Done = { files: OutputFile[]; errors: string[] };

/** Decode each file, run `fn`, and never let one bad file sink the batch. */
async function each(input: ToolInput, ctx: ToolContext, fn: (f: FileInput, b: Bitmap, i: number) => Promise<OutputFile | OutputFile[]>, min = 1): Promise<Done> {
  const fs = need(input, min), files: OutputFile[] = [], errors: string[] = [];
  for (const [i, f] of fs.entries()) {
    throwIfAborted(ctx);
    try { files.push(...[await fn(f, await decodeImage(f), i)].flat()); }
    catch (e) { if ((e as Error).name === "AbortError") throw e; errors.push(`${f.name}: ${(e as Error).message}`); }
    ctx.onProgress((i + 1) / fs.length, f.name);
  }
  if (!files.length) throw new ToolError(errors.join("\n") || "Nothing was produced.");
  return { files, errors };
}
function finish(r: Done, o: Options, zipName: string, meta: Record<string, string | number> = {}, text?: string): ToolOutput {
  const bundle = o.zip !== false && r.files.length > 1, files = bundle ? [{ name: zipName, mime: "application/zip", bytes: zipOutputs(r.files) }] : r.files;
  const note = r.errors.length ? `Some files were skipped:\n${r.errors.join("\n")}` : "";
  return { files, text: [text, note].filter(Boolean).join("\n\n") || undefined, meta: { ...meta, done: r.files.length, ...(r.errors.length ? { skipped: r.errors.length } : {}) } };
}
const keepFormat = (f: FileInput) => (f.type === "image/jpeg" || isJpeg(f.bytes) ? "image/jpeg" : "image/png");
const outFile = async (name: string, b: Bitmap, mime: string, q = 0.92, bg?: RGBA): Promise<OutputFile> => ({ name: `${name}.${EXT[mime]}`, mime, bytes: await encodeImage(b, mime, q, bg) });
/** A colour option. Blank means the default; anything unreadable is an error, never a silent substitute. */
function color(o: Options, k: string, fb: RGBA = [255, 255, 255, 255]): RGBA {
  const s = optS(o, k).trim();
  if (!s) return fb;
  const c = parseColor(s, [-1, 0, 0, 0]);
  if (c[0] < 0) throw new ToolError(`"${s}" is not a colour. Use a HEX value such as #ff8800, or a name such as white.`);
  return c;
}
/** The same, as a CSS string for drawing text (the canvas silently ignores colours it cannot read). */
const textColor = (o: Options, k: string, fb?: RGBA) => cssRgba(color(o, k, fb));
const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const dim = (o: Options, k: string, fb: number) => Math.round(clampN(optN(o, k) || fb, 1, 10000));
const formatOpt = (def = "image/png"): OptionField => ({ kind: "select", key: "format", label: "File type", default: def, options: FORMATS });
const qualityOpt: OptionField = { kind: "number", key: "quality", label: "Quality (1–100, higher is sharper)", default: 90, min: 1, max: 100 };

/* ------------------------------ rotate / flip / crop ------------------------------ */

const ANGLES = [{ value: "0", label: "Don't rotate" }, { value: "90", label: "90° clockwise" }, { value: "180", label: "180°" }, { value: "270", label: "90° counter-clockwise" }];
export function transformBitmap(b: Bitmap, o: { angle: number; flipH: boolean; flipV: boolean; ratio?: string; anchorY?: number }): Bitmap {
  let r = rotate(b, o.angle);
  r = flip(r, o.flipH, o.flipV);
  if (o.ratio && o.ratio !== "none") r = cropToRatio(r, o.ratio, o.anchorY ?? 0.5);
  return r;
}
function transformTool(id: string, name: string, description: string, keywords: string[], opts: OptionField[], suffix: string, pick: (o: Options) => Parameters<typeof transformBitmap>[1]): ToolDefinition {
  return defineTool({
    id, name, description, category: "images", keywords, accepts: IMG, processing: "local", needsBrowser: true, options: [...opts, ZIP],
    async run(input, o, ctx) {
      const p = pick(o);
      if (p.ratio && p.ratio !== "none") parseRatio(p.ratio);
      const r = await each(input, ctx, async (f, b) => { const mime = keepFormat(f); return outFile(`${safeStem(f.name)}-${suffix}`, transformBitmap(b, p), mime, 0.95); });
      return finish(r, o, `${id}.zip`);
    },
  });
}
const flipOpts: OptionField[] = [{ kind: "boolean", key: "flipH", label: "Mirror left to right", default: false }, { kind: "boolean", key: "flipV", label: "Mirror top to bottom", default: false }];
const rotOpt: OptionField = { kind: "select", key: "angle", label: "Rotate", default: "90", options: ANGLES };
const anchorOpt: OptionField = { kind: "select", key: "anchor", label: "Keep which part", default: "0.5", options: [{ value: "0.5", label: "The middle" }, { value: "0", label: "The top / left" }, { value: "1", label: "The bottom / right" }] };

export const rotateFlipCropBatch = transformTool("rotate-flip-crop-batch", "Rotate, Flip & Crop (Batch)", "Rotate, mirror and crop to a ratio, one image or hundreds, as a ZIP.", ["rotate", "flip", "crop", "batch", "bulk", "ratio", "mirror"],
  [rotOpt, ...flipOpts, { kind: "select", key: "ratio", label: "Crop to ratio", default: "none", options: [{ value: "none", label: "Don't crop" }, ...RATIOS] }, anchorOpt], "edited",
  (o) => ({ angle: optN(o, "angle"), flipH: optB(o, "flipH"), flipV: optB(o, "flipV"), ratio: optS(o, "ratio"), anchorY: optN(o, "anchor") }));
export const imageFlipper = transformTool("image-flipper", "Image Flipper", "Mirror pictures left to right or top to bottom.", ["flip", "mirror", "reverse", "horizontal", "vertical"],
  [{ kind: "select", key: "direction", label: "Flip", default: "h", options: [{ value: "h", label: "Left to right" }, { value: "v", label: "Top to bottom" }, { value: "both", label: "Both" }] }], "flipped",
  (o) => ({ angle: 0, flipH: optS(o, "direction") !== "v", flipV: optS(o, "direction") !== "h" }));
export const batchRotate = transformTool("batch-rotate", "Batch Rotate", "Rotate or mirror many images at once and download a ZIP.", ["rotate", "batch", "bulk", "turn", "sideways", "orientation"],
  [rotOpt, ...flipOpts], "rotated", (o) => ({ angle: optN(o, "angle"), flipH: optB(o, "flipH"), flipV: optB(o, "flipV") }));
export const batchCropRatio = defineTool({
  id: "batch-crop-to-ratio", name: "Batch Crop to Ratio", description: "Crop many images to 1:1, 4:5, 16:9 and more, as a ZIP.", category: "images", keywords: ["crop", "ratio", "square", "16:9", "batch", "instagram", "aspect"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [{ kind: "select", key: "ratio", label: "Crop to", default: "1:1", options: [...RATIOS, { value: "custom", label: "Custom (type below)" }] }, { kind: "text", key: "custom", label: "Custom ratio", default: "3:1", placeholder: "3:1" }, anchorOpt, ZIP],
  async run(input, o, ctx) {
    const ratio = optS(o, "ratio") === "custom" ? optS(o, "custom") : optS(o, "ratio"); parseRatio(ratio);
    const r = await each(input, ctx, async (f, b) => outFile(`${safeStem(f.name)}-${ratio.replace(/[^\d.]+/g, "x")}`, cropToRatio(b, ratio, optN(o, "anchor")), keepFormat(f), 0.95));
    return finish(r, o, "cropped-images.zip");
  },
});

/* ------------------------------ borders, corners, circle, stitching ------------------------------ */

export const addBorderFrameTool = defineTool({
  id: "add-border-frame", name: "Add Border & Frame", description: "Add a border, padding, rounded corners, a shadow and a background colour.", category: "images", keywords: ["border", "frame", "padding", "shadow", "outline", "margin", "background"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "border", label: "Border width (px)", default: 12, min: 0, max: 500 }, { kind: "text", key: "borderColor", label: "Border colour", default: "#222222" },
    { kind: "number", key: "padding", label: "Space between photo and border (px)", default: 0, min: 0, max: 500 }, { kind: "text", key: "paddingColor", label: "Space colour", default: "#ffffff" },
    { kind: "number", key: "radius", label: "Rounded corners (px)", default: 0, min: 0, max: 1000 }, { kind: "number", key: "shadow", label: "Shadow size (px, 0 = none)", default: 0, min: 0, max: 200 },
    { kind: "text", key: "outer", label: "Outside colour (use transparent for none)", default: "transparent" }, ZIP,
  ],
  async run(input, o, ctx) {
    const r = await each(input, ctx, async (f, b) => pngFile(`${safeStem(f.name)}-framed.png`, addBorderFrame(b, { border: optN(o, "border"), borderColor: color(o, "borderColor", [34, 34, 34, 255]), padding: optN(o, "padding"), paddingColor: color(o, "paddingColor"), shadow: optN(o, "shadow"), radius: optN(o, "radius"), outerColor: color(o, "outer", [0, 0, 0, 0]) })));
    return finish(r, o, "framed-images.zip");
  },
});
export const roundedCorners = defineTool({
  id: "rounded-corners", name: "Rounded Corners", description: "Round the corners of a picture and save it as a transparent PNG.", category: "images", keywords: ["round", "corners", "radius", "rounded", "transparent", "png"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [{ kind: "number", key: "radius", label: "Corner size", default: 10, min: 0, max: 5000 }, { kind: "select", key: "unit", label: "Measured in", default: "percent", options: [{ value: "percent", label: "Percent of the short side (50 = circle)" }, { value: "px", label: "Pixels" }] }, ZIP],
  async run(input, o, ctx) {
    const r = await each(input, ctx, async (f, b) => pngFile(`${safeStem(f.name)}-rounded.png`, roundCorners(b, optS(o, "unit") === "px" ? optN(o, "radius") : (Math.min(b.w, b.h) * clampN(optN(o, "radius"), 0, 50)) / 100)));
    return finish(r, o, "rounded-images.zip");
  },
});
export const circleCropTool = defineTool({
  id: "circle-crop", name: "Circle Crop", description: "Crop a picture into a circle for avatars, as a transparent PNG.", category: "images", alsoIn: ["social"], keywords: ["circle", "round", "avatar", "profile", "crop", "picture"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [{ kind: "number", key: "size", label: "Size (px, 0 = largest possible)", default: 512, min: 0, max: 4000 }, ZIP],
  async run(input, o, ctx) {
    const r = await each(input, ctx, async (f, b) => pngFile(`${safeStem(f.name)}-circle.png`, circleCrop(b, Math.round(optN(o, "size")))));
    return finish(r, o, "circle-images.zip");
  },
});
function stitchTool(id: string, name: string, description: string, dir: "vertical" | "horizontal", keywords: string[]): ToolDefinition {
  return defineTool({
    id, name, description, category: "images", keywords, accepts: { ...IMG, min: 2 }, processing: "local", needsBrowser: true,
    options: [
      { kind: "number", key: "gap", label: "Space between images (px)", default: 0, min: 0, max: 500 }, { kind: "text", key: "bg", label: "Background colour", default: "#ffffff" },
      { kind: "boolean", key: "fit", label: dir === "vertical" ? "Make all the same width" : "Make all the same height", default: true },
      { kind: "select", key: "align", label: "Line up", default: "center", options: [{ value: "start", label: dir === "vertical" ? "Left" : "Top" }, { value: "center", label: "Centre" }, { value: "end", label: dir === "vertical" ? "Right" : "Bottom" }] },
    ],
    async run(input, o, ctx) {
      const fs = need(input, 2), bitmaps: Bitmap[] = [], bad: string[] = [];
      for (const [i, f] of fs.entries()) { throwIfAborted(ctx); try { bitmaps.push(await decodeImage(f)); } catch (e) { bad.push(`${f.name}: ${(e as Error).message}`); } ctx.onProgress((i + 1) / fs.length); }
      if (bitmaps.length < 2) throw new ToolError(bad.join("\n") || "Add at least two readable images.");
      const out = stitch(bitmaps, dir, { gap: optN(o, "gap"), bg: color(o, "bg"), align: optS(o, "align") as "center", fit: optB(o, "fit") });
      return { files: [pngFile(dir === "vertical" ? "stitched-vertical.png" : "stitched-side-by-side.png", out)], text: bad.length ? `Some files were skipped:\n${bad.join("\n")}` : undefined, meta: { images: bitmaps.length, size: `${out.w} × ${out.h}` } };
    },
  });
}
export const stitchVertical = stitchTool("stitch-screenshots-vertical", "Stitch Screenshots (Vertical)", "Join screenshots top to bottom into one long image.", "vertical", ["stitch", "join", "combine", "screenshots", "long", "scrolling", "vertical"]);
export const stitchHorizontal = stitchTool("stitch-images-side-by-side", "Stitch Images (Side by Side)", "Join images left to right into one wide picture.", "horizontal", ["stitch", "join", "combine", "side by side", "horizontal", "collage"]);

/* ------------------------------ mockups ------------------------------ */

const frameCommon: OptionField[] = [
  { kind: "number", key: "padding", label: "Space around the device (px)", default: 60, min: 0, max: 600 }, { kind: "text", key: "bg", label: "Background colour (transparent or a hex colour)", default: "transparent" },
  { kind: "boolean", key: "shadow", label: "Soft shadow", default: true }, ZIP,
];
const themeOpt: OptionField = { kind: "select", key: "theme", label: "Style", default: "light", options: [{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }] };
function mockupTool(id: string, name: string, description: string, keywords: string[], extra: OptionField[], build: (shot: Bitmap, o: Options) => Mockup, suffix: string): ToolDefinition {
  return defineTool({
    id, name, description, category: "design", alsoIn: ["images"], keywords, accepts: IMG, processing: "local", needsBrowser: true, options: [...extra, ...frameCommon],
    async run(input, o, ctx) {
      const r = await each(input, ctx, async (f, shot) => {
        const m = presentMockup(build(shot, o), { padding: optN(o, "padding"), background: color(o, "bg", [0, 0, 0, 0]), shadow: optB(o, "shadow") });
        return pngFile(`${safeStem(f.name)}-${suffix}.png`, renderTexts(m.bitmap, m.texts));
      });
      return finish(r, o, `${id}.zip`);
    },
  });
}
export const browserMockupTool = mockupTool("browser-mockup", "Browser Mockup", "Put a screenshot inside a browser window with an address bar.", ["browser", "mockup", "screenshot", "window", "chrome", "address bar", "frame"],
  [themeOpt, { kind: "text", key: "url", label: "Address bar text", default: "example.com" }], (s, o) => browserMockup(s, { theme: optS(o, "theme") as "light", url: optS(o, "url") }), "browser");
export const macosFrame = mockupTool("macos-window-frame", "macOS Window Frame", "Put a screenshot in a macOS-style window with traffic lights.", ["macos", "mac", "window", "frame", "mockup", "screenshot", "traffic lights"],
  [themeOpt, { kind: "text", key: "title", label: "Window title (optional)", default: "" }], (s, o) => macosMockup(s, { theme: optS(o, "theme") as "light", title: optS(o, "title") }), "macos");
export const windowsFrame = mockupTool("windows-window-frame", "Windows Window Frame", "Put a screenshot in a Windows-style window with a title bar.", ["windows", "window", "frame", "mockup", "screenshot", "title bar"],
  [themeOpt, { kind: "text", key: "title", label: "Window title (optional)", default: "" }], (s, o) => windowsMockup(s, { theme: optS(o, "theme") as "light", title: optS(o, "title") }), "windows");
export const phoneMockupTool = mockupTool("phone-mockup", "Phone Mockup", "Put a screenshot inside a generic smartphone frame.", ["phone", "mockup", "smartphone", "mobile", "device", "screenshot", "app"],
  [{ kind: "select", key: "color", label: "Phone colour", default: "black", options: Object.keys(PHONE_COLORS).map((value) => ({ value, label: value[0]!.toUpperCase() + value.slice(1) })) }], (s, o) => phoneMockup(s, { color: optS(o, "color") }), "phone");
export const laptopMockupTool = mockupTool("laptop-mockup", "Laptop Mockup", "Show a screenshot on a generic laptop screen.", ["laptop", "mockup", "macbook", "device", "screenshot", "website", "computer"],
  [{ kind: "select", key: "color", label: "Laptop colour", default: "silver", options: [{ value: "silver", label: "Silver" }, { value: "space-gray", label: "Space grey" }] }], (s, o) => laptopMockup(s, { color: optS(o, "color") }), "laptop");

/* ------------------------------ format conversion ------------------------------ */

function convertTool(id: string, name: string, from: string[], to: string, keywords: string[], note = ""): ToolDefinition {
  const toName = EXT[to]!.toUpperCase(), lossy = to !== "image/png";
  return defineTool({
    id, name, description: `Convert ${name.split(" to ")[0]} images to ${toName}, one or many.${note}`.slice(0, 99), category: "images", keywords: [...keywords, "convert", "converter"],
    accepts: { mime: from, min: 1, max: 200 }, processing: "local", needsBrowser: true,
    options: [...(lossy ? [qualityOpt] : []), ...(to === "image/jpeg" ? [{ kind: "text", key: "bg", label: "Colour behind transparent areas", default: "#ffffff" } as OptionField] : []), ZIP],
    async run(input, o, ctx) {
      const r = await each(input, ctx, async (f, b) => outFile(safeStem(f.name), b, to, clampN(optN(o, "quality") || 90, 1, 100) / 100, color(o, "bg")));
      return finish(r, o, `${id}.zip`);
    },
  });
}
export const jpgToPng = convertTool("jpg-to-png", "JPG to PNG", ["image/jpeg"], "image/png", ["jpg", "jpeg", "png"]);
export const pngToJpg = convertTool("png-to-jpg", "PNG to JPG", ["image/png"], "image/jpeg", ["png", "jpg", "jpeg"]);
export const jpgToWebp = convertTool("jpg-to-webp", "JPG to WebP", ["image/jpeg"], "image/webp", ["jpg", "jpeg", "webp"]);
export const pngToWebp = convertTool("png-to-webp", "PNG to WebP", ["image/png"], "image/webp", ["png", "webp"]);
export const webpToJpg = convertTool("webp-to-jpg", "WebP to JPG", ["image/webp"], "image/jpeg", ["webp", "jpg", "jpeg"]);
export const webpToPng = convertTool("webp-to-png", "WebP to PNG", ["image/webp"], "image/png", ["webp", "png"]);
export const avifToJpg = convertTool("avif-to-jpg", "AVIF to JPG", ["image/avif"], "image/jpeg", ["avif", "jpg", "jpeg"], " Needs a browser that reads AVIF.");
export const avifToPng = convertTool("avif-to-png", "AVIF to PNG", ["image/avif"], "image/png", ["avif", "png"], " Needs a browser that reads AVIF.");
export const bmpToPng = convertTool("bmp-to-png", "BMP to PNG", ["image/bmp"], "image/png", ["bmp", "bitmap", "png"]);
export const gifToPng = convertTool("gif-to-png", "GIF to PNG", ["image/gif"], "image/png", ["gif", "png", "first frame"], " Uses the first frame.");

/* ------------------------------ GIF ------------------------------ */

export const gifMaker = defineTool({
  id: "gif-maker", name: "GIF Maker", description: "Make an animated GIF from a series of images, in the order you add them.", category: "images", alsoIn: ["media"], keywords: ["gif", "animation", "animated", "frames", "slideshow", "make gif"],
  accepts: { ...IMG, min: 2, max: 200 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "delay", label: "Time per frame (milliseconds)", default: 500, min: 20, max: 10000 }, { kind: "number", key: "maxWidth", label: "Width (px, 0 = first image's width)", default: 480, min: 0, max: 2000 },
    { kind: "number", key: "loops", label: "Repeats (0 = forever)", default: 0, min: 0, max: 100 },
  ],
  async run(input, o, ctx) {
    const fs = need(input, 2), frames: { bitmap: Bitmap; delayMs: number }[] = [];
    let size: [number, number] | null = null;
    for (const [i, f] of fs.entries()) {
      throwIfAborted(ctx);
      let b = await decodeImage(f);
      if (!size) {
        const mw = optN(o, "maxWidth"), s = mw > 0 ? mw / b.w : 1; size = [Math.max(1, Math.round(b.w * s)), Math.max(1, Math.round(b.h * s))];
        if (size[0] * size[1] * fs.length > MAX_GIF_PIXELS) throw new ToolError(`${fs.length} frames of ${size[0]} × ${size[1]} is too much to animate. Set a smaller width or use fewer images.`);
      }
      frames.push({ bitmap: containResize(b, size[0], size[1]), delayMs: clampN(optN(o, "delay") || 500, 20, 10000) });
      b = null as unknown as Bitmap;
      ctx.onProgress((i + 1) / fs.length, f.name);
    }
    const bytes = encodeGif(frames, { loop: Math.round(clampN(optN(o, "loops"), 0, 100)) });
    return { files: [{ name: "animation.gif", mime: "image/gif", bytes }], meta: { frames: frames.length, size: `${size![0]} × ${size![1]}`, file: formatBytes(bytes.length) } };
  },
});
export const gifFrameExtractor = defineTool({
  id: "gif-frame-extractor", name: "GIF Frame Extractor", description: "Split an animated GIF into one PNG per frame, in a ZIP.", category: "images", alsoIn: ["media"], keywords: ["gif", "frames", "extract", "split", "animation", "png", "sprite"],
  accepts: { mime: ["image/gif"], min: 1, max: 20 }, processing: "local",
  options: [{ kind: "number", key: "maxFrames", label: "Most frames to save", default: 500, min: 1, max: 2000 }],
  async run(input, o) {
    const fs = need(input), out: OutputFile[] = [], lines: string[] = [];
    for (const f of fs) {
      let g: ReturnType<typeof decodeGif>;
      try { g = decodeGif(f.bytes, 2000); } catch (e) { lines.push(`${f.name}: skipped. ${(e as Error).message}`); continue; }
      const n = Math.min(g.frames.length, Math.round(clampN(optN(o, "maxFrames") || 500, 1, 2000))), pad = String(n).length;
      for (let i = 0; i < n; i++) out.push(pngFile(`${safeStem(f.name)}/frame-${String(i + 1).padStart(Math.max(3, pad), "0")}.png`, g.frames[i]!.bitmap));
      lines.push(`${f.name}: ${g.frames.length} frames, ${g.width} × ${g.height}, ${g.frames.map((x) => x.delayMs).reduce((a, b) => a + b, 0) / 1000}s${n < g.frames.length ? ` (saved the first ${n})` : ""}`);
    }
    if (!out.length) throw new ToolError(lines.join("\n"));
    return { files: [{ name: "gif-frames.zip", mime: "application/zip", bytes: zipOutputs(out) }], text: lines.join("\n"), meta: { frames: out.length } };
  },
});

/* ------------------------------ icons ------------------------------ */

async function logoMaster(f: FileInput, paddingPct: number): Promise<Bitmap> {
  const b = await decodeImage(f, 1024), side = 1024, inner = Math.round(side * (1 - 2 * clampN(paddingPct, 0, 40) / 100));
  const out = makeBitmap(side, side);
  const s = Math.min(inner / b.w, inner / b.h), r = resize(b, Math.max(1, Math.round(b.w * s)), Math.max(1, Math.round(b.h * s)));
  composite(out, r, Math.round((side - r.w) / 2), Math.round((side - r.h) / 2));
  return out;
}
const shapeOpt: OptionField = { kind: "select", key: "shape", label: "Shape", default: "rounded", options: [{ value: "square", label: "Square" }, { value: "rounded", label: "Rounded square" }, { value: "circle", label: "Circle" }] };
async function letterMaster(o: Options, text: string, size = 512): Promise<{ master: Bitmap; svg: string }> {
  const shape = optS(o, "shape") as IconShape, bg = color(o, "letterBg", [29, 78, 216, 255]), fg = colorHex(color(o, "letterColor"));
  const m = letterIcon(size, { text, background: bg, color: fg, shape });
  m.texts[0]!.family = optS(o, "font") || "sans";
  return { master: renderTexts(m.bitmap, m.texts), svg: letterIconSvg({ text, background: colorHex(bg), color: fg, shape, font: optS(o, "font") }) };
}
const letterOpts: OptionField[] = [
  shapeOpt, { kind: "text", key: "letterBg", label: "Background colour", default: "#1d4ed8" }, { kind: "text", key: "letterColor", label: "Letter colour", default: "#ffffff" },
  { kind: "select", key: "font", label: "Font", default: "sans", options: FONT_OPTIONS },
];
const siteOpts: OptionField[] = [{ kind: "text", key: "appName", label: "Site or app name", default: "My Site" }, { kind: "text", key: "themeColor", label: "Theme colour", default: "#ffffff" }];

export const faviconGenerator = defineTool({
  id: "favicon-generator", name: "Favicon Generator", description: "Make favicon.ico, PNG favicons, Apple touch and web app icons from a logo or letter.", category: "images", alsoIn: ["developer", "design"],
  keywords: ["favicon", "ico", "apple touch icon", "pwa", "manifest", "site icon", "android chrome"], accepts: { ...IMG_SVG, text: true, min: 0, max: 1 }, processing: "local", needsBrowser: true,
  options: [{ kind: "number", key: "padding", label: "Space around the logo (%)", default: 8, min: 0, max: 40 }, ...siteOpts, { kind: "text", key: "flat", label: "Colour behind transparent areas on the Apple icon", default: "#ffffff" }, ...letterOpts],
  async run(input, o) {
    const f = input.files?.[0], letters = (input.text ?? "").trim();
    if (!f && !letters) throw new ToolError("Add a logo image, or type a letter or initials.");
    const master = f ? await logoMaster(f, optN(o, "padding")) : (await letterMaster(o, letters)).master;
    const set = faviconSet(master, { background: f ? color(o, "flat") : color(o, "letterBg"), name: optS(o, "appName") || "My Site", themeColor: colorHex(color(o, "themeColor")) });
    return { files: [{ name: "favicons.zip", mime: "application/zip", bytes: zipOutputs(set.files) }], text: `Put the files in your site's root folder, then add this to <head>:\n\n${set.html}`, meta: { files: set.files.length } };
  },
});
export const letterFavicon = defineTool({
  id: "letter-emoji-favicon", name: "Letter / Emoji Favicon", description: "Make a favicon from a letter, initials or an emoji on a coloured shape.", category: "design", alsoIn: ["images"],
  keywords: ["favicon", "letter", "emoji", "initials", "icon", "svg favicon", "avatar"], accepts: {}, processing: "local", needsBrowser: true,
  options: [{ kind: "text", key: "letters", label: "Letter, initials (up to 3) or emoji", default: "G" }, ...letterOpts, ...siteOpts],
  async run(_i, o) {
    const letters = optS(o, "letters"), { master, svg } = await letterMaster(o, letters);
    const set = faviconSet(master, { background: color(o, "letterBg"), name: optS(o, "appName") || "My Site", themeColor: colorHex(color(o, "themeColor")) });
    const files = [...set.files, { name: "favicon.svg", mime: "image/svg+xml", bytes: new TextEncoder().encode(svg) }];
    return { files: [{ name: "letter-favicon.zip", mime: "application/zip", bytes: zipOutputs(files) }], text: `<link rel="icon" href="/favicon.svg" type="image/svg+xml">\n${set.html}`, meta: { files: files.length } };
  },
});
export const imageToIco = defineTool({
  id: "image-to-ico", name: "Image to ICO", description: "Turn a PNG, JPG or SVG into a multi-size .ico icon file.", category: "images", alsoIn: ["design", "developer"], keywords: ["ico", "icon", "favicon", "windows icon", "png to ico", "svg to ico"],
  accepts: { ...IMG_SVG, max: 20 }, processing: "local", needsBrowser: true,
  options: [{ kind: "text", key: "sizes", label: "Sizes in pixels (up to 256), separated by commas", default: "16, 32, 48, 64, 128, 256" }],
  async run(input, o, ctx) {
    const sizes = parseSizes(optS(o, "sizes"));
    const r = await each(input, ctx, async (f, b) => {
      const sq = containResize(b, Math.max(b.w, b.h), Math.max(b.w, b.h));
      return { name: `${safeStem(f.name)}.ico`, mime: "image/x-icon", bytes: buildIco(sizes.map((s) => ({ size: s, png: encodePng(resize(sq, s, s)) }))) };
    });
    return finish(r, { zip: true }, "icons.zip", { sizes: sizes.join(", ") });
  },
});
export const appIconGenerator = defineTool({
  id: "app-icon-generator", name: "App Icon Generator", description: "Make every iOS and Android launcher icon size from one image, as a ZIP.", category: "images", alsoIn: ["developer"],
  keywords: ["app icon", "ios", "android", "launcher", "appiconset", "mipmap", "icon sizes", "xcode"], accepts: { ...IMG_SVG, max: 1 }, processing: "local", needsBrowser: true,
  options: [{ kind: "text", key: "iosBg", label: "iOS icon background (iOS icons can't be transparent)", default: "#ffffff" }],
  async run(input, o) {
    const f = need(input)[0]!, b = await decodeImage(f, 1024);
    if (Math.min(b.w, b.h) < 512) throw new ToolError(`${f.name} is only ${b.w} × ${b.h}. Use an image at least 512 × 512, ideally 1024 × 1024.`);
    const files = appIconFiles(b, { iosBackground: color(o, "iosBg") });
    return { files: [{ name: "app-icons.zip", mime: "application/zip", bytes: zipOutputs(files) }], meta: { icons: files.length - 1 }, text: [b.w !== b.h ? `Your image is ${b.w} × ${b.h}, so the icons use the square from its centre.` : "", Math.min(b.w, b.h) < 1024 ? "Your image is smaller than 1024 px, so the largest App Store icon is enlarged and may look soft." : ""].filter(Boolean).join("\n") || undefined };
  },
});

/* ------------------------------ background removal ------------------------------ */

export const removeSolidBg = defineTool({
  id: "remove-solid-background", name: "Remove Solid Background", description: "Make a plain background transparent by flooding in from the edges.", category: "images", keywords: ["remove background", "transparent", "solid", "flood fill", "cutout", "png", "magic wand"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "tolerance", label: "How different a colour can be and still go (0–100)", default: 12, min: 0, max: 100 },
    { kind: "text", key: "color", label: "Background colour (leave empty to detect it)", default: "" }, { kind: "boolean", key: "soften", label: "Soften the cut-out edge", default: true }, ZIP,
  ],
  async run(input, o, ctx) {
    const given = optS(o, "color").trim() ? color(o, "color") : undefined;
    const r = await each(input, ctx, async (f, b) => pngFile(`${safeStem(f.name)}-no-bg.png`, removeSolidBackground(b, { color: given, tolerance: (clampN(optN(o, "tolerance"), 0, 100) * 255) / 100, soften: optB(o, "soften") }).bitmap));
    return finish(r, o, "no-background.zip");
  },
});
export const removeWhiteBg = defineTool({
  id: "remove-white-background", name: "Remove White Background", description: "Turn white pixels transparent everywhere, including inside letters.", category: "images", keywords: ["white background", "transparent", "remove white", "logo", "png", "white to transparent"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [{ kind: "number", key: "tolerance", label: "How close to white counts as white (0–100)", default: 8, min: 0, max: 100 }, { kind: "number", key: "softness", label: "Edge softness (0–100)", default: 30, min: 0, max: 100 }, ZIP],
  async run(input, o, ctx) {
    const r = await each(input, ctx, async (f, b) => pngFile(`${safeStem(f.name)}-no-white.png`, removeWhite(b, (clampN(optN(o, "tolerance"), 0, 100) * 255) / 100, clampN(optN(o, "softness"), 0, 100) * 1.5 + 1)));
    return finish(r, o, "no-white.zip");
  },
});
export const signatureExtractor = defineTool({
  id: "signature-extractor", name: "Signature Extractor", description: "Lift a handwritten signature from a photo of paper into a transparent PNG.", category: "images", alsoIn: ["business"], keywords: ["signature", "sign", "handwriting", "transparent", "scan", "ink", "png"],
  accepts: { ...IMG, max: 20 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "text", key: "ink", label: "Ink colour", default: "#111111" }, { kind: "number", key: "sensitivity", label: "Sensitivity (higher keeps fainter strokes)", default: 50, min: 0, max: 100 },
    { kind: "boolean", key: "trim", label: "Trim to the signature", default: true }, ZIP,
  ],
  async run(input, o, ctx) {
    const r = await each(input, ctx, async (f, b) => pngFile(`${safeStem(f.name)}-signature.png`, extractSignature(b, { ink: color(o, "ink", [17, 17, 17, 255]), sensitivity: optN(o, "sensitivity"), trim: optB(o, "trim") })));
    return finish(r, o, "signatures.zip");
  },
});
export const greenScreenRemover = defineTool({
  id: "green-screen-remover", name: "Green Screen Remover", description: "Key out a green or blue screen and reduce colour spill on the edges.", category: "images", keywords: ["green screen", "chroma key", "blue screen", "remove background", "transparent", "spill"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "key", label: "Screen colour", default: "green", options: [{ value: "green", label: "Green" }, { value: "blue", label: "Blue" }] },
    { kind: "number", key: "tolerance", label: "Tolerance (0–100)", default: 50, min: 0, max: 100 }, { kind: "number", key: "softness", label: "Edge softness (0–100)", default: 30, min: 0, max: 100 },
    { kind: "number", key: "spill", label: "Spill removal (0–100)", default: 70, min: 0, max: 100 }, ZIP,
  ],
  async run(input, o, ctx) {
    const r = await each(input, ctx, async (f, b) => pngFile(`${safeStem(f.name)}-keyed.png`, chromaKey(b, { key: optS(o, "key") as "green", tolerance: optN(o, "tolerance"), softness: optN(o, "softness"), spill: optN(o, "spill") }).bitmap));
    return finish(r, o, "keyed.zip");
  },
});

/* ------------------------------ text on images ------------------------------ */

export function memeJobs(w: number, h: number, o: { top: string; bottom: string; upper: boolean; color: string; outline: string; family: string }, widthAt: (s: string, size: number) => number): TextJob[] {
  const jobs: TextJob[] = [], pad = Math.round(w * 0.03), maxW = w - pad * 2, maxH = h * 0.3, start = Math.round(w * 0.11);
  const fix = (s: string) => (o.upper ? s.toUpperCase() : s).trim();
  const place = (text: string, top: boolean) => {
    if (!text) return;
    const { size, lines } = fitText(text, maxW, maxH, start, widthAt, 1.1, 10), lh = size * 1.1;
    lines.forEach((line, i) => jobs.push({ text: line, x: w / 2, y: top ? pad + i * lh : h - pad - (lines.length - 1 - i) * lh, size, color: o.color, family: o.family, weight: o.family === "impact" ? "400" : "800", align: "center", baseline: top ? "top" : "alphabetic", strokeColor: o.outline, strokeWidth: Math.max(2, size * 0.14) }));
  };
  place(fix(o.top), true); place(fix(o.bottom), false);
  return jobs;
}
export const memeGenerator = defineTool({
  id: "meme-generator", name: "Meme Generator", description: "Add top and bottom text to a picture in classic meme style.", category: "images", alsoIn: ["social"], keywords: ["meme", "caption", "top text", "bottom text", "impact", "funny"],
  accepts: { ...IMG, max: 20 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "text", key: "top", label: "Top text", default: "" }, { kind: "text", key: "bottom", label: "Bottom text", default: "" }, { kind: "boolean", key: "upper", label: "ALL CAPS", default: true },
    { kind: "text", key: "color", label: "Text colour", default: "#ffffff" }, { kind: "text", key: "outline", label: "Outline colour", default: "#000000" }, { kind: "select", key: "font", label: "Font", default: "impact", options: FONT_OPTIONS }, ZIP,
  ],
  async run(input, o, ctx) {
    if (!optS(o, "top").trim() && !optS(o, "bottom").trim()) throw new ToolError("Type some top or bottom text first.");
    const fam = optS(o, "font") || "impact", measure = textMeasurer(fam, fam === "impact" ? "400" : "800");
    const r = await each(input, ctx, async (f, b) => pngFile(`${safeStem(f.name)}-meme.png`, renderTexts(b, memeJobs(b.w, b.h, { top: optS(o, "top"), bottom: optS(o, "bottom"), upper: optB(o, "upper"), color: textColor(o, "color"), outline: textColor(o, "outline", [0, 0, 0, 255]), family: fam }, measure))));
    return finish(r, o, "memes.zip");
  },
});
export function captionBar(b: Bitmap, lines: string[], o: { position: "above" | "below"; size: number; bg: RGBA; color: string; family: string; align: "left" | "center" }): { bitmap: Bitmap; texts: TextJob[] } {
  const pad = Math.round(o.size * 0.7), lh = Math.round(o.size * 1.3), barH = lines.length * lh + pad * 2, out = makeBitmap(b.w, b.h + barH, o.bg), top = o.position === "above";
  composite(out, b, 0, top ? barH : 0);
  const y0 = (top ? 0 : b.h) + pad;
  return { bitmap: out, texts: lines.map((text, i) => ({ text, x: o.align === "center" ? b.w / 2 : pad, y: y0 + i * lh, size: o.size, color: o.color, family: o.family, align: o.align, baseline: "top" as const })) };
}
export const addCaption = defineTool({
  id: "add-caption-to-image", name: "Add Caption to Image", description: "Add a caption bar with your text above or below a picture.", category: "images", alsoIn: ["social"], keywords: ["caption", "text bar", "subtitle", "label", "add text", "banner"],
  accepts: { ...IMG, max: 50 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "textarea", key: "text", label: "Caption", default: "" }, { kind: "select", key: "position", label: "Place the bar", default: "below", options: [{ value: "below", label: "Below the image" }, { value: "above", label: "Above the image" }] },
    { kind: "number", key: "size", label: "Text size (% of image width)", default: 4, min: 1, max: 20, step: 0.5 }, { kind: "text", key: "bg", label: "Bar colour", default: "#ffffff" }, { kind: "text", key: "color", label: "Text colour", default: "#111111" },
    { kind: "select", key: "align", label: "Text position", default: "center", options: [{ value: "center", label: "Centre" }, { value: "left", label: "Left" }] }, { kind: "select", key: "font", label: "Font", default: "sans", options: FONT_OPTIONS }, ZIP,
  ],
  async run(input, o, ctx) {
    const text = optS(o, "text").trim();
    if (!text) throw new ToolError("Type a caption first.");
    const fam = optS(o, "font") || "sans", measure = textMeasurer(fam);
    const r = await each(input, ctx, async (f, b) => {
      const size = Math.max(8, Math.round((b.w * clampN(optN(o, "size") || 4, 1, 20)) / 100)), lines = wrapLines(text, b.w - Math.round(size * 1.4), (s) => measure(s, size));
      const c = captionBar(b, lines, { position: optS(o, "position") as "below", size, bg: color(o, "bg"), color: textColor(o, "color", [17, 17, 17, 255]), family: fam, align: optS(o, "align") as "center" });
      return pngFile(`${safeStem(f.name)}-caption.png`, renderTexts(c.bitmap, c.texts));
    });
    return finish(r, o, "captioned.zip");
  },
});
export function textPlacement(w: number, h: number, pos: string, margin: number): { x: number; y: number; align: "left" | "center" | "right"; baseline: "top" | "middle" | "alphabetic" } {
  const [v, hz] = pos.split("-") as [string, string];
  return { x: hz === "left" ? margin : hz === "right" ? w - margin : w / 2, y: v === "top" ? margin : v === "bottom" ? h - margin : h / 2, align: hz === "left" ? "left" : hz === "right" ? "right" : "center", baseline: v === "top" ? "top" : v === "bottom" ? "alphabetic" : "middle" };
}
export const addTextToImage = defineTool({
  id: "add-text-to-image", name: "Add Text to Image", description: "Write text on a picture with a font, colour, outline and position.", category: "images", alsoIn: ["social"], keywords: ["text", "watermark", "write on image", "overlay", "font", "outline", "label"],
  accepts: { ...IMG, max: 50 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "textarea", key: "text", label: "Text", default: "" }, { kind: "select", key: "font", label: "Font", default: "sans", options: FONT_OPTIONS },
    { kind: "number", key: "size", label: "Text size (% of image width)", default: 6, min: 1, max: 40, step: 0.5 }, { kind: "boolean", key: "bold", label: "Bold", default: true },
    { kind: "text", key: "color", label: "Text colour", default: "#ffffff" }, { kind: "text", key: "outline", label: "Outline colour (empty for none)", default: "#000000" }, { kind: "number", key: "outlineWidth", label: "Outline thickness (% of text size)", default: 12, min: 0, max: 50 },
    { kind: "select", key: "position", label: "Position", default: "bottom-center", options: ["top", "middle", "bottom"].flatMap((v) => ["left", "center", "right"].map((h) => ({ value: `${v}-${h}`, label: `${v[0]!.toUpperCase()}${v.slice(1)} ${h}` }))) },
    { kind: "number", key: "margin", label: "Distance from the edge (% of width)", default: 3, min: 0, max: 30 }, ZIP,
  ],
  async run(input, o, ctx) {
    const text = optS(o, "text").trim();
    if (!text) throw new ToolError("Type the text to add first.");
    const fam = optS(o, "font") || "sans", weight = optB(o, "bold") ? "700" : "400", measure = textMeasurer(fam, weight);
    const r = await each(input, ctx, async (f, b) => {
      const size = Math.max(8, Math.round((b.w * clampN(optN(o, "size") || 6, 1, 40)) / 100)), margin = Math.round((b.w * clampN(optN(o, "margin"), 0, 30)) / 100), lines = wrapLines(text, b.w - margin * 2, (s) => measure(s, size)), lh = size * 1.2;
      const p = textPlacement(b.w, b.h, optS(o, "position"), margin), total = lines.length * lh;
      const y0 = p.baseline === "top" ? p.y : p.baseline === "middle" ? p.y - total / 2 : p.y - total;
      const jobs: TextJob[] = lines.map((line, i) => ({ text: line, x: p.x, y: y0 + i * lh, size, color: textColor(o, "color"), family: fam, weight, align: p.align, baseline: "top", ...(optS(o, "outline").trim() && optN(o, "outlineWidth") > 0 ? { strokeColor: textColor(o, "outline"), strokeWidth: (size * optN(o, "outlineWidth")) / 100 * 2 } : {}) }));
      return pngFile(`${safeStem(f.name)}-text.png`, renderTexts(b, jobs));
    });
    return finish(r, o, "text-on-images.zip");
  },
});

/* ------------------------------ ASCII, sprite, placeholder, base64 ------------------------------ */

export const imageToAsciiTool = defineTool({
  id: "image-to-ascii-art", name: "Image to ASCII Art", description: "Turn a picture into text characters, plain, block shades or coloured HTML.", category: "images", alsoIn: ["text"], keywords: ["ascii", "ascii art", "text art", "characters", "image to text", "unicode"],
  accepts: { ...IMG_SVG, max: 1 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "columns", label: "Characters per line", default: 100, min: 10, max: 300 },
    { kind: "select", key: "mode", label: "Style", default: "plain", options: [{ value: "plain", label: "Plain characters" }, { value: "blocks", label: "Unicode blocks" }, { value: "html", label: "Coloured HTML" }] },
    { kind: "boolean", key: "invert", label: "Light text on a dark page (turn on when pasting on a dark background)", default: false },
  ],
  async run(input, o) {
    const f = need(input)[0]!, b = await decodeImage(f), mode = optS(o, "mode") as "plain";
    const text = imageToAscii(b, { columns: optN(o, "columns"), mode, invert: optB(o, "invert"), background: optB(o, "invert") ? [0, 0, 0, 255] : [255, 255, 255, 255] });
    return { text, meta: { characters: text.length } };
  },
});
export const spriteSheet = defineTool({
  id: "sprite-sheet-generator", name: "Sprite Sheet Generator", description: "Pack icons or frames into one PNG with matching CSS and JSON.", category: "images", alsoIn: ["developer", "design"], keywords: ["sprite", "sprite sheet", "css sprite", "atlas", "icons", "texture atlas", "pack"],
  accepts: { ...IMG_SVG, min: 1, max: 500 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "layout", label: "Layout", default: "grid", options: [{ value: "grid", label: "Even grid (all cells the same size)" }, { value: "packed", label: "Packed rows (smallest sheet)" }] },
    { kind: "number", key: "columns", label: "Columns for the grid (0 = automatic)", default: 0, min: 0, max: 100 }, { kind: "number", key: "padding", label: "Space between sprites (px)", default: 2, min: 0, max: 50 },
    { kind: "text", key: "prefix", label: "CSS class prefix", default: "sp-" },
  ],
  async run(input, o, ctx) {
    const fs = need(input), bitmaps: Bitmap[] = [], names: string[] = [];
    for (const [i, f] of fs.entries()) { throwIfAborted(ctx); bitmaps.push(await decodeImage(f, 256)); names.push(safeStem(f.name)); ctx.onProgress((i + 1) / fs.length, f.name); }
    const sizes = bitmaps.map((b) => ({ w: b.w, h: b.h })), pack = packSprites(sizes, { mode: optS(o, "layout") as "grid", columns: optN(o, "columns"), padding: optN(o, "padding") });
    const sheet = makeBitmap(pack.width, pack.height);
    bitmaps.forEach((b, i) => composite(sheet, b, pack.positions[i]!.x, pack.positions[i]!.y));
    const typed = optS(o, "prefix").replace(/[^\w-]/g, ""), prefix = /^\d/.test(typed) ? `sp-${typed}` : typed || "sp-"; // a CSS class cannot start with a digit
    return { files: [pngFile("sprites.png", sheet), { name: "sprites.css", mime: "text/css", bytes: new TextEncoder().encode(spriteCss(names, pack.positions, sizes, "sprites.png", prefix)) }, { name: "sprites.json", mime: "application/json", bytes: new TextEncoder().encode(spriteJson(names, pack.positions, sizes, "sprites.png", pack.width, pack.height)) }], meta: { sprites: bitmaps.length, sheet: `${pack.width} × ${pack.height}` } };
  },
});
export const placeholderImage = defineTool({
  id: "placeholder-image-generator", name: "Placeholder Image Generator", description: "Make dummy images of any size as PNG, JPG, WebP or SVG.", category: "images", alsoIn: ["developer", "design"], keywords: ["placeholder", "dummy image", "mock image", "lorem picsum", "size", "svg placeholder", "test image"],
  accepts: {}, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "width", label: "Width (px)", default: 800, min: 1, max: 8000 }, { kind: "number", key: "height", label: "Height (px)", default: 600, min: 1, max: 8000 },
    { kind: "text", key: "label", label: "Text (empty shows the size)", default: "" }, { kind: "text", key: "bg", label: "Background colour", default: "#cbd5e1" }, { kind: "text", key: "color", label: "Text colour", default: "#475569" },
    { kind: "boolean", key: "cross", label: "Draw the crossed lines", default: false },
    { kind: "select", key: "format", label: "File type", default: "image/png", options: [...FORMATS, { value: "image/svg+xml", label: "SVG (tiny, sharp at any size)" }] },
  ],
  async run(_i, o) {
    const w = dim(o, "width", 800), h = dim(o, "height", 600), label = optS(o, "label").trim() || `${w} × ${h}`, fmt = optS(o, "format"), bg = textColor(o, "bg", [203, 213, 225, 255]), fg = colorHex(color(o, "color", [71, 85, 105, 255])), cross = optB(o, "cross");
    if (fmt === "image/svg+xml") { const svg = placeholderSvg(w, h, { background: bg, color: fg, text: label, cross }); return { text: svg, files: [{ name: `placeholder-${w}x${h}.svg`, mime: fmt, bytes: new TextEncoder().encode(svg) }], meta: { size: `${w} × ${h}` } }; }
    const m = placeholderBitmap(w, h, { background: color(o, "bg", [203, 213, 225, 255]), color: fg, text: label, cross });
    return { files: [await outFile(`placeholder-${w}x${h}`, renderTexts(m.bitmap, m.texts), fmt)], meta: { size: `${w} × ${h}` } };
  },
});
export const imageToBase64 = defineTool({
  id: "image-to-base64", name: "Image to Base64", description: "Turn images into data URIs for HTML and CSS.", category: "images", alsoIn: ["developer"], keywords: ["base64", "data uri", "inline image", "embed", "css background", "data url"],
  accepts: { mime: [...RASTER, "image/svg+xml", "image/x-icon"], min: 1, max: 50 }, processing: "local",
  options: [{ kind: "select", key: "as", label: "Output", default: "uri", options: [{ value: "uri", label: "Data URI" }, { value: "css", label: "CSS background-image" }, { value: "html", label: "HTML <img> tag" }, { value: "raw", label: "Base64 only" }] }],
  async run(input, o) {
    const fs = need(input), out: string[] = [];
    for (const f of fs) {
      const mime = f.type && f.type.startsWith("image/") ? f.type : isPng(f.bytes) ? "image/png" : isJpeg(f.bytes) ? "image/jpeg" : isSvgFile(f) ? "image/svg+xml" : isGif(f.bytes) ? "image/gif" : isWebp(f.bytes) ? "image/webp" : "image/png", uri = dataUri(f.bytes, mime), as = optS(o, "as");
      const body = as === "css" ? `background-image: url("${uri}");` : as === "html" ? `<img src="${uri}" alt="${esc(safeStem(f.name))}">` : as === "raw" ? uri.slice(uri.indexOf(",") + 1) : uri;
      out.push(fs.length > 1 ? `/* ${f.name} (${formatBytes(f.size)}) */\n${body}` : body);
    }
    return { text: out.join("\n\n"), meta: { images: fs.length, characters: out.join("").length } };
  },
});

/* ------------------------------ batch processor, PDF, SVG ------------------------------ */

export const batchImageProcessor = defineTool({
  id: "batch-image-processor", name: "Batch Image Processor", description: "Resize, convert and compress many images in one go, into a ZIP.", category: "images", alsoIn: ["files"], keywords: ["batch", "bulk", "resize", "convert", "compress", "many images", "zip", "optimize"],
  accepts: { ...IMG, max: 500 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "width", label: "Largest width (px, 0 = keep)", default: 1600, min: 0, max: 10000 }, { kind: "number", key: "height", label: "Largest height (px, 0 = keep)", default: 0, min: 0, max: 10000 },
    { kind: "select", key: "format", label: "Save as", default: "keep", options: [{ value: "keep", label: "Keep each file's type (JPG stays JPG, others PNG)" }, ...FORMATS] },
    { kind: "number", key: "quality", label: "Quality for JPG and WebP (1–100)", default: 80, min: 1, max: 100 },
  ],
  async run(input, o, ctx) {
    const mw = optN(o, "width"), mh = optN(o, "height");
    let before = 0, after = 0;
    const r = await each(input, ctx, async (f, b) => {
      const s = Math.min(mw > 0 ? mw / b.w : 1, mh > 0 ? mh / b.h : 1, 1), nb = s < 1 ? resize(b, b.w * s, b.h * s) : b, mime = optS(o, "format") === "keep" ? keepFormat(f) : optS(o, "format");
      const file = await outFile(safeStem(f.name), nb, mime, clampN(optN(o, "quality") || 80, 1, 100) / 100);
      const keep = nb === b && file.mime === f.type && file.bytes.length > f.size; // never make an unchanged-size file bigger
      before += f.size; after += keep ? f.size : file.bytes.length; return keep ? { ...file, bytes: f.bytes } : file;
    });
    return finish({ files: [{ name: "processed-images.zip", mime: "application/zip", bytes: zipOutputs(r.files) }], errors: r.errors }, { zip: false }, "", { before: formatBytes(before), after: formatBytes(after), images: r.files.length });
  },
});
const PAGES: Record<string, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };
export const imagesToPdf = defineTool({
  id: "images-to-pdf", name: "Images to PDF", description: "Combine images into one PDF, one image per page, in the order added.", category: "images", alsoIn: ["pdf"], keywords: ["images to pdf", "jpg to pdf", "png to pdf", "photos to pdf", "combine", "scan", "pdf"],
  accepts: { ...IMG, max: 300 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "page", label: "Page size", default: "fit", options: [{ value: "fit", label: "Same as each image" }, { value: "a4", label: "A4" }, { value: "letter", label: "US Letter" }] },
    { kind: "number", key: "margin", label: "Margin (points, 72 = 1 inch)", default: 0, min: 0, max: 200 },
  ],
  async run(input, o, ctx) {
    const fs = need(input), doc = await PDFDocument.create(), margin = clampN(optN(o, "margin"), 0, 200), errors: string[] = [];
    for (const [i, f] of fs.entries()) {
      throwIfAborted(ctx);
      try {
        // Phone photos are often stored sideways with an orientation tag, which PDF ignores.
        const turn = isJpeg(f.bytes) ? (readImageFacts(f.bytes).orientation ?? 1) : 1, mirrored = turn === 2 || turn === 4 || turn === 5 || turn === 7;
        const img = isPng(f.bytes) ? await doc.embedPng(f.bytes) : isJpeg(f.bytes) ? await doc.embedJpg(mirrored ? await encodeImage(await decodeImage(f), "image/jpeg", 0.95) : f.bytes) : await doc.embedPng(encodePng(await decodeImage(f)));
        const sideways = turn === 6 || turn === 8, iw = sideways ? img.height : img.width, ih = sideways ? img.width : img.height, fixed = PAGES[optS(o, "page")];
        let pw = iw * 0.75 + margin * 2, ph = ih * 0.75 + margin * 2;
        if (fixed) { [pw, ph] = iw > ih ? [fixed[1], fixed[0]] : fixed; }
        const s = Math.min((pw - margin * 2) / iw, (ph - margin * 2) / ih), w = iw * s, h = ih * s;
        const x = (pw - w) / 2, y = (ph - h) / 2;
        doc.addPage([pw, ph]).drawImage(img, turn === 6 ? { x, y: y + h, width: h, height: w, rotate: degrees(-90) } : turn === 8 ? { x: x + w, y, width: h, height: w, rotate: degrees(90) } : turn === 3 ? { x: x + w, y: y + h, width: w, height: h, rotate: degrees(180) } : { x, y, width: w, height: h });
      } catch (e) { if ((e as Error).name === "AbortError") throw e; errors.push(`${f.name}: ${e instanceof ToolError ? e.message : "could not be added (damaged or unsupported)."}`); }
      ctx.onProgress((i + 1) / fs.length, f.name);
    }
    if (!doc.getPageCount()) throw new ToolError(errors.join("\n") || "No page could be made.");
    const bytes = await doc.save();
    return { files: [{ name: "images.pdf", mime: "application/pdf", bytes }], text: errors.length ? `Some files were skipped:\n${errors.join("\n")}` : undefined, meta: { pages: doc.getPageCount(), size: formatBytes(bytes.length) } };
  },
});
export const svgToPng = defineTool({
  id: "svg-to-png", name: "SVG to PNG", description: "Draw an SVG as a PNG at any size, with a transparent or coloured background.", category: "images", alsoIn: ["design"], keywords: ["svg", "png", "rasterize", "convert", "vector", "export", "svg to image"],
  accepts: { mime: ["image/svg+xml"], text: true, min: 0, max: 50 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "width", label: "Width (px, 0 = the SVG's own size)", default: 0, min: 0, max: 10000 }, { kind: "number", key: "scale", label: "Scale (2 = double size)", default: 1, min: 0.1, max: 20, step: 0.1 },
    { kind: "text", key: "bg", label: "Background (transparent or a hex colour)", default: "transparent" }, ZIP,
  ],
  async run(input, o, ctx) {
    const items: { name: string; svg: string }[] = (input.files ?? []).map((f) => ({ name: safeStem(f.name), svg: new TextDecoder().decode(f.bytes) }));
    if (input.text?.trim()) items.push({ name: "image", svg: input.text });
    if (!items.length) throw new ToolError("Paste SVG code or add an SVG file first.");
    const files: OutputFile[] = [], errors: string[] = [];
    for (const [i, it] of items.entries()) {
      throwIfAborted(ctx);
      try {
        const [sw, sh] = svgSize(it.svg), s = optN(o, "width") > 0 ? optN(o, "width") / sw : clampN(optN(o, "scale") || 1, 0.1, 20), w = Math.max(1, Math.round(sw * s)), h = Math.max(1, Math.round(sh * s));
        if (w * h > 100_000_000) throw new ToolError("That would be larger than 100 megapixels. Pick a smaller size.");
        let b = await rasterizeSvg(it.svg, w, h); const bg = color(o, "bg", [0, 0, 0, 0]);
        if (bg[3] > 0) b = flatten(b, bg);
        files.push(pngFile(`${it.name}-${w}x${h}.png`, b));
      } catch (e) { if ((e as Error).name === "AbortError") throw e; errors.push(`${it.name}: ${(e as Error).message}`); }
      ctx.onProgress((i + 1) / items.length, it.name);
    }
    if (!files.length) throw new ToolError(errors.join("\n"));
    return finish({ files, errors }, o, "svg-to-png.zip");
  },
});

/* ------------------------------ backgrounds and textures ------------------------------ */

const sizeOpts: OptionField[] = [{ kind: "number", key: "width", label: "Width (px)", default: 1920, min: 16, max: 8000 }, { kind: "number", key: "height", label: "Height (px)", default: 1080, min: 16, max: 8000 }];
const seedOpt: OptionField = { kind: "number", key: "seed", label: "Variation (change the number for a new look)", default: 1, min: 0, max: 999999 };
const paletteOpts: OptionField[] = [
  { kind: "select", key: "palette", label: "Colours", default: "sunset", options: Object.entries(PALETTES).map(([value, p]) => ({ value, label: p.label })) },
  { kind: "text", key: "colors", label: "Or your own hex colours, separated by commas", default: "", placeholder: "#ff8800, #3344ff, #00ccaa" },
];
async function imageOut(name: string, b: Bitmap, o: Options): Promise<OutputFile> { return outFile(name, b, optS(o, "format") || "image/png", clampN(optN(o, "quality") || 92, 1, 100) / 100); }
const outFmt: OptionField[] = [formatOpt(), qualityOpt];
const wh = (o: Options): [number, number] => { const w = dim(o, "width", 1920), h = dim(o, "height", 1080); if (w * h > 40_000_000) throw new ToolError("Pick a size under 40 megapixels (for example 6000 × 6000)."); return [w, h]; };

export const meshGradientGen = defineTool({
  id: "mesh-gradient-generator", name: "Mesh Gradient Generator", description: "Soft multi-colour gradient images from your own colours or presets.", category: "design", alsoIn: ["images"], keywords: ["mesh gradient", "gradient", "wallpaper", "background", "blurry", "aurora", "colors"],
  accepts: {}, processing: "local",
  options: [...paletteOpts, ...sizeOpts, seedOpt, { kind: "number", key: "points", label: "Colour blobs (0 = one per colour)", default: 0, min: 0, max: 12 }, { kind: "number", key: "grain", label: "Grain (0–100)", default: 0, min: 0, max: 100 }, ...outFmt],
  async run(_i, o) {
    const [w, h] = wh(o), seed = Math.round(optN(o, "seed")), b = addGrain(meshGradient(w, h, { colors: parsePalette(optS(o, "colors"), optS(o, "palette")), seed, points: optN(o, "points") }), optN(o, "grain"), seed);
    return { files: [await imageOut(`mesh-gradient-${w}x${h}`, b, o)], meta: { size: `${w} × ${h}` } };
  },
});
const patternOpts = (): OptionField[] => [
  { kind: "select", key: "kind", label: "Pattern", default: "dots", options: PATTERN_KINDS.map((value) => ({ value, label: value[0]!.toUpperCase() + value.slice(1) })) },
  { kind: "number", key: "size", label: "Cell size (px)", default: 40, min: 4, max: 400 }, { kind: "number", key: "thickness", label: "Thickness (% of the cell)", default: 35, min: 1, max: 100 },
  { kind: "number", key: "angle", label: "Angle for stripes (degrees)", default: 45, min: 0, max: 180 },
];
export const patternGenerator = defineTool({
  id: "pattern-generator", name: "Pattern Generator", description: "Dots, grids, stripes, waves, checks and more as seamless-looking images.", category: "design", alsoIn: ["images"], keywords: ["pattern", "dots", "stripes", "grid", "waves", "checkerboard", "geometric", "texture", "background"],
  accepts: {}, processing: "local",
  options: [...patternOpts(), { kind: "text", key: "fg", label: "Pattern colour", default: "#1e293b" }, { kind: "text", key: "bg", label: "Background colour", default: "#f8fafc" }, ...sizeOpts, ...outFmt],
  async run(_i, o) {
    const [w, h] = wh(o), b = patternBitmap(w, h, { kind: optS(o, "kind") as PatternKind, size: optN(o, "size"), thickness: optN(o, "thickness"), angle: optN(o, "angle"), fg: color(o, "fg", [30, 41, 59, 255]), bg: color(o, "bg", [248, 250, 252, 255]) });
    return { files: [await imageOut(`pattern-${optS(o, "kind")}-${w}x${h}`, b, o)], meta: { size: `${w} × ${h}` } };
  },
});
export const noiseTextureGen = defineTool({
  id: "noise-texture-generator", name: "Noise Texture Generator", description: "Grainy noise textures as PNG, with adjustable grain size and colour.", category: "design", alsoIn: ["images"], keywords: ["noise", "grain", "texture", "film grain", "grainy", "static", "overlay"],
  accepts: {}, processing: "local",
  options: [
    ...sizeOpts.map((f) => ({ ...f, default: 1024 }) as OptionField), seedOpt, { kind: "number", key: "intensity", label: "Strength (0–100)", default: 25, min: 0, max: 100 }, { kind: "number", key: "grain", label: "Grain size (px)", default: 1, min: 1, max: 32 },
    { kind: "text", key: "base", label: "Base colour", default: "#808080" }, { kind: "boolean", key: "colored", label: "Coloured noise", default: false }, ...outFmt,
  ],
  async run(_i, o) {
    const [w, h] = wh(o), b = noiseTexture(w, h, { seed: Math.round(optN(o, "seed")), intensity: optN(o, "intensity"), grain: optN(o, "grain"), base: color(o, "base", [128, 128, 128, 255]), colored: optB(o, "colored") });
    return { files: [await imageOut(`noise-${w}x${h}`, b, o)], meta: { size: `${w} × ${h}` } };
  },
});
export const backgroundGenerator = defineTool({
  id: "background-generator", name: "Background Generator", description: "Wallpapers at any size: mesh, gradients, noise and patterns.", category: "design", alsoIn: ["images"], keywords: ["background", "wallpaper", "gradient", "mesh", "pattern", "noise", "desktop", "phone wallpaper"],
  accepts: {}, processing: "local",
  options: [
    { kind: "select", key: "style", label: "Style", default: "mesh", options: [{ value: "mesh", label: "Mesh gradient" }, { value: "linear", label: "Linear gradient" }, { value: "radial", label: "Radial gradient" }, { value: "noise", label: "Grainy colour" }, ...PATTERN_KINDS.map((value) => ({ value, label: `Pattern: ${value}` }))] },
    ...paletteOpts, ...sizeOpts, seedOpt, { kind: "number", key: "angle", label: "Gradient / stripe angle (degrees)", default: 135, min: 0, max: 360 }, { kind: "number", key: "size", label: "Pattern cell size (px)", default: 48, min: 4, max: 400 },
    { kind: "number", key: "grain", label: "Added grain (0–100)", default: 0, min: 0, max: 100 }, ...outFmt,
  ],
  async run(_i, o) {
    const [w, h] = wh(o), colors = parsePalette(optS(o, "colors"), optS(o, "palette")), style = optS(o, "style"), seed = Math.round(optN(o, "seed"));
    let b: Bitmap;
    if (style === "mesh") b = meshGradient(w, h, { colors, seed });
    else if (style === "linear") b = linearGradient(w, h, colors, optN(o, "angle"));
    else if (style === "radial") b = radialGradient(w, h, colors);
    else if (style === "noise") b = noiseTexture(w, h, { seed, intensity: 30, grain: 1, base: colors[0]!, colored: false });
    else b = patternBitmap(w, h, { kind: style as PatternKind, size: optN(o, "size"), thickness: 35, angle: optN(o, "angle"), fg: colors[colors.length > 1 ? 1 : 0]!, bg: colors[0]! });
    return { files: [await imageOut(`background-${style}-${w}x${h}`, addGrain(b, style === "noise" ? 0 : optN(o, "grain"), seed), o)], meta: { size: `${w} × ${h}` } };
  },
});

export const imagesBTools: ToolDefinition[] = [
  rotateFlipCropBatch, imageFlipper, batchRotate, batchCropRatio, addBorderFrameTool, roundedCorners, circleCropTool, stitchVertical, stitchHorizontal,
  browserMockupTool, macosFrame, windowsFrame, phoneMockupTool, laptopMockupTool,
  jpgToPng, pngToJpg, jpgToWebp, pngToWebp, webpToJpg, webpToPng, avifToJpg, avifToPng, bmpToPng, gifToPng,
  gifMaker, faviconGenerator, letterFavicon, imageToIco, appIconGenerator, removeSolidBg, removeWhiteBg, signatureExtractor, greenScreenRemover,
  memeGenerator, addCaption, addTextToImage, imageToAsciiTool, spriteSheet, placeholderImage, imageToBase64, batchImageProcessor, imagesToPdf, svgToPng,
  backgroundGenerator, meshGradientGen, patternGenerator, noiseTextureGen, gifFrameExtractor,
];
