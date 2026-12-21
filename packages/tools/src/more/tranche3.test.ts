import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { noopCtx } from "../util";
import { exampleFile } from "../example-files";
import { encodePng } from "./pdf-a-core";
import { compressToSize, SIZE_LADDER, type ImageCodec, type Raster } from "./pdf-compress";
import { bestOf, cropBox, dhash, groupPictures, hamming, piiBoxes, type Pic } from "./tranche3-lib";
import { autoRedactPii, compressToSizeTool, findDuplicateImages, cropStory } from "./tranche3";

const ctx = noopCtx(), run = (t: { run: unknown }, input: object, o: object = {}) => (t.run as (i: object, o: object, c: unknown) => Promise<any>)(input, o, ctx);
const noise = (w: number, h: number) => { const a = new Uint8Array(w * h * 3); let s = 7; for (let i = 0; i < a.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; a[i] = s >> 16; } return a; };
async function pdfWithPictures() {
  const d = await PDFDocument.create(), p = d.addPage([400, 400]);
  p.drawImage(await d.embedPng(encodePng(300, 300, 2, 8, noise(300, 300))), { x: 0, y: 0, width: 100, height: 100 });
  p.drawImage(await d.embedJpg((await exampleFile("jpeg-photo")).bytes), { x: 100, y: 0, width: 100, height: 60 });
  return d.save({ useObjectStreams: false });
}
/** Encoded size grows with quality, so each rung of the ladder gives a different file size. */
function sizedCodec(): { codec: ImageCodec; qualities: number[] } {
  const qualities: number[] = [];
  return { qualities, codec: {
    async decodeJpeg() { return { width: 4000, height: 3000, data: new Uint8ClampedArray(4) } as Raster; },
    async scale(r, w, h) { return { width: w, height: h, data: r.data }; },
    async encodeJpeg(_r, q) { qualities.push(q); return new Uint8Array(Math.round(q * 6000)).fill(7); },
  } };
}

describe("compress to size", () => {
  it("ladder runs gentle to harsh", () => { for (let i = 1; i < SIZE_LADDER.length; i++) { expect(SIZE_LADDER[i]!.quality).toBeLessThan(SIZE_LADDER[i - 1]!.quality); expect(SIZE_LADDER[i]!.maxPx).toBeLessThan(SIZE_LADDER[i - 1]!.maxPx); } });
  it("stops at the gentlest rung that fits", async () => {
    const src = await pdfWithPictures(), mk = () => sizedCodec().codec, opts = { strip: true, minBytes: 1000 };
    const tidy = (await compressToSize(src, 1e9, { codec: mk(), ...opts })).bytes.length, smallest = (await compressToSize(src, 1, { codec: mk(), ...opts })).bytes.length;
    expect(smallest).toBeLessThan(tidy);
    const target = Math.floor((tidy + smallest) / 2), r = await compressToSize(src, target, { codec: mk(), ...opts });
    expect(r.fits).toBe(true); expect(r.bytes.length).toBeLessThanOrEqual(target); expect(r.rung).toBeGreaterThan(0); expect(r.rung).toBeLessThanOrEqual(SIZE_LADDER.length);
    await PDFDocument.load(r.bytes);
  });
  it("reports when nothing fits and returns the smallest", async () => {
    const src = await pdfWithPictures(), { codec } = sizedCodec(), r = await compressToSize(src, 500, { codec, strip: true, minBytes: 1000 });
    expect(r.fits).toBe(false); expect(r.bytes.length).toBeLessThan(src.length);
  });
  it("without a codec only tidies", async () => { const r = await compressToSize(await pdfWithPictures(), 100, { codec: null, strip: true }); expect(r.rung).toBe(0); expect(r.fits).toBe(false); });
  it("tool: already small, bad target, bad file", async () => {
    const src = await pdfWithPictures(), f = { name: "a.pdf", type: "application/pdf", size: src.length, bytes: src };
    expect((await run(compressToSizeTool, { files: [f] }, { size: 10, unit: "mb" })).text).toMatch(/already/);
    await expect(run(compressToSizeTool, { files: [f] }, { size: 0.0001, unit: "kb" })).rejects.toThrow(/at least 1 KB/);
    await expect(run(compressToSizeTool, { files: [{ ...f, bytes: new Uint8Array([1, 2, 3]) }] }, { size: 1, unit: "kb" })).rejects.toThrow(/damaged/);
  });
  it("tool in node explains it cannot re-encode", async () => {
    const src = await pdfWithPictures(), r = await run(compressToSizeTool, { files: [{ name: "a.pdf", type: "application/pdf", size: src.length, bytes: src }] }, { size: 1, unit: "kb" });
    expect(r.text).toMatch(/Could not reach/); expect(r.text).toMatch(/cannot re-encode/); expect(r.meta.fits).toBe("No");
  });
});

