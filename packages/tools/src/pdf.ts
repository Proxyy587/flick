import { PDFDocument, degrees } from "pdf-lib";
import { ToolError, throwIfAborted, type FileInput, type ToolInput } from "@flick/core";
import { defineTool, formatBytes, optN, optS } from "./util";
import { openPdf } from "./pdfjs";
import { stripMetadata } from "./more/pdf-a-core";
import { dropUnreachable } from "./pdf-edit/cleanup";

export const MAX_PDF_BYTES = 200 * 1024 * 1024;

/** "1-3, 5, 8-" -> zero-based indices, validated against page count. */
export function parseRanges(spec: string, total: number): number[] {
  const out: number[] = [];
  for (const raw of spec.replace(/[\u2012-\u2015\u2212]/g, "-").split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = raw.match(/^(\d*)\s*-\s*(\d*)$/) ?? raw.match(/^(\d+)$/);
    if (!m) throw new ToolError(`"${raw}" is not a page or range. Use something like 1-3, 5, 8-.`);
    const a = m[2] === undefined ? Number(m[1]) : m[1] === "" ? 1 : Number(m[1]);
    const b = m[2] === undefined ? a : m[2] === "" ? total : Number(m[2]);
    if (a < 1 || b < 1 || a > total || b > total) throw new ToolError(`Page ${a > total || a < 1 ? a : b} is outside this ${total}-page document.`);
    if (a <= b) for (let i = a; i <= b; i++) out.push(i - 1); else for (let i = a; i >= b; i--) out.push(i - 1);
  }
  if (!out.length) throw new ToolError("Enter at least one page.");
  return out;
}

/** Opens a PDF for editing and turns every way it can fail into a plain message. Shared by all the pdf-lib based tools. */
export async function loadDoc(f: FileInput, o: { allowEmpty?: boolean } = {}): Promise<PDFDocument> {
  if (Math.max(f.size, f.bytes.length) > MAX_PDF_BYTES) throw new ToolError(`${f.name} is larger than 200 MB, which is more than this tool handles safely.`);
  const damaged = `${f.name} could not be read as a PDF. It may be damaged or not a PDF at all; Repair PDF can often recover a damaged one.`;
  let doc: PDFDocument, pages: number;
  try {
    doc = await PDFDocument.load(f.bytes, { ignoreEncryption: false, updateMetadata: false });
    pages = doc.getPages().length;
  } catch (e) {
    if (/is encrypted/i.test((e as Error).message)) throw new ToolError(`${f.name} is password-protected or restricted. Run it through Unlock PDF first, then try again.`);
    throw new ToolError(damaged);
  }
  if (!pages && !o.allowEmpty) throw new ToolError(`${f.name} has no pages, so there is nothing to work on.`);
  return doc;
}
const files = (i: ToolInput, min = 1, max = 1): FileInput[] => {
  const f = i.files ?? [];
  if (f.length < min) throw new ToolError(min === 1 ? "Add a PDF first." : `Add at least ${min} PDFs.`);
  if (f.length > max) throw new ToolError(`This tool takes ${max === 1 ? "one PDF" : `up to ${max} PDFs`}.`);
  return f;
};
const outName = (n: string, suffix: string) => n.replace(/\.pdf$/i, "") + suffix + ".pdf";
const PDF = { mime: ["application/pdf"] };
const save = (d: PDFDocument) => { dropUnreachable(d); return d.save(); };

export const pdfMerge = defineTool({
  id: "pdf-merge", name: "Merge PDF", category: "pdf",
  description: "Combine several PDFs into one, in the order you choose.", keywords: ["merge", "combine", "join", "pdf"],
  accepts: { ...PDF, min: 2, max: 50 }, processing: "local", options: [],
  async run(input, _o, ctx) {
    const fs = files(input, 2, 50);
    const out = await PDFDocument.create();
    let pages = 0;
    for (const [i, f] of fs.entries()) {
      throwIfAborted(ctx);
      const src = await loadDoc(f);
      for (const p of await out.copyPages(src, src.getPageIndices())) { out.addPage(p); pages++; }
      ctx.onProgress((i + 1) / fs.length, `Added ${f.name}`);
    }
    const bytes = await save(out);
    return { files: [{ name: "merged.pdf", mime: "application/pdf", bytes }], meta: { pages, size: formatBytes(bytes.length) }, view: { kind: "headline", title: `${fs.length} PDFs are now one`, detail: `${pages} ${pages === 1 ? "page" : "pages"} · ${formatBytes(bytes.length)}` } };
  },
});

