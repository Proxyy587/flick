import { PDFDocument, rgb } from "pdf-lib";
import { ToolError, throwIfAborted, type FileInput, type OptionField, type Options, type ToolContext, type ToolDefinition, type ToolInput } from "@flick/core";
import { MAX_TEXT, defineTool, formatBytes, needText, optB, optN, optS } from "../util";
import { MAX_PDF_BYTES, loadDoc, parseRanges } from "../pdf";
import { dropUnreachable } from "../pdf-edit/cleanup";
import { openPdf } from "../pdfjs";
import { FontSet, PAGE_SIZES, layoutBlocks, drawPlaced, renderBlocksToPdf, toPrintable, unsupportedNote, type Block, type FontFamily, type Rendered } from "./pdf-b-layout";
import { docxToBlocks, headingBlock, htmlToBlocks, markdownToBlocks, readPptx, type Deck } from "./pdf-b-parse";
import { MM, UNIT_TO_PT, bookletOrder, contentBounds, countText, drawSource, embedSource, fitBox, gridCells, interleave, loadPdfFile, nUpGrid, parityPages, readingMinutes, type Box } from "./pdf-b-pages";

const PDF = { mime: ["application/pdf"] };
const PDF_MIME = "application/pdf";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const stem = (n: string) => n.replace(/\.[^.\\/]+$/, "") || "document";
const outName = (n: string, suffix: string) => n.replace(/\.pdf$/i, "") + suffix + ".pdf";
const pdfOut = (name: string, bytes: Uint8Array) => ({ name, mime: PDF_MIME, bytes });

function pdfFiles(i: ToolInput, min = 1, max = 1): FileInput[] {
  const f = i.files ?? [];
  if (f.length < min) throw new ToolError(min === 1 ? "Add a PDF first." : `Add ${min === 2 ? "two" : min} PDFs first.`);
  if (f.length > max) throw new ToolError(`This tool takes ${max === 1 ? "one PDF" : `up to ${max} PDFs`}.`);
  return f;
}

const PAGE_OPTS = [{ value: "a4", label: "A4" }, { value: "letter", label: "US Letter" }, { value: "legal", label: "US Legal" }, { value: "a5", label: "A5" }, { value: "a3", label: "A3" }];
const pageOpt = (def = "a4", label = "Page size"): OptionField => ({ kind: "select", key: "page", label, default: def, options: PAGE_OPTS });
const pageSizeOf = (o: Options, key = "page"): [number, number] => PAGE_SIZES[optS(o, key)] ?? PAGE_SIZES.a4!;
const unitOpt = (): OptionField => ({ kind: "select", key: "unit", label: "Measure in", default: "mm", options: [{ value: "mm", label: "Millimetres" }, { value: "cm", label: "Centimetres" }, { value: "in", label: "Inches" }, { value: "pt", label: "Points" }] });
const unitPt = (o: Options) => UNIT_TO_PT[optS(o, "unit")] ?? MM;

function decodeUtf8(b: Uint8Array): string {
  return new TextDecoder("utf-8").decode(b).replace(/^﻿/, "");
}
/** Typed text wins; otherwise the first dropped text file. */
function sourceText(input: ToolInput, what: string): { text: string; name: string } {
  if (input.text?.trim()) {
    if (input.text.length > MAX_TEXT) throw new ToolError("That is more than 5 MB of text. Split it and try again.");
    return { text: input.text, name: "document" };
  }
  const f = input.files?.[0];
  if (f) {
    if (f.size > MAX_TEXT) throw new ToolError(`${f.name} is more than 5 MB. Split it and try again.`);
    const text = decodeUtf8(f.bytes);
    if (!text.trim()) throw new ToolError(`${f.name} is empty.`);
    return { text, name: stem(f.name) };
  }
  return { text: needText(input, what), name: "document" };
}

const textLike = { text: true, mime: ["text/"], max: 1 };
const baseOptions = (size = 11): OptionField[] => [
  pageOpt(),
  { kind: "number", key: "fontSize", label: "Text size (points)", default: size, min: 6, max: 36, step: 1 },
  { kind: "number", key: "margin", label: "Page margin (mm)", default: 20, min: 8, max: 60, step: 1 },
  { kind: "boolean", key: "pageNumbers", label: "Add page numbers", default: true },
];
function finish(r: Rendered, name: string, extra: Record<string, string | number> = {}) {
  const note = unsupportedNote(r);
  return { files: [pdfOut(name, r.bytes)], ...(note ? { text: note } : {}), meta: { pages: r.pages, size: formatBytes(r.bytes.length), ...(r.replaced ? { "characters replaced": r.replaced } : {}), ...extra } };
}
const baseSize = (o: Options) => Math.min(36, Math.max(6, optN(o, "fontSize") || 11));
const marginPt = (o: Options) => (optN(o, "margin") || 20) * MM;

/* ---------------- Text to PDF ---------------- */

export function textToBlocks(text: string, size: number): Block[] {
  return text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n").map((ln) => ({ runs: ln ? [{ text: ln }] : [], size, pre: true }));
}

export const textToPdf = defineTool({
  id: "text-to-pdf", name: "Text to PDF", category: "pdf", alsoIn: ["text"],
  description: "Turn plain text into a paginated PDF. Latin alphabets only; other characters print as ?.", keywords: ["text to pdf", "txt to pdf", "plain text", "make pdf", "print text", "convert"],
  accepts: textLike, processing: "local",
  options: [...baseOptions(), { kind: "select", key: "font", label: "Font", default: "sans", options: [{ value: "sans", label: "Sans-serif (Helvetica)" }, { value: "serif", label: "Serif (Times)" }, { value: "mono", label: "Monospace (Courier)" }] }],
  async run(input, o) {
    const src = sourceText(input, "some text");
    const r = await renderBlocksToPdf({ blocks: textToBlocks(src.text, baseSize(o)), family: optS(o, "font") as FontFamily, page: pageSizeOf(o), marginPt: marginPt(o), pageNumbers: optB(o, "pageNumbers"), title: src.name });
    return finish(r, src.name + ".pdf");
  },
});

