/** Small text-layout engine for the "make a PDF from text-like input" tools (standard PDF fonts only). */
import { PDFDocument, PDFFont, StandardFonts, rgb } from "pdf-lib";
import { ToolError } from "@flick/core";

export interface Style { bold?: boolean; italic?: boolean; mono?: boolean }
export interface Run extends Style { text: string }
export interface Block {
  runs: Run[];
  size: number;
  indent?: number;
  bullet?: string;
  before?: number;
  after?: number;
  /** Keep leading spaces and never drop blank lines (plain text, code). */
  pre?: boolean;
  /** Horizontal rule instead of text. */
  rule?: boolean;
  /** Grey background (code). */
  shade?: boolean;
  /** Vertical bar at the left (block quote). */
  quote?: boolean;
  keepWithNext?: boolean;
}

export type FontFamily = "sans" | "serif" | "mono";
export const PAGE_SIZES: Record<string, [number, number]> = {
  a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008], a3: [841.89, 1190.55], a5: [419.53, 595.28],
};

/** Everything the standard fonts can print (Windows-1252). */
const WIN_ANSI_HIGH = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const SUPPORTED = new Set<number>();
for (let c = 0x20; c <= 0x7e; c++) SUPPORTED.add(c);
for (let c = 0xa0; c <= 0xff; c++) if (c !== 0xad) SUPPORTED.add(c);
for (const ch of WIN_ANSI_HIGH) SUPPORTED.add(ch.codePointAt(0)!);
const SWAPS: Record<string, string> = { "­": "", "−": "-", "‐": "-", "‑": "-", "‒": "-", " ": " ", " ": " ", " ": " ", " ": " ", "​": "", "﻿": "", "→": "->", "←": "<-", "✓": "v", " ": " " };

/** Make text printable with standard fonts. Anything else becomes "?" and is counted. */
export function toPrintable(s: string, tally?: Set<string>): { text: string; replaced: number } {
  let out = "", replaced = 0;
  for (const ch of s.replace(/\r\n?/g, "\n").replace(/\t/g, "    ")) {
    const cp = ch.codePointAt(0)!;
    if (ch in SWAPS) { out += SWAPS[ch]; continue; }
    if (ch === "\n" || SUPPORTED.has(cp)) { out += ch; continue; }
    if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0)) continue;
    if (cp >= 0x300 && cp <= 0x36f) continue; // combining marks
    out += "?"; replaced++; tally?.add(ch);
  }
  return { text: out, replaced };
}

export interface Seg { text: string; run: Run; w: number }
export type Measure = (text: string, run: Style, size: number) => number;

/** Greedy word wrap. */
export function wrapBlock(b: Block, measure: Measure, width: number): Seg[][] {
  const lines: Seg[][] = [];
  let line: Seg[] = [], lw = 0;
  const flush = () => {
    while (line.length && /^\s+$/.test(line[line.length - 1]!.text)) line.pop();
    lines.push(line); line = []; lw = 0;
  };
  for (const run of b.runs) {
    for (const tok of run.text.split(/(\s+)/)) {
      if (!tok) continue;
      const w = measure(tok, run, b.size), ws = /^\s+$/.test(tok);
      if (ws) {
        if (!line.length && !b.pre) continue;
        if (line.length && lw + w > width) { flush(); continue; }
        line.push({ text: tok, run, w }); lw += w; continue;
      }
      if (lw + w <= width + 0.01) { line.push({ text: tok, run, w }); lw += w; continue; }
      if (line.some((s) => !/^\s+$/.test(s.text))) flush();
      if (w <= width) { line.push({ text: tok, run, w }); lw += w; continue; }
      // a single word wider than the line: break it by characters
      let chunk = "";
      for (const ch of tok) {
        if (chunk && measure(chunk + ch, run, b.size) > width - lw) {
          line.push({ text: chunk, run, w: measure(chunk, run, b.size) }); flush(); chunk = "";
        }
        chunk += ch;
      }
      if (chunk) { line.push({ text: chunk, run, w: measure(chunk, run, b.size) }); lw += measure(chunk, run, b.size); }
    }
  }
  if (line.length || !lines.length) flush();
  return lines;
}

