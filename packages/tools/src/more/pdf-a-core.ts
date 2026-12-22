/** Shared helpers for the pdf-a batch: loading, text placement, PNG encoding and PDF object-graph inspection. */
import {
  PDFArray, PDFBool, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFObject, PDFPage, PDFStream, PDFString,
  decodePDFRawStream, concatTransformationMatrix, degrees, popGraphicsState, pushGraphicsState, rgb, type PDFFont,
} from "pdf-lib";
import { zlibSync } from "fflate";
import { ToolError, type FileInput, type OutputFile, type ToolInput } from "@flick/core";
import { parseRanges, loadDoc } from "../pdf";
import { geomOf } from "../pdf-edit/export";
import { viewMatrix, viewSize } from "../pdf-edit/geometry";
import { dropUnreachable } from "../pdf-edit/cleanup";

// ---------- loading ----------
export const loadPdf = (f: FileInput, o: { allowEmpty?: boolean } = {}): Promise<PDFDocument> => loadDoc(f, o);
export const isPdfBytes = (b: Uint8Array) => {
  const head = new TextDecoder("latin1").decode(b.subarray(0, 1024));
  return head.includes("%PDF-");
};
export function onePdf(input: ToolInput): FileInput {
  const f = input.files ?? [];
  if (!f.length) throw new ToolError("Add a PDF first.");
  if (f.length > 1) throw new ToolError("This tool takes one PDF.");
  return f[0]!;
}
/** One PDF plus an optional picture (PNG or JPEG), in any order. */
export function pdfAndImage(input: ToolInput): { pdf: FileInput; image?: FileInput } {
  const f = input.files ?? [];
  const pdfs = f.filter((x) => isPdfBytes(x.bytes)), others = f.filter((x) => !isPdfBytes(x.bytes));
  if (!pdfs.length) throw new ToolError("Add a PDF first.");
  if (pdfs.length > 1 || others.length > 1) throw new ToolError("Add one PDF and, optionally, one PNG or JPEG picture.");
  return { pdf: pdfs[0]!, image: others[0] };
}
export async function embedPicture(doc: PDFDocument, f: FileInput) {
  const b = f.bytes;
  if (b[0] === 0x89 && b[1] === 0x50) return doc.embedPng(b);
  if (b[0] === 0xff && b[1] === 0xd8) return doc.embedJpg(b);
  throw new ToolError(`${f.name} is not a PNG or JPEG picture.`);
}
export const pdfName = (n: string, suffix: string) => n.replace(/\.pdf$/i, "") + suffix + ".pdf";
export const pdfOut = (n: string, suffix: string, bytes: Uint8Array): OutputFile => ({ name: pdfName(n, suffix), mime: "application/pdf", bytes });

// ---------- pages ----------
/** Blank = every page. */
export function pageSet(spec: string, total: number): Set<number> {
  if (!spec.trim()) return new Set(Array.from({ length: total }, (_, i) => i));
  return new Set(parseRanges(spec, total));
}
export function parseOneBased(s: string, total: number, what = "Page"): number {
  const t = s.trim().toLowerCase();
  if (t === "last") return total - 1;
  const n = Number(t);
  if (!Number.isInteger(n) || n < 1 || n > total) throw new ToolError(`${what} must be a number from 1 to ${total}, or "last".`);
  return n - 1;
}

/** Page spec like "3,1-2,r5": move, repeat and rotate (r = 90 right, l = 90 left, u = upside down). */
export function parseOrganizerSpec(spec: string, total: number): { index: number; rotate: number }[] {
  const out: { index: number; rotate: number }[] = [];
  for (const raw of spec.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = raw.match(/^([rlu])?\s*(.+)$/i);
    if (!m) throw new ToolError(`"${raw}" is not a page. Use things like 3, 1-2 or r5.`);
    const rotate = ({ r: 90, l: 270, u: 180 } as Record<string, number>)[(m[1] ?? "").toLowerCase()] ?? 0;
    for (const index of parseRanges(m[2]!, total)) out.push({ index, rotate });
  }
  if (!out.length) throw new ToolError("Enter at least one page, for example 3,1-2,r5.");
  return out;
}

