"use client";
/** Draws text the PDF standard fonts cannot show (other alphabets, emoji) as a transparent PNG, using the system fonts. Passed to the exporter. */
import { CSS_FONT, LINE_HEIGHT, lineX, wrapText, type RasterPage, type RasterText, type TextAnnot } from "@gizmobit/tools/src/pdf-edit";

export async function rasterText(a: TextAnnot): Promise<RasterText | null> {
  const scale = 3, size = Math.max(1, a.size), font = `${a.italic ? "italic " : ""}${a.bold ? "700 " : "400 "}${size * scale}px ${CSS_FONT[a.font]}`;
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return null;
  probe.font = font;
  const lines = wrapText(a.text, Math.max(a.w, size), (s) => probe.measureText(s).width / scale);
  const width = Math.ceil(Math.max(a.w, 1) * scale), height = Math.ceil(lines.length * size * LINE_HEIGHT * scale);
  const c = document.createElement("canvas"); c.width = width; c.height = height;
  const ctx = c.getContext("2d"); if (!ctx) return null;
  ctx.font = font; ctx.fillStyle = a.color; ctx.textBaseline = "alphabetic";
  lines.forEach((l, i) => {
    const w = ctx.measureText(l).width / scale, x = (lineX(a.align, 0, a.w, w)) * scale, base = (i * LINE_HEIGHT + 0.8555) * size * scale;
    ctx.fillText(l, x, base);
    if (a.underline) ctx.fillRect(x, base + size * scale * 0.1, w * scale, Math.max(1, size * scale / 16));
  });
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  return blob ? { data: new Uint8Array(await blob.arrayBuffer()), mime: "image/png", scale } : null;
}

/** One page as a picture, with the given boxes painted over it. The page is drawn upright (its own /Rotate applied) at about 190 dpi. */
export async function rasterPage(source: import("./source").Source, pageIndex: number, boxes: { x: number; y: number; w: number; h: number; color: string }[]): Promise<RasterPage> {
  const page = await source.pdf.getPage(pageIndex + 1), base = page.getViewport({ scale: 1 }), scale = Math.min(2.6, 4000 / Math.max(base.width, base.height));
  const vp = page.getViewport({ scale }), c = document.createElement("canvas"); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const ctx = c.getContext("2d"); if (!ctx) throw new Error("This browser cannot draw the page for redaction.");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  const { loadPdfJs } = await import("@gizmobit/tools/src/pdfjs"), pdfjs = await loadPdfJs();
  await page.render({ canvas: c, canvasContext: ctx, viewport: vp, annotationMode: pdfjs.AnnotationMode.ENABLE } as never).promise;
  for (const b of boxes) { ctx.fillStyle = b.color; ctx.fillRect(Math.floor(b.x * scale) - 1, Math.floor(b.y * scale) - 1, Math.ceil(b.w * scale) + 2, Math.ceil(b.h * scale) + 2); }
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.9));
  if (!blob) throw new Error("The page could not be turned into a picture.");
  return { data: new Uint8Array(await blob.arrayBuffer()), mime: "image/jpeg" };
}