const item = (str: string, x: number, y = 700, width = str.length * 6) => ({ str, transform: [12, 0, 0, 12, x, y], width, height: 12 });
describe("PII boxes", () => {
  const all = new Set(["Aadhaar", "PAN", "Card number", "GSTIN", "IFSC", "Email", "Phone"] as const);
  it("boxes a value inside one run, only over its characters", () => {
    const it = item("Mail ada@example.com now", 100), r = piiBoxes([it], all, 0), b = r.boxes[0]!;
    expect(r.spans.map((s) => s.kind)).toEqual(["Email"]); expect(b.x).toBeCloseTo(100 + 5 * 6, 0); expect(b.w).toBeCloseTo(15 * 6, 0);
  });
  it("finds a number split over runs and boxes each piece", () => {
    const r = piiBoxes([item("Aadhaar 2345 6789", 50), item("0124", 200)], all, 0);
    expect(r.spans.map((s) => s.kind)).toEqual(["Aadhaar"]); expect(r.boxes).toHaveLength(2);
  });
  it("respects the kinds chosen and ignores plain numbers", () => {
    expect(piiBoxes([item("PAN ABCPE1234F", 0)], new Set(["Email"] as const), 0).boxes).toHaveLength(0);
    expect(piiBoxes([item("Order 1234567890123", 0)], all, 0).boxes).toHaveLength(0);
  });
});
describe("auto-redact tool (report mode)", () => {
  async function pdf(lines: string[]) { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), p = d.addPage([400, 400]); lines.forEach((l, i) => p.drawText(l, { x: 20, y: 360 - i * 24, size: 12, font: f })); return d.save(); }
  const file = (b: Uint8Array) => ({ name: "a.pdf", type: "application/pdf", size: b.length, bytes: b });
  it("lists masked findings by kind with pages", async () => {
    const r = await run(autoRedactPii, { files: [file(await pdf(["Contact ada@example.com", "Card 4111 1111 1111 1111", "Nothing here"]))] }, { aadhaar: true, pan: true, card: true, gstin: true, ifsc: true, email: true, phone: true, reportOnly: true, padding: 1.5, scale: 2.5 });
    expect(r.text).toContain("Card number (1)"); expect(r.text).toContain("••••••••••••1111"); expect(r.text).not.toContain("4111 1111"); expect(r.text).toContain("a••@example.com"); expect(r.meta.found).toBe(2);
  });
  it("says so when clean, and when no kind is ticked", async () => {
    const b = await pdf(["Hello world"]), base = { aadhaar: true, pan: true, card: true, gstin: true, ifsc: true, email: true, phone: true, reportOnly: true };
    expect((await run(autoRedactPii, { files: [file(b)] }, base)).meta.found).toBe(0);
    await expect(run(autoRedactPii, { files: [file(b)] }, { ...base, aadhaar: false, pan: false, card: false, gstin: false, ifsc: false, email: false, phone: false })).rejects.toThrow(/Tick at least one/);
  });
  it("a PDF with no text is pointed to OCR", async () => { const d = await PDFDocument.create(); d.addPage(); const b = await d.save(); await expect(run(autoRedactPii, { files: [file(b)] }, { aadhaar: true, reportOnly: true })).rejects.toThrow(/OCR/); });
});