/** Build a new document from pages of `src`. A page used twice gets its own independent copy, so rotating one does not rotate the other. */
export async function rebuild(src: PDFDocument, entries: { index: number; rotate?: number }[]): Promise<PDFDocument> {
  const out = await PDFDocument.create();
  const unique = [...new Set(entries.map((e) => e.index))];
  const first = new Map<number, PDFPage>();
  (await out.copyPages(src, unique)).forEach((p, i) => first.set(unique[i]!, p));
  const used = new Set<number>();
  for (const e of entries) {
    let page = first.get(e.index)!;
    if (used.has(e.index)) page = (await out.copyPages(src, [e.index]))[0]!;
    used.add(e.index);
    if (e.rotate) page.setRotation(degrees((page.getRotation().angle + e.rotate) % 360));
    out.addPage(page);
  }
  dropUnreachable(out);
  return out;
}

// ---------- drawing ----------
export function parseColor(s: string, fallback = "#000000") {
  const t = (s.trim() || fallback).replace(/^#/, "");
  const full = t.length === 3 ? t.split("").map((c) => c + c).join("") : t;
  if (!/^[0-9a-f]{6}$/i.test(full)) throw new ToolError(`"${s}" is not a colour. Use a hex code like #cc0000.`);
  const n = (i: number) => parseInt(full.slice(i, i + 2), 16) / 255;
  return rgb(n(0), n(2), n(4));
}
export function widthOf(font: PDFFont, text: string, size: number): number {
  try { return font.widthOfTextAtSize(text, size); }
  catch { throw new ToolError("That text has a character the built-in font cannot draw. It covers Western European letters; remove other symbols and try again."); }
}
export type HPos = "left" | "center" | "right";
export type VPos = "top" | "bottom";
export function parsePos(s: string): [VPos, HPos] {
  const [v, h] = s.split("-");
  if ((v !== "top" && v !== "bottom") || (h !== "left" && h !== "center" && h !== "right")) throw new ToolError("Pick a position from the list.");
  return [v, h];
}
export const POSITION_OPTIONS = ["bottom-center", "bottom-left", "bottom-right", "top-center", "top-left", "top-right"].map((v) => ({
  value: v, label: v.replace("-", " ").replace(/^./, (c) => c.toUpperCase()),
}));
/** Lower-left corner for a line of text inside a box. */
export function placeText(box: { x: number; y: number; width: number; height: number }, textWidth: number, size: number, h: HPos, v: VPos, margin: number) {
  const x = h === "left" ? box.x + margin : h === "right" ? box.x + box.width - margin - textWidth : box.x + (box.width - textWidth) / 2;
  const y = v === "bottom" ? box.y + margin : box.y + box.height - margin - size * 0.75;
  return { x, y };
}
/** Draws in the page as a reader sees it: origin at the bottom-left of the visible (cropped, rotated) page. Returns that page's size. */
export function onView(page: PDFPage, draw: (view: { w: number; h: number }) => void): { w: number; h: number } {
  const g = geomOf(page), view = viewSize(g);
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...viewMatrix(g)));
  draw(view);
  page.pushOperators(popGraphicsState());
  return view;
}
export function drawAt(page: PDFPage, font: PDFFont, text: string, h: HPos, v: VPos, o: { size: number; color: ReturnType<typeof rgb>; margin: number; opacity?: number }) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return;
  const w = widthOf(font, clean, o.size);
  onView(page, (view) => {
    const { x, y } = placeText({ x: 0, y: 0, width: view.w, height: view.h }, w, o.size, h, v, o.margin);
    page.drawText(clean, { x, y, size: o.size, font, color: o.color, opacity: o.opacity });
  });
}
/** Where to put the lower-left of text so its middle sits at the page centre, turned by `angle` degrees. */
export function watermarkPlacement(W: number, H: number, textW: number, size: number, angle: number) {
  const th = (angle * Math.PI) / 180, h = size * 0.7;
  return { x: W / 2 - (textW / 2) * Math.cos(th) + (h / 2) * Math.sin(th), y: H / 2 - (textW / 2) * Math.sin(th) - (h / 2) * Math.cos(th) };
}
export function drawWatermark(page: PDFPage, font: PDFFont, text: string, o: { size: number; color: ReturnType<typeof rgb>; opacity: number; angle: number }) {
  const clean = text.replace(/\s+/g, " ").trim(), w1 = widthOf(font, clean, 1);
  onView(page, (view) => {
    const size = o.size || Math.max(8, Math.min(200, (0.7 * Math.hypot(view.w, view.h)) / w1));
    const p = watermarkPlacement(view.w, view.h, w1 * size, size, o.angle);
    page.drawText(clean, { x: p.x, y: p.y, size, font, color: o.color, opacity: o.opacity, rotate: degrees(o.angle) });
  });
}
export function drawStamp(page: PDFPage, font: PDFFont, text: string, color: ReturnType<typeof rgb>) {
  const clean = text.replace(/\s+/g, " ").trim().toUpperCase(), size = 20, pad = 6;
  const w = widthOf(font, clean, size), bw = w + pad * 2, bh = size + pad * 2;
  onView(page, (view) => {
    const x = view.w - bw - 24, y = view.h - bh - 24;
    page.drawRectangle({ x, y, width: bw, height: bh, borderColor: color, borderWidth: 2, opacity: 0, borderOpacity: 0.9 });
    page.drawText(clean, { x: x + pad, y: y + pad + 2, size, font, color });
  });
}

