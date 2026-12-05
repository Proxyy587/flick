import { describe, expect, it } from "vitest";
import { ToolError } from "@gizmobit/core";
import { noopCtx } from "../util";
import { imagesATools, paletteToCss, removeImageMetadata, imageDimensions, colorBlindnessSimulator } from "./images-a";
import * as P from "./images-a-pixels";
import { describeDimensions, readDimensions, stripJpeg, stripMetadata, stripPng, stripWebp } from "./images-a-meta";

const px = (...rgba: number[]) => new Uint8ClampedArray(rgba);
const solid = (w: number, h: number, c: [number, number, number, number]) => { const a = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) a.set(c, i * 4); return a; };
const u8 = (...n: number[]) => new Uint8Array(n);
const cat = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let k = 0; for (const x of p) { o.set(x, k); k += x.length; } return o; };
const str = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));

describe("catalog shape", () => {
  it("has unique ids, categories, keywords and short descriptions", () => {
    const ids = imagesATools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(40);
    for (const t of imagesATools) {
      expect(t.category).toBe("images");
      expect(t.keywords.length).toBeGreaterThanOrEqual(3);
      expect(t.description.length).toBeLessThan(100);
      expect(t.processing).toBe("local");
    }
  });
});

describe("simple looks", () => {
  it("grayscale, invert, sepia, threshold", () => {
    const g = px(255, 0, 0, 255); P.grayscale(g); expect([...g]).toEqual([76, 76, 76, 255]);
    const i = px(10, 200, 255, 128); P.invert(i); expect([...i]).toEqual([245, 55, 0, 128]);
    const s = px(255, 255, 255, 255); P.sepia(s); expect(s[0]).toBe(255); expect(s[2]!).toBeLessThan(s[0]!);
    const t = px(200, 200, 200, 255, 50, 50, 50, 255); P.threshold(t, 128); expect([...t]).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
  });
  it("posterize to 2 levels and solarize", () => {
    const p = px(100, 200, 130, 255); P.posterize(p, 2); expect([...p]).toEqual([0, 255, 255, 255]);
    const s = px(50, 200, 128, 255); P.solarize(s, 128); expect([...s]).toEqual([50, 55, 127, 255]);
  });
  it("gamma brightens above 1 and rejects zero", () => {
    const a = px(128, 128, 128, 255); P.gamma(a, 2); expect(a[0]!).toBeGreaterThan(170);
    expect(() => P.gamma(a, 0)).toThrow(ToolError);
  });
  it("duotone maps black and white to the two colours", () => {
    const a = px(0, 0, 0, 255, 255, 255, 255, 255); P.duotone(a, [10, 20, 30], [200, 100, 50]);
    expect([...a]).toEqual([10, 20, 30, 255, 200, 100, 50, 255]);
  });
  it("colorize keeps black and white and tints the middle", () => {
    const a = px(0, 0, 0, 255, 255, 255, 255, 255, 128, 128, 128, 255); P.colorize(a, [255, 0, 0]);
    expect([...a.slice(0, 8)]).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
    expect(a[8]!).toBeGreaterThan(a[9]! + 100);
  });
  it("hue shift: 0 is identity, 120 turns red to green", () => {
    const a = px(200, 30, 60, 255); P.hueShift(a, 0); expect([...a]).toEqual([200, 30, 60, 255]);
    const r = px(255, 0, 0, 255); P.hueShift(r, 120); expect(r[1]!).toBeGreaterThan(r[0]!); expect(r[1]!).toBeGreaterThan(r[2]!);
  });
  it("adjust: exposure +1 doubles, contrast 0 leaves alone, saturation -100 greys", () => {
    const a = px(50, 60, 70, 255); P.adjust(a, { exposure: 1 }); expect([...a]).toEqual([100, 120, 140, 255]);
    const b = px(50, 60, 70, 255); P.adjust(b, {}); expect([...b]).toEqual([50, 60, 70, 255]);
    const c = px(255, 0, 0, 255); P.adjust(c, { saturation: -100 }); expect(c[0]).toBe(c[1]); expect(c[1]).toBe(c[2]);
  });
  it("vignette darkens corners, not the centre; grain is deterministic and bounded", () => {
    const a = solid(21, 21, [200, 200, 200, 255]); P.vignette(a, 21, 21, 1);
    expect(a[(10 * 21 + 10) * 4]).toBe(200); expect(a[0]!).toBeLessThan(120);
    const g1 = solid(8, 8, [128, 128, 128, 255]), g2 = solid(8, 8, [128, 128, 128, 255]);
    P.grain(g1, 50, 7); P.grain(g2, 50, 7); expect([...g1]).toEqual([...g2]); expect(g1[3]).toBe(255);
    expect(new Set(g1.filter((_, i) => i % 4 === 0)).size).toBeGreaterThan(3);
  });
});

