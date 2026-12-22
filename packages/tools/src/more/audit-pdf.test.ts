/** Regression tests from the PDF tool audit: hostile inputs, rotated pages, and content that must not survive in the output. */
import { describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream, degrees } from "pdf-lib";
import { ToolError, type FileInput, type Options, type ToolDefinition } from "@flick/core";
import { noopCtx } from "../util";
import { exampleFile } from "../example-files";
import { EXAMPLES } from "../examples-data";
import { openPdf } from "../pdfjs";
import { pdfTools, parseRanges } from "../pdf";
import { pdfATools } from "./pdf-a";
import { pdfBTools } from "./pdf-b";
import { pdfQpdfTools, qpdf, unlock } from "./pdf-qpdf";
import { exportPdf } from "../pdf-edit";

const ALL: ToolDefinition[] = [...pdfTools, ...pdfATools, ...pdfBTools, ...pdfQpdfTools];
const tool = (id: string) => ALL.find((t) => t.id === id)!;
const fi = (name: string, bytes: Uint8Array): FileInput => ({ name, type: "application/pdf", size: bytes.length, bytes });
const run = (id: string, files: FileInput[], o: Options = {}) => tool(id).run({ files }, { ...Object.fromEntries(tool(id).options.map((f) => [f.key, f.default])), ...o }, noopCtx());

async function mk(n: number, edit?: (d: PDFDocument) => void) {
  const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < n; i++) d.addPage([400, 600]).drawText(`SECRET${i + 1}`, { x: 20, y: 300, font, size: 12 });
  edit?.(d);
  return d.save({ addDefaultPage: false });
}
/** Page 1 carries a link to page 2. */
const linked = () => mk(3, (d) => {
  const [p1, p2] = d.getPages();
  p1!.node.set(PDFName.of("Annots"), d.context.obj([d.context.register(d.context.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 0, 10, 10], Dest: [p2!.ref, "Fit"] }))]));
});
/** Every stream in the file, unpacked, as one string (pdf-lib writes text as hex). */
async function contents(bytes: Uint8Array) {
  const d = await PDFDocument.load(bytes);
  return d.context.enumerateIndirectObjects().map(([, o]) => { if (!(o instanceof PDFRawStream)) return ""; try { return new TextDecoder("latin1").decode(decodePDFRawStream(o).decode()); } catch { return ""; } }).join("\n");
}
const hex = (s: string) => [...s].map((c) => c.charCodeAt(0).toString(16).toUpperCase()).join("");
/** Where each piece of text lands on the page as displayed (origin top-left). */
async function placed(bytes: Uint8Array) {
  const page = await (await openPdf(bytes, "t.pdf")).getPage(1), vp = page.getViewport({ scale: 1 });
  const items = (await page.getTextContent()).items as { str: string; transform: number[] }[];
  return { w: vp.width, h: vp.height, items: items.filter((i) => i.str.trim()).map((i) => { const [x, y] = vp.convertToViewportPoint(i.transform[4]!, i.transform[5]!) as number[]; return { str: i.str, x: x!, y: y! }; }) };
}

const NEEDS: Record<string, Options> = { "pdf-reorder-pages": { order: "1" }, "pdf-page-organizer": { spec: "1" }, "pdf-studio": { watermark: "X" }, "pdf-editor": { text: "x" }, "pdf-sign": { name: "x" }, "pdf-delete-pages": { pages: "1" }, "pdf-remove-page-range": { ranges: "1" } };
// these take something other than a PDF, need a canvas, or are qpdf tools with their own messages
const PDF_READERS = ALL.filter((t) => t.accepts.mime?.includes("application/pdf") && !t.needsBrowser && !/pdf-(unlock|protect|repair)/.test(t.id));

describe("files that cannot be used give a plain message", () => {
  it.each(PDF_READERS.map((t) => t.id))("%s", async (id) => {
    const good = await mk(2), enc = (await qpdf(good, (i, o) => ["--encrypt", "a", "b", "256", "--", i, o])).out!;
    for (const bad of [new TextEncoder().encode("%PDF-1.7\ngarbage"), new TextEncoder().encode("nope"), enc]) {
      const files = tool(id).accepts.min === 2 ? [fi("a.pdf", bad), fi("b.pdf", good)] : [fi("a.pdf", bad)];
      // the version checker is the one tool that can still say something about a locked file
      if (id === "pdf-version-checker" && bad === enc) expect((await run(id, files)).meta!.encrypted).toBe("yes");
      else await expect(run(id, files, NEEDS[id])).rejects.toBeInstanceOf(ToolError);
    }
  });
  it("says a file with no pages has no pages", async () => {
    const zero = fi("z.pdf", await mk(0));
    for (const id of ["pdf-split", "pdf-rotate", "pdf-metadata", "pdf-sign", "pdf-n-up", "pdf-bates-numbering"]) await expect(run(id, [zero], NEEDS[id])).rejects.toThrow(/no pages/);
    expect((await run("pdf-page-counter", [zero])).meta!.pages).toBe(0);
  });
  it("accepts a pasted en dash in page ranges", () => expect(parseRanges("1–3", 3)).toEqual([0, 1, 2]));
});

