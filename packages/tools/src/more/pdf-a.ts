import {
  PDFCheckBox, PDFDocument, PDFDropdown, PDFName, PDFOptionList, PDFRadioGroup, PDFTextField, StandardFonts, rgb,
} from "pdf-lib";
import { ToolError, throwIfAborted, type OptionField, type OutputFile, type ToolOutput, type ToolDefinition } from "@flick/core";
import { defineTool, formatBytes, optB, optN, optS } from "../util";
import { parseRanges } from "../pdf";
import { openPdf } from "../pdfjs";
import { uniqueName } from "../files";
import { dropUnreachable } from "../pdf-edit/cleanup";
import { toPrintable } from "./pdf-b-layout";
import { browserCodec, compressPdf as compressPdfBytes, type Level } from "./pdf-compress";
import {
  DATE_FORMATS, analyzeSize, annotationTypes, batesLabel, boxOf, collectFonts, collectImages, cropRect, diffLines, drawAt, drawStamp,
  drawWatermark, embedPicture, fillTemplate, findTextMatches, formatDate, imageToPng, isPdfBytes, listAttachments, loadPdf, onePdf,
  onView, pageGeometry, pageSet, parseColor, parseDateOption, parseOneBased, parseOrganizerSpec, parsePos, pdfAndImage, pdfName, pdfOut,
  POSITION_OPTIONS, decodeStream, describeColorSpace, nameOf, numOf, rebuild, stripMetadata, widthOf, type PageDiff, type TextItem,
} from "./pdf-a-core";

const PDF = { mime: ["application/pdf"] };
const one = { ...PDF, min: 1, max: 1 };
const PAGES_ANY: OptionField = { kind: "text", key: "pages", label: "Pages (blank = all)", default: "", placeholder: "1-3, 5" };
const COLOR = (def: string, label = "Colour"): OptionField => ({ kind: "text", key: "color", label, default: def, placeholder: "#cc0000" });
const SIZE = (def: number): OptionField => ({ kind: "number", key: "size", label: "Text size (points)", default: def, min: 4, max: 200 });
const N = (s: string) => PDFName.of(s);

async function embedHelv(doc: PDFDocument) { return doc.embedFont(StandardFonts.Helvetica); }
const baseName = (n: string) => n.replace(/\.pdf$/i, "");

/** Draw `template` at each chosen page. Shared by page numbers, date, Bates, header/footer. */
async function stampEachPage(doc: PDFDocument, pages: Set<number>, fn: (i: number) => { text: string; h: "left" | "center" | "right"; v: "top" | "bottom" }[], o: { size: number; color: ReturnType<typeof rgb>; margin: number }) {
  const font = await embedHelv(doc);
  for (const i of pages) for (const s of fn(i)) drawAt(doc.getPage(i), font, s.text, s.h, s.v, { size: o.size, color: o.color, margin: o.margin });
}

// ---------- page organising ----------
const pagesOnly = (id: string, name: string, description: string, keywords: string[], opt: OptionField, build: (spec: string, n: number) => { index: number; rotate?: number }[], suffix: string, shortName: string) =>
  defineTool({
    id, name, description, category: "pdf", keywords, accepts: one, processing: "local", options: [opt],
    async run(input, o) {
      const f = onePdf(input), src = await loadPdf(f), entries = build(optS(o, opt.key), src.getPageCount());
      const out = await rebuild(src, entries), bytes = await out.save();
      return { files: [pdfOut(f.name, suffix, bytes)], meta: { [shortName]: out.getPageCount(), "source pages": src.getPageCount(), size: formatBytes(bytes.length) } };
    },
  });

/** Keep every page except the listed ones. */
export function remainingPages(spec: string, total: number): number[] {
  const drop = new Set(parseRanges(spec, total));
  const keep = Array.from({ length: total }, (_, i) => i).filter((i) => !drop.has(i));
  if (!keep.length) throw new ToolError("That would remove every page. Leave at least one.");
  return keep;
}
const dropEntries = (spec: string, n: number) => remainingPages(spec, n).map((index) => ({ index }));

const deletePages = pagesOnly("pdf-delete-pages", "Delete PDF Pages", "Remove the pages you list and keep the rest.", ["delete", "remove pages", "drop", "pages"],
  { kind: "text", key: "pages", label: "Pages to delete", default: "", placeholder: "2, 4, 7" }, dropEntries, "-deleted", "pages left");
const removeRange = pagesOnly("pdf-remove-page-range", "Remove Pages by Range", "Drop whole ranges of pages like 2-4, 9, or 12- for the end.", ["remove", "range", "delete pages", "cut"],
  { kind: "text", key: "ranges", label: "Ranges to remove", default: "", placeholder: "2-4, 9, 12-" }, dropEntries, "-trimmed", "pages left");

/** Copy pages in place: [1,2,3] with "2" -> [1,2,2,3] (or at the end). */
export function duplicatePlan(spec: string, total: number, copies: number, where: "after" | "end"): { index: number }[] {
  const dup = [...new Set(parseRanges(spec, total))].sort((a, b) => a - b), c = Math.max(1, Math.floor(copies));
  const out: { index: number }[] = [];
  for (let i = 0; i < total; i++) {
    out.push({ index: i });
    if (where === "after" && dup.includes(i)) for (let k = 0; k < c; k++) out.push({ index: i });
  }
  if (where === "end") for (let k = 0; k < c; k++) for (const i of dup) out.push({ index: i });
  return out;
}
export const duplicatePages = defineTool({
  id: "pdf-duplicate-pages", name: "Duplicate PDF Pages", description: "Copy chosen pages inside the same document, right after the original or at the end.",
  category: "pdf", keywords: ["duplicate", "copy pages", "repeat", "clone"], accepts: one, processing: "local",
  options: [
    { kind: "text", key: "pages", label: "Pages to copy", default: "1", placeholder: "1, 3-4" },
    { kind: "number", key: "copies", label: "Copies of each", default: 1, min: 1, max: 50 },
    { kind: "select", key: "where", label: "Put the copies", default: "after", options: [{ value: "after", label: "Right after the original" }, { value: "end", label: "At the end" }] },
  ],
  async run(input, o) {
    const f = onePdf(input), src = await loadPdf(f);
    const plan = duplicatePlan(optS(o, "pages"), src.getPageCount(), optN(o, "copies"), optS(o, "where") === "end" ? "end" : "after");
    if (plan.length > 5000) throw new ToolError("That would make more than 5,000 pages. Use fewer copies.");
    const out = await rebuild(src, plan), bytes = await out.save();
    return { files: [pdfOut(f.name, "-duplicated", bytes)], meta: { pages: out.getPageCount(), "source pages": src.getPageCount() } };
  },
});

export const reversePages = defineTool({
  id: "pdf-reverse-pages", name: "Reverse PDF Pages", description: "Flip the page order so the last page comes first.", category: "pdf",
  keywords: ["reverse", "flip order", "backwards", "scan order"], accepts: one, processing: "local", options: [],
  async run(input) {
    const f = onePdf(input), src = await loadPdf(f), n = src.getPageCount();
    const out = await rebuild(src, Array.from({ length: n }, (_, i) => ({ index: n - 1 - i }))), bytes = await out.save();
    return { files: [pdfOut(f.name, "-reversed", bytes)], meta: { pages: n } };
  },
});

