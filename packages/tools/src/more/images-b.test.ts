import { describe, expect, it } from "vitest";
import { unzipSync } from "fflate";
import { ToolError, type FileInput, type ToolDefinition } from "@gizmobit/core";
import { noopCtx } from "../util";
import {
  addBorderFrame, buildIco, chromaKey, circleCrop, cropToRatio, decodePng, encodePng, extractSignature, fitText, flip, imageToAscii, makeBitmap, parseColor, parseSizes, removeSolidBackground, removeWhite, resize,
  rotate, roundCorners, stitch, wrapLines, type Bitmap, type RGBA,
} from "./images-b-core";
import { decodeGif, encodeGif, lzwDecode, lzwEncode, quantize } from "./images-b-gif";
import {
  appIconFiles, browserMockup, faviconSet, laptopMockup, letterIconSvg, macosMockup, meshGradient, noiseTexture, normalizeSvg, packSprites, parsePalette, parseSizeLine, patternBitmap, phoneMockup,
  placeholderSvg, presentMockup, spriteCss, svgSize, windowsMockup,
} from "./images-b-gen";
import { captionBar, imagesBTools, memeJobs, textPlacement, transformBitmap } from "./images-b";

const px = (b: Bitmap, x: number, y: number): number[] => [...b.data.subarray((y * b.w + x) * 4, (y * b.w + x) * 4 + 4)];
const solid = (w: number, h: number, c: RGBA) => makeBitmap(w, h, c);
const file = (name: string, type: string, bytes: Uint8Array): FileInput => ({ name, type, size: bytes.length, bytes });
const pngFile = (name: string, b: Bitmap) => file(name, "image/png", encodePng(b));
const tool = (id: string): ToolDefinition => imagesBTools.find((t) => t.id === id)!;
const run = (id: string, input: { text?: string; files?: FileInput[] }, o: Record<string, string | number | boolean> = {}) => {
  const t = tool(id), opts: Record<string, string | number | boolean> = {};
  for (const f of t.options) opts[f.key] = f.default;
  return t.run(input, { ...opts, ...o }, noopCtx());
};
/** 4x2 test image: left half red, right half blue. */
const redBlue = () => { const b = solid(4, 2, [255, 0, 0, 255]); for (let y = 0; y < 2; y++) for (let x = 2; x < 4; x++) b.data.set([0, 0, 255, 255], (y * 4 + x) * 4); return b; };

describe("catalogue shape", () => {
  it("has unique ids and honest metadata", () => {
    const ids = imagesBTools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(48);
    for (const t of imagesBTools) { expect(t.description.length).toBeLessThan(100); expect(t.keywords.length).toBeGreaterThanOrEqual(3); expect(t.processing).toBe("local"); }
  });
});

