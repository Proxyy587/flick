/** Page-geometry helpers for the PDF page tools (pure maths plus pdf-lib placement). */
import { PDFDocument, PDFEmbeddedPage, PDFPage, degrees } from "pdf-lib";
import { ToolError, type FileInput } from "@gizmobit/core";

export interface Box { x: number; y: number; w: number; h: number }

/** Largest rectangle of aspect w:h that fits in the cell, centred. */
export function fitBox(w: number, h: number, cell: Box, stretch = false): Box {
  if (stretch) return { ...cell };
  const s = Math.min(cell.w / w, cell.h / h);
  return { x: cell.x + (cell.w - w * s) / 2, y: cell.y + (cell.h - h * s) / 2, w: w * s, h: h * s };
}

/** Grid for N pages per sheet: columns, rows, and whether the sheet should be landscape. */
export function nUpGrid(n: number): { cols: number; rows: number; landscape: boolean } {
  const g: Record<number, [number, number, boolean]> = { 2: [2, 1, true], 4: [2, 2, false], 6: [3, 2, true], 9: [3, 3, false], 16: [4, 4, false] };
  const e = g[n];
  if (!e) throw new ToolError("Choose 2, 4, 6, 9 or 16 pages per sheet.");
  return { cols: e[0], rows: e[1], landscape: e[2] };
}

/** Cell rectangles (PDF coordinates, origin bottom-left) in reading order, left to right then down. */
export function gridCells(sheetW: number, sheetH: number, cols: number, rows: number, margin: number, gap: number, columnMajor = false): Box[] {
  const cw = (sheetW - 2 * margin - gap * (cols - 1)) / cols, ch = (sheetH - 2 * margin - gap * (rows - 1)) / rows;
  const cells: Box[] = [];
  const at = (c: number, r: number): Box => ({ x: margin + c * (cw + gap), y: sheetH - margin - (r + 1) * ch - r * gap, w: cw, h: ch });
  if (columnMajor) for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) cells.push(at(c, r));
  else for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push(at(c, r));
  return cells;
}

/** Saddle-stitch imposition. Each side is [left, right] page index (-1 = blank). Sides alternate front, back. */
export function bookletOrder(pageCount: number, rightToLeft = false): [number, number][] {
  const n = Math.ceil(pageCount / 4) * 4;
  const idx = (i: number) => (i < pageCount ? i : -1);
  const sides: [number, number][] = [];
  for (let s = 0; s < n / 4; s++) {
    sides.push([idx(n - 1 - 2 * s), idx(2 * s)], [idx(2 * s + 1), idx(n - 2 - 2 * s)]);
  }
  return rightToLeft ? sides.map(([a, b]) => [b, a] as [number, number]) : sides;
}

/** Odd or even 1-based pages as zero-based indices. */
export function parityPages(total: number, which: "odd" | "even"): number[] {
  const out: number[] = [];
  for (let i = which === "odd" ? 0 : 1; i < total; i += 2) out.push(i);
  return out;
}

/** Interleave fronts and backs: f1,b1,f2,b2... Backs given in scan order; pass reverseBacks when the stack was flipped. */
export function interleave<T>(fronts: T[], backs: T[], reverseBacks: boolean): T[] {
  if (fronts.length !== backs.length) throw new ToolError(`The fronts have ${fronts.length} pages but the backs have ${backs.length}. They need the same number.`);
  const b = reverseBacks ? [...backs].reverse() : backs;
  return fronts.flatMap((f, i) => [f, b[i]!]);
}

/** Bounding box of non-background pixels in RGBA data, or null for a blank page. */
export function contentBounds(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, threshold = 245): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (rgba[i + 3]! < 10) continue;
      if (rgba[i]! < threshold || rgba[i + 1]! < threshold || rgba[i + 2]! < threshold) {
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

export const MM = 72 / 25.4;
export const UNIT_TO_PT: Record<string, number> = { mm: MM, cm: MM * 10, in: 72, pt: 1 };

export interface EmbeddedSource { emb: PDFEmbeddedPage | null; w: number; h: number; rotation: number }

/** Embed a source page (its visible crop box) and report its size as a viewer would show it (rotation applied). */
export async function embedSource(target: PDFDocument, page: PDFPage): Promise<EmbeddedSource> {
  const cb = page.getCropBox();
  const rot = ((page.getRotation().angle % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  let emb: PDFEmbeddedPage | null = null;
  // a page with no content stream cannot be embedded; it is simply blank
  if (page.node.Contents()) emb = await target.embedPage(page, { left: cb.x, bottom: cb.y, right: cb.x + cb.width, top: cb.y + cb.height });
  return { emb, w: swap ? cb.height : cb.width, h: swap ? cb.width : cb.height, rotation: rot };
}

/** Draw an embedded page into `box` (PDF coordinates), keeping the page's own /Rotate. The box is exactly the drawn size. */
export function drawSource(page: PDFPage, s: EmbeddedSource, box: Box) {
  if (!s.emb) return;
  const swap = s.rotation === 90 || s.rotation === 270;
  const sx = box.w / s.w, sy = box.h / s.h;
  const xs = swap ? sy : sx, ys = swap ? sx : sy;
  const [ox, oy] =
    s.rotation === 0 ? [box.x, box.y]
    : s.rotation === 90 ? [box.x, box.y + box.h]
    : s.rotation === 180 ? [box.x + box.w, box.y + box.h]
    : [box.x + box.w, box.y];
  page.drawPage(s.emb, { x: ox, y: oy, xScale: xs, yScale: ys, rotate: degrees(-s.rotation) });
}

export async function loadPdfFile(f: FileInput, maxBytes = 200 * 1024 * 1024): Promise<PDFDocument> {
  if (f.size > maxBytes) throw new ToolError(`${f.name} is larger than 200 MB, which is more than this tool handles safely.`);
  try { return await PDFDocument.load(f.bytes, { ignoreEncryption: false, updateMetadata: false }); }
  catch (e) {
    if (/encrypted/i.test((e as Error).message)) throw new ToolError(`${f.name} is password-protected. Remove the password first.`);
    throw new ToolError(`${f.name} could not be read as a PDF. It may be damaged.`);
  }
}

/** Reading-time estimate and counts for a piece of text. */
export function countText(s: string) {
  const words = s.match(/[^\s]+/g)?.length ?? 0;
  const chars = s.replace(/\s/g, "").length;
  return { words, characters: s.length, charactersNoSpaces: chars, lines: s ? s.split(/\n/).length : 0 };
}
export const readingMinutes = (words: number, wpm = 238) => words / wpm;