export const pageOrganizer = defineTool({
  id: "pdf-page-organizer", name: "PDF Page Organizer", description: "Rebuild a PDF from a page list like 3,1-2,r5 to move, repeat and rotate pages.",
  category: "pdf", keywords: ["organize", "arrange", "move pages", "rotate pages", "rearrange"], accepts: one, processing: "local",
  options: [{ kind: "text", key: "spec", label: "New page list (r = turn right, l = turn left, u = upside down)", default: "", placeholder: "3, 1-2, r5, u7" }],
  async run(input, o) {
    const f = onePdf(input), src = await loadPdf(f), entries = parseOrganizerSpec(optS(o, "spec"), src.getPageCount());
    const out = await rebuild(src, entries), bytes = await out.save();
    return { files: [pdfOut(f.name, "-organized", bytes)], meta: { pages: out.getPageCount(), "source pages": src.getPageCount() } };
  },
});

// ---------- studio ----------
export const pdfStudio = defineTool({
  id: "pdf-studio", name: "PDF Studio", description: "Organise pages, add a watermark and a stamp, all in one pass.", category: "pdf",
  keywords: ["studio", "workspace", "organize", "watermark", "stamp", "all in one"], accepts: one, processing: "local",
  options: [
    { kind: "text", key: "spec", label: "Page list (blank = keep all)", default: "", placeholder: "3, 1-2, r5" },
    { kind: "text", key: "watermark", label: "Watermark text (blank = none)", default: "", placeholder: "CONFIDENTIAL" },
    { kind: "number", key: "opacity", label: "Watermark strength (0.05 to 1)", default: 0.2, min: 0.05, max: 1, step: 0.05 },
    { kind: "text", key: "stamp", label: "Corner stamp (blank = none)", default: "", placeholder: "DRAFT" },
    COLOR("#cc0000", "Stamp and watermark colour"),
  ],
  async run(input, o) {
    const f = onePdf(input), src = await loadPdf(f), n = src.getPageCount();
    const wm = optS(o, "watermark").trim(), st = optS(o, "stamp").trim(), spec = optS(o, "spec").trim();
    if (!spec && !wm && !st) throw new ToolError("Choose something to do: a page list, a watermark or a stamp.");
    const color = parseColor(optS(o, "color"), "#cc0000");
    const doc = spec ? await rebuild(src, parseOrganizerSpec(spec, n)) : src;
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    for (const p of doc.getPages()) {
      if (wm) drawWatermark(p, font, wm, { size: 0, color, opacity: Math.min(1, Math.max(0.05, optN(o, "opacity") || 0.2)), angle: 45 });
      if (st) drawStamp(p, font, st, color);
    }
    const bytes = await doc.save();
    return { files: [pdfOut(f.name, "-studio", bytes)], meta: { pages: doc.getPageCount(), watermark: wm ? "yes" : "no", stamp: st ? "yes" : "no" } };
  },
});

// ---------- text stamps ----------
export const addWatermark = defineTool({
  id: "pdf-add-watermark", name: "Add Watermark to PDF", description: "Write diagonal text such as DRAFT across the pages.", category: "pdf",
  keywords: ["watermark", "draft", "confidential", "diagonal", "stamp text"], accepts: one, processing: "local",
  options: [
    { kind: "text", key: "text", label: "Watermark text", default: "DRAFT" },
    COLOR("#888888"),
    { kind: "number", key: "opacity", label: "Strength (0.05 to 1)", default: 0.3, min: 0.05, max: 1, step: 0.05 },
    { kind: "number", key: "angle", label: "Angle (degrees)", default: 45, min: -90, max: 90 },
    { kind: "number", key: "size", label: "Text size (0 = fit the page)", default: 0, min: 0, max: 300 },
    PAGES_ANY,
  ],
  async run(input, o) {
    const f = onePdf(input), doc = await loadPdf(f), text = optS(o, "text");
    if (!text.trim()) throw new ToolError("Type the watermark text first.");
    const pages = pageSet(optS(o, "pages"), doc.getPageCount()), font = await doc.embedFont(StandardFonts.HelveticaBold), color = parseColor(optS(o, "color"), "#888888");
    for (const i of pages) drawWatermark(doc.getPage(i), font, text, { size: optN(o, "size"), color, opacity: Math.min(1, Math.max(0.05, optN(o, "opacity") || 0.3)), angle: optN(o, "angle") });
    return { files: [pdfOut(f.name, "-watermarked", await doc.save())], meta: { "pages marked": pages.size } };
  },
});

const PAGE_FORMATS = [
  { value: "{n}", label: "1" }, { value: "Page {n}", label: "Page 1" }, { value: "Page {n} of {total}", label: "Page 1 of 10" },
  { value: "{n} / {total}", label: "1 / 10" }, { value: "- {n} -", label: "- 1 -" }, { value: "{roman}", label: "i, ii, iii" },
];
export const addPageNumbers = defineTool({
  id: "pdf-add-page-numbers", name: "Add Page Numbers to PDF", description: "Number the pages in the style and corner you pick.", category: "pdf",
  keywords: ["page numbers", "numbering", "pagination", "footer"], accepts: one, processing: "local",
  options: [
    { kind: "select", key: "format", label: "Style", default: "Page {n} of {total}", options: PAGE_FORMATS },
    { kind: "text", key: "custom", label: "Or your own style (use {n}, {total}, {roman})", default: "", placeholder: "Annex A-{n}" },
    { kind: "select", key: "position", label: "Position", default: "bottom-center", options: POSITION_OPTIONS },
    { kind: "number", key: "start", label: "First number", default: 1, min: 0, max: 99999 },
    { kind: "boolean", key: "skipFirst", label: "Leave the first page without a number", default: false },
    SIZE(10), COLOR("#333333"),
    { kind: "number", key: "margin", label: "Distance from edge (points)", default: 28, min: 0, max: 200 },
  ],
  async run(input, o) {
    const f = onePdf(input), doc = await loadPdf(f), total = doc.getPageCount(), [v, h] = parsePos(optS(o, "position"));
    const tpl = optS(o, "custom").trim() || optS(o, "format"), start = Math.floor(optN(o, "start")), skip = optB(o, "skipFirst");
    const pages = pageSet("", total);
    if (skip) pages.delete(0);
    if (!pages.size) throw new ToolError("This PDF has only one page, so skipping the first leaves nothing to number.");
    await stampEachPage(doc, pages, (i) => [{ text: fillTemplate(tpl, { n: start + i - (skip ? 1 : 0), total, file: baseName(f.name), date: "" }), h, v }],
      { size: optN(o, "size") || 10, color: parseColor(optS(o, "color"), "#333333"), margin: optN(o, "margin") });
    return { files: [pdfOut(f.name, "-numbered", await doc.save())], meta: { "pages numbered": pages.size } };
  },
});

export const headerFooter = defineTool({
  id: "pdf-header-footer", name: "PDF Header & Footer", description: "Add file name, dates and page numbers to the top and bottom of pages.", category: "pdf",
  keywords: ["header", "footer", "running head", "file name", "page numbers"], accepts: one, processing: "local",
  options: [
    { kind: "text", key: "headerLeft", label: "Header, left", default: "{file}", placeholder: "{file}" },
    { kind: "text", key: "headerCenter", label: "Header, centre", default: "" },
    { kind: "text", key: "headerRight", label: "Header, right", default: "{date}" },
    { kind: "text", key: "footerLeft", label: "Footer, left", default: "" },
    { kind: "text", key: "footerCenter", label: "Footer, centre", default: "Page {n} of {total}" },
    { kind: "text", key: "footerRight", label: "Footer, right", default: "" },
    { kind: "text", key: "date", label: "Date for {date} (YYYY-MM-DD, blank = today)", default: "" },
    { kind: "select", key: "dateFormat", label: "Date style", default: "iso", options: DATE_FORMATS },
    SIZE(9), COLOR("#444444"), PAGES_ANY,
  ],
  async run(input, o) {
    const f = onePdf(input), doc = await loadPdf(f), total = doc.getPageCount(), date = formatDate(parseDateOption(optS(o, "date")), optS(o, "dateFormat"));
    const slots = [["headerLeft", "left", "top"], ["headerCenter", "center", "top"], ["headerRight", "right", "top"], ["footerLeft", "left", "bottom"], ["footerCenter", "center", "bottom"], ["footerRight", "right", "bottom"]] as const;
    const active = slots.filter(([k]) => optS(o, k).trim()), file = toPrintable(baseName(f.name)).text;
    if (!active.length) throw new ToolError("Fill in at least one header or footer box.");
    const pages = pageSet(optS(o, "pages"), total);
    await stampEachPage(doc, pages, (i) => active.map(([k, h, v]) => ({ text: fillTemplate(optS(o, k), { n: i + 1, total, file, date }), h, v })),
      { size: optN(o, "size") || 9, color: parseColor(optS(o, "color"), "#444444"), margin: 28 });
    return { files: [pdfOut(f.name, "-headed", await doc.save())], meta: { "pages marked": pages.size } };
  },
});

