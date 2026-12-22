/** Pure pixel maths for the images-b batch. No DOM: everything here runs and is tested in Node. */
import { ToolError } from "@flick/core";
import { unzlibSync, zlibSync } from "fflate";

export interface Bitmap { w: number; h: number; data: Uint8ClampedArray }
export type RGBA = [number, number, number, number];

export const MAXPX = 100_000_000;

export function checkSize(w: number, h: number) {
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) throw new ToolError("The image size must be at least 1 × 1 pixels.");
  if (w * h > MAXPX) throw new ToolError("That would be larger than 100 megapixels. Pick a smaller size.");
}
export function makeBitmap(w: number, h: number, fill?: RGBA): Bitmap {
  w = Math.round(w); h = Math.round(h);
  checkSize(w, h);
  const data = new Uint8ClampedArray(w * h * 4);
  if (fill && fill[3] > 0) for (let i = 0; i < data.length; i += 4) { data[i] = fill[0]; data[i + 1] = fill[1]; data[i + 2] = fill[2]; data[i + 3] = fill[3]; }
  return { w, h, data };
}
export const cloneBitmap = (b: Bitmap): Bitmap => ({ w: b.w, h: b.h, data: new Uint8ClampedArray(b.data) });

const NAMED: Record<string, RGBA> = { white: [255, 255, 255, 255], black: [0, 0, 0, 255], red: [255, 0, 0, 255], green: [0, 128, 0, 255], blue: [0, 0, 255, 255], gray: [128, 128, 128, 255], grey: [128, 128, 128, 255], transparent: [0, 0, 0, 0], yellow: [255, 255, 0, 255], orange: [255, 165, 0, 255], purple: [128, 0, 128, 255], pink: [255, 192, 203, 255], cyan: [0, 255, 255, 255], magenta: [255, 0, 255, 255], navy: [0, 0, 128, 255], teal: [0, 128, 128, 255], brown: [165, 42, 42, 255], lime: [0, 255, 0, 255], silver: [192, 192, 192, 255], gold: [255, 215, 0, 255], maroon: [128, 0, 0, 255], olive: [128, 128, 0, 255] };
/** #rgb, #rgba, #rrggbb, #rrggbbaa or a few names. */
export function parseColor(s: string, fallback: RGBA = [255, 255, 255, 255]): RGBA {
  const t = String(s ?? "").trim().toLowerCase();
  if (NAMED[t]) return [...NAMED[t]!] as RGBA;
  const m = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(t);
  if (!m) return fallback;
  let h = m[1]!;
  if (h.length <= 4) h = [...h].map((c) => c + c).join("");
  const v = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return [v(0), v(2), v(4), h.length === 8 ? v(6) : 255];
}
export const colorHex = (c: RGBA | number[]) => "#" + [c[0]!, c[1]!, c[2]!].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
export const cssRgba = (c: RGBA) => `rgba(${c[0]},${c[1]},${c[2]},${+(c[3] / 255).toFixed(3)})`;

/* ------------------------------ geometry ------------------------------ */

export function flip(b: Bitmap, horizontal: boolean, vertical: boolean): Bitmap {
  if (!horizontal && !vertical) return b;
  const o = makeBitmap(b.w, b.h);
  for (let y = 0; y < b.h; y++) {
    const sy = vertical ? b.h - 1 - y : y;
    for (let x = 0; x < b.w; x++) {
      const sx = horizontal ? b.w - 1 - x : x, s = (sy * b.w + sx) * 4, d = (y * b.w + x) * 4;
      o.data[d] = b.data[s]!; o.data[d + 1] = b.data[s + 1]!; o.data[d + 2] = b.data[s + 2]!; o.data[d + 3] = b.data[s + 3]!;
    }
  }
  return o;
}
/** Clockwise rotation by a multiple of 90 degrees. */
export function rotate(b: Bitmap, deg: number): Bitmap {
  const a = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  if (a === 0) return b;
  const swap = a === 90 || a === 270, o = makeBitmap(swap ? b.h : b.w, swap ? b.w : b.h);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const [nx, ny] = a === 90 ? [b.h - 1 - y, x] : a === 180 ? [b.w - 1 - x, b.h - 1 - y] : [y, b.w - 1 - x];
    const s = (y * b.w + x) * 4, d = (ny! * o.w + nx!) * 4;
    o.data[d] = b.data[s]!; o.data[d + 1] = b.data[s + 1]!; o.data[d + 2] = b.data[s + 2]!; o.data[d + 3] = b.data[s + 3]!;
  }
  return o;
}
export function crop(b: Bitmap, x: number, y: number, w: number, h: number): Bitmap {
  if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > b.w || y + h > b.h) throw new ToolError(`That crop sticks out of the image, which is ${b.w} × ${b.h}.`);
  const o = makeBitmap(w, h);
  for (let r = 0; r < h; r++) o.data.set(b.data.subarray(((y + r) * b.w + x) * 4, ((y + r) * b.w + x + w) * 4), r * w * 4);
  return o;
}
/** Largest rectangle with the given ratio. Anchors: 0 = left/top, 0.5 = centre, 1 = right/bottom. */
export function ratioRect(w: number, h: number, rw: number, rh: number, anchorX = 0.5, anchorY = 0.5) {
  const t = rw / rh;
  let cw = w, ch = Math.round(w / t);
  if (ch > h) { ch = h; cw = Math.round(h * t); }
  cw = Math.max(1, Math.min(w, cw)); ch = Math.max(1, Math.min(h, ch));
  return { x: Math.floor((w - cw) * anchorX), y: Math.floor((h - ch) * anchorY), w: cw, h: ch };
}
export function parseRatio(s: string): [number, number] {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:x/]\s*(\d+(?:\.\d+)?)\s*$/.exec(s);
  if (!m || +m[1]! <= 0 || +m[2]! <= 0) throw new ToolError(`"${s}" is not a ratio. Use something like 16:9.`);
  return [+m[1]!, +m[2]!];
}
/** `anchor` picks the part to keep along whichever side is cut: left or top (0), middle, right or bottom (1). */
export function cropToRatio(b: Bitmap, ratio: string, anchor = 0.5): Bitmap {
  const [rw, rh] = parseRatio(ratio), r = ratioRect(b.w, b.h, rw, rh, anchor, anchor);
  return r.w === b.w && r.h === b.h ? b : crop(b, r.x, r.y, r.w, r.h);
}

