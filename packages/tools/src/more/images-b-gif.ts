/** GIF89a encoder (median-cut palette + LZW) and decoder (LZW, interlace, disposal). Pure, Node-testable. */
import { ToolError } from "@flick/core";
import { makeBitmap, MAXPX, type Bitmap } from "./images-b-core";

export interface Quantized { palette: Uint8Array; indices: Uint8Array; transparentIndex: number }

/** Median-cut to at most `maxColors` (<= 256) colours. Pixels with alpha < 128 get a reserved transparent slot. */
export function quantize(data: Uint8ClampedArray, maxColors = 256): Quantized {
  const n = data.length / 4, count = new Float64Array(32768), sr = new Float64Array(32768), sg = new Float64Array(32768), sb = new Float64Array(32768);
  let transparent = false;
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (data[i + 3]! < 128) { transparent = true; continue; }
    const k = (data[i]! >> 3) << 10 | (data[i + 1]! >> 3) << 5 | (data[i + 2]! >> 3);
    count[k]!++; sr[k]! += data[i]!; sg[k]! += data[i + 1]!; sb[k]! += data[i + 2]!;
  }
  const keys: number[] = [];
  for (let k = 0; k < 32768; k++) if (count[k]) keys.push(k);
  const slots = Math.max(1, Math.min(256, maxColors) - (transparent ? 1 : 0));
  type Box = { keys: number[]; pop: number };
  const boxes: Box[] = [{ keys, pop: keys.reduce((s, k) => s + count[k]!, 0) }];
  const chan = (k: number, c: number) => (c === 0 ? k >> 10 : c === 1 ? (k >> 5) & 31 : k & 31);
  while (boxes.length < slots) {
    let bi = -1, bs = 0;
    boxes.forEach((b, i) => { if (b.keys.length > 1 && b.pop > bs) { bs = b.pop; bi = i; } });
    if (bi < 0) break;
    const box = boxes[bi]!, rng = [0, 1, 2].map((c) => { let lo = 31, hi = 0; for (const k of box.keys) { const v = chan(k, c); if (v < lo) lo = v; if (v > hi) hi = v; } return hi - lo; });
    const c = rng.indexOf(Math.max(...rng));
    box.keys.sort((a, b) => chan(a, c) - chan(b, c));
    let acc = 0, cut = 1;
    for (let i = 0; i < box.keys.length - 1; i++) { acc += count[box.keys[i]!]!; cut = i + 1; if (acc >= box.pop / 2) break; }
    const left = box.keys.slice(0, cut), right = box.keys.slice(cut);
    boxes.splice(bi, 1, { keys: left, pop: left.reduce((s, k) => s + count[k]!, 0) }, { keys: right, pop: right.reduce((s, k) => s + count[k]!, 0) });
  }
  const pal: number[] = [];
  for (const b of boxes) {
    let c = 0, r = 0, g = 0, bl = 0;
    for (const k of b.keys) { c += count[k]!; r += sr[k]!; g += sg[k]!; bl += sb[k]!; }
    pal.push(c ? Math.round(r / c) : 0, c ? Math.round(g / c) : 0, c ? Math.round(bl / c) : 0);
  }
  const transparentIndex = transparent ? pal.length / 3 : -1;
  if (transparent) pal.push(0, 0, 0);
  if (!pal.length) pal.push(0, 0, 0);
  const palette = Uint8Array.from(pal), size = palette.length / 3, cache = new Int16Array(32768).fill(-1), indices = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (data[i + 3]! < 128) { indices[p] = transparentIndex; continue; }
    const k = (data[i]! >> 3) << 10 | (data[i + 1]! >> 3) << 5 | (data[i + 2]! >> 3);
    let m = cache[k]!;
    if (m < 0) {
      let bd = Infinity; m = 0;
      for (let j = 0; j < size; j++) {
        if (j === transparentIndex) continue;
        const d = (palette[j * 3]! - data[i]!) ** 2 + (palette[j * 3 + 1]! - data[i + 1]!) ** 2 + (palette[j * 3 + 2]! - data[i + 2]!) ** 2;
        if (d < bd) { bd = d; m = j; }
      }
      cache[k] = m;
    }
    indices[p] = m;
  }
  return { palette, indices, transparentIndex };
}