export const addDate = defineTool({
  id: "pdf-add-date", name: "Add Date to PDF", description: "Stamp a date on every page, today's or one you choose.", category: "pdf",
  keywords: ["date", "stamp date", "received", "today"], accepts: one, processing: "local",
  options: [
    { kind: "text", key: "date", label: "Date (YYYY-MM-DD, blank = today)", default: "" },
    { kind: "select", key: "format", label: "Date style", default: "iso", options: DATE_FORMATS },
    { kind: "text", key: "label", label: "Text before the date", default: "" , placeholder: "Received: "},
    { kind: "select", key: "position", label: "Position", default: "top-right", options: POSITION_OPTIONS },
    SIZE(10), COLOR("#cc0000"), PAGES_ANY,
  ],
  async run(input, o) {
    const f = onePdf(input), doc = await loadPdf(f), [v, h] = parsePos(optS(o, "position"));
    const text = optS(o, "label") + formatDate(parseDateOption(optS(o, "date")), optS(o, "format")), pages = pageSet(optS(o, "pages"), doc.getPageCount());
    await stampEachPage(doc, pages, () => [{ text, h, v }], { size: optN(o, "size") || 10, color: parseColor(optS(o, "color"), "#cc0000"), margin: 28 });
    return { text: `Stamped "${text}" on ${pages.size} page${pages.size === 1 ? "" : "s"}.`, files: [pdfOut(f.name, "-dated", await doc.save())], meta: { "pages marked": pages.size } };
  },
});

export const batesNumbering = defineTool({
  id: "pdf-bates-numbering", name: "Bates Numbering for PDF", description: "Stamp sequential legal numbers like ACME-000001 on every page.", category: "pdf", alsoIn: ["business"],
  keywords: ["bates", "legal", "numbering", "discovery", "sequential"], accepts: one, processing: "local",
  options: [
    { kind: "text", key: "prefix", label: "Prefix", default: "ACME-" },
    { kind: "number", key: "start", label: "First number", default: 1, min: 0, max: 999999999 },
    { kind: "number", key: "digits", label: "Digits (zero padded)", default: 6, min: 1, max: 12 },
    { kind: "text", key: "suffix", label: "Suffix", default: "" },
    { kind: "select", key: "position", label: "Position", default: "bottom-right", options: POSITION_OPTIONS },
    SIZE(10), COLOR("#000000"),
  ],
  async run(input, o) {
    const f = onePdf(input), doc = await loadPdf(f), [v, h] = parsePos(optS(o, "position")), start = Math.floor(optN(o, "start")), n = doc.getPageCount();
    const label = (i: number) => batesLabel(optS(o, "prefix"), start + i, Math.floor(optN(o, "digits")), optS(o, "suffix"));
    await stampEachPage(doc, pageSet("", n), (i) => [{ text: label(i), h, v }], { size: optN(o, "size") || 10, color: parseColor(optS(o, "color")), margin: 28 });
    return { text: `${label(0)} to ${label(n - 1)}`, files: [pdfOut(f.name, "-bates", await doc.save())], meta: { first: label(0), last: label(n - 1), pages: n } };
  },
});

// ---------- editor, sign, annotate ----------
function flattenFields(doc: PDFDocument) {
  const form = doc.getForm();
  // Regenerating appearances fails for values in other alphabets; the appearances already stored in the file are then the right ones to keep.
  let regenerate = true;
  try { form.updateFieldAppearances(); } catch { regenerate = false; }
  try { form.flatten({ updateFieldAppearances: regenerate }); }
  catch { throw new ToolError("This form could not be flattened because some of its fields are damaged. Printing it to PDF from your PDF viewer will fix the values in place."); }
}
function fillFields(doc: PDFDocument, spec: string, font: Parameters<typeof widthOf>[0]): number {
  const lines = spec.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return 0;
  const form = doc.getForm(), names = form.getFields().map((x) => x.getName());
  let n = 0;
  for (const line of lines) {
    const eq = line.indexOf("=");
    if (eq < 1) throw new ToolError(`"${line}" should look like field name = value.`);
    const name = line.slice(0, eq).trim(), value = line.slice(eq + 1).trim();
    const field = names.includes(name) ? form.getField(name) : undefined;
    widthOf(font, value, 10);   // fail here with a plain message, not later while saving
    if (!field) throw new ToolError(`There is no form field called "${name}". This PDF has: ${names.length ? names.join(", ") : "no form fields"}.`);
    try {
      if (field instanceof PDFTextField) field.setText(value);
      else if (field instanceof PDFCheckBox) (/^(1|true|yes|on|x|checked)$/i.test(value) ? field.check() : field.uncheck());
      else if (field instanceof PDFDropdown || field instanceof PDFRadioGroup || field instanceof PDFOptionList) field.select(value);
      else throw new Error("unsupported");
    } catch { throw new ToolError(`Could not set "${name}" to "${value}". Check the value is one the field allows.`); }
    n++;
  }
  return n;
}
export const pdfEditor = defineTool({
  id: "pdf-editor", name: "PDF Editor", description: "Edit text, whiteout, highlight, draw, sign, fill forms, redact and reorder pages.", category: "pdf",
  keywords: ["edit pdf", "pdf editor", "sejda", "ilovepdf", "edit text in pdf", "add text", "fill form", "signature", "sign pdf", "whiteout", "redact", "highlight", "annotate", "image", "flatten"], accepts: { mime: ["application/pdf", "image/png", "image/jpeg"], min: 1, max: 2 }, processing: "local",
  options: [
    { kind: "text", key: "pages", label: "Pages to edit (blank = all)", default: "1", placeholder: "1-3, 5" },
    { kind: "textarea", key: "text", label: "Text to add (blank = none)", default: "" },
    { kind: "number", key: "x", label: "Distance from left edge (points)", default: 72, min: 0 },
    { kind: "number", key: "y", label: "Distance from bottom edge (points)", default: 72, min: 0 },
    SIZE(14), COLOR("#000000"),
    { kind: "number", key: "imageWidth", label: "Width of the picture, if you add one (points)", default: 150, min: 5, max: 2000 },
    { kind: "textarea", key: "fields", label: "Form fields to fill, one per line as name = value", default: "" },
    { kind: "boolean", key: "flatten", label: "Flatten the form so fields become fixed content", default: false },
  ],
  async run(input, o) {
    const { pdf, image } = pdfAndImage(input), doc = await loadPdf(pdf);
    const text = optS(o, "text"), fieldsSpec = optS(o, "fields"), flatten = optB(o, "flatten");
    if (!text.trim() && !image && !fieldsSpec.trim() && !flatten) throw new ToolError("Add some text, a picture or form values first.");
    const font = await embedHelv(doc), filled = fillFields(doc, fieldsSpec, font);
    const pages = text.trim() || image ? pageSet(optS(o, "pages"), doc.getPageCount()) : new Set<number>();
    const size = optN(o, "size") || 14, color = parseColor(optS(o, "color")), pic = image ? await embedPicture(doc, image) : undefined;
    const x = optN(o, "x"), y = optN(o, "y");
    for (const i of pages) {
      const page = doc.getPage(i);
      onView(page, (view) => {
        if (x >= view.w || y >= view.h) throw new ToolError(`That position is off page ${i + 1}, which is ${Math.round(view.w)} × ${Math.round(view.h)} points. Use smaller distances from the left and bottom.`);
        if (text.trim()) text.split("\n").forEach((line, k) => { if (line.trim()) { widthOf(font, line, size); page.drawText(line, { x, y: y - k * size * 1.25, size, font, color }); } });
        if (pic) { const w = optN(o, "imageWidth") || 150; page.drawImage(pic, { x, y, width: w, height: (w * pic.height) / pic.width }); }
      });
    }
    if (flatten) flattenFields(doc);
    return { files: [pdfOut(pdf.name, "-edited", await doc.save())], meta: { "pages edited": pages.size, "fields filled": filled, flattened: flatten ? "yes" : "no" } };
  },
});

