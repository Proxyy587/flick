import { describe, expect, it } from "vitest";
import { ToolError } from "@flick/core";
import { noopCtx } from "../util";
import { buildPalette, encodeGif, lzwEncode } from "./media-b-gif";
import {
  bitrateFor, clampSeek, cropRect, describeVideo, fitSize, formatTime, frameName, frameTimes, gifBudget, gridLayout, naturalCompare,
  parseTime, pickRecorderMime, planFrame, resizeTo, resolveRange, speedPlan,
} from "./media-b-math";
import { mediaBTools } from "./media-b";

/** Reference GIF decoder (written from the spec) so the encoder is checked against something independent. */
function lzwDecode(data: Uint8Array, minCode: number, count: number): number[] {
  const clear = 1 << minCode, eoi = clear + 1;
  let size = minCode + 1, bitPos = 0, dict: number[][] = [], prev: number[] | null = null;
  const reset = () => { dict = []; for (let i = 0; i < clear; i++) dict[i] = [i]; dict[clear] = []; dict[eoi] = []; size = minCode + 1; prev = null; };
  reset();
  const out: number[] = [];
  while (out.length < count) {
    let code = 0;
    for (let b = 0; b < size; b++, bitPos++) code |= ((data[bitPos >> 3]! >> (bitPos & 7)) & 1) << b;
    if (code === clear) { reset(); continue; }
    if (code === eoi) break;
    let entry: number[];
    if (code < dict.length) entry = dict[code]!;
    else if (prev) entry = [...prev, prev[0]!];
    else throw new Error("bad stream");
    out.push(...entry);
    if (prev) dict.push([...prev, entry[0]!]);
    prev = entry;
    if (dict.length === 1 << size && size < 12) size++;
  }
  return out;
}
function decodeGif(g: Uint8Array) {
  const w = g[6]! | (g[7]! << 8), h = g[8]! | (g[9]! << 8), flags = g[10]!;
  const tsize = 1 << ((flags & 7) + 1);
  let p = 13; const pal = g.slice(p, p + tsize * 3); p += tsize * 3;
  const frames: { indices: number[]; delay: number }[] = []; let delay = 0, loop = -1;
  while (g[p] !== 0x3b) {
    if (g[p] === 0x21) {
      const label = g[p + 1]!; p += 2;
      if (label === 0xf9) delay = g[p + 2]! | (g[p + 3]! << 8);
      if (label === 0xff && g[p + 13] === 1) loop = g[p + 14]! | (g[p + 15]! << 8);
      while (g[p] !== 0) p += g[p]! + 1;
      p++;
    } else if (g[p] === 0x2c) {
      p += 10; const min = g[p++]!; const bytes: number[] = [];
      while (g[p] !== 0) { for (let i = 0; i < g[p]!; i++) bytes.push(g[p + 1 + i]!); p += g[p]! + 1; }
      p++;
      frames.push({ indices: lzwDecode(Uint8Array.from(bytes), min, w * h), delay });
    } else throw new Error("unexpected block " + g[p]);
  }
  return { w, h, pal, frames, loop };
}
const solid = (w: number, h: number, r: number, g: number, b: number) => { const a = new Uint8Array(w * h * 4); for (let i = 0; i < a.length; i += 4) { a[i] = r; a[i + 1] = g; a[i + 2] = b; a[i + 3] = 255; } return a; };

describe("time helpers", () => {
  it("parses seconds and clock times", () => {
    expect(parseTime("90")).toBe(90);
    expect(parseTime("1:30")).toBe(90);
    expect(parseTime("1:02:03.5")).toBe(3723.5);
    expect(parseTime("")).toBeNull();
  });
  it("rejects nonsense", () => expect(() => parseTime("a:b")).toThrow(ToolError));
  it("formats", () => { expect(formatTime(65.25)).toBe("1:05.3"); expect(formatTime(3725)).toBe("1:02:05.0"); });
  it("resolves ranges and fails on bad ones", () => {
    expect(resolveRange(60, null, null)).toEqual({ start: 0, end: 60 });
    expect(resolveRange(60, 10, 90)).toEqual({ start: 10, end: 60 });
    expect(() => resolveRange(60, 70, null)).toThrow(/past the end/);
    expect(() => resolveRange(60, 20, 20)).toThrow(ToolError);
    expect(() => resolveRange(NaN, 0, 1)).toThrow(ToolError);
  });
  it("keeps seeks inside the clip", () => expect(clampSeek(10, 10)).toBe(9.95));
});