// ---------- templates, dates, numbers ----------
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function parseDateOption(s: string): Date {
  const t = s.trim();
  if (!t) return new Date();
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  if (!d || d.getMonth() !== Number(m![2]) - 1) throw new ToolError("Write the date as YYYY-MM-DD, for example 2025-03-31, or leave it blank for today.");
  return d;
}
export function formatDate(d: Date, fmt: string): string {
  const y = d.getFullYear(), mo = d.getMonth() + 1, da = d.getDate(), p = (n: number) => String(n).padStart(2, "0");
  switch (fmt) {
    case "dmy": return `${p(da)}/${p(mo)}/${y}`;
    case "mdy": return `${p(mo)}/${p(da)}/${y}`;
    case "long": return `${da} ${MONTHS[mo - 1]} ${y}`;
    default: return `${y}-${p(mo)}-${p(da)}`;
  }
}
export const DATE_FORMATS = [
  { value: "iso", label: "2025-03-31" }, { value: "dmy", label: "31/03/2025" }, { value: "mdy", label: "03/31/2025" }, { value: "long", label: "31 March 2025" },
];
export function toRoman(n: number): string {
  const t: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let s = "";
  for (const [v, r] of t) while (n >= v) { s += r; n -= v; }
  return s;
}
export function fillTemplate(tpl: string, v: { n: number; total: number; file: string; date: string }): string {
  return tpl.replace(/\{(n|total|file|date|roman)\}/g, (_, k: string) => (k === "roman" ? toRoman(v.n) : String((v as Record<string, string | number>)[k])));
}
export function batesLabel(prefix: string, n: number, digits: number, suffix = ""): string {
  return `${prefix}${String(n).padStart(Math.max(1, digits), "0")}${suffix}`;
}

// ---------- metadata ----------
/** Remove every Info entry and the XMP packet. Returns what was found. */
export function stripMetadata(doc: PDFDocument): string[] {
  const removed: string[] = [];
  const ref = doc.context.trailerInfo.Info;
  const info = ref ? doc.context.lookup(ref) : undefined;
  if (info instanceof PDFDict) for (const k of info.keys()) { removed.push(k.decodeText()); info.delete(k); }
  if (doc.catalog.has(PDFName.of("Metadata"))) { doc.catalog.delete(PDFName.of("Metadata")); removed.push("XMP metadata"); }
  return removed;
}