export const signPdf = defineTool({
  id: "pdf-sign", name: "Sign PDF", description: "Place a typed signature or a signature picture at a spot on a page. Not a digital certificate.", category: "pdf",
  keywords: ["sign", "signature", "e-sign", "initials", "autograph"], accepts: { mime: ["application/pdf", "image/png", "image/jpeg"], min: 1, max: 2 }, processing: "local",
  options: [
    { kind: "text", key: "name", label: "Typed signature (used when no picture is added)", default: "" },
    { kind: "select", key: "style", label: "Typed style", default: "TimesRomanItalic", options: [{ value: "TimesRomanItalic", label: "Serif italic" }, { value: "HelveticaOblique", label: "Sans italic" }, { value: "CourierOblique", label: "Typewriter italic" }] },
    { kind: "text", key: "page", label: "Page (number or last)", default: "last" },
    { kind: "number", key: "x", label: "Distance from left edge (points)", default: 72, min: 0 },
    { kind: "number", key: "y", label: "Distance from bottom edge (points)", default: 90, min: 0 },
    { kind: "number", key: "width", label: "Picture width (points)", default: 150, min: 10, max: 1000 },
    SIZE(28), COLOR("#0b2a6f", "Typed signature colour"),
  ],
  async run(input, o) {
    const { pdf, image } = pdfAndImage(input), doc = await loadPdf(pdf), name = optS(o, "name").trim();
    if (!image && !name) throw new ToolError("Type a signature or add a PNG or JPEG picture of one.");
    const page = doc.getPage(parseOneBased(optS(o, "page"), doc.getPageCount())), x = optN(o, "x"), y = optN(o, "y");
    const pic = image ? await embedPicture(doc, image) : undefined;
    const font = await doc.embedFont(StandardFonts[optS(o, "style") as "TimesRomanItalic"] ?? StandardFonts.TimesRomanItalic), size = optN(o, "size") || 28;
    const color = parseColor(optS(o, "color"), "#0b2a6f");
    if (!pic) widthOf(font, name, size);
    onView(page, (view) => {
      if (x >= view.w || y >= view.h) throw new ToolError(`That position is off the page, which is ${Math.round(view.w)} × ${Math.round(view.h)} points. Use smaller distances from the left and bottom.`);
      if (pic) { const w = optN(o, "width") || 150; page.drawImage(pic, { x, y, width: w, height: (w * pic.height) / pic.width }); }
      else page.drawText(name, { x, y, size, font, color });
    });
    return { files: [pdfOut(pdf.name, "-signed", await doc.save())], meta: { page: parseOneBased(optS(o, "page"), doc.getPageCount()) + 1 } };
  },
});

export interface Annotation { type: "highlight" | "underline" | "box" | "note"; page: number; x: number; y: number; w: number; h: number; text: string }
/** Lines such as `highlight 1 72 700 200 14`, `underline 1 72 690 200`, `box 2 50 50 100 40`, `note 1 300 700 Check this`. */
export function parseAnnotations(spec: string, total: number): Annotation[] {
  const out: Annotation[] = [];
  for (const line of spec.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))) {
    const p = line.split(/\s+/), type = p[0]!.toLowerCase();
    const num = (i: number, what: string) => { const v = Number(p[i]); if (p[i] === undefined || !Number.isFinite(v)) throw new ToolError(`In "${line}", ${what} should be a number.`); return v; };
    if (!["highlight", "underline", "box", "note"].includes(type)) throw new ToolError(`"${p[0]}" is not a mark type. Use highlight, underline, box or note.`);
    const page = num(1, "the page");
    if (!Number.isInteger(page) || page < 1 || page > total) throw new ToolError(`In "${line}", page ${page} is outside this ${total}-page document.`);
    const x = num(2, "x"), y = num(3, "y");
    if (type === "note") {
      const text = p.slice(4).join(" ");
      if (!text) throw new ToolError(`In "${line}", add the note text after the position.`);
      out.push({ type, page, x, y, w: 0, h: 0, text });
    } else {
      const w = num(4, "the width");
      out.push({ type: type as Annotation["type"], page, x, y, w, h: type === "underline" ? 0 : num(5, "the height"), text: "" });
    }
  }
  if (!out.length) throw new ToolError("Describe at least one mark, for example: highlight 1 72 700 200 14");
  return out;
}
export const pdfAnnotator = defineTool({
  id: "pdf-annotator", name: "PDF Annotator", description: "Draw highlights, underlines, boxes and text notes at page coordinates you give.", category: "pdf",
  keywords: ["annotate", "highlight", "underline", "box", "note", "markup", "comment"], accepts: one, processing: "local",
  options: [
    { kind: "textarea", key: "marks", label: "Marks, one per line. Points from the bottom-left corner.", default: "highlight 1 72 700 200 14\nunderline 1 72 690 200\nbox 1 60 600 220 60\nnote 1 72 580 Check this figure", placeholder: "highlight PAGE X Y WIDTH HEIGHT" },
    COLOR("", "Colour for all marks (blank = defaults)"),
  ],
  async run(input, o) {
    const f = onePdf(input), doc = await loadPdf(f), marks = parseAnnotations(optS(o, "marks"), doc.getPageCount()), font = await embedHelv(doc), custom = optS(o, "color").trim();
    const off: number[] = [];
    for (const m of marks) {
      const page = doc.getPage(m.page - 1), { x, y } = m;
      onView(page, (view) => {
      if (x >= view.w || y >= view.h) off.push(m.page);
      if (m.type === "highlight") page.drawRectangle({ x, y, width: m.w, height: m.h, color: parseColor(custom, "#ffe600"), opacity: 0.4 });
      else if (m.type === "underline") page.drawLine({ start: { x, y }, end: { x: x + m.w, y }, thickness: 1.2, color: parseColor(custom, "#d11a1a") });
      else if (m.type === "box") page.drawRectangle({ x, y, width: m.w, height: m.h, borderColor: parseColor(custom, "#d11a1a"), borderWidth: 1.5, opacity: 0, borderOpacity: 1 });
      else {
        const w = widthOf(font, m.text, 10);
        page.drawRectangle({ x: x - 3, y: y - 3, width: w + 6, height: 16, color: parseColor(custom, "#fff3a0"), borderColor: rgb(0.6, 0.5, 0), borderWidth: 0.7 });
        page.drawText(m.text, { x, y, size: 10, font, color: rgb(0, 0, 0) });
      }
      });
    }
    return { ...(off.length ? { text: `${off.length} mark${off.length === 1 ? " is" : "s are"} outside the visible page (page ${[...new Set(off)].join(", ")}). Use smaller X and Y values.` } : {}), files: [pdfOut(f.name, "-annotated", await doc.save())], meta: { marks: marks.length } };
  },
});

