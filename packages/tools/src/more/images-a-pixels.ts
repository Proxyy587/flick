/** Pure pixel and layout maths for the images-a batch. No DOM: everything works on RGBA byte arrays. */
import { ToolError } from "@flick/core";
import { MAX_PIXELS } from "../image-math";

export type Rgba = Uint8ClampedArray;
export type Rect = { x: number; y: number; w: number; h: number };
export type RGB = [number, number, number];

export const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
const clampN = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function parseColor(s: string): RGB {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s.trim());
  if (!m) throw new ToolError(`"${s.trim()}" is not a colour. Use a HEX value such as #ff8800.`);
  let h = m[1]!;
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export const rgbHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.round(clampN(v, 0, 255)).toString(16).padStart(2, "0")).join("");

function lut(d: Rgba, fn: (v: number) => number) {
  const t = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) t[i] = fn(i);
  for (let i = 0; i < d.length; i += 4) { d[i] = t[d[i]!]!; d[i + 1] = t[d[i + 1]!]!; d[i + 2] = t[d[i + 2]!]!; }
}

// ---- simple per-pixel looks -------------------------------------------------
export function grayscale(d: Rgba) {
  for (let i = 0; i < d.length; i += 4) { const y = lum(d[i]!, d[i + 1]!, d[i + 2]!); d[i] = d[i + 1] = d[i + 2] = y; }
}
export function sepia(d: Rgba) {
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
    d[i] = 0.393 * r + 0.769 * g + 0.189 * b; d[i + 1] = 0.349 * r + 0.686 * g + 0.168 * b; d[i + 2] = 0.272 * r + 0.534 * g + 0.131 * b;
  }
}
export const invert = (d: Rgba) => lut(d, (v) => 255 - v);
export const solarize = (d: Rgba, cutoff = 128) => lut(d, (v) => (v >= cutoff ? 255 - v : v));
export function posterize(d: Rgba, levels: number) {
  const n = clampN(Math.round(levels), 2, 64) - 1;
  lut(d, (v) => Math.round(Math.round((v / 255) * n) * (255 / n)));
}
export function threshold(d: Rgba, cutoff = 128) {
  for (let i = 0; i < d.length; i += 4) { const v = lum(d[i]!, d[i + 1]!, d[i + 2]!) >= cutoff ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; }
}
/** gamma > 1 brightens midtones, < 1 darkens them. */
export function gamma(d: Rgba, g: number) {
  if (!(g > 0)) throw new ToolError("Gamma must be above zero.");
  lut(d, (v) => 255 * (v / 255) ** (1 / g));
}
export function duotone(d: Rgba, dark: RGB, light: RGB) {
  for (let i = 0; i < d.length; i += 4) {
    const t = lum(d[i]!, d[i + 1]!, d[i + 2]!) / 255;
    d[i] = dark[0] + (light[0] - dark[0]) * t; d[i + 1] = dark[1] + (light[1] - dark[1]) * t; d[i + 2] = dark[2] + (light[2] - dark[2]) * t;
  }
}
/** Tint: shadows go to black, highlights to white, the middle takes the colour. strength 0..1 mixes with the original. */
export function colorize(d: Rgba, c: RGB, strength = 1) {
  const s = clampN(strength, 0, 1);
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!, l = lum(r, g, b) / 255;
    const t: RGB = l < 0.5 ? [c[0] * l * 2, c[1] * l * 2, c[2] * l * 2] : [c[0] + (255 - c[0]) * (l - 0.5) * 2, c[1] + (255 - c[1]) * (l - 0.5) * 2, c[2] + (255 - c[2]) * (l - 0.5) * 2];
    d[i] = r + (t[0] - r) * s; d[i + 1] = g + (t[1] - g) * s; d[i + 2] = b + (t[2] - b) * s;
  }
}
export function hueShift(d: Rgba, degrees: number) {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const m = [
    .213 + c * .787 - s * .213, .715 - c * .715 - s * .715, .072 - c * .072 + s * .928,
    .213 - c * .213 + s * .143, .715 + c * .285 + s * .140, .072 - c * .072 - s * .283,
    .213 - c * .213 - s * .787, .715 - c * .715 + s * .715, .072 + c * .928 + s * .072,
  ] as [number, number, number, number, number, number, number, number, number];
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
    d[i] = m[0] * r + m[1] * g + m[2] * b; d[i + 1] = m[3] * r + m[4] * g + m[5] * b; d[i + 2] = m[6] * r + m[7] * g + m[8] * b;
  }
}
export interface Adjust { brightness?: number; contrast?: number; saturation?: number; exposure?: number }
/** brightness/contrast/saturation are -100..100, exposure is in stops (-3..3). */
export function adjust(d: Rgba, a: Adjust) {
  const ex = 2 ** (a.exposure ?? 0), br = (a.brightness ?? 0) * 2.55, c = clampN((a.contrast ?? 0) * 2.55, -255, 254);
  const cf = (259 * (c + 255)) / (255 * (259 - c)), sat = 1 + (a.saturation ?? 0) / 100;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i]! * ex + br, g = d[i + 1]! * ex + br, b = d[i + 2]! * ex + br;
    r = cf * (r - 128) + 128; g = cf * (g - 128) + 128; b = cf * (b - 128) + 128;
    const y = lum(r, g, b);
    d[i] = y + (r - y) * sat; d[i + 1] = y + (g - y) * sat; d[i + 2] = y + (b - y) * sat;
  }
}
export function vignette(d: Rgba, w: number, h: number, strength = 0.5) {
  const cx = (w - 1) / 2, cy = (h - 1) / 2, max = Math.hypot(cx, cy) || 1, s = clampN(strength, 0, 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = clampN((Math.hypot(x - cx, y - cy) / max - 0.35) / 0.65, 0, 1), f = 1 - s * t * t, i = (y * w + x) * 4;
    d[i] = d[i]! * f; d[i + 1] = d[i + 1]! * f; d[i + 2] = d[i + 2]! * f;
  }
}
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Monochrome grain; amount 0..100. Same seed gives the same grain. */
export function grain(d: Rgba, amount: number, seed = 1) {
  const rnd = mulberry32(seed), k = (clampN(amount, 0, 100) / 100) * 120;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() + rnd() - 1) * k;
    d[i] = d[i]! + n; d[i + 1] = d[i + 1]! + n; d[i + 2] = d[i + 2]! + n;
  }
}