export type Placed =
  | { t: "text"; x: number; y: number; size: number; text: string; run: Style }
  | { t: "rect"; x: number; y: number; w: number; h: number; grey: number }
  | { t: "rule"; x: number; y: number; w: number };
export interface Margins { l: number; r: number; t: number; b: number }

/** Flow blocks onto pages. y is measured from the top of the page. */
export function layoutBlocks(blocks: Block[], measure: Measure, page: [number, number], m: Margins, maxPages = 3000): Placed[][] {
  const pages: Placed[][] = [[]];
  const bottom = page[1] - m.b;
  let y = m.t;
  const newPage = () => { if (pages.length >= maxPages) throw new ToolError(`This would run past ${maxPages} pages. Split the input into smaller parts.`); pages.push([]); y = m.t; };
  for (const [bi, b] of blocks.entries()) {
    const lh = b.size * 1.28, indent = b.indent ?? 0, width = Math.max(20, page[0] - m.l - m.r - indent);
    if (y > m.t) y += b.before ?? 0;
    if (b.rule) {
      if (y + 12 > bottom) newPage();
      pages.at(-1)!.push({ t: "rule", x: m.l, y: y + 5, w: page[0] - m.l - m.r }); y += 12; continue;
    }
    const lines = wrapBlock(b, measure, width);
    const need = b.keepWithNext && blocks[bi + 1] ? lh * 2.6 : lh;
    if (y + need > bottom && y > m.t) newPage();
    for (const [li, ln] of lines.entries()) {
      if (y + lh > bottom && y > m.t) newPage();
      const pg = pages.at(-1)!;
      if (b.shade) pg.push({ t: "rect", x: m.l + indent - 3, y, w: width + 6, h: lh, grey: 0.94 });
      if (b.quote) pg.push({ t: "rect", x: m.l + indent - 9, y, w: 2.5, h: lh, grey: 0.7 });
      const base = y + lh * 0.78;
      if (li === 0 && b.bullet) {
        const bw = measure(b.bullet, {}, b.size);
        pg.push({ t: "text", x: m.l + indent - bw - 5, y: base, size: b.size, text: b.bullet, run: {} });
      }
      let x = m.l + indent;
      for (const s of ln) { pg.push({ t: "text", x, y: base, size: b.size, text: s.text, run: s.run }); x += s.w; }
      y += lh;
    }
    y += b.after ?? 0;
  }
  return pages;
}

export class FontSet {
  private cache = new Map<string, PDFFont>();
  constructor(private doc: PDFDocument, private family: FontFamily) {}
  private name(r: Style): StandardFonts {
    const b = !!r.bold, i = !!r.italic;
    if (r.mono || this.family === "mono") return b ? (i ? StandardFonts.CourierBoldOblique : StandardFonts.CourierBold) : i ? StandardFonts.CourierOblique : StandardFonts.Courier;
    if (this.family === "serif") return b ? (i ? StandardFonts.TimesRomanBoldItalic : StandardFonts.TimesRomanBold) : i ? StandardFonts.TimesRomanItalic : StandardFonts.TimesRoman;
    return b ? (i ? StandardFonts.HelveticaBoldOblique : StandardFonts.HelveticaBold) : i ? StandardFonts.HelveticaOblique : StandardFonts.Helvetica;
  }
  async load() { for (const b of [0, 1]) for (const i of [0, 1]) for (const m of [false, true]) await this.get({ bold: !!b, italic: !!i, mono: m }); return this; }
  async get(r: Style): Promise<PDFFont> {
    const n = this.name(r);
    let f = this.cache.get(n);
    if (!f) { f = await this.doc.embedFont(n); this.cache.set(n, f); }
    return f;
  }
  /** Synchronous after load(). */
  measure: Measure = (text, run, size) => this.cache.get(this.name(run))!.widthOfTextAtSize(text, size);
  fontFor(r: Style): PDFFont { return this.cache.get(this.name(r))!; }
}

