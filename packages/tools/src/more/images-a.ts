import { ToolError, throwIfAborted, type FileInput, type OptionField, type Options, type OutputFile, type ToolDefinition } from "@flick/core";
import { zipOutputs } from "../files";
import { BACKDROPS } from "../image";
import { calcResize, centerCropRect, extractPalette, readImageFacts } from "../image-math";
import { defineTool, formatBytes, optB, optN, optS } from "../util";
import { EXT, FORMAT_OPTION, IMG, decode, draw, eachImage, need, outMime, pixelsOf, result, save, sizeNote, stem } from "./images-a-canvas";
import { describeDimensions, readDimensions, stripMetadata } from "./images-a-meta";
import {
  CB_TYPES, EFFECTS, LOOKS, MAX_SIDE, adjust, applyLook, blurRegion, boxBlur, colorize, combineLayout, diffPixels, duotone, edges, emboss, fitContain, gamma, gridCells, grain,
  halftone, hexesFromText, hueShift, invert, mixWith, parseColor, parseRegions, pixelate, posterize, redact, rgbHex, sepia, sharpen, simulateColorBlind, simulateHex,
  sketch, solarize, splitGrid, studioLayout, threshold, vignette, watermarkSpots, grayscale, type CbType, type Look, type Rgba,
} from "./images-a-pixels";

// ---- shared helpers --------------------------------------------------------
const num = (o: Options, k: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, optN(o, k)));
const safe = (n: string) => n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_");
const zipFile = (files: OutputFile[], name: string): OutputFile => ({ name, mime: "application/zip", bytes: zipOutputs(files) });
const ratioOptions = ["1:1", "4:3", "3:2", "16:9", "9:16", "4:5", "2:1"].map((v) => ({ value: v, label: v }));

/** Sizes and facts that need no decoding, in display orientation. */
function sizeOf(f: FileInput): { w: number; h: number } {
  const d = describeDimensions(readDimensions(f.bytes));
  return { w: d.w, h: d.h };
}

interface PixelSpec {
  id: string; name: string; description: string; keywords: string[]; suffix: string; alsoIn?: ToolDefinition["alsoIn"];
  options?: OptionField[]; apply: (d: Rgba, w: number, h: number, o: Options) => void;
}
/** One-effect-per-tool factory: decode, run a pure pixel function, save. */
function pixelTool(s: PixelSpec): ToolDefinition {
  return defineTool({
    id: s.id, name: s.name, description: s.description, category: "images", alsoIn: s.alsoIn, keywords: s.keywords,
    accepts: IMG, options: [...(s.options ?? []), FORMAT_OPTION], processing: "local", needsBrowser: true,
    async run(input, o, ctx) {
      const r = await eachImage(input, ctx, async (f, bmp) => {
        const { c, g, img } = pixelsOf(bmp);
        s.apply(img.data, c.width, c.height, o);
        g.putImageData(img, 0, 0);
        const mime = outMime(o, f);
        return { name: `${stem(safe(f.name))}-${s.suffix}.${EXT[mime]}`, mime, bytes: await save(c, mime) };
      });
      return result(r);
    },
  });
}
const fmtOpt = (def: string): OptionField => ({ ...(FORMAT_OPTION as Extract<OptionField, { kind: "select" }>), default: def });
const numOpt = (key: string, label: string, def: number, min: number, max: number, step?: number): OptionField => ({ kind: "number", key, label, default: def, min, max, step });

/** WebP where the browser can write it, otherwise PNG when something is transparent, else JPEG. */
async function webpOrJpeg(bmp: ImageBitmap, w: number, h: number, q: number): Promise<{ mime: string; bytes: Uint8Array }> {
  try { return { mime: "image/webp", bytes: await save(draw(bmp, w, h), "image/webp", q) }; }
  catch {
    const c = draw(bmp, w, h), px = c.getContext("2d")!.getImageData(0, 0, w, h).data;
    for (let i = 3; i < px.length; i += 4) if (px[i]! < 250) return { mime: "image/png", bytes: await save(c, "image/png") };
    return { mime: "image/jpeg", bytes: await save(draw(bmp, w, h, "#ffffff"), "image/jpeg", q) };
  }
}

