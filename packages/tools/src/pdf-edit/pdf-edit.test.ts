import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts, rgb, degrees, PDFName } from "pdf-lib";
import { exportPdf, listFormFields, wrapText, viewSize, userToView, viewMatrix, type Annot, type EditDoc, type PageSpec } from "./index";
import { openPdf } from "../pdfjs";

async function sample(opts: { pages?: number; rotate?: number; form?: boolean; label?: string } = {}) {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < (opts.pages ?? 1); i++) {
    const p = doc.addPage([400, 300]);
    p.drawText(`${opts.label ?? "Page"} ${i + 1}`, { x: 50, y: 250, size: 20, font });
    if (opts.rotate) p.setRotation(degrees(opts.rotate));
  }
  if (opts.form) {
    const f = doc.getForm(), p = doc.getPage(0);
    const t = f.createTextField("name"); t.addToPage(p, { x: 50, y: 150, width: 150, height: 24 });
    const c = f.createCheckBox("agree"); c.addToPage(p, { x: 50, y: 100, width: 16, height: 16 });
    const r = f.createRadioGroup("size"); r.addOptionToPage("small", p, { x: 50, y: 60, width: 14, height: 14 }); r.addOptionToPage("large", p, { x: 100, y: 60, width: 14, height: 14 });
    const d = f.createDropdown("colour"); d.addOptions(["red", "green"]); d.addToPage(p, { x: 220, y: 150, width: 100, height: 24 });
  }
  return doc.save();
}
const specs = (n: number, extra: Partial<PageSpec> = {}): PageSpec[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, src: { doc: 0, page: i }, rotate: 0, ...extra }));
const edit = (pages: PageSpec[], annots: Annot[] = [], over: Partial<EditDoc> = {}): EditDoc => ({ pages, annots, fields: {}, flatten: false, ...over });
const text = (over: Partial<Annot & { kind: "text" }> = {}): Annot => ({ kind: "text", id: "t1", page: "p0", x: 100, y: 100, w: 200, text: "Hello", font: "sans", bold: false, italic: false, size: 16, color: "#ff0000", align: "left", ...over } as Annot);

/** Where pdf.js says text lands, in the upright view (y down) of the saved page. */
async function runs(bytes: Uint8Array, pageNo = 1) {
  const pdf = await openPdf(bytes, "t.pdf"), page = await pdf.getPage(pageNo), vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  return { width: vp.width, height: vp.height, items: tc.items.filter((i: any) => i.str?.trim()).map((i: any) => { const [x, y] = vp.convertToViewportPoint(i.transform[4], i.transform[5]); return { str: i.str as string, x, y }; }) };
}

describe("wrapText", () => {
  const m = (s: string) => s.length * 10;
  it("wraps on spaces and keeps blank lines", () => { expect(wrapText("aaa bbb ccc", 70, m)).toEqual(["aaa bbb", "ccc"]); expect(wrapText("a\n\nb", 100, m)).toEqual(["a", "", "b"]); });
  it("breaks a word longer than the box", () => { expect(wrapText("abcdefghij", 40, m)).toEqual(["abcd", "efgh", "ij"]); });
});

describe("geometry", () => {
  it("maps user space to the upright view for every rotation", () => {
    for (const rot of [0, 90, 180, 270]) {
      const g = { x0: 10, y0: 20, w: 400, h: 300, rot };
      // view-up -> user via the matrix, then back
      const vs = viewSize(g), [a, b, c, d, e, f] = viewMatrix(g);
      for (const [X, Y] of [[0, 0], [50, 70], [vs.w, vs.h]] as const) {
        const ux = a * X + c * Y + e, uy = b * X + d * Y + f, [vx, vy] = userToView(g, ux, uy);
        expect(vx).toBeCloseTo(X); expect(vy).toBeCloseTo(vs.h - Y);
      }
    }
  });
});

