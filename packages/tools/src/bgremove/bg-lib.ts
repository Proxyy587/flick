/** Pure maths for the background remover: model input and output, mask clean-up, a paintable correction layer with undo. No DOM, tested in Node. */

/* ---- true colours along a soft edge ----
   A half-transparent hair still shows the old background. Blur-fusion (Forte, "Approximate Fast Foreground Colour Estimation", 2021) works out what the subject and the background look like near each pixel, then takes the background's share out. */
function boxBlur(a: Float32Array, w: number, h: number, r: number): Float32Array {
  const t = new Float32Array(a.length), o = new Float32Array(a.length), n = 2 * r + 1, at = (v: number, m: number) => (v < 0 ? 0 : v >= m ? m - 1 : v);
  for (let y = 0; y < h; y++) { const q = y * w; let s = 0; for (let k = -r; k <= r; k++) s += a[q + at(k, w)]!; for (let x = 0; x < w; x++) { t[q + x] = s / n; s += a[q + at(x + r + 1, w)]! - a[q + at(x - r, w)]!; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let k = -r; k <= r; k++) s += t[at(k, h) * w + x]!; for (let y = 0; y < h; y++) { o[y * w + x] = s / n; s += t[at(y + r + 1, h) * w + x]! - t[at(y - r, h) * w + x]!; } }
  return o;
}
/** Smooth maps of the subject's and the background's colours, as opaque RGBA. Meant for a small copy of the picture. */
export function colourMaps(rgba: Uint8ClampedArray, alpha: Uint8ClampedArray, w: number, h: number): { fg: Uint8ClampedArray<ArrayBuffer>; bg: Uint8ClampedArray<ArrayBuffer> } {
  const n = w * h, fg = new Uint8ClampedArray(n * 4).fill(255), bg = new Uint8ClampedArray(n * 4).fill(255), al = Float32Array.from(alpha, (v) => v / 255), inv = al.map((v) => 1 - v), radii = [Math.max(2, Math.round(Math.max(w, h) * 0.07)), Math.max(1, Math.round(Math.max(w, h) * 0.005))];
  const wa = radii.map((r) => boxBlur(al, w, h, r)), wi = radii.map((r) => boxBlur(inv, w, h, r));
  for (let c = 0; c < 3; c++) {
    const img = new Float32Array(n); for (let i = 0; i < n; i++) img[i] = rgba[i * 4 + c]!; let F = img, B = img;
    radii.forEach((r, p) => {
      const f = boxBlur(F.map((v, i) => v * al[i]!), w, h, r), b = boxBlur(B.map((v, i) => v * inv[i]!), w, h, r), nf = new Float32Array(n), nb = new Float32Array(n), last = p === radii.length - 1;
      for (let i = 0; i < n; i++) { const x = wa[p]![i]! > 1e-3 ? f[i]! / wa[p]![i]! : F[i]!, y = wi[p]![i]! > 1e-3 ? b[i]! / wi[p]![i]! : B[i]!; nb[i] = y; nf[i] = last ? x : Math.max(0, Math.min(255, x + al[i]! * (img[i]! - al[i]! * x - inv[i]! * y))); }
      F = nf; B = nb;
    });
    for (let i = 0; i < n; i++) { fg[i * 4 + c] = F[i]!; bg[i * 4 + c] = B[i]!; }
  }
  return { fg, bg };
}
/** Replaces the colour of half-transparent pixels in place. Solid and empty pixels are not touched. `mask`, `fg` and `bg` are RGBA of the same size as `rgba`; the mask is in the alpha channel. */
export function cleanEdges(rgba: Uint8ClampedArray, mask: Uint8ClampedArray, fg: Uint8ClampedArray, bg: Uint8ClampedArray) {
  for (let i = 0; i < rgba.length; i += 4) { const a = mask[i + 3]!; if (a === 0 || a === 255) continue; const k = a / 255; for (let c = 0; c < 3; c++) { const f = fg[i + c]!; rgba[i + c] = f + k * (rgba[i + c]! - k * f - (1 - k) * bg[i + c]!); } }
}

