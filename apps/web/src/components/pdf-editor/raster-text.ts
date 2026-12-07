"use client";
/** Draws text the PDF standard fonts cannot show (other alphabets, emoji) as a transparent PNG, using the system fonts. Passed to the exporter. */
import { CSS_FONT, LINE_HEIGHT, lineX, wrapText, type RasterText, type TextAnnot } from "@gizmobit/tools/src/pdf-edit";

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