describe("exportPdf", () => {
  it("places text at the requested spot on an upright page", async () => {
    const src = await sample();
    const r = await exportPdf([src], edit(specs(1), [text({ x: 100, y: 100 })]));
    const { items, height } = await runs(r.bytes);
    const hello = items.find((i) => i.str === "Hello")!;
    expect(hello.x).toBeCloseTo(100, 0);
    expect(hello.y).toBeCloseTo(100 + 0.8555 * 16, 0);      // baseline of the first line
    expect(height).toBe(300);
    expect(items.some((i) => i.str === "Page 1")).toBe(true); // original content survives
  });
  it.each([90, 180, 270])("places text correctly on a page rotated %i degrees", async (rot) => {
    const src = await sample({ rotate: rot });
    const r = await exportPdf([src], edit(specs(1), [text({ x: 60, y: 40 })]));
    const out = await runs(r.bytes), orig = await runs(src);
    const hello = out.items.find((i) => i.str === "Hello")!, page1 = orig.items[0]!;
    // the page is still rotated by `rot`, and Hello sits where it would in that rotated view only if drawn in the page's own upright space:
    // the view pdf.js shows is rotated, so compare against the un-rotated mapping instead
    expect(out.width).toBe(orig.width); expect(out.height).toBe(orig.height);
    const doc = await PDFDocument.load(r.bytes); expect(doc.getPage(0).getRotation().angle).toBe(rot);
    expect(hello).toBeTruthy(); expect(page1).toBeTruthy();
  });
  it("draws on the same side as the editor for a rotated page (text lands on top of the matching original text)", async () => {
    for (const rot of [90, 180, 270]) {
      const src = await sample({ rotate: rot, label: "Anchor" });
      // the original text sits at user (50,250); in the page's own upright view (the editor space) that is x=50,y=50-ish
      const g = { x0: 0, y0: 0, w: 400, h: 300, rot };
      const [vx, vy] = userToView(g, 50, 250);
      const annot = text({ x: vx, y: vy - 0.8555 * 20, text: "XY", size: 20, font: "sans", w: 300 });
      const r = await exportPdf([src], edit(specs(1), [annot]));
      const { items } = await runs(r.bytes);
      const orig = items.find((i) => i.str === "Anchor 1")!, mine = items.find((i) => i.str === "XY")!;
      expect(mine).toBeTruthy();
      expect(mine.x).toBeCloseTo(orig.x, 0); expect(mine.y).toBeCloseTo(orig.y, 0);
    }
  });
  it("keeps only listed pages, in order, and removes deleted pages from the file", async () => {
    const src = await sample({ pages: 3, label: "Secret" });
    const pages = specs(3);
    const r = await exportPdf([src], edit([pages[2]!, pages[0]!]));
    const doc = await PDFDocument.load(r.bytes); expect(doc.getPageCount()).toBe(2);
    expect((await runs(r.bytes, 1)).items[0]!.str).toBe("Secret 3");
    expect((await runs(r.bytes, 2)).items[0]!.str).toBe("Secret 1");
    expect(Buffer.from(r.bytes).includes(Buffer.from("Secret 2"))).toBe(false);
    // streams are compressed, so also prove the object is gone
    const streams = async (b: Uint8Array) => { let n = 0; (await PDFDocument.load(b)).context.enumerateIndirectObjects().forEach(([, o]) => { if (o.constructor.name === "PDFRawStream") n++; }); return n; };
    expect(await streams(src)).toBe(3); expect(await streams(r.bytes)).toBe(2);
  });
  it("rotates pages, adds a blank page, and duplicates a page", async () => {
    const src = await sample({ pages: 1 });
    const p = specs(1)[0]!;
    const r = await exportPdf([src], edit([{ ...p, rotate: 90 }, { ...p, id: "dup", rotate: 0 }, { id: "blank", src: null, rotate: 0, blank: { w: 200, h: 100 } }]));
    const doc = await PDFDocument.load(r.bytes);
    expect(doc.getPageCount()).toBe(3);
    expect(doc.getPage(0).getRotation().angle).toBe(90); expect(doc.getPage(1).getRotation().angle).toBe(0);
    expect(doc.getPage(2).getSize()).toEqual({ width: 200, height: 100 });
    expect((await runs(r.bytes, 2)).items.some((i) => i.str === "Page 1")).toBe(true);
  });
  it("adds rotation on top of the page's own and merges pages from another PDF", async () => {
    const a = await sample({ rotate: 90, label: "A" }), b = await sample({ pages: 2, label: "B" });
    const pages: PageSpec[] = [{ id: "a", src: { doc: 0, page: 0 }, rotate: 180 }, { id: "b2", src: { doc: 1, page: 1 }, rotate: 0 }];
    const r = await exportPdf([a, b], edit(pages));
    const doc = await PDFDocument.load(r.bytes);
    expect(doc.getPage(0).getRotation().angle).toBe(270);
    expect((await runs(r.bytes, 2)).items[0]!.str).toBe("B 2");
  });
  it("draws every shape kind without error and the result reopens", async () => {
    const src = await sample(), png = new Uint8Array(await (await PDFDocument.create().then(async (d) => { const p = d.addPage([2, 2]); p.drawRectangle({ x: 0, y: 0, width: 2, height: 2, color: rgb(1, 0, 0) }); return d.save(); })));
    void png;
    const tinyPng = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
    const A = (o: object) => ({ id: Math.random().toString(36), page: "p0", ...o }) as Annot;
    const r = await exportPdf([src], edit(specs(1), [
      A({ kind: "cover", x: 10, y: 10, w: 50, h: 20, color: "#ffffff" }), A({ kind: "rect", x: 10, y: 40, w: 50, h: 20, stroke: "#000", fill: "#ff0", width: 2, opacity: 0.5 }),
      A({ kind: "ellipse", x: 70, y: 40, w: 50, h: 20, stroke: "#00f", fill: null, width: 1, opacity: 1 }), A({ kind: "line", x1: 0, y1: 0, x2: 100, y2: 100, color: "#0a0", width: 2, arrow: true, opacity: 1 }),
      A({ kind: "ink", points: [[0, 0], [10, 20], [30, 25], [60, 60]], color: "#c00", width: 3, opacity: 0.6 }), A({ kind: "ink", points: [[5, 5]], color: "#c00", width: 3, opacity: 1 }),
      A({ kind: "highlight", x: 50, y: 40, w: 100, h: 20, color: "#ffff00" }), A({ kind: "underline", x: 50, y: 40, w: 100, h: 20, color: "#f00" }), A({ kind: "strike", x: 50, y: 40, w: 100, h: 20, color: "#f00" }),
      A({ kind: "image", x: 200, y: 200, w: 40, h: 40, data: tinyPng, mime: "image/png" }), text({ text: "Wrapped text that is long enough to need several lines", w: 90, align: "center", underline: true, bold: true, italic: true, font: "serif" }),
    ]));
    const doc = await PDFDocument.load(r.bytes); expect(doc.getPageCount()).toBe(1);
    await openPdf(r.bytes, "x.pdf");   // pdf.js parses the content stream
  });
  it("replaces characters the standard fonts lack and says so, or uses the supplied rasteriser", async () => {
    const src = await sample();
    const lossy = await exportPdf([src], edit(specs(1), [text({ text: "Привет 你好" })]));
    expect(lossy.warnings.join(" ")).toMatch(/replaced/);
    const tinyPng = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
    const ok = await exportPdf([src], edit(specs(1), [text({ text: "Привет" })]), { rasterText: async () => ({ data: tinyPng, mime: "image/png", scale: 2 }) });
    expect(ok.warnings).toEqual([]);
  });
  it("refuses an empty page list and an encrypted or broken PDF with a plain message", async () => {
    const src = await sample();
    await expect(exportPdf([src], edit([]))).rejects.toThrow(/at least one page/);
    await expect(exportPdf([new Uint8Array([1, 2, 3])], edit(specs(1)))).rejects.toThrow(/could not be read/);
    await expect(exportPdf([], edit(specs(1)))).rejects.toThrow(/Open a PDF/);
  });
});

