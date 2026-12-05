import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts, degrees } from "pdf-lib";
import { zipSync, strToU8 } from "fflate";
import { ToolError, type FileInput } from "@gizmobit/core";
import { noopCtx } from "../util";
import { openPdf } from "../pdfjs";
import * as T from "./pdf-b";
import { pdfBTools } from "./pdf-b";
import { toPrintable } from "./pdf-b-layout";
import { decodeEntities, htmlToBlocks, inlineRuns, markdownToBlocks, parseSlideXml } from "./pdf-b-parse";
import { bookletOrder, contentBounds, fitBox, gridCells, interleave, nUpGrid, parityPages } from "./pdf-b-pages";

const file = (name: string, type: string, bytes: Uint8Array): FileInput => ({ name, type, size: bytes.length, bytes });
const run = (t: { options: { key: string; default: unknown }[]; run: (i: never, o: never, c: never) => Promise<import("@gizmobit/core").ToolOutput> }, input: { text?: string; files?: FileInput[] }, o: Record<string, string | number | boolean> = {}) =>
  t.run(input as never, { ...Object.fromEntries(t.options.map((f) => [f.key, f.default])), ...o } as never, noopCtx() as never);

async function makePdf(pages: string[] | number, name = "doc.pdf", size: [number, number] = [200, 300]): Promise<FileInput> {
  const d = await PDFDocument.create();
  const font = await d.embedFont(StandardFonts.Helvetica);
  const list = typeof pages === "number" ? Array.from({ length: pages }, (_, i) => `Page ${i + 1} text`) : pages;
  for (const t of list) d.addPage(size).drawText(t, { x: 20, y: 150, size: 14, font });
  return file(name, "application/pdf", await d.save());
}
const info = async (b: Uint8Array) => { const d = await PDFDocument.load(b); return { n: d.getPageCount(), sizes: d.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]) }; };
const textsOf = async (b: Uint8Array) => {
  const doc = await openPdf(b, "x.pdf"), out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) out.push(((await (await doc.getPage(i)).getTextContent()).items as { str: string }[]).map((x) => x.str).join(" ").replace(/\s+/g, " ").trim());
  return out;
};

describe("registry shape", () => {
  it("has unique ids, pdf category, keywords", () => {
    const ids = pdfBTools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of pdfBTools) { expect(t.category).toBe("pdf"); expect(t.keywords.length).toBeGreaterThanOrEqual(3); expect(t.description.length).toBeLessThan(100); }
  });
});

describe("printable text", () => {
  it("keeps Latin, swaps known, replaces the rest and counts", () => {
    expect(toPrintable("café “x” €5")).toEqual({ text: "café “x” €5", replaced: 0 });
    const r = toPrintable("a\tb 日本 −");
    expect(r.text).toBe("a    b ??" + " -");
    expect(r.replaced).toBe(2);
  });
});

describe("text-to-pdf", () => {
  it("makes a selectable, paginated PDF", async () => {
    const text = Array.from({ length: 120 }, (_, i) => `Line number ${i + 1}`).join("\n");
    const r = await run(T.textToPdf, { text });
    const { n } = await info(r.files![0]!.bytes);
    expect(n).toBeGreaterThanOrEqual(2);
    const t = await textsOf(r.files![0]!.bytes);
    expect(t[0]).toContain("Line number 1");
    expect(t.join(" ")).toContain("Line number 120");
  });
  it("reports unsupported characters", async () => {
    const r = await run(T.textToPdf, { text: "hello 日本" });
    expect(r.text).toMatch(/2 characters/);
  });
  it("wraps very long words and rejects empty input", async () => {
    const r = await run(T.textToPdf, { text: "x".repeat(600) });
    expect(r.meta!.pages).toBe(1);
    await expect(run(T.textToPdf, { text: "  " })).rejects.toBeInstanceOf(ToolError);
  });
});