// ---------- PNG ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** colorType 0 gray, 2 RGB, 3 indexed. `rows` are packed rows exactly as PNG expects (no filter bytes). */
export function encodePng(width: number, height: number, colorType: 0 | 2 | 3, bitDepth: number, rows: Uint8Array, palette?: Uint8Array): Uint8Array {
  const chans = colorType === 2 ? 3 : 1, rowBytes = Math.ceil((width * chans * bitDepth) / 8);
  const raw = new Uint8Array((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) raw.set(rows.subarray(y * rowBytes, (y + 1) * rowBytes), y * (rowBytes + 1) + 1);
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width); dv.setUint32(4, height); ihdr[8] = bitDepth; ihdr[9] = colorType;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr)];
  if (colorType === 3 && palette) parts.push(chunk("PLTE", palette));
  parts.push(chunk("IDAT", zlibSync(raw)), chunk("IEND", new Uint8Array(0)));
  const total = parts.reduce((s, p) => s + p.length, 0), res = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { res.set(p, o); o += p.length; }
  return res;
}

// ---------- object graph ----------
export const nameOf = (o: PDFObject | undefined) => (o instanceof PDFName ? o.decodeText() : undefined);
export const numOf = (o: PDFObject | undefined) => (o instanceof PDFNumber ? o.asNumber() : undefined);
export const textOf = (o: PDFObject | undefined) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : undefined);
const N = (s: string) => PDFName.of(s);
export const dictOf = (doc: PDFDocument, o: PDFObject | undefined): PDFDict | undefined => {
  const r = o ? doc.context.lookup(o) : undefined;
  return r instanceof PDFStream ? r.dict : r instanceof PDFDict ? r : undefined;
};

export function filtersOf(dict: PDFDict): string[] {
  const f = dict.lookup(N("Filter"));
  if (f instanceof PDFName) return [f.decodeText()];
  if (f instanceof PDFArray) return Array.from({ length: f.size() }, (_, i) => nameOf(f.lookup(i)) ?? "?");
  return [];
}

export function describeColorSpace(cs: PDFObject | undefined): string {
  if (!cs) return "none";
  if (cs instanceof PDFName) return cs.decodeText();
  if (cs instanceof PDFArray) {
    const k = nameOf(cs.lookup(0));
    if (k === "ICCBased") {
      const s = cs.lookup(1), n = s instanceof PDFStream ? numOf(s.dict.lookup(N("N"))) : undefined;
      return `ICCBased (${n === 1 ? "gray" : n === 3 ? "RGB" : n === 4 ? "CMYK" : `${n ?? "?"} channels`})`;
    }
    if (k === "Indexed" || k === "I") return `Indexed on ${describeColorSpace(cs.lookup(1))}`;
    if (k === "Separation" || k === "DeviceN") return `${k} (${nameOf(cs.lookup(1)) ?? "named inks"})`;
    return k ?? "unknown";
  }
  return "unknown";
}
/** Reduce a colour space to what a PNG can hold. */
export function csKind(cs: PDFObject | undefined): { kind: "gray" | "rgb" | "cmyk" | "indexed" | "other"; comps: number } {
  const d = describeColorSpace(cs);
  if (/^(DeviceGray|CalGray|G)$/.test(d) || d === "ICCBased (gray)") return { kind: "gray", comps: 1 };
  if (/^(DeviceRGB|CalRGB|RGB)$/.test(d) || d === "ICCBased (RGB)") return { kind: "rgb", comps: 3 };
  if (/^(DeviceCMYK|CMYK)$/.test(d) || d === "ICCBased (CMYK)") return { kind: "cmyk", comps: 4 };
  if (d.startsWith("Indexed")) return { kind: "indexed", comps: 1 };
  return { kind: "other", comps: 0 };
}

export interface ImageInfo {
  ref: string; width: number; height: number; bpc: number; filters: string[]; colorSpace: string; bytes: number;
  stream: PDFStream; hasSMask: boolean; isMask: boolean; csObj: PDFObject | undefined;
}
export function collectImages(doc: PDFDocument): ImageInfo[] {
  const out: ImageInfo[] = [];
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFStream) || nameOf(obj.dict.lookup(N("Subtype"))) !== "Image") continue;
    const cs = obj.dict.lookup(N("ColorSpace"));
    const isMask = obj.dict.lookup(N("ImageMask")) instanceof PDFBool && (obj.dict.lookup(N("ImageMask")) as PDFBool).asBoolean();
    out.push({
      ref: ref.toString(), width: numOf(obj.dict.lookup(N("Width"))) ?? 0, height: numOf(obj.dict.lookup(N("Height"))) ?? 0,
      bpc: numOf(obj.dict.lookup(N("BitsPerComponent"))) ?? (isMask ? 1 : 8), filters: filtersOf(obj.dict),
      colorSpace: isMask ? "stencil mask" : describeColorSpace(cs), bytes: obj.getContentsSize(), stream: obj,
      hasSMask: obj.dict.has(N("SMask")), isMask, csObj: cs,
    });
  }
  return out;
}