describe("PNG codec", () => {
  it("round-trips opaque and transparent images", () => {
    const a = redBlue(), back = decodePng(encodePng(a))!;
    expect(back.w).toBe(4); expect([...back.data]).toEqual([...a.data]);
    const t = solid(3, 3, [10, 20, 30, 128]);
    expect([...decodePng(encodePng(t))!.data]).toEqual([...t.data]);
  });
  it("writes a valid signature and RGB when opaque", () => {
    const p = encodePng(redBlue());
    expect([...p.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(p[25]).toBe(2);
  });
  it("hands back null for things it cannot read", () => { expect(decodePng(new Uint8Array([1, 2, 3]))).toBeNull(); });
});

describe("rotate, flip, crop, resize", () => {
  it("flips and rotates pixels exactly", () => {
    const b = redBlue();
    expect(px(flip(b, true, false), 0, 0)).toEqual([0, 0, 255, 255]);
    const r = rotate(b, 90);
    expect([r.w, r.h]).toEqual([2, 4]);
    expect(px(r, 1, 0)).toEqual([255, 0, 0, 255]); // top-left red goes to top-right
    expect(px(r, 0, 3)).toEqual([0, 0, 255, 255]);
    expect(rotate(rotate(b, 90), 270).data).toEqual(b.data);
  });
  it("crops to a ratio and rejects bad ones", () => {
    const c = cropToRatio(solid(1600, 900, [1, 2, 3, 255]), "1:1");
    expect([c.w, c.h]).toEqual([900, 900]);
    expect(() => cropToRatio(solid(10, 10, [0, 0, 0, 255]), "banana")).toThrow(ToolError);
    expect(transformBitmap(redBlue(), { angle: 90, flipH: false, flipV: false, ratio: "1:1" }).w).toBe(2);
  });
  it("resizes with area averaging and keeps flat colour", () => {
    const small = resize(redBlue(), 2, 1);
    expect(px(small, 0, 0)).toEqual([255, 0, 0, 255]);
    const mid = resize(redBlue(), 1, 1);
    expect(px(mid, 0, 0).slice(0, 3)).toEqual([128, 0, 128]);
    expect(resize(solid(2, 2, [9, 9, 9, 255]), 7, 5).data.every((v, i) => (i % 4 === 3 ? v === 255 : v === 9))).toBe(true);
  });
});

describe("border, corners, circle, stitch", () => {
  it("adds border and padding around the image", () => {
    const out = addBorderFrame(solid(4, 4, [255, 0, 0, 255]), { border: 2, borderColor: [0, 0, 0, 255], padding: 1, paddingColor: [255, 255, 255, 255], shadow: 0, radius: 0, outerColor: [0, 0, 0, 0] });
    expect([out.w, out.h]).toEqual([10, 10]);
    expect(px(out, 0, 0)).toEqual([0, 0, 0, 255]); expect(px(out, 2, 2)).toEqual([255, 255, 255, 255]); expect(px(out, 3, 3)).toEqual([255, 0, 0, 255]);
  });
  it("rounds corners to transparent and keeps the centre", () => {
    const r = roundCorners(solid(20, 20, [255, 0, 0, 255]), 8);
    expect(px(r, 0, 0)[3]).toBe(0); expect(px(r, 10, 10)[3]).toBe(255); expect(px(r, 10, 0)[3]).toBe(255);
  });
  it("crops to a circle", () => {
    const c = circleCrop(solid(30, 20, [0, 255, 0, 255]));
    expect([c.w, c.h]).toEqual([20, 20]); expect(px(c, 0, 0)[3]).toBe(0); expect(px(c, 10, 10)[3]).toBe(255);
  });
  it("stitches in both directions", () => {
    const a = solid(4, 2, [255, 0, 0, 255]), b = solid(2, 2, [0, 0, 255, 255]);
    const v = stitch([a, b], "vertical", { gap: 1, bg: [255, 255, 255, 255], align: "start", fit: false });
    expect([v.w, v.h]).toEqual([4, 5]); expect(px(v, 0, 2)).toEqual([255, 255, 255, 255]); expect(px(v, 0, 3)).toEqual([0, 0, 255, 255]); expect(px(v, 3, 3)).toEqual([255, 255, 255, 255]);
    const h = stitch([a, b], "horizontal", { gap: 0, bg: [0, 0, 0, 255], align: "start", fit: true });
    expect([h.w, h.h]).toEqual([6, 2]);
    expect(() => stitch([], "vertical", { gap: 0, bg: [0, 0, 0, 0], align: "start", fit: false })).toThrow(ToolError);
  });
});

describe("colour keying", () => {
  it("flood removes the outside background but not enclosed areas", () => {
    const b = solid(9, 9, [255, 255, 255, 255]);
    for (let y = 2; y <= 6; y++) for (let x = 2; x <= 6; x++) b.data.set([0, 0, 0, 255], (y * 9 + x) * 4);
    b.data.set([255, 255, 255, 255], (4 * 9 + 4) * 4); // white hole inside
    const { bitmap, removed } = removeSolidBackground(b, { tolerance: 10, soften: false });
    expect(px(bitmap, 0, 0)[3]).toBe(0); expect(px(bitmap, 4, 4)[3]).toBe(255); expect(px(bitmap, 3, 3)[3]).toBe(255); expect(removed).toBe(81 - 25);
  });
  it("remove white clears the hole too", () => {
    const b = solid(3, 1, [255, 255, 255, 255]); b.data.set([0, 0, 0, 255], 4);
    const r = removeWhite(b, 10, 1);
    expect(px(r, 0, 0)[3]).toBe(0); expect(px(r, 1, 0)).toEqual([0, 0, 0, 255]);
  });
  it("chroma key removes green and suppresses spill", () => {
    const b = solid(3, 1, [0, 255, 0, 255]); b.data.set([200, 150, 120, 255], 4); b.data.set([150, 200, 150, 255], 8);
    const { bitmap, removed } = chromaKey(b, { key: "green", tolerance: 50, softness: 30, spill: 100 });
    expect(px(bitmap, 0, 0)[3]).toBe(0); expect(px(bitmap, 1, 0)).toEqual([200, 150, 120, 255]); expect(removed).toBeGreaterThanOrEqual(1);
    expect(px(bitmap, 2, 0)[1]).toBeLessThan(200);
  });
  it("signature extractor turns dark ink into opaque ink and paper into nothing", () => {
    const b = solid(40, 20, [240, 240, 235, 255]);
    for (let x = 10; x < 30; x++) b.data.set([20, 20, 40, 255], (10 * 40 + x) * 4);
    const s = extractSignature(b, { ink: [0, 0, 0, 255], sensitivity: 50, trim: false });
    expect(px(s, 15, 10)[3]).toBe(255); expect(px(s, 2, 2)[3]).toBe(0);
    expect(extractSignature(b, { ink: [0, 0, 0, 255], sensitivity: 50, trim: true }).w).toBeLessThan(40);
    expect(() => extractSignature(solid(10, 10, [200, 200, 200, 255]), { ink: [0, 0, 0, 255], sensitivity: 50, trim: true })).toThrow(ToolError);
  });
});

describe("ASCII art", () => {
  it("maps dark to dense and light to space", () => {
    const b = solid(8, 4, [255, 255, 255, 255]); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) b.data.set([0, 0, 0, 255], (y * 8 + x) * 4);
    const t = imageToAscii(b, { columns: 8, mode: "plain", invert: false });
    expect(t).toBe("@@@@\n@@@@");
    expect(imageToAscii(b, { columns: 8, mode: "blocks", invert: false })).toBe("████\n████");
    const html = imageToAscii(redBlue(), { columns: 4, mode: "html", invert: false });
    expect(html).toContain("<pre") ; expect(html).toContain("color:#");
  });
});

describe("ICO, sizes, colours", () => {
  it("builds a valid ICO directory", () => {
    const ico = buildIco([{ size: 16, png: new Uint8Array([1, 2, 3]) }, { size: 256, png: new Uint8Array([4, 5]) }]);
    expect([ico[0], ico[2], ico[4]]).toEqual([0, 1, 2]);
    expect(ico[6]).toBe(16); expect(ico[22]).toBe(0);
    expect(new DataView(ico.buffer).getUint32(6 + 12, true)).toBe(6 + 32);
    expect([...ico.subarray(38)]).toEqual([1, 2, 3, 4, 5]);
    expect(() => buildIco([{ size: 300, png: new Uint8Array(1) }])).toThrow(ToolError);
  });
  it("parses size lists and colours", () => {
    expect(parseSizes("32, 16 48")).toEqual([16, 32, 48]);
    expect(() => parseSizes("16, abc")).toThrow(/sizes/);
    expect(parseColor("#f80")).toEqual([255, 136, 0, 255]); expect(parseColor("transparent")[3]).toBe(0); expect(parseColor("nope", [1, 2, 3, 4])).toEqual([1, 2, 3, 4]);
  });
});

describe("GIF", () => {
  it("LZW round trips, including past the 4096-entry table", () => {
    const data = new Uint8Array(30000); let s = 12345;
    for (let i = 0; i < data.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; data[i] = (s >> 16) % 7 === 0 ? s % 16 : (i >> 6) % 16; }
    expect([...lzwDecode(lzwEncode(data, 4), 4, data.length)]).toEqual([...data]);
    const flat = new Uint8Array(5000).fill(1);
    expect([...lzwDecode(lzwEncode(flat, 2), 2, flat.length)]).toEqual([...flat]);
  });
  it("decodes a known 1x1 GIF from outside this code base", () => {
    const g = decodeGif(Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (c) => c.charCodeAt(0)));
    expect([g.width, g.height, g.frames.length]).toEqual([1, 1, 1]);
    expect(px(g.frames[0]!.bitmap, 0, 0)[3]).toBe(0); // transparent pixel
  });
  it("encodes frames and reads them back", () => {
    const red = solid(8, 8, [255, 0, 0, 255]), grad = makeBitmap(8, 8);
    for (let i = 0; i < 64; i++) grad.data.set([i * 4, 255 - i * 4, 100, 255], i * 4);
    const bytes = encodeGif([{ bitmap: red, delayMs: 200 }, { bitmap: grad, delayMs: 100 }]);
    expect(String.fromCharCode(...bytes.subarray(0, 6))).toBe("GIF89a");
    const g = decodeGif(bytes);
    expect(g.frames.length).toBe(2); expect(g.frames.map((f) => f.delayMs)).toEqual([200, 100]);
    expect(px(g.frames[0]!.bitmap, 3, 3)).toEqual([255, 0, 0, 255]);
    const back = px(g.frames[1]!.bitmap, 5, 0); expect(Math.abs(back[0]! - 20)).toBeLessThan(12);
  });
  it("keeps transparency and rejects bad input", () => {
    const t = solid(4, 4, [0, 0, 0, 0]); t.data.set([0, 255, 0, 255], 0);
    const g = decodeGif(encodeGif([{ bitmap: t, delayMs: 100 }]));
    expect(px(g.frames[0]!.bitmap, 0, 0)).toEqual([0, 255, 0, 255]); expect(px(g.frames[0]!.bitmap, 2, 2)[3]).toBe(0);
    expect(() => decodeGif(new Uint8Array([1, 2, 3]))).toThrow(ToolError);
    expect(() => encodeGif([])).toThrow(ToolError);
    expect(() => encodeGif([{ bitmap: solid(2, 2, [0, 0, 0, 255]), delayMs: 10 }, { bitmap: solid(3, 2, [0, 0, 0, 255]), delayMs: 10 }])).toThrow(/same size/);
  });
  it("quantises to the palette limit", () => {
    const b = makeBitmap(16, 16); for (let i = 0; i < 256; i++) b.data.set([i, (i * 7) & 255, (i * 13) & 255, 255], i * 4);
    expect(quantize(b.data, 16).palette.length / 3).toBeLessThanOrEqual(16);
  });
});

