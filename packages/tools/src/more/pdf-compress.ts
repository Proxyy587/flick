/** Compress PDF: re-encodes the big pictures inside a PDF (smaller size, lower JPEG quality), then re-saves the file compactly.
 *  Picture work needs a canvas, so it runs in the browser / desktop app (a Web Worker has OffscreenCanvas). Everything else works anywhere. */
import { PDFArray, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream } from "pdf-lib";
import { dropUnreachable } from "../pdf-edit/cleanup";
import { csKind, filtersOf, nameOf, numOf, stripMetadata } from "./pdf-a-core";

export interface Raster { width: number; height: number; /** RGBA, 8 bits per channel */ data: Uint8ClampedArray }
export interface ImageCodec {
  decodeJpeg(bytes: Uint8Array): Promise<Raster>;
  scale(r: Raster, width: number, height: number): Promise<Raster>;
  encodeJpeg(r: Raster, quality: number): Promise<Uint8Array>;
}
export type Level = "recommended" | "high" | "extreme" | "lossless";
export const LEVELS: Record<Exclude<Level, "lossless">, { maxPx: number; quality: number }> = {
  high: { maxPx: 2600, quality: 0.86 }, recommended: { maxPx: 1700, quality: 0.72 }, extreme: { maxPx: 1100, quality: 0.5 },
};

/** A codec built on OffscreenCanvas and createImageBitmap, or null where those do not exist (plain Node). */
export function browserCodec(): ImageCodec | null {
  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") return null;
  const canvasOf = (w: number, h: number) => new OffscreenCanvas(w, h);
  return {
    async decodeJpeg(bytes) {
      const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: "image/jpeg" })), c = canvasOf(bmp.width, bmp.height), g = c.getContext("2d")!;
      g.fillStyle = "#fff"; g.fillRect(0, 0, bmp.width, bmp.height); g.drawImage(bmp, 0, 0); bmp.close();
      const d = g.getImageData(0, 0, c.width, c.height); return { width: d.width, height: d.height, data: d.data };
    },
    async scale(r, w, h) {
      const src = canvasOf(r.width, r.height); src.getContext("2d")!.putImageData(new ImageData(r.data as Uint8ClampedArray<ArrayBuffer>, r.width, r.height), 0, 0);
      const dst = canvasOf(w, h), g = dst.getContext("2d")!; g.imageSmoothingQuality = "high"; g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(src, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h); return { width: w, height: h, data: d.data };
    },
    async encodeJpeg(r, q) {
      const c = canvasOf(r.width, r.height); c.getContext("2d")!.putImageData(new ImageData(r.data as Uint8ClampedArray<ArrayBuffer>, r.width, r.height), 0, 0);
      return new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: q })).arrayBuffer());
    },
  };
}

const N = (s: string) => PDFName.of(s);
export interface CompressStats { images: number; recompressed: number; skipped: number; savedByImages: number }

/** RGBA from raw 8-bit gray / RGB / indexed samples, or null when the layout is not one this handles. */
function rawToRaster(stream: PDFStream, width: number, height: number, bpc: number, cs: ReturnType<typeof csKind>, csObj: unknown): Raster | null {
  if (bpc !== 8 || !width || !height) return null;
  let raw: Uint8Array;
  try { raw = decodePDFRawStream(stream as never).decode(); } catch { return null; }
  const out = new Uint8ClampedArray(width * height * 4);
  if (cs.kind === "gray") { if (raw.length < width * height) return null; for (let i = 0; i < width * height; i++) { const v = raw[i]!; out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = v; out[i * 4 + 3] = 255; } return { width, height, data: out }; }
  if (cs.kind === "rgb") { if (raw.length < width * height * 3) return null; for (let i = 0; i < width * height; i++) { out[i * 4] = raw[i * 3]!; out[i * 4 + 1] = raw[i * 3 + 1]!; out[i * 4 + 2] = raw[i * 3 + 2]!; out[i * 4 + 3] = 255; } return { width, height, data: out }; }
  if (cs.kind === "indexed" && csObj instanceof PDFArray) {
    const base = csKind(csObj.lookup(1)), hival = numOf(csObj.lookup(2)) ?? 0, look = csObj.lookup(3);
    const table = look && "asBytes" in (look as object) ? (look as unknown as { asBytes(): Uint8Array }).asBytes() : look instanceof PDFStream ? (() => { try { return decodePDFRawStream(look as never).decode(); } catch { return undefined; } })() : undefined;
    if (!table || (base.kind !== "rgb" && base.kind !== "gray") || raw.length < width * height) return null;
    for (let i = 0; i < width * height; i++) { const ix = Math.min(raw[i]!, hival); for (let c = 0; c < 3; c++) out[i * 4 + c] = base.kind === "rgb" ? table[ix * 3 + c] ?? 0 : table[ix] ?? 0; out[i * 4 + 3] = 255; }
    return { width, height, data: out };
  }
  return null;
}

