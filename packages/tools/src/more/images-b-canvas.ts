/** Browser-only adapter for images-b: decode and encode through canvas, draw text. Everything else is pure. */
import { ToolError, type FileInput } from "@gizmobit/core";
import { decodeGif } from "./images-b-gif";
import { decodePng, encodePng, flatten, isGif, isPng, MAXPX, pngSize, type Bitmap, type RGBA, type TextJob } from "./images-b-core";
import { normalizeSvg, svgSize } from "./images-b-gen";

const NEEDS = "This browser can't process images here. Try a recent Chrome, Edge, Firefox or Safari.";
const hasCanvas = () => typeof OffscreenCanvas !== "undefined";

export const isSvgFile = (f: FileInput) => f.type === "image/svg+xml" || /\.svg$/i.test(f.name);

function fromCanvas(c: OffscreenCanvas): Bitmap {
  const d = c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
  return { w: c.width, h: c.height, data: new Uint8ClampedArray(d.data) };
}
function toCanvas(b: Bitmap): OffscreenCanvas {
  const c = new OffscreenCanvas(b.w, b.h);
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(b.data), b.w, b.h), 0, 0);
  return c;
}

/** Rasterise SVG markup at an exact size. */
export async function rasterizeSvg(svg: string, w: number, h: number): Promise<Bitmap> {
  if (!hasCanvas() || typeof Image === "undefined") throw new ToolError(NEEDS);
  const url = URL.createObjectURL(new Blob([normalizeSvg(svg, w, h)], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error("bad svg")); img.src = url; });
    const c = new OffscreenCanvas(Math.round(w), Math.round(h));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return fromCanvas(c);
  } catch (e) {
    if (e instanceof ToolError) throw e;
    throw new ToolError("That SVG could not be drawn. It may be damaged or use features this browser blocks.");
  } finally { URL.revokeObjectURL(url); }
}

/** Decode any image the browser can read. PNG and GIF are decoded by our own code first. */
export async function decodeImage(f: FileInput, svgMaxSide = 1024): Promise<Bitmap> {
  const ps = pngSize(f.bytes);
  if (ps && ps[0] * ps[1] > MAXPX) throw new ToolError(`${f.name} is larger than 100 megapixels and could use all your memory.`);
  if (isPng(f.bytes)) { const b = decodePng(f.bytes); if (b) return b; }
  if (isGif(f.bytes)) { try { return decodeGif(f.bytes, 1).frames[0]!.bitmap; } catch { /* fall through to the browser */ } }
  if (isSvgFile(f)) {
    const text = new TextDecoder().decode(f.bytes), [w, h] = svgSize(text), s = svgMaxSide / Math.max(w, h);
    return rasterizeSvg(text, Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
  }
  if (typeof createImageBitmap === "undefined" || !hasCanvas()) throw new ToolError(NEEDS);
  try {
    const bmp = await createImageBitmap(new Blob([f.bytes as BlobPart]), { imageOrientation: "from-image" });
    if (bmp.width * bmp.height > MAXPX) { bmp.close(); throw new ToolError(`${f.name} is larger than 100 megapixels and could use all your memory.`); }
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    c.getContext("2d")!.drawImage(bmp, 0, 0);
    bmp.close();
    return fromCanvas(c);
  } catch (e) {
    if (e instanceof ToolError) throw e;
    const avif = /avif/i.test(f.type) || /\.avif$/i.test(f.name);
    throw new ToolError(avif ? `${f.name} is an AVIF image and this browser can't read AVIF yet. Try a recent Chrome, Edge, Firefox or Safari.` : `${f.name} could not be read as an image. It may be damaged or an unsupported format.`);
  }
}

export const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
/** PNG is written by our own encoder; JPEG and WebP use the browser (transparent areas are put on `bg` for JPEG). */
export async function encodeImage(b: Bitmap, mime: string, quality = 0.92, bg: RGBA = [255, 255, 255, 255]): Promise<Uint8Array> {
  if (mime === "image/png") return encodePng(b);
  if (!hasCanvas()) throw new ToolError(NEEDS);
  const src = mime === "image/jpeg" ? flatten(b, bg) : b, blob = await toCanvas(src).convertToBlob({ type: mime, quality });
  if (blob.type !== mime) throw new ToolError(`This browser can't save ${(EXT[mime] ?? mime).toUpperCase()} files. Choose PNG or JPG instead.`);
  return new Uint8Array(await blob.arrayBuffer());
}

const FAMILIES: Record<string, string> = {
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  impact: 'Impact, "Arial Black", "Helvetica Neue", Arial, sans-serif', rounded: '"Arial Rounded MT Bold", "Trebuchet MS", system-ui, sans-serif',
};
export const FONT_OPTIONS = [{ value: "sans", label: "Sans-serif" }, { value: "serif", label: "Serif" }, { value: "mono", label: "Monospace" }, { value: "impact", label: "Bold (meme style)" }, { value: "rounded", label: "Rounded" }];
const fontOf = (t: Pick<TextJob, "size" | "weight" | "family">) => `${t.weight ?? "400"} ${Math.max(1, t.size)}px ${FAMILIES[t.family ?? "sans"] ?? t.family}`;

/** A measuring function for a font at a given size. */
export function textMeasurer(family: string, weight = "400"): (s: string, size: number) => number {
  if (!hasCanvas()) throw new ToolError(NEEDS);
  const g = new OffscreenCanvas(8, 8).getContext("2d")!;
  return (s, size) => { g.font = fontOf({ size, weight, family }); return g.measureText(s).width; };
}
/** Draw text jobs onto a copy of the bitmap. */
export function renderTexts(b: Bitmap, jobs: TextJob[]): Bitmap {
  if (!jobs.length) return b;
  if (!hasCanvas()) throw new ToolError(NEEDS);
  const c = toCanvas(b), g = c.getContext("2d")!;
  g.textAlign = "left"; g.lineJoin = "round";
  for (const t of jobs) {
    g.font = fontOf(t); g.textAlign = t.align ?? "left"; g.textBaseline = t.baseline ?? "alphabetic";
    if (t.strokeColor && (t.strokeWidth ?? 0) > 0) { g.strokeStyle = t.strokeColor; g.lineWidth = t.strokeWidth!; g.strokeText(t.text, t.x, t.y); }
    g.fillStyle = t.color; g.fillText(t.text, t.x, t.y);
  }
  return fromCanvas(c);
}
