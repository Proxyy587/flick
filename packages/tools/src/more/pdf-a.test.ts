import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { unzlibSync } from "fflate";
import { ToolError, type FileInput } from "@gizmobit/core";
import { noopCtx } from "../util";
import {
  pdfATools, remainingPages, duplicatePlan, parseAnnotations, pageLines,
} from "./pdf-a";
import {
  batesLabel, cropRect, diffLines, encodePng, findTextMatches, formatDate, fillTemplate, paperName, parseDateOption, parseOrganizerSpec, toRoman, watermarkPlacement, placeText,
} from "./pdf-a-core";

const mk = (name: string, bytes: Uint8Array, type = "application/pdf"): FileInput => ({ name, type, size: bytes.length, bytes });
/** Page i has width 100+i*10 so order can be read back. */
async function makePdf(n: number, texts?: string[]): Promise<FileInput> {
  const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < n; i++) {
    const p = d.addPage([100 + i * 10, 200]);
    if (texts) p.drawText(texts[i] ?? "", { x: 10, y: 100, size: 10, font });
  }
  return mk(`doc${n}.pdf`, await d.save());
}
const wide = async (n: number) => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([400, 300]); return mk("wide.pdf", await d.save()); };
const run = (id: string, files: FileInput[], o: Record<string, string | number | boolean> = {}) => {
  const t = pdfATools.find((x) => x.id === id)!;
  expect(t, id).toBeTruthy();
  return t.run({ files }, { ...Object.fromEntries(t.options.map((f) => [f.key, f.default])), ...o }, noopCtx());
};
const widths = async (b: Uint8Array) => (await PDFDocument.load(b)).getPages().map((p) => Math.round(p.getWidth()));
const textOf = async (b: Uint8Array) => (await pageLines(b, "x.pdf")).map((p) => p.join(" ")).join("|");

describe("registry shape", () => {
  it("has unique ids and honest metadata", () => {
    const ids = pdfATools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of pdfATools) { expect(t.keywords.length).toBeGreaterThanOrEqual(3); expect(t.description.length).toBeLessThan(100); expect(t.category).toBe("pdf"); }
  });
});

describe("page tools", () => {
  it("deletes pages and refuses to delete all", async () => {
    expect(remainingPages("2", 4)).toEqual([0, 2, 3]);
    expect(() => remainingPages("1-4", 4)).toThrow(ToolError);
    const r = await run("pdf-delete-pages", [await makePdf(4)], { pages: "2, 4" });
    expect(await widths(r.files![0]!.bytes)).toEqual([100, 120]);
    await expect(run("pdf-delete-pages", [await makePdf(2)], { pages: "9" })).rejects.toThrow(ToolError);
  });
  it("removes ranges", async () => {
    const r = await run("pdf-remove-page-range", [await makePdf(6)], { ranges: "2-4, 6" });
    expect(await widths(r.files![0]!.bytes)).toEqual([100, 140]);
  });
  it("duplicates after or at end", async () => {
    expect(duplicatePlan("2", 3, 1, "after").map((x) => x.index)).toEqual([0, 1, 1, 2]);
    expect(duplicatePlan("1", 3, 2, "end").map((x) => x.index)).toEqual([0, 1, 2, 0, 0]);
    const r = await run("pdf-duplicate-pages", [await makePdf(3)], { pages: "2" });
    expect(await widths(r.files![0]!.bytes)).toEqual([100, 110, 110, 120]);
  });
  it("reverses", async () => {
    const r = await run("pdf-reverse-pages", [await makePdf(3)]);
    expect(await widths(r.files![0]!.bytes)).toEqual([120, 110, 100]);
  });
  it("organizes with move, repeat and rotate", async () => {
    expect(parseOrganizerSpec("3,1-2,r5", 5)).toEqual([{ index: 2, rotate: 0 }, { index: 0, rotate: 0 }, { index: 1, rotate: 0 }, { index: 4, rotate: 90 }]);
    const r = await run("pdf-page-organizer", [await makePdf(5)], { spec: "3,r1,1" });
    const d = await PDFDocument.load(r.files![0]!.bytes);
    expect(d.getPages().map((p) => [Math.round(p.getWidth()), p.getRotation().angle])).toEqual([[120, 0], [100, 90], [100, 0]]);
    await expect(run("pdf-page-organizer", [await makePdf(2)], { spec: "9" })).rejects.toThrow(ToolError);
    await expect(run("pdf-page-organizer", [await makePdf(2)], { spec: "" })).rejects.toThrow(ToolError);
  });
  it("studio does several things at once and needs a task", async () => {
    const r = await run("pdf-studio", [await makePdf(3, ["a", "b", "c"])], { spec: "3,1", watermark: "DRAFT", stamp: "Seen" });
    const bytes = r.files![0]!.bytes;
    expect(await widths(bytes)).toEqual([120, 100]);
    expect(await textOf(bytes)).toContain("DRAFT");
    await expect(run("pdf-studio", [await makePdf(1)])).rejects.toThrow(ToolError);
  });
});

