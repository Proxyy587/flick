import { ToolError, throwIfAborted, type FileInput, type OutputFile, type ToolInput } from "@flick/core";
import { calcResize, centerCropRect, extractPalette, readImageFacts, MAX_PIXELS } from "./image-math";
import { defineTool, formatBytes, optB, optN, optS } from "./util";
import { colorHex, parseColor } from "./more/images-b-core";
import { colorsForQuality, encodeIndexedPng, quantize } from "./image-quant";

const IMG = { mime: ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"], min: 1, max: 50 };
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export async function decode(f: FileInput): Promise<ImageBitmap> {
  if (typeof createImageBitmap === "undefined" || typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't process images here. Try a recent Chrome, Edge, Firefox or Safari.");
  const facts = readImageFacts(f.bytes);
  if (facts.width && facts.height && facts.width * facts.height > MAX_PIXELS) throw new ToolError(`${f.name} is larger than 100 megapixels and could use all your memory.`);
  try { return await createImageBitmap(new Blob([f.bytes as BlobPart]), { imageOrientation: "from-image" }); }
  catch { throw new ToolError(`${f.name} could not be read as an image. It may be damaged or an unsupported format.`); }
}
export async function encode(c: OffscreenCanvas, mime: string, quality: number): Promise<Uint8Array> {
  const blob = await c.convertToBlob({ type: mime, quality });
  if (blob.type !== mime) throw new ToolError(`This browser can't save ${mime.split("/")[1]!.toUpperCase()} files. Choose PNG or JPEG instead.`);
  return new Uint8Array(await blob.arrayBuffer());
}
export function draw(bmp: ImageBitmap, w: number, h: number, bg?: string, sx = 0, sy = 0, sw = bmp.width, sh = bmp.height) {
  const c = new OffscreenCanvas(w, h), g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
  return c;
}
const stem = (n: string) => n.replace(/\.[^.]+$/, "");
const need = (i: ToolInput) => { if (!i.files?.length) throw new ToolError("Add an image first."); return i.files; };

/** Run `fn` on each file; one bad file never sinks the batch. */
async function each(input: ToolInput, ctx: { signal: AbortSignal; onProgress: (f: number, m?: string) => void }, fn: (f: FileInput, bmp: ImageBitmap) => Promise<OutputFile | OutputFile[]>) {
  const fs = need(input), files: OutputFile[] = [], errors: string[] = [];
  for (const [i, f] of fs.entries()) {
    throwIfAborted(ctx);
    try { const bmp = await decode(f); try { files.push(...[await fn(f, bmp)].flat()); } finally { bmp.close(); } }
    catch (e) { if ((e as Error).name === "AbortError") throw e; errors.push(`${f.name}: ${(e as Error).message}`); }
    ctx.onProgress((i + 1) / fs.length, f.name);
  }
  if (!files.length) throw new ToolError(errors.join("\n") || "Nothing was produced.");
  return { files, errors };
}
const result = (r: { files: OutputFile[]; errors: string[] }, meta: Record<string, string | number> = {}) => ({
  files: r.files, text: r.errors.length ? `Some files were skipped:\n${r.errors.join("\n")}` : undefined, meta: { ...meta, done: r.files.length, ...(r.errors.length ? { skipped: r.errors.length } : {}) },
});
const FORMATS = [{ value: "image/webp", label: "WebP" }, { value: "image/jpeg", label: "JPEG" }, { value: "image/png", label: "PNG" }];

/** PNG with fewer colours (lossy, like TinyPNG): the same picture at a fraction of the size. Transparency is kept. */
async function quantizedPng(c: OffscreenCanvas, quality: number): Promise<Uint8Array> {
  if (quality >= 100) return encode(c, "image/png", 1);
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  return encodeIndexedPng(c.width, c.height, quantize(d.data, c.width, c.height, colorsForQuality(quality)));
}
function hasTransparency(c: OffscreenCanvas): boolean {
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4 * 7) if (d[i]! < 250) return true;
  for (let i = 3; i < d.length; i += 4) if (d[i]! < 250) return true;
  return false;
}

export const imageCompressor = defineTool({
  id: "image-compressor", name: "Image Compressor", category: "images",
  description: "Make photos and PNGs smaller, keeping their format. Many images at once.", keywords: ["compress image", "compress png", "compress jpg", "optimize", "reduce size", "shrink", "tinypng", "smaller", "webp"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "quality", label: "Quality (1–100)", default: 75, min: 1, max: 100 },
    { kind: "select", key: "format", label: "Output format", default: "keep", options: [{ value: "keep", label: "Same as the original (JPEG stays JPEG, PNG stays PNG)" }, { value: "auto", label: "Smallest: WebP (JPEG or PNG where WebP can't be saved)" }, { value: "image/jpeg", label: "JPEG" }, { value: "image/webp", label: "WebP" }, { value: "image/png", label: "PNG (fewer colours)" }] },
    { kind: "number", key: "maxWidth", label: "Max width (0 = keep)", default: 0, min: 0 },
  ],
  async run(input, o, ctx) {
    const qn = Math.min(100, Math.max(1, optN(o, "quality"))), q = qn / 100, want = optS(o, "format") || "keep";
    let before = 0, after = 0;
    const r = await each(input, ctx, async (f, bmp) => {
      const mw = optN(o, "maxWidth"), [w, h] = mw > 0 && bmp.width > mw ? calcResize(bmp.width, bmp.height, { mode: "fit", width: mw }) : [bmp.width, bmp.height];
      const target = want === "keep" ? (f.type === "image/jpeg" ? "image/jpeg" : f.type === "image/webp" ? "image/webp" : "image/png") : want === "auto" ? "image/webp" : want;
      let mime = target, bytes: Uint8Array;
      const asJpeg = async () => { mime = "image/jpeg"; return encode(draw(bmp, w, h, "#ffffff"), mime, q); };
      if (target === "image/png") { mime = "image/png"; bytes = await quantizedPng(draw(bmp, w, h), qn); }
      else if (target === "image/jpeg") { mime = "image/jpeg"; bytes = await encode(draw(bmp, w, h, "#ffffff"), mime, q); }
      else {
        // WebP: Safari and the macOS app cannot write it. Keep transparency as PNG, otherwise fall back to JPEG.
        const c = draw(bmp, w, h);
        try { bytes = await encode(c, "image/webp", q); }
        catch (e) { if (want === "image/webp") throw e; bytes = hasTransparency(c) ? (mime = "image/png", await quantizedPng(c, qn)) : await asJpeg(); }
      }
      const keep = bytes.length >= f.size && w === bmp.width && f.type === mime; // never return a bigger file
      before += f.size; after += keep ? f.size : bytes.length;
      return { name: `${stem(f.name)}-compressed.${EXT[mime]}`, mime, bytes: keep ? f.bytes : bytes };
    });
    const saved = Math.max(0, Math.round((1 - after / before) * 100));
    return { ...result(r, { before: formatBytes(before), after: formatBytes(after), saved: `${saved}%` }), view: saved > 0
      ? { kind: "headline" as const, title: `${saved}% smaller`, detail: `${formatBytes(before)} is now ${formatBytes(after)}` }
      : after > before ? { kind: "headline" as const, title: "This file type made it bigger", detail: `${formatBytes(before)} became ${formatBytes(after)}. Choose “Same type as the original” to keep the smaller one.` }
      : { kind: "headline" as const, title: "Already as small as it gets here", detail: `Still ${formatBytes(after)}. Lower the quality or shrink the picture to save more.` } };
  },
});