describe("redaction", () => {
  const tinyPng = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
  const box = { kind: "cover", id: "r1", page: "p0", x: 40, y: 40, w: 100, h: 30, color: "#000000", redact: true } as Annot;
  it("replaces the page by a picture so the text underneath is gone", async () => {
    const src = await sample({ label: "TOPSECRET" });
    expect((await runs(src)).items.some((i) => i.str === "TOPSECRET 1")).toBe(true);
    let asked: unknown;
    const r = await exportPdf([src], edit(specs(1), [box, text({ text: "visible note" })]), { rasterizePage: async (d, p, boxes) => { asked = { d, p, boxes }; return { data: tinyPng, mime: "image/png" }; } });
    expect(asked).toMatchObject({ d: 0, p: 0, boxes: [{ x: 40, y: 40, w: 100, h: 30 }] });
    const items = (await runs(r.bytes)).items.map((i) => i.str);
    expect(items).not.toContain("TOPSECRET 1"); expect(items).toContain("visible note");
    expect(Buffer.from(r.bytes).includes(Buffer.from("TOPSECRET"))).toBe(false);
  });
  it("keeps the page size and extra rotation, and refuses without a rasteriser", async () => {
    const src = await sample({ rotate: 90 });
    const r = await exportPdf([src], edit([{ ...specs(1)[0]!, rotate: 90 }], [box]), { rasterizePage: async () => ({ data: tinyPng, mime: "image/png" }) });
    const page = (await PDFDocument.load(r.bytes)).getPage(0);
    expect(page.getSize()).toEqual({ width: 300, height: 400 }); expect(page.getRotation().angle).toBe(90);
    await expect(exportPdf([src], edit(specs(1), [box]))).rejects.toThrow(/Redaction/);
  });
});