describe("duplicate pictures maths", () => {
  const ramp = (f: (i: number) => number) => Array.from({ length: 72 }, (_, i) => f(i));
  it("dhash is stable, tolerant of brightness, and differs for different pictures", () => {
    const a = ramp((i) => (i % 9) * 20), brighter = ramp((i) => (i % 9) * 20 + 30), other = ramp((i) => 200 - (i % 9) * 20);
    expect(dhash(a)).toHaveLength(16); expect(dhash(a)).toBe(dhash(brighter)); expect(hamming(dhash(a), dhash(other))).toBeGreaterThan(32);
    expect(() => dhash([1, 2, 3])).toThrow();
  });
  it("hamming", () => { expect(hamming("00", "ff")).toBe(8); expect(hamming("0f0f", "0f0f")).toBe(0); });
  const P = (name: string, size: number, w: number, h: number, sha: string, hash: string): Pic => ({ name, size, width: w, height: h, sha, hash });
  const pics = [P("a.jpg", 900, 4000, 3000, "s1", "ffff000000000000"), P("a (copy).jpg", 900, 4000, 3000, "s1", "ffff000000000000"), P("a-small.jpg", 80, 800, 600, "s2", "ffff000000000001"), P("b.jpg", 500, 100, 100, "s3", "0000ffff00000000")];
  it("groups exact and near copies, leaves singletons", () => { expect(groupPictures(pics, 0)).toEqual([[0, 1]]); expect(groupPictures(pics, 5)).toEqual([[0, 1, 2]]); });
  it("keeps the biggest, then largest file, then shortest name", () => { expect(bestOf(pics, [0, 1, 2])).toBe(0); expect(bestOf(pics, [2, 0])).toBe(0); });
});
describe("find duplicate images (exact mode, no canvas needed)", () => {
  it("groups identical files, names the keeper, zips one of each", async () => {
    const a = await exampleFile("png"), b = await exampleFile("jpeg");
    const r = await run(findDuplicateImages, { files: [{ ...a, name: "one.png" }, { ...a, name: "one (copy).png" }, { ...b, name: "other.jpg" }] }, { match: "exact", zip: true });
    expect(r.meta.groups).toBe(1); expect(r.text).toContain("keep  one.png"); expect(r.text).toContain("(identical file)"); expect(r.files[0].name).toBe("unique-pictures.zip");
    const { unzipSync } = await import("fflate"); expect(Object.keys(unzipSync(r.files[0].bytes)).sort()).toEqual(["one.png", "other.jpg"]);
  });
  it("no duplicates, and too few files", async () => {
    const a = await exampleFile("png"), b = await exampleFile("jpeg");
    expect((await run(findDuplicateImages, { files: [a, b] }, { match: "exact", zip: true })).meta.groups).toBe(0);
    await expect(run(findDuplicateImages, { files: [a] }, { match: "exact" })).rejects.toThrow(/at least two/);
  });
});

describe("crop boxes", () => {
  it("square from landscape by focus", () => { expect(cropBox(4000, 3000, 1, 1, "center")).toEqual({ x: 500, y: 0, w: 3000, h: 3000 }); expect(cropBox(4000, 3000, 1, 1, "left").x).toBe(0); expect(cropBox(4000, 3000, 1, 1, "right").x).toBe(1000); });
  it("story 9:16 from portrait and landscape", () => { expect(cropBox(3000, 4000, 9, 16, "top")).toEqual({ x: 375, y: 0, w: 2250, h: 4000 }); const b = cropBox(3000, 4000, 9, 16, "center"); expect(b.h).toBeLessThanOrEqual(4000); expect(Math.abs(b.w / b.h - 9 / 16)).toBeLessThan(0.001); const c = cropBox(4000, 3000, 9, 16, "center"); expect(c.h).toBe(3000); expect(c.w).toBe(1688); });
  it("top/bottom focus on a tall picture", () => { const t = cropBox(1000, 3000, 1, 1, "top"), b = cropBox(1000, 3000, 1, 1, "bottom"); expect([t.y, b.y]).toEqual([0, 2000]); });
  it("never leaves the picture, even for tiny sizes", () => { const b = cropBox(1, 1, 9, 16, "center"); expect(b.w).toBeGreaterThanOrEqual(1); expect(b.x + b.w).toBeLessThanOrEqual(1); });
  it("tool needs a picture", async () => { await expect(run(cropStory, {}, { focus: "center", width: "1080" })).rejects.toThrow(/Add a picture/); });
});
