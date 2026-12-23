import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { ToolError, detectFile, throwIfAborted, type FileInput, type OptionField, type ToolContext, type ToolDefinition, type ToolInput } from "@flick/core";
import { uniqueName } from "../files";
import { defineTool, formatBytes, optB, optN, optS } from "../util";
import { PAGE_SIZES, toPrintable } from "./pdf-b-layout";
import { docxToBlocks, readPptx } from "./pdf-b-parse";
import { powerpointToPdf, readPdfLines, wordToPdf } from "./pdf-b";
import { readXlsx, type Sheet } from "./tranche2-lib";
import { summarize } from "./tranche6-lib";
import { blocksToText, columnGroups, columnWidths, linesToParas, writeDocx, zipLocked } from "./docs-more-lib";

const OOXML = "application/vnd.openxmlformats-officedocument.", DOCX = `${OOXML}wordprocessingml.document`, XLSX = `${OOXML}spreadsheetml.sheet`, PPTX = `${OOXML}presentationml.presentation`;
const OFFICE = [DOCX, XLSX, PPTX], DOCS = { mime: ["application/pdf", ...OFFICE, "text/plain", "text/markdown", "text/html", "text/csv"], min: 1, max: 1 };
const stem = (n: string) => n.replace(/\.[^.\\/]+$/, "") || "document", ext = (f: FileInput) => /\.([a-z0-9]+)$/i.exec(f.name)?.[1]?.toLowerCase() ?? "";
const one = (i: ToolInput, what: string) => { const f = i.files?.[0]; if (!f) throw new ToolError(`Add ${what} first.`); if (i.files!.length > 1) throw new ToolError("This tool takes one file at a time."); return f; };
const OLD = "This is an old Office file (.doc, .xls or .ppt). Open it in Word, Excel, PowerPoint or LibreOffice and save it as .docx, .xlsx or .pptx first.";
type Office = "docx" | "xlsx" | "pptx";
/** What an Office file really is: by its extension, else by its type. */
function officeKind(f: FileInput): Office | null {
  const e = ext(f); if (["doc", "xls", "ppt"].includes(e) || (f.bytes[0] === 0xd0 && f.bytes[1] === 0xcf)) throw new ToolError(OLD);
  return e === "docx" || f.type === DOCX ? "docx" : e === "xlsx" || f.type === XLSX ? "xlsx" : e === "pptx" || f.type === PPTX ? "pptx" : null;
}
const plain = <T>(fn: () => T, name: string): T => { try { return fn(); } catch (e) { if (e instanceof ToolError) throw e; throw new ToolError(`${name} could not be read: ${(e as Error).message}`); } };

/** The words of a PDF, Word, Excel, PowerPoint or text file. */
export async function documentText(f: FileInput, ctx: ToolContext): Promise<string> {
  const kind = officeKind(f);
  if (kind === "docx") return blocksToText(plain(() => docxToBlocks(f.bytes), f.name));
  if (kind === "pptx") return plain(() => readPptx(f.bytes), f.name).slides.map((s) => s.shapes.flatMap((x) => x.paragraphs.map((p) => p.text)).join("\n")).join("\n\n").trim();
  if (kind === "xlsx") return plain(() => readXlsx(f.bytes), f.name).map((s) => s.rows.map((r) => r.join("\t").trimEnd()).join("\n")).join("\n\n").trim();
  if (f.bytes[0] === 0x25 && f.bytes[1] === 0x50 && f.bytes[2] === 0x44) return linesToParas((await readPdfLines(f, ctx)).pages, false).map((p) => (p.kind === "li" ? "• " : "") + p.runs.map((r) => r.text).join("")).join("\n\n");
  if (["image", "zip"].includes(detectFile(f.name, f.type, f.bytes).kind) || f.bytes.subarray(0, 4096).includes(0)) throw new ToolError(`${f.name} is not a document Flick can read. Use a PDF, Word, Excel, PowerPoint or text file.`);
  const t = new TextDecoder().decode(f.bytes).replace(/^\uFEFF/, "");
  return /^html?$/.test(ext(f)) || f.type === "text/html" ? t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<\/(p|div|h\d|li|tr)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim() : t;
}

