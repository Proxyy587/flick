import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { ToolError, type FileInput } from "@gizmobit/core";
import { registry, noopCtx, zipOutputs, uniqueName } from "./index";
import { parseRanges } from "./pdf";
import { applyRename } from "./files";
import { unzipSync } from "fflate";

async function makePdf(pages: number, title?: string): Promise<FileInput> {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage([200 + i * 10, 300]);
  if (title) d.setTitle(title);
  const bytes = await d.save();
  return { name: `doc${pages}.pdf`, type: "application/pdf", size: bytes.length, bytes };
}
const run = (id: string, files: FileInput[], o: Record<string, string | number | boolean> = {}) => {
  const t = registry.get(id)!;
  return t.run({ files }, { ...Object.fromEntries(t.options.map((f) => [f.key, f.default])), ...o }, noopCtx());
};
const pagesOf = async (b: Uint8Array) => (await PDFDocument.load(b)).getPageCount();
const widths = async (b: Uint8Array) => (await PDFDocument.load(b)).getPages().map((p) => Math.round(p.getWidth()));

describe("page ranges", () => {
  it("parses lists, open ranges, reverse, and rejects bad input", () => {
    expect(parseRanges("1-3, 5", 6)).toEqual([0, 1, 2, 4]);
    expect(parseRanges("4-", 6)).toEqual([3, 4, 5]);
    expect(parseRanges("-2", 6)).toEqual([0, 1]);
    expect(parseRanges("3-1", 6)).toEqual([2, 1, 0]);
    expect(() => parseRanges("7", 6)).toThrow(ToolError);
    expect(() => parseRanges("0", 6)).toThrow(ToolError);
    expect(() => parseRanges("a-b", 6)).toThrow(ToolError);
    expect(() => parseRanges("", 6)).toThrow(ToolError);
  });
});

describe("pdf tools", () => {
  it("merges in order and reports progress", async () => {
    const progress: number[] = [];
    const t = registry.get("pdf-merge")!;
    const r = await t.run({ files: [await makePdf(2), await makePdf(3)] }, {}, { signal: new AbortController().signal, onProgress: (p) => progress.push(p) });
    expect(await pagesOf(r.files![0]!.bytes)).toBe(5);
    expect(await widths(r.files![0]!.bytes)).toEqual([200, 210, 200, 210, 220]);
    expect(progress.at(-1)).toBe(1);
  });
  it("merge needs two files and refuses garbage and encrypted-looking input", async () => {
    await expect(run("pdf-merge", [await makePdf(1)])).rejects.toBeInstanceOf(ToolError);
    const junk: FileInput = { name: "x.pdf", type: "application/pdf", size: 4, bytes: new TextEncoder().encode("nope") };
    await expect(run("pdf-merge", [await makePdf(1), junk])).rejects.toThrow(/could not be read/);
  });
  it("merge can be cancelled", async () => {
    const ac = new AbortController(); ac.abort();
    await expect(registry.get("pdf-merge")!.run({ files: [await makePdf(1), await makePdf(1)] }, {}, { signal: ac.signal, onProgress() {} })).rejects.toMatchObject({ name: "AbortError" });
  });
  it("splits into single pages and into chunks with distinct names", async () => {
    const r = await run("pdf-split", [await makePdf(5)]);
    expect(r.files).toHaveLength(5);
    expect(new Set(r.files!.map((f) => f.name)).size).toBe(5);
    const c = await run("pdf-split", [await makePdf(5)], { every: 2 });
    expect(c.files!.map((f) => f.name)).toEqual(["doc5-pages-1-2.pdf", "doc5-pages-3-4.pdf", "doc5-pages-5-5.pdf"]);
    expect(await pagesOf(c.files![2]!.bytes)).toBe(1);
  });
  it("extracts chosen pages and rejects out-of-range", async () => {
    const r = await run("pdf-extract-pages", [await makePdf(6)], { pages: "2, 4-5" });
    expect(await widths(r.files![0]!.bytes)).toEqual([210, 230, 240]);
    await expect(run("pdf-extract-pages", [await makePdf(2)], { pages: "9" })).rejects.toThrow(/outside/);
  });
  it("rotates all or selected pages, cumulatively", async () => {
    const r = await run("pdf-rotate", [await makePdf(3)], { pages: "2", angle: "90" });
    const d = await PDFDocument.load(r.files![0]!.bytes);
    expect(d.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90, 0]);
    const again = await PDFDocument.load((await run("pdf-rotate", [{ name: "r.pdf", type: "application/pdf", size: 1, bytes: r.files![0]!.bytes }], { angle: "270" })).files![0]!.bytes);
    expect(again.getPages().map((p) => p.getRotation().angle)).toEqual([270, 0, 270]);
  });
  it("reorders pages", async () => {
    const r = await run("pdf-reorder-pages", [await makePdf(3)], { order: "3,1" });
    expect(await widths(r.files![0]!.bytes)).toEqual([220, 200]);
    const rev = await run("pdf-reorder-pages", [await makePdf(3)], { order: "3-1" });
    expect(await widths(rev.files![0]!.bytes)).toEqual([220, 210, 200]);
  });
  it("reads metadata and can strip it", async () => {
    const f = await makePdf(2, "Secret Title");
    expect((await run("pdf-metadata", [f])).text).toContain("Secret Title");
    const clean = await run("pdf-metadata", [f], { strip: true });
    expect((await PDFDocument.load(clean.files![0]!.bytes, { updateMetadata: false })).getTitle() ?? "").toBe("");
  });
  it("errors cleanly with no files", async () => {
    await expect(run("pdf-split", [])).rejects.toThrow(/Add a PDF/);
  });
});