export const imageResizer = defineTool({
  id: "image-resizer", name: "Image Resizer", category: "images", alsoIn: ["social"],
  description: "Resize by pixels or percent, keeping the proportions.", keywords: ["resize", "scale", "dimensions", "width", "height", "thumbnail"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "mode", label: "Resize by", default: "fit", options: [{ value: "fit", label: "Fit inside width × height" }, { value: "percent", label: "Percent" }, { value: "exact", label: "Exact size (may stretch)" }] },
    { kind: "number", key: "width", label: "Width (px)", default: 1280, min: 0 },
    { kind: "number", key: "height", label: "Height (px, 0 = automatic)", default: 0, min: 0 },
    { kind: "number", key: "percent", label: "Percent", default: 50, min: 1, max: 400 },
    { kind: "boolean", key: "noUpscale", label: "Never enlarge (when fitting)", default: true },
  ],
  async run(input, o, ctx) {
    const r = await each(input, ctx, async (f, bmp) => {
      const [w, h] = calcResize(bmp.width, bmp.height, { mode: optS(o, "mode") as "fit", width: optN(o, "width"), height: optN(o, "height"), percent: optN(o, "percent"), noUpscale: optS(o, "mode") === "fit" && optB(o, "noUpscale") });
      const mime = f.type === "image/jpeg" ? "image/jpeg" : "image/png";
      return { name: `${stem(f.name)}-${w}x${h}.${EXT[mime]}`, mime, bytes: await encode(draw(bmp, w, h, mime === "image/jpeg" ? "#fff" : undefined), mime, 0.92) };
    });
    return result(r);
  },
});