// ---- kernels ---------------------------------------------------------------
export function convolve3(d: Rgba, w: number, h: number, k: number[], div = 1, bias = 0) {
  const src = d.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        s += src[(clampN(y + j, 0, h - 1) * w + clampN(x + i, 0, w - 1)) * 4 + c]! * k[(j + 1) * 3 + i + 1]!;
      }
      d[o + c] = s / div + bias;
    }
  }
}
export function sharpen(d: Rgba, w: number, h: number, amount = 1) {
  const a = Math.max(0, amount);
  convolve3(d, w, h, [0, -a, 0, -a, 1 + 4 * a, -a, 0, -a, 0]);
}
export function emboss(d: Rgba, w: number, h: number) {
  grayscale(d);
  convolve3(d, w, h, [-2, -1, 0, -1, 0, 1, 0, 1, 2], 1, 128);
}
/** Sobel outlines, bright on black. gain scales the response. */
export function edges(d: Rgba, w: number, h: number, gain = 1) {
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = lum(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!);
  const at = (x: number, y: number) => g[clampN(y, 0, h - 1) * w + clampN(x, 0, w - 1)]!;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = -at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1) + at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1);
    const gy = -at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1) + at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1);
    const v = Math.min(255, Math.hypot(gx, gy) * gain), o = (y * w + x) * 4;
    d[o] = d[o + 1] = d[o + 2] = v;
  }
}
function blurAxis(src: Float32Array, dst: Float32Array, w: number, h: number, r: number, horiz: boolean) {
  const len = horiz ? w : h, lines = horiz ? h : w, stride = horiz ? 4 : 4 * w, lineStride = horiz ? 4 * w : 4, win = 2 * r + 1;
  for (let line = 0; line < lines; line++) for (let c = 0; c < 4; c++) {
    const base = line * lineStride + c;
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[base + clampN(k, 0, len - 1) * stride]!;
    for (let i = 0; i < len; i++) {
      dst[base + i * stride] = sum / win;
      sum += src[base + clampN(i + r + 1, 0, len - 1) * stride]! - src[base + clampN(i - r, 0, len - 1) * stride]!;
    }
  }
}
/** Repeated box blur (close to a Gaussian). radius in pixels. */
export function boxBlur(d: Rgba, w: number, h: number, radius: number, passes = 3) {
  const r = Math.min(Math.round(radius), Math.max(w, h));
  if (r < 1) return;
  let a = Float32Array.from(d), b = new Float32Array(a.length);
  // blur colour weighted by opacity, so invisible pixels do not leave dark halos around the edges of cut-outs
  for (let i = 0; i < a.length; i += 4) { const al = a[i + 3]! / 255; a[i] = a[i]! * al; a[i + 1] = a[i + 1]! * al; a[i + 2] = a[i + 2]! * al; }
  for (let p = 0; p < passes; p++) { blurAxis(a, b, w, h, r, true); blurAxis(b, a, w, h, r, false); }
  for (let i = 0; i < d.length; i += 4) { const al = a[i + 3]!, k = al > 0 ? 255 / al : 0; d[i] = a[i]! * k; d[i + 1] = a[i + 1]! * k; d[i + 2] = a[i + 2]! * k; d[i + 3] = al; }
}
export function sketch(d: Rgba, w: number, h: number, radius = 6) {
  grayscale(d);
  const inv = d.slice();
  invert(inv);
  boxBlur(inv, w, h, radius);
  for (let i = 0; i < d.length; i += 4) {
    const bl = inv[i]!, v = bl >= 255 ? 255 : Math.min(255, (d[i]! * 255) / (255 - bl));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
}
/** Dot screen: each cell becomes a round dot whose size follows the cell's darkness. */
export function halftone(d: Rgba, w: number, h: number, size = 8, color = false) {
  const s = Math.max(2, Math.round(size)), out = new Uint8ClampedArray(d.length).fill(255);
  for (let i = 3; i < d.length; i += 4) out[i] = d[i]!; // dots keep the picture's transparency
  for (let cy = 0; cy < h; cy += s) for (let cx = 0; cx < w; cx += s) {
    const x1 = Math.min(w, cx + s), y1 = Math.min(h, cy + s);
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = cy; y < y1; y++) for (let x = cx; x < x1; x++) { const i = (y * w + x) * 4, al = d[i + 3]! / 255, white = 255 * (1 - al); r += d[i]! * al + white; g += d[i + 1]! * al + white; b += d[i + 2]! * al + white; n++; }
    r /= n; g /= n; b /= n;
    const dark = 1 - lum(r, g, b) / 255, rad = s * 0.7072 * Math.sqrt(dark), mx = cx + s / 2 - 0.5, my = cy + s / 2 - 0.5;
    const ink: RGB = color ? [r * 0.85, g * 0.85, b * 0.85] : [0, 0, 0];
    for (let y = cy; y < y1; y++) for (let x = cx; x < x1; x++) {
      if (Math.hypot(x - mx, y - my) <= rad) { const o = (y * w + x) * 4; out[o] = ink[0]; out[o + 1] = ink[1]; out[o + 2] = ink[2]; }
    }
  }
  d.set(out);
}