// ---- photo editor ----------------------------------------------------------
export const photoEditor = defineTool({
  id: "photo-editor", name: "Photo Editor", category: "images",
  description: "Crop, adjust light and colour, add a film look and a text caption in one pass.", keywords: ["photo editor", "adjust", "brightness", "contrast", "saturation", "exposure", "crop", "filter", "caption"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "crop", label: "Crop to", default: "none", options: [{ value: "none", label: "No crop" }, ...ratioOptions] },
    numOpt("brightness", "Brightness (-100 to 100)", 0, -100, 100), numOpt("contrast", "Contrast (-100 to 100)", 0, -100, 100),
    numOpt("saturation", "Saturation (-100 to 100)", 0, -100, 100), numOpt("exposure", "Exposure (stops, -3 to 3)", 0, -3, 3, 0.1),
    { kind: "select", key: "look", label: "Film look", default: "none", options: [{ value: "none", label: "None" }, ...Object.entries(LOOKS).map(([value, label]) => ({ value, label }))] },
    { kind: "text", key: "text", label: "Text on the photo (optional)", default: "", placeholder: "Caption" },
    { kind: "select", key: "textPos", label: "Text position", default: "bottom", options: [{ value: "top", label: "Top" }, { value: "center", label: "Middle" }, { value: "bottom", label: "Bottom" }] },
    numOpt("textSize", "Text size (% of photo height)", 6, 1, 40), { kind: "text", key: "textColor", label: "Text colour", default: "#ffffff" },
    FORMAT_OPTION,
  ],
  async run(input, o, ctx) {
    const crop = optS(o, "crop"), look = optS(o, "look"), text = optS(o, "text").trim();
    const col = text ? rgbHex(...parseColor(optS(o, "textColor"))) : "#fff";
    const r = await eachImage(input, ctx, async (f, bmp) => {
      let rect = { x: 0, y: 0, w: bmp.width, h: bmp.height };
      if (crop !== "none") { const [a, b] = crop.split(":").map(Number); rect = centerCropRect(bmp.width, bmp.height, a!, b!); }
      const c = draw(bmp, rect.w, rect.h, undefined, rect.x, rect.y, rect.w, rect.h), g = c.getContext("2d", { willReadFrequently: true })!;
      const img = g.getImageData(0, 0, c.width, c.height);
      adjust(img.data, { brightness: optN(o, "brightness"), contrast: optN(o, "contrast"), saturation: optN(o, "saturation"), exposure: optN(o, "exposure") });
      if (look !== "none") applyLook(img.data, c.width, c.height, look as Look);
      g.putImageData(img, 0, 0);
      if (text) {
        const px = Math.max(8, Math.round((c.height * num(o, "textSize", 1, 40)) / 100)), pos = optS(o, "textPos");
        g.font = `600 ${px}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = col;
        g.shadowColor = "rgba(0,0,0,0.55)"; g.shadowBlur = px / 6;
        g.fillText(text, c.width / 2, pos === "top" ? px * 1.2 : pos === "center" ? c.height / 2 : c.height - px * 1.2, c.width * 0.94);
      }
      const mime = outMime(o, f);
      return { name: `${stem(safe(f.name))}-edited.${EXT[mime]}`, mime, bytes: await save(c, mime) };
    });
    return result(r);
  },
});

// ---- screenshot studio -----------------------------------------------------
export const screenshotStudio = defineTool({
  id: "screenshot-studio", name: "Screenshot Studio", category: "images", alsoIn: ["design"],
  description: "Frame a screenshot on a colour or gradient with padding, rounded corners and a shadow.", keywords: ["screenshot", "mockup", "frame", "backdrop", "gradient", "window", "shadow", "rounded"],
  accepts: { ...IMG, max: 30 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "background", label: "Background", default: "dusk", options: [...Object.entries(BACKDROPS).map(([value, b]) => ({ value, label: b.label })), { value: "custom", label: "My own colour (below)" }] },
    { kind: "text", key: "custom", label: "Own colour (HEX)", default: "#f6f4ef" },
    numOpt("padding", "Padding (px)", 96, 0, 600), numOpt("radius", "Corner roundness (px)", 24, 0, 400), numOpt("shadow", "Shadow size (px)", 40, 0, 200),
    { kind: "boolean", key: "bar", label: "Add a window title bar with dots", default: false },
    { kind: "select", key: "ratio", label: "Shape", default: "auto", options: [{ value: "auto", label: "Fit the screenshot" }, { value: "1:1", label: "1:1" }, { value: "16:9", label: "16:9" }, { value: "4:5", label: "4:5" }] },
    numOpt("scale", "Output scale (1 = original size)", 1, 0.1, 2, 0.1),
  ],
  async run(input, o, ctx) {
    const bgKey = optS(o, "background"), stops = bgKey === "custom" ? [rgbHex(...parseColor(optS(o, "custom")))] : (BACKDROPS[bgKey] ?? BACKDROPS.dusk!).stops;
    const sc = num(o, "scale", 0.1, 2) || 1, pad = optN(o, "padding") * sc, rad = optN(o, "radius") * sc, sh = optN(o, "shadow") * sc, bar = optB(o, "bar") ? Math.round(36 * sc) : 0;
    const r = await eachImage(input, ctx, async (f, bmp) => {
      const cw = Math.round(bmp.width * sc), ch = Math.round(bmp.height * sc), L = studioLayout(cw, ch, pad, bar, optS(o, "ratio"));
      const c = new OffscreenCanvas(L.W, L.H), g = c.getContext("2d")!;
      if (stops.length === 1) g.fillStyle = stops[0]!;
      else { const lg = g.createLinearGradient(0, 0, L.W, L.H); stops.forEach((s, i) => lg.addColorStop(i / (stops.length - 1), s)); g.fillStyle = lg; }
      g.fillRect(0, 0, L.W, L.H);
      const top = L.y - bar, rr = Math.min(rad, cw / 2, (ch + bar) / 2), shape = () => { g.beginPath(); g.roundRect(L.x, top, cw, ch + bar, rr); };
      if (sh > 0) { g.save(); g.shadowColor = "rgba(0,0,0,0.38)"; g.shadowBlur = sh; g.shadowOffsetY = sh / 3; g.fillStyle = "#000"; shape(); g.fill(); g.restore(); }
      g.save(); shape(); g.clip();
      if (bar) {
        g.fillStyle = "#ececef"; g.fillRect(L.x, top, cw, bar);
        ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(L.x + bar * (0.55 + i * 0.5), top + bar / 2, bar * 0.14, 0, Math.PI * 2); g.fill(); });
      }
      g.imageSmoothingQuality = "high"; g.drawImage(bmp, L.x, L.y, cw, ch); g.restore();
      return { name: `${stem(safe(f.name))}-studio.png`, mime: "image/png", bytes: await save(c, "image/png") };
    });
    return result(r);
  },
});

// ---- remove metadata (no decoding) ------------------------------------------
export const removeImageMetadata = defineTool({
  id: "remove-image-metadata", name: "Remove Metadata", category: "images", alsoIn: ["security"],
  description: "Strip EXIF, GPS and text notes from JPEG, PNG and WebP without re-encoding the picture.", keywords: ["exif", "gps", "metadata", "privacy", "strip", "remove", "location", "anonymize"],
  accepts: { mime: ["image/jpeg", "image/png", "image/webp"], min: 1, max: 100 }, processing: "local", options: [],
  async run(input, _o, ctx) {
    const fs = need(input), files: OutputFile[] = [], lines: string[] = [];
    let removedAny = 0;
    for (const [i, f] of fs.entries()) {
      throwIfAborted(ctx);
      try {
        const facts = readImageFacts(f.bytes), s = stripMetadata(f.bytes);
        const dot = f.name.lastIndexOf("."), ext = dot > 0 ? f.name.slice(dot) : `.${s.format === "JPEG" ? "jpg" : s.format.toLowerCase()}`;
        files.push({ name: `${stem(safe(f.name))}-clean${ext}`, mime: f.type || "application/octet-stream", bytes: s.bytes });
        const what = [...new Set(s.removed)];
        if (what.length) removedAny++;
        lines.push(`${f.name}: ${what.length ? `removed ${what.join(", ")} (${formatBytes(f.bytes.length - s.bytes.length)} smaller)` : "nothing to remove, already clean"}${facts.hasGps ? ". It had a GPS location." : ""}`);
        if (facts.orientation && facts.orientation > 1) lines.push(`  Note: this photo is stored rotated and uses an orientation tag, so it may show sideways in some apps now. Rotate it first if that matters.`);
      } catch (e) { lines.push(`${f.name}: skipped. ${(e as Error).message}`); }
      ctx.onProgress((i + 1) / fs.length, f.name);
    }
    if (!files.length) throw new ToolError(lines.join("\n"));
    return { files, text: lines.join("\n"), meta: { cleaned: removedAny, files: files.length } };
  },
});

// ---- web / batch tools -----------------------------------------------------
export const imageOptimizer = defineTool({
  id: "image-optimizer", name: "Image Optimizer", category: "images",
  description: "Smaller images for the web in one click (WebP where your browser can save it), with a width cap.", keywords: ["optimize", "webp", "web", "compress", "performance", "smaller", "pagespeed"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [numOpt("quality", "Quality (1–100)", 80, 1, 100), numOpt("maxWidth", "Largest width (px, 0 = keep)", 2560, 0, 20000)],
  async run(input, o, ctx) {
    let before = 0, after = 0;
    const r = await eachImage(input, ctx, async (f, bmp) => {
      const mw = optN(o, "maxWidth"), [w, h] = mw > 0 && bmp.width > mw ? calcResize(bmp.width, bmp.height, { mode: "fit", width: mw }) : [bmp.width, bmp.height];
      const out = await webpOrJpeg(bmp, w, h, num(o, "quality", 1, 100) / 100);
      const keep = w === bmp.width && out.bytes.length >= f.size && ["image/jpeg", "image/png", "image/webp"].includes(f.type), mime = keep ? f.type : out.mime; // never hand back a bigger file
      before += f.size; after += keep ? f.size : out.bytes.length;
      return { name: `${stem(safe(f.name))}-optimized.${EXT[mime]}`, mime, bytes: keep ? f.bytes : out.bytes };
    });
    return result(r, sizeNote(before, after));
  },
});

export const batchResize = defineTool({
  id: "batch-image-resize", name: "Batch Resize", category: "images",
  description: "Resize many images at once to the same width, height or percent, delivered as a ZIP.", keywords: ["batch", "resize", "bulk", "many images", "scale", "zip"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "mode", label: "Resize by", default: "fit", options: [{ value: "fit", label: "Fit inside width × height" }, { value: "percent", label: "Percent" }, { value: "exact", label: "Exact size (may stretch)" }] },
    numOpt("width", "Width (px)", 1280, 0, 20000), numOpt("height", "Height (px, 0 = automatic)", 0, 0, 20000), numOpt("percent", "Percent", 50, 1, 400),
    { kind: "boolean", key: "noUpscale", label: "Never enlarge (when fitting)", default: true }, FORMAT_OPTION,
  ],
  async run(input, o, ctx) {
    const r = await eachImage(input, ctx, async (f, bmp) => {
      const [w, h] = calcResize(bmp.width, bmp.height, { mode: optS(o, "mode") as "fit", width: optN(o, "width"), height: optN(o, "height"), percent: optN(o, "percent"), noUpscale: optS(o, "mode") === "fit" && optB(o, "noUpscale") });
      const mime = outMime(o, f);
      return { name: `${stem(safe(f.name))}-${w}x${h}.${EXT[mime]}`, mime, bytes: await save(draw(bmp, w, h), mime, 0.92) };
    });
    return { ...result({ ...r, files: [zipFile(r.files, "resized-images.zip")] }, { images: r.files.length }) };
  },
});

export const batchConverter = defineTool({
  id: "batch-image-converter", name: "Batch Converter", category: "images",
  description: "Convert many images to PNG, JPEG or WebP in one go, delivered as a ZIP.", keywords: ["batch", "convert", "bulk", "png", "jpeg", "webp", "format", "zip"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "format", label: "Convert to", default: "image/webp", options: [{ value: "image/webp", label: "WebP" }, { value: "image/jpeg", label: "JPEG" }, { value: "image/png", label: "PNG" }] },
    numOpt("quality", "Quality for JPEG/WebP (1–100)", 90, 1, 100), { kind: "text", key: "background", label: "Background for transparent areas (JPEG)", default: "#ffffff" },
  ],
  async run(input, o, ctx) {
    const mime = optS(o, "format"), bg = rgbHex(...parseColor(optS(o, "background") || "#fff"));
    const r = await eachImage(input, ctx, async (f, bmp) => ({ name: `${stem(safe(f.name))}.${EXT[mime]}`, mime, bytes: await save(draw(bmp, bmp.width, bmp.height, mime === "image/jpeg" ? bg : undefined), mime, num(o, "quality", 1, 100) / 100) }));
    return result({ ...r, files: [zipFile(r.files, "converted-images.zip")] }, { images: r.files.length });
  },
});

export const batchCompressor = defineTool({
  id: "batch-image-compressor", name: "Batch Compressor", category: "images",
  description: "Compress a whole set of images with one quality setting, delivered as a ZIP.", keywords: ["batch", "compress", "bulk", "reduce size", "optimize", "zip", "many"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    numOpt("quality", "Quality (1–100)", 75, 1, 100),
    { kind: "select", key: "format", label: "Output format", default: "webp", options: [{ value: "webp", label: "WebP (JPEG or PNG where WebP can't be saved)" }, { value: "jpeg", label: "JPEG" }] },
    numOpt("maxWidth", "Largest width (px, 0 = keep)", 0, 0, 20000),
  ],
  async run(input, o, ctx) {
    let before = 0, after = 0;
    const q = num(o, "quality", 1, 100) / 100;
    const r = await eachImage(input, ctx, async (f, bmp) => {
      const mw = optN(o, "maxWidth"), resized = mw > 0 && bmp.width > mw, [w, h] = resized ? calcResize(bmp.width, bmp.height, { mode: "fit", width: mw }) : [bmp.width, bmp.height];
      const out = optS(o, "format") === "jpeg" ? { mime: "image/jpeg", bytes: await save(draw(bmp, w, h, "#ffffff"), "image/jpeg", q) } : await webpOrJpeg(bmp, w, h, q);
      const keep = !resized && out.bytes.length >= f.size && f.type === out.mime; // never hand back a bigger file
      before += f.size; after += keep ? f.size : out.bytes.length;
      return { name: `${stem(safe(f.name))}-compressed.${EXT[out.mime]}`, mime: out.mime, bytes: keep ? f.bytes : out.bytes };
    });
    return result({ ...r, files: [zipFile(r.files, "compressed-images.zip")] }, sizeNote(before, after));
  },
});

// ---- regions ---------------------------------------------------------------
export const blurRedact = defineTool({
  id: "blur-redact-image", name: "Blur & Redact", category: "images", alsoIn: ["security"],
  description: "Cover rectangles with a solid box or a blur, given as pixels or percentages.", keywords: ["blur", "redact", "censor", "hide", "black box", "privacy", "face", "sensitive"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "textarea", key: "regions", label: "Areas to hide, one per line: left, top, width, height (px or %)", default: "10%, 10%, 40%, 20%", placeholder: "10%, 10%, 40%, 20%" },
    { kind: "select", key: "mode", label: "Hide with", default: "box", options: [{ value: "box", label: "Solid box (cannot be undone)" }, { value: "blur", label: "Blur (can sometimes be partly undone)" }] },
    { kind: "text", key: "color", label: "Box colour", default: "#000000" }, numOpt("radius", "Blur strength (1–100)", 20, 1, 100), FORMAT_OPTION,
  ],
  async run(input, o, ctx) {
    const col = parseColor(optS(o, "color") || "#000"), blur = optS(o, "mode") === "blur";
    const r = await eachImage(input, ctx, async (f, bmp) => {
      const { c, g, img } = pixelsOf(bmp), regions = parseRegions(optS(o, "regions"), c.width, c.height);
      for (const rect of regions) { if (blur) blurRegion(img.data, c.width, rect, num(o, "radius", 1, 100)); else redact(img.data, c.width, rect, col); }
      g.putImageData(img, 0, 0);
      const mime = outMime(o, f);
      return { name: `${stem(safe(f.name))}-redacted.${EXT[mime]}`, mime, bytes: await save(c, mime) };
    });
    return result(r, {}, blur ? "Blurred areas can sometimes be partly recovered. Use the solid box for anything truly secret." : "");
  },
});

export const pixelateRegion = defineTool({
  id: "pixelate-region", name: "Pixelate", category: "images", alsoIn: ["security"],
  description: "Pixelate chosen rectangles (or the whole image if you leave the areas empty).", keywords: ["pixelate", "mosaic", "censor", "hide", "region", "blur", "privacy"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "textarea", key: "regions", label: "Areas, one per line: left, top, width, height (px or %). Empty = whole image", default: "25%, 25%, 50%, 50%" },
    numOpt("block", "Block size (px)", 16, 2, 400), FORMAT_OPTION,
  ],
  async run(input, o, ctx) {
    const r = await eachImage(input, ctx, async (f, bmp) => {
      const { c, g, img } = pixelsOf(bmp);
      for (const rect of parseRegions(optS(o, "regions"), c.width, c.height, true)) pixelate(img.data, c.width, c.height, num(o, "block", 2, 400), rect);
      g.putImageData(img, 0, 0);
      const mime = outMime(o, f);
      return { name: `${stem(safe(f.name))}-pixelated.${EXT[mime]}`, mime, bytes: await save(c, mime) };
    });
    return result(r);
  },
});

// ---- layout tools ----------------------------------------------------------
export const imageSplitter = defineTool({
  id: "image-splitter", name: "Image Splitter", category: "images", alsoIn: ["social"],
  description: "Cut an image into a grid of equal tiles, delivered as a ZIP.", keywords: ["split", "grid", "tiles", "slice", "carousel", "puzzle", "cut"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [numOpt("cols", "Columns", 3, 1, 20), numOpt("rows", "Rows", 3, 1, 20), fmtOpt("image/png")],
  async run(input, o, ctx) {
    const rows = Math.round(optN(o, "rows")), cols = Math.round(optN(o, "cols"));
    const r = await eachImage(input, ctx, async (f, bmp) => {
      const mime = outMime(o, f), out: OutputFile[] = [];
      for (const [i, t] of splitGrid(bmp.width, bmp.height, rows, cols).entries()) {
        out.push({ name: `${stem(safe(f.name))}-r${Math.floor(i / cols) + 1}c${(i % cols) + 1}.${EXT[mime]}`, mime, bytes: await save(draw(bmp, t.w, t.h, undefined, t.x, t.y, t.w, t.h), mime, 0.95) });
      }
      return out;
    });
    return result({ ...r, files: [zipFile(r.files, `${r.files.length === rows * cols && (input.files?.length ?? 0) === 1 ? stem(safe(input.files![0]!.name)) : "image"}-tiles.zip`)] }, { tiles: r.files.length });
  },
});

export const imageCombiner = defineTool({
  id: "image-combiner", name: "Image Combiner", category: "images",
  description: "Join images side by side or stacked into one picture.", keywords: ["combine", "join", "merge", "stitch", "side by side", "stack", "collage", "before after"],
  accepts: { ...IMG, min: 2, max: 30 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "direction", label: "Arrange", default: "horizontal", options: [{ value: "horizontal", label: "Side by side" }, { value: "vertical", label: "Stacked" }] },
    numOpt("gap", "Gap between images (px)", 0, 0, 500), numOpt("padding", "Border around (px)", 0, 0, 500), { kind: "text", key: "background", label: "Background colour", default: "#ffffff" }, fmtOpt("image/png"),
  ],
  async run(input, o, ctx) {
    const fs = need(input, 2), L = combineLayout(fs.map((f) => { try { return sizeOf(f); } catch (e) { throw new ToolError(`${f.name}: ${(e as Error).message}`); } }), optS(o, "direction") as "horizontal", num(o, "gap", 0, 500), num(o, "padding", 0, 500));
    const c = new OffscreenCanvas(L.W, L.H), g = c.getContext("2d")!;
    g.fillStyle = rgbHex(...parseColor(optS(o, "background") || "#fff")); g.fillRect(0, 0, L.W, L.H); g.imageSmoothingQuality = "high";
    for (const [i, f] of fs.entries()) {
      throwIfAborted(ctx);
      const bmp = await decode(f), t = L.items[i]!;
      try { g.drawImage(bmp, t.x, t.y, t.w, t.h); } finally { bmp.close(); }
      ctx.onProgress((i + 1) / fs.length, f.name);
    }
    const mime = optS(o, "format") === "auto" ? "image/png" : optS(o, "format");
    return { files: [{ name: `combined.${EXT[mime]}`, mime, bytes: await save(c, mime) }], meta: { width: L.W, height: L.H, images: fs.length } };
  },
});

export const contactSheet = defineTool({
  id: "contact-sheet", name: "Contact Sheet", category: "images", alsoIn: ["files"],
  description: "Lay many images out in a grid of thumbnails, with file names underneath.", keywords: ["contact sheet", "thumbnails", "grid", "overview", "index", "proof", "catalog"],
  accepts: { ...IMG, max: 100 }, processing: "local", needsBrowser: true,
  options: [
    numOpt("cols", "Columns", 4, 1, 12), numOpt("size", "Thumbnail size (px)", 240, 60, 800), numOpt("gap", "Gap (px)", 16, 0, 100),
    { kind: "boolean", key: "captions", label: "Show file names", default: true }, { kind: "text", key: "background", label: "Background colour", default: "#ffffff" },
  ],
  async run(input, o, ctx) {
    const fs = need(input), size = Math.round(num(o, "size", 60, 800)), cap = optB(o, "captions") ? 30 : 0;
    const L = gridCells(fs.length, Math.round(num(o, "cols", 1, 12)), size, size, Math.round(num(o, "gap", 0, 100)), cap);
    if (L.W * L.H > 100_000_000 || Math.max(L.W, L.H) > MAX_SIDE) throw new ToolError("That sheet would be too large. Use fewer columns or smaller thumbnails.");
    const bg = rgbHex(...parseColor(optS(o, "background") || "#fff")), [r, gg, b] = parseColor(bg), dark = (r * 299 + gg * 587 + b * 114) / 1000 < 140;
    if (typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't process images here. Try a recent Chrome, Edge, Firefox or Safari.");
    const c = new OffscreenCanvas(L.W, L.H), g = c.getContext("2d")!;
    g.fillStyle = bg; g.fillRect(0, 0, L.W, L.H); g.imageSmoothingQuality = "high";
    g.font = "13px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    let bad = 0;
    for (const [i, f] of fs.entries()) {
      throwIfAborted(ctx);
      const cell = L.cells[i]!;
      try {
        const bmp = await decode(f);
        try { const t = fitContain(bmp.width, bmp.height, cell.w, cell.h); g.drawImage(bmp, cell.x + t.x, cell.y + t.y, t.w, t.h); } finally { bmp.close(); }
      } catch (e) { if ((e as Error).name === "AbortError") throw e; bad++; g.fillStyle = dark ? "#444" : "#e3e3e3"; g.fillRect(cell.x, cell.y, cell.w, cell.h); }
      if (cap) {
        let label = f.name;
        const chars = Array.from(f.name); // whole characters, so emoji are never cut in half
        while (chars.length > 1 && g.measureText(label).width > size) { chars.pop(); label = chars.join("") + "…"; }
        g.fillStyle = dark ? "#e8e8e8" : "#333"; g.fillText(label, cell.x + size / 2, cell.y + size + cap / 2);
      }
      ctx.onProgress((i + 1) / fs.length, f.name);
    }
    if (bad === fs.length) throw new ToolError("None of these files could be read as images.");
    return { files: [{ name: "contact-sheet.png", mime: "image/png", bytes: await save(c, "image/png") }], text: bad ? `${bad} image${bad > 1 ? "s" : ""} could not be read and show as grey boxes.` : undefined, meta: { images: fs.length, width: L.W, height: L.H } };
  },
});

// ---- colours ---------------------------------------------------------------
async function paletteOf(f: FileInput, count: number) {
  const bmp = await decode(f);
  try {
    const s = Math.min(1, 200 / Math.max(bmp.width, bmp.height)), c = draw(bmp, Math.max(1, Math.round(bmp.width * s)), Math.max(1, Math.round(bmp.height * s)));
    return extractPalette(c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data, count);
  } finally { bmp.close(); }
}
export function paletteToCss(hexes: string[], prefix: string, fmt: "css" | "scss" | "json"): string {
  const p = prefix.trim().replace(/[^a-z0-9_-]/gi, "") || "color";
  if (fmt === "json") return JSON.stringify(Object.fromEntries(hexes.map((h, i) => [`${p}-${i + 1}`, h])), null, 2);
  if (fmt === "scss") return hexes.map((h, i) => `$${p}-${i + 1}: ${h};`).join("\n");
  return `:root {\n${hexes.map((h, i) => `  --${p}-${i + 1}: ${h};`).join("\n")}\n}`;
}
export const imageColorExtractor = defineTool({
  id: "image-color-extractor", name: "Color Extractor", category: "images", alsoIn: ["design"],
  description: "List the dominant colours of one or more images as HEX codes.", keywords: ["dominant colors", "extract colors", "hex", "swatches", "image colors"],
  accepts: { ...IMG, max: 10 }, processing: "local", needsBrowser: true,
  options: [numOpt("count", "Colours per image", 5, 2, 16), { kind: "boolean", key: "share", label: "Show how much of the image each covers", default: false }],
  async run(input, o) {
    const fs = need(input), blocks: string[] = [];
    let first: string[] = [];
    for (const f of fs) {
      const pal = await paletteOf(f, Math.round(num(o, "count", 2, 16)));
      if (!first.length) first = pal.map((p) => p.hex);
      const body = pal.map((p) => (optB(o, "share") ? `${p.hex}  ${Math.round(p.share * 100)}%` : p.hex)).join("\n");
      blocks.push(fs.length > 1 ? `${f.name}\n${body}` : body);
    }
    return { text: blocks.join("\n\n"), meta: { swatches: first.join(","), colours: first.length } };
  },
});
export const paletteFromImage = defineTool({
  id: "palette-from-image", name: "Palette from Image", category: "images", alsoIn: ["design"],
  description: "Turn a photo into ready-to-paste CSS custom properties, SCSS variables or JSON.", keywords: ["palette", "css variables", "custom properties", "scss", "design tokens", "theme", "colors from photo"],
  accepts: { ...IMG, max: 1 }, processing: "local", needsBrowser: true,
  options: [
    numOpt("count", "Colours", 6, 2, 16), { kind: "select", key: "fmt", label: "Output as", default: "css", options: [{ value: "css", label: "CSS custom properties" }, { value: "scss", label: "SCSS variables" }, { value: "json", label: "JSON" }] },
    { kind: "text", key: "prefix", label: "Name prefix", default: "color" },
  ],
  async run(input, o) {
    const pal = await paletteOf(need(input)[0]!, Math.round(num(o, "count", 2, 16))), hexes = pal.map((p) => p.hex);
    return { text: paletteToCss(hexes, optS(o, "prefix"), optS(o, "fmt") as "css"), meta: { swatches: hexes.join(","), colours: hexes.length } };
  },
});

export const imageDimensions = defineTool({
  id: "image-dimensions", name: "Image Dimensions", category: "images",
  description: "Width, height, aspect ratio and megapixels read straight from the file header.", keywords: ["dimensions", "size", "width", "height", "aspect ratio", "megapixels", "resolution"],
  accepts: { ...IMG, max: 200 }, processing: "local", options: [],
  async run(input) {
    const fs = need(input), lines: string[] = [];
    let ok = 0;
    for (const f of fs) {
      try {
        const d = readDimensions(f.bytes), x = describeDimensions(d);
        lines.push(`${f.name}\n  ${x.w} × ${x.h} px   ratio ${x.ratio} (${x.decimal})   ${x.megapixels} MP   ${d.format}   ${formatBytes(f.size)}${x.swapped ? "   (shown rotated, as the photo's orientation tag says)" : ""}`);
        ok++;
      } catch (e) { lines.push(`${f.name}\n  ${(e as Error).message}`); }
    }
    if (!ok) throw new ToolError(lines.join("\n"));
    return { text: lines.join("\n\n"), meta: { images: ok } };
  },
});

export const imageCompare = defineTool({
  id: "image-compare", name: "Image Compare", category: "images",
  description: "Show what changed between two images as a red-marked difference picture.", keywords: ["compare", "diff", "difference", "changed", "visual regression", "before after", "screenshot diff"],
  accepts: { ...IMG, min: 2, max: 2 }, processing: "local", needsBrowser: true,
  options: [numOpt("tolerance", "Ignore small differences (0–255)", 8, 0, 255)],
  async run(input, o) {
    const [fa, fb] = need(input, 2) as [FileInput, FileInput], a = await decode(fa), b = await decode(fb);
    try {
      const A = draw(a, a.width, a.height), B = draw(b, a.width, a.height);
      const pa = A.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, a.width, a.height), pb = B.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, a.width, a.height);
      const d = diffPixels(pa.data, pb.data, num(o, "tolerance", 0, 255));
      const out = new OffscreenCanvas(a.width, a.height);
      out.getContext("2d")!.putImageData(new ImageData(d.out as Uint8ClampedArray<ArrayBuffer>, a.width, a.height), 0, 0);
      const same = a.width === b.width && a.height === b.height;
      const text = `${d.percent.toFixed(2)}% of pixels changed (${d.changed.toLocaleString("en-US")} of ${(a.width * a.height).toLocaleString("en-US")}).` + (same ? "" : `\nThe images differ in size (${a.width} × ${a.height} and ${b.width} × ${b.height}), so the second was stretched to match the first.`);
      return { files: [{ name: "difference.png", mime: "image/png", bytes: await save(out, "image/png") }], text, meta: { changed: `${d.percent.toFixed(2)}%` } };
    } finally { a.close(); b.close(); }
  },
});

// ---- watermark -------------------------------------------------------------
export const imageWatermark = defineTool({
  id: "image-watermark", name: "Image Watermark", category: "images",
  description: "Stamp text across one or many images, tiled, centred or in a corner.", keywords: ["watermark", "stamp", "copyright", "text overlay", "protect", "brand", "batch"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "text", key: "text", label: "Watermark text", default: "© Your name" },
    { kind: "select", key: "layout", label: "Placement", default: "tiled", options: [{ value: "tiled", label: "Repeated across the image" }, { value: "center", label: "Centre" }, { value: "corner", label: "Bottom right corner" }] },
    numOpt("size", "Text size (% of image width)", 5, 1, 30, 0.5), numOpt("opacity", "Opacity (%)", 35, 5, 100), numOpt("angle", "Tilt (degrees)", -30, -90, 90), { kind: "text", key: "color", label: "Text colour", default: "#ffffff" }, FORMAT_OPTION,
  ],
  async run(input, o, ctx) {
    const text = optS(o, "text").trim();
    if (!text) throw new ToolError("Type the watermark text first.");
    const col = rgbHex(...parseColor(optS(o, "color") || "#fff")), layout = optS(o, "layout") as "tiled" | "center" | "corner", angle = layout === "corner" ? 0 : (optN(o, "angle") * Math.PI) / 180;
    const r = await eachImage(input, ctx, async (f, bmp) => {
      const c = draw(bmp, bmp.width, bmp.height), g = c.getContext("2d")!, px = Math.max(10, Math.round((bmp.width * num(o, "size", 1, 30)) / 100));
      g.font = `700 ${px}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = col; g.globalAlpha = num(o, "opacity", 5, 100) / 100;
      g.shadowColor = "rgba(0,0,0,0.5)"; g.shadowBlur = px / 8;
      const room = bmp.width - px * 1.2;
      if (layout === "corner") { g.textAlign = "right"; g.fillText(text, bmp.width - px * 0.6, bmp.height - px * 1.2, room); }
      else for (const s of watermarkSpots(bmp.width, bmp.height, px, layout, g.measureText(text).width)) { g.save(); g.translate(s.x, s.y); g.rotate(angle); g.fillText(text, 0, 0, layout === "center" ? room : undefined); g.restore(); }
      const mime = outMime(o, f);
      return { name: `${stem(safe(f.name))}-watermarked.${EXT[mime]}`, mime, bytes: await save(c, mime) };
    });
    return result(r);
  },
});