describe("frame extractor / thumbnails maths", () => {
  it("interval mode", () => expect(frameTimes({ mode: "interval", every: 5, count: 0, start: 0, end: 20, max: 200 })).toEqual([0, 5, 10, 15]));
  it("count mode takes centres of equal slices", () => expect(frameTimes({ mode: "count", every: 0, count: 4, start: 0, end: 40, max: 200 })).toEqual([5, 15, 25, 35]));
  it("refuses too many frames", () => {
    expect(() => frameTimes({ mode: "interval", every: 0.1, count: 0, start: 0, end: 600, max: 200 })).toThrow(/limit is 200/);
    expect(() => frameTimes({ mode: "interval", every: 0, count: 0, start: 0, end: 10, max: 200 })).toThrow(ToolError);
  });
  it("lays out a grid", () => {
    const g = gridLayout(5, 3, 100, 1920, 1080, 10, 10);
    expect([g.cols, g.rows, g.thumbH, g.width, g.height]).toEqual([3, 2, 56, 340, 142]);
    expect(g.cells[3]).toEqual({ x: 10, y: 76 });
  });
  it("never uses more columns than thumbnails", () => expect(gridLayout(2, 8, 100, 100, 100).cols).toBe(2));
  it("names frames in order", () => expect(frameName("clip", 0, 12, 1.5, "jpg")).toBe("clip-frame-001-1.50s.jpg"));
});

describe("crop / resize / rotate planning", () => {
  it("crops 1:1 from 1920x1080 centred", () => expect(cropRect(1920, 1080, 1, 1)).toEqual({ x: 420, y: 0, w: 1080, h: 1080 }));
  it("crops 9:16 from 1920x1080 and slides", () => {
    expect(cropRect(1920, 1080, 9, 16)).toEqual({ x: 656, y: 0, w: 608, h: 1080 });
    expect(cropRect(1920, 1080, 9, 16, 0).x).toBe(0);
  });
  it("crops 16:9 from a portrait video", () => { const r = cropRect(1080, 1920, 16, 9); expect(r.w).toBe(1080); expect(r.h).toBe(608); });
  it("fits without upscaling, even sizes", () => {
    expect(fitSize(1920, 1080, 1280, 720)).toEqual([1280, 720]);
    expect(fitSize(640, 360, 1280, 1280)).toEqual([640, 360]);
    expect(fitSize(1000, 563, 500, 500)).toEqual([500, 282]);
  });
  it("resizes by one side or both", () => {
    expect(resizeTo(1920, 1080, 640, 0, true)).toEqual([640, 360]);
    expect(resizeTo(1920, 1080, 500, 500, true)).toEqual([500, 282]);
    expect(resizeTo(1920, 1080, 500, 500, false)).toEqual([500, 500]);
    expect(() => resizeTo(1920, 1080, 0, 0, true)).toThrow(/width, a height/);
    expect(() => resizeTo(1920, 1080, 9000, 0, true)).toThrow(/8K/);
  });
  it("swaps the output size when rotating 90", () => {
    const p = planFrame({ srcW: 1920, srcH: 1080, rotate: 90 });
    expect([p.outW, p.outH, p.drawW, p.drawH]).toEqual([1080, 1920, 1920, 1080]);
    expect(planFrame({ srcW: 1920, srcH: 1080, rotate: -90 }).rotate).toBe(270);
    expect(planFrame({ srcW: 1920, srcH: 1080, rotate: 180 }).outW).toBe(1920);
  });
  it("rejects a video with no size", () => expect(() => planFrame({ srcW: 0, srcH: 0 })).toThrow(ToolError));
});

describe("speed, bitrate, format picking", () => {
  it("computes output length", () => expect(speedPlan(0, 60, 2).outDuration).toBe(30));
  it("rejects speeds out of range", () => expect(() => speedPlan(0, 10, 8)).toThrow(/0.25x and 4x/));
  it("bitrate is bounded and ordered by quality", () => {
    expect(bitrateFor(1280, 720, 30, "high")).toBe(2_764_800);
    expect(bitrateFor(1280, 720, 30, "small")).toBeLessThan(bitrateFor(1280, 720, 30, "high"));
    expect(bitrateFor(16, 16, 5, "small")).toBe(150_000);
  });
  it("picks the first supported type", () => {
    expect(pickRecorderMime("webm", (t) => t === "video/webm")).toBe("video/webm");
    expect(pickRecorderMime("auto", (t) => t.startsWith("video/mp4"))).toMatch(/^video\/mp4/);
  });
  it("fails honestly when nothing is supported", () => {
    expect(() => pickRecorderMime("mp4", () => false)).toThrow(/MP4/);
    expect(() => pickRecorderMime("auto", () => false)).toThrow(ToolError);
  });
  it("describes a video", () => expect(describeVideo({ name: "a", size: 1_000_000, duration: 8, width: 1920, height: 1080 })).toEqual({ aspect: "16:9", kbps: 1000, megapixels: 2.074 }));
  it("sorts names naturally", () => expect(["f10.png", "f2.png", "f1.png"].sort(naturalCompare)).toEqual(["f1.png", "f2.png", "f10.png"]));
  it("guards GIF memory", () => { expect(() => gifBudget(10, 100, 100)).not.toThrow(); expect(() => gifBudget(5000, 1920, 1080)).toThrow(ToolError); });
});