function axisWeights(sn: number, dn: number): { i: number[]; w: number[] }[] {
  const r = sn / dn, out: { i: number[]; w: number[] }[] = [];
  for (let d = 0; d < dn; d++) {
    const i: number[] = [], w: number[] = [];
    if (r > 1) { // shrinking: area average
      const a = d * r, e = (d + 1) * r;
      for (let s = Math.floor(a); s < Math.min(sn, Math.ceil(e)); s++) { const ov = Math.min(e, s + 1) - Math.max(a, s); if (ov > 0) { i.push(s); w.push(ov / r); } }
    } else { // growing: bilinear
      const p = (d + 0.5) * r - 0.5, i0 = Math.floor(p), t = p - i0;
      const a = Math.min(sn - 1, Math.max(0, i0)), b2 = Math.min(sn - 1, Math.max(0, i0 + 1));
      if (a === b2 || t === 0) { i.push(a); w.push(1); } else { i.push(a, b2); w.push(1 - t, t); }
    }
    out.push({ i, w });
  }
  return out;
}
/** High quality resize: area averaging when shrinking, bilinear when growing. Works on premultiplied colour. */
export function resize(b: Bitmap, nw: number, nh: number): Bitmap {
  nw = Math.max(1, Math.round(nw)); nh = Math.max(1, Math.round(nh));
  if (nw === b.w && nh === b.h) return b;
  checkSize(nw, nh);
  const wx = axisWeights(b.w, nw), wy = axisWeights(b.h, nh);
  const tmp = new Float32Array(nw * b.h * 4);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < nw; x++) {
    let r = 0, g = 0, bl = 0, a = 0;
    const { i, w } = wx[x]!;
    for (let k = 0; k < i.length; k++) { const s = (y * b.w + i[k]!) * 4, al = b.data[s + 3]! * w[k]!; r += b.data[s]! * al; g += b.data[s + 1]! * al; bl += b.data[s + 2]! * al; a += al; }
    const d = (y * nw + x) * 4; tmp[d] = r; tmp[d + 1] = g; tmp[d + 2] = bl; tmp[d + 3] = a;
  }
  const o = makeBitmap(nw, nh);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    let r = 0, g = 0, bl = 0, a = 0;
    const { i, w } = wy[y]!;
    for (let k = 0; k < i.length; k++) { const s = (i[k]! * nw + x) * 4; r += tmp[s]! * w[k]!; g += tmp[s + 1]! * w[k]!; bl += tmp[s + 2]! * w[k]!; a += tmp[s + 3]! * w[k]!; }
    const d = (y * nw + x) * 4;
    if (a > 0) { o.data[d] = r / a; o.data[d + 1] = g / a; o.data[d + 2] = bl / a; o.data[d + 3] = a; }
  }
  return o;
}
export function fitWithin(b: Bitmap, maxW: number, maxH: number): Bitmap {
  const s = Math.min(maxW / b.w, maxH / b.h, 1);
  return s >= 1 ? b : resize(b, b.w * s, b.h * s);
}
/** Scale to cover w×h then crop (anchor top for screenshots). */
export function coverResize(b: Bitmap, w: number, h: number, anchorY = 0.5): Bitmap {
  const r = ratioRect(b.w, b.h, w, h, 0.5, anchorY), c = r.w === b.w && r.h === b.h ? b : crop(b, r.x, r.y, r.w, r.h);
  return resize(c, w, h);
}
/** Scale to fit inside w×h and centre on a transparent (or coloured) square canvas. */
export function containResize(b: Bitmap, w: number, h: number, bg: RGBA = [0, 0, 0, 0]): Bitmap {
  const s = Math.min(w / b.w, h / b.h), nw = Math.max(1, Math.round(b.w * s)), nh = Math.max(1, Math.round(b.h * s));
  const o = makeBitmap(w, h, bg);
  composite(o, resize(b, nw, nh), Math.floor((w - nw) / 2), Math.floor((h - nh) / 2));
  return o;
}