export function lzwEncode(idx: Uint8Array, minCode: number): Uint8Array {
  const clear = 1 << minCode, eoi = clear + 1, out: number[] = [];
  let acc = 0, nb = 0, size = minCode + 1, next = eoi + 1, dict = new Map<number, number>();
  const emit = (c: number) => { acc |= c << nb; nb += size; while (nb >= 8) { out.push(acc & 255); acc >>>= 8; nb -= 8; } };
  emit(clear);
  if (idx.length) {
    let prefix = idx[0]!;
    for (let i = 1; i < idx.length; i++) {
      const k = idx[i]!, key = (prefix << 8) | k, hit = dict.get(key);
      if (hit !== undefined) { prefix = hit; continue; }
      emit(prefix);
      if (next === 4096) { emit(clear); next = eoi + 1; size = minCode + 1; dict = new Map(); }
      else { if (next >= 1 << size) size++; dict.set(key, next++); }
      prefix = k;
    }
    emit(prefix);
  }
  emit(eoi);
  if (nb > 0) out.push(acc & 255);
  return Uint8Array.from(out);
}

export interface GifFrame { bitmap: Bitmap; delayMs: number }

export function encodeGif(frames: GifFrame[], o: { loop?: number } = {}): Uint8Array {
  if (!frames.length) throw new ToolError("Add at least one image to make a GIF.");
  const { w, h } = frames[0]!.bitmap;
  if (w > 65535 || h > 65535) throw new ToolError("GIFs can be at most 65535 pixels wide or tall.");
  const out: number[] = [...[..."GIF89a"].map((c) => c.charCodeAt(0)), w & 255, w >> 8, h & 255, h >> 8, 0x70, 0, 0];
  out.push(0x21, 0xff, 11, ...[..."NETSCAPE2.0"].map((c) => c.charCodeAt(0)), 3, 1, (o.loop ?? 0) & 255, ((o.loop ?? 0) >> 8) & 255, 0);
  // if any frame has see-through areas, clear the canvas between frames so the previous one does not show through
  const seeThrough = frames.some((f) => { const d = f.bitmap.data; for (let i = 3; i < d.length; i += 4) if (d[i]! < 128) return true; return false; });
  for (const f of frames) {
    if (f.bitmap.w !== w || f.bitmap.h !== h) throw new ToolError("All frames must be the same size.");
    const q = quantize(f.bitmap.data, 256), colors = q.palette.length / 3;
    let bits = 1; while (1 << bits < colors) bits++;
    const delay = Math.max(2, Math.round(f.delayMs / 10)), tr = q.transparentIndex >= 0;
    out.push(0x21, 0xf9, 4, (seeThrough ? 2 << 2 : 1 << 2) | (tr ? 1 : 0), delay & 255, delay >> 8, tr ? q.transparentIndex : 0, 0);
    out.push(0x2c, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0x80 | (bits - 1));
    for (let i = 0; i < (1 << bits) * 3; i++) out.push(q.palette[i] ?? 0);
    const minCode = Math.max(2, bits), data = lzwEncode(q.indices, minCode);
    out.push(minCode);
    for (let i = 0; i < data.length; i += 255) { const n = Math.min(255, data.length - i); out.push(n); for (let j = 0; j < n; j++) out.push(data[i + j]!); }
    out.push(0);
  }
  out.push(0x3b);
  return Uint8Array.from(out);
}

export function lzwDecode(data: Uint8Array, minCode: number, total: number): Uint8Array {
  const clear = 1 << minCode, eoi = clear + 1, out = new Uint8Array(total), prefix = new Int16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
  let size = minCode + 1, next = eoi + 1, prev = -1, acc = 0, nb = 0, pos = 0, o = 0, first = 0;
  for (let i = 0; i < clear; i++) suffix[i] = i;
  while (o < total) {
    while (nb < size && pos < data.length) { acc |= data[pos++]! << nb; nb += 8; }
    if (nb < size) break;
    const code = acc & ((1 << size) - 1); acc >>>= size; nb -= size;
    if (code === clear) { size = minCode + 1; next = eoi + 1; prev = -1; continue; }
    if (code === eoi) break;
    let cur = code, sp = 0;
    if (prev === -1) { out[o++] = suffix[code]!; prev = code; first = suffix[code]!; continue; }
    if (code >= next) { if (code > next) throw new ToolError("This GIF is damaged."); stack[sp++] = first; cur = prev; }
    while (cur >= clear) { stack[sp++] = suffix[cur]!; cur = prefix[cur]!; }
    first = suffix[cur]!; stack[sp++] = first;
    while (sp && o < total) out[o++] = stack[--sp]!;
    if (next < 4096) { prefix[next] = prev; suffix[next] = first; next++; if (next === 1 << size && size < 12) size++; }
    prev = code;
  }
  return out;
}

