/** Lossy PNG compression: median-cut colour reduction with error-diffusion dithering, written as an indexed PNG with transparency. Pure maths, no DOM. */
import { zlibSync } from "fflate";

export interface Quantized { palette: Uint8Array /* RGBA * n */; indices: Uint8Array; colors: number }

/** Reduces RGBA pixels to at most `maxColors` (2..256) colours. Fully transparent pixels share one entry. */
export function quantize(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, maxColors = 256, dither = true): Quantized {
  const n = width * height, maxC = Math.max(2, Math.min(256, maxColors));
  // histogram on 5-5-5 bits of colour and 4 of alpha, so soft shadows and fades keep their steps
  const key = (r: number, g: number, b: number, a: number) => ((r >> 3) << 14) | ((g >> 3) << 9) | ((b >> 3) << 4) | (a >> 4);
  const hist = new Map<number, { r: number; g: number; b: number; a: number; n: number }>();
  for (let i = 0; i < n; i++) {
    const o = i * 4, a = rgba[o + 3]!, k = a < 8 ? -1 : key(rgba[o]!, rgba[o + 1]!, rgba[o + 2]!, a >> 4 << 4 | 0);
    let e = hist.get(k); if (!e) { e = { r: 0, g: 0, b: 0, a: 0, n: 0 }; hist.set(k, e); }
    e.r += rgba[o]!; e.g += rgba[o + 1]!; e.b += rgba[o + 2]!; e.a += a; e.n++;
  }
  const hasClear = hist.has(-1); hist.delete(-1);
  type P = { r: number; g: number; b: number; a: number; n: number };
  const pts: P[] = [...hist.values()].map((e) => ({ r: e.r / e.n, g: e.g / e.n, b: e.b / e.n, a: e.a / e.n, n: e.n }));
  const budget = maxC - (hasClear ? 1 : 0);
  let boxes: P[][] = [pts.length ? pts : [{ r: 0, g: 0, b: 0, a: 255, n: 1 }]];
  const scores = new Map<P[], [number, number]>();
  while (boxes.length < budget) {
    let bi = -1, bs = 0, bc = 0;
    boxes.forEach((b, i) => { if (b.length < 2) return; let own = scores.get(b); if (!own) { own = [0, 0]; for (const ch of ["r", "g", "b", "a"] as const) { let lo = 255, hi = 0, w = 0; for (const p of b) { lo = Math.min(lo, p[ch]); hi = Math.max(hi, p[ch]); w += p.n; } const score = (hi - lo) * Math.sqrt(w) * (ch === "g" ? 1.2 : ch === "a" ? 1.1 : ch === "r" ? 1 : 0.8); if (score > own[0]) own = [score, ["r", "g", "b", "a"].indexOf(ch)]; } scores.set(b, own); } if (own[0] > bs) { bs = own[0]; bi = i; bc = own[1]; } });
    if (bi < 0) break;
    const ch = (["r", "g", "b", "a"] as const)[bc]!, b = boxes[bi]!.sort((x, y) => x[ch] - y[ch]), total = b.reduce((s, p) => s + p.n, 0);
    let acc = 0, cut = 1; for (let i = 0; i < b.length - 1; i++) { acc += b[i]!.n; cut = i + 1; if (acc >= total / 2) break; }
    boxes.splice(bi, 1, b.slice(0, cut), b.slice(cut));
  }
  const entries: number[][] = [];
  if (hasClear) entries.push([0, 0, 0, 0]);
  for (const b of boxes) { let w = 0, r = 0, g = 0, bl = 0, a = 0; for (const p of b) { w += p.n; r += p.r * p.n; g += p.g * p.n; bl += p.b * p.n; a += p.a * p.n; } entries.push([Math.round(r / w), Math.round(g / w), Math.round(bl / w), Math.round(a / w)]); }
  const palette = new Uint8Array(entries.length * 4); entries.forEach((e, i) => palette.set(e, i * 4));
  const nearest = new Map<number, number>(), pal = entries.map((e) => e as [number, number, number, number]);
  const find = (r: number, g: number, b: number, a: number) => {
    const k = key(Math.max(0, Math.min(255, r)), Math.max(0, Math.min(255, g)), Math.max(0, Math.min(255, b)), a) * 16 + (a & 15); // exact opacity: a shared bucket would flatten fades
    let v = nearest.get(k); if (v !== undefined) return v;
    let best = 0, bd = Infinity;
    for (let i = hasClear ? 1 : 0; i < pal.length; i++) { const p = pal[i]!, dr = p[0] - r, dg = p[1] - g, db = p[2] - b, da = p[3] - a, d = dr * dr * 0.5 + dg * dg + db * db * 0.4 + da * da * 0.6; if (d < bd) { bd = d; best = i; } }
    nearest.set(k, best); return best;
  };
  const indices = new Uint8Array(n);
  const errs = dither ? new Float32Array((width + 2) * 3 * 2) : null;   // two rows of RGB error
  for (let y = 0; y < height; y++) {
    const cur = errs ? (y & 1) * (width + 2) * 3 : 0, nxt = errs ? ((y + 1) & 1) * (width + 2) * 3 : 0;
    if (errs) errs.fill(0, nxt, nxt + (width + 2) * 3);
    for (let x = 0; x < width; x++) {
      const i = y * width + x, o = i * 4, a = rgba[o + 3]!;
      if (a < 8 && hasClear) { indices[i] = 0; continue; }
      let r = rgba[o]!, g = rgba[o + 1]!, b = rgba[o + 2]!;
      if (errs) { const e = cur + (x + 1) * 3; r += errs[e]!; g += errs[e + 1]!; b += errs[e + 2]!; }
      const ix = find(Math.round(r), Math.round(g), Math.round(b), a), p = pal[ix]!; indices[i] = ix;
      if (errs) {
        const er = r - p[0], eg = g - p[1], eb = b - p[2], put = (dx: number, row: number, f: number) => { const e = row + (x + 1 + dx) * 3; errs[e] = errs[e]! + er * f; errs[e + 1] = errs[e + 1]! + eg * f; errs[e + 2] = errs[e + 2]! + eb * f; };
        put(1, cur, 7 / 16); put(-1, nxt, 3 / 16); put(0, nxt, 5 / 16); put(1, nxt, 1 / 16);
      }
    }
  }
  return { palette, indices, colors: entries.length };
}