/* ------------------------------ compositing ------------------------------ */

/** Source-over, in place, clipped to dst. */
export function composite(dst: Bitmap, src: Bitmap, ox: number, oy: number) {
  ox = Math.round(ox); oy = Math.round(oy);
  for (let y = Math.max(0, -oy); y < Math.min(src.h, dst.h - oy); y++) for (let x = Math.max(0, -ox); x < Math.min(src.w, dst.w - ox); x++) {
    const s = (y * src.w + x) * 4, d = ((y + oy) * dst.w + x + ox) * 4;
    blendPixel(dst.data, d, src.data[s]!, src.data[s + 1]!, src.data[s + 2]!, src.data[s + 3]!);
  }
}
export function blendPixel(d: Uint8ClampedArray, i: number, r: number, g: number, b: number, a: number) {
  if (a <= 0) return;
  const da = d[i + 3]!;
  if (a >= 255 || da === 0) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a; return; }
  const sa = a / 255, dA = da / 255, oa = sa + dA * (1 - sa);
  d[i] = (r * sa + d[i]! * dA * (1 - sa)) / oa; d[i + 1] = (g * sa + d[i + 1]! * dA * (1 - sa)) / oa; d[i + 2] = (b * sa + d[i + 2]! * dA * (1 - sa)) / oa; d[i + 3] = oa * 255;
}
/** Put the image on a solid colour. */
export function flatten(b: Bitmap, bg: RGBA): Bitmap {
  const o = makeBitmap(b.w, b.h, [bg[0], bg[1], bg[2], 255]);
  composite(o, b, 0, 0);
  return o;
}
export const hasAlpha = (b: Bitmap) => { for (let i = 3; i < b.data.length; i += 4) if (b.data[i]! < 255) return true; return false; };

/* ------------------------------ shapes ------------------------------ */

/** Anti-aliased coverage (0..1) of a rounded rectangle at pixel centre (px,py). radii = [tl,tr,br,bl]. */
export function rrCoverage(px: number, py: number, x: number, y: number, w: number, h: number, radii: [number, number, number, number]): number {
  const cx = x + w / 2, cy = y + h / 2, left = px < cx, top = py < cy;
  const r = Math.min(top ? (left ? radii[0] : radii[1]) : (left ? radii[3] : radii[2]), w / 2, h / 2);
  const qx = Math.abs(px - cx) - (w / 2 - r), qy = Math.abs(py - cy) - (h / 2 - r);
  const sdf = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  return Math.min(1, Math.max(0, 0.5 - sdf));
}
export function fillShape(b: Bitmap, x0: number, y0: number, x1: number, y1: number, cov: (px: number, py: number) => number, color: RGBA | ((px: number, py: number) => RGBA)) {
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(b.h, Math.ceil(y1)); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(b.w, Math.ceil(x1)); x++) {
    const c = cov(x + 0.5, y + 0.5);
    if (c <= 0) continue;
    const col = typeof color === "function" ? color(x, y) : color;
    blendPixel(b.data, (y * b.w + x) * 4, col[0], col[1], col[2], col[3] * c);
  }
}
export function fillRRect(b: Bitmap, x: number, y: number, w: number, h: number, r: number | [number, number, number, number], color: RGBA | ((px: number, py: number) => RGBA)) {
  const rad: [number, number, number, number] = typeof r === "number" ? [r, r, r, r] : r;
  fillShape(b, x - 1, y - 1, x + w + 1, y + h + 1, (px, py) => rrCoverage(px, py, x, y, w, h, rad), color);
}
export function fillCircle(b: Bitmap, cx: number, cy: number, r: number, color: RGBA) {
  fillShape(b, cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1, (px, py) => Math.min(1, Math.max(0, r + 0.5 - Math.hypot(px - cx, py - cy))), color);
}
export function drawLine(b: Bitmap, x0: number, y0: number, x1: number, y1: number, thick: number, color: RGBA) {
  const t = thick / 2;
  fillShape(b, Math.min(x0, x1) - t - 1, Math.min(y0, y1) - t - 1, Math.max(x0, x1) + t + 1, Math.max(y0, y1) + t + 1, (px, py) => {
    // distance to the segment
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / l2));
    return Math.min(1, Math.max(0, t + 0.5 - Math.hypot(px - (x0 + dx * u), py - (y0 + dy * u))));
  }, color);
}
/** Multiply alpha by a rounded-rectangle mask. radius is in pixels. */
export function roundCorners(b: Bitmap, radius: number): Bitmap {
  const o = cloneBitmap(b), r = Math.max(0, Math.min(radius, Math.min(b.w, b.h) / 2));
  if (r <= 0) return o;
  const lim = Math.ceil(r) + 1;
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (x >= lim && x < b.w - lim) { if (y >= lim && y < b.h - lim) { x = b.w - lim - 1; continue; } }
    o.data[(y * b.w + x) * 4 + 3] = Math.round(b.data[(y * b.w + x) * 4 + 3]! * rrCoverage(x + 0.5, y + 0.5, 0, 0, b.w, b.h, [r, r, r, r]));
  }
  return o;
}
/** Centre square crop with a circular mask. size = output side, 0 keeps the natural size. */
export function circleCrop(b: Bitmap, size = 0): Bitmap {
  const s = Math.min(b.w, b.h), sq = crop(b, Math.floor((b.w - s) / 2), Math.floor((b.h - s) / 2), s, s), out = size > 0 ? resize(sq, size, size) : sq;
  return roundCorners(out, out.w / 2);
}