/** All frames of one GIF, unpacked, may use about 1 GB of memory. */
export const MAX_GIF_PIXELS = 250_000_000;
export interface DecodedGif { width: number; height: number; frames: GifFrame[] }
/** Full-canvas RGBA frames with disposal and transparency applied. */
export function decodeGif(b: Uint8Array, maxFrames = 2000): DecodedGif {
  const bad = () => new ToolError("This does not look like a valid GIF file.");
  if (b.length < 14 || String.fromCharCode(...b.subarray(0, 3)) !== "GIF") throw bad();
  const W = b[6]! | (b[7]! << 8), H = b[8]! | (b[9]! << 8);
  if (!W || !H || W * H > MAXPX) throw new ToolError("This GIF is empty or larger than 100 megapixels.");
  let p = 13, gct: Uint8Array | null = null;
  if (b[10]! & 0x80) { const n = 3 << ((b[10]! & 7) + 1); gct = b.subarray(p, p + n); p += n; }
  const canvas = makeBitmap(W, H), frames: GifFrame[] = [];
  let delay = 100, disposal = 0, trans = -1, prevRect: [number, number, number, number] | null = null, prevDisposal = 0, snapshot: Uint8ClampedArray | null = null;
  while (p < b.length) {
    const t = b[p++]!;
    if (t === 0x3b) break;
    if (t === 0x21) {
      const label = b[p++]!;
      if (label === 0xf9) { disposal = (b[p + 1]! >> 2) & 7; delay = (b[p + 2]! | (b[p + 3]! << 8)) * 10; trans = b[p + 1]! & 1 ? b[p + 4]! : -1; }
      while (p < b.length && b[p] !== 0) p += b[p]! + 1;
      p++; continue;
    }
    if (t !== 0x2c) throw bad();
    const fx = b[p]! | (b[p + 1]! << 8), fy = b[p + 2]! | (b[p + 3]! << 8), fw = b[p + 4]! | (b[p + 5]! << 8), fh = b[p + 6]! | (b[p + 7]! << 8), flags = b[p + 8]!;
    p += 9;
    let ct = gct;
    if (flags & 0x80) { const n = 3 << ((flags & 7) + 1); ct = b.subarray(p, p + n); p += n; }
    if (!ct) throw bad();
    const minCode = b[p++]!, parts: Uint8Array[] = [];
    if (minCode < 2 || minCode > 8) throw bad();
    let len = 0;
    while (p < b.length && b[p] !== 0) { parts.push(b.subarray(p + 1, p + 1 + b[p]!)); len += b[p]!; p += b[p]! + 1; }
    p++;
    const data = new Uint8Array(len); let o = 0; for (const x of parts) { data.set(x, o); o += x.length; }
    if (fw * fh > MAXPX) throw bad();
    if ((frames.length + 1) * W * H > MAX_GIF_PIXELS) throw new ToolError("This GIF is too large to unpack: its frames add up to more than 250 megapixels.");
    const idx = lzwDecode(data, minCode, fw * fh);
    // dispose of the previous frame first
    if (prevRect && prevDisposal === 2) for (let y = prevRect[1]; y < Math.min(H, prevRect[1] + prevRect[3]); y++) for (let x = prevRect[0]; x < Math.min(W, prevRect[0] + prevRect[2]); x++) canvas.data.fill(0, (y * W + x) * 4, (y * W + x) * 4 + 4);
    else if (prevDisposal === 3 && snapshot) canvas.data.set(snapshot);
    snapshot = disposal === 3 ? new Uint8ClampedArray(canvas.data) : null;
    let order: number[] | null = null;
    if (flags & 0x40) { order = []; for (const [s, st] of [[0, 8], [4, 8], [2, 4], [1, 2]] as const) for (let y = s; y < fh; y += st) order.push(y); }
    for (let r = 0; r < fh; r++) {
      const y = fy + (order ? order[r]! : r);
      if (y >= H) continue;
      for (let x = 0; x < fw; x++) {
        if (fx + x >= W) continue;
        const c = idx[r * fw + x]!;
        if (c === trans || c * 3 + 2 >= ct.length) continue;
        const d = (y * W + fx + x) * 4; canvas.data[d] = ct[c * 3]!; canvas.data[d + 1] = ct[c * 3 + 1]!; canvas.data[d + 2] = ct[c * 3 + 2]!; canvas.data[d + 3] = 255;
      }
    }
    frames.push({ bitmap: { w: W, h: H, data: new Uint8ClampedArray(canvas.data) }, delayMs: delay });
    if (frames.length > maxFrames) throw new ToolError(`This GIF has more than ${maxFrames} frames.`);
    prevRect = [fx, fy, fw, fh]; prevDisposal = disposal; disposal = 0; trans = -1;
  }
  if (!frames.length) throw new ToolError("This GIF has no frames.");
  return { width: W, height: H, frames };
}