export const imageConverter = defineTool({
  id: "image-converter", name: "Image Converter", category: "images",
  description: "Convert between PNG, JPEG and WebP. Reads GIF and BMP too.", keywords: ["convert", "png", "jpg", "jpeg", "webp", "format", "gif", "bmp"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "format", label: "Convert to", default: "image/png", options: [...FORMATS].reverse() },
    { kind: "number", key: "quality", label: "Quality for JPEG/WebP", default: 90, min: 1, max: 100 },
    { kind: "text", key: "background", label: "Background for transparent areas (JPEG)", default: "#ffffff" },
  ],
  async run(input, o, ctx) {
    const mime = optS(o, "format"), given = optS(o, "background").trim() || "#ffffff", rgba = parseColor(given, [-1, 0, 0, 0]);
    if (mime === "image/jpeg" && rgba[0] < 0) throw new ToolError(`"${given}" is not a colour. Use a HEX value such as #ff8800.`);
    const r = await each(input, ctx, async (f, bmp) => ({ name: `${stem(f.name)}.${EXT[mime]}`, mime, bytes: await encode(draw(bmp, bmp.width, bmp.height, mime === "image/jpeg" ? colorHex(rgba) : undefined), mime, optN(o, "quality") / 100) }));
    return result(r);
  },
});

export const imageCropper = defineTool({
  id: "image-cropper", name: "Image Cropper", category: "images", alsoIn: ["social"],
  description: "Crop to a ratio from the centre, or to exact pixel coordinates.", keywords: ["crop", "cut", "trim", "square", "ratio", "16:9"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "mode", label: "Crop", default: "ratio", options: [{ value: "ratio", label: "Centre, to a ratio" }, { value: "rect", label: "Exact rectangle" }] },
    { kind: "select", key: "ratio", label: "Ratio", default: "1:1", options: ["1:1", "4:3", "3:2", "16:9", "9:16", "4:5", "2:1"].map((v) => ({ value: v, label: v })) },
    { kind: "number", key: "x", label: "Left (px)", default: 0, min: 0 }, { kind: "number", key: "y", label: "Top (px)", default: 0, min: 0 },
    { kind: "number", key: "w", label: "Width (px)", default: 500, min: 1 }, { kind: "number", key: "h", label: "Height (px)", default: 500, min: 1 },
  ],
  async run(input, o, ctx) {
    const r = await each(input, ctx, async (f, bmp) => {
      let rect: { x: number; y: number; w: number; h: number };
      if (optS(o, "mode") === "ratio") { const [a, b] = optS(o, "ratio").split(":").map(Number); rect = centerCropRect(bmp.width, bmp.height, a!, b!); }
      else {
        rect = { x: Math.round(optN(o, "x")), y: Math.round(optN(o, "y")), w: Math.round(optN(o, "w")), h: Math.round(optN(o, "h")) };
        if (rect.x < 0 || rect.y < 0 || rect.w < 1 || rect.h < 1) throw new ToolError("Left and top must be 0 or more, and width and height at least 1 pixel.");
        if (rect.x + rect.w > bmp.width || rect.y + rect.h > bmp.height) throw new ToolError(`The rectangle sticks out of ${f.name}, which is ${bmp.width} × ${bmp.height}.`);
      }
      const mime = f.type === "image/jpeg" ? "image/jpeg" : "image/png";
      return { name: `${stem(f.name)}-crop.${EXT[mime]}`, mime, bytes: await encode(draw(bmp, rect.w, rect.h, mime === "image/jpeg" ? "#fff" : undefined, rect.x, rect.y, rect.w, rect.h), mime, 0.92) };
    });
    return result(r);
  },
});