describe("kernels", () => {
  it("blur keeps flat colour and spreads a bright pixel", () => {
    const flat = solid(9, 9, [90, 90, 90, 255]); P.boxBlur(flat, 9, 9, 2); expect(flat[40]).toBe(90);
    const dot = solid(9, 9, [0, 0, 0, 255]); dot.set([255, 255, 255, 255], (4 * 9 + 4) * 4); P.boxBlur(dot, 9, 9, 1);
    expect(dot[(4 * 9 + 4) * 4]!).toBeLessThan(255); expect(dot[(4 * 9 + 5) * 4]!).toBeGreaterThan(0);
  });
  it("emboss of flat is mid grey; sharpen of flat is unchanged", () => {
    const a = solid(5, 5, [77, 10, 200, 255]); const b = a.slice();
    P.emboss(a, 5, 5); expect(a[12]).toBe(128); expect(a[13]).toBe(128);
    P.sharpen(b, 5, 5, 1); expect([...b.slice(0, 4)]).toEqual([77, 10, 200, 255]);
  });
  it("sobel finds a vertical step and nothing in flat areas", () => {
    const a = new Uint8ClampedArray(6 * 4 * 4);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) a.set(x < 3 ? [0, 0, 0, 255] : [255, 255, 255, 255], (y * 6 + x) * 4);
    P.edges(a, 6, 4);
    expect(a[(1 * 6 + 0) * 4]).toBe(0); expect(a[(1 * 6 + 2) * 4]).toBe(255); expect(a[(1 * 6 + 5) * 4]).toBe(0);
  });
  it("sketch of a flat image is paper white; halftone of white stays white and black stays black", () => {
    const a = solid(8, 8, [90, 90, 90, 255]); P.sketch(a, 8, 8, 2); expect(a[0]).toBe(255);
    const w = solid(8, 8, [255, 255, 255, 255]); P.halftone(w, 8, 8, 4); expect(new Set(w.filter((_, i) => i % 4 < 3))).toEqual(new Set([255]));
    const k = solid(8, 8, [0, 0, 0, 255]); P.halftone(k, 8, 8, 4); expect(new Set(k.filter((_, i) => i % 4 < 3))).toEqual(new Set([0]));
  });
});

describe("regions", () => {
  it("parses pixels and percents, clamps, and rejects bad lines", () => {
    expect(P.parseRegions("10, 10, 20, 20\n50%, 0, 25%, 50%", 100, 80)).toEqual([{ x: 10, y: 10, w: 20, h: 20 }, { x: 50, y: 0, w: 25, h: 40 }]);
    expect(P.parseRegions("90, 0, 50, 10", 100, 100)[0]).toEqual({ x: 90, y: 0, w: 10, h: 10 });
    expect(P.parseRegions("", 10, 10, true)).toEqual([{ x: 0, y: 0, w: 10, h: 10 }]);
    expect(() => P.parseRegions("", 10, 10)).toThrow(ToolError);
    expect(() => P.parseRegions("1,2,3", 10, 10)).toThrow(/four numbers/);
    expect(() => P.parseRegions("200,0,10,10", 100, 100)).toThrow(/outside/);
    expect(() => P.parseRegions("a,b,c,d", 100, 100)).toThrow(ToolError);
  });
  it("redact and pixelate only touch their rectangle", () => {
    const a = solid(4, 4, [200, 100, 50, 255]); P.redact(a, 4, { x: 1, y: 1, w: 2, h: 2 });
    expect([...a.slice(0, 4)]).toEqual([200, 100, 50, 255]); expect([...a.slice(20, 24)]).toEqual([0, 0, 0, 255]);
    const b = new Uint8ClampedArray(4 * 2 * 4); for (let x = 0; x < 4; x++) for (let y = 0; y < 2; y++) b.set([x * 60, 0, 0, 255], (y * 4 + x) * 4);
    P.pixelate(b, 4, 2, 2); expect(b[0]).toBe(30); expect(b[4]).toBe(30); expect(b[8]).toBe(150);
    const c = solid(4, 4, [0, 0, 0, 255]); c.set([255, 255, 255, 255], 0); P.pixelate(c, 4, 4, 2, { x: 2, y: 2, w: 2, h: 2 }); expect(c[0]).toBe(255);
  });
  it("blurRegion leaves outside pixels alone", () => {
    const a = solid(8, 8, [0, 0, 0, 255]); a.set([255, 255, 255, 255], (1 * 8 + 1) * 4);
    P.blurRegion(a, 8, { x: 0, y: 0, w: 4, h: 4 }, 1);
    expect(a[(1 * 8 + 1) * 4]!).toBeLessThan(255); expect(a[(6 * 8 + 6) * 4]).toBe(0);
  });
});