describe("text layout", () => {
  const m = (s: string) => s.length * 10;
  it("wraps and fits text", () => {
    expect(wrapLines("aaa bbb ccc", 70, m)).toEqual(["aaa bbb", "ccc"]);
    const f = fitText("hello world again", 100, 40, 40, (s, size) => s.length * size * 0.5);
    expect(f.size).toBeLessThanOrEqual(40); expect(f.lines.length * f.size * 1.15).toBeLessThanOrEqual(40 + 0.01);
  });
  it("builds meme jobs for top and bottom", () => {
    const jobs = memeJobs(400, 300, { top: "hi", bottom: "there", upper: true, color: "#fff", outline: "#000", family: "impact" }, (s, size) => s.length * size * 0.5);
    expect(jobs.map((j) => j.text)).toEqual(["HI", "THERE"]); expect(jobs[0]!.baseline).toBe("top"); expect(jobs[1]!.y).toBeGreaterThan(200);
  });
  it("places text in a 3x3 grid and builds caption bars", () => {
    expect(textPlacement(100, 50, "top-left", 5)).toMatchObject({ x: 5, y: 5, align: "left" });
    expect(textPlacement(100, 50, "bottom-center", 5)).toMatchObject({ x: 50, y: 45, baseline: "alphabetic" });
    const c = captionBar(solid(100, 50, [1, 1, 1, 255]), ["a", "b"], { position: "above", size: 10, bg: [255, 255, 255, 255], color: "#000", family: "sans", align: "center" });
    expect(c.bitmap.h).toBe(50 + 2 * 13 + 14); expect(px(c.bitmap, 5, c.bitmap.h - 1)).toEqual([1, 1, 1, 255]);
  });
});

