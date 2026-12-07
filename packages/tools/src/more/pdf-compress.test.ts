import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, PDFNumber, PDFStream } from "pdf-lib";
import { compressPdf, recompressImages, type ImageCodec, type Raster } from "./pdf-compress";
import { encodePng } from "./pdf-a-core";
import { exampleFile } from "../example-files";

/** A codec that decodes to a flat picture and "encodes" to a fixed tiny JPEG, so the PDF rewriting can be tested without a canvas. */
async function fakeCodec() {
  const jpg = (await exampleFile("jpeg")).bytes, calls = { decode: 0, scale: [] as number[][], encode: [] as number[] };
  const codec: ImageCodec = {
    async decodeJpeg() { calls.decode++; return { width: 4000, height: 3000, data: new Uint8ClampedArray(4) } as Raster; },
    async scale(r, w, h) { calls.scale.push([r.width, r.height, w, h]); return { width: w, height: h, data: r.data }; },
    async encodeJpeg(_r, q) { calls.encode.push(q); return jpg; },
  };
  return { codec, calls, jpg };
}
const noise = (w: number, h: number) => { const a = new Uint8Array(w * h * 3); let s = 7; for (let i = 0; i < a.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; a[i] = s >> 16; } return a; };
const imagesOf = (doc: PDFDocument) => [...doc.context.enumerateIndirectObjects()].map(([, o]) => o).filter((o): o is PDFStream => o instanceof PDFStream && o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"));

async function pdfWithPictures() {
  const d = await PDFDocument.create(), p = d.addPage([400, 400]);
  p.drawImage(await d.embedPng(encodePng(300, 300, 2, 8, noise(300, 300))), { x: 0, y: 0, width: 100, height: 100 });
  p.drawImage(await d.embedJpg((await exampleFile("jpeg-photo")).bytes), { x: 100, y: 0, width: 100, height: 60 });
  return d.save({ useObjectStreams: false });
}

describe("compress PDF pictures", () => {
  it("re-encodes big pictures, scales them down, and keeps the PDF valid", async () => {
    const { codec, calls, jpg } = await fakeCodec(), src = await pdfWithPictures();
    const r = await compressPdf(src, { level: "recommended", strip: true, codec, minBytes: 1000 });
    expect(r.stats).toMatchObject({ images: 2, recompressed: 2 });
    expect(r.smaller).toBe(true); expect(r.bytes.length).toBeLessThan(src.length / 3);
    const out = await PDFDocument.load(r.bytes), img = imagesOf(out).find((s) => s.dict.get(PDFName.of("Filter")) === PDFName.of("DCTDecode") && (s.dict.get(PDFName.of("Width")) as PDFNumber).asNumber() <= 1700)!;
    expect(img).toBeTruthy();
    expect(String(img.dict.get(PDFName.of("ColorSpace")))).toBe("/DeviceRGB"); expect((img.dict.get(PDFName.of("BitsPerComponent")) as PDFNumber).asNumber()).toBe(8);
    expect(img.dict.has(PDFName.of("DecodeParms"))).toBe(false);
    expect(calls.encode).toEqual([0.72, 0.72]); void jpg;
    expect(out.getPageCount()).toBe(1);
  });
  it("scales to the level's limit and not beyond", async () => {
    const { codec, calls } = await fakeCodec(), d = await PDFDocument.create();
    d.addPage([100, 100]).drawImage(await d.embedJpg((await exampleFile("jpeg-photo")).bytes), { x: 0, y: 0, width: 50, height: 50 });
    const src = await d.save();
    await compressPdf(src, { level: "extreme", strip: false, codec, minBytes: 100 });
    expect(calls.scale[0]).toEqual([4000, 3000, 1100, 825]); expect(calls.encode).toEqual([0.5]);
    const c2 = await fakeCodec(); await compressPdf(src, { level: "high", strip: false, codec: c2.codec, minBytes: 100 });
    expect(c2.calls.scale[0]).toEqual([4000, 3000, 2600, 1950]);
  });
  it("leaves masks, small pictures and a lossless request alone", async () => {
    const { codec, calls } = await fakeCodec(), src = await pdfWithPictures();
    const small = await compressPdf(src, { level: "recommended", strip: false, codec, minBytes: 10_000_000 });
    expect(small.stats.recompressed).toBe(0); expect(calls.encode).toHaveLength(0);
    const lossless = await compressPdf(src, { level: "lossless", strip: true, codec, minBytes: 1 });
    expect(lossless.stats.images).toBe(0); expect(calls.encode).toHaveLength(0);
  });
  it("keeps a picture's soft mask (transparency)", async () => {
    const { codec } = await fakeCodec(), d = await PDFDocument.create(), rgba = new Uint8Array(200 * 200 * 4);
    for (let i = 0; i < rgba.length; i += 4) { rgba[i] = (i * 7) & 255; rgba[i + 1] = (i * 13) & 255; rgba[i + 2] = (i * 29) & 255; rgba[i + 3] = (i / 4) % 200 < 100 ? 255 : 90; }
    // an RGB PNG plus its alpha channel makes pdf-lib write an image with an SMask
    const png = encodePng(200, 200, 6 as never, 8, rgba);
    d.addPage([100, 100]).drawImage(await d.embedPng(png), { x: 0, y: 0, width: 50, height: 50 });
    const src = await d.save({ useObjectStreams: false }), r = await compressPdf(src, { level: "recommended", strip: false, codec, minBytes: 100 });
    const out = await PDFDocument.load(r.bytes);
    expect(imagesOf(out).some((s) => s.dict.has(PDFName.of("SMask")))).toBe(true);
  });
  it("without a codec only tidies the file, and never returns something bigger", async () => {
    const src = await pdfWithPictures(), r = await compressPdf(src, { level: "recommended", strip: true, codec: null });
    expect(r.stats.recompressed).toBe(0); expect(r.bytes.length).toBeLessThanOrEqual(src.length);
  });
  it("can be cancelled", async () => {
    const { codec } = await fakeCodec(), doc = await PDFDocument.load(await pdfWithPictures()), ac = new AbortController(); ac.abort();
    await expect(recompressImages(doc, "recommended", codec, { signal: ac.signal, minBytes: 1 })).rejects.toThrow();
  });
});
