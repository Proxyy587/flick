/** Pure image maths. No DOM. Tested in Node; the canvas adapter in image.ts feeds it real pixels. */
import { ToolError } from "@flick/core";

export const MAX_PIXELS = 100_000_000; // 100 MP guard against decompression bombs

export function calcResize(w: number, h: number, o: { mode: "percent" | "fit" | "exact"; percent?: number; width?: number; height?: number; noUpscale?: boolean }): [number, number] {
  let nw = w, nh = h;
  if (o.mode === "percent") { const p = (o.percent ?? 100) / 100; nw = w * p; nh = h * p; }
  else if (o.mode === "exact") { nw = o.width || (o.height ? (w * o.height) / h : w); nh = o.height || (o.width ? (h * o.width) / w : h); }
  else {
    const rw = o.width ? o.width / w : Infinity, rh = o.height ? o.height / h : Infinity;
    const r = Math.min(rw, rh);
    if (r === Infinity) throw new ToolError("Enter a width, a height, or both.");
    nw = w * r; nh = h * r;
  }
  if (o.noUpscale && (nw > w || nh > h)) return [w, h];
  nw = Math.max(1, Math.round(nw)); nh = Math.max(1, Math.round(nh));
  if (nw * nh > MAX_PIXELS) throw new ToolError("That size is larger than 100 megapixels. Pick something smaller.");
  return [nw, nh];
}

export function centerCropRect(w: number, h: number, ratioW: number, ratioH: number): { x: number; y: number; w: number; h: number } {
  const target = ratioW / ratioH;
  let cw = w, ch = Math.round(w / target);
  if (ch > h) { ch = h; cw = Math.round(h * target); }
  cw = Math.max(1, cw); ch = Math.max(1, ch);
  return { x: Math.floor((w - cw) / 2), y: Math.floor((h - ch) / 2), w: cw, h: ch };
}

const hex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");

/** Median-cut palette from RGBA bytes. Transparent pixels are ignored. Most common colour first. */
export function extractPalette(rgba: Uint8ClampedArray | Uint8Array, k: number): { hex: string; share: number }[] {
  const px: number[][] = [];
  const step = Math.max(1, Math.floor(rgba.length / 4 / 40000));
  for (let i = 0; i < rgba.length; i += 4 * step) if (rgba[i + 3]! >= 128) px.push([rgba[i]!, rgba[i + 1]!, rgba[i + 2]!]);
  if (!px.length) throw new ToolError("This image has no visible pixels to read colours from.");
  let boxes: number[][][] = [px];
  while (boxes.length < k) {
    // Split the biggest box that still holds more than one colour; a large flat area must not stop the search.
    let bi = -1, best = 0, ch = 0;
    boxes.forEach((b, i) => {
      if (b.length <= best) return;
      const lo = [255, 255, 255], hi = [0, 0, 0];
      for (const p of b) for (let c = 0; c < 3; c++) { if (p[c]! < lo[c]!) lo[c] = p[c]!; if (p[c]! > hi[c]!) hi[c] = p[c]!; }
      const ranges = [0, 1, 2].map((c) => hi[c]! - lo[c]!), widest = ranges.indexOf(Math.max(...ranges));
      if (ranges[widest]! > 0) { bi = i; best = b.length; ch = widest; }
    });
    if (bi < 0) break;
    const box = boxes[bi]!;
    box.sort((a, b) => a[ch]! - b[ch]!);
    // cut between two different values, as near the middle as possible, so one colour never lands in both halves
    const mid = box.length >> 1, v = box[mid]![ch]!;
    let lo = mid, hi = mid;
    while (lo > 0 && box[lo - 1]![ch] === v) lo--;
    while (hi < box.length && box[hi]![ch] === v) hi++;
    const cut = lo > 0 && (hi >= box.length || mid - lo <= hi - mid) ? lo : hi;
    boxes.splice(bi, 1, box.slice(0, cut), box.slice(cut));
  }
  let cents = boxes.filter((b) => b.length).map((b) => [0, 1, 2].map((c) => b.reduce((t, p) => t + p[c]!, 0) / b.length));
  // k-means refinement: median-cut alone mixes colours when the image is skewed toward one of them
  let counts: number[] = [];
  for (let it = 0; it < 6; it++) {
    const sums = cents.map(() => [0, 0, 0, 0]);
    for (const p of px) {
      let bi = 0, bd = Infinity;
      cents.forEach((c, i) => { const d = (c[0]! - p[0]!) ** 2 + (c[1]! - p[1]!) ** 2 + (c[2]! - p[2]!) ** 2; if (d < bd) { bd = d; bi = i; } });
      const sm = sums[bi]!; sm[0]! += p[0]!; sm[1]! += p[1]!; sm[2]! += p[2]!; sm[3]!++;
    }
    counts = sums.map((x) => x[3]!);
    cents = cents.map((c, i) => (sums[i]![3]! ? [0, 1, 2].map((k) => sums[i]![k]! / sums[i]![3]!) : c));
  }
  return cents.map((c, i) => ({ hex: hex(Math.round(c[0]!), Math.round(c[1]!), Math.round(c[2]!)), share: counts[i]! / px.length })).filter((x) => x.share > 0).sort((a, b) => b.share - a.share);
}