/** Soft drop shadow behind the opaque shape of `src`, drawn onto `dst` (stacked, slightly growing translucent layers). */
export function dropShadow(dst: Bitmap, x: number, y: number, w: number, h: number, radius: number, blur: number, offsetY: number, strength = 0.35) {
  const n = Math.max(1, Math.min(24, Math.round(blur)));
  for (let i = 0; i < n; i++) {
    const g = (i + 1) / n, grow = blur * (1 - g) * 1.0, a = strength * 255 * (1 / n) * 2.2 * g;
    fillRRect(dst, x - grow, y - grow + offsetY, w + grow * 2, h + grow * 2, radius + grow, [0, 0, 0, a]);
  }
}

export interface BorderOptions { border: number; borderColor: RGBA; padding: number; paddingColor: RGBA; shadow: number; radius: number; outerColor: RGBA }
/** Padding + border + optional rounded corners + shadow on a canvas colour. */
export function addBorderFrame(b: Bitmap, o: BorderOptions): Bitmap {
  const bd = Math.max(0, Math.round(o.border)), pd = Math.max(0, Math.round(o.padding)), sh = Math.max(0, Math.round(o.shadow));
  const innerW = b.w + (bd + pd) * 2, innerH = b.h + (bd + pd) * 2, m = sh > 0 ? Math.round(sh * 1.5) : 0;
  const W = innerW + m * 2, H = innerH + m * 2;
  checkSize(W, H);
  const out = makeBitmap(W, H, o.outerColor);
  if (sh > 0) dropShadow(out, m, m, innerW, innerH, o.radius, sh, sh / 3);
  if (bd > 0) fillRRect(out, m, m, innerW, innerH, o.radius, o.borderColor);
  const rr = Math.max(0, o.radius - bd);
  if (pd > 0) fillRRect(out, m + bd, m + bd, innerW - bd * 2, innerH - bd * 2, rr, o.paddingColor);
  composite(out, o.radius > 0 && pd === 0 ? roundCorners(b, Math.max(0, rr)) : b, m + bd + pd, m + bd + pd);
  return out;
}

export function stitch(items: Bitmap[], dir: "vertical" | "horizontal", o: { gap: number; bg: RGBA; align: "start" | "center" | "end"; fit: boolean }): Bitmap {
  if (!items.length) throw new ToolError("Add at least one image to join.");
  let list = items;
  if (o.fit) { // same width (vertical) or same height (horizontal)
    const t = dir === "vertical" ? Math.min(...items.map((i) => i.w)) : Math.min(...items.map((i) => i.h));
    list = items.map((i) => dir === "vertical" ? resize(i, t, i.h * (t / i.w)) : resize(i, i.w * (t / i.h), t));
  }
  const gap = Math.max(0, Math.round(o.gap)), v = dir === "vertical";
  const cross = Math.max(...list.map((i) => (v ? i.w : i.h))), main = list.reduce((s, i) => s + (v ? i.h : i.w), 0) + gap * (list.length - 1);
  const out = makeBitmap(v ? cross : main, v ? main : cross, o.bg);
  let pos = 0;
  for (const i of list) {
    const c = v ? i.w : i.h, off = o.align === "start" ? 0 : o.align === "center" ? Math.floor((cross - c) / 2) : cross - c;
    composite(out, i, v ? off : pos, v ? pos : off);
    pos += (v ? i.h : i.w) + gap;
  }
  return out;
}

