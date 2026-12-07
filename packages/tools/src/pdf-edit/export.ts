/** Turns an `EditDoc` (what the visual editor holds) plus the original PDF(s) into a new PDF. Pure and Node-testable. */
import {
  BlendMode, PDFCheckBox, PDFDict, PDFDocument, PDFDropdown, PDFFont, PDFImage, PDFName, PDFOptionList, PDFPage, PDFRadioGroup, PDFRef, PDFTextField,
  StandardFonts, appendBezierCurve, concatTransformationMatrix, degrees, moveTo, lineTo, popGraphicsState, pushGraphicsState, rgb, setGraphicsState, setLineCap, setLineJoin, setLineWidth,
  setStrokingColor, stroke,
} from "pdf-lib";
import { ToolError } from "@gizmobit/core";
import { BASELINE, LINE_HEIGHT, arrowWings, lineX, needsRaster, wrapText } from "./layout";
import { dropUnreachable } from "./cleanup";
import { viewMatrix, viewSize, type PageGeom } from "./geometry";
import { normRot, type Annot, type EditDoc, type FieldValue, type PageSpec, type TextAnnot } from "./types";

export interface RasterText { data: Uint8Array; mime: "image/png" | "image/jpeg"; /** Pixels per point of the picture. */ scale: number }
export interface RasterPage { data: Uint8Array; mime: "image/png" | "image/jpeg" }
export interface ExportOptions {
  /** Renders a source page (upright, as the editor shows it) with the given boxes painted over it, as one picture. Needed for redactions. */
  rasterizePage?: (doc: number, page: number, boxes: { x: number; y: number; w: number; h: number; color: string }[]) => Promise<RasterPage>;
  /** Draws text the standard PDF fonts cannot show (other alphabets, emoji) as a picture. Supplied by the browser. Without it such characters become "?". */
  rasterText?: (a: TextAnnot) => Promise<RasterText | null>;
}
export interface ExportResult { bytes: Uint8Array; warnings: string[]; pages: number }

export const MAX_EDIT_BYTES = 200 * 1024 * 1024;

export function parseHex(s: string): ReturnType<typeof rgb> {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s.trim());
  if (!m) return rgb(0, 0, 0);
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join("") : m[1]!;
  return rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
}

export function geomOf(page: PDFPage): PageGeom {
  const box = page.getCropBox(), media = page.getMediaBox();
  const b = box.width > 0 && box.height > 0 ? box : media;
  return { x0: b.x, y0: b.y, w: b.width, h: b.height, rot: normRot(page.getRotation().angle) };
}

const FONT_MAP = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
} as const;
export const standardFontFor = (a: Pick<TextAnnot, "font" | "bold" | "italic">) => FONT_MAP[a.font][(a.bold ? 1 : 0) + (a.italic ? 2 : 0)]!;

/** Replaces characters the standard fonts cannot draw. Returns the cleaned text and whether anything changed. */
export function toWinAnsi(text: string): { text: string; lossy: boolean } {
  let lossy = false;
  const out = [...text].map((ch) => { if (needsRaster(ch)) { lossy = true; return "?"; } return ch; }).join("");
  return { text: out, lossy };
}