describe("GIF encoder", () => {
  it("LZW round-trips, including past the 4096-entry reset", () => {
    let s = 12345; const data = Uint8Array.from({ length: 30000 }, () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 16) % 7; });
    const enc = lzwEncode(data, 3);
    expect(lzwDecode(enc, 3, data.length)).toEqual([...data]);
  });
  it("writes a valid two-frame GIF with the right colours, delays and loop", () => {
    const gif = encodeGif(4, 3, [{ rgba: solid(4, 3, 255, 0, 0), delayMs: 200 }, { rgba: solid(4, 3, 0, 0, 255), delayMs: 500 }], { loop: 0 });
    expect(String.fromCharCode(...gif.slice(0, 6))).toBe("GIF89a");
    expect(gif[gif.length - 1]).toBe(0x3b);
    const d = decodeGif(gif);
    expect([d.w, d.h, d.frames.length, d.loop]).toEqual([4, 3, 2, 0]);
    expect(d.frames.map((f) => f.delay)).toEqual([20, 50]);
    const col = (f: number) => { const i = d.frames[f]!.indices[0]!; return [d.pal[i * 3]!, d.pal[i * 3 + 1]!, d.pal[i * 3 + 2]!]; };
    expect(col(0)[0]).toBeGreaterThan(240); expect(col(0)[2]).toBeLessThan(20);
    expect(col(1)[2]).toBeGreaterThan(240); expect(col(1)[0]).toBeLessThan(20);
    expect(d.frames[0]!.indices.length).toBe(12);
  });
  it("keeps a gradient recognisable with a limited palette", () => {
    const w = 64, h = 64, px = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) { px[i * 4] = (i % w) * 4; px[i * 4 + 1] = Math.floor(i / w) * 4; px[i * 4 + 2] = 128; px[i * 4 + 3] = 255; }
    const pal = buildPalette([{ rgba: px, delayMs: 100 }]);
    expect(pal.length / 3).toBeLessThanOrEqual(256);
    const d = decodeGif(encodeGif(w, h, [{ rgba: px, delayMs: 100 }]));
    const i = d.frames[0]!.indices[63 + 63 * w]!; // bottom-right: r~252 g~252
    expect(d.pal[i * 3]!).toBeGreaterThan(220); expect(d.pal[i * 3 + 1]!).toBeGreaterThan(220);
  });
  it("fails with no frames or mismatched frames", () => {
    expect(() => encodeGif(2, 2, [])).toThrow(ToolError);
    expect(() => encodeGif(2, 2, [{ rgba: new Uint8Array(4), delayMs: 100 }])).toThrow(/same size/);
  });
});

describe("tool definitions and failure paths", () => {
  const ids = ["video-metadata", "video-frame-extractor", "video-thumbnails", "video-to-gif", "trim-video", "crop-video", "compress-video", "resize-video", "remove-audio-from-video", "image-sequence-to-gif", "rotate-flip-video", "change-video-speed", "video-converter", "video-to-size", "video-sound-cleaner", "video-joiner"];
  it("exports every tool once with unique ids and needsBrowser", () => {
    expect(mediaBTools.map((t) => t.id)).toEqual(ids);
    for (const t of mediaBTools) {
      expect(t.category).toBe("media"); expect(t.needsBrowser).toBe(true); expect(t.keywords.length).toBeGreaterThanOrEqual(3);
      expect(t.description.length).toBeLessThan(160);
    }
  });
  it("asks for a file when none is given", async () => {
    for (const t of mediaBTools) await expect(t.run({}, Object.fromEntries(t.options.map((o) => [o.key, o.default])), noopCtx())).rejects.toThrow(/Add (a video|some images) first|Add at least two videos/);
  });
  it("rotate/flip refuses a no-op before touching the video", async () => {
    const t = mediaBTools.find((x) => x.id === "rotate-flip-video")!;
    const f = { name: "a.mp4", type: "video/mp4", size: 1, bytes: new Uint8Array(1) };
    await expect(t.run({ files: [f] }, { rotate: "0", flipH: false, flipV: false }, noopCtx())).rejects.toThrow(/Choose a rotation/);
  });
  it("tells you when video support is missing (plain Node)", async () => {
    const t = mediaBTools.find((x) => x.id === "video-metadata")!;
    const f = { name: "a.mp4", type: "video/mp4", size: 1, bytes: new Uint8Array(1) };
    await expect(t.run({ files: [f] }, { at: "" }, noopCtx())).rejects.toThrow(ToolError);
  });
});