describe("stamps", () => {
  it("adds page numbers", async () => {
    const r = await run("pdf-add-page-numbers", [await makePdf(3)], { format: "Page {n} of {total}" });
    const t = await textOf(r.files![0]!.bytes);
    expect(t).toContain("Page 1 of 3");
    expect(t).toContain("Page 3 of 3");
    const skip = await run("pdf-add-page-numbers", [await makePdf(3)], { skipFirst: true, format: "{n}" });
    expect(await textOf(skip.files![0]!.bytes)).not.toContain("3");
  });
  it("formats numbers, dates and Bates labels", () => {
    expect(toRoman(14)).toBe("xiv");
    expect(fillTemplate("{n}/{total} {file} {date} {roman}", { n: 2, total: 9, file: "a", date: "d" })).toBe("2/9 a d ii");
    expect(batesLabel("ACME-", 7, 6)).toBe("ACME-000007");
    expect(formatDate(parseDateOption("2025-03-05"), "long")).toBe("5 March 2025");
    expect(formatDate(parseDateOption("2025-03-05"), "dmy")).toBe("05/03/2025");
    expect(() => parseDateOption("2025-13-45")).toThrow(ToolError);
    expect(() => parseDateOption("yesterday")).toThrow(ToolError);
  });
  it("stamps dates", async () => {
    const r = await run("pdf-add-date", [await wide(2)], { date: "2025-03-05", label: "Received: " });
    expect(await textOf(r.files![0]!.bytes)).toContain("Received: 2025-03-05");
    await expect(run("pdf-add-date", [await makePdf(1)], { date: "nope" })).rejects.toThrow(ToolError);
  });
  it("applies Bates numbers", async () => {
    const r = await run("pdf-bates-numbering", [await makePdf(3)], { start: 5 });
    expect(r.meta).toMatchObject({ first: "ACME-000005", last: "ACME-000007" });
    expect(await textOf(r.files![0]!.bytes)).toContain("ACME-000006");
  });
  it("adds headers and footers", async () => {
    const r = await run("pdf-header-footer", [await makePdf(2)], { date: "2025-01-02" });
    const t = await textOf(r.files![0]!.bytes);
    expect(t).toContain("doc2");
    expect(t).toContain("2025-01-02");
    expect(t).toContain("Page 2 of 2");
    await expect(run("pdf-header-footer", [await makePdf(1)], { headerLeft: "", headerRight: "", footerCenter: "" })).rejects.toThrow(ToolError);
  });
  it("watermarks and rejects empty or unsupported text", async () => {
    const r = await run("pdf-add-watermark", [await makePdf(2)], { text: "COPY" });
    expect(await textOf(r.files![0]!.bytes)).toContain("COPY");
    await expect(run("pdf-add-watermark", [await makePdf(1)], { text: " " })).rejects.toThrow(ToolError);
    await expect(run("pdf-add-watermark", [await makePdf(1)], { text: "日本語" })).rejects.toThrow(ToolError);
  });
  it("places text and watermark geometry correctly", () => {
    const box = { x: 0, y: 0, width: 200, height: 100 };
    expect(placeText(box, 50, 10, "center", "bottom", 20)).toEqual({ x: 75, y: 20 });
    expect(placeText(box, 50, 10, "right", "top", 10)).toEqual({ x: 140, y: 82.5 });
    const p = watermarkPlacement(200, 100, 100, 10, 0);
    expect(p.x).toBeCloseTo(50);
    expect(p.y).toBeCloseTo(46.5);
  });
});