/** What people choose. Auto picks one of the models below for the device. */
export type BgMode = "auto" | "small" | "lite" | "full";
export const BG_MODES: { id: BgMode; name: string; blurb: string }[] = [
  { id: "auto", name: "Auto", blurb: "Picks the best one your device can run well." },
  { id: "small", name: "Quick", blurb: "42 MB. The quickest to get. Rougher edges around hair." },
  { id: "lite", name: "Better edges", blurb: "94 MB, downloaded once. Good edges on any computer." },
  { id: "full", name: "Finest edges", blurb: "451 MB, downloaded once. The most detail. Best with a graphics card." },
];
export const isMode = (v: unknown): v is BgMode => BG_MODES.some((m) => m.id === v);

/** `urls` starting with "/" are served from this site. The BiRefNet weights (MIT) are too big for that and come from Hugging Face, pinned to one revision and checked by SHA-256. */
export interface BgModel { id: "full" | "lite" | "compact"; name: string; urls: string[]; bytes: number; sha256: string; size: number; kind: "birefnet" | "u2net" }
const HF = "https://huggingface.co";
export const FULL: BgModel = { id: "full", name: "Finest edges", size: 512, kind: "birefnet", bytes: 473_435_223, sha256: "6ea208a51de23aab41f42489e5764d1c9d70896fbef5f0a0666404dcd3c3b3d8", urls: [`${HF}/naddy24/birefnet-512-webgpu/resolve/ca02a86c094927479e2be583abe87f8ea73fcfda/onnx/model_fp16.onnx`] };
export const LITE: BgModel = { id: "lite", name: "Better edges", size: 512, kind: "birefnet", bytes: 98_484_532, sha256: "eff9216bb2f9d3f023d9c2b7196845a7485739ab1f231593633e4d2344ffc516", urls: [`${HF}/studioludens/birefnet-lite-512/resolve/4a3c40c36c94093cc1e724d9ea428b8fa4b57dc7/onnx/model_fp16.onnx`] };
/** The small model that ships with the site. It is what phones can hold in memory, and the last resort when nothing else can be downloaded or started. */
export const COMPACT: BgModel = { id: "compact", name: "Quick", size: 320, kind: "u2net", bytes: 44_173_029, sha256: "75da6c8d2f8096ec743d071951be73b4a8bc7b3e51d9a6625d63644f90ffeedb", urls: ["/bg/models/silueta.onnx.0", "/bg/models/silueta.onnx.1"] };

export interface Choice { model: BgModel; provider: "webgpu" | "wasm" }
/** What the page found out about the device. `gpu` is null when there is no usable one. */
export interface Device { gpu: { f16: boolean; fallback: boolean; maxBuffer: number; maxBinding: number } | null; memoryGB?: number; phone: boolean; slowNet: boolean }
/** Models to try, best first. The limits for the large model follow BG0 (Apache-2.0, github.com/opencoredev/bg0): they decide what to attempt, and a failure still falls through to the next one. */
export function chooseModels(mode: BgMode, d: Device): Choice[] {
  const small: Choice = { model: COMPACT, provider: "wasm" }; if (d.phone || mode === "small") return [small];   // BiRefNet needs over 1 GB and phones close the tab
  const low = !!d.memoryGB && d.memoryGB < 4, gpu = !!d.gpu && d.gpu.f16 && !d.gpu.fallback, big = gpu && !low && d.gpu!.maxBuffer >= 256 * 1024 ** 2 && d.gpu!.maxBinding >= 128 * 1024 ** 2;
  const out: Choice[] = [];
  if (mode === "full") out.push({ model: FULL, provider: gpu ? "webgpu" : "wasm" }); else if (mode === "auto" && big && !d.slowNet) out.push({ model: FULL, provider: "webgpu" });
  if (gpu) out.push({ model: LITE, provider: "webgpu" });
  out.push({ model: LITE, provider: "wasm" }, small); return out;
}

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
/** RGBA (size x size) to the model's NCHW float tensor, mean/std normalised. U²-Net also wants it scaled by the brightest channel value first; BiRefNet always by 255. */
export function toTensor(rgba: Uint8ClampedArray | Uint8Array, size: number, byMax = false): Float32Array {
  const n = size * size, out = new Float32Array(3 * n);
  let max = byMax ? 1 : 255; if (byMax) for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) if (rgba[i * 4 + c]! > max) max = rgba[i * 4 + c]!;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[i * 4 + c]! / max - MEAN[c]!) / STD[c]!;
  return out;
}