/* ---------------- Markdown to PDF ---------------- */

export const markdownToPdf = defineTool({
  id: "markdown-to-pdf", name: "Markdown to PDF", category: "pdf", alsoIn: ["text"],
  description: "Make a styled PDF from Markdown: headings, lists, quotes and code. Latin alphabets only.", keywords: ["markdown", "md to pdf", "readme", "document", "headings", "convert"],
  accepts: textLike, processing: "local",
  options: [...baseOptions(), { kind: "select", key: "font", label: "Body font", default: "sans", options: [{ value: "sans", label: "Sans-serif (Helvetica)" }, { value: "serif", label: "Serif (Times)" }] }],
  async run(input, o) {
    const src = sourceText(input, "some Markdown");
    const blocks = markdownToBlocks(src.text, baseSize(o));
    if (!blocks.length) throw new ToolError("There is no readable text in that Markdown.");
    const r = await renderBlocksToPdf({ blocks, family: optS(o, "font") as FontFamily, page: pageSizeOf(o), marginPt: marginPt(o), pageNumbers: optB(o, "pageNumbers"), title: src.name });
    return finish(r, src.name + ".pdf");
  },
});

/* ---------------- HTML to PDF ---------------- */

export const htmlToPdf = defineTool({
  id: "html-to-pdf", name: "HTML to PDF", category: "pdf", alsoIn: ["developer"],
  description: "Print the text of an HTML page as a PDF. No styles, scripts or pictures; Latin alphabets only.", keywords: ["html to pdf", "web page", "print html", "convert html", "strip tags"],
  accepts: textLike, processing: "local",
  options: [...baseOptions(), { kind: "select", key: "font", label: "Body font", default: "sans", options: [{ value: "sans", label: "Sans-serif (Helvetica)" }, { value: "serif", label: "Serif (Times)" }] }],
  async run(input, o) {
    const src = sourceText(input, "some HTML");
    const blocks = htmlToBlocks(src.text, baseSize(o));
    if (!blocks.length) throw new ToolError("No readable text was found in that HTML.");
    const r = await renderBlocksToPdf({ blocks, family: optS(o, "font") as FontFamily, page: pageSizeOf(o), marginPt: marginPt(o), pageNumbers: optB(o, "pageNumbers"), title: src.name });
    return finish(r, src.name + ".pdf");
  },
});

/* ---------------- Word to PDF ---------------- */

export const wordToPdf = defineTool({
  id: "word-to-pdf", name: "Word to PDF", category: "pdf",
  description: "DOCX to PDF with selectable text. No pictures or table layout; Latin alphabets only.", keywords: ["word to pdf", "docx", "microsoft word", "convert document"],
  accepts: { mime: [DOCX_MIME], min: 1, max: 1 }, processing: "local",
  options: [pageOpt(), { kind: "number", key: "fontSize", label: "Body text size (points)", default: 11, min: 6, max: 36, step: 1 }, { kind: "number", key: "margin", label: "Page margin (mm)", default: 20, min: 8, max: 60, step: 1 }, { kind: "select", key: "font", label: "Font", default: "sans", options: [{ value: "sans", label: "Sans-serif (Helvetica)" }, { value: "serif", label: "Serif (Times)" }] }, { kind: "boolean", key: "pageNumbers", label: "Add page numbers", default: false }],
  async run(input, o) {
    const f = pdfFilesAny(input);
    if (f.size > 100 * 1024 * 1024) throw new ToolError(`${f.name} is larger than 100 MB.`);
    const blocks = docxToBlocks(f.bytes, baseSize(o));
    const r = await renderBlocksToPdf({ blocks, family: optS(o, "font") as FontFamily, page: pageSizeOf(o), marginPt: marginPt(o), pageNumbers: optB(o, "pageNumbers"), title: stem(f.name) });
    const imgNote = "Pictures, shapes and exact table layout are not reproduced; tables become rows of text.";
    const done = finish(r, stem(f.name) + ".pdf");
    return { ...done, text: [done.text, imgNote].filter(Boolean).join("\n") };
  },
});
function pdfFilesAny(i: ToolInput): FileInput {
  const f = i.files ?? [];
  if (!f.length) throw new ToolError("Add a file first.");
  if (f.length > 1) throw new ToolError("This tool takes one file at a time.");
  return f[0]!;
}

/* ---------------- PowerPoint to PDF ---------------- */