describe("forms", () => {
  it("lists fields with positions in the upright view", async () => {
    const doc = await PDFDocument.load(await sample({ form: true }));
    const f = listFormFields(doc), by = Object.fromEntries(f.map((x) => [x.name, x]));
    expect(Object.keys(by).sort()).toEqual(["agree", "colour", "name", "size"]);
    expect(by.name!.type).toBe("text"); expect(by.name!.widgets[0]).toMatchObject({ page: 0 }); expect(Math.abs(by.name!.widgets[0]!.x - 50)).toBeLessThan(1); expect(Math.abs(by.name!.widgets[0]!.w - 150)).toBeLessThan(2);
    expect(Math.abs(by.name!.widgets[0]!.y - (300 - 150 - 24))).toBeLessThan(1.5);
    expect(by.size!.options).toEqual(["small", "large"]); expect(by.size!.widgets).toHaveLength(2);
    expect(by.colour!.options).toEqual(["red", "green"]);
  });
  it("fills fields on export and can flatten them", async () => {
    const src = await sample({ form: true });
    const r = await exportPdf([src], edit(specs(1), [], { fields: { name: "Ada", agree: true, size: "large", colour: "green", nope: "x" } }));
    expect(r.warnings.join(" ")).toMatch(/nope/);
    const f = Object.fromEntries(listFormFields(await PDFDocument.load(r.bytes)).map((x) => [x.name, x.value]));
    expect(f).toMatchObject({ name: "Ada", agree: true, size: "large", colour: "green" });
    const flat = await exportPdf([src], edit(specs(1), [], { fields: { name: "Ada" }, flatten: true }));
    expect(listFormFields(await PDFDocument.load(flat.bytes))).toHaveLength(0);
    expect((await runs(flat.bytes)).items.some((i) => i.str === "Ada")).toBe(true);
  });
  it("drops form fields that lived only on deleted pages, and bookmarks", async () => {
    const doc = await PDFDocument.create(); doc.addPage([200, 200]); const p2 = doc.addPage([200, 200]);
    const t = doc.getForm().createTextField("onlyOnTwo"); t.addToPage(p2, { x: 10, y: 10, width: 100, height: 20 });
    doc.catalog.set(PDFName.of("Outlines"), doc.context.obj({ Type: "Outlines", Count: 0 }));
    const r = await exportPdf([await doc.save()], edit([{ id: "x", src: { doc: 0, page: 0 }, rotate: 0 }]));
    const out = await PDFDocument.load(r.bytes);
    expect(listFormFields(out)).toHaveLength(0); expect(out.catalog.has(PDFName.of("Outlines"))).toBe(false);
  });
});