describe("editor, sign, annotate", () => {
  it("adds text and fills then flattens a form", async () => {
    const d = await PDFDocument.create(), page = d.addPage([300, 300]);
    const tf = d.getForm().createTextField("name");
    tf.addToPage(page, { x: 20, y: 200, width: 150, height: 20 });
    const src = mk("form.pdf", await d.save());
    const r = await run("pdf-editor", [src], { text: "Hello", fields: "name = Ada", flatten: true, y: 100 });
    const out = await PDFDocument.load(r.files![0]!.bytes);
    expect(out.getForm().getFields().length).toBe(0);
    expect(await textOf(r.files![0]!.bytes)).toContain("Hello");
    expect(r.meta).toMatchObject({ "fields filled": 1 });
    await expect(run("pdf-editor", [src], { fields: "nope = x" })).rejects.toThrow(/no form field/);
    await expect(run("pdf-editor", [src], { text: "", pages: "1" })).rejects.toThrow(ToolError);
  });
  it("places a picture", async () => {
    const png = encodePng(2, 2, 2, 8, new Uint8Array(12).fill(200));
    const r = await run("pdf-editor", [await makePdf(1), mk("s.png", png, "image/png")], { text: "" });
    const doc = await PDFDocument.load(r.files![0]!.bytes);
    expect(doc.getPageCount()).toBe(1);
    await expect(run("pdf-editor", [await makePdf(1), mk("x.png", new Uint8Array([1, 2, 3]), "image/png")])).rejects.toThrow(/PNG or JPEG/);
  });
  it("flattens forms and reports when there is nothing to flatten", async () => {
    await expect(run("pdf-flatten-form", [await makePdf(1)])).rejects.toThrow(/no form fields/);
    const d = await PDFDocument.create(), page = d.addPage();
    d.getForm().createCheckBox("ok").addToPage(page, { x: 10, y: 10 });
    const r = await run("pdf-flatten-form", [mk("f.pdf", await d.save())]);
    expect(r.meta).toMatchObject({ "fields flattened": 1 });
  });
  it("signs with typed text on the last page", async () => {
    const r = await run("pdf-sign", [await wide(2)], { name: "Ada Lovelace" });
    expect(await textOf(r.files![0]!.bytes)).toContain("Ada Lovelace");
    await expect(run("pdf-sign", [await makePdf(2)])).rejects.toThrow(ToolError);
    await expect(run("pdf-sign", [await makePdf(2)], { name: "x", page: "9" })).rejects.toThrow(ToolError);
  });
  it("parses and draws annotations", async () => {
    const a = parseAnnotations("highlight 1 10 10 50 12\nunderline 1 10 5 50\nnote 2 5 5 Check this", 2);
    expect(a.map((x) => x.type)).toEqual(["highlight", "underline", "note"]);
    expect(a[2]!.text).toBe("Check this");
    expect(() => parseAnnotations("scribble 1 1 1", 2)).toThrow(ToolError);
    expect(() => parseAnnotations("box 5 1 1 1 1", 2)).toThrow(ToolError);
    expect(() => parseAnnotations("", 2)).toThrow(ToolError);
    const r = await run("pdf-annotator", [await makePdf(2)], { marks: "note 1 20 20 Look here\nbox 2 10 10 30 30" });
    expect(await textOf(r.files![0]!.bytes)).toContain("Look here");
  });
});

describe("metadata and size", () => {
  it("removes metadata", async () => {
    const d = await PDFDocument.create();
    d.addPage(); d.setTitle("Secret"); d.setAuthor("Me");
    const r = await run("pdf-remove-metadata", [mk("m.pdf", await d.save({ addDefaultPage: false }))]);
    const out = await PDFDocument.load(r.files![0]!.bytes, { updateMetadata: false });
    expect(out.getTitle()).toBeUndefined();
    expect(out.getAuthor()).toBeUndefined();
    expect(r.text).toContain("Title");
  });
  it("compress is honest when nothing is saved", async () => {
    const f = await makePdf(2);
    const r = await run("pdf-compress", [f]);
    expect(r.text).toMatch(/Nothing could be saved|saved/);
    expect(r.files![0]!.bytes.length).toBeLessThanOrEqual(f.bytes.length);
  });
  it("compress saves when the file is wasteful", async () => {
    const d = await PDFDocument.create();
    for (let i = 0; i < 40; i++) d.addPage([200, 200]).drawText(`page ${i}`, { x: 5, y: 5 });
    d.setTitle("x".repeat(500));
    const f = mk("big.pdf", await d.save({ useObjectStreams: false }));
    const r = await run("pdf-compress", [f]);
    expect(r.files![0]!.bytes.length).toBeLessThan(f.bytes.length);
    expect(r.text).toContain("saved");
  });
  it("analyzes size", async () => {
    const png = encodePng(4, 4, 2, 8, new Uint8Array(48).fill(7));
    const d = await PDFDocument.create(), p = d.addPage([100, 100]);
    p.drawImage(await d.embedPng(png), { x: 0, y: 0, width: 10, height: 10 });
    p.drawText("hi", { font: await d.embedFont(StandardFonts.Helvetica), size: 10 });
    const r = await run("pdf-size-analyzer", [mk("a.pdf", await d.save())]);
    expect(r.text).toMatch(/image/);
    expect(r.text).toMatch(/page content/);
    expect(r.meta!.images).toBe(1);
  });
});