const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]!) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** An 8-bit indexed PNG with a PLTE and (when any colour is not opaque) a tRNS chunk. */
export function encodeIndexedPng(width: number, height: number, q: Quantized): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer); dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i); out.set(data, 8); dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length))); return out;
  };
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer); dv.setUint32(0, width); dv.setUint32(4, height); ihdr[8] = 8; ihdr[9] = 3;
  const plte = new Uint8Array(q.colors * 3), trns = new Uint8Array(q.colors); let alpha = false;
  for (let i = 0; i < q.colors; i++) { plte[i * 3] = q.palette[i * 4]!; plte[i * 3 + 1] = q.palette[i * 4 + 1]!; plte[i * 3 + 2] = q.palette[i * 4 + 2]!; trns[i] = q.palette[i * 4 + 3]!; if (trns[i] !== 255) alpha = true; }
  const raw = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y++) { raw[y * (width + 1)] = 0; raw.set(q.indices.subarray(y * width, (y + 1) * width), y * (width + 1) + 1); }
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("PLTE", plte), ...(alpha ? [chunk("tRNS", trns)] : []), chunk("IDAT", zlibSync(raw, { level: 9 })), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}

/** Colours to use for a 1-100 quality setting: 100 keeps 256, 75 keeps about 160, 50 about 64, 25 about 24. */
export const colorsForQuality = (q: number) => Math.max(8, Math.min(256, Math.round(256 * Math.pow(Math.max(1, Math.min(100, q)) / 100, 1.6))));