export const imageRotate = defineTool({
  id: "image-rotate-flip", name: "Rotate and Flip Image", category: "images",
  description: "Rotate by 90° steps and mirror horizontally or vertically.", keywords: ["rotate", "flip", "mirror", "turn", "orientation"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "angle", label: "Rotate", default: "90", options: [{ value: "0", label: "None" }, { value: "90", label: "90° clockwise" }, { value: "180", label: "180°" }, { value: "270", label: "90° counter-clockwise" }] },
    { kind: "boolean", key: "flipH", label: "Flip horizontally", default: false },
    { kind: "boolean", key: "flipV", label: "Flip vertically", default: false },
  ],
  async run(input, o, ctx) {
    const a = Number(optS(o, "angle"));
    const r = await each(input, ctx, async (f, bmp) => {
      const swap = a === 90 || a === 270, c = new OffscreenCanvas(swap ? bmp.height : bmp.width, swap ? bmp.width : bmp.height), g = c.getContext("2d")!;
      g.translate(c.width / 2, c.height / 2); g.rotate((a * Math.PI) / 180); g.scale(optB(o, "flipH") ? -1 : 1, optB(o, "flipV") ? -1 : 1); g.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
      const mime = f.type === "image/jpeg" ? "image/jpeg" : "image/png";
      return { name: `${stem(f.name)}-rotated.${EXT[mime]}`, mime, bytes: await encode(c, mime, 0.95) };
    });
    return result(r);
  },
});

export const colorPalette = defineTool({
  id: "color-palette-extractor", name: "Color Palette Extractor", category: "images", alsoIn: ["design"],
  description: "Pull the main colours out of an image as HEX values.", keywords: ["palette", "colors", "dominant", "swatches", "extract", "hex"],
  accepts: { ...IMG, max: 1 }, processing: "local", needsBrowser: true,
  options: [{ kind: "number", key: "count", label: "Colours", default: 6, min: 2, max: 16 }],
  async run(input, o) {
    const f = need(input)[0]!, bmp = await decode(f);
    try {
      const s = Math.min(1, 200 / Math.max(bmp.width, bmp.height)), c = draw(bmp, Math.max(1, Math.round(bmp.width * s)), Math.max(1, Math.round(bmp.height * s)));
      const px = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      const pal = extractPalette(px, Math.min(16, Math.max(2, Math.floor(optN(o, "count")))));
      return { text: pal.map((p) => `${p.hex}  ${Math.round(p.share * 100)}%`).join("\n"), meta: { colours: pal.length, swatches: pal.map((p) => p.hex).join(",") } };
    } finally { bmp.close(); }
  },
});

export const imageMetadata = defineTool({
  id: "image-metadata", name: "Image Metadata", category: "images", alsoIn: ["security"],
  description: "See size, format, camera and GPS info in a photo, and download a copy with it removed.", keywords: ["exif", "metadata", "gps", "camera", "privacy", "strip", "remove metadata"],
  accepts: { ...IMG, max: 1 }, processing: "local", needsBrowser: true,
  options: [{ kind: "boolean", key: "strip", label: "Download a copy without metadata", default: false }],
  async run(input, o) {
    const f = need(input)[0]!, x = readImageFacts(f.bytes);
    if (x.format === "unknown" && !(f.bytes[0] === 0x42 && f.bytes[1] === 0x4d)) throw new ToolError(`${f.name} is not a PNG, JPEG, WebP, GIF or BMP image.`);
    const rows: [string, string | number][] = [["format", x.format], ["dimensions", x.width ? `${x.width} × ${x.height}` : "unknown"], ["size", formatBytes(f.size)], ["EXIF data", x.hasExif ? "present" : "none"], ["GPS location", x.hasGps ? "present" : "none"], ["camera", [x.make, x.model].filter(Boolean).join(" ") || "—"], ["taken", x.taken ?? "—"], ["software", x.software ?? "—"]];
    const text = rows.map(([k, v]) => `${k.padEnd(13)}${v}`).join("\n");
    if (!optB(o, "strip")) return { text, meta: { gps: x.hasGps ? "yes" : "no" } };
    const bmp = await decode(f);
    try {
      const mime = x.format === "JPEG" ? "image/jpeg" : "image/png";
      return { text: text + "\n\nRe-saved without metadata. The copy is ready to download.", files: [{ name: `${stem(f.name)}-clean.${EXT[mime]}`, mime, bytes: await encode(draw(bmp, bmp.width, bmp.height, mime === "image/jpeg" ? "#fff" : undefined), mime, 0.95) }] };
    } finally { bmp.close(); }
  },
});