describe("mockups", () => {
  const shot = solid(400, 300, [255, 0, 0, 255]);
  it("browser frame adds a title bar with rounded transparent corners and an address pill", () => {
    const m = browserMockup(shot, { theme: "light", url: "example.com" });
    expect(m.bitmap.w).toBe(400); expect(m.bitmap.h).toBeGreaterThan(300); expect(px(m.bitmap, 0, 0)[3]).toBe(0);
    expect(px(m.bitmap, 200, m.bitmap.h - 5)).toEqual([255, 0, 0, 255]); expect(m.texts[0]!.text).toBe("example.com");
  });
  it("macOS and Windows frames draw their controls", () => {
    const mac = macosMockup(shot, { theme: "dark", title: "Notes" });
    expect(px(mac.bitmap, Math.round(20 * 0.7), Math.round(40 * 0.7) / 2)[0]).toBeGreaterThan(200); expect(mac.texts[0]!.text).toBe("Notes");
    const win = windowsMockup(shot, { theme: "light", title: "" });
    expect(win.texts).toEqual([]); expect(win.bitmap.h).toBeGreaterThan(300);
  });
  it("phone and laptop frames wrap the screenshot", () => {
    const p = phoneMockup(shot, { color: "black" });
    expect(p.bitmap.w).toBeGreaterThan(400); expect(p.bitmap.h).toBeGreaterThan(p.bitmap.w); expect(px(p.bitmap, 0, 0)[3]).toBe(0); expect(px(p.bitmap, p.bitmap.w >> 1, p.bitmap.h >> 1)).toEqual([255, 0, 0, 255]);
    const l = laptopMockup(shot, { color: "silver" });
    expect(l.bitmap.w).toBeGreaterThan(400); expect(px(l.bitmap, l.bitmap.w >> 1, 100)).toEqual([255, 0, 0, 255]);
  });
  it("presents with padding and shifts text", () => {
    const m = presentMockup({ bitmap: solid(10, 10, [0, 0, 0, 255]), texts: [{ text: "x", x: 1, y: 2, size: 3, color: "#000" }], radius: 0 }, { padding: 20, background: [255, 255, 255, 255], shadow: false });
    expect([m.bitmap.w, m.texts[0]!.x, m.texts[0]!.y]).toEqual([50, 21, 22]);
  });
});

