// fontkit's shaping code for Indic scripts (Devanagari) was compiled with Babel and expects this global.
import "regenerator-runtime/runtime.js";
import { PDFArray, PDFDocument, PDFFont, PDFImage, PDFName, PDFString, rgb, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { hex, isDeva, runs, type Cmd, type FontKey, type Measure, type Page } from "./layout";

/** The font files, fetched however the host likes (browser fetch, Node file read). */
export type FontLoader = (file: string) => Promise<Uint8Array>;
export const FONT_FILES = { r: "NotoSans-Regular.ttf", b: "NotoSans-Bold.ttf", i: "NotoSans-Italic.ttf", dr: "NotoSansDevanagari-Regular.ttf", db: "NotoSansDevanagari-Bold.ttf" } as const;
type Slot = keyof typeof FONT_FILES;

export interface Fonts { measure: Measure; cover: (font: FontKey, ch: string) => boolean; embedInto: (pdf: PDFDocument) => Promise<Record<Slot, PDFFont>>; bytes: Record<Slot, Uint8Array> }

/** Loads the fonts once. `measure` is what layout uses; `embedInto` puts subsets of the same fonts into a document being saved. */
export async function loadFonts(load: FontLoader): Promise<Fonts> {
  const entries = await Promise.all((Object.keys(FONT_FILES) as Slot[]).map(async (k) => [k, await load(FONT_FILES[k])] as const));
  const bytes = Object.fromEntries(entries) as Record<Slot, Uint8Array>;
  const scratch = await PDFDocument.create(); scratch.registerFontkit(fontkit);
  const f = Object.fromEntries(await Promise.all(entries.map(async ([k, b]) => [k, await scratch.embedFont(b, { subset: false })]))) as Record<Slot, PDFFont>;
  const sets = Object.fromEntries((Object.keys(f) as Slot[]).map((k) => [k, new Set(f[k].getCharacterSet())])) as Record<Slot, Set<number>>;
  const slot = (font: FontKey, deva: boolean): Slot => (deva ? (font === "b" ? "db" : "dr") : font);
  const cache = new Map<string, number>();
  const unit = (s: Slot, t: string) => { const key = `${s}|${t}`; let w = cache.get(key); if (w === undefined) { w = f[s].widthOfTextAtSize(t, 1000) / 1000; cache.set(key, w); } return w; };
  const measure: Measure = (font, size, text) => { let w = 0; for (const r of runs(text)) w += unit(slot(font, r.deva), r.s) * size; return w; };
  const cover = (font: FontKey, ch: string) => { const cp = ch.codePointAt(0)!; return cp < 32 || sets[slot(font, isDeva(cp))].has(cp); };
  return {
    measure, cover, bytes,
    async embedInto(pdf) { pdf.registerFontkit(fontkit); return Object.fromEntries(await Promise.all((Object.keys(bytes) as Slot[]).map(async (k) => [k, await pdf.embedFont(bytes[k], { subset: true })]))) as Record<Slot, PDFFont>; },
  };
}

/** Replaces characters no font has with "?" and lists them, so the page can warn instead of silently dropping letters. */
export function sanitize(fonts: Fonts, font: FontKey, text: string, missing?: Set<string>): string {
  let out = ""; for (const ch of text.replace(/[\u0000-\u0008\u000b-\u001f]/g, "")) { if (ch === "\n" || ch === "\t" || fonts.cover(font, ch)) out += ch === "\t" ? " " : ch; else { out += "?"; missing?.add(ch); } }
  return out;
}

export interface Img { bytes: Uint8Array; type: "png" | "jpg" }
/** Draws the pages into a PDF. Text keeps its real font, so it can be selected, searched and read by applicant-tracking systems. */
export async function renderPdf(pages: Page[], fonts: Fonts, o: { title: string; author?: string; subject?: string; images?: Record<string, Img> }): Promise<{ bytes: Uint8Array; missing: string[] }> {
  const pdf = await PDFDocument.create(), F = await fonts.embedInto(pdf), missing = new Set<string>();
  pdf.setTitle(o.title); if (o.author) pdf.setAuthor(o.author); if (o.subject) pdf.setSubject(o.subject); pdf.setProducer("Flick (useflick.site)"); pdf.setCreator("Flick");
  const imgs = new Map<string, PDFImage>();
  for (const [id, im] of Object.entries(o.images ?? {})) imgs.set(id, im.type === "png" ? await pdf.embedPng(im.bytes) : await pdf.embedJpg(im.bytes));
  for (const pg of pages) {
    const page = pdf.addPage([pg.w, pg.h]);
    for (const c of pg.cmds) draw(page, c, pg.h, F, fonts, imgs, missing, pdf);
  }
  return { bytes: await pdf.save(), missing: [...missing] };
}

function draw(page: PDFPage, c: Cmd, H: number, F: Record<Slot, PDFFont>, fonts: Fonts, imgs: Map<string, PDFImage>, missing: Set<string>, pdf: PDFDocument) {
  const col = (s: string) => { const [r, g, b] = hex(s); return rgb(r, g, b); };
  if (c.k === "rect") {
    page.drawRectangle({ x: c.x, y: H - c.y - c.h, width: c.w, height: c.h, color: c.fill ? col(c.fill) : undefined, borderColor: c.stroke ? col(c.stroke) : undefined, borderWidth: c.stroke ? c.sw ?? 1 : 0 });
  } else if (c.k === "line") {
    page.drawLine({ start: { x: c.x1, y: H - c.y1 }, end: { x: c.x2, y: H - c.y2 }, thickness: c.w, color: col(c.color) });
  } else if (c.k === "image") {
    const im = imgs.get(c.id); if (im) page.drawImage(im, { x: c.x, y: H - c.y - c.h, width: c.w, height: c.h });
  } else {
    const text = sanitize(fonts, c.font, c.s, missing); if (!text) return;
    const total = fonts.measure(c.font, c.size, text); let x = c.align === "r" ? c.x - total : c.align === "c" ? c.x - total / 2 : c.x;
    const x0 = x;
    for (const r of runs(text)) {
      const f = F[r.deva ? (c.font === "b" ? "db" : "dr") : c.font]; if (r.s.trim() || r.s.length) page.drawText(r.s, { x, y: H - c.y, size: c.size, font: f, color: col(c.color) });
      x += f.widthOfTextAtSize(r.s, c.size);
    }
    if (c.link) {
      const annot = pdf.context.obj({ Type: "Annot", Subtype: "Link", Rect: [x0, H - c.y - c.size * 0.25, x0 + total, H - c.y + c.size * 0.9], Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(c.link) } });
      const ref = pdf.context.register(annot); const key = PDFName.of("Annots"); const ex = page.node.lookupMaybe(key, PDFArray);
      if (ex) ex.push(ref); else page.node.set(key, pdf.context.obj([ref]));
    }
  }
}