describe("images and attachments", () => {
  it("extracts a Flate image as PNG and a JPEG unchanged", async () => {
    const pix = new Uint8Array(4 * 2 * 3).map((_, i) => i * 9);
    const png = encodePng(4, 2, 2, 8, pix);
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 2, 0, 3, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
    const d = await PDFDocument.create(), p = d.addPage();
    p.drawImage(await d.embedPng(png), { x: 0, y: 0, width: 10, height: 10 });
    p.drawImage(await d.embedJpg(jpg), { x: 20, y: 0, width: 10, height: 10 });
    const r = await run("pdf-extract-images", [mk("i.pdf", await d.save())]);
    expect(r.files!.map((f) => f.mime).sort()).toEqual(["image/jpeg", "image/png"]);
    const jf = r.files!.find((f) => f.mime === "image/jpeg")!;
    expect([...jf.bytes]).toEqual([...jpg]);
    const out = r.files!.find((f) => f.mime === "image/png")!.bytes;
    // IHDR width/height then IDAT inflates to filter-0 rows holding the same pixels.
    expect(new DataView(out.buffer, out.byteOffset).getUint32(16)).toBe(4);
    const idatAt = out.findIndex((_, i) => String.fromCharCode(...out.subarray(i, i + 4)) === "IDAT");
    const len = new DataView(out.buffer, out.byteOffset).getUint32(idatAt - 4);
    const raw = unzlibSync(out.subarray(idatAt + 4, idatAt + 4 + len));
    expect([...raw.subarray(1, 13)]).toEqual([...pix.subarray(0, 12)]);
  });
  it("says so when there are no pictures", async () => {
    const r = await run("pdf-extract-images", [await makePdf(1)]);
    expect(r.text).toMatch(/no embedded pictures/);
  });
  it("lists and extracts attachments", async () => {
    const d = await PDFDocument.create();
    d.addPage();
    await d.attach(new TextEncoder().encode("hello attach"), "note.txt", { mimeType: "text/plain", description: "A note" });
    const f = mk("att.pdf", await d.save());
    const r = await run("pdf-attachment-extractor", [f]);
    expect(r.text).toContain("note.txt");
    expect(new TextDecoder().decode(r.files![0]!.bytes)).toBe("hello attach");
    expect((await run("pdf-attachment-extractor", [await makePdf(1)])).text).toMatch(/no attached/);
    expect((await run("pdf-attachment-extractor", [f], { save: false })).files).toEqual([]);
  });
});