// ---------- metadata, compression ----------
export const removeMetadata = defineTool({
  id: "pdf-remove-metadata", name: "Remove PDF Metadata", description: "Strip title, author, producer, dates and the hidden XMP packet.", category: "pdf", alsoIn: ["security"],
  keywords: ["metadata", "strip", "author", "privacy", "xmp", "producer", "clean"], accepts: one, processing: "local", options: [],
  async run(input) {
    const f = onePdf(input), doc = await loadPdf(f), removed = stripMetadata(doc);
    dropUnreachable(doc);   // otherwise the old XMP packet is still in the file
    const bytes = await doc.save();
    return {
      text: removed.length ? `Removed: ${removed.join(", ")}.` : "No document properties or XMP metadata were found. Text inside pages is untouched.",
      files: [pdfOut(f.name, "-clean", bytes)], meta: { removed: removed.length },
    };
  },
});

export const compressPdf = defineTool({
  id: "pdf-compress", name: "Compress PDF", description: "Make a PDF smaller by recompressing its pictures.", category: "pdf",
  keywords: ["compress pdf", "shrink pdf", "reduce pdf size", "make pdf smaller", "optimize pdf", "ilovepdf compress", "email size"], accepts: one, processing: "local",
  options: [
    { kind: "select", key: "level", label: "Compression", default: "recommended", options: [
      { value: "recommended", label: "Recommended: good quality, much smaller" }, { value: "high", label: "High quality: smaller, nearly identical" },
      { value: "extreme", label: "Extreme: smallest file, pictures look softer" }, { value: "lossless", label: "No picture changes: only tidy the file" }] },
    { kind: "boolean", key: "strip", label: "Remove metadata (title, author, XMP)", default: true },
  ],
  async run(input, o, ctx) {
    const f = onePdf(input), level = (optS(o, "level") || "recommended") as Level, before = f.bytes.length;
    await loadPdf(f);   // a damaged or protected file gets the usual plain message
    const codec = level === "lossless" ? null : browserCodec();
    const r = await compressPdfBytes(f.bytes, { level, strip: optB(o, "strip"), codec, signal: ctx.signal, onProgress: (d, t) => ctx.onProgress(t ? d / t : 1, `Picture ${Math.min(d + 1, t)} of ${t}`) });
    const note = level !== "lossless" && !codec ? " This environment cannot re-encode pictures, so only the file structure was tidied." : "";
    if (!r.smaller) {
      return { text: `Nothing could be saved: the result (${formatBytes(r.resultSize)}) is not smaller than the original (${formatBytes(before)}), so the original is returned unchanged (including its metadata).${r.stats.images ? ` It has ${r.stats.images} picture${r.stats.images === 1 ? "" : "s"}, but they are already small or compressed in a way that cannot be improved safely.` : " It has no pictures to shrink."}${note}`,
        files: [{ name: pdfName(f.name, "-compressed"), mime: "application/pdf", bytes: f.bytes }], meta: { before: formatBytes(before), after: formatBytes(before), saved: "0 B", pictures: `${r.stats.recompressed} of ${r.stats.images}` } };
    }
    const saved = before - r.bytes.length;
    return { text: `Before ${formatBytes(before)}, after ${formatBytes(r.bytes.length)}: saved ${formatBytes(saved)} (${((saved / before) * 100).toFixed(0)}%). ${r.stats.recompressed} of ${r.stats.images} picture${r.stats.images === 1 ? "" : "s"} recompressed.${note}`,
      files: [pdfOut(f.name, "-compressed", r.bytes)], meta: { before: formatBytes(before), after: formatBytes(r.bytes.length), saved: `${formatBytes(saved)} (${((saved / before) * 100).toFixed(0)}%)`, pictures: `${r.stats.recompressed} of ${r.stats.images}` } };
  },
});

export const sizeAnalyzer = defineTool({
  id: "pdf-size-analyzer", name: "PDF Size Analyzer", description: "Shows what makes a PDF large: pictures, fonts and page content, byte by byte.", category: "pdf",
  keywords: ["size", "why is pdf big", "analyze", "images", "fonts", "weight"], accepts: one, processing: "local",
  options: [{ kind: "number", key: "top", label: "How many largest items to list", default: 10, min: 1, max: 100 }],
  async run(input, o) {
    const f = onePdf(input), doc = await loadPdf(f), entries = analyzeSize(doc), total = f.bytes.length;
    const byKind = new Map<string, { n: number; bytes: number }>();
    for (const e of entries) { const k = byKind.get(e.kind) ?? { n: 0, bytes: 0 }; k.n++; k.bytes += e.bytes; byKind.set(e.kind, k); }
    const streams = entries.reduce((s, e) => s + e.bytes, 0), pct = (b: number) => `${((b / total) * 100).toFixed(1)}%`;
    const lines = [`File size: ${formatBytes(total)}`, "", "By kind (stored, compressed bytes):"];
    for (const [k, v] of [...byKind].sort((a, b) => b[1].bytes - a[1].bytes)) lines.push(`  ${k.padEnd(16)}${String(v.n).padStart(5)} item${v.n === 1 ? " " : "s"}  ${formatBytes(v.bytes).padStart(10)}  ${pct(v.bytes)}`);
    lines.push(`  ${"structure".padEnd(16)}${"".padStart(11)}  ${formatBytes(Math.max(0, total - streams)).padStart(10)}  ${pct(Math.max(0, total - streams))}  (dictionaries, cross-references, strings)`);
    lines.push("", `Largest ${Math.min(entries.length, optN(o, "top"))}:`);
    for (const e of entries.slice(0, Math.max(1, optN(o, "top")))) lines.push(`  ${formatBytes(e.bytes).padStart(10)}  ${e.kind}: ${e.label}`);
    return { text: lines.join("\n"), meta: { size: formatBytes(total), "images": byKind.get("image")?.n ?? 0, fonts: byKind.get("font")?.n ?? 0 } };
  },
});

// ---------- extraction ----------
export const extractImages = defineTool({
  id: "pdf-extract-images", name: "Extract PDF Images", description: "Save pictures stored in a PDF: JPEGs unchanged, other common ones as PNG.", category: "pdf", alsoIn: ["images"],
  keywords: ["extract images", "pictures", "jpg", "png", "photos", "save images"], accepts: one, processing: "local", options: [],
  async run(input): Promise<ToolOutput> {
    const f = onePdf(input), doc = await loadPdf(f), all = collectImages(doc), masks = new Set(all.flatMap((x) => [x.stream.dict.get(N("SMask"))?.toString(), x.stream.dict.get(N("Mask"))?.toString()])), images = all.filter((x) => !masks.has(x.ref)), used = new Set<string>(), files: OutputFile[] = [], notes: string[] = [], base = baseName(f.name);
    if (!images.length) return { text: "This PDF has no embedded pictures. Drawings and text are not pictures.", meta: { found: 0 } };
    images.forEach((im, i) => {
      const label = `image ${i + 1} (${im.width}×${im.height})`;
      if (im.filters.length === 1 && im.filters[0] === "DCTDecode") {
        files.push({ name: uniqueName(`${base}-image-${i + 1}.jpg`, used), mime: "image/jpeg", bytes: (im.stream as unknown as { getContents(): Uint8Array }).getContents() });
      } else {
        const r = imageToPng(doc, im);
        if ("png" in r) files.push({ name: uniqueName(`${base}-image-${i + 1}.png`, used), mime: "image/png", bytes: r.png });
        else notes.push(`Skipped ${label}: ${r.skip}.`);
      }
      if (im.hasSMask && files.length) notes.push(`${label} has transparency in the PDF that is not included in the saved file.`);
    });
    return { text: [`Saved ${files.length} of ${images.length} pictures.`, ...notes].join("\n"), files, meta: { found: images.length, saved: files.length } };
  },
});