describe("markdown", () => {
  it("parses blocks", () => {
    const b = markdownToBlocks("# Title\n\nHello **bold** and *it*.\n\n- one\n- two\n\n```\ncode here\n```\n\n> quote\n\n---\n1. first");
    expect(b[0]!.size).toBeGreaterThan(b[1]!.size);
    expect(b[1]!.runs.map((r) => [r.text, !!r.bold, !!r.italic])).toEqual([["Hello ", false, false], ["bold", true, false], [" and ", false, false], ["it", false, true], [".", false, false]]);
    expect(b.filter((x) => x.bullet).map((x) => x.bullet)).toEqual(["•", "•", "1."]);
    expect(b.some((x) => x.shade && x.runs[0]!.text === "code here")).toBe(true);
    expect(b.some((x) => x.quote)).toBe(true);
    expect(b.some((x) => x.rule)).toBe(true);
  });
  it("handles inline code and links", () => {
    expect(inlineRuns("`a_b` and [site](https://x.io)").map((r) => r.text).join("")).toBe("a_b and site (https://x.io)");
  });
  it("renders a PDF, fails on blank", async () => {
    const r = await run(T.markdownToPdf, { text: "# Hi there\n\nSome *words* here." });
    expect((await textsOf(r.files![0]!.bytes))[0]).toContain("Hi there");
    await expect(run(T.markdownToPdf, { text: "" })).rejects.toBeInstanceOf(ToolError);
  });
});

describe("html-to-pdf", () => {
  it("strips tags, scripts and decodes entities", () => {
    const b = htmlToBlocks("<html><head><title>x</title><style>p{}</style></head><body><h1>Head &amp; tail</h1><script>alert(1)</script><p>Hi <b>there</b> &lt;3</p><ul><li>a</li><li>b</li></ul></body></html>");
    const txt = b.map((x) => x.runs.map((r) => r.text).join("")).join("|");
    expect(txt).toBe("Head & tail|Hi there <3|a|b");
    expect(txt).not.toContain("alert");
    expect(decodeEntities("&#65;&#x42;&nbsp;")).toBe("AB ");
  });
  it("renders; empty HTML fails", async () => {
    const r = await run(T.htmlToPdf, { text: "<p>Hello <i>world</i></p>" });
    expect((await textsOf(r.files![0]!.bytes))[0]).toContain("Hello world");
    await expect(run(T.htmlToPdf, { text: "<div></div><script>x</script>" })).rejects.toBeInstanceOf(ToolError);
  });
});

const docxFile = (body: string, numbering = "") => file("a.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", zipSync({
  "word/document.xml": strToU8(`<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${body}</w:body></w:document>`),
  ...(numbering ? { "word/numbering.xml": strToU8(numbering) } : {}),
}));
describe("word-to-pdf", () => {
  it("reads headings, runs, lists and tables", async () => {
    const body = `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Big Title</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Bold </w:t></w:r><w:r><w:t>plain &amp; more</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>First item</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Second item</w:t></w:r></w:p>
      <w:tbl><w:tr><w:tc><w:p><w:r><w:t>A1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B1</w:t></w:r></w:p></w:tc></w:tr></w:tbl>`;
    const num = `<w:numbering><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
    const r = await run(T.wordToPdf, { files: [docxFile(body, num)] });
    const t = (await textsOf(r.files![0]!.bytes))[0]!;
    expect(t).toContain("Big Title");
    expect(t).toContain("Bold plain & more");
    expect(t).toContain("1.");
    expect(t).toContain("2.");
    expect(t).toContain("A1 | B1");
  });
  it("rejects non-docx and empty documents", async () => {
    await expect(run(T.wordToPdf, { files: [file("a.docx", "x", new Uint8Array([1, 2, 3]))] })).rejects.toThrow(/not a valid/);
    await expect(run(T.wordToPdf, { files: [file("a.docx", "x", zipSync({ "other.txt": strToU8("x") }))] })).rejects.toThrow(/not a Word/);
    await expect(run(T.wordToPdf, { files: [docxFile(`<w:p/>`)] })).rejects.toThrow(/No text/);
  });
});

const slideXml = (title: string, body: string[]) => `<p:sld><p:cSld><p:spTree>
  <p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${title}</a:t></a:r></a:p></p:txBody></p:sp>
  <p:sp><p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr><p:txBody>${body.map((b) => `<a:p><a:pPr><a:buChar char="x"/></a:pPr><a:r><a:t>${b}</a:t></a:r></a:p>`).join("")}</p:txBody></p:sp>
  <p:sp><p:nvSpPr><p:nvPr><p:ph type="sldNum"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>7</a:t></a:r></a:p></p:txBody></p:sp>
</p:spTree></p:cSld></p:sld>`;
describe("powerpoint-to-pdf", () => {
  const pptx = (slides: string[]) => file("deck.pptx", "x", zipSync({
    "ppt/presentation.xml": strToU8(`<p:presentation><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${slides.length - i}"/>`).join("")}</p:sldIdLst><p:sldSz cx="9144000" cy="6858000"/></p:presentation>`),
    "ppt/_rels/presentation.xml.rels": strToU8(`<Relationships>${slides.map((_, i) => `<Relationship Id="rId${i + 1}" Target="slides/slide${i + 1}.xml"/>`).join("")}</Relationships>`),
    ...Object.fromEntries(slides.map((s, i) => [`ppt/slides/slide${i + 1}.xml`, strToU8(s)])),
  }));
  it("parses shapes and skips slide numbers", () => {
    const s = parseSlideXml(slideXml("Hello", ["one", "two"]));
    expect(s.shapes).toHaveLength(2);
    expect(s.shapes[0]).toMatchObject({ title: true });
    expect(s.shapes[1]!.paragraphs.map((p) => [p.text, p.bullet])).toEqual([["one", true], ["two", true]]);
  });
  it("one page per slide, in presentation order, at slide size", async () => {
    const r = await run(T.powerpointToPdf, { files: [pptx([slideXml("First", ["a"]), slideXml("Second", ["b"])])] });
    const { n, sizes } = await info(r.files![0]!.bytes);
    expect(n).toBe(2);
    expect(sizes[0]).toEqual([720, 540]);
    const t = await textsOf(r.files![0]!.bytes);
    expect(t[0]).toContain("Second"); // rIds are reversed in the fixture, so order follows presentation.xml
    expect(t[1]).toContain("First");
    expect(r.text).toMatch(/not/);
  });
  it("shrinks long slides to stay on one page and rejects non-pptx", async () => {
    const r = await run(T.powerpointToPdf, { files: [pptx([slideXml("Long", Array.from({ length: 25 }, (_, i) => `Bullet point number ${i}`))])] });
    expect(r.meta!.pages).toBe(1);
    await expect(run(T.powerpointToPdf, { files: [file("x.pptx", "x", zipSync({ "a.txt": strToU8("x") }))] })).rejects.toThrow(/not a PowerPoint/);
  });
});