describe("icon sets", () => {
  const master = solid(600, 600, [10, 120, 200, 255]);
  it("favicon set has every file and a valid ICO", () => {
    const { files, html } = faviconSet(master, { background: null, name: "Demo", themeColor: "#ffffff" });
    expect(files.map((f) => f.name)).toEqual(expect.arrayContaining(["favicon.ico", "apple-touch-icon.png", "android-chrome-512x512.png", "maskable-512x512.png", "site.webmanifest"]));
    const ico = files.find((f) => f.name === "favicon.ico")!.bytes;
    expect(ico[4]).toBe(3);
    const apple = decodePng(files.find((f) => f.name === "apple-touch-icon.png")!.bytes)!;
    expect([apple.w, apple.h]).toEqual([180, 180]);
    expect(JSON.parse(new TextDecoder().decode(files.find((f) => f.name === "site.webmanifest")!.bytes)).name).toBe("Demo");
    expect(html).toContain("apple-touch-icon");
  });
  it("app icon set covers iOS and Android sizes", () => {
    const files = appIconFiles(master, { iosBackground: [255, 255, 255, 255] }), names = files.map((f) => f.name);
    expect(names).toContain("android/mipmap-xxxhdpi/ic_launcher.png"); expect(names).toContain("ios/AppIcon.appiconset/Contents.json");
    const market = files.find((f) => f.name.includes("1024"))!;
    expect(decodePng(market.bytes)!.w).toBe(1024);
    expect(decodePng(files.find((f) => f.name.includes("60@3x"))!.bytes)!.w).toBe(180);
    expect(decodePng(files.find((f) => f.name.includes("83.5"))!.bytes)!.w).toBe(167);
  });
  it("letter favicon SVG escapes text and rejects empty", () => {
    expect(letterIconSvg({ text: "<A", background: "#000", color: "#fff", shape: "circle" })).toContain("&lt;A");
    expect(() => letterIconSvg({ text: "  ", background: "#000", color: "#fff", shape: "square" })).toThrow(ToolError);
  });
});

describe("generators", () => {
  it("mesh gradients are deterministic, sized and use palette colours", () => {
    const c = parsePalette("#ff0000, #0000ff", "sunset"), a = meshGradient(64, 32, { colors: c, seed: 3 }), b = meshGradient(64, 32, { colors: c, seed: 3 });
    expect([a.w, a.h]).toEqual([64, 32]); expect(a.data).toEqual(b.data); expect(meshGradient(64, 32, { colors: c, seed: 4 }).data).not.toEqual(a.data);
    for (let i = 0; i < a.data.length; i += 4) { expect(a.data[i + 1]).toBeLessThan(2); expect(a.data[i + 3]).toBe(255); }
    expect(() => parsePalette("#ff0000, zzz", "sunset")).toThrow(/not a colour/);
    expect(() => parsePalette("#ff0000", "sunset")).toThrow(ToolError);
  });
  it("patterns paint foreground where they should", () => {
    const fg: RGBA = [0, 0, 0, 255], bg: RGBA = [255, 255, 255, 255];
    const dots = patternBitmap(40, 40, { kind: "dots", size: 20, thickness: 50, angle: 0, fg, bg });
    expect(px(dots, 10, 10)[0]).toBe(0); expect(px(dots, 0, 0)[0]).toBe(255);
    const checks = patternBitmap(40, 40, { kind: "checks", size: 10, thickness: 50, angle: 0, fg, bg });
    expect(px(checks, 0, 0)[0]).toBe(255); expect(px(checks, 10, 0)[0]).toBe(0);
    const grid = patternBitmap(40, 40, { kind: "grid", size: 20, thickness: 10, angle: 0, fg, bg });
    expect(px(grid, 0, 5)[0]).toBeLessThan(255); expect(px(grid, 10, 10)[0]).toBe(255);
    for (const k of ["stripes", "waves", "zigzag", "diamonds", "crosses"] as const) expect(patternBitmap(16, 16, { kind: k, size: 8, thickness: 40, angle: 30, fg, bg }).w).toBe(16);
  });
  it("noise stays in bounds and varies by seed", () => {
    const a = noiseTexture(32, 32, { seed: 1, intensity: 30, grain: 2, base: [128, 128, 128, 255], colored: false });
    expect(a.data).toEqual(noiseTexture(32, 32, { seed: 1, intensity: 30, grain: 2, base: [128, 128, 128, 255], colored: false }).data);
    expect(px(a, 0, 0)).toEqual(px(a, 1, 1)); // grain 2 makes 2x2 blocks
    expect(new Set([...a.data].filter((_, i) => i % 4 === 0)).size).toBeGreaterThan(5);
  });
  it("placeholder SVG and size lines", () => {
    const svg = placeholderSvg(300, 200, { background: "#ccc", color: "#333", text: "A & B", cross: true });
    expect(svg).toContain('width="300"'); expect(svg).toContain("A &amp; B"); expect(svg).toContain("<path");
    expect(parseSizeLine("800x600")).toEqual([800, 600]); expect(() => parseSizeLine("big")).toThrow(ToolError);
  });
});