export interface ImageFacts { format: string; width?: number; height?: number; make?: string; model?: string; taken?: string; orientation?: number; hasGps: boolean; hasExif: boolean; software?: string }

export function readImageFacts(b: Uint8Array): ImageFacts {
  const f: ImageFacts = { format: "unknown", hasGps: false, hasExif: false };
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 24 && dv.getUint32(0) === 0x89504e47) { f.format = "PNG"; f.width = dv.getUint32(16); f.height = dv.getUint32(20);
    for (let p = 8; p + 12 <= b.length; p += 12 + dv.getUint32(p)) if (dv.getUint32(p + 4) === 0x65584966) { parseExif(dv, p + 8, Math.min(b.length, p + 8 + dv.getUint32(p)), f); delete f.orientation; break; } // eXIf
    return f; }
  if (b.length >= 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) { f.format = "GIF"; f.width = dv.getUint16(6, true); f.height = dv.getUint16(8, true); return f; }
  if (b.length > 30 && String.fromCharCode(...b.subarray(0, 4)) === "RIFF" && String.fromCharCode(...b.subarray(8, 12)) === "WEBP") {
    f.format = "WebP"; const t = String.fromCharCode(...b.subarray(12, 16));
    if (t === "VP8X") { f.width = 1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16)); f.height = 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16)); }
    else if (t === "VP8L") { const v = dv.getUint32(21, true); f.width = (v & 0x3fff) + 1; f.height = ((v >> 14) & 0x3fff) + 1; }
    else if (t === "VP8 ") { f.width = dv.getUint16(26, true) & 0x3fff; f.height = dv.getUint16(28, true) & 0x3fff; }
    for (let p = 12; p + 8 <= b.length; ) {
      const len = dv.getUint32(p + 4, true);
      if (dv.getUint32(p) === 0x45584946) { // "EXIF"
        const start = p + 8 + (String.fromCharCode(...b.subarray(p + 8, p + 12)) === "Exif" ? 6 : 0);
        parseExif(dv, start, Math.min(b.length, p + 8 + len), f); delete f.orientation; break;
      }
      p += 8 + len + (len & 1);
    }
    return f;
  }
  if (b[0] !== 0xff || b[1] !== 0xd8) return f;
  f.format = "JPEG";
  let p = 2;
  while (p + 4 < b.length) {
    if (b[p] !== 0xff) { p++; continue; }
    const m = b[p + 1]!;
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { p += 2; continue; }
    if (m === 0xda || m === 0xd9) break;
    const len = dv.getUint16(p + 2);
    if (len < 2) break;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc && p + 9 <= b.length) { f.height = dv.getUint16(p + 5); f.width = dv.getUint16(p + 7); }
    if (m === 0xe1 && String.fromCharCode(...b.subarray(p + 4, p + 10)) === "Exif\0\0") parseExif(dv, p + 10, Math.min(b.length, p + 2 + len), f);
    p += 2 + len;
  }
  return f;
}

function parseExif(dv: DataView, base: number, end: number, f: ImageFacts) {
  f.hasExif = true;
  try {
    const le = dv.getUint16(base) === 0x4949;
    const u16 = (o: number) => dv.getUint16(base + o, le), u32 = (o: number) => dv.getUint32(base + o, le);
    const str = (off: number, n: number) => { const s: string[] = []; for (let i = 0; i < n; i++) { const c = dv.getUint8(base + off + i); if (!c) break; s.push(String.fromCharCode(c)); } return s.join("").trim(); };
    const ifd = (o: number, depth = 0) => {
      if (base + o + 2 > end || depth > 2) return;
      const n = u16(o);
      for (let i = 0; i < Math.min(n, 200); i++) {
        const e = o + 2 + i * 12; if (base + e + 12 > end) return;
        const tag = u16(e), type = u16(e + 2), cnt = u32(e + 4);
        const valOff = cnt * (type === 3 ? 2 : 1) <= 4 ? e + 8 : u32(e + 8);
        if (tag === 0x010f && type === 2) f.make = str(valOff, cnt);
        else if (tag === 0x0110 && type === 2) f.model = str(valOff, cnt);
        else if (tag === 0x0131 && type === 2) f.software = str(valOff, cnt);
        else if ((tag === 0x0132 || tag === 0x9003) && type === 2) f.taken ??= str(valOff, cnt);
        else if (tag === 0x0112 && type === 3) f.orientation = u16(e + 8);
        else if (tag === 0x8825) f.hasGps = true;
        else if (tag === 0x8769) ifd(u32(e + 8), depth + 1);
      }
    };
    ifd(u32(4));
  } catch { /* truncated EXIF: keep what we have */ }
}