describe("pdf-word-counter", () => {
  it("counts words per page", async () => {
    const r = await run(T.pdfWordCounter, { files: [await makePdf(["one two three", "four five"])] });
    expect(r.meta!.words).toBe(5);
    expect(r.text).toMatch(/Words:\s+5/);
    expect(r.text).toMatch(/1\s+3\s/);
  });
  it("fails on a PDF with no text", async () => {
    const d = await PDFDocument.create(); d.addPage();
    await expect(run(T.pdfWordCounter, { files: [file("e.pdf", "application/pdf", await d.save())] })).rejects.toThrow(/no text layer/);
  });
  it("report maths", () => {
    expect(T.wordCountReport(["a b c"], 3, false).reading).toBe("about 1 minute");
  });
});

describe("pdf-to-html", () => {
  it("builds headings, paragraphs and lists and escapes", () => {
    const L = (text: string, size: number, y: number) => ({ text, size, y, x: 0 });
    const html = T.linesToHtml([[L("Big <Title>", 24, 700), L("body one", 10, 650), L("body two", 10, 638), L("- item a", 10, 600), L("- item b", 10, 588), L("far away", 10, 400), L("more body words here to weigh", 10, 380)]], "t&t");
    expect(html).toContain("<h1>Big &lt;Title&gt;</h1>");
    expect(html).toContain("<p>body one body two</p>");
    expect(html).toContain("<ul><li>item a</li><li>item b</li></ul>");
    expect(html).toContain("<title>t&amp;t</title>");
    expect(html).not.toContain("<Title>");
  });
  it("runs on a real PDF", async () => {
    const r = await run(T.pdfToHtml, { files: [await makePdf(["Hello world"])] });
    expect(r.text).toContain("Hello world");
    expect(r.files![0]!.name).toBe("doc.html");
  });
});