describe("colour blindness", () => {
  it("keeps white and grey, shifts red", () => {
    for (const t of Object.keys(P.CB_TYPES) as P.CbType[]) {
      const a = px(255, 255, 255, 255, 128, 128, 128, 255); P.simulateColorBlind(a, t);
      expect(Math.abs(a[0]! - 255)).toBeLessThanOrEqual(1); expect(Math.abs(a[4]! - 128)).toBeLessThanOrEqual(2);
    }
    const r = px(255, 0, 0, 255); P.simulateColorBlind(r, "protanopia"); expect(r[0]!).toBeLessThan(160);
    expect(P.simulateHex("#ffffff", "deuteranopia")).toBe("#ffffff");
  });
  it("extracts hexes from text and rejects a bad colour", () => {
    expect(P.hexesFromText("a #F00, b #00aa55;")).toEqual(["#ff0000", "#00aa55"]);
    expect(() => P.parseColor("blue")).toThrow(/not a colour/);
  });
  it("simulator tool handles a text palette and errors on empty input", async () => {
    const out = await colorBlindnessSimulator.run({ text: "#ffffff #000000" }, { type: "tritanopia", format: "auto" }, noopCtx());
    expect(out.text).toBe("#ffffff  →  #ffffff\n#000000  →  #000000");
    await expect(colorBlindnessSimulator.run({ text: "nothing here" }, { type: "tritanopia" }, noopCtx())).rejects.toThrow(/Add an image/);
  });
});

describe("compare and looks", () => {
  it("diff counts changed pixels with tolerance", () => {
    const a = solid(2, 2, [10, 10, 10, 255]), b = a.slice(); b.set([200, 10, 10, 255], 0); b.set([12, 10, 10, 255], 4);
    const d = P.diffPixels(a, b, 5); expect(d.changed).toBe(1); expect(d.percent).toBe(25); expect([...d.out.slice(0, 4)]).toEqual([255, 40, 70, 255]);
    expect(P.diffPixels(a, b, 0).changed).toBe(2);
    expect(() => P.diffPixels(a, solid(1, 1, [0, 0, 0, 255]))).toThrow(ToolError);
  });
  it("film looks: noir is grey, mixWith 0 restores", () => {
    const a = px(200, 50, 20, 255); P.applyLook(a, 1, 1, "noir"); expect(a[0]).toBe(a[1]); expect(a[1]).toBe(a[2]);
    const m = px(0, 0, 0, 255), o = px(100, 100, 100, 255); P.mixWith(m, o, 0); expect(m[0]).toBe(100);
    const w = px(100, 100, 100, 255); P.applyLook(w, 1, 1, "warm"); expect(w[0]!).toBeGreaterThan(w[2]!);
    const mt = px(0, 0, 0, 255); P.applyLook(mt, 1, 1, "matte"); expect(mt[0]!).toBeGreaterThan(20);
  });
  it("effects table covers the manifest effects and each runs", () => {
    for (const [name, e] of Object.entries(P.EFFECTS)) {
      const a = solid(8, 8, [120, 80, 200, 255]); e.apply(a, 8, 8, { amount: 50, c1: [0, 0, 0], c2: [255, 255, 255] });
      expect(a.length, name).toBe(256); expect(a[3], name).toBe(255);
    }
    for (const k of ["duotone", "halftone", "sketch", "emboss", "edges", "posterize"]) expect(P.EFFECTS[k]).toBeDefined();
  });
});