// ---- looks and effects -----------------------------------------------------
export const imageFilters = pixelTool({
  id: "image-film-filters", name: "Image Filters", suffix: "filter", description: "Film looks for photos: Noir, Warm, Matte, Fade and Cool.", keywords: ["filter", "film", "noir", "warm", "matte", "fade", "cool", "instagram", "preset"],
  options: [
    { kind: "select", key: "look", label: "Look", default: "matte", options: Object.entries(LOOKS).map(([value, label]) => ({ value, label })) },
    numOpt("strength", "Strength (%)", 100, 0, 100),
  ],
  apply(d, w, h, o) { const orig = d.slice(); applyLook(d, w, h, optS(o, "look") as Look); mixWith(d, orig, num(o, "strength", 0, 100) / 100); },
});
export const imageEffects = pixelTool({
  id: "image-effects", name: "Image Effects", suffix: "effect", description: "Many effects in one tool: duotone, halftone, sketch, emboss, edges, posterize and more.", keywords: ["effects", "duotone", "halftone", "sketch", "emboss", "edges", "posterize", "pixelate", "artistic"],
  options: [
    { kind: "select", key: "effect", label: "Effect", default: "duotone", options: Object.entries(EFFECTS).map(([value, e]) => ({ value, label: e.label })) },
    numOpt("amount", "Amount (1–100, used by effects that have a strength)", 50, 1, 100),
    { kind: "text", key: "c1", label: "Colour 1 (shadows, or the tint)", default: "#1b1b3a" }, { kind: "text", key: "c2", label: "Colour 2 (highlights, duotone only)", default: "#f4c58a" },
  ],
  apply(d, w, h, o) {
    const e = EFFECTS[optS(o, "effect")];
    if (!e) throw new ToolError("Choose an effect.");
    e.apply(d, w, h, { amount: num(o, "amount", 1, 100), c1: parseColor(optS(o, "c1")), c2: parseColor(optS(o, "c2")) });
  },
});
export const grayscaleImage = pixelTool({ id: "grayscale-image", name: "Grayscale Image", suffix: "gray", description: "Turn a colour image into black and white.", keywords: ["grayscale", "greyscale", "black and white", "monochrome", "desaturate"], apply: (d) => grayscale(d) });
export const sepiaFilter = pixelTool({ id: "sepia-filter", name: "Sepia Filter", suffix: "sepia", description: "Give an image warm, old-photo brown tones.", keywords: ["sepia", "vintage", "old photo", "retro", "brown", "antique"], apply: (d) => sepia(d) });
export const invertColors = pixelTool({ id: "invert-colors", name: "Invert Colors", suffix: "inverted", description: "Flip every colour to make a photographic negative.", keywords: ["invert", "negative", "reverse colors", "inverse", "dark mode"], apply: (d) => invert(d) });
export const duotoneEffect = pixelTool({
  id: "duotone-effect", name: "Duotone Effect", suffix: "duotone", description: "Map the shadows and highlights of an image to two colours.", keywords: ["duotone", "two color", "gradient map", "spotify", "tint", "two tone"],
  options: [{ kind: "text", key: "dark", label: "Shadow colour", default: "#1b1b3a" }, { kind: "text", key: "light", label: "Highlight colour", default: "#f4c58a" }],
  apply: (d, _w, _h, o) => duotone(d, parseColor(optS(o, "dark")), parseColor(optS(o, "light"))),
});
export const posterizeImage = pixelTool({ id: "posterize-image", name: "Posterize Image", suffix: "poster", description: "Reduce an image to a few flat tone levels per colour.", keywords: ["posterize", "levels", "flat colors", "reduce colors", "poster", "banding"], options: [numOpt("levels", "Levels per colour (2–16)", 4, 2, 16)], apply: (d, _w, _h, o) => posterize(d, num(o, "levels", 2, 16)) });
export const bwThreshold = pixelTool({ id: "image-threshold-bw", name: "Black & White Threshold", suffix: "bw", description: "Make every pixel pure black or white at a cutoff you choose.", keywords: ["threshold", "black and white", "binarize", "monochrome", "scan", "1-bit", "cutoff"], options: [numOpt("cutoff", "Cutoff (0–255, higher = more black)", 128, 0, 255)], apply: (d, _w, _h, o) => threshold(d, num(o, "cutoff", 0, 255)) });
export const embossEffect = pixelTool({ id: "emboss-effect", name: "Emboss Effect", suffix: "emboss", description: "Turn an image into a raised grey relief.", keywords: ["emboss", "relief", "3d", "raised", "stone", "engrave"], apply: (d, w, h) => emboss(d, w, h) });
export const edgeDetection = pixelTool({ id: "edge-detection", name: "Edge Detection", suffix: "edges", description: "Trace outlines with a Sobel filter, bright lines on black.", keywords: ["edge detection", "sobel", "outline", "contour", "lines", "trace"], options: [numOpt("gain", "Sensitivity (0.1–10)", 1.5, 0.1, 10, 0.1)], apply: (d, w, h, o) => edges(d, w, h, num(o, "gain", 0.1, 10)) });
export const pencilSketch = pixelTool({ id: "photo-to-pencil-sketch", name: "Photo to Pencil Sketch", suffix: "sketch", description: "Make a photo look like a graphite pencil drawing.", keywords: ["pencil", "sketch", "drawing", "pencil sketch", "line art"], options: [numOpt("softness", "Line softness (1–30)", 6, 1, 30)], apply: (d, w, h, o) => sketch(d, w, h, num(o, "softness", 1, 30)) });
export const halftoneGenerator = pixelTool({
  id: "halftone-generator", name: "Halftone Generator", suffix: "halftone", description: "Comic-book dot screen from any image, in black ink or colour.", keywords: ["halftone", "dots", "comic", "pop art", "newspaper", "screen print"],
  options: [numOpt("size", "Dot grid size (px)", 8, 3, 60), { kind: "boolean", key: "color", label: "Coloured dots", default: false }],
  apply: (d, w, h, o) => halftone(d, w, h, num(o, "size", 3, 60), optB(o, "color")),
});
export const pixelateImage = pixelTool({ id: "pixelate-image", name: "Pixelate Image", suffix: "pixel", description: "Blocky pixel-art look for the whole image.", keywords: ["pixelate", "pixel art", "8-bit", "retro", "mosaic", "blocky"], options: [numOpt("block", "Block size (px)", 12, 2, 400)], apply: (d, w, h, o) => pixelate(d, w, h, num(o, "block", 2, 400)) });
export const colorizeImage = pixelTool({
  id: "colorize-image", name: "Colorize Image", suffix: "tinted", description: "Tint an image with one colour, keeping its light and dark.", keywords: ["colorize", "tint", "color overlay", "monochrome color", "wash", "recolor"],
  options: [{ kind: "text", key: "color", label: "Tint colour", default: "#e07a5f" }, numOpt("strength", "Strength (%)", 80, 0, 100)],
  apply: (d, _w, _h, o) => colorize(d, parseColor(optS(o, "color")), num(o, "strength", 0, 100) / 100),
});
export const vignetteImage = pixelTool({ id: "image-vignette", name: "Vignette", suffix: "vignette", description: "Darken the edges of a photo to pull the eye to the centre.", keywords: ["vignette", "dark edges", "corners", "focus", "photo effect"], options: [numOpt("strength", "Strength (%)", 50, 0, 100)], apply: (d, w, h, o) => vignette(d, w, h, num(o, "strength", 0, 100) / 100) });
export const filmGrain = pixelTool({ id: "film-grain", name: "Film Grain", suffix: "grain", description: "Add analog film noise to an image.", keywords: ["grain", "film", "noise", "analog", "texture", "vintage"], options: [numOpt("amount", "Amount (1–100)", 30, 1, 100), numOpt("seed", "Pattern number", 1, 1, 9999)], apply: (d, _w, _h, o) => grain(d, num(o, "amount", 1, 100), Math.round(optN(o, "seed")) || 1) });
export const blurImage = pixelTool({ id: "blur-image", name: "Blur Image", suffix: "blur", description: "Blur the whole image by a radius you pick.", keywords: ["blur", "gaussian", "soften", "smooth", "defocus", "background"], options: [numOpt("radius", "Radius (px)", 6, 1, 200)], apply: (d, w, h, o) => boxBlur(d, w, h, num(o, "radius", 1, 200)) });
export const sharpenImage = pixelTool({ id: "sharpen-image", name: "Sharpen Image", suffix: "sharp", description: "Crisp up fine detail in a soft image.", keywords: ["sharpen", "crisp", "detail", "clarity", "focus"], options: [numOpt("amount", "Amount (0.1–5)", 1, 0.1, 5, 0.1)], apply: (d, w, h, o) => sharpen(d, w, h, num(o, "amount", 0.1, 5)) });
export const gammaCorrection = pixelTool({ id: "gamma-correction", name: "Gamma Correction", suffix: "gamma", description: "Brighten or darken the midtones without clipping highlights.", keywords: ["gamma", "midtones", "brighten", "darken", "levels", "exposure"], options: [numOpt("gamma", "Gamma (above 1 brightens, below 1 darkens)", 1.4, 0.1, 5, 0.1)], apply: (d, _w, _h, o) => gamma(d, num(o, "gamma", 0.1, 5)) });
export const hueShiftImage = pixelTool({ id: "hue-shift", name: "Hue Shift", suffix: "hue", description: "Rotate every colour around the colour wheel.", keywords: ["hue", "rotate colors", "color shift", "recolor", "color wheel", "psychedelic"], options: [numOpt("degrees", "Rotate by (degrees, -180 to 180)", 90, -180, 180)], apply: (d, _w, _h, o) => hueShift(d, num(o, "degrees", -180, 180)) });
export const solarizeImage = pixelTool({ id: "solarize-image", name: "Solarize", suffix: "solarized", description: "Invert only the brighter tones for a darkroom-accident look.", keywords: ["solarize", "partial invert", "darkroom", "sabattier", "surreal"], options: [numOpt("cutoff", "Cutoff (0–255)", 128, 0, 255)], apply: (d, _w, _h, o) => solarize(d, num(o, "cutoff", 0, 255)) });