/** Turn a PDF image into a PNG where that is straightforward; otherwise say why not. */
export function imageToPng(doc: PDFDocument, img: ImageInfo): { png: Uint8Array } | { skip: string } {
  if (img.isMask) return { skip: "it is a stencil mask, not a picture" };
  if (img.stream.dict.has(N("Decode"))) return { skip: "it uses a custom decode array" };
  const bad = img.filters.find((f) => !["FlateDecode", "Fl", "LZWDecode", "ASCII85Decode", "ASCIIHexDecode", "RunLengthDecode"].includes(f));
  if (bad) return { skip: `its compression (${bad}) cannot be unpacked here` };
  const k = csKind(img.csObj);
  if (k.kind === "cmyk") return { skip: "it is CMYK, which PNG cannot hold" };
  if (k.kind === "other") return { skip: `its colour space (${img.colorSpace}) is not supported` };
  if (k.kind === "rgb" && img.bpc !== 8 && img.bpc !== 16) return { skip: `it uses ${img.bpc} bits per colour` };
  let raw: Uint8Array;
  try { raw = img.filters.length ? decodePDFRawStream(img.stream as never).decode() : (img.stream as unknown as { getContents(): Uint8Array }).getContents(); }
  catch { return { skip: "its data could not be unpacked" }; }
  const rowBytes = Math.ceil((img.width * k.comps * img.bpc) / 8);
  if (!img.width || !img.height || raw.length < rowBytes * img.height) return { skip: "its data does not match its size" };
  const rows = raw.subarray(0, rowBytes * img.height);
  if (k.kind === "gray") return { png: encodePng(img.width, img.height, 0, img.bpc, rows) };
  if (k.kind === "rgb") return { png: encodePng(img.width, img.height, 2, img.bpc, rows) };
  const cs = img.csObj as PDFArray, base = csKind(cs.lookup(1)), hival = numOf(cs.lookup(2)) ?? 0, look = cs.lookup(3);
  const table = textOfBytes(look) ?? (look instanceof PDFStream ? safeDecode(look) : undefined);
  if (!table || (base.kind !== "rgb" && base.kind !== "gray")) return { skip: "its palette could not be read" };
  const pal = new Uint8Array((hival + 1) * 3);
  for (let i = 0; i <= hival; i++) for (let c = 0; c < 3; c++) pal[i * 3 + c] = base.kind === "rgb" ? (table[i * 3 + c] ?? 0) : (table[i] ?? 0);
  if (img.bpc > 8) return { skip: "its palette depth is not supported" };
  return { png: encodePng(img.width, img.height, 3, img.bpc, rows, pal) };
}
const textOfBytes = (o: PDFObject | undefined) => (o instanceof PDFString || o instanceof PDFHexString ? o.asBytes() : undefined);
function safeDecode(s: PDFStream): Uint8Array | undefined {
  try { return decodePDFRawStream(s as never).decode(); } catch { return undefined; }
}
export function decodeStream(s: PDFStream): Uint8Array | undefined {
  const f = filtersOf(s.dict);
  if (!f.length) return (s as unknown as { getContents(): Uint8Array }).getContents();
  return safeDecode(s);
}