describe("sprites and SVG helpers", () => {
  it("packs a grid and writes CSS with negative offsets", () => {
    const sizes = [{ w: 16, h: 16 }, { w: 16, h: 16 }, { w: 16, h: 16 }], p = packSprites(sizes, { mode: "grid", columns: 2, padding: 2 });
    expect(p.positions[2]).toEqual({ x: 2, y: 20 }); expect([p.width, p.height]).toEqual([38, 38]);
    const css = spriteCss(["Home", "Home", "Star"], p.positions, sizes, "s.png", "sp-");
    expect(css).toContain(".sp-home {") ; expect(css).toContain(".sp-home-2 {"); expect(css).toContain("background-position: -20px -2px");
    expect(() => packSprites([], { mode: "grid", columns: 0, padding: 0 })).toThrow(ToolError);
  });
  it("packed layout never overlaps", () => {
    const sizes = [{ w: 30, h: 10 }, { w: 10, h: 40 }, { w: 20, h: 20 }, { w: 25, h: 5 }, { w: 12, h: 12 }], p = packSprites(sizes, { mode: "packed", columns: 0, padding: 1 });
    for (let i = 0; i < sizes.length; i++) {
      expect(p.positions[i]!.x + sizes[i]!.w).toBeLessThanOrEqual(p.width); expect(p.positions[i]!.y + sizes[i]!.h).toBeLessThanOrEqual(p.height);
      for (let j = i + 1; j < sizes.length; j++) {
        const a = p.positions[i]!, b = p.positions[j]!;
        expect(a.x + sizes[i]!.w <= b.x || b.x + sizes[j]!.w <= a.x || a.y + sizes[i]!.h <= b.y || b.y + sizes[j]!.h <= a.y).toBe(true);
      }
    }
  });
  it("reads and normalises SVG sizes", () => {
    expect(svgSize('<svg width="120" height="60"></svg>')).toEqual([120, 60]);
    expect(svgSize('<svg viewBox="0 0 24 12"></svg>')).toEqual([24, 12]);
    expect(svgSize('<svg width="48" viewBox="0 0 24 12"></svg>')).toEqual([48, 24]);
    const n = normalizeSvg('<svg width="10" height="10"><rect/></svg>', 100, 100);
    expect(n).toContain('viewBox="0 0 10 10"'); expect(n).toContain('width="100"'); expect(n).toContain("xmlns=");
    expect(() => svgSize("hello")).toThrow(ToolError);
  });
});