export async function exportPdf(sources: Uint8Array[], edit: EditDoc, opts: ExportOptions = {}): Promise<ExportResult> {
  const warnings: string[] = [];
  if (!sources.length) throw new ToolError("Open a PDF first.");
  const docs: PDFDocument[] = [];
  for (const [i, bytes] of sources.entries()) {
    if (bytes.length > MAX_EDIT_BYTES) throw new ToolError("That PDF is larger than 200 MB, which is more than the editor handles safely.");
    try { docs.push(await PDFDocument.load(bytes, { updateMetadata: false })); }
    catch (e) {
      if (/encrypted/i.test((e as Error).message)) throw new ToolError("This PDF is password-protected. Remove the password first (Unlock PDF).");
      throw new ToolError(i === 0 ? "That file could not be read as a PDF. It may be damaged." : "One of the added PDFs could not be read. It may be damaged.");
    }
  }
  const out = docs[0]!;
  if (!edit.pages.length) throw new ToolError("A PDF needs at least one page. Undo the deletions or add a blank page.");

  // 1. form values, then optionally fixed into the page
  if (Object.keys(edit.fields).length) fillForm(out, edit.fields, warnings);
  if (edit.flatten) { try { out.getForm().flatten(); } catch (e) { warnings.push(`The form could not be flattened: ${(e as Error).message}`); } }

  // 2. one PDFPage per spec (copies are made before anything is drawn on them)
  const used = new Set<string>(), objs = new Map<string, PDFPage>(), srcRot = new Map<string, number>();
  for (const spec of edit.pages) {
    let page: PDFPage;
    if (!spec.src) { const b = spec.blank ?? { w: 595.28, h: 841.89 }; page = out.addPage([b.w, b.h]); }
    else {
      const d = docs[spec.src.doc], n = d?.getPageCount() ?? 0;
      if (!d || spec.src.page < 0 || spec.src.page >= n) throw new ToolError("The page list refers to a page that is not in the PDF. Reload the file and try again.");
      const key = `${spec.src.doc}:${spec.src.page}`;
      if (spec.src.doc === 0 && !used.has(key)) { used.add(key); page = out.getPage(spec.src.page); }
      else page = (await out.copyPages(d, [spec.src.page]))[0]!;
    }
    const redactions = edit.annots.filter((a): a is Extract<Annot, { kind: "cover" }> => a.kind === "cover" && a.redact === true && a.page === spec.id);
    if (redactions.length && spec.src) {
      // burn the boxes into a picture of the page: the text and graphics underneath do not survive
      if (!opts.rasterizePage) throw new ToolError("Redaction needs the browser to draw the page, which is not available here.");
      const g0 = geomOf(page), v = viewSize(g0), pic = await opts.rasterizePage(spec.src.doc, spec.src.page, redactions.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h, color: r.color })));
      const np = out.addPage([v.w, v.h]), img = pic.mime === "image/jpeg" ? await out.embedJpg(pic.data) : await out.embedPng(pic.data);
      np.drawImage(img, { x: 0, y: 0, width: v.w, height: v.h });
      page = np;
    }
    objs.set(spec.id, page); srcRot.set(spec.id, normRot(page.getRotation().angle));
  }

  // 3. annotations
  const byPage = new Map<string, Annot[]>();
  for (const a of edit.annots) { if (a.kind === "cover" && a.redact) continue; if (objs.has(a.page)) (byPage.get(a.page) ?? byPage.set(a.page, []).get(a.page)!).push(a); }
  const fonts = new Map<string, PDFFont>(), images = new Map<Uint8Array, PDFImage>();
  const font = async (a: TextAnnot) => { const n = standardFontFor(a); return fonts.get(n) ?? (fonts.set(n, await out.embedFont(n)), fonts.get(n)!); };
  const picture = async (data: Uint8Array, mime: string) => images.get(data) ?? (images.set(data, mime === "image/jpeg" ? await out.embedJpg(data) : await out.embedPng(data)), images.get(data)!);
  let rasterWarned = false;
  for (const spec of edit.pages) {
    const list = byPage.get(spec.id); if (!list?.length) continue;
    const page = objs.get(spec.id)!, g = geomOf(page), vh = viewSize(g).h;
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...viewMatrix(g)));
    const Y = (y: number) => vh - y;
    for (const a of list) {
      switch (a.kind) {
        case "cover": page.drawRectangle({ x: a.x, y: Y(a.y + a.h), width: a.w, height: a.h, color: parseHex(a.color) }); break;
        case "rect": page.drawRectangle({ x: a.x, y: Y(a.y + a.h), width: a.w, height: a.h, color: a.fill ? parseHex(a.fill) : undefined, borderColor: a.stroke ? parseHex(a.stroke) : undefined, borderWidth: a.stroke ? a.width : 0, opacity: a.fill ? a.opacity : 0, borderOpacity: a.opacity }); break;
        case "ellipse": page.drawEllipse({ x: a.x + a.w / 2, y: Y(a.y + a.h / 2), xScale: Math.max(a.w / 2, 0.01), yScale: Math.max(a.h / 2, 0.01), color: a.fill ? parseHex(a.fill) : undefined, borderColor: a.stroke ? parseHex(a.stroke) : undefined, borderWidth: a.stroke ? a.width : 0, opacity: a.fill ? a.opacity : 0, borderOpacity: a.opacity }); break;
        case "line": {
          const c = parseHex(a.color), p1 = { x: a.x1, y: Y(a.y1) }, p2 = { x: a.x2, y: Y(a.y2) };
          page.drawLine({ start: p1, end: p2, thickness: a.width, color: c, opacity: a.opacity, lineCap: 1 });
          if (a.arrow) for (const w of arrowWings(p1, p2, Math.max(8, a.width * 4))) page.drawLine({ start: p2, end: w, thickness: a.width, color: c, opacity: a.opacity, lineCap: 1 });
          break;
        }
        case "ink": drawInk(page, a.points.map(([x, y]) => [x, Y(y)] as [number, number]), parseHex(a.color), a.width, a.opacity); break;
        case "highlight": page.drawRectangle({ x: a.x, y: Y(a.y + a.h), width: a.w, height: a.h, color: parseHex(a.color), opacity: 1, blendMode: BlendMode.Multiply }); break;
        case "underline": page.drawLine({ start: { x: a.x, y: Y(a.y + a.h) + 0.5 }, end: { x: a.x + a.w, y: Y(a.y + a.h) + 0.5 }, thickness: Math.max(0.8, a.h / 14), color: parseHex(a.color) }); break;
        case "strike": page.drawLine({ start: { x: a.x, y: Y(a.y + a.h * 0.55) }, end: { x: a.x + a.w, y: Y(a.y + a.h * 0.55) }, thickness: Math.max(0.8, a.h / 14), color: parseHex(a.color) }); break;
        case "image": { const img = await picture(a.data, a.mime); page.drawImage(img, { x: a.x, y: Y(a.y + a.h), width: a.w, height: a.h, opacity: a.opacity ?? 1 }); break; }
        case "text": {
          if (!a.text.trim()) break;
          if (needsRaster(a.text) && opts.rasterText) {
            const r = await opts.rasterText(a);
            if (r) { const img = await picture(r.data, r.mime); page.drawImage(img, { x: a.x, y: Y(a.y) - img.height / r.scale, width: img.width / r.scale, height: img.height / r.scale, opacity: a.opacity ?? 1 }); break; }
          }
          const { text, lossy } = toWinAnsi(a.text);
          if (lossy && !rasterWarned) { rasterWarned = true; warnings.push("Some characters (other alphabets, emoji) can't be drawn with the built-in PDF fonts and were replaced with “?”."); }
          drawText(page, await font(a), a, text, Y);
          break;
        }
      }
    }
    page.pushOperators(popGraphicsState());
  }

  // 4. page order and rotation
  const rotOf = (s: PageSpec) => normRot((srcRot.get(s.id) ?? 0) + s.rotate);
  const keepRefs = new Set(edit.pages.map((s) => objs.get(s.id)!.ref));
  const droppedAny = out.getPages().some((p) => !keepRefs.has(p.ref));
  for (let i = out.getPageCount() - 1; i >= 0; i--) out.removePage(i);
  for (const s of edit.pages) { const p = objs.get(s.id)!; out.addPage(p); p.setRotation(degrees(rotOf(s))); }
  if (droppedAny || edit.pages.some((s, i) => !(s.src?.doc === 0 && s.src.page === i))) pruneNavigation(out);

  // 5. nothing of removed pages stays in the file
  dropUnreachable(out);
  return { bytes: await out.save(), warnings, pages: edit.pages.length };
}

