import { describe, expect, it } from "vitest";
import { cleanEdges, colourMaps, BG_MODES, COMPACT, FULL, LITE, chooseModels, focusCrop, hasSubject, pasteAlpha, scoresToAlpha, type BgMode, type Device, DEFAULT_REFINE, PaintLayer, exportSize, mergeAlpha, refineAlpha, resizeAlpha, stemOf, subjectBounds, toAlpha, toTensor, workSize } from "./bg-lib";

const card = { f16: true, fallback: false, maxBuffer: 2 ** 32, maxBinding: 2 ** 31 }, pc: Device = { gpu: card, memoryGB: 8, phone: false, slowNet: false };
const names = (m: BgMode, d: Partial<Device>) => chooseModels(m, { ...pc, ...d }).map((c) => `${c.model.id} ${c.provider}`);
describe("choosing a model", () => {
  it("offers three modes and pins every download", () => {
    expect(BG_MODES.map((m) => m.id)).toEqual(["auto", "small", "lite", "full"]);
    expect(names("small", {})).toEqual(["compact wasm"]);
    for (const m of [FULL, LITE]) { expect(m.urls[0]).toMatch(/\/resolve\/[0-9a-f]{40}\//); expect(m.sha256).toHaveLength(64); }
    expect(COMPACT.bytes / COMPACT.urls.length).toBeLessThan(25 * 1024 * 1024);
  });
  it("auto takes the large model only where it runs well", () => {
    expect(names("auto", {})).toEqual(["full webgpu", "lite webgpu", "lite wasm", "compact wasm"]);
    for (const d of [{ slowNet: true }, { memoryGB: 2 }, { gpu: { ...card, maxBuffer: 1 } }]) expect(names("auto", d)[0]).toBe("lite webgpu");
    for (const gpu of [null, { ...card, f16: false }, { ...card, fallback: true }]) expect(names("auto", { gpu })).toEqual(["lite wasm", "compact wasm"]);
  });
  it("keeps to the chosen mode but always has a way back", () => { expect(names("lite", {})[0]).toBe("lite webgpu"); expect(names("full", { gpu: null })).toEqual(["full wasm", "lite wasm", "compact wasm"]); expect(names("full", { phone: true })).toEqual(["compact wasm"]); });
});

describe("model input and output", () => {
  it("toTensor lays pixels out channel by channel and normalises", () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]), t = toTensor(rgba, 2);
    expect(t.length).toBe(12);
    expect(t[0]).toBeCloseTo((1 - 0.485) / 0.229, 5);        // red of pixel 0 (max is 255)
    expect(t[4 + 1]).toBeCloseTo((1 - 0.456) / 0.224, 5);     // green of pixel 1
    expect(t[8 + 2]).toBeCloseTo((1 - 0.406) / 0.225, 5);     // blue of pixel 2
    const dim = new Uint8ClampedArray([51, 51, 51, 255]); expect(toTensor(dim, 1)[0]).toBeCloseTo((0.2 - 0.485) / 0.229, 5); expect(toTensor(dim, 1, true)[0]).toBeCloseTo((1 - 0.485) / 0.229, 5);
  });
  it("scores become alpha, and broken numbers are noticed", () => { expect([...scoresToAlpha(new Float32Array([-20, 0, 20]), 3)!]).toEqual([0, 128, 255]); expect(scoresToAlpha(new Float32Array([0, NaN]), 2)).toBeNull(); expect(scoresToAlpha(new Float32Array(3), 4)).toBeNull(); });
  it("looks closer at a small subject only, and puts the result back in place", () => {
    const a = new Uint8ClampedArray(10_000); for (let y = 40; y < 60; y++) for (let x = 40; x < 60; x++) a[y * 100 + x] = 255;
    const r = focusCrop(a, 100, 100, 1000, 500)!; expect(r).toEqual({ x: 376, y: 176, w: 248, h: 148 });
    expect(focusCrop(new Uint8ClampedArray(10_000).fill(255), 100, 100, 1000, 500)).toBeNull(); expect(focusCrop(new Uint8ClampedArray(10_000), 100, 100, 1000, 500)).toBeNull();
    const base = new Uint8ClampedArray(16); pasteAlpha(base, 4, new Uint8ClampedArray([1, 2, 3, 4]), { x: 1, y: 2, w: 2, h: 2 }); expect([base[9], base[10], base[13], base[14]]).toEqual([1, 2, 3, 4]); expect(hasSubject(base)).toBe(false);
  });
  it("toAlpha min-max normalises and a flat output gives nothing", () => {
    expect([...toAlpha(new Float32Array([-2, 0, 2]))]).toEqual([0, 128, 255]);
    expect([...toAlpha(new Float32Array([0.3, 0.3, 0.3]))]).toEqual([0, 0, 0]);
  });
});

describe("clean edges", () => {
  it("takes the old background out of a half-transparent edge and leaves the rest alone", () => {
    const w = 60, h = 20, a = new Uint8ClampedArray(w * h), px = new Uint8ClampedArray(w * h * 4).fill(255), m = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, k = x < 27 ? 1 : x > 32 ? 0 : (33 - x) / 7; a[i] = Math.round(k * 255); m[i * 4 + 3] = a[i]!; px[i * 4] = Math.round(240 * k); px[i * 4 + 1] = Math.round(240 * k + 160 * (1 - k)); px[i * 4 + 2] = Math.round(240 * k); }   // a white subject on green
    const { fg, bg } = colourMaps(px, a, w, h), out = px.slice(); cleanEdges(out, m, fg, bg);
    const mid = (10 * w + 30) * 4; expect(px[mid]!).toBeLessThan(130); expect(out[mid]!).toBeGreaterThan(px[mid]! + 40); expect(Math.abs(out[mid]! - out[mid + 1]!)).toBeLessThan((px[mid + 1]! - px[mid]!) * 0.6);
    expect([...out.slice(40, 44)]).toEqual([...px.slice(40, 44)]); expect([...out.slice(-8)]).toEqual([...px.slice(-8)]);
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
  it("defaults change nothing at all, so hair keeps its soft edge", () => { expect(refineAlpha(ramp, 5, 1, DEFAULT_REFINE)).toEqual(ramp);  const r = refineAlpha(new Uint8ClampedArray([0, 255]), 2, 1, DEFAULT_REFINE); expect([r[0], r[1]]).toEqual([0, 255]); });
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