describe("removed content does not stay in the file", () => {
  it.each([["pdf-delete-pages", { pages: "2" }], ["pdf-extract-pages", { pages: "1,3" }], ["pdf-reorder-pages", { order: "3,1" }], ["pdf-remove-page-range", { ranges: "2" }]] as [string, Options][])("%s drops a linked page's text", async (id, o) => {
    const out = (await run(id, [fi("l.pdf", await linked())], o)).files![0]!.bytes, all = await contents(out);
    expect(all).toContain(hex("SECRET1"));
    expect(all).not.toContain(hex("SECRET2"));
  });
  it("split, and the editor's page deletion, do the same", async () => {
    const src = await linked();
    expect(await contents((await run("pdf-split", [fi("l.pdf", src)])).files![0]!.bytes)).not.toContain(hex("SECRET2"));
    const edited = await exportPdf([src], { pages: [{ id: "a", src: { doc: 0, page: 0 }, rotate: 0 }], annots: [], fields: {}, flatten: false });
    expect(await contents(edited.bytes)).not.toContain(hex("SECRET2"));
  });
  it("removing metadata removes the XMP packet itself", async () => {
    const src = await mk(1, (d) => { d.setAuthor("Ada"); d.catalog.set(PDFName.of("Metadata"), d.context.register(d.context.stream("<x>AUTHOR-IN-XMP</x>", { Type: "Metadata", Subtype: "XML" }))); });
    for (const [id, o] of [["pdf-remove-metadata", {}], ["pdf-metadata", { strip: true }]] as [string, Options][]) {
      const out = (await run(id, [fi("m.pdf", src)], o)).files![0]!.bytes;
      expect(new TextDecoder("latin1").decode(out)).not.toContain("AUTHOR-IN-XMP");
      expect((await PDFDocument.load(out, { updateMetadata: false })).getAuthor()).toBeUndefined();
    }
  });
});

describe("rotated pages", () => {
  it.each([90, 180, 270])("page numbers land bottom centre, upright, at %i degrees", async (angle) => {
    const src = await mk(1, (d) => d.getPage(0).setRotation(degrees(angle)));
    const r = await placed((await run("pdf-add-page-numbers", [fi("r.pdf", src)])).files![0]!.bytes);
    const n = r.items.find((i) => i.str.startsWith("Page"))!;
    expect(n.y).toBeCloseTo(r.h - 28, 0);
    expect(Math.abs(n.x - r.w / 2)).toBeLessThan(40);
  });
  it("a signature lands where asked on a rotated page, and off-page positions are refused", async () => {
    const src = fi("r.pdf", await mk(1, (d) => d.getPage(0).setRotation(degrees(90))));
    const r = await placed((await run("pdf-sign", [src], { name: "Ada" })).files![0]!.bytes);
    const s = r.items.find((i) => i.str === "Ada")!;
    expect([Math.round(s.x), Math.round(s.y)]).toEqual([72, r.h - 90]);
    await expect(run("pdf-sign", [src], { name: "Ada", y: 500 })).rejects.toThrow(/off the page/);
  });
});

describe("other fixes", () => {
  it("header and footer cope with a file name the font cannot draw", async () => {
    await expect(run("pdf-header-footer", [fi("日本.pdf", await mk(1))])).resolves.toBeTruthy();
  });
  it("odd and even as two files works on a single page", async () => {
    expect((await run("pdf-odd-even-pages", [fi("a.pdf", await mk(1))], { which: "both" })).files).toHaveLength(1);
  });
  it("front and back interleave", async () => {
    const f = fi("a.pdf", await mk(2));
    expect((await run("pdf-merge-front-back", [f, f])).meta!.pages).toBe(4);
  });
  it("resizing keeps filled form values", async () => {
    const out = (await run("pdf-resize-pages", [await exampleFile("pdf-form")])).files![0]!.bytes;
    const text = (await (await (await openPdf(out, "o.pdf")).getPage(1)).getTextContent()).items.map((i) => (i as { str: string }).str).join(" ");
    expect(text).toContain("Ada Lovelace");
  });
  it("refuses to make a PDF that would be mostly question marks", async () => {
    await expect(tool("text-to-pdf").run({ text: "これは日本語の文章です。これも日本語です。" }, { page: "a4", fontSize: 11, margin: 20, font: "sans" }, noopCtx())).rejects.toThrow(/Latin/);
  });
  it("protect keeps restrictions even without an owner password, and takes a password starting with @", async () => {
    const out = (await run("pdf-protect", [fi("a.pdf", await mk(1))], { password: "@home", print: false })).files![0]!.bytes;
    // qpdf prints its report to the console
    const lines: string[] = [], spy = vi.spyOn(console, "log").mockImplementation((...a) => void lines.push(a.join(" ")));
    try { await qpdf(out, (i) => ["--password=@home", "--show-encryption", i]); } finally { spy.mockRestore(); }
    expect(lines.join("\n")).toContain("Supplied password is user password");
    expect(lines.join("\n")).not.toContain("Supplied password is owner password");
    await expect(unlock(out, "@home")).resolves.toBeTruthy();
  });
});

describe("try-an-example still runs", () => {
  const withExample = ALL.filter((t) => !t.needsBrowser && EXAMPLES[t.id]);
  it.each(withExample.map((t) => t.id))("%s", async (id) => {
    const ex = EXAMPLES[id]!, kinds = ex.file ? [ex.file].flat() : [];
    const input = { text: ex.text, files: kinds.length ? await Promise.all(kinds.map(exampleFile)) : undefined };
    await expect(tool(id).run(input, { ...Object.fromEntries(tool(id).options.map((f) => [f.key, f.default])), ...ex.options }, noopCtx())).resolves.toBeTruthy();
  });
});