/* ------------------------------ colour keying ------------------------------ */

const dist = (r: number, g: number, b: number, c: number[]) => Math.sqrt(((r - c[0]!) ** 2 + (g - c[1]!) ** 2 + (b - c[2]!) ** 2) / 3);

/** Most common colour among the border pixels (quantised to 4 bits so noise doesn't split votes). */
export function edgeColor(b: Bitmap): RGBA {
  const votes = new Map<number, { n: number; r: number; g: number; b: number }>();
  const add = (x: number, y: number) => {
    const i = (y * b.w + x) * 4, k = (b.data[i]! >> 4) << 8 | (b.data[i + 1]! >> 4) << 4 | (b.data[i + 2]! >> 4);
    const v = votes.get(k) ?? { n: 0, r: 0, g: 0, b: 0 }; v.n++; v.r += b.data[i]!; v.g += b.data[i + 1]!; v.b += b.data[i + 2]!; votes.set(k, v);
  };
  for (let x = 0; x < b.w; x++) { add(x, 0); add(x, b.h - 1); }
  for (let y = 0; y < b.h; y++) { add(0, y); add(b.w - 1, y); }
  const best = [...votes.values()].sort((p, q) => q.n - p.n)[0]!;
  return [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n), 255];
}
/** Make the background transparent by flooding inwards from the edges. Enclosed areas of the same colour stay. */
export function removeSolidBackground(b: Bitmap, o: { color?: RGBA; tolerance: number; soften: boolean }): { bitmap: Bitmap; removed: number } {
  const bg = o.color ?? edgeColor(b), tol = Math.max(0, Math.min(255, o.tolerance)), out = cloneBitmap(b), n = b.w * b.h;
  const seen = new Uint8Array(n), stack = new Int32Array(n);
  let sp = 0, removed = 0;
  const near = (p: number) => b.data[p * 4 + 3]! === 0 || dist(b.data[p * 4]!, b.data[p * 4 + 1]!, b.data[p * 4 + 2]!, bg) <= tol;
  const push = (p: number) => { if (!seen[p] && near(p)) { seen[p] = 1; stack[sp++] = p; } };
  for (let x = 0; x < b.w; x++) { push(x); push((b.h - 1) * b.w + x); }
  for (let y = 0; y < b.h; y++) { push(y * b.w); push(y * b.w + b.w - 1); }
  while (sp) {
    const p = stack[--sp]!, x = p % b.w, y = (p - x) / b.w;
    out.data[p * 4 + 3] = 0; removed++;
    if (x > 0) push(p - 1);
    if (x < b.w - 1) push(p + 1);
    if (y > 0) push(p - b.w);
    if (y < b.h - 1) push(p + b.w);
  }
  if (o.soften && tol > 0) {
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
      const p = y * b.w + x;
      if (seen[p]) continue;
      if ((x > 0 && seen[p - 1]) || (x < b.w - 1 && seen[p + 1]) || (y > 0 && seen[p - b.w]) || (y < b.h - 1 && seen[p + b.w])) {
        const d = dist(b.data[p * 4]!, b.data[p * 4 + 1]!, b.data[p * 4 + 2]!, bg);
        out.data[p * 4 + 3] = Math.round(b.data[p * 4 + 3]! * Math.min(1, d / (tol * 2 + 1)));
      }
    }
  }
  return { bitmap: out, removed };
}
/** Every near-white pixel becomes transparent (including inside letters). Pixels in the soft band are un-blended from white. */
export function removeWhite(b: Bitmap, tolerance: number, softness: number): Bitmap {
  const out = cloneBitmap(b), tol = Math.max(0, tolerance), soft = Math.max(1, softness);
  for (let i = 0; i < out.data.length; i += 4) {
    if (out.data[i + 3] === 0) continue;
    const r = out.data[i]!, g = out.data[i + 1]!, bl = out.data[i + 2]!, d = Math.max(255 - r, 255 - g, 255 - bl);
    if (d <= tol) { out.data[i + 3] = 0; continue; }
    if (d < tol + soft) {
      const a = (d - tol) / soft;
      out.data[i] = Math.max(0, 255 - (255 - r) / a); out.data[i + 1] = Math.max(0, 255 - (255 - g) / a); out.data[i + 2] = Math.max(0, 255 - (255 - bl) / a);
      out.data[i + 3] = Math.round(out.data[i + 3]! * a);
    }
  }
  return out;
}
/** Chroma key. key = 1 for green, 2 for blue. tolerance and softness 0..100, spill 0..100. */
export function chromaKey(b: Bitmap, o: { key: "green" | "blue"; tolerance: number; softness: number; spill: number }): { bitmap: Bitmap; removed: number } {
  const out = cloneBitmap(b), k = o.key === "green" ? 1 : 2;
  const lo = 90 * (1 - Math.min(100, Math.max(0, o.tolerance)) / 100) + 5, hi = lo + 10 + Math.min(100, Math.max(0, o.softness)) * 0.6, sp = Math.min(100, Math.max(0, o.spill)) / 100;
  let removed = 0;
  for (let i = 0; i < out.data.length; i += 4) {
    const px = [out.data[i]!, out.data[i + 1]!, out.data[i + 2]!], other = Math.max(px[(k + 1) % 3]!, px[(k + 2) % 3]!), d = px[k]! - other;
    if (d >= hi) { out.data[i + 3] = 0; removed++; continue; }
    const a = d <= lo ? 1 : 1 - (d - lo) / (hi - lo);
    if (a < 1) out.data[i + 3] = Math.round(out.data[i + 3]! * a);
    if (d > 0 && sp > 0) out.data[i + k] = Math.round(px[k]! - d * sp); // pull the key colour back to the level of the others
  }
  return { bitmap: out, removed };
}
/** Ink from a photo of paper: darkness becomes opacity. sensitivity 0..100. */
export function extractSignature(b: Bitmap, o: { ink: RGBA; sensitivity: number; trim: boolean }): Bitmap {
  const lum = new Float32Array(b.w * b.h), hist = new Uint32Array(256);
  for (let p = 0; p < lum.length; p++) { const i = p * 4, l = 0.299 * b.data[i]! + 0.587 * b.data[i + 1]! + 0.114 * b.data[i + 2]!; lum[p] = l; hist[Math.round(l)]!++; }
  const pct = (q: number) => { let t = 0; for (let v = 0; v < 256; v++) { t += hist[v]!; if (t >= q * lum.length) return v; } return 255; };
  const paper = pct(0.9), ink = pct(0.01);
  if (paper - ink < 40) throw new ToolError("I could not find ink on this page. Use a photo with dark writing on light paper.");
  const lo = 0.05 + 0.35 * (1 - Math.min(100, Math.max(0, o.sensitivity)) / 100), hi = lo + 0.35;
  const out = makeBitmap(b.w, b.h);
  let x0 = b.w, y0 = b.h, x1 = -1, y1 = -1;
  for (let p = 0; p < lum.length; p++) {
    const t = Math.min(1, Math.max(0, (paper - lum[p]!) / (paper - ink))), a = Math.min(1, Math.max(0, (t - lo) / (hi - lo)));
    if (a <= 0) continue;
    const i = p * 4; out.data[i] = o.ink[0]; out.data[i + 1] = o.ink[1]; out.data[i + 2] = o.ink[2]; out.data[i + 3] = Math.round(a * 255 * (o.ink[3] / 255));
    if (a > 0.3) { const x = p % b.w, y = (p - x) / b.w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) throw new ToolError("I could not find ink on this page. Try a higher sensitivity.");
  if (!o.trim) return out;
  const padx = Math.round((x1 - x0 + 1) * 0.05) + 2, pady = Math.round((y1 - y0 + 1) * 0.1) + 2;
  const cx = Math.max(0, x0 - padx), cy = Math.max(0, y0 - pady);
  return crop(out, cx, cy, Math.min(b.w, x1 + padx + 1) - cx, Math.min(b.h, y1 + pady + 1) - cy);
}

/* ------------------------------ ASCII art ------------------------------ */

export const ASCII_RAMPS = { plain: " .:-=+*#%@", blocks: " ░▒▓█" } as const;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function imageToAscii(b: Bitmap, o: { columns: number; mode: "plain" | "blocks" | "html"; invert: boolean; background?: RGBA }): string {
  const cols = Math.max(4, Math.min(400, Math.round(o.columns))), rows = Math.max(1, Math.round((cols * b.h) / b.w * 0.5));
  const g = resize(b, cols, rows), ramp = o.mode === "blocks" ? ASCII_RAMPS.blocks : ASCII_RAMPS.plain;
  const bg = o.background ?? [255, 255, 255, 255], lines: string[] = [];
  for (let y = 0; y < rows; y++) {
    let line = "", run = "", runColor = "";
    const flush = () => { if (run) { line += `<span style="color:${runColor}">${esc(run)}</span>`; run = ""; } };
    for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4, a = g.data[i + 3]! / 255;
      const r = g.data[i]! * a + bg[0] * (1 - a), gg = g.data[i + 1]! * a + bg[1] * (1 - a), bl = g.data[i + 2]! * a + bg[2] * (1 - a);
      const l = (0.299 * r + 0.587 * gg + 0.114 * bl) / 255, dark = o.invert ? l : 1 - l; // dark pixel -> dense character
      const ch = ramp[Math.min(ramp.length - 1, Math.floor(dark * ramp.length))]!;
      if (o.mode === "html") {
        const c = colorHex([r, gg, bl]);
        if (c !== runColor) { flush(); runColor = c; }
        run += ch;
      } else line += ch;
    }
    flush();
    lines.push(o.mode === "html" ? line : line.replace(/\s+$/, ""));
  }
  if (o.mode === "html") return `<pre style="font-family:monospace;font-size:8px;line-height:1;letter-spacing:0;background:${colorHex(bg)};margin:0">${lines.join("\n")}</pre>`;
  return lines.join("\n");
}