// ---- regions ---------------------------------------------------------------
export function extractRect(d: Rgba, w: number, r: Rect): Rgba {
  const o = new Uint8ClampedArray(r.w * r.h * 4);
  for (let y = 0; y < r.h; y++) o.set(d.subarray(((r.y + y) * w + r.x) * 4, ((r.y + y) * w + r.x + r.w) * 4), y * r.w * 4);
  return o;
}
export function putRect(d: Rgba, w: number, r: Rect, src: Rgba) {
  for (let y = 0; y < r.h; y++) d.set(src.subarray(y * r.w * 4, (y + 1) * r.w * 4), ((r.y + y) * w + r.x) * 4);
}
export function blurRegion(d: Rgba, w: number, r: Rect, radius: number) {
  const sub = extractRect(d, w, r);
  boxBlur(sub, r.w, r.h, radius);
  putRect(d, w, r, sub);
}
/** Average colour blocks. With a rect, only that part of the image is pixelated. */
export function pixelate(d: Rgba, w: number, h: number, block: number, rect?: Rect) {
  const bs = Math.max(1, Math.round(block)), r = rect ?? { x: 0, y: 0, w, h };
  for (let by = r.y; by < r.y + r.h; by += bs) for (let bx = r.x; bx < r.x + r.w; bx += bs) {
    const x1 = Math.min(r.x + r.w, bx + bs), y1 = Math.min(r.y + r.h, by + bs), a = [0, 0, 0, 0];
    for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) { const i = (y * w + x) * 4, al = d[i + 3]!; for (let c = 0; c < 3; c++) a[c]! += d[i + c]! * al; a[3]! += al; }
    const n = (x1 - bx) * (y1 - by), solid = a[3]! || 1;
    for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) { const i = (y * w + x) * 4; for (let c = 0; c < 3; c++) d[i + c] = a[c]! / solid; d[i + 3] = a[3]! / n; }
  }
  void h;
}
export function redact(d: Rgba, w: number, r: Rect, color: RGB = [0, 0, 0]) {
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { const i = (y * w + x) * 4; d[i] = color[0]; d[i + 1] = color[1]; d[i + 2] = color[2]; d[i + 3] = 255; }
}
/**
 * One region per line: "x, y, width, height". Each number is pixels, or a percent of the image with a % sign.
 * Blank text means the whole image when `wholeIfEmpty` is set.
 */