describe("inspectors", () => {
  it("counts pages and names paper sizes", async () => {
    expect(paperName(595.28, 841.89)).toBe("A4");
    expect(paperName(842, 595)).toBe("A4");
    expect(paperName(612, 792)).toBe("Letter");
    expect(paperName(500, 500)).toBe("Custom");
    const d = await PDFDocument.create();
    d.addPage([595.28, 841.89]); d.addPage([595.28, 841.89]); d.addPage([792, 612]);
    const r = await run("pdf-page-counter", [mk("p.pdf", await d.save())]);
    expect(r.text).toContain("3 pages");
    expect(r.text).toContain("2 x A4 portrait");
    expect(r.text).toContain("1 x Letter landscape");
  });
  it("reports page sizes, rotation and boxes", async () => {
    const d = await PDFDocument.create(), p = d.addPage([612, 792]);
    p.setRotation({ type: "degrees" as never, angle: 90 } as never);
    p.setTrimBox(10, 10, 500, 700);
    const r = await run("pdf-page-size-orientation", [mk("s.pdf", await d.save())]);
    expect(r.text).toContain("Letter, landscape, rotated 90");
    expect(r.text).toContain("TrimBox [10 10 510 710]");
  });
  it("checks versions", async () => {
    const r = await run("pdf-version-checker", [await makePdf(1)]);
    expect(r.text).toMatch(/Header version:\s+1\.\d/);
    expect(r.text).toContain("Encrypted:          no");
    expect(r.text).toContain("Fast web view:      no");
  });
  it("inspects fonts, structure and colour spaces", async () => {
    const f = await makePdf(2, ["a", "b"]);
    const fonts = await run("pdf-font-inspector", [f]);
    expect(fonts.text).toContain("Helvetica");
    expect(fonts.text).toMatch(/not embedded/);
    expect((await run("pdf-font-inspector", [mk("e.pdf", await (async () => { const d = await PDFDocument.create(); d.addPage(); return d.save(); })())])).text).toMatch(/No fonts/);
    const s = await run("pdf-structure-inspector", [f]);
    expect(s.text).toContain("Pages:          2");
    const png = encodePng(2, 2, 2, 8, new Uint8Array(12));
    const d = await PDFDocument.create(), p = d.addPage();
    p.drawImage(await d.embedPng(png), { x: 0, y: 0 });
    const c = await run("pdf-color-space-inspector", [mk("c.pdf", await d.save())]);
    expect(c.text).toContain("DeviceRGB: 1");
    expect(c.text).toContain("Annotations: 0");
  });
  it("rejects non-PDF input", async () => {
    await expect(run("pdf-version-checker", [mk("x.pdf", new Uint8Array([1, 2, 3]))])).rejects.toThrow(ToolError);
    await expect(run("pdf-page-counter", [])).rejects.toThrow(ToolError);
  });
});

describe("compare", () => {
  it("scores line changes", () => {
    expect(diffLines(["a", "b"], ["a", "b"]).score).toBe(0);
    const d = diffLines(["a", "b", "c"], ["a", "x", "c"]);
    expect(d.removed).toEqual(["b"]);
    expect(d.added).toEqual(["x"]);
    expect(d.score).toBeCloseTo(1 / 3);
    expect(diffLines(["a"], ["b"]).score).toBe(1);
  });
  it("compares two PDFs page by page", async () => {
    const a = await makePdf(2, ["same text", "old words"]), b = await makePdf(2, ["same text", "new words"]);
    const r = await run("pdf-compare", [a, b]);
    expect(r.text).toContain("Page 1: same text");
    expect(r.text).toMatch(/Page 2: change score 100%/);
    expect(r.text).toContain("- old words");
    expect(r.text).toContain("+ new words");
    await expect(run("pdf-compare", [a])).rejects.toThrow(ToolError);
  });
});

describe("browser tools (pure parts)", () => {
  it("finds redaction boxes proportionally inside a text run", () => {
    const item = { str: "Call John Smith now", transform: [10, 0, 0, 10, 100, 500], width: 190, height: 10 };
    const m = findTextMatches([item], ["john smith"], false, 0);
    expect(m).toHaveLength(1);
    expect(m[0]!.x).toBeCloseTo(150);
    expect(m[0]!.w).toBeCloseTo(100);
    expect(m[0]!.y).toBeCloseTo(497.5);
    expect(m[0]!.h).toBeCloseTo(12.5);
    expect(findTextMatches([item], ["john smith"], true, 0)).toHaveLength(0);
    expect(findTextMatches([item], ["  "], false, 0)).toHaveLength(0);
    expect(findTextMatches([item], ["o"], false, 1).length).toBeGreaterThan(1);
  });
  it("crops screenshot regions and rejects empty ones", () => {
    expect(cropRect(600, 800, 100, 50, 200, 100, 2)).toEqual({ sx: 200, sy: 100, sw: 400, sh: 200 });
    expect(cropRect(600, 800, 0, 0, 0, 0, 1)).toEqual({ sx: 0, sy: 0, sw: 600, sh: 800 });
    expect(() => cropRect(600, 800, 700, 0, 50, 50, 1)).toThrow(ToolError);
  });
  it("browser tools refuse politely without canvas support", async () => {
    if (typeof OffscreenCanvas !== "undefined") return;
    await expect(run("pdf-screenshot", [await makePdf(1)])).rejects.toThrow(ToolError);
    await expect(run("pdf-redact", [await makePdf(1)], { terms: "x" })).rejects.toThrow(ToolError);
  });
});
