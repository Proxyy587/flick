/** Browser glue shared by the images-a tools: decode, draw, encode, run over many files. */
import { ToolError, throwIfAborted, type FileInput, type OptionField, type OutputFile, type ToolContext, type ToolInput } from "@gizmobit/core";
import { MAX_PIXELS, readImageFacts } from "../image-math";
import { formatBytes, optS } from "../util";

export const IMG = { mime: ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"], min: 1, max: 100 };
export const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const stem = (n: string) => n.replace(/\.[^.]+$/, "");

export async function decode(f: FileInput): Promise<ImageBitmap> {
  if (typeof createImageBitmap === "undefined" || typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't process images here. Try a recent Chrome, Edge, Firefox or Safari.");
  const facts = readImageFacts(f.bytes);
  if (facts.width && facts.height && facts.width * facts.height > MAX_PIXELS) throw new ToolError(`${f.name} is larger than 100 megapixels and could use all your memory.`);
  try { return await createImageBitmap(new Blob([f.bytes as BlobPart]), { imageOrientation: "from-image" }); }
  catch { throw new ToolError(`${f.name} could not be read as an image. It may be damaged or an unsupported format.`); }
}
export async function encode(c: OffscreenCanvas, mime: string, quality = 0.92): Promise<Uint8Array> {
  const blob = await c.convertToBlob({ type: mime, quality });
  if (blob.type !== mime) throw new ToolError(`This browser can't save ${mime.split("/")[1]!.toUpperCase()} files. Choose PNG or JPEG instead.`);
  return new Uint8Array(await blob.arrayBuffer());
}
/** Canvas with the bitmap drawn at (w, h), optionally from a source rectangle and over a background colour. */
export function draw(bmp: ImageBitmap, w: number, h: number, bg?: string, sx = 0, sy = 0, sw = bmp.width, sh = bmp.height) {
  const c = new OffscreenCanvas(w, h), g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
  return c;
}
/** Flatten onto white when saving as JPEG, which has no transparency. */
export async function save(c: OffscreenCanvas, mime: string, quality = 0.92): Promise<Uint8Array> {
  if (mime !== "image/jpeg") return encode(c, mime, quality);
  const f = new OffscreenCanvas(c.width, c.height), g = f.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(c, 0, 0);
  return encode(f, mime, quality);
}
export const need = (i: ToolInput, n = 1) => {
  if ((i.files?.length ?? 0) < n) throw new ToolError(n > 1 ? `Add ${n} images first.` : "Add an image first.");
  return i.files!;
};

/** Run `fn` on each file; one bad file never sinks the batch. */
export async function eachImage(input: ToolInput, ctx: ToolContext, fn: (f: FileInput, bmp: ImageBitmap) => Promise<OutputFile | OutputFile[]>) {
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
export const result = (r: { files: OutputFile[]; errors: string[] }, meta: Record<string, string | number> = {}, extra = "") => ({
  files: r.files,
  text: [extra, r.errors.length ? `Some files were skipped:\n${r.errors.join("\n")}` : ""].filter(Boolean).join("\n\n") || undefined,
  meta: { ...meta, done: r.files.length, ...(r.errors.length ? { skipped: r.errors.length } : {}) } as Record<string, string | number>,
});

export const FORMAT_OPTION: OptionField = {
  kind: "select", key: "format", label: "Save as", default: "auto",
  options: [{ value: "auto", label: "Same type (JPEG stays JPEG, everything else PNG)" }, { value: "image/png", label: "PNG (lossless)" }, { value: "image/jpeg", label: "JPEG" }, { value: "image/webp", label: "WebP" }],
};
export const outMime = (o: Record<string, string | number | boolean>, f: FileInput) => { const v = optS(o, "format"); return v && v !== "auto" ? v : f.type === "image/jpeg" ? "image/jpeg" : "image/png"; };

export function pixelsOf(bmp: ImageBitmap) {
  const c = draw(bmp, bmp.width, bmp.height), g = c.getContext("2d", { willReadFrequently: true })!;
  return { c, g, img: g.getImageData(0, 0, c.width, c.height) };
}
export const sizeNote = (before: number, after: number) => ({ before: formatBytes(before), after: formatBytes(after), saved: `${Math.max(0, Math.round((1 - after / Math.max(1, before)) * 100))}%` });