describe("render tools", () => {
  it("clamp scale and refuse outside a browser", async () => {
    expect(T.safeScale(1000, 1000, 2)).toBe(2);
    expect(T.safeScale(10000, 10000, 4)).toBeLessThan(0.7);
    expect(T.safeScale(100, 100, 99)).toBe(4);
    expect(T.pdfToPng.needsBrowser && T.pdfToJpg.needsBrowser && T.pdfToWebp.needsBrowser).toBe(true);
    await expect(run(T.pdfToPng, { files: [await makePdf(1)] })).rejects.toThrow(/can't draw/);
  });
});

describe("odd-even", () => {
  it("picks parity and can reverse", async () => {
    expect(parityPages(5, "odd")).toEqual([0, 2, 4]);
    expect(parityPages(5, "even")).toEqual([1, 3]);
    const src = await makePdf(5);
    const r = await run(T.pdfOddEven, { files: [src] }, { which: "even", reverse: true });
    expect(await textsOf(r.files![0]!.bytes)).toEqual(["Page 4 text", "Page 2 text"]);
    const both = await run(T.pdfOddEven, { files: [src] }, { which: "both" });
    expect(both.files!.map((f) => f.name)).toEqual(["doc-odd.pdf", "doc-even.pdf"]);
  });
  it("errors when there are no even pages", async () => {
    await expect(run(T.pdfOddEven, { files: [await makePdf(1)] }, { which: "even" })).rejects.toBeInstanceOf(ToolError);
  });
});

describe("n-up", () => {
  it("grid maths", () => {
    expect(nUpGrid(6)).toEqual({ cols: 3, rows: 2, landscape: true });
    expect(() => nUpGrid(5)).toThrow(ToolError);
    const c = gridCells(100, 100, 2, 2, 0, 0);
    expect(c[0]).toEqual({ x: 0, y: 50, w: 50, h: 50 });
    expect(c[3]).toEqual({ x: 50, y: 0, w: 50, h: 50 });
    expect(gridCells(100, 100, 2, 2, 0, 0, true)[1]).toEqual({ x: 0, y: 0, w: 50, h: 50 });
    expect(fitBox(100, 50, { x: 0, y: 0, w: 50, h: 50 })).toEqual({ x: 0, y: 12.5, w: 50, h: 25 });
  });
  it("puts pages on sheets with text still selectable", async () => {
    const r = await run(T.pdfNUp, { files: [await makePdf(5)] }, { per: "4" });
    const { n, sizes } = await info(r.files![0]!.bytes);
    expect(n).toBe(2);
    expect(sizes[0]).toEqual([595, 842]);
    expect((await textsOf(r.files![0]!.bytes))[0]).toContain("Page 1 text");
    const two = await run(T.pdfNUp, { files: [await makePdf(3)] }, { per: "2" });
    expect((await info(two.files![0]!.bytes)).sizes[0]).toEqual([842, 595]);
  });
  it("handles blank (content-less) pages and rejects bad count", async () => {
    const d = await PDFDocument.create(); d.addPage([200, 200]); d.addPage([200, 200]);
    const r = await run(T.pdfNUp, { files: [file("b.pdf", "application/pdf", await d.save())] });
    expect((await info(r.files![0]!.bytes)).n).toBe(1);
    await expect(run(T.pdfNUp, { files: [await makePdf(1)] }, { per: "5" })).rejects.toBeInstanceOf(ToolError);
  });
});

describe("booklet", () => {
  it("imposes 8 pages in the standard order", () => {
    expect(bookletOrder(8)).toEqual([[7, 0], [1, 6], [5, 2], [3, 4]]);
    expect(bookletOrder(5)).toEqual([[-1, 0], [1, -1], [-1, 2], [3, 4]]);
    expect(bookletOrder(4, true)).toEqual([[0, 3], [2, 1]]);
  });
  it("makes a PDF with double-width sheets", async () => {
    const r = await run(T.pdfBooklet, { files: [await makePdf(6)] });
    const { n, sizes } = await info(r.files![0]!.bytes);
    expect(n).toBe(4);
    expect(sizes[0]).toEqual([400, 300]);
    expect(r.meta!["sheets of paper"]).toBe(2);
    expect((await textsOf(r.files![0]!.bytes))[0]).toContain("Page 1 text");
  });
  it("rejects a non-pdf", async () => {
    await expect(run(T.pdfBooklet, { files: [file("x.pdf", "application/pdf", new Uint8Array([1]))] })).rejects.toThrow(/could not be read/);
  });
});

describe("crop", () => {
  it("inset rotation mapping and pixel bounds", () => {
    expect(T.unrotateInsets({ top: 1, right: 2, bottom: 3, left: 4 }, 90)).toEqual({ left: 1, top: 2, right: 3, bottom: 4 });
    expect(T.unrotateInsets({ top: 1, right: 2, bottom: 3, left: 4 }, 180)).toEqual({ top: 3, bottom: 1, left: 2, right: 4 });
    const px = new Uint8ClampedArray(10 * 10 * 4).fill(255);
    for (const [x, y] of [[2, 3], [6, 7]]) px.set([0, 0, 0, 255], (y! * 10 + x!) * 4);
    expect(contentBounds(px, 10, 10)).toEqual({ x0: 2, y0: 3, x1: 7, y1: 8 });
    expect(contentBounds(new Uint8ClampedArray(16).fill(255), 2, 2)).toBeNull();
  });
  it("crops by a fixed amount", async () => {
    const r = await run(T.pdfCrop, { files: [await makePdf(2)] }, { unit: "pt", top: 10, right: 20, bottom: 30, left: 40 });
    const d = await PDFDocument.load(r.files![0]!.bytes);
    const p = d.getPage(0);
    expect([p.getWidth(), p.getHeight()]).toEqual([140, 260]);
    expect(p.getCropBox()).toMatchObject({ x: 40, y: 30, width: 140, height: 260 });
  });
  it("refuses to crop away the page and auto needs a browser", async () => {
    await expect(run(T.pdfCrop, { files: [await makePdf(1)] }, { unit: "pt", left: 150, right: 100 })).rejects.toThrow(/almost nothing/);
    await expect(run(T.pdfCrop, { files: [await makePdf(1)] }, { mode: "auto" })).rejects.toThrow(/browser/);
  });
});

describe("resize pages", () => {
  it("scales to A4 per page direction", async () => {
    const d = await PDFDocument.create(); d.addPage([300, 200]); d.addPage([200, 300]);
    const r = await run(T.pdfResizePages, { files: [file("m.pdf", "application/pdf", await d.save())] });
    expect((await info(r.files![0]!.bytes)).sizes).toEqual([[842, 595], [595, 842]]);
    const l = await run(T.pdfResizePages, { files: [await makePdf(1)] }, { page: "letter", orient: "landscape" });
    expect((await info(l.files![0]!.bytes)).sizes[0]).toEqual([792, 612]);
  });
  it("keeps text and rotated pages have swapped size", async () => {
    const r = await run(T.pdfResizePages, { files: [await makePdf(1)] });
    expect((await textsOf(r.files![0]!.bytes))[0]).toContain("Page 1 text");
    const d = await PDFDocument.create(); d.addPage([300, 200]).setRotation(degrees(90));
    const rr = await run(T.pdfResizePages, { files: [file("r.pdf", "application/pdf", await d.save())] });
    expect((await info(rr.files![0]!.bytes)).sizes[0]).toEqual([595, 842]);
  });
  it("fails on garbage", async () => {
    await expect(run(T.pdfResizePages, { files: [file("x.pdf", "application/pdf", new Uint8Array([0]))] })).rejects.toBeInstanceOf(ToolError);
  });
});

describe("add margins", () => {
  it("grows pages by the margins and mirrors", async () => {
    const r = await run(T.pdfAddMargins, { files: [await makePdf(2)] }, { unit: "pt", top: 10, bottom: 20, left: 30, right: 5 });
    expect((await info(r.files![0]!.bytes)).sizes[0]).toEqual([235, 330]);
    expect((await textsOf(r.files![0]!.bytes))[1]).toContain("Page 2 text");
  });
  it("needs at least one margin", async () => {
    await expect(run(T.pdfAddMargins, { files: [await makePdf(1)] }, { top: 0, right: 0, bottom: 0, left: 0 })).rejects.toBeInstanceOf(ToolError);
  });
});

describe("merge front and back", () => {
  it("interleaves, reversing the backs by default", async () => {
    expect(interleave(["f1", "f2"], ["b1", "b2"], true)).toEqual(["f1", "b2", "f2", "b1"]);
    const f = await makePdf(["F1", "F2", "F3"], "fronts.pdf"), b = await makePdf(["B3", "B2", "B1"], "backs.pdf");
    const r = await run(T.pdfMergeFrontBack, { files: [f, b] });
    expect(await textsOf(r.files![0]!.bytes)).toEqual(["F1", "B1", "F2", "B2", "F3", "B3"]);
    const nr = await run(T.pdfMergeFrontBack, { files: [f, f] }, { reverse: false });
    expect(nr.meta!.pages).toBe(6);
  });
  it("needs two PDFs of the same length", async () => {
    await expect(run(T.pdfMergeFrontBack, { files: [await makePdf(2), await makePdf(3)] })).rejects.toThrow(/same number/);
    await expect(run(T.pdfMergeFrontBack, { files: [await makePdf(2)] })).rejects.toBeInstanceOf(ToolError);
  });
});