// ---- colour blindness ------------------------------------------------------
const CB_KEYS = Object.keys(CB_TYPES) as CbType[];
export const colorBlindnessCheck = defineTool({
  id: "color-blindness-check-image", name: "Color Blindness Check (Image)", category: "images", alsoIn: ["design"],
  description: "See an image side by side as it appears with each type of colour blindness.", keywords: ["color blindness", "colour blind", "protanopia", "deuteranopia", "tritanopia", "achromatopsia", "accessibility"],
  accepts: { ...IMG, max: 20 }, processing: "local", needsBrowser: true,
  options: [numOpt("size", "Size of each preview (px)", 360, 120, 900)],
  async run(input, o, ctx) {
    const size = Math.round(num(o, "size", 120, 900)), names = ["Original", ...CB_KEYS.map((k) => CB_TYPES[k].label)];
    const r = await eachImage(input, ctx, async (f, bmp) => {
      const L = gridCells(5, 3, size, size, 16, 32), c = new OffscreenCanvas(L.W, L.H), g = c.getContext("2d")!;
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, L.W, L.H); g.font = "13px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      const t = fitContain(bmp.width, bmp.height, size, size);
      for (let i = 0; i < 5; i++) {
        const cell = L.cells[i]!, img = draw(bmp, t.w, t.h).getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, t.w, t.h);
        if (i > 0) simulateColorBlind(img.data, CB_KEYS[i - 1]!);
        g.putImageData(img, cell.x + t.x, cell.y + t.y);
        g.fillStyle = "#333"; g.fillText(names[i]!, cell.x + size / 2, cell.y + size + 16, size);
      }
      return { name: `${stem(safe(f.name))}-colorblind-check.png`, mime: "image/png", bytes: await save(c, "image/png") };
    });
    return result(r);
  },
});