/* ------------------------------ text layout (pure; measure comes from the caller) ------------------------------ */

export interface TextJob { text: string; x: number; y: number; size: number; color: string; family?: string; weight?: string; align?: "left" | "center" | "right"; baseline?: "top" | "middle" | "alphabetic"; strokeColor?: string; strokeWidth?: number }

export function wrapLines(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const t = line ? line + " " + word : word;
      if (!line || measure(t) <= maxWidth) { line = t; continue; }
      out.push(line); line = word;
    }
    out.push(line);
  }
  return out;
}
/** Largest font size (<= start) at which the wrapped text fits in maxWidth × maxHeight. */
export function fitText(text: string, maxWidth: number, maxHeight: number, start: number, widthAt: (s: string, size: number) => number, lineHeight = 1.15, min = 8): { size: number; lines: string[] } {
  let size = Math.max(min, start), lines = wrapLines(text, maxWidth, (s) => widthAt(s, size));
  while (size > min && (lines.length * size * lineHeight > maxHeight || lines.some((l) => widthAt(l, size) > maxWidth))) {
    size = Math.max(min, Math.floor(size * 0.92)); lines = wrapLines(text, maxWidth, (s) => widthAt(s, size));
  }
  return { size, lines };
}

/* ------------------------------ PNG ------------------------------ */

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(b: Uint8Array): number { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]!) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length), t = [...type].map((c) => c.charCodeAt(0));
  out.set(u32(body.length), 0); out.set(t, 4); out.set(body, 8);
  out.set(u32(crc32(out.subarray(4, 8 + body.length))), 8 + body.length);
  return out;
}
/** 8-bit PNG: RGB when fully opaque, RGBA otherwise. Rows pick the best of None/Sub/Up. */
export function encodePng(b: Bitmap): Uint8Array {
  const rgba = hasAlpha(b), bpp = rgba ? 4 : 3, rb = b.w * bpp, raw = new Uint8Array((rb + 1) * b.h);
  const row = new Uint8Array(rb), prev = new Uint8Array(rb), sub = new Uint8Array(rb), up = new Uint8Array(rb);
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) { const s = (y * b.w + x) * 4, d = x * bpp; row[d] = b.data[s]!; row[d + 1] = b.data[s + 1]!; row[d + 2] = b.data[s + 2]!; if (rgba) row[d + 3] = b.data[s + 3]!; }
    let s0 = 0, s1 = 0, s2 = 0;
    for (let i = 0; i < rb; i++) {
      sub[i] = (row[i]! - (i >= bpp ? row[i - bpp]! : 0)) & 255; up[i] = (row[i]! - prev[i]!) & 255;
      s0 += row[i]! < 128 ? row[i]! : 256 - row[i]!; s1 += sub[i]! < 128 ? sub[i]! : 256 - sub[i]!; s2 += up[i]! < 128 ? up[i]! : 256 - up[i]!;
    }
    const o = y * (rb + 1), best = s1 <= s0 && s1 <= s2 ? 1 : s2 <= s0 ? 2 : 0;
    raw[o] = best; raw.set(best === 1 ? sub : best === 2 ? up : row, o + 1);
    prev.set(row);
  }
  const ihdr = new Uint8Array([...u32(b.w), ...u32(b.h), 8, rgba ? 6 : 2, 0, 0, 0]);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlibSync(raw, { level: 6 })), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