// ---------- fonts ----------
const STANDARD_14 = /^(Helvetica|Times|Courier|Symbol|ZapfDingbats|Arial|TimesNewRoman|CourierNew)/;
export interface FontInfo { name: string; type: string; embedded: boolean; subset: boolean; status: string; encoding: string }
export function collectFonts(doc: PDFDocument): FontInfo[] {
  const out: FontInfo[] = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict) || nameOf(obj.lookup(N("Type"))) !== "Font") continue;
    const type = nameOf(obj.lookup(N("Subtype"))) ?? "?";
    if (type === "CIDFontType0" || type === "CIDFontType2") continue;
    const name = nameOf(obj.lookup(N("BaseFont"))) ?? nameOf(obj.lookup(N("Name"))) ?? "(unnamed)";
    let desc = dictOf(doc, obj.lookup(N("FontDescriptor")));
    if (type === "Type0") {
      const dsc = obj.lookup(N("DescendantFonts"));
      const first = dsc instanceof PDFArray ? dictOf(doc, dsc.lookup(0)) : undefined;
      if (first) desc = dictOf(doc, first.lookup(N("FontDescriptor")));
    }
    const embedded = type === "Type3" || !!desc && (desc.has(N("FontFile")) || desc.has(N("FontFile2")) || desc.has(N("FontFile3")));
    const enc = obj.lookup(N("Encoding"));
    const encoding = enc instanceof PDFName ? enc.decodeText() : enc instanceof PDFDict ? "custom" : "built-in";
    const subset = /^[A-Z]{6}\+/.test(name);
    const status = embedded ? (type === "Type3" ? "drawn glyphs (Type 3)" : subset ? "embedded (subset)" : "embedded")
      : STANDARD_14.test(name) ? "not embedded: a standard font the viewer supplies" : "not embedded: the viewer will substitute another font";
    out.push({ name, type, embedded, subset, status, encoding });
  }
  return out;
}

// ---------- annotations, attachments ----------
export function annotationTypes(doc: PDFDocument): { page: number; subtype: string }[] {
  const out: { page: number; subtype: string }[] = [];
  doc.getPages().forEach((p, i) => {
    const a = p.node.lookupMaybe(N("Annots"), PDFArray);
    if (!a) return;
    for (let k = 0; k < a.size(); k++) { const d = dictOf(doc, a.lookup(k)); out.push({ page: i + 1, subtype: nameOf(d?.lookup(N("Subtype"))) ?? "unknown" }); }
  });
  return out;
}
export interface Attachment { name: string; description: string; size?: number; mime: string; stream?: PDFStream }
function fileSpec(doc: PDFDocument, spec: PDFObject | undefined, fallback: string): Attachment | undefined {
  const d = dictOf(doc, spec);
  if (!d) return undefined;
  const ef = dictOf(doc, d.lookup(N("EF")));
  const st = ef?.lookup(N("UF")) ?? ef?.lookup(N("F"));
  const stream = st instanceof PDFStream ? st : undefined;
  const params = stream ? dictOf(doc, stream.dict.lookup(N("Params"))) : undefined;
  return {
    name: textOf(d.lookup(N("UF"))) ?? textOf(d.lookup(N("F"))) ?? fallback, description: textOf(d.lookup(N("Desc"))) ?? "",
    size: numOf(params?.lookup(N("Size"))) ?? (stream ? undefined : undefined), mime: nameOf(stream?.dict.lookup(N("Subtype"))) ?? "", stream,
  };
}
export function listAttachments(doc: PDFDocument): Attachment[] {
  const out: Attachment[] = [];
  const walk = (node: PDFDict | undefined, depth: number) => {
    if (!node || depth > 20) return;
    const names = node.lookup(N("Names"));
    if (names instanceof PDFArray) for (let i = 0; i + 1 < names.size(); i += 2) {
      const a = fileSpec(doc, names.get(i + 1), textOf(names.lookup(i)) ?? `attachment-${out.length + 1}`);
      if (a) out.push(a);
    }
    const kids = node.lookup(N("Kids"));
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(dictOf(doc, kids.lookup(i)), depth + 1);
  };
  walk(dictOf(doc, dictOf(doc, doc.catalog.lookup(N("Names")))?.lookup(N("EmbeddedFiles"))), 0);
  doc.getPages().forEach((p) => {
    const a = p.node.lookupMaybe(N("Annots"), PDFArray);
    if (!a) return;
    for (let k = 0; k < a.size(); k++) {
      const d = dictOf(doc, a.lookup(k));
      if (nameOf(d?.lookup(N("Subtype"))) === "FileAttachment") { const at = fileSpec(doc, d!.get(N("FS")), `attachment-${out.length + 1}`); if (at) out.push(at); }
    }
  });
  return out;
}