export const attachmentExtractor = defineTool({
  id: "pdf-attachment-extractor", name: "PDF Attachment Extractor", description: "List files embedded in a PDF and save them.", category: "pdf",
  keywords: ["attachments", "embedded files", "extract", "portfolio", "paperclip"], accepts: one, processing: "local",
  options: [{ kind: "boolean", key: "save", label: "Save the files, not just list them", default: true }],
  async run(input, o): Promise<ToolOutput> {
    const f = onePdf(input), doc = await loadPdf(f), list = listAttachments(doc);
    if (!list.length) return { text: "This PDF has no attached files.", meta: { attachments: 0 } };
    const used = new Set<string>(), files: OutputFile[] = [], lines: string[] = [];
    for (const a of list) {
      const data = a.stream ? decodeStream(a.stream) : undefined, safe = a.name.replace(/^.*[\\/]/, "").replace(/[^\w.\- ()]+/g, "_").replace(/^\.+/, "") || "attachment";
      lines.push(`${a.name}${data ? `  ${formatBytes(data.length)}` : "  (data could not be read)"}${a.mime ? `  ${a.mime}` : ""}${a.description ? `  - ${a.description}` : ""}`);
      if (optB(o, "save") && data) files.push({ name: uniqueName(safe, used), mime: a.mime || "application/octet-stream", bytes: data });
    }
    return { text: lines.join("\n"), files, meta: { attachments: list.length, saved: files.length } };
  },
});

// ---------- form ----------
export const flattenForm = defineTool({
  id: "pdf-flatten-form", name: "Flatten PDF Form", description: "Turn fillable fields into fixed page content so they can no longer be edited.", category: "pdf",
  keywords: ["flatten", "form", "fields", "lock", "fillable", "acroform"], accepts: one, processing: "local", options: [],
  async run(input) {
    const f = onePdf(input), doc = await loadPdf(f), n = doc.getForm().getFields().length;
    if (!n) throw new ToolError("This PDF has no form fields to flatten.");
    flattenFields(doc);
    return { files: [pdfOut(f.name, "-flattened", await doc.save())], meta: { "fields flattened": n } };
  },
});

// ---------- inspectors ----------
const yn = (b: boolean) => (b ? "yes" : "no");
const count = (xs: string[]) => { const m = new Map<string, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return [...m].map(([k, v]) => `${k} x${v}`).join(", ") || "none"; };
const headerVersion = (b: Uint8Array) => new TextDecoder("latin1").decode(b.subarray(0, 1024)).match(/%PDF-(\d\.\d)/)?.[1];

export const structureInspector = defineTool({
  id: "pdf-structure-inspector", name: "PDF Structure Inspector", description: "Version, pages, fonts, attachments, colour spaces and annotations at a glance.", category: "pdf",
  keywords: ["inspect", "structure", "pdf info", "fonts", "annotations", "diagnose"], accepts: one, processing: "local", options: [],
  async run(input) {
    const f = onePdf(input), doc = await loadPdf(f), fonts = collectFonts(doc), images = collectImages(doc), annots = annotationTypes(doc), att = listAttachments(doc);
    const fields = (() => { try { return doc.getForm().getFields().length; } catch { return 0; } })();
    const marked = doc.catalog.lookup(N("MarkInfo"));
    const lines = [
      `PDF version:    ${headerVersion(f.bytes) ?? "unknown"}`, `Pages:          ${doc.getPageCount()}`, `File size:      ${formatBytes(f.bytes.length)}`, `Encrypted:      ${yn(doc.isEncrypted)}`,
      `Tagged:         ${yn(doc.catalog.has(N("StructTreeRoot")))}`, `Bookmarks:      ${yn(doc.catalog.has(N("Outlines")))}`, `Form fields:    ${fields}`,
      `Fonts:          ${fonts.length} (${fonts.filter((x) => x.embedded).length} embedded)`, `Pictures:       ${images.length}`, `Colour spaces:  ${count(images.map((i) => i.colorSpace))}`,
      `Annotations:    ${count(annots.map((a) => a.subtype))}`, `Attachments:    ${att.length}${att.length ? ` (${att.map((a) => a.name).join(", ")})` : ""}`,
      `Layers:         ${yn(doc.catalog.has(N("OCProperties")))}`, `Page labels:    ${yn(doc.catalog.has(N("PageLabels")))}`,
    ];
    void marked;
    return { text: lines.join("\n"), meta: { pages: doc.getPageCount(), fonts: fonts.length, pictures: images.length } };
  },
});

export const pageCounter = defineTool({
  id: "pdf-page-counter", name: "PDF Page Counter", description: "Count pages and group them by paper size and orientation.", category: "pdf",
  keywords: ["page count", "how many pages", "paper size", "orientation", "a4", "letter"], accepts: { ...PDF, min: 1, max: 50 }, processing: "local", options: [],
  async run(input) {
    const fs = input.files ?? [];
    if (!fs.length) throw new ToolError("Add a PDF first.");
    const lines: string[] = [];
    let total = 0;
    for (const f of fs) {
      const geo = pageGeometry(await loadPdf(f, { allowEmpty: true }));
      total += geo.length;
      const groups = new Map<string, number>();
      for (const g of geo) { const k = `${g.paper} ${g.orientation}`; groups.set(k, (groups.get(k) ?? 0) + 1); }
      lines.push(`${f.name}: ${geo.length} page${geo.length === 1 ? "" : "s"} (${[...groups].map(([k, v]) => `${v} x ${k}`).join(", ")})`);
    }
    if (fs.length > 1) lines.push(`Total: ${total} pages`);
    return { text: lines.join("\n"), meta: { pages: total } };
  },
});

const mm = (pt: number) => (pt / 72) * 25.4;
export const pageSizeInfo = defineTool({
  id: "pdf-page-size-orientation", name: "PDF Page Size & Orientation", description: "Exact size, paper name, rotation and page boxes for every page.", category: "pdf",
  keywords: ["page size", "a4", "letter", "mediabox", "cropbox", "trimbox", "orientation", "rotation"], accepts: one, processing: "local", options: [],
  async run(input) {
    const f = onePdf(input), doc = await loadPdf(f), geo = pageGeometry(doc), out: string[] = [];
    geo.forEach((g, i) => {
      const p = doc.getPage(i), boxes = ["MediaBox", "CropBox", "BleedBox", "TrimBox", "ArtBox"].map((k) => { const b = k === "MediaBox" ? (() => { const m = p.getMediaBox(); return [m.x, m.y, m.x + m.width, m.y + m.height]; })() : boxOf(p, k); return b ? `${k} [${b.map((v) => +v.toFixed(2)).join(" ")}]` : ""; }).filter(Boolean);
      out.push(`Page ${g.page}: ${g.width.toFixed(2)} x ${g.height.toFixed(2)} pt = ${mm(g.width).toFixed(1)} x ${mm(g.height).toFixed(1)} mm = ${(g.width / 72).toFixed(2)} x ${(g.height / 72).toFixed(2)} in, ${g.paper}, ${g.orientation}, rotated ${g.rotation}\n    ${boxes.join("; ")}`);
    });
    return { text: out.join("\n"), meta: { pages: geo.length } };
  },
});