function drawText(page: PDFPage, font: PDFFont, a: TextAnnot, text: string, Y: (y: number) => number) {
  const size = Math.max(1, a.size), color = parseHex(a.color);
  const measure = (s: string) => font.widthOfTextAtSize(s, size);
  const lines = wrapText(text, Math.max(a.w, size), measure);
  lines.forEach((line, i) => {
    if (!line) return;
    const w = measure(line), x = lineX(a.align, a.x, a.w, w), base = Y(a.y + (BASELINE[a.font] + i * LINE_HEIGHT) * size);
    page.drawText(line, { x, y: base, size, font, color, opacity: a.opacity ?? 1 });
    if (a.underline) page.drawLine({ start: { x, y: base - size * 0.12 }, end: { x: x + w, y: base - size * 0.12 }, thickness: Math.max(0.5, size / 16), color, opacity: a.opacity ?? 1 });
  });
}

function drawInk(page: PDFPage, pts: [number, number][], color: ReturnType<typeof rgb>, width: number, opacity: number) {
  if (!pts.length) return;
  const ops = [pushGraphicsState()];
  if (opacity < 1) {
    const gs = page.doc.context.obj({ Type: "ExtGState", CA: opacity, ca: opacity });
    ops.push(setGraphicsState(page.node.newExtGState("GSink", gs)));
  }
  ops.push(setStrokingColor(color), setLineWidth(width), setLineCap(1), setLineJoin(1));
  if (pts.length === 1) { const [x, y] = pts[0]!; ops.push(moveTo(x, y), lineTo(x + 0.01, y)); }
  else {
    ops.push(moveTo(pts[0]![0], pts[0]![1]));
    // quadratic smoothing through the midpoints, written as cubic curves
    let [cx, cy] = pts[0]!;
    for (let i = 1; i < pts.length - 1; i++) {
      const [px, py] = pts[i]!, [nx, ny] = pts[i + 1]!, mx = (px + nx) / 2, my = (py + ny) / 2;
      ops.push(appendBezierCurve(cx + (2 / 3) * (px - cx), cy + (2 / 3) * (py - cy), mx + (2 / 3) * (px - mx), my + (2 / 3) * (py - my), mx, my));
      cx = mx; cy = my;
    }
    const [lx, ly] = pts[pts.length - 1]!; ops.push(lineTo(lx, ly));
  }
  ops.push(stroke(), popGraphicsState());
  page.pushOperators(...ops);
}