// ---------- sizes ----------
export const PAPER: [string, number, number][] = [
  ["A0", 2384, 3370], ["A1", 1684, 2384], ["A2", 1191, 1684], ["A3", 842, 1191], ["A4", 595, 842], ["A5", 420, 595], ["A6", 298, 420],
  ["B4", 709, 1001], ["B5", 499, 709], ["Letter", 612, 792], ["Legal", 612, 1008], ["Tabloid", 792, 1224], ["Executive", 522, 756],
];
export function paperName(w: number, h: number, tol = 3): string {
  const [a, b] = w <= h ? [w, h] : [h, w];
  return PAPER.find(([, pw, ph]) => Math.abs(pw - a) <= tol && Math.abs(ph - b) <= tol)?.[0] ?? "Custom";
}
export interface PageGeometry { page: number; width: number; height: number; rotation: number; paper: string; orientation: "portrait" | "landscape" | "square" }
export function pageGeometry(doc: PDFDocument): PageGeometry[] {
  return doc.getPages().map((p, i) => {
    const mb = p.getMediaBox(), rot = ((p.getRotation().angle % 360) + 360) % 360, swap = rot === 90 || rot === 270;
    const width = swap ? mb.height : mb.width, height = swap ? mb.width : mb.height;
    return { page: i + 1, width, height, rotation: rot, paper: paperName(width, height), orientation: Math.abs(width - height) < 1 ? "square" : width > height ? "landscape" : "portrait" };
  });
}
export function boxOf(page: PDFPage, key: string): number[] | undefined {
  const a = page.node.lookupMaybe(N(key), PDFArray);
  if (!a) return undefined;
  const v = Array.from({ length: a.size() }, (_, i) => numOf(a.lookup(i)) ?? 0);
  return v.length === 4 ? v : undefined;
}

// ---------- size analysis ----------
export interface SizeEntry { kind: string; label: string; bytes: number }
export function analyzeSize(doc: PDFDocument): SizeEntry[] {
  const fontFiles = new Map<string, string>(), contents = new Map<string, number>();
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFDict && nameOf(obj.lookup(N("Type"))) === "FontDescriptor") {
      const fname = nameOf(obj.lookup(N("FontName"))) ?? "font";
      for (const k of ["FontFile", "FontFile2", "FontFile3"]) { const r = obj.get(N(k)); if (r) fontFiles.set(r.toString(), fname); }
    }
  }
  doc.getPages().forEach((p, i) => {
    const c = p.node.get(N("Contents"));
    const refs = c instanceof PDFArray ? Array.from({ length: c.size() }, (_, k) => c.get(k)) : [c];
    for (const r of refs) if (r) contents.set(r.toString(), i + 1);
  });
  const out: SizeEntry[] = [];
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFStream)) continue;
    const key = ref.toString(), bytes = obj.getContentsSize(), type = nameOf(obj.dict.lookup(N("Type"))), sub = nameOf(obj.dict.lookup(N("Subtype")));
    if (fontFiles.has(key)) out.push({ kind: "font", label: fontFiles.get(key)!, bytes });
    else if (contents.has(key)) out.push({ kind: "page content", label: `page ${contents.get(key)}`, bytes });
    else if (sub === "Image") {
      const w = numOf(obj.dict.lookup(N("Width"))), h = numOf(obj.dict.lookup(N("Height")));
      out.push({ kind: "image", label: `${w}×${h} ${describeColorSpace(obj.dict.lookup(N("ColorSpace")))} ${filtersOf(obj.dict).join("+") || "raw"} (${key})`, bytes });
    } else if (sub === "Form") out.push({ kind: "form xobject", label: key, bytes });
    else if (type === "ObjStm") out.push({ kind: "object stream", label: key, bytes });
    else if (type === "XRef") out.push({ kind: "cross-reference", label: key, bytes });
    else if (type === "Metadata") out.push({ kind: "metadata", label: "XMP", bytes });
    else if (type === "EmbeddedFile" || type === "Filespec") out.push({ kind: "attachment", label: key, bytes });
    else if (obj.dict.has(N("N")) && obj.dict.has(N("Alternate"))) out.push({ kind: "colour profile", label: key, bytes });
    else out.push({ kind: "other stream", label: key, bytes });
  }
  return out.sort((a, b) => b.bytes - a.bytes);
}