export const versionChecker = defineTool({
  id: "pdf-version-checker", name: "PDF Version Checker", description: "PDF version, encryption, tagging and whether it is set up for fast web view.", category: "pdf",
  keywords: ["pdf version", "encrypted", "tagged", "linearized", "fast web view", "accessibility"], accepts: one, processing: "local", options: [],
  async run(input) {
    const f = onePdf(input), head = new TextDecoder("latin1").decode(f.bytes.subarray(0, 1024));
    let doc: PDFDocument;
    try { doc = await loadPdf(f, { allowEmpty: true }); }
    catch (e) {
      if (!/password-protected/.test((e as Error).message)) throw e;
      const version = headerVersion(f.bytes) ?? "unknown";
      return { text: `Header version:     ${version}\nEncrypted:          yes\nFast web view:      ${yn(/\/Linearized/.test(head))}\n\nThe rest is locked. Run the file through Unlock PDF to see it.`, meta: { version, encrypted: "yes" } };
    }
    const mark = doc.catalog.lookup(N("MarkInfo")), tagged = doc.catalog.has(N("StructTreeRoot"));
    const override = nameOf(doc.catalog.lookup(N("Version"))), updates = (new TextDecoder("latin1").decode(f.bytes).match(/startxref/g) ?? []).length;
    const lines = [
      `Header version:     ${headerVersion(f.bytes) ?? "unknown"}`, `Catalog version:    ${override ?? "not set"}`, `Encrypted:          ${yn(doc.isEncrypted)}`,
      `Tagged (structure): ${yn(tagged)}${mark ? "" : ""}`, `Fast web view:      ${yn(/\/Linearized/.test(head))}`, `Saved with updates: ${yn(updates > 1)} (${updates} cross-reference section${updates === 1 ? "" : "s"})`,
      `Pages:              ${doc.getPageCount()}`,
    ];
    return { text: lines.join("\n"), meta: { version: headerVersion(f.bytes) ?? "?", encrypted: yn(doc.isEncrypted) } };
  },
});

export const fontInspector = defineTool({
  id: "pdf-font-inspector", name: "PDF Font Inspector", description: "Lists fonts used and whether each is embedded or left for the viewer to substitute.", category: "pdf",
  keywords: ["fonts", "embedded", "substituted", "font check", "preflight"], accepts: one, processing: "local", options: [],
  async run(input): Promise<ToolOutput> {
    const f = onePdf(input), fonts = collectFonts(await loadPdf(f));
    if (!fonts.length) return { text: "No fonts found. This PDF has no text, or its text is drawn as pictures.", meta: { fonts: 0 } };
    const missing = fonts.filter((x) => !x.embedded).length;
    const lines = fonts.map((x) => `${x.name}  [${x.type}]  ${x.status}`);
    lines.push("", missing ? `${missing} of ${fonts.length} fonts are not embedded; other computers may show them differently.` : "Every font is embedded.");
    return { text: lines.join("\n"), meta: { fonts: fonts.length, "not embedded": missing } };
  },
});

export const colorSpaceInspector = defineTool({
  id: "pdf-color-space-inspector", name: "PDF Color Space Inspector", description: "Lists picture colour spaces (RGB, CMYK, gray) and the annotation types in a PDF.", category: "pdf",
  keywords: ["color space", "cmyk", "rgb", "gray", "icc", "annotations", "print ready"], accepts: one, processing: "local", options: [],
  async run(input) {
    const f = onePdf(input), doc = await loadPdf(f), images = collectImages(doc), annots = annotationTypes(doc);
    const lines = [`Pictures: ${images.length}`];
    for (const [k, n] of Object.entries(Object.fromEntries(images.map((i) => [i.colorSpace, 0])))) { void n; lines.push(`  ${k}: ${images.filter((i) => i.colorSpace === k).length}`); }
    const cmyk = images.filter((i) => /CMYK/.test(i.colorSpace)).length;
    if (images.length) lines.push(cmyk ? `${cmyk} picture${cmyk === 1 ? " is" : "s are"} CMYK (print colour).` : "No CMYK pictures.");
    lines.push("", `Annotations: ${annots.length}`);
    for (const t of new Set(annots.map((a) => a.subtype))) lines.push(`  ${t}: ${annots.filter((a) => a.subtype === t).length} (pages ${[...new Set(annots.filter((a) => a.subtype === t).map((a) => a.page))].join(", ")})`);
    return { text: lines.join("\n"), meta: { pictures: images.length, annotations: annots.length } };
  },
});

// ---------- compare ----------
export async function pageLines(bytes: Uint8Array, name: string): Promise<string[][]> {
  const doc = await openPdf(bytes, name), pages: string[][] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent(), lines: string[] = [];
    let cur = "";
    for (const it of tc.items as { str?: string; hasEOL?: boolean }[]) if (typeof it.str === "string") { cur += it.str; if (it.hasEOL) { lines.push(cur); cur = ""; } }
    if (cur) lines.push(cur);
    pages.push(lines);
  }
  return pages;
}
export const comparePdfs = defineTool({
  id: "pdf-compare", name: "Compare PDFs", description: "Compare the text of two PDFs page by page with a change score for each page.", category: "pdf",
  keywords: ["compare", "diff", "difference", "versions", "changes", "redline"], accepts: { ...PDF, min: 2, max: 2 }, processing: "local",
  options: [{ kind: "number", key: "maxLines", label: "Changed lines to show per page", default: 20, min: 1, max: 500 }],
  async run(input, o, ctx) {
    const fs = input.files ?? [];
    if (fs.length !== 2) throw new ToolError("Add exactly two PDFs: the original first, then the changed one.");
    const [a, b] = [await pageLines(fs[0]!.bytes, fs[0]!.name), await pageLines(fs[1]!.bytes, fs[1]!.name)], n = Math.max(a.length, b.length), cap = Math.max(1, optN(o, "maxLines"));
    if (a.every((p) => !p.join("").trim()) && b.every((p) => !p.join("").trim())) throw new ToolError("Neither PDF has a text layer to compare. They may be scans.");
    const out = [`${fs[0]!.name}: ${a.length} pages   ${fs[1]!.name}: ${b.length} pages`, ""];
    let changed = 0;
    for (let i = 0; i < n; i++) {
      throwIfAborted(ctx);
      const d: PageDiff = diffLines(a[i] ?? [], b[i] ?? []);
      if (d.score > 0) changed++;
      out.push(`Page ${i + 1}: ${d.score === 0 ? "same text" : `change score ${(d.score * 100).toFixed(0)}%`}${i >= a.length ? " (only in the second PDF)" : i >= b.length ? " (only in the first PDF)" : ""}${d.approximate ? " (large page, compared by line counts only)" : ""}`);
      for (const l of d.removed.slice(0, cap)) out.push(`  - ${l}`);
      for (const l of d.added.slice(0, cap)) out.push(`  + ${l}`);
      if (d.removed.length + d.added.length > cap * 2) out.push("  ...");
    }
    return { text: out.join("\n"), meta: { "pages changed": changed, pages: n } };
  },
});

