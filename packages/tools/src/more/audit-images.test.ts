import { describe, expect, it } from "vitest";
import { unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { ToolError, type FileInput, type ToolDefinition } from "@flick/core";
import { noopCtx } from "../util";
import { imageTools } from "../image";
import { calcResize, centerCropRect, extractPalette, readImageFacts } from "../image-math";
import { colorsForQuality, quantize } from "../image-quant";
import { refineAlpha } from "../bgremove/bg-lib";
import { imagesATools } from "./images-a";
import { stripJpeg } from "./images-a-meta";
import { boxBlur, combineLayout, halftone, pixelate } from "./images-a-pixels";
import { imagesBTools } from "./images-b";
import { decodePng, encodePng, makeBitmap, type Bitmap, type RGBA } from "./images-b-core";
import { decodeGif, encodeGif } from "./images-b-gif";

const all = [...imageTools, ...imagesATools, ...imagesBTools];
const file = (name: string, type: string, bytes: Uint8Array): FileInput => ({ name, type, size: bytes.length, bytes });
const png = (name: string, b: Bitmap) => file(name, "image/png", encodePng(b));
const solid = (w: number, h: number, c: RGBA) => makeBitmap(w, h, c);
const px = (b: Bitmap, x: number, y: number) => [...b.data.subarray((y * b.w + x) * 4, (y * b.w + x) * 4 + 4)];
const defaults = (t: ToolDefinition) => Object.fromEntries(t.options.map((f) => [f.key, f.default])) as Record<string, string | number | boolean>;
const run = (id: string, input: { text?: string; files?: FileInput[] }, o: Record<string, string | number | boolean> = {}) => {
  const t = all.find((x) => x.id === id)!;
  return t.run(input, { ...defaults(t), ...o }, noopCtx());
};
const u8 = (...n: number[]) => new Uint8Array(n);
const cat = (...p: Uint8Array[]) => new Uint8Array(p.flatMap((x) => [...x]));
const str = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
const seg = (m: number, body: Uint8Array) => cat(u8(0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255), body);
/** Little-endian TIFF block holding one entry: orientation, or a GPS pointer. */
const tiff = (tag: number, value: number) => u8(0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, tag & 255, tag >> 8, 3, 0, 1, 0, 0, 0, value, 0, 0, 0, 0, 0, 0, 0);

describe("every image tool fails politely", () => {
  const junk = (t: ToolDefinition) => {
    const type = t.accepts.mime?.[0] ?? "image/png";
    return Array.from({ length: Math.max(1, t.accepts.min ?? 1) }, (_, i) => file(`ünï 🎉 ${i}.png`, type, str("this is not an image")));
  };
  for (const t of all.filter((t) => t.accepts.mime)) {
    it(`${t.id}: no input and junk input`, async () => {
      await expect(Promise.resolve().then(() => t.run({}, defaults(t), noopCtx()))).rejects.toThrow(ToolError);
      if (t.id === "remove-image-metadata" || t.id === "image-to-base64") return; // one rejects by format, the other encodes any bytes
      const text: Record<string, string> = {};
      if (t.id === "add-caption-to-image" || t.id === "add-text-to-image") text.text = "hi";
      if (t.id === "meme-generator") text.top = "hi";
      await expect(Promise.resolve().then(() => t.run({ files: junk(t) }, { ...defaults(t), ...text }, noopCtx()))).rejects.toThrow(ToolError);
    });
  }
});

describe("pure-code tools on tiny, transparent and oddly named images", () => {
  const ids = ["rotate-flip-crop-batch", "image-flipper", "batch-rotate", "batch-crop-to-ratio", "add-border-frame", "rounded-corners", "circle-crop", "remove-solid-background", "remove-white-background", "green-screen-remover", "png-to-jpg", "image-to-ico", "image-to-ascii-art", "sprite-sheet-generator", "image-to-base64", "batch-image-processor", "images-to-pdf"];
  for (const id of ids) {
    it(id, async () => {
      for (const b of [solid(1, 1, [200, 30, 30, 255]), solid(3, 2, [0, 0, 0, 0]), solid(400, 1, [255, 255, 255, 255])]) {
        const out = run(id, { files: [png("ünï 🎉 é.png", b)] }, id === "batch-image-processor" ? { format: "image/png" } : {});
        if (id === "png-to-jpg") await expect(out).rejects.toThrow(/browser/);
        else await expect(out).resolves.toBeTruthy();
      }
    });
  }
  it("option-only generators run on their defaults", async () => {
    for (const id of ["pattern-generator", "noise-texture-generator", "mesh-gradient-generator", "background-generator"]) {
      const out = await run(id, {}, { width: 32, height: 20 });
      expect(decodePng(out.files![0]!.bytes)!.w).toBe(32);
    }
  });
  it("a mockup of a 1px screenshot does not crash", async () => {
    for (const id of ["phone-mockup", "laptop-mockup", "macos-window-frame", "windows-window-frame", "browser-mockup"]) await expect(run(id, { files: [png("a.png", solid(1, 1, [1, 2, 3, 255]))] }, { url: "" })).resolves.toBeTruthy();
  });
});

describe("colours are never silently replaced", () => {
  const f = png("a.png", solid(4, 4, [1, 2, 3, 255]));
  it("says which value is wrong", async () => {
    await expect(run("add-border-frame", { files: [f] }, { borderColor: "blurple" })).rejects.toThrow(/"blurple" is not a colour/);
    await expect(run("pattern-generator", {}, { fg: "#12", width: 20, height: 20 })).rejects.toThrow(/not a colour/);
    await expect(run("add-border-frame", { files: [f] }, { borderColor: "orange", border: 1 })).resolves.toBeTruthy();
  });
});

describe("resize and crop maths", () => {
  it("exact size with one side left at 0 keeps the proportions", () => {
    expect(calcResize(4000, 2000, { mode: "exact", width: 1000, height: 0 })).toEqual([1000, 500]);
    expect(calcResize(4000, 2000, { mode: "exact", width: 0, height: 500 })).toEqual([1000, 500]);
  });
  it("never returns a zero-sized centre crop", () => {
    const r = centerCropRect(1, 1, 5, 1);
    expect([r.w, r.h]).toEqual([1, 1]);
  });
  it("batch crop anchor moves along the side that is cut, left and right too", async () => {
    const b = solid(4, 2, [255, 0, 0, 255]);
    for (let y = 0; y < 2; y++) for (let x = 2; x < 4; x++) b.data.set([0, 0, 255, 255], (y * 4 + x) * 4);
    const at = async (anchor: string) => px(decodePng((await run("batch-crop-to-ratio", { files: [png("a.png", b)] }, { anchor })).files![0]!.bytes)!, 0, 0);
    expect(await at("0")).toEqual([255, 0, 0, 255]);
    expect(await at("1")).toEqual([0, 0, 255, 255]);
  });
});

describe("palette and compression", () => {
  it("finds the small colours in an image that is mostly one colour", () => {
    const d = new Uint8ClampedArray(1000 * 4);
    for (let i = 0; i < 1000; i++) d.set(i < 900 ? [255, 255, 255, 255] : i < 950 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
    const p = extractPalette(d, 6);
    expect(p.map((c) => c.hex)).toEqual(expect.arrayContaining(["#ffffff", "#ff0000", "#0000ff"]));
    expect(p).toHaveLength(3);
    expect(p[0]!.share).toBeCloseTo(0.9, 5);
  });
  it("keeps the steps of a soft shadow instead of flattening its opacity", () => {
    const w = 256, d = new Uint8ClampedArray(w * 4);
    for (let x = 0; x < w; x++) d.set([0, 0, 0, x], x * 4);
    const q = quantize(d, w, 1, colorsForQuality(100), false);
    const err = [...q.indices].reduce((m, ix, x) => Math.max(m, Math.abs(q.palette[ix * 4 + 3]! - x)), 0);
    expect(err).toBeLessThanOrEqual(16);
  });
});

describe("pixel effects respect transparency", () => {
  const cutout = () => { const d = new Uint8ClampedArray(8 * 8 * 4); for (let y = 0; y < 8; y++) for (let x = 4; x < 8; x++) d.set([255, 255, 255, 255], (y * 8 + x) * 4); return d; };
  it("blur and pixelate leave no dark halo", () => {
    for (const fx of [(d: Uint8ClampedArray) => boxBlur(d, 8, 8, 2), (d: Uint8ClampedArray) => pixelate(d, 8, 8, 8)]) {
      const d = cutout();
      fx(d);
      for (let i = 0; i < d.length; i += 4) if (d[i + 3]! > 8) expect(d[i]!).toBeGreaterThan(240);
    }
  });
  it("halftone keeps see-through areas see-through", () => {
    const d = cutout();
    halftone(d, 8, 8, 4);
    expect(d[3]).toBe(0);
    expect([...d.slice(7 * 4, 7 * 4 + 4)]).toEqual([255, 255, 255, 255]);
  });
});

describe("privacy: location is found and removed", () => {
  const chunk = (t: string, d: Uint8Array) => cat(u8(0, 0, 0, d.length), str(t), d, u8(0, 0, 0, 0));
  it("reports GPS in PNG and WebP, not only JPEG", () => {
    const p = cat(u8(0x89), str("PNG\r\n"), u8(0x1a, 0x0a), chunk("IHDR", u8(0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0)), chunk("eXIf", tiff(0x8825, 1)), chunk("IEND", u8()));
    expect(readImageFacts(p)).toMatchObject({ format: "PNG", hasExif: true, hasGps: true });
    const wc = (t: string, d: Uint8Array) => cat(str(t), u8(d.length, 0, 0, 0), d);
    const body = cat(str("WEBP"), wc("VP8 ", new Uint8Array(12)), wc("EXIF", tiff(0x8825, 1)));
    expect(readImageFacts(cat(str("RIFF"), u8(body.length, 0, 0, 0), body))).toMatchObject({ format: "WebP", hasExif: true, hasGps: true });
  });
  it("drops photos appended after a JPEG, keeping every scan of a progressive one", () => {
    const scans = cat(seg(0xda, u8(1, 1, 0, 0, 63, 0)), u8(1, 2, 0xff, 0x00, 0xff, 0xd0), seg(0xc4, u8(0xff, 0xd9)), seg(0xda, u8(1, 1, 0, 0, 63, 0)), u8(5, 6, 0xff, 0xd9));
    const main = cat(u8(0xff, 0xd8), scans), appended = cat(u8(0xff, 0xd8), seg(0xe1, str("Exif\0\0SECRETGPS")), u8(0xff, 0xd9));
    const s = stripJpeg(cat(main, appended));
    expect([...s.bytes]).toEqual([...main]);
    expect(s.removed).toEqual(["data appended after the picture"]);
    expect(stripJpeg(main).removed).toEqual([]);
  });
  it("never throws on truncated headers", () => {
    for (const b of [str("GIF"), u8(0xff, 0xd8, 0xff, 0xc0, 0, 17, 8), u8(0xff, 0xd8), u8()]) expect(() => readImageFacts(b)).not.toThrow();
  });
});

describe("images to PDF turns sideways phone photos upright", () => {
  const jpeg = (orientation: number) => cat(u8(0xff, 0xd8), seg(0xe1, cat(str("Exif\0\0"), tiff(0x0112, orientation))), seg(0xc0, u8(8, 0, 100, 0, 200, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0)), u8(0xff, 0xd9));
  it.each([[1, 150, 75], [3, 150, 75], [6, 75, 150], [8, 75, 150]])("orientation %i", async (o, w, h) => {
    const out = await run("images-to-pdf", { files: [file("p.jpg", "image/jpeg", jpeg(o))] });
    const page = (await PDFDocument.load(out.files![0]!.bytes)).getPage(0);
    expect([page.getWidth(), page.getHeight()]).toEqual([w, h]);
  });
});

describe("GIF", () => {
  it("clears between frames when a later frame is see-through", () => {
    const half = solid(2, 1, [0, 255, 0, 255]);
    half.data.set([0, 0, 0, 0], 0);
    const g = decodeGif(encodeGif([{ bitmap: solid(2, 1, [255, 0, 0, 255]), delayMs: 100 }, { bitmap: half, delayMs: 100 }]));
    expect(px(g.frames[1]!.bitmap, 0, 0)[3]).toBe(0);
    expect(px(g.frames[1]!.bitmap, 1, 0)).toEqual([0, 255, 0, 255]);
  });
  it("round-trips noisy frames exactly when they use few colours (LZW table resets)", () => {
    const b = makeBitmap(300, 300);
    let s = 1;
    for (let i = 0; i < 90000; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; const v = (s >>> 24) & 0xf8; b.data.set([v, v, v, 255], i * 4); }
    expect(Buffer.from(decodeGif(encodeGif([{ bitmap: b, delayMs: 50 }])).frames[0]!.bitmap.data).equals(Buffer.from(b.data))).toBe(true);
  });
  it("extractor skips a broken file and keeps the good one", async () => {
    const good = encodeGif([{ bitmap: solid(2, 2, [255, 0, 0, 255]), delayMs: 100 }]);
    const out = await run("gif-frame-extractor", { files: [file("bad.gif", "image/gif", str("nope")), file("good.gif", "image/gif", good)] });
    expect(Object.keys(unzipSync(out.files![0]!.bytes))).toEqual(["good/frame-001.png"]);
    expect(out.text).toContain("bad.gif: skipped");
  });
  it("maker refuses an animation too big for memory", async () => {
    const f = png("a.png", solid(2000, 2000, [0, 0, 0, 255]));
    await expect(run("gif-maker", { files: Array(100).fill(f) }, { maxWidth: 2000 })).rejects.toThrow(/too much to animate/);
  });
});

describe("limits and clean-up", () => {
  it("refuses a joined picture longer than a browser can draw", () => {
    expect(() => combineLayout(Array(20).fill({ w: 100, h: 3000 }), "vertical", 0)).toThrow(/longer than 32767/);
  });
  it("shrinking a mask does not eat a subject that touches the picture edge", () => {
    const a = new Uint8ClampedArray(25).fill(255);
    expect([...refineAlpha(a, 5, 5, { cutoff: 0.5, softness: 0.1, shift: -1 })]).toEqual(Array(25).fill(255));
  });
});
