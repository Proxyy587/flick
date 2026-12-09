/** Pure maths for the background remover: model input and output, mask clean-up, a paintable correction layer with undo. No DOM, tested in Node. */

export interface BgModel { id: "fast" | "best"; name: string; file: string; parts: number; bytes: number; blurb: string }
/** Both are salient-object models from the U²-Net family (Apache-2.0 / MIT weights), served from this site. */
export const BG_MODELS: BgModel[] = [
  { id: "best", name: "Best quality", file: "silueta.onnx", parts: 2, bytes: 44_173_029, blurb: "Sharper edges around hair and fine detail. 44 MB, downloaded once." },
  { id: "fast", name: "Fast", file: "u2netp.onnx", parts: 1, bytes: 4_574_861, blurb: "Quick and light (4.5 MB). Good for clear objects and people against plain backgrounds." },
];
export const MODEL_SIZE = 320;
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

/** RGBA (size x size) to the model's NCHW float tensor: scaled by the brightest channel value, then mean/std normalised (the U²-Net recipe). */
export function toTensor(rgba: Uint8ClampedArray | Uint8Array, size = MODEL_SIZE): Float32Array {
  const n = size * size, out = new Float32Array(3 * n);
  let max = 1; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) if (rgba[i * 4 + c]! > max) max = rgba[i * 4 + c]!;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[i * 4 + c]! / max - MEAN[c]!) / STD[c]!;
  return out;
}

/** Model output (any range) to 0..255 by min-max normalising. A flat output returns all zeros (nothing was found). */
export function toAlpha(out: Float32Array, n = out.length): Uint8ClampedArray {
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { const v = out[i]!; if (v < lo) lo = v; if (v > hi) hi = v; }
  const a = new Uint8ClampedArray(n), span = hi - lo; if (!(span > 1e-6)) return a;
  for (let i = 0; i < n; i++) a[i] = Math.round(((out[i]! - lo) / span) * 255);
  return a;
}

/** Bilinear resize of a one-channel image. */
export function resizeAlpha(src: Uint8ClampedArray, sw: number, sh: number, dw: number, dh: number): Uint8ClampedArray {
  if (sw === dw && sh === dh) return src.slice();
  const out = new Uint8ClampedArray(dw * dh), xr = sw / dw, yr = sh / dh;
  for (let y = 0; y < dh; y++) {
    const fy = Math.max(0, Math.min(sh - 1, (y + 0.5) * yr - 0.5)), y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < dw; x++) {
      const fx = Math.max(0, Math.min(sw - 1, (x + 0.5) * xr - 0.5)), x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), wx = fx - x0;
      const top = src[y0 * sw + x0]! * (1 - wx) + src[y0 * sw + x1]! * wx, bot = src[y1 * sw + x0]! * (1 - wx) + src[y1 * sw + x1]! * wx;
      out[y * dw + x] = Math.round(top * (1 - wy) + bot * wy);
    }
  }
  return out;
}

export interface Refine { cutoff: number; softness: number; shift: number }
export const DEFAULT_REFINE: Refine = { cutoff: 0.5, softness: 0.3, shift: 0 };
/** Turns the raw model mask into the final one. `cutoff` (0..1): where subject becomes background. `softness` (0..1): how wide the fade is. `shift` (px, negative shrinks, positive grows). */
export function refineAlpha(a: Uint8ClampedArray, w: number, h: number, r: Refine): Uint8ClampedArray {
  const half = Math.max(0.01, r.softness) / 2, lo = (r.cutoff - half) * 255, hi = (r.cutoff + half) * 255, out = new Uint8ClampedArray(a.length);
  for (let i = 0; i < a.length; i++) { const t = Math.max(0, Math.min(1, (a[i]! - lo) / (hi - lo))); out[i] = Math.round(t * t * (3 - 2 * t) * 255); }
  const s = Math.round(r.shift); return s === 0 ? out : morph(out, w, h, Math.abs(s), s > 0);
}
/** Grow (max filter) or shrink (min filter) by `radius` pixels, separable. */
function morph(a: Uint8ClampedArray, w: number, h: number, radius: number, grow: boolean): Uint8ClampedArray {
  const tmp = new Uint8ClampedArray(a.length), out = new Uint8ClampedArray(a.length), pick = grow ? Math.max : Math.min;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = grow ? 0 : 255; for (let k = -radius; k <= radius; k++) { const xx = x + k; if (xx >= 0 && xx < w) v = pick(v, a[y * w + xx]!); else if (!grow) v = 0; } tmp[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = grow ? 0 : 255; for (let k = -radius; k <= radius; k++) { const yy = y + k; if (yy >= 0 && yy < h) v = pick(v, tmp[yy * w + x]!); else if (!grow) v = 0; } out[y * w + x] = v; }
  return out;
}

/** Final alpha = refined model mask plus the person's brush corrections, clamped. */
export function mergeAlpha(base: Uint8ClampedArray, paint: Int16Array | null): Uint8ClampedArray {
  if (!paint) return base.slice();
  const out = new Uint8ClampedArray(base.length); for (let i = 0; i < base.length; i++) out[i] = Math.max(0, Math.min(255, base[i]! + paint[i]!)); return out;
}