export const pdfSplit = defineTool({
  id: "pdf-split", name: "Split PDF", category: "pdf",
  description: "Split a PDF into single pages or into chunks of N pages.", keywords: ["split", "separate", "pages", "burst"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [{ kind: "number", key: "every", label: "Pages per file", default: 1, min: 1 }],
  async run(input, o, ctx) {
    const f = files(input)[0]!, src = await loadDoc(f), n = src.getPageCount();
    const every = Math.max(1, Math.floor(optN(o, "every")));
    const outFiles = [];
    for (let s = 0; s < n; s += every) {
      throwIfAborted(ctx);
      const d = await PDFDocument.create();
      const idx = Array.from({ length: Math.min(every, n - s) }, (_, k) => s + k);
      for (const p of await d.copyPages(src, idx)) d.addPage(p);
      outFiles.push({ name: outName(f.name, every === 1 ? `-page-${s + 1}` : `-pages-${s + 1}-${s + idx.length}`), mime: "application/pdf", bytes: await save(d) });
      ctx.onProgress(Math.min(1, (s + every) / n));
    }
    return { files: outFiles, meta: { "source pages": n, "files made": outFiles.length } };
  },
});

export const pdfExtract = defineTool({
  id: "pdf-extract-pages", name: "Extract PDF Pages", category: "pdf",
  description: "Keep only the pages you choose, like 1-3, 5, 8-.", keywords: ["extract", "pages", "select", "keep", "delete pages"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [{ kind: "text", key: "pages", label: "Pages", default: "1", placeholder: "1-3, 5, 8-" }],
  async run(input, o) {
    const f = files(input)[0]!, src = await loadDoc(f);
    const idx = parseRanges(optS(o, "pages"), src.getPageCount());
    const d = await PDFDocument.create();
    for (const p of await d.copyPages(src, idx)) d.addPage(p);
    const bytes = await save(d);
    return { files: [{ name: outName(f.name, "-extract"), mime: "application/pdf", bytes }], meta: { pages: idx.length, size: formatBytes(bytes.length) } };
  },
});

export const pdfRotate = defineTool({
  id: "pdf-rotate", name: "Rotate PDF Pages", category: "pdf",
  description: "Rotate all pages, or only the ones you choose.", keywords: ["rotate", "turn", "landscape", "portrait", "orientation"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [
    { kind: "select", key: "angle", label: "Rotate", default: "90", options: [{ value: "90", label: "90° clockwise" }, { value: "180", label: "180°" }, { value: "270", label: "90° counter-clockwise" }] },
    { kind: "text", key: "pages", label: "Pages (blank = all)", default: "", placeholder: "1-3, 5" },
  ],
  async run(input, o) {
    const f = files(input)[0]!, d = await loadDoc(f), n = d.getPageCount();
    const idx = optS(o, "pages").trim() ? parseRanges(optS(o, "pages"), n) : d.getPageIndices();
    for (const i of new Set(idx)) { const p = d.getPage(i); p.setRotation(degrees((p.getRotation().angle + Number(optS(o, "angle"))) % 360)); }
    return { files: [{ name: outName(f.name, "-rotated"), mime: "application/pdf", bytes: await save(d) }], meta: { "pages rotated": new Set(idx).size } };
  },
});

export const pdfReorder = defineTool({
  id: "pdf-reorder-pages", name: "Reorder PDF Pages", category: "pdf",
  description: "Set a new page order, e.g. 3,1,2 or reverse with 5-1. Pages you leave out are dropped.", keywords: ["reorder", "rearrange", "sort", "reverse", "move pages", "organize"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [{ kind: "text", key: "order", label: "New page order", default: "", placeholder: "3, 1, 2   (5-1 reverses five pages)" }],
  async run(input, o) {
    const f = files(input)[0]!, src = await loadDoc(f);
    const idx = parseRanges(optS(o, "order"), src.getPageCount());
    const d = await PDFDocument.create();
    for (const p of await d.copyPages(src, idx)) d.addPage(p);
    return { files: [{ name: outName(f.name, "-reordered"), mime: "application/pdf", bytes: await save(d) }], meta: { pages: idx.length } };
  },
});

export const pdfMetadata = defineTool({
  id: "pdf-metadata", name: "PDF Metadata", category: "pdf", alsoIn: ["security"],
  description: "Read a PDF's title, author, page count and size, and optionally strip the metadata.", keywords: ["metadata", "info", "author", "properties", "inspect", "remove metadata"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [{ kind: "boolean", key: "strip", label: "Remove metadata and download a clean copy", default: false }],
  async run(input, o) {
    const f = files(input)[0]!, d = await loadDoc(f);
    const first = d.getPage(0), box = first.getMediaBox(), turned = Math.abs(first.getRotation().angle % 180) === 90;
    // a malformed entry (a badly written date, say) must not stop the rest from being shown
    const read = (get: () => string | undefined) => { try { return get() || "—"; } catch { return "(unreadable)"; } };
    const info: Record<string, string | number> = {
      pages: d.getPageCount(), "page size (pt)": `${Math.round(turned ? box.height : box.width)} × ${Math.round(turned ? box.width : box.height)}`, size: formatBytes(f.size),
      title: read(() => d.getTitle()), author: read(() => d.getAuthor()), subject: read(() => d.getSubject()), creator: read(() => d.getCreator()), producer: read(() => d.getProducer()),
      created: read(() => d.getCreationDate()?.toISOString()), modified: read(() => d.getModificationDate()?.toISOString()),
    };
    const text = Object.entries(info).map(([k, v]) => `${k.padEnd(15)}${v}`).join("\n");
    if (!o.strip) return { text, meta: { pages: d.getPageCount() } };
    stripMetadata(d);
    return { text: text + "\n\nA clean copy is ready to download.", files: [{ name: outName(f.name, "-clean"), mime: "application/pdf", bytes: await save(d) }] };
  },
});

export const pdfToText = defineTool({
  id: "pdf-to-text", name: "PDF to Text", category: "pdf", alsoIn: ["text"],
  description: "Pull the text out of a PDF. Scanned pages (pictures of text) have none to extract.", keywords: ["text", "extract", "copy text", "txt", "ocr"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [{ kind: "boolean", key: "markers", label: "Mark page breaks", default: true }],
  async run(input, o, ctx) {
    const f = files(input)[0]!;
    if (f.size > MAX_PDF_BYTES) throw new ToolError(`${f.name} is larger than 200 MB.`);
    const doc = await openPdf(f.bytes, f.name), parts: string[] = [];
    let chars = 0;
    for (let i = 1; i <= doc.numPages; i++) {
      throwIfAborted(ctx);
      const tc = await (await doc.getPage(i)).getTextContent();
      let t = "";
      for (const it of tc.items as { str?: string; hasEOL?: boolean }[]) if (typeof it.str === "string") t += it.str + (it.hasEOL ? "\n" : "");
      chars += t.trim().length; parts.push(o.markers ? `--- page ${i} ---\n${t.trim()}` : t.trim());
      ctx.onProgress(i / doc.numPages, `Page ${i} of ${doc.numPages}`);
    }
    if (chars === 0) throw new ToolError("This PDF has no text layer. It is probably scanned: open Image to Text (OCR), which reads PDFs and can make a searchable copy.");
    const text = parts.join("\n\n");
    return { text, files: [{ name: outName(f.name, "").replace(/\.pdf$/i, "") + ".txt", mime: "text/plain", bytes: new TextEncoder().encode(text) }], meta: { pages: doc.numPages, characters: chars } };
  },
});

export const pdfToImages = defineTool({
  id: "pdf-to-images", name: "PDF to Images", category: "pdf", alsoIn: ["images"],
  description: "Turn each page into a PNG or JPEG picture.", keywords: ["png", "jpg", "jpeg", "pages to images", "export", "convert", "screenshot"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "format", label: "Format", default: "image/png", options: [{ value: "image/png", label: "PNG" }, { value: "image/jpeg", label: "JPEG" }] },
    { kind: "number", key: "scale", label: "Scale (2 = about 144 dpi)", default: 2, min: 0.5, max: 4, step: 0.5 },
    { kind: "text", key: "pages", label: "Pages (blank = all)", default: "", placeholder: "1-3, 5" },
  ],
  async run(input, o, ctx) {
    if (typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't draw PDF pages here. Try a recent Chrome, Edge, Firefox or Safari.");
    const f = files(input)[0]!;
    if (f.size > MAX_PDF_BYTES) throw new ToolError(`${f.name} is larger than 200 MB.`);
    const doc = await openPdf(f.bytes, f.name, true);
    // `first` is for previews: up to that many pages, however short the document is.
    const idx = optS(o, "pages").trim() ? [...new Set(parseRanges(optS(o, "pages"), doc.numPages))] : Array.from({ length: Math.min(doc.numPages, optN(o, "first") || Infinity) }, (_, i) => i);
    if (idx.length > 200) throw new ToolError("That is more than 200 pages. Pick a range.");
    const mime = optS(o, "format") === "image/jpeg" ? "image/jpeg" : "image/png", base = f.name.replace(/\.pdf$/i, "");
    const out = [];
    for (const [n, i] of idx.entries()) {
      throwIfAborted(ctx);
      const page = await doc.getPage(i + 1);
      let scale = Math.min(4, Math.max(0.5, optN(o, "scale") || 2));
      const vp0 = page.getViewport({ scale });
      if (vp0.width * vp0.height > 40_000_000) scale *= Math.sqrt(40_000_000 / (vp0.width * vp0.height));
      const vp = page.getViewport({ scale }), canvas = new OffscreenCanvas(Math.ceil(vp.width), Math.ceil(vp.height)), g = canvas.getContext("2d")!;
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas: canvas as never, canvasContext: g as never, viewport: vp }).promise;
      const blob = await canvas.convertToBlob({ type: mime, quality: 0.92 });
      if (blob.type !== mime) throw new ToolError("This browser can't save that image format. Choose PNG.");
      out.push({ name: `${base}-page-${i + 1}.${mime === "image/png" ? "png" : "jpg"}`, mime, bytes: new Uint8Array(await blob.arrayBuffer()) });
      ctx.onProgress((n + 1) / idx.length, `Page ${i + 1}`);
      page.cleanup();
    }
    return { files: out, meta: { pages: out.length, "source pages": doc.numPages } };
  },
});

export const pdfTools = [pdfMerge, pdfSplit, pdfExtract, pdfRotate, pdfReorder, pdfMetadata, pdfToText, pdfToImages];
