import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { unzlibSync } from "fflate";
import { colorsForQuality, encodeIndexedPng, quantize } from "./image-quant";

const gradient = (w: number, h: number, alpha = 255) => { const a = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; a[i] = (x / w) * 255; a[i + 1] = (y / h) * 255; a[i + 2] = ((x + y) / (w + h)) * 255; a[i + 3] = alpha; } return a; };
const err = (src: Uint8ClampedArray, q: ReturnType<typeof quantize>) => { let s = 0; for (let i = 0; i < q.indices.length; i++) for (let c = 0; c < 3; c++) s += Math.abs(src[i * 4 + c]! - q.palette[q.indices[i]! * 4 + c]!); return s / (q.indices.length * 3); };

describe("PNG quantizer", () => {
  it("keeps a smooth picture close to the original with 256 colours", () => {
    const src = gradient(120, 80), q = quantize(src, 120, 80, 256);
    expect(q.colors).toBeLessThanOrEqual(256); expect(err(src, q)).toBeLessThan(9);
  });
  it("uses fewer colours when asked, and never more than allowed", () => {
    const src = gradient(100, 100);
    for (const n of [4, 16, 64]) expect(quantize(src, 100, 100, n).colors).toBeLessThanOrEqual(n);
    expect(err(src, quantize(src, 100, 100, 64))).toBeLessThan(err(src, quantize(src, 100, 100, 8)));
  });
  it("keeps transparent pixels transparent and exact flat colours exact", () => {
    const w = 20, h = 10, a = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { const left = i % w < 10; a.set(left ? [200, 30, 30, 255] : [0, 0, 0, 0], i * 4); }
    const q = quantize(a, w, h, 16);
    expect(q.colors).toBe(2);
    const red = q.indices[0]!, clear = q.indices[19]!;
    expect([...q.palette.subarray(red * 4, red * 4 + 4)]).toEqual([200, 30, 30, 255]); expect(q.palette[clear * 4 + 3]).toBe(0);
  });
  it("writes a valid indexed PNG that other software can read", async () => {
    const w = 64, h = 48, src = gradient(w, h, 200), png = encodeIndexedPng(w, h, quantize(src, w, h, 64));
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const img = await (await PDFDocument.create()).embedPng(png);   // pdf-lib's own PNG reader parses PLTE, tRNS and IDAT
    expect([img.width, img.height]).toEqual([w, h]);
    const text = Buffer.from(png).toString("latin1"); expect(text).toContain("PLTE"); expect(text).toContain("tRNS");
    // the compressed data decompresses to exactly one filter byte plus a row of indices per line
    const i = text.indexOf("IDAT"), len = new DataView(png.buffer, png.byteOffset + i - 4, 4).getUint32(0);
    expect(unzlibSync(png.subarray(i + 4, i + 4 + len)).length).toBe((w + 1) * h);
  });
  it("is much smaller than a raw RGBA picture and handles 1x1", () => {
    const src = gradient(200, 200), png = encodeIndexedPng(200, 200, quantize(src, 200, 200, 64));
    expect(png.length).toBeLessThan(200 * 200 * 4 * 0.4);
    expect(encodeIndexedPng(1, 1, quantize(new Uint8ClampedArray([5, 6, 7, 255]), 1, 1, 256)).length).toBeGreaterThan(40);
  });
  it("maps quality to a sensible colour count", () => { expect(colorsForQuality(100)).toBe(256); expect(colorsForQuality(75)).toBeGreaterThan(130); expect(colorsForQuality(75)).toBeLessThan(180); expect(colorsForQuality(1)).toBe(8); });
});