describe("layouts", () => {
  it("splitGrid covers the image exactly and guards size", () => {
    const t = P.splitGrid(100, 100, 2, 2); expect(t).toHaveLength(4); expect(t[3]).toEqual({ x: 50, y: 50, w: 50, h: 50 });
    const u = P.splitGrid(10, 10, 1, 3); expect(u.reduce((n, r) => n + r.w, 0)).toBe(10);
    expect(() => P.splitGrid(2, 2, 1, 5)).toThrow(/too small/);
    expect(() => P.splitGrid(100, 100, 0, 2)).toThrow(ToolError);
  });
  it("combineLayout scales to the smallest side", () => {
    const L = P.combineLayout([{ w: 100, h: 50 }, { w: 200, h: 100 }], "horizontal", 0);
    expect(L.W).toBe(200); expect(L.H).toBe(50);
    const V = P.combineLayout([{ w: 100, h: 50 }, { w: 200, h: 100 }], "vertical", 10, 5);
    expect(V).toMatchObject({ W: 110, H: 5 + 50 + 10 + 50 + 5 });
    expect(() => P.combineLayout([], "horizontal", 0)).toThrow(ToolError);
    expect(() => P.combineLayout([{ w: 60000, h: 1000 }, { w: 60000, h: 1000 }], "horizontal", 0)).toThrow(/megapixels/);
  });
  it("gridCells, fitContain, studioLayout, watermarkSpots", () => {
    const g = P.gridCells(5, 3, 100, 100, 10, 20); expect(g.W).toBe(340); expect(g.H).toBe(10 + 2 * 130); expect(g.cells[3]).toEqual({ x: 10, y: 140, w: 100, h: 100 });
    expect(P.fitContain(200, 100, 100, 100)).toEqual({ x: 0, y: 25, w: 100, h: 50 });
    expect(P.studioLayout(100, 50, 20, 0, "auto")).toEqual({ W: 140, H: 90, x: 20, y: 20 });
    expect(P.studioLayout(100, 100, 0, 0, "16:9").W).toBeGreaterThan(P.studioLayout(100, 100, 0, 0, "16:9").H);
    expect(P.watermarkSpots(100, 100, 10, "center")).toEqual([{ x: 50, y: 50 }]);
    expect(P.watermarkSpots(400, 400, 10, "tiled").length).toBeGreaterThan(8);
  });
  it("paletteToCss formats", () => {
    expect(paletteToCss(["#111111", "#eeeeee"], "brand", "css")).toBe(":root {\n  --brand-1: #111111;\n  --brand-2: #eeeeee;\n}");
    expect(paletteToCss(["#111111"], "x y!", "scss")).toBe("$xy-1: #111111;");
    expect(JSON.parse(paletteToCss(["#111111"], "", "json"))).toEqual({ "color-1": "#111111" });
  });
});