/** BiRefNet's raw scores to 0..255. Null when the numbers are broken, which some graphics drivers return without an error. */
export function scoresToAlpha(out: Float32Array, n: number): Uint8ClampedArray | null {
  if (out.length !== n) return null; const a = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) { const v = out[i]!; if (!Number.isFinite(v)) return null; a[i] = Math.round(255 / (1 + Math.exp(-v))); }
  return a;
}
export const hasSubject = (a: Uint8ClampedArray) => { let lo = 255, hi = 0; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; } return hi >= 13 && hi > lo; };

/** Where a second, closer look pays off: the subject with some room around it. Null when it already fills the picture. Rules follow BG0 (Apache-2.0). */
export function focusCrop(a: Uint8ClampedArray, mw: number, mh: number, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  const b = subjectBounds(a, mw, mh, 26); if (!b) return null;
  const kx = w / mw, ky = h / mh, pad = Math.ceil(Math.max(b.w * kx, b.h * ky) * 0.12);
  const x0 = Math.max(0, Math.floor(b.x * kx) - pad), y0 = Math.max(0, Math.floor(b.y * ky) - pad), x1 = Math.min(w, Math.ceil((b.x + b.w) * kx) + pad), y1 = Math.min(h, Math.ceil((b.y + b.h) * ky) + pad), cw = x1 - x0, ch = y1 - y0, part = (cw * ch) / (w * h);
  if (cw < 32 || ch < 32 || part >= 0.85) return null;
  if (part >= 0.8) { let on = 0; for (const v of a) if (v >= 26) on++; if ((on * kx * ky) / (cw * ch) < 0.4) return null; }   // thin things such as glasses lose edges when there is little zoom to gain
  return { x: x0, y: y0, w: cw, h: ch };
}
/** Puts the closer look back into the whole mask. */
export function pasteAlpha(base: Uint8ClampedArray, w: number, part: Uint8ClampedArray, r: { x: number; y: number; w: number; h: number }) { for (let y = 0; y < r.h; y++) base.set(part.subarray(y * r.w, (y + 1) * r.w), (r.y + y) * w + r.x); }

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
/** Leaves the model's mask exactly as it is: hair and fur are the half-transparent parts. */
export const DEFAULT_REFINE: Refine = { cutoff: 0.5, softness: 1, shift: 0 };
/** The small model leaves a haze around the subject, so its mask is tightened once before anything else. */
export const COMPACT_REFINE: Refine = { cutoff: 0.5, softness: 0.3, shift: 0 };
/** Turns the raw model mask into the final one. `cutoff` (0..1): where subject becomes background. `softness` (0..1): how wide the fade is. `shift` (px, negative shrinks, positive grows). */
export function refineAlpha(a: Uint8ClampedArray, w: number, h: number, r: Refine): Uint8ClampedArray {
  const half = Math.max(0.01, r.softness) / 2, lo = (r.cutoff - half) * 255, hi = (r.cutoff + half) * 255, out = new Uint8ClampedArray(a.length);
  for (let i = 0; i < a.length; i++) { const t = Math.max(0, Math.min(1, (a[i]! - lo) / (hi - lo))); const s = t * t * (3 - 2 * t); out[i] = Math.round((s + (t - s) * r.softness) * 255); }
  const s = Math.round(r.shift); return s === 0 ? out : morph(out, w, h, Math.abs(s), s > 0);
}
/** Grow (max filter) or shrink (min filter) by `radius` pixels, separable. */
function morph(a: Uint8ClampedArray, w: number, h: number, radius: number, grow: boolean): Uint8ClampedArray {
  const tmp = new Uint8ClampedArray(a.length), out = new Uint8ClampedArray(a.length), pick = grow ? Math.max : Math.min;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = grow ? 0 : 255; for (let k = -radius; k <= radius; k++) { const xx = x + k; if (xx >= 0 && xx < w) v = pick(v, a[y * w + xx]!);} tmp[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = grow ? 0 : 255; for (let k = -radius; k <= radius; k++) { const yy = y + k; if (yy >= 0 && yy < h) v = pick(v, tmp[yy * w + x]!); } out[y * w + x] = v; }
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