const SCALES = [1, 0.85, 0.72, 0.6, 0.5, 0.42, 0.35, 0.3];
export async function renderDeck(deck: Deck, title: string): Promise<{ bytes: Uint8Array; pages: number; slides: number; spilled: number; replaced: number; badChars: string[] }> {
  const doc = await PDFDocument.create();
  doc.setProducer("Flick"); doc.setTitle(toPrintable(title).text);
  const fonts = await new FontSet(doc, "sans").load();
  const page: [number, number] = [deck.width, deck.height], m = Math.max(24, Math.min(deck.width, deck.height) * 0.07);
  const tally = new Set<string>();
  let replaced = 0, spilled = 0, pages = 0;
  const clean = (s: string) => { const p = toPrintable(s, tally); replaced += p.replaced; return p.text.replace(/\n/g, " "); };
  for (const slide of deck.slides) {
    const texts = slide.shapes.map((s) => ({ title: s.title, paragraphs: s.paragraphs.map((p) => ({ ...p, text: clean(p.text) })) }));
    let placed = layoutBlocks([], fonts.measure, page, { l: m, r: m, t: m, b: m });
    for (const [k, sc] of SCALES.entries()) {
      const blocks: Block[] = [];
      for (const sh of texts) for (const p of sh.paragraphs) {
        if (sh.title) blocks.push({ ...headingBlock(1, [{ text: p.text }], 15 * sc), size: 30 * sc, before: 0, after: 10 * sc });
        else blocks.push({ runs: [{ text: p.text, bold: p.bold || undefined }], size: 18 * sc, indent: p.bullet ? 22 * sc : 0, bullet: p.bullet ? "•" : undefined, after: 6 * sc });
      }
      placed = layoutBlocks(blocks, fonts.measure, page, { l: m, r: m, t: m, b: m });
      if (placed.length === 1 || k === SCALES.length - 1) break;
    }
    if (placed.length > 1) spilled++;
    for (const items of placed) { drawPlaced(doc, fonts, items, page); pages++; }
  }
  return { bytes: await doc.save(), pages, slides: deck.slides.length, spilled, replaced, badChars: [...tally].slice(0, 12) };
}

export const powerpointToPdf = defineTool({
  id: "powerpoint-to-pdf", name: "PowerPoint to PDF", category: "pdf",
  description: "PPTX to PDF, one page per slide with its text. Pictures, shapes and themes are not drawn.", keywords: ["powerpoint", "pptx", "slides to pdf", "presentation", "deck", "convert"],
  accepts: { mime: [PPTX_MIME], min: 1, max: 1 }, processing: "local", options: [],
  async run(input) {
    const f = pdfFilesAny(input);
    if (f.size > 150 * 1024 * 1024) throw new ToolError(`${f.name} is larger than 150 MB.`);
    const deck = readPptx(f.bytes);
    if (!deck.slides.some((s) => s.shapes.length)) throw new ToolError("No text was found on any slide. The deck may contain only pictures.");
    const r = await renderDeck(deck, stem(f.name));
    const notes = ["Only slide text is drawn, in reading order. Pictures, shapes, charts, backgrounds and theme fonts are not."];
    if (r.spilled) notes.push(`${r.spilled} slide${r.spilled === 1 ? " had" : "s had"} more text than fits and continue${r.spilled === 1 ? "s" : ""} on extra pages.`);
    if (r.replaced) notes.push(`${r.replaced} characters the standard fonts cannot print (such as ${r.badChars.join(" ")}) became "?".`);
    return { files: [pdfOut(stem(f.name) + ".pdf", r.bytes)], text: notes.join("\n"), meta: { slides: r.slides, pages: r.pages, size: formatBytes(r.bytes.length) } };
  },
});

/* ---------------- Reading text out of PDFs ---------------- */

interface TextItem { str: string; transform: number[]; height: number; width: number; hasEOL?: boolean }
export interface PdfLine { text: string; size: number; y: number; x: number }

/** Group pdf.js text items into visual lines. */
export function itemsToLines(items: TextItem[]): PdfLine[] {
  const lines: (PdfLine & { chars: number; maxSize: number; endX: number })[] = [];
  for (const it of items) {
    if (typeof it.str !== "string" || !it.transform) continue;
    const size = Math.abs(it.height) || Math.hypot(it.transform[2]!, it.transform[3]!) || 10;
    const x = it.transform[4]!, y = it.transform[5]!;
    let ln = lines.at(-1);
    if (!ln || Math.abs(ln.y - y) > Math.max(2, Math.min(ln.maxSize, size) * 0.5)) {
      if (!it.str.trim()) continue;
      ln = { text: "", size, y, x, chars: 0, maxSize: size, endX: x };
      lines.push(ln);
    }
    const gap = x - ln.endX;
    if (ln.text && gap > size * 0.2 && !/\s$/.test(ln.text) && !/^\s/.test(it.str)) ln.text += " ";
    ln.text += it.str;
    ln.endX = x + (it.width || 0);
    const n = it.str.trim().length;
    if (n >= ln.chars) { ln.size = size; ln.chars = n; }
    ln.maxSize = Math.max(ln.maxSize, size);
  }
  return lines.map((l) => ({ text: l.text.replace(/\s+/g, " ").trim(), size: l.size, y: l.y, x: l.x })).filter((l) => l.text);
}

export async function readPdfLines(f: FileInput, ctx: ToolContext): Promise<{ pages: PdfLine[][]; texts: string[] }> {
  if (f.size > MAX_PDF_BYTES) throw new ToolError(`${f.name} is larger than 200 MB.`);
  const doc = await openPdf(f.bytes, f.name);
  const pages: PdfLine[][] = [], texts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    throwIfAborted(ctx);
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const items = (tc.items as unknown as TextItem[]).filter((x) => typeof x.str === "string");
    pages.push(itemsToLines(items));
    let t = "";
    for (const it of items) t += it.str + (it.hasEOL ? "\n" : "");
    texts.push(t.trim());
    ctx.onProgress(i / doc.numPages, `Page ${i} of ${doc.numPages}`);
    page.cleanup();
  }
  if (!texts.some(Boolean)) throw new ToolError("This PDF has no text layer. It is probably scanned: open it in Image to Text (OCR), which reads PDFs and can make a searchable copy.");
  return { pages, texts };
}

/* ---------------- PDF Word Counter ---------------- */

