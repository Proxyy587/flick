import { ToolError, throwIfAborted, type FileInput, type OutputFile, type ToolInput } from "@gizmobit/core";
import { calcResize, centerCropRect, extractPalette, readImageFacts, MAX_PIXELS } from "./image-math";
import { defineTool, formatBytes, optB, optN, optS } from "./util";

const IMG = { mime: ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"], min: 1, max: 50 };
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

async function decode(f: FileInput): Promise<ImageBitmap> {
  if (typeof createImageBitmap === "undefined" || typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't process images here. Try a recent Chrome, Edge, Firefox or Safari.");
  const facts = readImageFacts(f.bytes);
  if (facts.width && facts.height && facts.width * facts.height > MAX_PIXELS) throw new ToolError(`${f.name} is larger than 100 megapixels and could use all your memory.`);
  try { return await createImageBitmap(new Blob([f.bytes as BlobPart]), { imageOrientation: "from-image" }); }
  catch { throw new ToolError(`${f.name} could not be read as an image. It may be damaged or an unsupported format.`); }
}
async function encode(c: OffscreenCanvas, mime: string, quality: number): Promise<Uint8Array> {
  const blob = await c.convertToBlob({ type: mime, quality });
  if (blob.type !== mime) throw new ToolError(`This browser can't save ${mime.split("/")[1]!.toUpperCase()} files. Choose PNG or JPEG instead.`);
  return new Uint8Array(await blob.arrayBuffer());
}
function draw(bmp: ImageBitmap, w: number, h: number, bg?: string, sx = 0, sy = 0, sw = bmp.width, sh = bmp.height) {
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

export const imageCompressor = defineTool({
  id: "image-compressor", name: "Image Compressor", category: "images",
  description: "Make photos smaller with a quality slider. Works on many images at once.", keywords: ["compress", "optimize", "reduce size", "shrink", "jpeg", "webp", "smaller"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "quality", label: "Quality (1–100)", default: 75, min: 1, max: 100 },
    { kind: "select", key: "format", label: "Output format", default: "auto", options: [{ value: "auto", label: "Auto (WebP, or JPEG where WebP can't be saved)" }, { value: "image/jpeg", label: "JPEG" }, { value: "image/webp", label: "WebP" }] },
    { kind: "number", key: "maxWidth", label: "Max width (0 = keep)", default: 0, min: 0 },
  ],
  async run(input, o, ctx) {
    const q = Math.min(100, Math.max(1, optN(o, "quality"))) / 100, want = optS(o, "format");
    let before = 0, after = 0;
    const r = await each(input, ctx, async (f, bmp) => {
      const mw = optN(o, "maxWidth"), [w, h] = mw > 0 && bmp.width > mw ? calcResize(bmp.width, bmp.height, { mode: "fit", width: mw }) : [bmp.width, bmp.height];
      // "auto": WebP where the engine can write it (Chromium, Firefox), otherwise JPEG on a white background (WebKit/Safari/macOS app).
      let mime = want === "auto" ? "image/webp" : want, bytes: Uint8Array;
      try { bytes = await encode(draw(bmp, w, h, mime === "image/jpeg" ? "#ffffff" : undefined), mime, q); }
      catch (e) { if (want !== "auto") throw e; mime = "image/jpeg"; bytes = await encode(draw(bmp, w, h, "#ffffff"), mime, q); }
      const keep = bytes.length >= f.size && w === bmp.width && f.type === mime; // never return a bigger file
      before += f.size; after += keep ? f.size : bytes.length;
      return { name: `${stem(f.name)}-compressed.${EXT[mime]}`, mime, bytes: keep ? f.bytes : bytes };
    });
    return result(r, { before: formatBytes(before), after: formatBytes(after), saved: `${Math.max(0, Math.round((1 - after / before) * 100))}%` });
  },
});

export const imageResizer = defineTool({
  id: "image-resizer", name: "Image Resizer", category: "images", alsoIn: ["social"],
  description: "Resize by pixels or percent, keeping the proportions.", keywords: ["resize", "scale", "dimensions", "width", "height", "thumbnail"],
  accepts: IMG, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "mode", label: "Resize by", default: "fit", options: [{ value: "fit", label: "Fit inside width × height" }, { value: "percent", label: "Percent" }, { value: "exact", label: "Exact size (may stretch)" }] },
    { kind: "number", key: "width", label: "Width (px)", default: 1280, min: 0 },
    { kind: "number", key: "height", label: "Height (px)", default: 0, min: 0 },
    { kind: "number", key: "percent", label: "Percent", default: 50, min: 1, max: 400 },
    { kind: "boolean", key: "noUpscale", label: "Never enlarge", default: true },
  ],
  async run(input, o, ctx) {
    const r = await each(input, ctx, async (f, bmp) => {
      const [w, h] = calcResize(bmp.width, bmp.height, { mode: optS(o, "mode") as "fit", width: optN(o, "width"), height: optN(o, "height"), percent: optN(o, "percent"), noUpscale: optB(o, "noUpscale") });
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
    const mime = optS(o, "format");
    const r = await each(input, ctx, async (f, bmp) => ({ name: `${stem(f.name)}.${EXT[mime]}`, mime, bytes: await encode(draw(bmp, bmp.width, bmp.height, mime === "image/jpeg" ? optS(o, "background") || "#fff" : undefined), mime, optN(o, "quality") / 100) }));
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
        rect = { x: optN(o, "x"), y: optN(o, "y"), w: optN(o, "w"), h: optN(o, "h") };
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

export const imageTools = [imageCompressor, imageResizer, imageConverter, imageCropper, imageRotate, colorPalette, imageMetadata];