export async function recompressImages(doc: PDFDocument, level: Exclude<Level, "lossless"> | { maxPx: number; quality: number }, codec: ImageCodec, opts: { minBytes?: number; signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {}): Promise<CompressStats> {
  const { maxPx, quality } = typeof level === "string" ? LEVELS[level] : level, minBytes = opts.minBytes ?? 30_000;
  const stats: CompressStats = { images: 0, recompressed: 0, skipped: 0, savedByImages: 0 };
  const list: [PDFRef, PDFStream][] = [];
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) if (obj instanceof PDFStream && nameOf(obj.dict.lookup(N("Subtype"))) === "Image") list.push([ref, obj]);
  // soft masks must stay single-channel; a canvas can only write three-channel JPEG
  const masks = new Set(list.flatMap(([, s]) => [s.dict.get(N("SMask"))?.toString(), s.dict.get(N("Mask"))?.toString()]));
  stats.images = list.length;
  let done = 0;
  for (const [ref, stream] of list) {
    opts.signal?.throwIfAborted();
    opts.onProgress?.(done++, list.length);
    const d = stream.dict, before = stream.getContentsSize(), filters = filtersOf(d);
    const isMask = d.lookup(N("ImageMask"))?.toString() === "true";
    const skip = isMask || masks.has(ref.toString()) || before < minBytes || d.has(N("Decode")) || d.lookup(N("Mask")) instanceof PDFArray || d.has(N("SMaskInData")) || filters.some((f) => /^(JPXDecode|CCITTFaxDecode|CCF|JBIG2Decode)$/.test(f));
    if (skip) { stats.skipped++; continue; }
    const width = numOf(d.lookup(N("Width"))) ?? 0, height = numOf(d.lookup(N("Height"))) ?? 0, bpc = numOf(d.lookup(N("BitsPerComponent"))) ?? 8, csObj = d.lookup(N("ColorSpace")), cs = csKind(csObj);
    let raster: Raster | null = null;
    try {
      if (filters.length === 1 && filters[0] === "DCTDecode") {
        if (cs.kind === "cmyk" || cs.kind === "other") { stats.skipped++; continue; }
        raster = await codec.decodeJpeg((stream as unknown as PDFRawStream).contents);
      } else if (filters.every((f) => /^(FlateDecode|Fl|LZWDecode|RunLengthDecode|ASCII85Decode|ASCIIHexDecode)$/.test(f))) raster = rawToRaster(stream, width, height, bpc, cs, csObj);
    } catch { raster = null; }
    if (!raster) { stats.skipped++; continue; }
    const k = Math.min(1, maxPx / Math.max(raster.width, raster.height));
    if (k < 1) raster = await codec.scale(raster, Math.max(8, Math.round(raster.width * k)), Math.max(8, Math.round(raster.height * k)));
    const jpeg = await codec.encodeJpeg(raster, quality);
    if (jpeg.length > before * 0.85) { stats.skipped++; continue; }
    const nd = doc.context.obj({}) as unknown as { set(k: PDFName, v: unknown): void };
    for (const [key, val] of d.entries()) if (!["Filter", "DecodeParms", "DP", "F", "Length", "Width", "Height", "ColorSpace", "BitsPerComponent", "Decode", "Intent"].includes(key.decodeText())) nd.set(key, val);
    nd.set(N("Type"), N("XObject")); nd.set(N("Subtype"), N("Image"));
    nd.set(N("Filter"), N("DCTDecode")); nd.set(N("Width"), PDFNumber.of(raster.width)); nd.set(N("Height"), PDFNumber.of(raster.height));
    nd.set(N("ColorSpace"), N("DeviceRGB")); nd.set(N("BitsPerComponent"), PDFNumber.of(8));
    doc.context.assign(ref, PDFRawStream.of(nd as never, jpeg));
    stats.recompressed++; stats.savedByImages += before - jpeg.length;
  }
  opts.onProgress?.(list.length, list.length);
  return stats;
}

