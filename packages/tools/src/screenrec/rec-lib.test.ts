import { describe, expect, it } from "vitest";
import { bitrateFor, clock, fitHeight, fixWebmDuration, recFormats, recordingName, webcamRect } from "./rec-lib";

describe("formats", () => {
  it("lists one entry per container, best first", () => {
    const all = recFormats(() => true); expect(all.map((f) => f.ext)).toEqual(["mp4", "webm"]); expect(all[0]!.mime).toContain("avc1");
    expect(recFormats((m) => m.startsWith("video/webm")).map((f) => f.ext)).toEqual(["webm"]);
    expect(recFormats((m) => m === "video/webm;codecs=vp8,opus")[0]!.mime).toBe("video/webm;codecs=vp8,opus");
    expect(recFormats(() => false)).toEqual([]);
  });
});
describe("numbers and names", () => {
  it("bitrate scales with size and quality within limits", () => {
    expect(bitrateFor("high", 1920, 1080, 30)).toBeGreaterThan(bitrateFor("medium", 1920, 1080, 30)); expect(bitrateFor("medium", 1920, 1080, 30)).toBeGreaterThan(bitrateFor("low", 1920, 1080, 30));
    expect(bitrateFor("low", 320, 240, 5)).toBe(500_000); expect(bitrateFor("high", 7680, 4320, 60)).toBe(20_000_000);
  });
  it("clock formats minutes and hours", () => { expect(clock(0)).toBe("00:00"); expect(clock(65_400)).toBe("01:05"); expect(clock(3_725_000)).toBe("1:02:05"); expect(clock(-5)).toBe("00:00"); });
  it("names recordings by local time", () => { expect(recordingName(new Date(2026, 11, 9, 4, 5, 6), "webm")).toBe("flick-recording-2026-12-09-04-05-06.webm"); });
  it("fitHeight keeps aspect, even sizes, never upscales", () => {
    expect(fitHeight(2560, 1440, 1080)).toEqual({ w: 1920, h: 1080 }); expect(fitHeight(1280, 720, 1080)).toEqual({ w: 1280, h: 720 }); expect(fitHeight(1001, 563, 0)).toEqual({ w: 1002, h: 564 });
  });
});
describe("webcamRect", () => {
  it("puts the bubble inside the picture in each corner", () => {
    for (const c of ["bl", "br", "tl", "tr"] as const) for (const s of ["s", "m", "l"] as const) { const r = webcamRect(c, s, 1920, 1080); expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0); expect(r.x + r.d).toBeLessThanOrEqual(1920); expect(r.y + r.d).toBeLessThanOrEqual(1080); }
    const a = webcamRect("tl", "m", 1000, 1000), b = webcamRect("br", "m", 1000, 1000); expect(a.x).toBeLessThan(b.x); expect(a.y).toBeLessThan(b.y);
    expect(webcamRect("bl", "l", 1000, 1000).d).toBeGreaterThan(webcamRect("bl", "s", 1000, 1000).d);
  });
});

/** Builds the start of a live WebM: EBML header, Segment of unknown size, SeekHead, Info (with or without Duration), then a Cluster. */
function webm(withDuration: boolean): Uint8Array {
  const info: number[] = [0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40];                       // TimecodeScale = 1,000,000
  if (withDuration) info.push(0x44, 0x89, 0x88, 0, 0, 0, 0, 0, 0, 0, 0);
  info.push(0x4d, 0x80, 0x84, 0x41, 0x42, 0x43, 0x44);                                     // MuxingApp "ABCD"
  const header = [0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x82, 0x81, 0x00];                   // EBML header with a 4-byte body
  const seek = [0x11, 0x4d, 0x9b, 0x74, 0x82, 0x00, 0x00];
  const cluster = [0x1f, 0x43, 0xb6, 0x75, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xe7, 0x81, 0x00];
  return Uint8Array.from([...header, 0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...seek, 0x15, 0x49, 0xa9, 0x66, 0x80 | info.length, ...info, ...cluster]);
}
describe("fixWebmDuration", () => {
  it("adds a Duration to Info and keeps everything else", () => {
    const src = webm(false), out = fixWebmDuration(src, 12_345);
    expect(out.length).toBe(src.length + 11 + 7);                                          // 11 bytes of Duration, size field grows from 1 to 8 bytes
    const at = out.findIndex((_, i) => out[i] === 0x44 && out[i + 1] === 0x89 && out[i + 2] === 0x88);
    expect(at).toBeGreaterThan(0); expect(new DataView(out.buffer, out.byteOffset + at + 3, 8).getFloat64(0)).toBe(12_345);
    const tail = [0x1f, 0x43, 0xb6, 0x75]; expect([...out.subarray(out.length - 15, out.length - 11)]).toEqual(tail);   // the Cluster is intact
  });
  it("is a no-op when a Duration exists, when the input is not WebM, or when the duration is invalid", () => {
    const has = webm(true); expect(fixWebmDuration(has, 5000)).toBe(has);
    const junk = new Uint8Array([1, 2, 3, 4, 5]); expect(fixWebmDuration(junk, 5000)).toBe(junk);
    const src = webm(false); expect(fixWebmDuration(src, 0)).toBe(src); expect(fixWebmDuration(src, NaN)).toBe(src);
    expect(fixWebmDuration(new Uint8Array(0), 100).length).toBe(0);
  });
});