describe("file tools", () => {
  const f = (name: string, text: string): FileInput => { const bytes = new TextEncoder().encode(text); return { name, type: "text/plain", size: bytes.length, bytes }; };
  it("checksums match known vectors and compare an expected hash", async () => {
    const r = await run("file-checksum", [f("a.txt", "abc")], { expected: "BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD" });
    expect(r.text).toContain("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(r.text).toContain("✓ Matches a.txt");
    expect((await run("file-checksum", [f("a.txt", "abc")], { expected: "deadbeef" })).meta).toEqual({ match: "no" });
    expect((await run("file-checksum", [f("empty", "")])).text).toContain("da39a3ee5e6b4b0d3255bfef95601890afd80709");
  });
  it("inspector flags a PNG pretending to be text", async () => {
    const png: FileInput = { name: "pic.txt", type: "text/plain", size: 8, bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]) };
    expect((await run("file-inspector", [png])).text).toContain("does not match the contents");
  });
  it("renamer is collision-safe and strips illegal characters", () => {
    expect(applyRename(["a.txt", "b.txt"], { find: "", replace: "", prefix: "", suffix: "", numbering: false, start: 1, lower: false }).join()).toBe("a.txt,b.txt");
    expect(applyRename(["a.txt", "b.txt"], { find: "b", replace: "a", prefix: "", suffix: "", numbering: false, start: 1, lower: false })).toEqual(["a.txt", "a (2).txt"]);
    expect(applyRename(["Photo One.JPG", "Photo Two.JPG"], { find: "Photo ", replace: "", prefix: "trip-", suffix: "", numbering: true, start: 7, lower: true })).toEqual(["trip-one-007.JPG", "trip-two-008.JPG"]);
    expect(applyRename(["x.txt"], { find: "x", replace: "a/b:c", prefix: "", suffix: "", numbering: false, start: 1, lower: false })).toEqual(["a_b_c.txt"]);
  });
  it("renamer tool outputs renamed copies and a mapping", async () => {
    const r = await run("batch-file-renamer", [f("a.txt", "1"), f("b.txt", "2")], { prefix: "x-" });
    expect(r.files!.map((x) => x.name)).toEqual(["x-a.txt", "x-b.txt"]);
    expect(r.meta).toEqual({ renamed: 2, total: 2 });
  });
  it("zip creator round-trips and de-duplicates names", async () => {
    const r = await run("zip-creator", [f("a.txt", "one"), f("a.txt", "two")]);
    const out = unzipSync(r.files![0]!.bytes);
    expect(Object.keys(out).sort()).toEqual(["a (2).txt", "a.txt"]);
    expect(new TextDecoder().decode(out["a.txt"]!)).toBe("one");
    expect(uniqueName("a.txt", new Set(["a.txt"]))).toBe("a (2).txt");
    expect(zipOutputs([]).length).toBeGreaterThan(0);
  });
});

describe("pdf to text", () => {
  it("extracts text page by page with markers, and refuses scanned/empty PDFs plainly", async () => {
    const { StandardFonts } = await import("pdf-lib");
    const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
    d.addPage([300, 200]).drawText("Alpha page", { x: 20, y: 100, size: 16, font: f });
    d.addPage([300, 200]).drawText("Beta page", { x: 20, y: 100, size: 16, font: f });
    const bytes = await d.save();
    const r = await run("pdf-to-text", [{ name: "two.pdf", type: "application/pdf", size: bytes.length, bytes }]);
    expect(r.text).toContain("--- page 1 ---\nAlpha page");
    expect(r.text).toContain("--- page 2 ---\nBeta page");
    expect(r.files![0]!.name).toBe("two.txt");
    expect(r.meta).toMatchObject({ pages: 2 });
    await expect(run("pdf-to-text", [await makePdf(2)])).rejects.toThrow(/no text layer/);
    await expect(run("pdf-to-text", [{ name: "x.pdf", type: "application/pdf", size: 3, bytes: new Uint8Array([1, 2, 3]) }])).rejects.toThrow(/could not be read/);
  }, 30000);
});