export function drawPlaced(doc: PDFDocument, fonts: FontSet, items: Placed[], pageSize: [number, number], opts?: { footer?: string }) {
  const pg = doc.addPage(pageSize);
  for (const it of items) {
    if (it.t === "text") pg.drawText(it.text, { x: it.x, y: pageSize[1] - it.y, size: it.size, font: fonts.fontFor(it.run), color: rgb(0.1, 0.1, 0.1) });
    else if (it.t === "rect") pg.drawRectangle({ x: it.x, y: pageSize[1] - it.y - it.h, width: it.w, height: it.h, color: rgb(it.grey, it.grey, it.grey) });
    else pg.drawLine({ start: { x: it.x, y: pageSize[1] - it.y }, end: { x: it.x + it.w, y: pageSize[1] - it.y }, thickness: 0.7, color: rgb(0.6, 0.6, 0.6) });
  }
  if (opts?.footer) {
    const f = fonts.fontFor({}), w = f.widthOfTextAtSize(opts.footer, 9);
    pg.drawText(opts.footer, { x: (pageSize[0] - w) / 2, y: 18, size: 9, font: f, color: rgb(0.45, 0.45, 0.45) });
  }
  return pg;
}

export interface RenderOpts { blocks: Block[]; family?: FontFamily; page: [number, number]; marginPt: number; pageNumbers?: boolean; title?: string }
export interface Rendered { bytes: Uint8Array; pages: number; replaced: number; badChars: string[] }

/** Sanitise, lay out and write a PDF. */
export async function renderBlocksToPdf(o: RenderOpts): Promise<Rendered> {
  const tally = new Set<string>();
  let replaced = 0;
  const blocks = o.blocks.map((b) => ({
    ...b,
    runs: b.runs.map((r) => { const p = toPrintable(r.text, tally); replaced += p.replaced; return { ...r, text: p.text.replace(/\n/g, " ") }; }),
    bullet: b.bullet ? toPrintable(b.bullet).text : undefined,
  }));
  const printable = blocks.reduce((n, b) => n + b.runs.reduce((m, r) => m + r.text.replace(/\s/g, "").length, 0), 0);
  if (replaced > 10 && replaced > printable / 2) throw new ToolError(`Most of this text uses characters this tool cannot print (such as ${[...tally].slice(0, 6).join(" ")}), so the PDF would be full of question marks. It handles Latin alphabets only.`);
  const doc = await PDFDocument.create();
  doc.setProducer("Flick");
  if (o.title) doc.setTitle(toPrintable(o.title).text);
  const fonts = await new FontSet(doc, o.family ?? "sans").load();
  const m = Math.max(24, o.marginPt);
  if (o.page[0] - 2 * m < 60 || o.page[1] - 2 * m < 60) throw new ToolError("The margin is too large for this page size.");
  const pages = layoutBlocks(blocks, fonts.measure, o.page, { l: m, r: m, t: m, b: m });
  pages.forEach((items, i) => drawPlaced(doc, fonts, items, o.page, o.pageNumbers ? { footer: `${i + 1} / ${pages.length}` } : undefined));
  return { bytes: await doc.save(), pages: pages.length, replaced, badChars: [...tally].slice(0, 12) };
}

/** One-line note about characters the standard fonts cannot print. */
export const unsupportedNote = (r: Rendered) =>
  r.replaced ? `${r.replaced} character${r.replaced === 1 ? "" : "s"} the PDF's standard fonts cannot print (such as ${r.badChars.join(" ")}) became "?".` : "";