function fillForm(doc: PDFDocument, values: Record<string, FieldValue>, warnings: string[]) {
  const form = doc.getForm();
  for (const [name, v] of Object.entries(values)) {
    const f = form.getFieldMaybe(name);
    if (!f) { warnings.push(`Form field “${name}” was not found and was skipped.`); continue; }
    try {
      if (f instanceof PDFTextField) { const s = Array.isArray(v) ? v.join("\n") : String(v); const { text } = toWinAnsi(s); const max = f.getMaxLength(); f.setText(max ? text.slice(0, max) : text); }
      else if (f instanceof PDFCheckBox) { if (v === true || v === "true" || v === "on") f.check(); else f.uncheck(); }
      else if (f instanceof PDFRadioGroup) { if (typeof v === "string" && v) f.select(v); else f.clear(); }
      else if (f instanceof PDFDropdown) { const s = Array.isArray(v) ? v[0] : v; if (typeof s === "string" && s) { if (f.isEditable() && !f.getOptions().includes(s)) f.addOptions(s); f.select(s); } else f.clear(); }
      else if (f instanceof PDFOptionList) { const arr = Array.isArray(v) ? v : typeof v === "string" && v ? [v] : []; if (arr.length) f.select(arr); else f.clear(); }
    } catch (e) { warnings.push(`Form field “${name}” could not be set: ${(e as Error).message}`); }
  }
  try { form.updateFieldAppearances(); } catch { /* appearances are regenerated by viewers anyway */ }
}

/** After pages were deleted or moved: remove bookmarks and in-document links that would now point at the wrong or a missing page, and form fields that only lived on deleted pages. */
function pruneNavigation(doc: PDFDocument) {
  const ctx = doc.context, cat = doc.catalog;
  for (const key of ["Outlines", "OpenAction", "Dests", "PageLabels", "Threads"]) cat.delete(PDFName.of(key));
  const names = cat.lookupMaybe(PDFName.of("Names"), PDFDict); names?.delete(PDFName.of("Dests"));
  const widgetsKept = new Set<PDFRef>();
  for (const page of doc.getPages()) {
    const annots = page.node.Annots(); if (!annots) continue;
    for (let i = annots.size() - 1; i >= 0; i--) {
      const ref = annots.get(i), d = ctx.lookupMaybe(ref, PDFDict);
      if (!d) continue;
      const isLink = d.get(PDFName.of("Subtype")) === PDFName.of("Link");
      const action = d.lookupMaybe(PDFName.of("A"), PDFDict), goto = action?.get(PDFName.of("S")) === PDFName.of("GoTo");
      if (isLink && (d.has(PDFName.of("Dest")) || goto)) { annots.remove(i); continue; }
      if (ref instanceof PDFRef) widgetsKept.add(ref);
    }
  }
  try {
    const form = doc.getForm();
    for (const f of form.getFields()) {
      const kids = f.acroField.Kids(), refs: PDFRef[] = [];
      if (kids) for (let i = 0; i < kids.size(); i++) { const r = kids.get(i); if (r instanceof PDFRef) refs.push(r); } else refs.push(f.ref);
      if (refs.length && !refs.some((r) => widgetsKept.has(r))) form.removeField(f);
    }
  } catch { /* no usable form */ }
}