/** Bounding box of pixels at or above `min` alpha, or null if empty. */
export function subjectBounds(a: Uint8ClampedArray, w: number, h: number, min = 16): { x: number; y: number; w: number; h: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x]! >= min) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Largest size (long side) the editing canvas uses. Export can still use the full-resolution picture. */
export const WORK_MAX = 2000;
export function workSize(w: number, h: number, max = WORK_MAX): { w: number; h: number; k: number } {
  const k = Math.min(1, max / Math.max(w, h)); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), k };
}

/** Brush corrections: +255 restores a pixel, -255 erases it. Every stroke can be undone and redone, storing only the pixels it touched. */
export class PaintLayer {
  readonly data: Int16Array;
  private touched: Uint8Array;
  private stroke: { idx: number[]; before: number[] } | null = null;
  private undoStack: { idx: Int32Array; before: Int16Array; after: Int16Array }[] = [];
  private redoStack: { idx: Int32Array; before: Int16Array; after: Int16Array }[] = [];
  constructor(readonly w: number, readonly h: number, private limit = 40) { this.data = new Int16Array(w * h); this.touched = new Uint8Array(w * h); }
  get canUndo() { return this.undoStack.length > 0; } get canRedo() { return this.redoStack.length > 0; }
  get dirty() { return this.undoStack.length > 0 || this.data.some((v) => v !== 0); }
  begin() { this.stroke = { idx: [], before: [] }; }
  /** One round dab centred on (cx, cy). `hardness` 0..1: 1 is a hard edge, 0 fades from the centre. */
  dab(cx: number, cy: number, radius: number, hardness: number, mode: "erase" | "restore") {
    if (!this.stroke) this.begin();
    const st = this.stroke!, r = Math.max(0.5, radius), x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(this.w - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    const sign = mode === "restore" ? 1 : -1, inner = r * Math.max(0, Math.min(1, hardness));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (d > r) continue;
      const wgt = d <= inner || r === inner ? 1 : 1 - (d - inner) / (r - inner), i = y * this.w + x;
      if (!this.touched[i]) { this.touched[i] = 1; st.idx.push(i); st.before.push(this.data[i]!); }
      this.data[i] = Math.max(-255, Math.min(255, this.data[i]! + sign * Math.round(255 * wgt)));
    }
  }
  /** Joins two points with dabs spaced at a quarter of the radius so a fast drag stays solid. */
  line(ax: number, ay: number, bx: number, by: number, radius: number, hardness: number, mode: "erase" | "restore") {
    const step = Math.max(1, radius / 4), n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let i = 0; i <= n; i++) this.dab(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, radius, hardness, mode);
  }
  end() {
    const st = this.stroke; this.stroke = null; if (!st || !st.idx.length) return;
    const idx = Int32Array.from(st.idx), before = Int16Array.from(st.before), after = new Int16Array(idx.length);
    for (let k = 0; k < idx.length; k++) { after[k] = this.data[idx[k]!]!; this.touched[idx[k]!] = 0; }
    this.undoStack.push({ idx, before, after }); if (this.undoStack.length > this.limit) this.undoStack.shift(); this.redoStack = [];
  }
  undo() { const s = this.undoStack.pop(); if (!s) return false; for (let k = 0; k < s.idx.length; k++) this.data[s.idx[k]!] = s.before[k]!; this.redoStack.push(s); return true; }
  redo() { const s = this.redoStack.pop(); if (!s) return false; for (let k = 0; k < s.idx.length; k++) this.data[s.idx[k]!] = s.after[k]!; this.undoStack.push(s); return true; }
  clear() { this.data.fill(0); this.undoStack = []; this.redoStack = []; this.stroke = null; }
}

/** Gradient presets for the background picker. */
export const GRADIENTS: { id: string; name: string; stops: [string, string]; angle: number }[] = [
  { id: "sunset", name: "Sunset", stops: ["#ff9a8b", "#ff6a88"], angle: 135 },
  { id: "ocean", name: "Ocean", stops: ["#2bc0e4", "#1f4fd8"], angle: 160 },
  { id: "mint", name: "Mint", stops: ["#c9f2c7", "#7ed6a8"], angle: 150 },
  { id: "dusk", name: "Dusk", stops: ["#7b5cff", "#2b1b6b"], angle: 160 },
  { id: "sand", name: "Sand", stops: ["#f5ebe0", "#d9c3a5"], angle: 160 },
  { id: "night", name: "Night", stops: ["#2c3e50", "#0b1220"], angle: 180 },
];
export const SWATCHES = ["#ffffff", "#000000", "#f4f1ec", "#e8590c", "#d6334a", "#2f54ff", "#2f9e6b", "#f5c518"];

/** Output size for an export: scale down so the long side is at most `max` (0 means keep the original). Never scales up. */
export function exportSize(w: number, h: number, max: number): { w: number; h: number } {
  if (!max || Math.max(w, h) <= max) return { w, h }; const k = max / Math.max(w, h); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
export const stemOf = (name: string) => name.replace(/\.[^./\\]+$/, "") || "image";