export const colorBlindnessSimulator = defineTool({
  id: "color-blindness-simulator", name: "Color Blindness Simulator", category: "images", alsoIn: ["design"],
  description: "Simulate one type of colour blindness on images, or on a pasted list of HEX colours.", keywords: ["color blindness simulator", "colour vision", "protanopia", "deuteranopia", "tritanopia", "palette check", "accessibility"],
  accepts: { text: true, ...IMG, min: 0, max: 20 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "type", label: "Type of colour blindness", default: "deuteranopia", options: CB_KEYS.map((k) => ({ value: k, label: CB_TYPES[k].label })) },
    FORMAT_OPTION,
  ],
  async run(input, o, ctx) {
    const type = optS(o, "type") as CbType;
    if (!CB_TYPES[type]) throw new ToolError("Choose a type of colour blindness.");
    const hexes = hexesFromText(input.text ?? ""), hasFiles = (input.files?.length ?? 0) > 0;
    if (!hexes.length && !hasFiles) throw new ToolError("Add an image, or paste HEX colours such as #ff0000, #00aa55.");
    const text = hexes.length ? hexes.map((h) => `${h}  →  ${simulateHex(h, type)}`).join("\n") : undefined;
    if (!hasFiles) return { text, meta: { colours: hexes.length } };
    const r = await eachImage(input, ctx, async (f, bmp) => {
      const { c, g, img } = pixelsOf(bmp);
      simulateColorBlind(img.data, type); g.putImageData(img, 0, 0);
      const mime = outMime(o, f);
      return { name: `${stem(safe(f.name))}-${type}.${EXT[mime]}`, mime, bytes: await save(c, mime) };
    });
    const out = result(r);
    return { ...out, text: [text, out.text].filter(Boolean).join("\n\n") || undefined };
  },
});

export const imagesATools: ToolDefinition[] = [
  photoEditor, screenshotStudio, removeImageMetadata, imageOptimizer, batchResize, batchConverter, batchCompressor, blurRedact, pixelateRegion, imageSplitter, imageCombiner, contactSheet,
  imageColorExtractor, paletteFromImage, imageDimensions, imageCompare, imageWatermark, imageFilters, imageEffects, grayscaleImage, sepiaFilter, invertColors, duotoneEffect, posterizeImage,
  bwThreshold, embossEffect, edgeDetection, pencilSketch, halftoneGenerator, pixelateImage, colorizeImage, vignetteImage, filmGrain, blurImage, sharpenImage, gammaCorrection, hueShiftImage,
  solarizeImage, colorBlindnessCheck, colorBlindnessSimulator,
];