export function parseRegions(text: string, w: number, h: number, wholeIfEmpty = false): Rect[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  if (!lines.length) {
    if (wholeIfEmpty) return [{ x: 0, y: 0, w, h }];
    throw new ToolError("Add at least one region, for example: 10%, 10%, 50%, 20%");
  }
  return lines.map((line) => {
    const parts = line.split(/[\s,;]+/).filter(Boolean);
    if (parts.length !== 4) throw new ToolError(`"${line}" needs four numbers: left, top, width, height.`);
    const v = parts.map((p, i) => {
      const m = /^(-?\d+(?:\.\d+)?)(%?)$/.exec(p);
      if (!m) throw new ToolError(`"${p}" is not a number or a percent (in "${line}").`);
      const n = Number(m[1]);
      return m[2] ? (n / 100) * (i % 2 === 0 ? w : h) : n;
    }) as [number, number, number, number];
    const x0 = clampN(Math.round(v[0]), 0, w), y0 = clampN(Math.round(v[1]), 0, h);
    const x1 = clampN(Math.round(v[0] + v[2]), 0, w), y1 = clampN(Math.round(v[1] + v[3]), 0, h);
    if (x1 <= x0 || y1 <= y0) throw new ToolError(`The region "${line}" is empty or outside the image (${w} × ${h}).`);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  });
}

// ---- colour blindness ------------------------------------------------------
export const CB_TYPES = {
  protanopia: { label: "Protanopia (no red cones)", m: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998] },
  deuteranopia: { label: "Deuteranopia (no green cones)", m: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881] },
  tritanopia: { label: "Tritanopia (no blue cones)", m: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039] },
  achromatopsia: { label: "Achromatopsia (no colour)", m: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722] },
} as const;
export type CbType = keyof typeof CB_TYPES;
const toLin = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const toSrgb = (l: number) => { const v = clampN(l, 0, 1); return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); };
export function simulateColorBlind(d: Rgba, type: CbType) {
  const m = CB_TYPES[type].m;
  for (let i = 0; i < d.length; i += 4) {
    const r = toLin[d[i]!]!, g = toLin[d[i + 1]!]!, b = toLin[d[i + 2]!]!;
    d[i] = toSrgb(m[0] * r + m[1] * g + m[2] * b); d[i + 1] = toSrgb(m[3] * r + m[4] * g + m[5] * b); d[i + 2] = toSrgb(m[6] * r + m[7] * g + m[8] * b);
  }
}
export function simulateHex(hex: string, type: CbType): string {
  const c = parseColor(hex), px = new Uint8ClampedArray([c[0], c[1], c[2], 255]);
  simulateColorBlind(px, type);
  return rgbHex(px[0]!, px[1]!, px[2]!);
}
/** Pulls HEX colours out of free text (commas, spaces, lines, CSS). */
export function hexesFromText(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) out.push(rgbHex(...parseColor(m[0])));
  return out;
}

// ---- compare ---------------------------------------------------------------
export function diffPixels(a: Rgba, b: Rgba, tolerance = 0): { out: Uint8ClampedArray; changed: number; percent: number } {
  if (a.length !== b.length) throw new ToolError("The two images must have the same pixel size to compare.");
  const out = new Uint8ClampedArray(a.length), n = a.length / 4;
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    const dv = Math.max(Math.abs(a[i]! - b[i]!), Math.abs(a[i + 1]! - b[i + 1]!), Math.abs(a[i + 2]! - b[i + 2]!), Math.abs(a[i + 3]! - b[i + 3]!));
    if (dv > tolerance) { changed++; out[i] = 255; out[i + 1] = 40; out[i + 2] = 70; out[i + 3] = 255; }
    else { const y = 255 - (255 - lum(a[i]!, a[i + 1]!, a[i + 2]!)) * 0.35; out[i] = out[i + 1] = out[i + 2] = y; out[i + 3] = 255; }
  }
  return { out, changed, percent: n ? (changed / n) * 100 : 0 };
}

