import { describe, expect, it } from "vitest";
import { BG_MODELS, DEFAULT_REFINE, PaintLayer, exportSize, mergeAlpha, refineAlpha, resizeAlpha, stemOf, subjectBounds, toAlpha, toTensor, workSize } from "./bg-lib";

describe("model input and output", () => {
  it("lists two models whose parts cover the size under 25 MB each", () => {
    expect(BG_MODELS.map((m) => m.id)).toEqual(["best", "fast"]);
    for (const m of BG_MODELS) expect(m.bytes / m.parts).toBeLessThan(25 * 1024 * 1024);
  });
  it("toTensor lays pixels out channel by channel and normalises", () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]), t = toTensor(rgba, 2);
    expect(t.length).toBe(12);
    expect(t[0]).toBeCloseTo((1 - 0.485) / 0.229, 5);        // red of pixel 0 (max is 255)
    expect(t[4 + 1]).toBeCloseTo((1 - 0.456) / 0.224, 5);     // green of pixel 1
    expect(t[8 + 2]).toBeCloseTo((1 - 0.406) / 0.225, 5);     // blue of pixel 2
  });
  it("toAlpha min-max normalises and a flat output gives nothing", () => {
    expect([...toAlpha(new Float32Array([-2, 0, 2]))]).toEqual([0, 128, 255]);
    expect([...toAlpha(new Float32Array([0.3, 0.3, 0.3]))]).toEqual([0, 0, 0]);
  });
});

describe("resize", () => {
  it("keeps size, keeps a flat field flat, and interpolates a ramp", () => {
    const a = new Uint8ClampedArray([0, 255, 0, 255]); expect(resizeAlpha(a, 2, 2, 2, 2)).toEqual(a);
    expect([...new Set(resizeAlpha(new Uint8ClampedArray(9).fill(77), 3, 3, 7, 5))]).toEqual([77]);
    const up = resizeAlpha(new Uint8ClampedArray([0, 255]), 2, 1, 4, 1); expect(up[0]).toBe(0); expect(up[3]).toBe(255); expect(up[1]!).toBeGreaterThan(0); expect(up[1]!).toBeLessThan(up[2]!);
  });
});

describe("refineAlpha", () => {
  const ramp = new Uint8ClampedArray([0, 60, 128, 200, 255]);
  it("a hard cutoff splits at the cutoff and softness widens the fade", () => {
    const hard = refineAlpha(ramp, 5, 1, { cutoff: 0.5, softness: 0, shift: 0 }); expect([hard[1], hard[3]]).toEqual([0, 255]);
    const soft = refineAlpha(ramp, 5, 1, { cutoff: 0.5, softness: 1, shift: 0 }); expect(soft[1]!).toBeGreaterThan(0); expect(soft[3]!).toBeLessThan(255);
  });
  it("shift grows and shrinks the subject", () => {
    const w = 7, a = new Uint8ClampedArray(w * w); for (let y = 2; y <= 4; y++) for (let x = 2; x <= 4; x++) a[y * w + x] = 255;
    const cnt = (m: Uint8ClampedArray) => m.filter((v) => v > 128).length, base = { cutoff: 0.5, softness: 0.01 };
    expect(cnt(refineAlpha(a, w, w, { ...base, shift: 0 }))).toBe(9);
    expect(cnt(refineAlpha(a, w, w, { ...base, shift: 1 }))).toBe(25);
    expect(cnt(refineAlpha(a, w, w, { ...base, shift: -1 }))).toBe(1);
  });
  it("defaults leave a clear subject and clear background alone", () => { const r = refineAlpha(new Uint8ClampedArray([0, 255]), 2, 1, DEFAULT_REFINE); expect([r[0], r[1]]).toEqual([0, 255]); });
});

describe("mergeAlpha and bounds", () => {
  it("adds paint and clamps, and is a copy without paint", () => {
    const base = new Uint8ClampedArray([0, 100, 255]), paint = Int16Array.from([255, -255, 50]);
    expect([...mergeAlpha(base, paint)]).toEqual([255, 0, 255]);
    const copy = mergeAlpha(base, null); copy[0] = 9; expect(base[0]).toBe(0);
  });
  it("finds the subject box and returns null for an empty mask", () => {
    const a = new Uint8ClampedArray(20); a[1 * 5 + 2] = 200; a[2 * 5 + 3] = 255;
    expect(subjectBounds(a, 5, 4)).toEqual({ x: 2, y: 1, w: 2, h: 2 }); expect(subjectBounds(new Uint8ClampedArray(20), 5, 4)).toBeNull();
  });
});

describe("sizes", () => {
  it("workSize caps the long side and never upscales", () => {
    expect(workSize(4000, 3000)).toEqual({ w: 2000, h: 1500, k: 0.5 }); expect(workSize(800, 600)).toEqual({ w: 800, h: 600, k: 1 });
  });
  it("exportSize scales down only", () => { expect(exportSize(4000, 2000, 1000)).toEqual({ w: 1000, h: 500 }); expect(exportSize(800, 600, 1000)).toEqual({ w: 800, h: 600 }); expect(exportSize(800, 600, 0)).toEqual({ w: 800, h: 600 }); });
  it("stemOf", () => { expect(stemOf("me.photo.JPG")).toBe("me.photo"); expect(stemOf("")).toBe("image"); });
});

describe("PaintLayer", () => {
  it("erases and restores, soft edges fall off, and strokes undo and redo exactly", () => {
    const p = new PaintLayer(20, 20);
    p.begin(); p.dab(10.5, 10.5, 4, 1, "erase"); p.end();
    expect(p.data[10 * 20 + 10]).toBe(-255); expect(p.data[0]).toBe(0);
    p.begin(); p.dab(10.5, 10.5, 6, 0, "restore"); p.end();
    expect(p.data[10 * 20 + 10]).toBe(0);                                  // -255 + 255 at the centre
    expect(p.data[10 * 20 + 13]).toBeLessThan(0);                          // soft edge restored less than it erased
    const snap = Int16Array.from(p.data);
    expect(p.undo()).toBe(true); expect(p.data[10 * 20 + 10]).toBe(-255);
    expect(p.redo()).toBe(true); expect([...p.data]).toEqual([...snap]);
    expect(p.undo() && p.undo()).toBe(true); expect(p.undo()).toBe(false); expect(p.data.every((v) => v === 0)).toBe(true);
  });
  it("one stroke over the same pixels twice is still one undo step", () => {
    const p = new PaintLayer(10, 10); p.begin(); p.line(1, 5, 8, 5, 2, 1, "erase"); p.line(8, 5, 1, 5, 2, 1, "erase"); p.end();
    expect(p.data[5 * 10 + 4]).toBe(-255); p.undo(); expect(p.dirty).toBe(false);
  });
  it("a new stroke clears redo, clear resets everything, and the history is capped", () => {
    const p = new PaintLayer(8, 8, 3);
    for (let i = 0; i < 5; i++) { p.begin(); p.dab(i, i, 1, 1, "erase"); p.end(); }
    let n = 0; while (p.undo()) n++; expect(n).toBe(3);
    p.redo(); p.begin(); p.dab(0, 0, 1, 1, "restore"); p.end(); expect(p.canRedo).toBe(false);
    p.clear(); expect(p.dirty).toBe(false); expect(p.canUndo).toBe(false);
  });
  it("stays inside the image at the borders", () => { const p = new PaintLayer(5, 5); p.begin(); p.dab(-3, -3, 4, 1, "erase"); p.dab(9, 9, 4, 1, "erase"); p.end(); expect(p.data.length).toBe(25); });
});
