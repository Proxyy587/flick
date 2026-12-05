import { describe, expect, it } from "vitest";
import { ToolError } from "@gizmobit/core";
import { calcResize, centerCropRect, extractPalette, readImageFacts } from "./image-math";
import { registry } from "./index";

describe("resize maths", () => {
  it("fits inside a box keeping ratio", () => {
    expect(calcResize(4000, 3000, { mode: "fit", width: 1000 })).toEqual([1000, 750]);
    expect(calcResize(4000, 3000, { mode: "fit", width: 1000, height: 500 })).toEqual([667, 500]);
    expect(calcResize(100, 100, { mode: "percent", percent: 50 })).toEqual([50, 50]);
    expect(calcResize(100, 80, { mode: "exact", width: 10, height: 10 })).toEqual([10, 10]);
  });
  it("never enlarges when asked, and guards size and empty input", () => {
    expect(calcResize(100, 100, { mode: "fit", width: 500, noUpscale: true })).toEqual([100, 100]);
    expect(() => calcResize(100, 100, { mode: "fit" })).toThrow(ToolError);
    expect(() => calcResize(100, 100, { mode: "exact", width: 20000, height: 20000 })).toThrow(/100 megapixels/);
  });
  it("centre crops to a ratio", () => {
    expect(centerCropRect(1600, 900, 1, 1)).toEqual({ x: 350, y: 0, w: 900, h: 900 });
    expect(centerCropRect(900, 1600, 16, 9)).toEqual({ x: 0, y: 547, w: 900, h: 506 });
  });
});

describe("palette", () => {
  it("finds the dominant colours, ignores transparent pixels", () => {
    const px = new Uint8ClampedArray(4 * 100);
    for (let i = 0; i < 100; i++) px.set(i < 60 ? [255, 0, 0, 255] : i < 90 ? [0, 0, 255, 255] : [0, 255, 0, 0], i * 4);
    const pal = extractPalette(px, 2);
    expect(pal.map((p) => p.hex)).toEqual(["#ff0000", "#0000ff"]);
    expect(pal[0]!.share).toBeCloseTo(60 / 90, 2);
  });
  it("rejects fully transparent images", () => {
    expect(() => extractPalette(new Uint8ClampedArray(16), 3)).toThrow(/no visible pixels/);
  });
});

describe("image facts", () => {
  it("reads PNG, GIF dimensions", () => {
    const png = new Uint8Array(33); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0); new DataView(png.buffer).setUint32(16, 640); new DataView(png.buffer).setUint32(20, 480);
    expect(readImageFacts(png)).toMatchObject({ format: "PNG", width: 640, height: 480 });
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 10, 0, 20, 0]);
    expect(readImageFacts(gif)).toMatchObject({ format: "GIF", width: 10, height: 20 });
  });
  it("reads JPEG size and EXIF camera, orientation and GPS flag", () => {
    const exif: number[] = [];
    const be = (n: number, w: number) => (w === 2 ? [n >> 8, n & 255] : [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
    const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0)).concat(0);
    const make = ascii("ACME"), model = ascii("Cam 1");
    // TIFF header (big endian), IFD0 with 4 entries
    exif.push(0x4d, 0x4d, 0, 42, ...be(8, 4), ...be(4, 2));
    const dataStart = 8 + 2 + 4 * 12 + 4;
    exif.push(...be(0x010f, 2), ...be(2, 2), ...be(make.length, 4), ...be(dataStart, 4));
    exif.push(...be(0x0110, 2), ...be(2, 2), ...be(model.length, 4), ...be(dataStart + make.length, 4));
    exif.push(...be(0x0112, 2), ...be(3, 2), ...be(1, 4), ...be(6, 2), 0, 0);
    exif.push(...be(0x8825, 2), ...be(4, 2), ...be(1, 4), ...be(0, 4));
    exif.push(...be(0, 4), ...make, ...model);
    const app1 = [0xff, 0xe1, ...be(2 + 6 + exif.length, 2), ...ascii("Exif").slice(0, 4), 0, 0, ...exif];
    const sof = [0xff, 0xc0, 0, 11, 8, ...be(300, 2), ...be(400, 2), 1, 1, 0x11, 0];
    const jpg = new Uint8Array([0xff, 0xd8, ...app1, ...sof, 0xff, 0xd9]);
    expect(readImageFacts(jpg)).toMatchObject({ format: "JPEG", width: 400, height: 300, make: "ACME", model: "Cam 1", orientation: 6, hasGps: true, hasExif: true });
  });
  it("does not crash on garbage or truncated data", () => {
    expect(readImageFacts(new Uint8Array([1, 2, 3])).format).toBe("unknown");
    expect(readImageFacts(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0x45])).format).toBe("JPEG");
  });
});

describe("image tools registration", () => {
  it("are browser-only, local, and accept image mimes", () => {
    for (const id of ["image-compressor", "image-resizer", "image-converter", "image-cropper", "image-rotate-flip", "color-palette-extractor", "image-metadata"]) {
      const t = registry.get(id)!;
      expect(t.needsBrowser).toBe(true); expect(t.processing).toBe("local"); expect(t.accepts.mime).toContain("image/png");
    }
  });
  it("fail with a clear message when there is no file", async () => {
    const ctx = { signal: new AbortController().signal, onProgress() {} };
    await expect(registry.get("image-compressor")!.run({}, { quality: 70, format: "image/webp", maxWidth: 0 }, ctx)).rejects.toThrow(/Add an image/);
  });
});