export const BACKDROPS: Record<string, { label: string; stops: string[] }> = {
  sunset: { label: "Sunset", stops: ["#ff9a8b", "#ff6a88", "#ffbf69"] }, dawn: { label: "Dawn", stops: ["#f6d365", "#fda085"] },
  candy: { label: "Candy", stops: ["#f093fb", "#f5576c"] }, ocean: { label: "Ocean", stops: ["#4facfe", "#00f2fe"] },
  mint: { label: "Mint", stops: ["#84fab0", "#8fd3f4"] }, dusk: { label: "Dusk", stops: ["#667eea", "#764ba2"] },
  peach: { label: "Peach", stops: ["#fbc2eb", "#a6c1ee"] }, night: { label: "Night", stops: ["#232526", "#414345"] },
  paper: { label: "Paper", stops: ["#f6f4ef"] }, sun: { label: "Sun", stops: ["#f2c14e"] }, lime: { label: "Lime", stops: ["#a3cf4f"] },
  green: { label: "Green", stops: ["#4f9d69"] }, teal: { label: "Teal", stops: ["#3b9c94"] }, sky: { label: "Sky", stops: ["#6bcbe0"] },
  blue: { label: "Blue", stops: ["#3b5bdb"] }, navy: { label: "Navy", stops: ["#1f2a44"] }, violet: { label: "Violet", stops: ["#6741d9"] }, ink: { label: "Ink", stops: ["#1d1a16"] },
};
export const imageBackground = defineTool({
  id: "image-background", name: "Add Background", category: "images", alsoIn: ["design", "social"],
  description: "Put a picture or screenshot on a gradient or solid backdrop with padding, rounded corners and a shadow.", keywords: ["background", "backdrop", "gradient", "screenshot", "mockup", "padding", "rounded", "shadow", "frame"],
  accepts: { ...IMG, max: 20 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "background", label: "Background", default: "sunset", options: Object.entries(BACKDROPS).map(([value, b]) => ({ value, label: b.label })) },
    { kind: "number", key: "padding", label: "Padding (px)", default: 120, min: 0, max: 600 },
    { kind: "number", key: "radius", label: "Corners (px)", default: 40, min: 0, max: 400 },
    { kind: "number", key: "shadow", label: "Shadow (px)", default: 40, min: 0, max: 200 },
    { kind: "select", key: "ratio", label: "Shape", default: "auto", options: [{ value: "auto", label: "Auto" }, { value: "1:1", label: "1:1" }, { value: "16:9", label: "16:9" }, { value: "4:5", label: "4:5" }] },
    { kind: "number", key: "scale", label: "Output scale (1 = full size)", default: 1, min: 0.1, max: 2, step: 0.1 },
  ],
  async run(input, o, ctx) {
    const b = BACKDROPS[optS(o, "background")] ?? BACKDROPS.sunset!, sc = Math.min(2, Math.max(0.1, optN(o, "scale") || 1));
    const pad = Math.max(0, optN(o, "padding")) * sc, rad = Math.max(0, optN(o, "radius")) * sc, sh = Math.max(0, optN(o, "shadow")) * sc;
    const r = await each(input, ctx, async (f, bmp) => {
      const cw = Math.round(bmp.width * sc), ch = Math.round(bmp.height * sc);
      let W = cw + pad * 2, H = ch + pad * 2;
      if (optS(o, "ratio") !== "auto") { const [x, y] = optS(o, "ratio").split(":").map(Number), t = x! / y!; if (W / H > t) H = W / t; else W = H * t; }
      W = Math.round(W); H = Math.round(H);
      if (W * H > MAX_PIXELS) throw new ToolError("That would be larger than 100 megapixels. Reduce the padding or scale.");
      const c = new OffscreenCanvas(W, H), g = c.getContext("2d")!;
      const grad = b.stops.length === 1 ? b.stops[0]! : (() => { const lg = g.createLinearGradient(0, 0, W, H); b.stops.forEach((s, i) => lg.addColorStop(i / (b.stops.length - 1), s)); return lg; })();
      g.fillStyle = grad; g.fillRect(0, 0, W, H);
      const x = (W - cw) / 2, y = (H - ch) / 2, rr = Math.min(rad, cw / 2, ch / 2);
      const path = () => { g.beginPath(); g.roundRect(x, y, cw, ch, rr); };
      if (sh > 0) { g.save(); g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = sh; g.shadowOffsetY = sh / 3; g.fillStyle = "#000"; path(); g.fill(); g.restore(); }
      g.save(); path(); g.clip(); g.imageSmoothingQuality = "high"; g.drawImage(bmp, x, y, cw, ch); g.restore();
      return { name: `${stem(f.name)}-background.png`, mime: "image/png", bytes: await encode(c, "image/png", 1) };
    });
    return result(r);
  },
});

export const imageTools = [imageBackground, imageCompressor, imageResizer, imageConverter, imageCropper, imageRotate, colorPalette, imageMetadata];