// ---- film looks and the Image Effects table ---------------------------------
function tone(d: Rgba, r: number, g: number, b: number, add = 0) {
  for (let i = 0; i < d.length; i += 4) { d[i] = d[i]! * r + add; d[i + 1] = d[i + 1]! * g + add; d[i + 2] = d[i + 2]! * b + add; }
}
export const LOOKS = { noir: "Noir", warm: "Warm", matte: "Matte", fade: "Fade", cool: "Cool" } as const;
export type Look = keyof typeof LOOKS;
export function applyLook(d: Rgba, w: number, h: number, look: Look) {
  if (look === "noir") { grayscale(d); adjust(d, { contrast: 30 }); vignette(d, w, h, 0.45); }
  else if (look === "warm") { tone(d, 1.08, 1.0, 0.88, 4); adjust(d, { saturation: 8 }); }
  else if (look === "cool") { tone(d, 0.9, 1.0, 1.1); adjust(d, { saturation: 4 }); }
  else if (look === "matte") { lut(d, (v) => 32 + (v * (228 - 32)) / 255); adjust(d, { saturation: -12 }); }
  else if (look === "fade") { lut(d, (v) => 50 + (v * (235 - 50)) / 255); adjust(d, { saturation: -28, contrast: -8 }); }
  else throw new ToolError("Unknown look.");
}
/** Blend `d` toward `orig`: t = 1 keeps `d`, t = 0 restores the original. */
export function mixWith(d: Rgba, orig: Rgba, t: number) {
  const k = clampN(t, 0, 1);
  if (k >= 1) return;
  for (let i = 0; i < d.length; i++) d[i] = orig[i]! + (d[i]! - orig[i]!) * k;
}
export interface EffectParams { amount: number; c1: RGB; c2: RGB }
export const EFFECTS: Record<string, { label: string; apply: (d: Rgba, w: number, h: number, p: EffectParams) => void }> = {
  duotone: { label: "Duotone (two colours)", apply: (d, _w, _h, p) => duotone(d, p.c1, p.c2) },
  halftone: { label: "Halftone dots", apply: (d, w, h, p) => halftone(d, w, h, 4 + p.amount / 5) },
  sketch: { label: "Pencil sketch", apply: (d, w, h, p) => sketch(d, w, h, 2 + p.amount / 5) },
  emboss: { label: "Emboss", apply: (d, w, h) => emboss(d, w, h) },
  edges: { label: "Edge outlines", apply: (d, w, h, p) => edges(d, w, h, 1 + p.amount / 25) },
  posterize: { label: "Posterize", apply: (d, _w, _h, p) => posterize(d, Math.max(2, 10 - Math.round(p.amount / 12))) },
  pixelate: { label: "Pixelate", apply: (d, w, h, p) => pixelate(d, w, h, 2 + p.amount / 4) },
  threshold: { label: "Black and white threshold", apply: (d, _w, _h, p) => threshold(d, p.amount * 2.55) },
  solarize: { label: "Solarize", apply: (d, _w, _h, p) => solarize(d, 255 - p.amount * 2.55) },
  grayscale: { label: "Grayscale", apply: (d) => grayscale(d) },
  sepia: { label: "Sepia", apply: (d) => sepia(d) },
  invert: { label: "Invert", apply: (d) => invert(d) },
  vignette: { label: "Vignette", apply: (d, w, h, p) => vignette(d, w, h, p.amount / 100) },
  grain: { label: "Film grain", apply: (d, _w, _h, p) => grain(d, p.amount) },
  blur: { label: "Blur", apply: (d, w, h, p) => boxBlur(d, w, h, 1 + p.amount / 5) },
  sharpen: { label: "Sharpen", apply: (d, w, h, p) => sharpen(d, w, h, p.amount / 50) },
  colorize: { label: "Tint with colour 1", apply: (d, _w, _h, p) => colorize(d, p.c1, p.amount / 100) },
  hue: { label: "Hue shift", apply: (d, _w, _h, p) => hueShift(d, p.amount * 3.6) },
};