const seg = (marker: number, body: Uint8Array) => cat(u8(0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255), body);
describe("metadata stripping", () => {
  const jpeg = cat(u8(0xff, 0xd8), seg(0xe0, str("JFIF\0\x01\x01\0\0\x01\0\x01\0\0")), seg(0xe1, str("Exif\0\0IIsecretgps")), seg(0xe1, str("http://ns.adobe.com/xap/1.0/\0")), seg(0xfe, str("hello")), seg(0xe2, str("ICC_PROFILE\0\x01\x01data")), seg(0xee, str("Adobe\0")), seg(0xc0, u8(8, 0, 2, 0, 3, 1, 1, 0x11, 0)), u8(0xff, 0xda, 0, 3, 0, 1, 2, 3, 0xff, 0xe1, 0xff, 0xd9));
  it("removes EXIF/XMP/comment from JPEG but keeps JFIF, ICC, Adobe and scan data", () => {
    const s = stripJpeg(jpeg);
    expect(s.removed).toEqual(["EXIF", "XMP", "comment"]);
    const txt = String.fromCharCode(...s.bytes);
    expect(txt).not.toContain("secretgps"); expect(txt).toContain("JFIF"); expect(txt).toContain("ICC_PROFILE"); expect(txt).toContain("Adobe");
    expect(s.bytes.slice(-6)).toEqual(u8(1, 2, 3, 0xff, 0xe1, 0xff, 0xd9).slice(-6));
    expect(readDimensions(s.bytes)).toMatchObject({ format: "JPEG", width: 3, height: 2 });
  });
  it("removes PNG text and eXIf chunks", () => {
    const chunk = (t: string, d: Uint8Array) => cat(u8(0, 0, 0, d.length), str(t), d, u8(0, 0, 0, 0));
    const ihdr = cat(u8(0, 0, 0, 4, 0, 0, 0, 3), u8(8, 6, 0, 0, 0));
    const png = cat(u8(0x89), str("PNG\r\n"), u8(0x1a, 0x0a), chunk("IHDR", ihdr), chunk("tEXt", str("Author\0me")), chunk("eXIf", u8(1, 2)), chunk("IDAT", u8(9)), chunk("IEND", u8()));
    const s = stripPng(png);
    expect(s.removed).toEqual(["text note", "EXIF"]);
    expect(s.bytes.length).toBe(png.length - 12 - 9 - 12 - 2);
    expect(readDimensions(s.bytes)).toMatchObject({ format: "PNG", width: 4, height: 3 });
  });
  it("removes WebP EXIF and clears the VP8X flag, with a correct RIFF size", () => {
    const wc = (t: string, d: Uint8Array) => cat(str(t), u8(d.length, 0, 0, 0), d, d.length & 1 ? u8(0) : u8());
    const vp8x = cat(u8(0x08, 0, 0, 0, 1, 0, 0, 1, 0, 0));
    const body = cat(str("WEBP"), wc("VP8X", vp8x), wc("VP8 ", u8(1, 2, 3)), wc("EXIF", u8(7, 7, 7, 7)));
    const webp = cat(str("RIFF"), u8(body.length, 0, 0, 0), body);
    const s = stripWebp(webp);
    expect(s.removed).toEqual(["EXIF"]);
    expect(s.bytes[20]! & 0x08).toBe(0);
    expect(new DataView(s.bytes.buffer, s.bytes.byteOffset).getUint32(4, true)).toBe(s.bytes.length - 8);
  });
  it("fails on unsupported or damaged data with friendly errors", () => {
    expect(() => stripMetadata(u8(1, 2, 3, 4))).toThrow(/Only JPEG, PNG and WebP/);
    expect(() => stripJpeg(u8(0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0))).toThrow(/damaged/);
    expect(() => stripPng(u8(1, 2, 3))).toThrow(ToolError);
  });
  it("the tool returns a cleaned file and a report", async () => {
    const out = await removeImageMetadata.run({ files: [{ name: "a.jpg", type: "image/jpeg", size: jpeg.length, bytes: jpeg }] }, {}, noopCtx());
    expect(out.files![0]!.name).toBe("a-clean.jpg"); expect(out.text).toContain("removed EXIF, XMP, comment");
    await expect(removeImageMetadata.run({ files: [{ name: "x.png", type: "image/png", size: 3, bytes: u8(1, 2, 3) }] }, {}, noopCtx())).rejects.toThrow(ToolError);
    await expect(removeImageMetadata.run({}, {}, noopCtx())).rejects.toThrow(/Add an image/);
  });
});

describe("dimensions", () => {
  const png = cat(u8(0x89), str("PNG\r\n"), u8(0x1a, 0x0a, 0, 0, 0, 13), str("IHDR"), u8(0, 0, 0x07, 0x80, 0, 0, 0x04, 0x38, 8, 6, 0, 0, 0), u8(0, 0, 0, 0));
  it("reads PNG size and ratio", () => {
    const d = describeDimensions(readDimensions(png));
    expect(d).toMatchObject({ w: 1920, h: 1080, ratio: "16:9", megapixels: 2.07 });
  });
  it("reads BMP size", () => {
    const b = new Uint8Array(40); b[0] = 0x42; b[1] = 0x4d; new DataView(b.buffer).setInt32(18, 30, true); new DataView(b.buffer).setInt32(22, -20, true);
    expect(readDimensions(b)).toMatchObject({ format: "BMP", width: 30, height: 20 });
  });
  it("the tool lists files and rejects non-images", async () => {
    const out = await imageDimensions.run({ files: [{ name: "p.png", type: "image/png", size: png.length, bytes: png }] }, {}, noopCtx());
    expect(out.text).toContain("1920 × 1080 px");
    await expect(imageDimensions.run({ files: [{ name: "t.txt", type: "image/png", size: 5, bytes: str("hello world, not an image at all") }] }, {}, noopCtx())).rejects.toThrow(/not a PNG/);
    expect(() => readDimensions(u8(1, 2))).toThrow(ToolError);
  });
});