// ---------- text matching (redaction) ----------
export interface TextItem { str: string; transform: number[]; width: number; height: number }
export interface Rect { x: number; y: number; w: number; h: number; term: string }
/** The padded box (PDF points, origin bottom-left) around characters [start, end) of one text run. */
export function spanRect(it: TextItem, start: number, end: number, pad: number): Omit<Rect, "term"> {
  const [a = 1, b = 0, , , e = 0, f = 0] = it.transform, sx = Math.hypot(a, b) || 1, ux = a / sx, uy = b / sx;
  const startLen = (it.width * start) / it.str.length, endLen = (it.width * end) / it.str.length;
  const h = it.height || sx, px = -uy * h, py = ux * h;
  const sxp = e + ux * startLen, syp = f + uy * startLen, exp = e + ux * endLen, eyp = f + uy * endLen;
  const xs = [sxp - px * 0.25, exp - px * 0.25, sxp + px * 1.0, exp + px * 1.0], ys = [syp - py * 0.25, eyp - py * 0.25, syp + py * 1.0, eyp + py * 1.0];
  const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
/** Find terms inside single text runs and return a padded box (PDF points, origin bottom-left) for each hit. */
export function findTextMatches(items: TextItem[], terms: string[], caseSensitive: boolean, pad: number): Rect[] {
  const out: Rect[] = [];
  const wanted = terms.map((t) => t.trim()).filter(Boolean);
  for (const it of items) {
    const hay = caseSensitive ? it.str : it.str.toLowerCase();
    if (!hay || it.str.length === 0) continue;
    for (const term of wanted) {
      const needle = caseSensitive ? term : term.toLowerCase();
      for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) out.push({ ...spanRect(it, at, at + needle.length, pad), term });
    }
  }
  return out;
}

// ---------- screenshot geometry ----------
export function cropRect(pageW: number, pageH: number, x: number, y: number, w: number, h: number, scale: number) {
  const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(pageW, w > 0 ? x + w : pageW), y1 = Math.min(pageH, h > 0 ? y + h : pageH);
  if (x1 - x0 < 1 || y1 - y0 < 1) throw new ToolError("That region is outside the page. Measure from the top-left corner in points, and keep it within the page.");
  return { sx: Math.floor(x0 * scale), sy: Math.floor(y0 * scale), sw: Math.ceil((x1 - x0) * scale), sh: Math.ceil((y1 - y0) * scale) };
}

// ---------- diff ----------
export interface PageDiff { score: number; removed: string[]; added: string[]; approximate: boolean }
/** Line-level comparison. score 0 = identical, 1 = nothing in common. */
export function diffLines(a: string[], b: string[]): PageDiff {
  const x = a.map((s) => s.trim()).filter(Boolean), y = b.map((s) => s.trim()).filter(Boolean);
  if (!x.length && !y.length) return { score: 0, removed: [], added: [], approximate: false };
  if (x.length * y.length > 4_000_000) {
    const count = new Map<string, number>();
    for (const s of x) count.set(s, (count.get(s) ?? 0) + 1);
    let common = 0;
    for (const s of y) { const c = count.get(s) ?? 0; if (c > 0) { common++; count.set(s, c - 1); } }
    return { score: 1 - (2 * common) / (x.length + y.length), removed: [], added: [], approximate: true };
  }
  const n = x.length, m = y.length, L: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i]![j] = x[i] === y[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const removed: string[] = [], added: string[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) { i++; j++; }
    else if (L[i + 1]![j]! >= L[i]![j + 1]!) removed.push(x[i++]!);
    else added.push(y[j++]!);
  }
  while (i < n) removed.push(x[i++]!);
  while (j < m) added.push(y[j++]!);
  return { score: 1 - (2 * L[0]![0]!) / (n + m), removed, added, approximate: false };
}