// ---- layouts ---------------------------------------------------------------
/** The longest canvas side browsers can draw. */
export const MAX_SIDE = 32767;
/** Splits w × h into rows × cols rectangles that cover the image exactly. */
export function splitGrid(w: number, h: number, rows: number, cols: number): Rect[] {
  if (!(rows >= 1 && cols >= 1) || rows * cols > 400) throw new ToolError("Choose between 1 and 400 tiles in total.");
  if (cols > w || rows > h) throw new ToolError(`This image is only ${w} × ${h}, too small for ${cols} × ${rows} tiles.`);
  const out: Rect[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = Math.round((c * w) / cols), x1 = Math.round(((c + 1) * w) / cols), y0 = Math.round((r * h) / rows), y1 = Math.round(((r + 1) * h) / rows);
    out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  }
  return out;
}
/** Joins images in a row or column, scaled to the smallest height (row) or width (column) so nothing is enlarged. */
export function combineLayout(sizes: { w: number; h: number }[], dir: "horizontal" | "vertical", gap: number, pad = 0): { W: number; H: number; items: Rect[] } {
  if (!sizes.length) throw new ToolError("Add at least one image.");
  const items: Rect[] = [];
  let W: number, H: number;
  if (dir === "horizontal") {
    const th = Math.min(...sizes.map((s) => s.h));
    let x = pad;
    for (const s of sizes) { const w = Math.max(1, Math.round((s.w * th) / s.h)); items.push({ x, y: pad, w, h: th }); x += w + gap; }
    W = x - gap + pad; H = th + pad * 2;
  } else {
    const tw = Math.min(...sizes.map((s) => s.w));
    let y = pad;
    for (const s of sizes) { const h = Math.max(1, Math.round((s.h * tw) / s.w)); items.push({ x: pad, y, w: tw, h }); y += h + gap; }
    W = tw + pad * 2; H = y - gap + pad;
  }
  if (W * H > MAX_PIXELS) throw new ToolError("The joined image would be larger than 100 megapixels. Use fewer or smaller images.");
  if (Math.max(W, H) > MAX_SIDE) throw new ToolError(`The joined image would be ${W} × ${H}. Browsers cannot draw a side longer than ${MAX_SIDE} px, so use fewer or smaller images.`);
  return { W, H, items };
}
export function gridCells(n: number, cols: number, cellW: number, cellH: number, gap: number, captionH: number): { W: number; H: number; cells: Rect[] } {
  const c = Math.max(1, Math.min(cols, n)), rows = Math.ceil(n / c), rowH = cellH + captionH, cells: Rect[] = [];
  for (let i = 0; i < n; i++) cells.push({ x: gap + (i % c) * (cellW + gap), y: gap + Math.floor(i / c) * (rowH + gap), w: cellW, h: cellH });
  return { W: gap + c * (cellW + gap), H: gap + rows * (rowH + gap), cells };
}
export function fitContain(sw: number, sh: number, bw: number, bh: number): Rect {
  const s = Math.min(bw / sw, bh / sh), w = Math.max(1, Math.round(sw * s)), h = Math.max(1, Math.round(sh * s));
  return { x: Math.round((bw - w) / 2), y: Math.round((bh - h) / 2), w, h };
}
/** Canvas size and image position for Screenshot Studio. */
export function studioLayout(w: number, h: number, pad: number, bar: number, ratio: string): { W: number; H: number; x: number; y: number } {
  let W = w + pad * 2, H = h + bar + pad * 2;
  if (ratio !== "auto") { const [a, b] = ratio.split(":").map(Number), t = a! / b!; if (W / H > t) H = W / t; else W = H * t; }
  W = Math.round(W); H = Math.round(H);
  if (W * H > MAX_PIXELS) throw new ToolError("That would be larger than 100 megapixels. Reduce the padding or scale.");
  return { W, H, x: Math.round((W - w) / 2), y: Math.round((H - h - bar) / 2 + bar) };
}
/** Where to draw watermark text. Positions are text centres. */
export function watermarkSpots(w: number, h: number, fontPx: number, layout: "center" | "corner" | "tiled", textWidth = 0): { x: number; y: number }[] {
  if (layout === "center") return [{ x: w / 2, y: h / 2 }];
  if (layout === "corner") return [{ x: w - fontPx * 3, y: h - fontPx * 1.2 }];
  const out: { x: number; y: number }[] = [], sx = Math.max(fontPx * 8, textWidth + fontPx * 2), sy = fontPx * 4;
  for (let y = sy / 2, row = 0; y < h + sy; y += sy, row++) for (let x = (row % 2) * (sx / 2); x < w + sx; x += sx) out.push({ x, y });
  return out;
}