export function wordCountReport(texts: string[], wpm: number, perPage: boolean) {
  const per = texts.map((t) => countText(t));
  const total = per.reduce((a, c) => ({ words: a.words + c.words, characters: a.characters + c.characters, charactersNoSpaces: a.charactersNoSpaces + c.charactersNoSpaces, lines: a.lines + c.lines }), { words: 0, characters: 0, charactersNoSpaces: 0, lines: 0 });
  const mins = readingMinutes(total.words, wpm);
  const reading = mins < 1 ? "under 1 minute" : mins < 60 ? `about ${Math.round(mins)} minute${Math.round(mins) === 1 ? "" : "s"}` : `about ${Math.floor(mins / 60)} h ${Math.round(mins % 60)} min`;
  const lines = [`Words:                 ${total.words}`, `Characters:            ${total.characters}`, `Characters (no spaces): ${total.charactersNoSpaces}`, `Pages:                 ${texts.length}`, `Reading time:          ${reading} at ${wpm} words/minute`];
  if (perPage) { lines.push("", "Page   Words   Characters"); per.forEach((p, i) => lines.push(`${String(i + 1).padEnd(7)}${String(p.words).padEnd(8)}${p.characters}`)); }
  return { text: lines.join("\n"), total, per, reading };
}

export const pdfWordCounter = defineTool({
  id: "pdf-word-counter", name: "PDF Word Counter", category: "pdf", alsoIn: ["text"],
  description: "Count words and characters in a PDF's text, with reading time and a count per page.", keywords: ["word count", "character count", "reading time", "pdf", "pages", "length"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [{ kind: "number", key: "wpm", label: "Reading speed (words per minute)", default: 238, min: 60, max: 600, step: 1 }, { kind: "boolean", key: "perPage", label: "Show a count for each page", default: true }],
  async run(input, o, ctx) {
    const f = pdfFiles(input)[0]!;
    const { texts } = await readPdfLines(f, ctx);
    const r = wordCountReport(texts, Math.max(60, optN(o, "wpm") || 238), optB(o, "perPage"));
    return { text: r.text, meta: { words: r.total.words, characters: r.total.characters, pages: texts.length, "reading time": r.reading } };
  },
});

/* ---------------- PDF to HTML ---------------- */

export function linesToHtml(pages: PdfLine[][], title: string): string {
  const weight = new Map<number, number>();
  for (const p of pages) for (const l of p) { const k = Math.round(l.size * 2) / 2; weight.set(k, (weight.get(k) ?? 0) + l.text.length); }
  const body = [...weight.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
  const out: string[] = [];
  pages.forEach((lines, pi) => {
    out.push(`<section id="page-${pi + 1}">`);
    let para: string[] = [], list: { ordered: boolean; items: string[] } | null = null, lastY = 0, lastSize = 0;
    const closePara = () => { if (para.length) out.push(`<p>${para.join(" ")}</p>`); para = []; };
    const closeList = () => { if (list) { const t = list.ordered ? "ol" : "ul"; out.push(`<${t}>${list.items.map((i) => `<li>${i}</li>`).join("")}</${t}>`); list = null; } };
    for (const l of lines) {
      const ratio = l.size / body;
      const level = ratio >= 1.7 ? 1 : ratio >= 1.35 ? 2 : ratio >= 1.15 ? 3 : 0;
      const bullet = l.text.match(/^[•●▪\-–*·]\s+(.*)$/), num = l.text.match(/^\d{1,3}[.)]\s+(.*)$/);
      if (level) { closePara(); closeList(); out.push(`<h${level}>${esc(l.text)}</h${level}>`); }
      else if (bullet || num) {
        closePara();
        const ordered = !bullet;
        if (list && list.ordered !== ordered) closeList();
        (list ??= { ordered, items: [] }).items.push(esc((bullet ?? num)![1]!));
      } else {
        closeList();
        if (para.length && (Math.abs(lastY - l.y) > Math.max(l.size, lastSize) * 1.8)) closePara();
        para.push(esc(l.text));
      }
      lastY = l.y; lastSize = l.size;
    }
    closePara(); closeList();
    out.push("</section>");
  });
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(title)}</title>\n<style>body{font-family:system-ui,sans-serif;line-height:1.55;max-width:46rem;margin:2rem auto;padding:0 1rem}section{margin-bottom:2.5rem;padding-bottom:1rem;border-bottom:1px solid #ddd}</style>\n</head>\n<body>\n${out.join("\n")}\n</body>\n</html>\n`;
}

export const pdfToHtml = defineTool({
  id: "pdf-to-html", name: "PDF to HTML", category: "pdf", alsoIn: ["developer"],
  description: "Turn a PDF's text into simple HTML with headings, paragraphs and lists. No layout or images.", keywords: ["pdf to html", "html", "convert", "web page", "text layer", "headings"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local", options: [],
  async run(input, _o, ctx) {
    const f = pdfFiles(input)[0]!;
    const { pages } = await readPdfLines(f, ctx);
    const html = linesToHtml(pages, stem(f.name));
    return { text: html, files: [{ name: stem(f.name) + ".html", mime: "text/html", bytes: new TextEncoder().encode(html) }], meta: { pages: pages.length, size: formatBytes(html.length) } };
  },
});

/* ---------------- Render pages to PNG / JPG / WebP ---------------- */

/** Scale so a page never exceeds `maxPixels`. */
export function safeScale(w: number, h: number, scale: number, maxPixels = 40_000_000): number {
  const s = Math.min(4, Math.max(0.5, scale || 2));
  return w * h * s * s > maxPixels ? s * Math.sqrt(maxPixels / (w * h * s * s)) : s;
}

function renderTool(id: string, name: string, mime: string, ext: string, description: string, keywords: string[], lossy: boolean): ToolDefinition {
  return defineTool({
    id, name, category: "pdf", alsoIn: ["images"], description, keywords, needsBrowser: true, processing: "local",
    accepts: { ...PDF, min: 1, max: 1 },
    options: [
      { kind: "number", key: "scale", label: "Scale (2 = about 144 dpi)", default: 2, min: 0.5, max: 4, step: 0.5 },
      { kind: "text", key: "pages", label: "Pages (blank = all)", default: "", placeholder: "1-3, 5" },
      ...(lossy ? [{ kind: "number", key: "quality", label: "Quality (1-100)", default: 90, min: 1, max: 100, step: 1 } as OptionField] : []),
    ],
    async run(input, o, ctx) {
      if (typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't draw PDF pages here. Try a recent Chrome, Edge, Firefox or Safari.");
      const f = pdfFiles(input)[0]!;
      const doc = await openPdf(f.bytes, f.name, true);
      const idx = optS(o, "pages").trim() ? [...new Set(parseRanges(optS(o, "pages"), doc.numPages))] : Array.from({ length: doc.numPages }, (_, i) => i);
      if (idx.length > 200) throw new ToolError("That is more than 200 pages. Pick a range.");
      const q = Math.min(1, Math.max(0.01, (optN(o, "quality") || 90) / 100)), base = stem(f.name), out = [];
      for (const [n, i] of idx.entries()) {
        throwIfAborted(ctx);
        const page = await doc.getPage(i + 1);
        const v0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: safeScale(v0.width, v0.height, optN(o, "scale")) });
        const canvas = new OffscreenCanvas(Math.ceil(vp.width), Math.ceil(vp.height)), g = canvas.getContext("2d")!;
        g.fillStyle = "#ffffff"; g.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas: canvas as never, canvasContext: g as never, viewport: vp }).promise;
        const blob = await canvas.convertToBlob({ type: mime, quality: q });
        if (blob.type !== mime) throw new ToolError(`This browser can't save ${ext.toUpperCase()} images. Try PNG or JPG instead.`);
        out.push({ name: `${base}-page-${i + 1}.${ext}`, mime, bytes: new Uint8Array(await blob.arrayBuffer()) });
        ctx.onProgress((n + 1) / idx.length, `Page ${i + 1}`);
        page.cleanup();
      }
      return { files: out, meta: { pages: out.length, "source pages": doc.numPages } };
    },
  });
}
export const pdfToPng = renderTool("pdf-to-png", "PDF to PNG", "image/png", "png", "Turn each PDF page into a sharp PNG picture.", ["pdf to png", "png", "page to image", "export pages", "screenshot"], false);
export const pdfToJpg = renderTool("pdf-to-jpg", "PDF to JPG", "image/jpeg", "jpg", "Turn each PDF page into a JPG picture you can share or upload.", ["pdf to jpg", "jpeg", "page to image", "export pages", "photo"], true);
export const pdfToWebp = renderTool("pdf-to-webp", "PDF to WebP", "image/webp", "webp", "Turn each PDF page into a small WebP picture.", ["pdf to webp", "webp", "page to image", "export pages", "small images"], true);