export const documentToText = defineTool({
  id: "document-to-text", name: "Document to Text", category: "text", alsoIn: ["pdf", "files"],
  description: "Take the words out of a PDF, Word, Excel or PowerPoint file and leave the layout behind.", keywords: ["extract text", "docx to txt", "word to text", "pptx to text", "document to text", "get text from file"],
  accepts: DOCS, processing: "local", options: [], example: { file: "pdf" },
  async run(input, _o, ctx) {
    const f = one(input, "a document"), t = await documentText(f, ctx); if (!t.trim()) throw new ToolError("No text was found in this file.");
    return { text: t, files: [{ name: `${stem(f.name)}.txt`, mime: "text/plain", bytes: new TextEncoder().encode(t) }], meta: { words: t.split(/\s+/).filter(Boolean).length, characters: t.length } };
  },
});

export const documentSummarizer = defineTool({
  id: "document-summarizer", name: "Document Summarizer", category: "text", alsoIn: ["pdf", "business"],
  description: "Pick out the sentences that carry a PDF, Word file or text, in their original order. Works on your device; it does not rewrite anything.", keywords: ["summarize pdf", "summarize document", "pdf summary", "word summary", "tldr", "key points", "shorten document"],
  accepts: DOCS, processing: "local", example: { file: "text" },
  options: [{ kind: "number", key: "sentences", label: "Sentences to keep", default: 5, min: 1, max: 30, step: 1 }, { kind: "select", key: "format", label: "Show as", default: "bullets", options: [{ value: "bullets", label: "Bullet points" }, { value: "paragraph", label: "A paragraph" }] }],
  async run(input, o, ctx) {
    const f = one(input, "a document"), t = (await documentText(f, ctx)).split(/\n{2,}/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean).map((p) => (/[.!?:…]["”’)]?$/.test(p) ? p : `${p}.`)).join(" ");
    let r; try { r = summarize(t, Math.max(1, optN(o, "sentences") || 5)); } catch (e) { throw new ToolError((e as Error).message); }
    const body = optS(o, "format") === "paragraph" ? r.picked.join(" ") : r.picked.map((s) => `• ${s}`).join("\n");
    return { text: `${body}\n\nKey words: ${r.keywords.join(", ") || "none repeated enough to list"}`, meta: { kept: r.picked.length, of: r.total } };
  },
});

export const pdfToWord = defineTool({
  id: "pdf-to-word", name: "PDF to Word", category: "pdf", alsoIn: ["text", "business"],
  description: "Turn a PDF's text into an editable .docx with real headings, paragraphs and lists. Pictures, tables and exact layout are not kept.", keywords: ["pdf to word", "pdf to docx", "convert pdf to word", "editable pdf", "pdf converter"],
  accepts: { mime: ["application/pdf"], min: 1, max: 1 }, processing: "local", example: { file: "pdf" },
  options: [{ kind: "boolean", key: "pageBreaks", label: "Start a new page where the PDF does", default: false }],
  async run(input, o, ctx) {
    const f = one(input, "a PDF"), { pages } = await readPdfLines(f, ctx), paras = linesToParas(pages, optB(o, "pageBreaks")), bytes = writeDocx(paras, stem(f.name));
    return { files: [{ name: `${stem(f.name)}.docx`, mime: DOCX, bytes }], text: "The words, headings and lists are here to edit. Pictures, tables and the exact layout are not carried over.", meta: { pages: pages.length, paragraphs: paras.filter((p) => p.kind !== "break").length, size: formatBytes(bytes.length) } };
  },
});

const MAX_ROWS = 20_000;
/** Each sheet as a ruled table: header row repeated on every page, long cells wrapped, too many columns continued on further pages. */
export async function sheetsToPdf(sheets: Sheet[], title: string, page: [number, number], ctx: ToolContext): Promise<{ bytes: Uint8Array; pages: number; replaced: number; cut: number }> {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), M = 32, PAD = 4, S = 8.5, LH = 11;
  doc.setTitle(toPrintable(title).text); doc.setProducer("Flick"); let replaced = 0, cut = 0;
  const clean = (s: string) => { const r = toPrintable(s.replace(/[\r\n\t]+/g, " ")); replaced += r.replaced; return r.text; };
  for (const [si, sh] of sheets.entries()) {
    throwIfAborted(ctx); cut += Math.max(0, sh.rows.length - MAX_ROWS);
    const rows = sh.rows.slice(0, MAX_ROWS).map((r) => r.map(clean)), used = Math.max(1, ...rows.map((r) => { let n = r.length; while (n && !r[n - 1]) n--; return n; }));
    const land = used > 5, W = land ? Math.max(...page) : Math.min(...page), H = land ? Math.min(...page) : Math.max(...page), width = W - 2 * M;
    for (const [from, to] of columnGroups(used, land ? 12 : 6)) {
      const part = rows.map((r) => r.slice(from, to)), cols = columnWidths(part, (s) => font.widthOfTextAtSize(s, S), width, PAD);
      const wrap = (s: string, w: number, f = font) => { const out: string[] = []; let cur = ""; for (let word of s.split(" ")) { while (word && f.widthOfTextAtSize(word, S) > w) { let k = word.length; while (k > 1 && f.widthOfTextAtSize(word.slice(0, k), S) > w) k--; if (cur) { out.push(cur); cur = ""; } out.push(word.slice(0, k)); word = word.slice(k); } const t = cur ? `${cur} ${word}` : word; if (f.widthOfTextAtSize(t, S) > w) { out.push(cur); cur = word; } else cur = t; } if (cur || !out.length) out.push(cur); return out.slice(0, 40); };
      let p = doc.addPage([W, H]), y = H - M;
      const label = clean(sh.name) + (from ? " (continued)" : ""); p.drawText(label, { x: M, y: y - 12, size: 12, font: bold }); y -= 24;
      const line = (r: string[], head: boolean) => {
        const cells = cols.map((w, i) => wrap(r[i] ?? "", w - 2 * PAD, head ? bold : font)), h = Math.max(...cells.map((c) => c.length)) * LH + 5;
        if (y - h < M) { p = doc.addPage([W, H]); y = H - M; if (!head && part[0]) line(part[0], true); }
        if (head) p.drawRectangle({ x: M, y: y - h, width: cols.reduce((a, b) => a + b, 0), height: h, color: rgb(0.94, 0.93, 0.91) });
        let x = M; cells.forEach((c, i) => { c.forEach((t, k) => { if (t) p.drawText(t, { x: x + PAD, y: y - 10 - k * LH, size: S, font: head ? bold : font }); }); x += cols[i]!; });
        p.drawLine({ start: { x: M, y: y - h }, end: { x, y: y - h }, thickness: 0.4, color: rgb(0.8, 0.79, 0.76) }); y -= h;
      };
      part.forEach((r, i) => { if (i % 500 === 0) throwIfAborted(ctx); line(r, i === 0); });
    }
    ctx.onProgress((si + 1) / sheets.length, sh.name);
  }
  const pages = doc.getPages(); pages.forEach((p, i) => { const t = `${i + 1} / ${pages.length}`; p.drawText(t, { x: p.getWidth() - M - font.widthOfTextAtSize(t, 7.5), y: 16, size: 7.5, font, color: rgb(0.45, 0.44, 0.42) }); });
  return { bytes: await doc.save(), pages: pages.length, replaced, cut };
}

export const officeToPdf = defineTool({
  id: "office-to-pdf", name: "Office to PDF", category: "pdf", alsoIn: ["business", "files"],
  description: "Word, Excel or PowerPoint to PDF with selectable text. Spreadsheets become ruled tables; pictures and themes are not drawn.", keywords: ["excel to pdf", "xlsx to pdf", "word to pdf", "pptx to pdf", "office to pdf", "spreadsheet to pdf", "convert to pdf"],
  accepts: { mime: OFFICE, min: 1, max: 20 }, processing: "local",
  options: [{ kind: "select", key: "page", label: "Page size", default: "a4", options: [{ value: "a4", label: "A4" }, { value: "letter", label: "US Letter" }] }],
  async run(input, o, ctx) {
    const fs = input.files ?? []; if (!fs.length) throw new ToolError("Add a Word, Excel or PowerPoint file first.");
    const files = [], notes = new Set<string>(), used = new Set<string>(), bad: string[] = []; let pages = 0;
    for (const f of fs) {
      throwIfAborted(ctx);
      try {
        const kind = officeKind(f); if (!kind) throw new ToolError("This is not a .docx, .xlsx or .pptx file.");
        if (kind === "xlsx") {
          const sheets = plain(() => readXlsx(f.bytes), f.name).filter((s) => s.rows.some((r) => r.some(Boolean))); if (!sheets.length) throw new ToolError("Every sheet is empty.");
          const r = await sheetsToPdf(sheets, stem(f.name), PAGE_SIZES[optS(o, "page")] ?? PAGE_SIZES.a4!, ctx); pages += r.pages;
          files.push({ name: uniqueName(`${stem(f.name)}.pdf`, used), mime: "application/pdf", bytes: r.bytes });
          notes.add("Spreadsheets show the saved values as tables. Charts, colours and formulas are not drawn."); if (r.replaced) notes.add(`${r.replaced} characters the standard fonts cannot print became "?".`); if (r.cut) notes.add(`${r.cut} rows past the first ${MAX_ROWS} were left out.`);
        } else {
          const t = kind === "docx" ? wordToPdf : powerpointToPdf, opts = Object.fromEntries(t.options.map((x) => [x.key, x.default])); if ("page" in opts) opts.page = optS(o, "page");
          const r = await t.run({ files: [f] }, opts, ctx); for (const x of r.files ?? []) files.push({ ...x, name: uniqueName(x.name, used) }); if (r.text) notes.add(r.text); pages += Number(r.meta?.pages ?? 0);
        }
      } catch (e) { if ((e as Error).name === "AbortError") throw e; bad.push(`${f.name}: ${(e as Error).message}`); }
    }
    if (!files.length) throw new ToolError(fs.length === 1 ? bad[0]!.slice(fs[0]!.name.length + 2) : bad.join("\n"));
    return { files, text: [...notes, ...(bad.length ? ["Skipped:", ...bad] : [])].join("\n"), meta: { files: files.length, pages } };
  },
});

export const zipWithPassword = defineTool({
  id: "zip-with-password", name: "ZIP with Password", category: "files", alsoIn: ["security"],
  description: "Pack files into a ZIP that asks for a password. Choose strong AES-256, or the older kind that every computer can open.", keywords: ["zip password", "encrypt zip", "password protect zip", "locked zip", "secure zip", "aes zip"],
  accepts: { mime: ["*/*"], min: 1, max: 500 }, processing: "local", example: { file: "text", options: { password: "correct horse battery" } },
  options: [{ kind: "text", key: "password", label: "Password", default: "", placeholder: "Something only they know" }, { kind: "select", key: "mode", label: "Protection", default: "aes", options: [{ value: "aes", label: "Strong: AES-256 (opens in 7-Zip, Keka, WinZip)" }, { value: "classic", label: "Basic: opens anywhere, can be cracked" }] }] as OptionField[],
  async run(input, o, ctx) {
    const fs = input.files ?? []; if (!fs.length) throw new ToolError("Add at least one file first.");
    const pw = optS(o, "password"); if (!pw) throw new ToolError("Type a password first."); if (new TextEncoder().encode(pw).length > 128) throw new ToolError("Use a password of up to 128 characters.");
    if (fs.reduce((n, f) => n + f.size, 0) > 1.5e9) throw new ToolError("That is over 1.5 GB, which is too much to lock in one go.");
    const used = new Set<string>(), mode = optS(o, "mode") === "classic" ? "classic" as const : "aes" as const, entries = fs.map((f) => ({ name: uniqueName(f.name.replace(/^.*[\\/]/, "") || "file", used), bytes: f.bytes }));
    const bytes = await zipLocked(entries, pw, mode, new Date(), (n) => { throwIfAborted(ctx); ctx.onProgress(n / fs.length); });
    return { files: [{ name: fs.length === 1 ? `${stem(entries[0]!.name)}.zip` : "locked.zip", mime: "application/zip", bytes }], text: [mode === "aes" ? "Locked with AES-256. macOS and Windows need an app such as Keka or 7-Zip to open it." : "Locked with the older ZIP cipher. It opens anywhere, but do not rely on it for secrets.", "File names stay visible to anyone, and a forgotten password cannot be recovered."].join("\n"), meta: { files: fs.length, size: formatBytes(bytes.length) } };
  },
});

export const docsMoreTools: ToolDefinition[] = [documentToText, documentSummarizer, pdfToWord, officeToPdf, zipWithPassword];