export const isPng = (b: Uint8Array) => b.length > 8 && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71;
export const isJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
export const isGif = (b: Uint8Array) => b.length > 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38;
export const isWebp = (b: Uint8Array) => b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45;
export function pngSize(b: Uint8Array): [number, number] | null { return isPng(b) && b.length >= 24 ? [(b[16]! << 24 | b[17]! << 16 | b[18]! << 8 | b[19]!) >>> 0, (b[20]! << 24 | b[21]! << 16 | b[22]! << 8 | b[23]!) >>> 0] : null; }

/** Decodes non-interlaced PNGs. Returns null for the rare kinds it does not handle (the browser decoder takes over). */
export function decodePng(bytes: Uint8Array): Bitmap | null {
  if (!isPng(bytes)) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 8, w = 0, h = 0, depth = 0, ct = 0, il = 0, plte: Uint8Array | null = null, trns: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  while (p + 8 <= bytes.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(...bytes.subarray(p + 4, p + 8)), body = bytes.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); depth = body[8]!; ct = body[9]!; il = body[12]!; }
    else if (type === "PLTE") plte = body; else if (type === "tRNS") trns = body; else if (type === "IDAT") idat.push(body); else if (type === "IEND") break;
    p += 12 + len;
  }
  if (!w || !h || il !== 0 || (trns && ct !== 3)) return null;
  const ch = [1, 0, 3, 1, 2, 0, 4][ct]!;
  if (!ch || ![1, 2, 4, 8, 16].includes(depth) || (ct === 3 && !plte) || ((ct === 2 || ct >= 4) && depth < 8)) return null;
  if (w * h > MAXPX) throw new ToolError("This image is larger than 100 megapixels and could use all your memory.");
  const total = idat.reduce((s, c) => s + c.length, 0), z = new Uint8Array(total);
  let zo = 0; for (const c of idat) { z.set(c, zo); zo += c.length; }
  let raw: Uint8Array;
  try { raw = unzlibSync(z); } catch { return null; }
  const bits = ch * depth, bpp = Math.max(1, bits >> 3), rb = Math.ceil((w * bits) / 8);
  if (raw.length < (rb + 1) * h) return null;
  const px = new Uint8Array(rb * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (rb + 1)]!, s = y * (rb + 1) + 1, d = y * rb;
    for (let i = 0; i < rb; i++) {
      const a = i >= bpp ? px[d + i - bpp]! : 0, up = y ? px[d - rb + i]! : 0, c = i >= bpp && y ? px[d - rb + i - bpp]! : 0;
      let v = raw[s + i]!;
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      else if (f !== 0) return null;
      px[d + i] = v & 255;
    }
  }
  const o = makeBitmap(w, h);
  const sample = (y: number, x: number, c: number): number => {
    if (depth === 8) return px[y * rb + x * ch + c]!;
    if (depth === 16) return px[y * rb + (x * ch + c) * 2]!;
    const bit = (x * ch + c) * depth, v = (px[y * rb + (bit >> 3)]! >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
    return v;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = (y * w + x) * 4;
    if (ct === 3) { const i = sample(y, x, 0); o.data[d] = plte![i * 3]!; o.data[d + 1] = plte![i * 3 + 1]!; o.data[d + 2] = plte![i * 3 + 2]!; o.data[d + 3] = trns && i < trns.length ? trns[i]! : 255; }
    else if (ct === 0 || ct === 4) { let g = sample(y, x, 0); if (depth < 8) g = Math.round((g * 255) / ((1 << depth) - 1)); o.data[d] = o.data[d + 1] = o.data[d + 2] = g; o.data[d + 3] = ct === 4 ? sample(y, x, 1) : 255; }
    else { o.data[d] = sample(y, x, 0); o.data[d + 1] = sample(y, x, 1); o.data[d + 2] = sample(y, x, 2); o.data[d + 3] = ct === 6 ? sample(y, x, 3) : 255; }
  }
  return o;
}