/* ---------------- Odd or Even pages ---------------- */

export const pdfOddEven = defineTool({
  id: "pdf-odd-even-pages", name: "Extract Odd or Even Pages", category: "pdf",
  description: "Pull out the odd or even pages of a PDF, handy for double-sided scans.", keywords: ["odd pages", "even pages", "duplex", "double sided", "split", "extract"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [
    { kind: "select", key: "which", label: "Pages to keep", default: "odd", options: [{ value: "odd", label: "Odd pages (1, 3, 5...)" }, { value: "even", label: "Even pages (2, 4, 6...)" }, { value: "both", label: "Both, as two files" }] },
    { kind: "boolean", key: "reverse", label: "Reverse the page order", default: false },
  ],
  async run(input, o) {
    const f = pdfFiles(input)[0]!, src = await loadDoc(f), n = src.getPageCount();
    const which = optS(o, "which") === "even" ? ["even" as const] : optS(o, "which") === "both" ? ["odd" as const, "even" as const] : ["odd" as const];
    const files = [];
    const meta: Record<string, string | number> = { "source pages": n };
    for (const w of which) {
      let idx = parityPages(n, w);
      if (!idx.length && which.length > 1) continue;
      if (!idx.length) throw new ToolError(`This PDF has only one page, so there are no ${w} pages.`);
      if (optB(o, "reverse")) idx = idx.reverse();
      const d = await PDFDocument.create();
      for (const p of await d.copyPages(src, idx)) d.addPage(p);
      dropUnreachable(d);
      files.push(pdfOut(outName(f.name, `-${w}`), await d.save()));
      meta[`${w} pages`] = idx.length;
    }
    return { files, meta };
  },
});

/* ---------------- N-up ---------------- */

export const pdfNUp = defineTool({
  id: "pdf-n-up", name: "N-up PDF (Pages per Sheet)", category: "pdf",
  description: "Put 2, 4, 6, 9 or 16 pages on each sheet to save paper or make handouts.", keywords: ["n-up", "pages per sheet", "handout", "multiple pages", "thumbnails", "save paper", "2-up", "4-up"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [
    { kind: "select", key: "per", label: "Pages per sheet", default: "4", options: ["2", "4", "6", "9", "16"].map((v) => ({ value: v, label: v })) },
    pageOpt("a4", "Sheet size"),
    { kind: "select", key: "orient", label: "Sheet direction", default: "auto", options: [{ value: "auto", label: "Automatic" }, { value: "portrait", label: "Portrait" }, { value: "landscape", label: "Landscape" }] },
    { kind: "select", key: "order", label: "Page order", default: "across", options: [{ value: "across", label: "Left to right, then down" }, { value: "down", label: "Top to bottom, then across" }] },
    { kind: "boolean", key: "border", label: "Draw a thin border around each page", default: true },
    { kind: "number", key: "margin", label: "Sheet margin (mm)", default: 8, min: 0, max: 40, step: 1 },
    { kind: "number", key: "gap", label: "Gap between pages (mm)", default: 4, min: 0, max: 30, step: 1 },
  ],
  async run(input, o, ctx) {
    const f = pdfFiles(input)[0]!, src = await loadPdfFile(f);
    const per = Number(optS(o, "per")), grid = nUpGrid(per);
    const [pw, ph] = pageSizeOf(o);
    const land = optS(o, "orient") === "landscape" || (optS(o, "orient") !== "portrait" && grid.landscape);
    const sheet: [number, number] = land ? [Math.max(pw, ph), Math.min(pw, ph)] : [Math.min(pw, ph), Math.max(pw, ph)];
    const cells = gridCells(sheet[0], sheet[1], grid.cols, grid.rows, optN(o, "margin") * MM, optN(o, "gap") * MM, optS(o, "order") === "down");
    const out = await PDFDocument.create();
    out.setProducer("Flick");
    const pages = src.getPages();
    for (let s = 0; s < pages.length; s += per) {
      throwIfAborted(ctx);
      const sh = out.addPage(sheet);
      for (let k = 0; k < per && s + k < pages.length; k++) {
        const e = await embedSource(out, pages[s + k]!);
        const box = fitBox(e.w, e.h, cells[k]!);
        drawSource(sh, e, box);
        if (optB(o, "border")) sh.drawRectangle({ x: box.x, y: box.y, width: box.w, height: box.h, borderColor: rgb(0.55, 0.55, 0.55), borderWidth: 0.5 });
      }
      ctx.onProgress(Math.min(1, (s + per) / pages.length));
    }
    const bytes = await out.save();
    return { files: [pdfOut(outName(f.name, `-${per}up`), bytes)], meta: { "source pages": pages.length, sheets: out.getPageCount(), size: formatBytes(bytes.length) } };
  },
});

/* ---------------- Booklet ---------------- */

export const pdfBooklet = defineTool({
  id: "pdf-booklet-maker", name: "PDF Booklet Maker", category: "pdf",
  description: "Reorder pages two to a sheet so a double-sided print folds into a booklet.", keywords: ["booklet", "imposition", "fold", "saddle stitch", "print", "zine", "duplex"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [
    { kind: "select", key: "sheet", label: "Sheet size (landscape)", default: "same", options: [{ value: "same", label: "Two pages wide, no scaling" }, ...PAGE_OPTS] },
    { kind: "boolean", key: "rtl", label: "Right-to-left binding (e.g. Arabic, Hebrew, manga)", default: false },
    { kind: "boolean", key: "border", label: "Draw a thin fold guide", default: false },
  ],
  async run(input, o, ctx) {
    const f = pdfFiles(input)[0]!, src = await loadPdfFile(f), pages = src.getPages();
    const sides = bookletOrder(pages.length, optB(o, "rtl"));
    const out = await PDFDocument.create();
    out.setProducer("Flick");
    let sheet: [number, number];
    if (optS(o, "sheet") === "same") {
      const sizes = pages.map((p) => { const r = p.getRotation().angle % 180 ? [p.getCropBox().height, p.getCropBox().width] : [p.getCropBox().width, p.getCropBox().height]; return r as [number, number]; });
      sheet = [2 * Math.max(...sizes.map((s) => s[0])), Math.max(...sizes.map((s) => s[1]))];
    } else { const [a, b] = pageSizeOf(o, "sheet"); sheet = [Math.max(a, b), Math.min(a, b)]; }
    const cache = new Map<number, Awaited<ReturnType<typeof embedSource>>>();
    const get = async (i: number) => { let e = cache.get(i); if (!e) { e = await embedSource(out, pages[i]!); cache.set(i, e); } return e; };
    for (const [si, [l, r]] of sides.entries()) {
      throwIfAborted(ctx);
      const sh = out.addPage(sheet);
      const halves: Box[] = [{ x: 0, y: 0, w: sheet[0] / 2, h: sheet[1] }, { x: sheet[0] / 2, y: 0, w: sheet[0] / 2, h: sheet[1] }];
      for (const [k, idx] of [l, r].entries()) if (idx >= 0) { const e = await get(idx); drawSource(sh, e, fitBox(e.w, e.h, halves[k]!)); }
      if (optB(o, "border")) sh.drawLine({ start: { x: sheet[0] / 2, y: 0 }, end: { x: sheet[0] / 2, y: sheet[1] }, thickness: 0.4, color: rgb(0.75, 0.75, 0.75), dashArray: [3, 3] });
      ctx.onProgress((si + 1) / sides.length);
    }
    const bytes = await out.save();
    return {
      files: [pdfOut(outName(f.name, "-booklet"), bytes)],
      text: `Print all ${sides.length} sides double-sided, flipping on the short edge, then fold the stack in half.${pages.length % 4 ? ` ${4 * Math.ceil(pages.length / 4) - pages.length} blank page(s) were added at the end to fill the last sheet.` : ""}`,
      meta: { "source pages": pages.length, "sheets of paper": sides.length / 2, sides: sides.length, size: formatBytes(bytes.length) },
    };
  },
});

/* ---------------- Crop ---------------- */

export interface Insets { top: number; right: number; bottom: number; left: number }
/** Margins as seen on screen -> margins in the page's own unrotated space. */
export function unrotateInsets(v: Insets, rotation: number): Insets {
  const r = ((rotation % 360) + 360) % 360;
  if (r === 90) return { left: v.top, top: v.right, right: v.bottom, bottom: v.left };
  if (r === 180) return { left: v.right, right: v.left, top: v.bottom, bottom: v.top };
  if (r === 270) return { left: v.bottom, top: v.left, right: v.top, bottom: v.right };
  return v;
}

export const pdfCrop = defineTool({
  id: "pdf-crop", name: "Crop PDF", category: "pdf",
  description: "Trim page margins by a set amount, or detect the content and cut the white space.", keywords: ["crop", "trim", "margins", "white space", "remove borders", "resize page"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "mode", label: "How to crop", default: "manual", options: [{ value: "manual", label: "Cut a fixed amount from each side" }, { value: "auto", label: "Automatic: trim to the content (needs a browser)" }] },
    unitOpt(),
    { kind: "number", key: "top", label: "Cut from top", default: 10, min: 0, step: 1 },
    { kind: "number", key: "right", label: "Cut from right", default: 10, min: 0, step: 1 },
    { kind: "number", key: "bottom", label: "Cut from bottom", default: 10, min: 0, step: 1 },
    { kind: "number", key: "left", label: "Cut from left", default: 10, min: 0, step: 1 },
    { kind: "number", key: "padding", label: "Automatic: space to keep around content", default: 3, min: 0, step: 1 },
    { kind: "boolean", key: "same", label: "Automatic: use one crop for every page", default: true },
    { kind: "text", key: "pages", label: "Pages (blank = all)", default: "", placeholder: "1-3, 5" },
  ],
  async run(input, o, ctx) {
    const f = pdfFiles(input)[0]!, d = await loadDoc(f), n = d.getPageCount();
    const idx = optS(o, "pages").trim() ? [...new Set(parseRanges(optS(o, "pages"), n))] : d.getPageIndices();
    const u = unitPt(o);
    const boxes = new Map<number, Box>();
    if (optS(o, "mode") === "auto") {
      if (typeof OffscreenCanvas === "undefined") throw new ToolError("Automatic cropping needs a recent browser that can draw PDF pages. Use the fixed-amount mode instead.");
      const doc = await openPdf(f.bytes, f.name, true);
      const pad = Math.max(0, optN(o, "padding")) * u;
      for (const [k, i] of idx.entries()) {
        throwIfAborted(ctx);
        const pg = await doc.getPage(i + 1), view = pg.view as number[];
        const vw = view[2]! - view[0]!, vh = view[3]! - view[1]!, sc = Math.min(2, 1000 / Math.max(vw, vh));
        const vp = pg.getViewport({ scale: sc, rotation: 0 });
        const cv = new OffscreenCanvas(Math.ceil(vp.width), Math.ceil(vp.height)), g = cv.getContext("2d", { willReadFrequently: true })!;
        g.fillStyle = "#ffffff"; g.fillRect(0, 0, cv.width, cv.height);
        await pg.render({ canvas: cv as never, canvasContext: g as never, viewport: vp }).promise;
        const b = contentBounds(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height);
        if (b) boxes.set(i, { x: view[0]! + b.x0 / sc - pad, y: view[3]! - b.y1 / sc - pad, w: (b.x1 - b.x0) / sc + 2 * pad, h: (b.y1 - b.y0) / sc + 2 * pad });
        ctx.onProgress((k + 1) / idx.length, `Page ${i + 1}`);
        pg.cleanup();
      }
      if (!boxes.size) throw new ToolError("Those pages look blank, so there is no content to crop to.");
      if (optB(o, "same")) {
        const all = [...boxes.values()], x0 = Math.min(...all.map((b) => b.x)), y0 = Math.min(...all.map((b) => b.y)), x1 = Math.max(...all.map((b) => b.x + b.w)), y1 = Math.max(...all.map((b) => b.y + b.h));
        for (const i of idx) boxes.set(i, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      }
    } else {
      const v: Insets = { top: optN(o, "top") * u, right: optN(o, "right") * u, bottom: optN(o, "bottom") * u, left: optN(o, "left") * u };
      if (Object.values(v).some((x) => x < 0 || !Number.isFinite(x))) throw new ToolError("Crop amounts cannot be negative.");
      for (const i of idx) {
        const p = d.getPage(i), cb = p.getCropBox(), m = unrotateInsets(v, p.getRotation().angle);
        const w = cb.width - m.left - m.right, h = cb.height - m.top - m.bottom;
        if (w < 10 || h < 10) throw new ToolError(`Page ${i + 1} would be left with almost nothing. Use smaller crop amounts.`);
        boxes.set(i, { x: cb.x + m.left, y: cb.y + m.bottom, w, h });
      }
    }
    for (const [i, b] of boxes) {
      const p = d.getPage(i), cb = p.getCropBox();
      const x = Math.max(b.x, cb.x), y = Math.max(b.y, cb.y), w = Math.min(b.x + b.w, cb.x + cb.width) - x, h = Math.min(b.y + b.h, cb.y + cb.height) - y;
      p.setCropBox(x, y, w, h); p.setMediaBox(x, y, w, h);
    }
    const bytes = await d.save();
    return { files: [pdfOut(outName(f.name, "-cropped"), bytes)], text: "Pages were cropped to the new size. The trimmed area is hidden from view but may still exist inside the file.", meta: { "pages cropped": boxes.size, size: formatBytes(bytes.length) } };
  },
});

/* ---------------- Resize pages ---------------- */

export function targetSheet(size: [number, number], orient: string, srcW: number, srcH: number): [number, number] {
  const lo = Math.min(...size), hi = Math.max(...size);
  const landscape = orient === "landscape" || (orient !== "portrait" && srcW > srcH);
  return landscape ? [hi, lo] : [lo, hi];
}

export const pdfResizePages = defineTool({
  id: "pdf-resize-pages", name: "Resize PDF Pages", category: "pdf",
  description: "Scale every page to A4, Letter, A3, A5 or Legal, keeping proportions by default.", keywords: ["resize pdf", "page size", "a4", "letter", "scale", "change paper size", "legal", "a3"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [
    pageOpt("a4", "New page size"),
    { kind: "select", key: "orient", label: "Page direction", default: "auto", options: [{ value: "auto", label: "Keep each page's direction" }, { value: "portrait", label: "All portrait" }, { value: "landscape", label: "All landscape" }] },
    { kind: "select", key: "fit", label: "Scaling", default: "fit", options: [{ value: "fit", label: "Fit inside, keep proportions" }, { value: "stretch", label: "Stretch to fill (may distort)" }] },
  ],
  async run(input, o, ctx) {
    const f = pdfFiles(input)[0]!, src = await loadPdfFile(f), pages = src.getPages();
    const out = await PDFDocument.create();
    out.setProducer("Flick");
    for (const [i, p] of pages.entries()) {
      throwIfAborted(ctx);
      const e = await embedSource(out, p), size = targetSheet(pageSizeOf(o), optS(o, "orient"), e.w, e.h);
      const pg = out.addPage(size);
      drawSource(pg, e, fitBox(e.w, e.h, { x: 0, y: 0, w: size[0], h: size[1] }, optS(o, "fit") === "stretch"));
      ctx.onProgress((i + 1) / pages.length);
    }
    const bytes = await out.save();
    return { files: [pdfOut(outName(f.name, `-${optS(o, "page")}`), bytes)], meta: { pages: pages.length, size: formatBytes(bytes.length) } };
  },
});

/* ---------------- Add margins ---------------- */

export const pdfAddMargins = defineTool({
  id: "pdf-add-margins", name: "Add Margins to PDF", category: "pdf",
  description: "Add blank space around each page for binding, hole punching or handwritten notes.", keywords: ["add margins", "white space", "binding", "notes", "border", "padding", "bigger page"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [
    unitOpt(),
    { kind: "number", key: "top", label: "Add to top", default: 10, min: 0, step: 1 },
    { kind: "number", key: "right", label: "Add to right", default: 10, min: 0, step: 1 },
    { kind: "number", key: "bottom", label: "Add to bottom", default: 10, min: 0, step: 1 },
    { kind: "number", key: "left", label: "Add to left", default: 25, min: 0, step: 1 },
    { kind: "boolean", key: "mirror", label: "Double-sided: swap left and right on even pages", default: false },
  ],
  async run(input, o, ctx) {
    const f = pdfFiles(input)[0]!, src = await loadPdfFile(f), pages = src.getPages(), u = unitPt(o);
    const m = { t: optN(o, "top") * u, r: optN(o, "right") * u, b: optN(o, "bottom") * u, l: optN(o, "left") * u };
    if (Object.values(m).some((x) => x < 0 || !Number.isFinite(x)) || m.t + m.r + m.b + m.l <= 0) throw new ToolError("Enter a margin greater than zero for at least one side.");
    const out = await PDFDocument.create();
    out.setProducer("Flick");
    for (const [i, p] of pages.entries()) {
      throwIfAborted(ctx);
      const e = await embedSource(out, p);
      const flip = optB(o, "mirror") && i % 2 === 1, l = flip ? m.r : m.l, r = flip ? m.l : m.r;
      const pg = out.addPage([e.w + l + r, e.h + m.t + m.b]);
      drawSource(pg, e, { x: l, y: m.b, w: e.w, h: e.h });
      ctx.onProgress((i + 1) / pages.length);
    }
    const bytes = await out.save();
    return { files: [pdfOut(outName(f.name, "-margins"), bytes)], meta: { pages: pages.length, size: formatBytes(bytes.length) } };
  },
});

/* ---------------- Merge front & back scans ---------------- */

export const pdfMergeFrontBack = defineTool({
  id: "pdf-merge-front-back", name: "Merge Front & Back Scans", category: "pdf",
  description: "Interleave a PDF of front sides with a PDF of back sides into one correct document.", keywords: ["interleave", "front back", "duplex scan", "double sided", "merge scans", "collate", "odd even"],
  accepts: { ...PDF, min: 2, max: 2 }, processing: "local",
  options: [{ kind: "boolean", key: "reverse", label: "The back scans are in reverse order (stack was flipped over)", default: true }],
  async run(input, o) {
    const fs = pdfFiles(input, 2, 2);
    const a = await loadDoc(fs[0]!), b = await loadDoc(fs[1]!);
    const out = await PDFDocument.create();
    out.setProducer("Flick");
    const order = interleave(await out.copyPages(a, a.getPageIndices()), await out.copyPages(b, b.getPageIndices()), optB(o, "reverse"));
    for (const p of order) out.addPage(p);
    dropUnreachable(out);
    const bytes = await out.save();
    return { files: [pdfOut(outName(fs[0]!.name, "-merged"), bytes)], text: `Order: the first file is used for fronts, the second for backs${optB(o, "reverse") ? " (read from the last page to the first)" : ""}. If the pages come out wrong, swap the two files or flip the reverse option.`, meta: { pages: order.length, size: formatBytes(bytes.length) } };
  },
});

export const pdfBTools: ToolDefinition[] = [
  textToPdf, markdownToPdf, wordToPdf, powerpointToPdf, htmlToPdf, pdfWordCounter, pdfToHtml,
  pdfToWebp, pdfToJpg, pdfToPng, pdfOddEven, pdfNUp, pdfBooklet, pdfCrop, pdfResizePages, pdfAddMargins, pdfMergeFrontBack,
];