/** Whole pipeline on bytes. `codec` null = pictures are left alone. Returns the smaller of the original and the result. */
export async function compressPdf(bytes: Uint8Array, o: { level: Level; strip: boolean; codec: ImageCodec | null; minBytes?: number; signal?: AbortSignal; onProgress?: (done: number, total: number) => void }) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  let stats: CompressStats = { images: 0, recompressed: 0, skipped: 0, savedByImages: 0 };
  if (o.level !== "lossless" && o.codec) stats = await recompressImages(doc, o.level, o.codec, { minBytes: o.minBytes, signal: o.signal, onProgress: o.onProgress });
  if (o.strip) stripMetadata(doc);
  dropUnreachable(doc);
  const out = await doc.save({ useObjectStreams: true });
  return { bytes: out.length < bytes.length ? out : bytes, smaller: out.length < bytes.length, stats, resultSize: out.length };
}

/** From gentlest to harshest. The first rung that fits wins, so the file keeps as much quality as the target allows. */
export const SIZE_LADDER: { maxPx: number; quality: number }[] = [
  { maxPx: 2600, quality: 0.86 }, { maxPx: 2000, quality: 0.78 }, { maxPx: 1700, quality: 0.72 }, { maxPx: 1400, quality: 0.62 }, { maxPx: 1100, quality: 0.5 },
  { maxPx: 900, quality: 0.42 }, { maxPx: 720, quality: 0.34 }, { maxPx: 560, quality: 0.28 }, { maxPx: 420, quality: 0.22 },
];
export interface SizeResult { bytes: Uint8Array; fits: boolean; rung: number; rungs: number; stats: CompressStats; originalSize: number }
/** Finds the best-quality version at or under `target` bytes: first just tidy the file, then re-encode pictures down the ladder. If nothing fits, returns the smallest one tried. */
export async function compressToSize(bytes: Uint8Array, target: number, o: { codec: ImageCodec | null; strip: boolean; minBytes?: number; signal?: AbortSignal; onProgress?: (fraction: number, message: string) => void }): Promise<SizeResult> {
  const total = SIZE_LADDER.length + 1, attempt = async (params: { maxPx: number; quality: number } | null) => {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    let stats: CompressStats = { images: 0, recompressed: 0, skipped: 0, savedByImages: 0 };
    if (params && o.codec) stats = await recompressImages(doc, params, o.codec, { minBytes: o.minBytes, signal: o.signal });
    if (o.strip) stripMetadata(doc);
    dropUnreachable(doc);
    return { out: await doc.save({ useObjectStreams: true }), stats };
  };
  let best: { out: Uint8Array; stats: CompressStats; rung: number } | null = null, pictures = 0;
  for (let i = 0; i < total; i++) {
    o.signal?.throwIfAborted();
    o.onProgress?.(i / total, i === 0 ? "Tidying the file" : `Trying smaller pictures (${i} of ${total - 1})`);
    if (i > 0 && !o.codec) break;
    const r = await attempt(i === 0 ? null : SIZE_LADDER[i - 1]!);
    if (i > 0) pictures = Math.max(pictures, r.stats.images);
    if (!best || r.out.length < best.out.length) best = { ...r, rung: i };
    if (r.out.length <= target) { best = { ...r, rung: i }; break; }
    if (i > 0 && r.stats.recompressed === 0) break;   // nothing left to shrink: harsher settings cannot help
  }
  const b = best!, keepOriginal = b.out.length >= bytes.length;
  return { bytes: keepOriginal ? bytes : b.out, fits: (keepOriginal ? bytes.length : b.out.length) <= target, rung: b.rung, rungs: SIZE_LADDER.length, stats: { ...b.stats, images: Math.max(b.stats.images, pictures) }, originalSize: bytes.length };
}