// ---------- browser tools ----------
export const pdfScreenshot = defineTool({
  id: "pdf-screenshot", name: "PDF Screenshot", description: "Save a page, or a region of one, as a PNG picture.", category: "pdf", alsoIn: ["images"],
  keywords: ["screenshot", "snip", "crop", "region", "png", "page image"], accepts: one, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "page", label: "Page", default: 1, min: 1 },
    { kind: "number", key: "x", label: "Region: from left (points, 0 = page edge)", default: 0, min: 0 },
    { kind: "number", key: "y", label: "Region: from top (points)", default: 0, min: 0 },
    { kind: "number", key: "w", label: "Region width (points, 0 = to the right edge)", default: 0, min: 0 },
    { kind: "number", key: "h", label: "Region height (points, 0 = to the bottom)", default: 0, min: 0 },
    { kind: "number", key: "scale", label: "Sharpness (2 is about 144 dpi)", default: 2, min: 0.5, max: 4, step: 0.5 },
  ],
  async run(input, o) {
    if (typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't draw PDF pages here. Try a recent Chrome, Edge, Firefox or Safari.");
    const f = onePdf(input), doc = await openPdf(f.bytes, f.name, true), pn = Math.floor(optN(o, "page")) || 1;
    if (pn < 1 || pn > doc.numPages) throw new ToolError(`Page ${pn} is outside this ${doc.numPages}-page document.`);
    const page = await doc.getPage(pn), vp1 = page.getViewport({ scale: 1 }), scale = Math.min(4, Math.max(0.5, optN(o, "scale") || 2));
    const r = cropRect(vp1.width, vp1.height, optN(o, "x"), optN(o, "y"), optN(o, "w"), optN(o, "h"), scale);
    if (r.sw * r.sh > 40_000_000) throw new ToolError("That region is too large at this sharpness. Lower the sharpness or pick a smaller region.");
    const vp = page.getViewport({ scale }), full = new OffscreenCanvas(Math.ceil(vp.width), Math.ceil(vp.height)), g = full.getContext("2d")!;
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, full.width, full.height);
    await page.render({ canvas: full as never, canvasContext: g as never, viewport: vp }).promise;
    const out = new OffscreenCanvas(r.sw, r.sh), og = out.getContext("2d")!;
    og.drawImage(full, r.sx, r.sy, r.sw, r.sh, 0, 0, r.sw, r.sh);
    const blob = await out.convertToBlob({ type: "image/png" });
    return { files: [{ name: `${baseName(f.name)}-page-${pn}-region.png`, mime: "image/png", bytes: new Uint8Array(await blob.arrayBuffer()) }], meta: { width: r.sw, height: r.sh } };
  },
});

/** Draws every page that has hits to a picture with black boxes burned in, and copies the other pages untouched. Needs OffscreenCanvas. */
export async function burnRedactions(src: PDFDocument, doc: Awaited<ReturnType<typeof openPdf>>, hits: Map<number, { x: number; y: number; w: number; h: number }[]>, scale: number, ctx: { signal: AbortSignal; onProgress: (f: number, m?: string) => void }, from = 0.5): Promise<{ bytes: Uint8Array; pages: number }> {
    const out = await PDFDocument.create();
    let k = 0;
    const plain = src.getPageIndices().filter((i) => !hits.has(i)), copies = await out.copyPages(src, plain);
    for (let i = 0; i < src.getPageCount(); i++) {
      throwIfAborted(ctx);
      if (!hits.has(i)) { out.addPage(copies[plain.indexOf(i)]!); continue; }
      const page = await doc.getPage(i + 1), vp = page.getViewport({ scale }), vp1 = page.getViewport({ scale: 1 });
      if (vp.width * vp.height > 40_000_000) throw new ToolError(`Page ${i + 1} is too large to redact at this sharpness. Lower it and try again.`);
      const canvas = new OffscreenCanvas(Math.ceil(vp.width), Math.ceil(vp.height)), g = canvas.getContext("2d")!;
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas: canvas as never, canvasContext: g as never, viewport: vp }).promise;
      g.fillStyle = "#000000";
      for (const r of hits.get(i)!) {
        const [x1, y1] = vp.convertToViewportPoint(r.x, r.y) as [number, number], [x2, y2] = vp.convertToViewportPoint(r.x + r.w, r.y + r.h) as [number, number];
        g.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      }
      const blob = await canvas.convertToBlob({ type: "image/png" }), png = await out.embedPng(new Uint8Array(await blob.arrayBuffer()));
      const np = out.addPage([vp1.width, vp1.height]);
      np.drawImage(png, { x: 0, y: 0, width: vp1.width, height: vp1.height });
      k++;
      ctx.onProgress(from + (i + 1) / src.getPageCount() * (1 - from), `Redacting page ${i + 1}`);
    }
  dropUnreachable(out);
  return { bytes: await out.save(), pages: k };
}

export const redactPdf = defineTool({
  id: "pdf-redact", name: "Redact PDF (secure)", description: "Black out words for good: matching pages become pictures, so the text is truly gone.", category: "pdf", alsoIn: ["security"],
  keywords: ["redact", "black out", "censor", "hide text", "privacy", "remove text", "secure"], accepts: one, processing: "local", needsBrowser: true,
  options: [
    { kind: "textarea", key: "terms", label: "Words or phrases to black out, one per line", default: "", placeholder: "John Smith\n555-0100" },
    { kind: "boolean", key: "caseSensitive", label: "Match capital letters exactly", default: false },
    { kind: "number", key: "padding", label: "Extra space around each box (points)", default: 1.5, min: 0, max: 20, step: 0.5 },
    { kind: "number", key: "scale", label: "Sharpness of redacted pages (2.5 is about 180 dpi)", default: 2.5, min: 1, max: 4, step: 0.5 },
  ],
  async run(input, o, ctx): Promise<ToolOutput> {
    if (typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't draw PDF pages here. Try a recent Chrome, Edge, Firefox or Safari.");
    const terms = optS(o, "terms").split("\n").map((t) => t.trim()).filter(Boolean);
    if (!terms.length) throw new ToolError("Type at least one word or phrase to black out.");
    const f = onePdf(input), src = await loadPdf(f), doc = await openPdf(f.bytes, f.name, true), scale = Math.min(4, Math.max(1, optN(o, "scale") || 2.5));
    const hits = new Map<number, ReturnType<typeof findTextMatches>>();
    for (let i = 1; i <= doc.numPages; i++) {
      throwIfAborted(ctx);
      const tc = await (await doc.getPage(i)).getTextContent(), items = (tc.items as Partial<TextItem>[]).filter((x): x is TextItem => typeof x.str === "string" && Array.isArray(x.transform));
      const m = findTextMatches(items, terms, optB(o, "caseSensitive"), optN(o, "padding"));
      if (m.length) hits.set(i - 1, m);
      ctx.onProgress(i / doc.numPages / 2, `Searching page ${i}`);
    }
    if (!hits.size) return { text: "None of those words were found in the text of this PDF, so nothing was changed. Text inside scanned pictures cannot be searched.", meta: { matches: 0 } };
    const burned = await burnRedactions(src, doc, hits, scale, ctx);
    const k = burned.pages;
    const total = [...hits.values()].reduce((s, m) => s + m.length, 0), bytes = burned.bytes;
    const text = [
      `Blacked out ${total} match${total === 1 ? "" : "es"} on ${hits.size} page${hits.size === 1 ? "" : "s"} (${[...hits.keys()].map((p) => p + 1).join(", ")}).`,
      `What this does: each affected page was drawn to a picture with black boxes burned in, then rebuilt as a picture-only page. Its text, links and form fields are gone, so the hidden words cannot be copied out.`,
      `Other pages were copied unchanged, and the new file has no document properties. Boxes are placed from each text run's width, so check the result by eye. Words split across runs, or inside pictures, are not found. Search the result for your terms before sharing it.`,
    ].join("\n");
    return { text, files: [pdfOut(f.name, "-redacted", bytes)], meta: { matches: total, "pages redacted": k } };
  },
});

export const pdfATools: ToolDefinition[] = [
  pdfEditor, pdfStudio, compressPdf, deletePages, duplicatePages, reversePages, pageOrganizer, pdfAnnotator, signPdf, removeMetadata, sizeAnalyzer,
  addWatermark, addPageNumbers, extractImages, pdfScreenshot, removeRange, comparePdfs, redactPdf, headerFooter, addDate, batesNumbering,
  flattenForm, structureInspector, pageCounter, pageSizeInfo, versionChecker, fontInspector, attachmentExtractor, colorSpaceInspector,
];
void describeColorSpace; void numOf; void isPdfBytes; void pageGeometry;