describe("tools end to end (PNG in Node)", () => {
  it("image-flipper mirrors a file", async () => {
    const out = await run("image-flipper", { files: [pngFile("a.png", redBlue())] });
    expect(out.files![0]!.name).toBe("a-flipped.png");
    expect(px(decodePng(out.files![0]!.bytes)!, 0, 0)).toEqual([0, 0, 255, 255]);
  });
  it("batch-rotate zips several results and fails without input", async () => {
    const out = await run("batch-rotate", { files: [pngFile("a.png", redBlue()), pngFile("b.png", redBlue())] });
    expect(out.files!.length).toBe(1);
    expect(Object.keys(unzipSync(out.files![0]!.bytes)).sort()).toEqual(["a-rotated.png", "b-rotated.png"]);
    await expect(run("batch-rotate", {})).rejects.toThrow(/Add an image/);
  });
  it("batch-crop-to-ratio validates the ratio", async () => {
    const out = await run("batch-crop-to-ratio", { files: [pngFile("w.png", solid(40, 20, [1, 2, 3, 255]))] }, { ratio: "1:1" });
    expect(decodePng(out.files![0]!.bytes)!.w).toBe(20);
    await expect(run("batch-crop-to-ratio", { files: [pngFile("w.png", solid(4, 4, [0, 0, 0, 255]))] }, { ratio: "custom", custom: "x" })).rejects.toThrow(/ratio/);
  });
  it("png-to-png style conversion and stitching work", async () => {
    const a = pngFile("a.png", solid(4, 2, [255, 0, 0, 255])), b = pngFile("b.png", solid(4, 3, [0, 0, 255, 255]));
    const s = await run("stitch-screenshots-vertical", { files: [a, b] });
    expect(decodePng(s.files![0]!.bytes)!.h).toBe(5);
    await expect(run("stitch-images-side-by-side", { files: [a] })).rejects.toThrow(/at least 2/);
    const w = await run("gif-to-png", { files: [file("x.gif", "image/gif", encodeGif([{ bitmap: solid(4, 4, [0, 255, 0, 255]), delayMs: 100 }]))] });
    expect(px(decodePng(w.files![0]!.bytes)!, 1, 1)).toEqual([0, 255, 0, 255]);
  });
  it("gif frame extractor splits frames into a zip", async () => {
    const gif = encodeGif([{ bitmap: solid(4, 4, [255, 0, 0, 255]), delayMs: 100 }, { bitmap: solid(4, 4, [0, 0, 255, 255]), delayMs: 100 }]);
    const out = await run("gif-frame-extractor", { files: [file("anim.gif", "image/gif", gif)] });
    expect(Object.keys(unzipSync(out.files![0]!.bytes))).toEqual(["anim/frame-001.png", "anim/frame-002.png"]);
    await expect(run("gif-frame-extractor", { files: [file("bad.gif", "image/gif", new Uint8Array(20))] })).rejects.toThrow(ToolError);
  });
  it("remove-solid-background and remove-white-background make transparent PNGs", async () => {
    const b = solid(7, 7, [255, 255, 255, 255]); for (let y = 2; y < 5; y++) for (let x = 2; x < 5; x++) b.data.set([200, 0, 0, 255], (y * 7 + x) * 4);
    const o = await run("remove-solid-background", { files: [pngFile("l.png", b)] });
    expect(px(decodePng(o.files![0]!.bytes)!, 0, 0)[3]).toBe(0);
    const w = await run("remove-white-background", { files: [pngFile("l.png", b)] });
    expect(px(decodePng(w.files![0]!.bytes)!, 3, 3)[3]).toBe(255);
  });
  it("image-to-ico writes one ico per image with the sizes asked for", async () => {
    const out = await run("image-to-ico", { files: [pngFile("logo.png", solid(64, 32, [9, 9, 9, 255]))] }, { sizes: "16, 32" });
    expect(out.files![0]!.name).toBe("logo.ico"); expect(out.files![0]!.bytes[4]).toBe(2);
    await expect(run("image-to-ico", { files: [pngFile("logo.png", solid(4, 4, [0, 0, 0, 255]))] }, { sizes: "999" })).rejects.toThrow(/sizes/);
  });
  it("gif-maker builds an animated gif", async () => {
    const out = await run("gif-maker", { files: [pngFile("1.png", solid(20, 10, [255, 0, 0, 255])), pngFile("2.png", solid(20, 10, [0, 0, 255, 255]))] }, { maxWidth: 10, delay: 300 });
    const g = decodeGif(out.files![0]!.bytes);
    expect([g.width, g.height, g.frames.length, g.frames[0]!.delayMs]).toEqual([10, 5, 2, 300]);
    await expect(run("gif-maker", { files: [pngFile("1.png", solid(2, 2, [0, 0, 0, 255]))] })).rejects.toThrow(/at least 2/);
  });
  it("app-icon-generator refuses tiny images and zips big ones", async () => {
    await expect(run("app-icon-generator", { files: [pngFile("s.png", solid(64, 64, [0, 0, 0, 255]))] })).rejects.toThrow(/512/);
    const out = await run("app-icon-generator", { files: [pngFile("big.png", solid(600, 600, [0, 100, 200, 255]))] });
    expect(Object.keys(unzipSync(out.files![0]!.bytes))).toContain("ios/AppIcon.appiconset/Contents.json");
  });
  it("sprite-sheet-generator returns png, css and json", async () => {
    const out = await run("sprite-sheet-generator", { files: [pngFile("a.png", solid(8, 8, [255, 0, 0, 255])), pngFile("b.png", solid(8, 8, [0, 0, 255, 255]))] }, { columns: 2, padding: 0 });
    expect(out.files!.map((f) => f.name)).toEqual(["sprites.png", "sprites.css", "sprites.json"]);
    expect(JSON.parse(new TextDecoder().decode(out.files![2]!.bytes)).frames.b).toEqual({ x: 8, y: 0, w: 8, h: 8 });
  });
  it("image-to-base64 makes data URIs without any decoding", async () => {
    const f = file("p.png", "image/png", new Uint8Array([1, 2, 3]));
    expect((await run("image-to-base64", { files: [f] })).text).toBe("data:image/png;base64,AQID");
    expect((await run("image-to-base64", { files: [f] }, { as: "raw" })).text).toBe("AQID");
    expect((await run("image-to-base64", { files: [f] }, { as: "html" })).text).toContain('<img src="data:image/png');
    await expect(run("image-to-base64", {})).rejects.toThrow(ToolError);
  });
  it("images-to-pdf makes one page per image", async () => {
    const out = await run("images-to-pdf", { files: [pngFile("a.png", solid(40, 20, [255, 0, 0, 255])), pngFile("b.png", solid(20, 40, [0, 0, 255, 255]))] }, { page: "a4" });
    expect(String.fromCharCode(...out.files![0]!.bytes.subarray(0, 5))).toBe("%PDF-"); expect(out.meta!.pages).toBe(2);
    await expect(run("images-to-pdf", {})).rejects.toThrow(/Add an image/);
  });
  it("image-to-ascii-art returns text", async () => {
    const out = await run("image-to-ascii-art", { files: [pngFile("a.png", solid(20, 20, [0, 0, 0, 255]))] }, { columns: 10 });
    expect(out.text!.split("\n").length).toBe(5); expect(out.text).toContain("@");
  });
  it("generators produce correctly sized PNGs and guard sizes", async () => {
    const mesh = await run("mesh-gradient-generator", {}, { width: 64, height: 32 });
    const b = decodePng(mesh.files![0]!.bytes)!; expect([b.w, b.h]).toEqual([64, 32]);
    const bg = await run("background-generator", {}, { style: "stripes", width: 32, height: 32 });
    expect(bg.files![0]!.name).toBe("background-stripes-32x32.png");
    const pat = await run("pattern-generator", {}, { kind: "checks", width: 20, height: 20, size: 10 });
    expect(decodePng(pat.files![0]!.bytes)!.w).toBe(20);
    const noise = await run("noise-texture-generator", {}, { width: 16, height: 16 });
    expect(decodePng(noise.files![0]!.bytes)!.h).toBe(16);
    await expect(run("pattern-generator", {}, { width: 8000, height: 8000 })).rejects.toThrow(/megapixels/);
  });
  it("placeholder svg output is real markup", async () => {
    const out = await run("placeholder-image-generator", {}, { format: "image/svg+xml", width: 120, height: 80, label: "Hi" });
    expect(out.text).toContain('width="120"'); expect(out.files![0]!.name).toBe("placeholder-120x80.svg");
  });
  it("mockup tools frame a PNG screenshot (text is browser-only)", async () => {
    const out = await run("macos-window-frame", { files: [pngFile("s.png", solid(300, 200, [255, 0, 0, 255]))] }, { padding: 10, shadow: false });
    const f = decodePng(out.files![0]!.bytes)!; expect(f.w).toBe(320); expect(f.h).toBeGreaterThan(220);
    const ph = await run("phone-mockup", { files: [pngFile("s.png", solid(300, 200, [255, 0, 0, 255]))] }, { padding: 0, shadow: false });
    expect(decodePng(ph.files![0]!.bytes)!.h).toBeGreaterThan(600);
  });
  it("add-border-frame, rounded-corners and circle-crop write transparent PNGs", async () => {
    const f = pngFile("a.png", solid(30, 30, [255, 0, 0, 255]));
    expect(decodePng((await run("add-border-frame", { files: [f] }, { border: 5 })).files![0]!.bytes)!.w).toBe(40);
    expect(px(decodePng((await run("rounded-corners", { files: [f] }, { radius: 50 })).files![0]!.bytes)!, 0, 0)[3]).toBe(0);
    expect(px(decodePng((await run("circle-crop", { files: [f] }, { size: 20 })).files![0]!.bytes)!, 0, 0)[3]).toBe(0);
  });
  it("text tools fail clearly with no text and say a browser is needed in Node", async () => {
    await expect(run("meme-generator", { files: [pngFile("a.png", solid(4, 4, [0, 0, 0, 255]))] })).rejects.toThrow(/top or bottom text/);
    await expect(run("add-text-to-image", { files: [pngFile("a.png", solid(4, 4, [0, 0, 0, 255]))] })).rejects.toThrow(/text/);
    await expect(run("add-caption-to-image", { files: [pngFile("a.png", solid(4, 4, [0, 0, 0, 255]))] })).rejects.toThrow(/caption/);
  });
  it("jpeg output without a browser fails with a friendly message", async () => {
    await expect(run("png-to-jpg", { files: [pngFile("a.png", solid(4, 4, [0, 0, 0, 255]))] })).rejects.toThrow(/browser/);
  });
  it("favicon generator needs a logo or letters", async () => {
    await expect(run("favicon-generator", {})).rejects.toThrow(/logo/);
    const out = await run("favicon-generator", { files: [pngFile("logo.png", solid(100, 100, [9, 99, 199, 255]))] });
    expect(Object.keys(unzipSync(out.files![0]!.bytes))).toContain("favicon.ico"); expect(out.text).toContain("apple-touch-icon");
  });
});
