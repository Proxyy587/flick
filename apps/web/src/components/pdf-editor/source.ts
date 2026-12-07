"use client";
/** Loading PDFs for the editor (pdf.js on the main thread) and reading what is on a page: sizes, text lines, colours. */
import { ToolError } from "@gizmobit/core";
import { loadPdfJs, openPdf } from "@gizmobit/tools/src/pdfjs";
import type { FontFamily } from "@gizmobit/tools/src/pdf-edit";

export type PdfDoc = Awaited<ReturnType<typeof openPdf>>;
export type PdfPage = Awaited<ReturnType<PdfDoc["getPage"]>>;
export interface Source { id: number; name: string; bytes: Uint8Array; pdf: PdfDoc; sizes: { w: number; h: number }[] }

export async function loadSource(id: number, name: string, bytes: Uint8Array): Promise<Source> {
  if (!/%PDF-/.test(new TextDecoder("latin1").decode(bytes.subarray(0, 1024)))) throw new ToolError(`${name} is not a PDF.`);
  const pdf = await openPdf(bytes, name);
  const sizes: { w: number; h: number }[] = [];
  for (let i = 1; i <= pdf.numPages; i++) { const v = (await pdf.getPage(i)).getViewport({ scale: 1 }); sizes.push({ w: v.width, h: v.height }); }
  return { id, name, bytes, pdf, sizes };
}

export interface TextLine { x: number; y: number; w: number; h: number; baseline: number; size: number; text: string; font: FontFamily; bold: boolean; italic: boolean }

/** Horizontal text on the page, merged into lines, in the page's upright view (points, y down). Rotated text is skipped. */
export async function textLines(page: PdfPage): Promise<TextLine[]> {
  const pdfjs = await loadPdfJs(), vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  const lines: (TextLine & { end: number })[] = [];
  let cur: (TextLine & { end: number }) | null = null;
  for (const it of tc.items as { str: string; transform: number[]; width: number; height: number; fontName: string; hasEOL?: boolean }[]) {
    if (typeof it.str !== "string" || !it.transform) continue;
    const t = pdfjs.Util.transform(vp.transform, it.transform) as number[];
    const size = Math.hypot(t[2]!, t[3]!), skewed = Math.abs(t[1]!) > size * 0.02 || Math.abs(t[2]!) > size * 0.02;
    if (!it.str.trim() && !cur) continue;
    if (skewed || size < 1) { cur = null; continue; }
    const x = t[4]!, base = t[5]!, w = it.width * vp.scale;
    if (cur && Math.abs(cur.baseline - base) < cur.size * 0.3 && x - cur.end < cur.size * 1.5 && x > cur.x - 1) {
      const gap = x - cur.end;
      cur.text += (gap > cur.size * 0.18 && !cur.text.endsWith(" ") && !it.str.startsWith(" ") ? " " : "") + it.str;
      cur.end = Math.max(cur.end, x + w); cur.w = cur.end - cur.x; cur.size = Math.max(cur.size, size);
    } else {
      if (cur && cur.text.trim()) lines.push(cur);
      const st = tc.styles[it.fontName] as { fontFamily?: string } | undefined;
      const [bold, italic, family] = fontTraits(page, it.fontName, st?.fontFamily);
      cur = { x, y: base - size * 0.9, w, h: size * 1.15, baseline: base, size, text: it.str, font: family, bold, italic, end: x + w };
    }
    if (it.hasEOL && cur) { if (cur.text.trim()) lines.push(cur); cur = null; }
  }
  if (cur && cur.text.trim()) lines.push(cur);
  return lines.map(({ end: _e, ...l }) => ({ ...l, text: l.text.replace(/\s+$/, ""), y: l.baseline - l.size * 0.95, h: l.size * 1.2 }));
}
function fontTraits(page: PdfPage, fontName: string, generic?: string): [boolean, boolean, FontFamily] {
  let real = "";
  try { const f = (page.commonObjs as { has(id: string): boolean; get(id: string): { name?: string } }); if (f.has(fontName)) real = f.get(fontName)?.name ?? ""; } catch { /* font not loaded yet */ }
  const n = `${real} ${fontName}`.toLowerCase();
  const family: FontFamily = /courier|mono|consol|menlo/.test(n) || generic === "monospace" ? "mono" : /times|serif|georgia|garamond|palatino|minion|cambria|book/.test(n) && !/sans/.test(n) || generic === "serif" ? "serif" : "sans";
  return [/bold|black|heavy|semibold|demi/.test(n), /italic|oblique/.test(n), family];
}

/** The page colour around a box and the ink colour inside it, read from the rendered canvas. Returns hex strings. */
export function sampleColors(canvas: HTMLCanvasElement, scaleToCanvas: number, box: { x: number; y: number; w: number; h: number }): { bg: string; ink: string } {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { bg: "#ffffff", ink: "#000000" };
  const px = Math.max(0, Math.floor((box.x - 3) * scaleToCanvas)), py = Math.max(0, Math.floor((box.y - 3) * scaleToCanvas));
  const pw = Math.min(canvas.width - px, Math.ceil((box.w + 6) * scaleToCanvas)), ph = Math.min(canvas.height - py, Math.ceil((box.h + 6) * scaleToCanvas));
  if (pw <= 0 || ph <= 0) return { bg: "#ffffff", ink: "#000000" };
  let data: Uint8ClampedArray;
  try { data = ctx.getImageData(px, py, pw, ph).data; } catch { return { bg: "#ffffff", ink: "#000000" }; }
  const at = (x: number, y: number) => { const i = (y * pw + x) * 4; return [data[i]!, data[i + 1]!, data[i + 2]!] as const; };
  // background: most common colour on the outer ring
  const counts = new Map<number, number>(), ring = Math.max(1, Math.floor(1.5 * scaleToCanvas));
  const q = (v: number) => v >> 3;
  for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
    if (x >= ring && x < pw - ring && y >= ring && y < ph - ring) continue;
    const [r, g, b] = at(x, y), k = (q(r) << 10) | (q(g) << 5) | q(b); counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  let best = 0, bestN = -1; for (const [k, n] of counts) if (n > bestN) { best = k; bestN = n; }
  const bg: [number, number, number] = [((best >> 10) & 31) * 8 + 4, ((best >> 5) & 31) * 8 + 4, (best & 31) * 8 + 4];
  // ink: the colour farthest from the background inside the box (average of the farthest few)
  const far: { d: number; c: readonly [number, number, number] }[] = [];
  for (let y = ring; y < ph - ring; y++) for (let x = ring; x < pw - ring; x++) { const c = at(x, y), d = (c[0] - bg[0]) ** 2 + (c[1] - bg[1]) ** 2 + (c[2] - bg[2]) ** 2; if (d > 900) far.push({ d, c }); }
  far.sort((a, b) => b.d - a.d);
  const top = far.slice(0, Math.max(1, Math.floor(far.length * 0.15)));
  const ink = top.length ? [0, 1, 2].map((i) => Math.round(top.reduce((s, f) => s + f.c[i]!, 0) / top.length)) : [0, 0, 0];
  const hex = (c: number[]) => "#" + c.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");
  return { bg: hex([...bg]), ink: hex(ink) };
}