/* ------------------------------ ICO ------------------------------ */

/** Multi-size .ico with PNG-compressed images (Windows Vista and later, every browser). */
export function buildIco(images: { size: number; png: Uint8Array }[]): Uint8Array {
  if (!images.length) throw new ToolError("Pick at least one icon size.");
  const total = 6 + images.length * 16 + images.reduce((s, i) => s + i.png.length, 0), out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint16(2, 1, true); dv.setUint16(4, images.length, true);
  let off = 6 + images.length * 16;
  images.forEach((im, k) => {
    if (im.size < 1 || im.size > 256) throw new ToolError("Icon sizes must be between 1 and 256 pixels.");
    const e = 6 + k * 16;
    out[e] = im.size === 256 ? 0 : im.size; out[e + 1] = im.size === 256 ? 0 : im.size;
    dv.setUint16(e + 4, 1, true); dv.setUint16(e + 6, 32, true); dv.setUint32(e + 8, im.png.length, true); dv.setUint32(e + 12, off, true);
    out.set(im.png, off); off += im.png.length;
  });
  return out;
}
export function parseSizes(s: string, max = 256): number[] {
  const out = [...new Set(s.split(/[\s,;]+/).filter(Boolean).map(Number))];
  if (!out.length || out.some((n) => !Number.isInteger(n) || n < 1 || n > max)) throw new ToolError(`List sizes between 1 and ${max} separated by commas, for example 16, 32, 48.`);
  return out.sort((a, b) => a - b);
}
