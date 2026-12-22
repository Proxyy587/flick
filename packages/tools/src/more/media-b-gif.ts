/** Small animated-GIF encoder: median-cut palette shared by all frames, LZW, looping. No DOM. */
import { ToolError } from "@flick/core";

export interface GifFrame { rgba: Uint8ClampedArray | Uint8Array; delayMs: number }

const key15 = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

/** Median-cut over a histogram of 15-bit colours. Returns flat [r,g,b,...] with at most maxColors entries. */
export function buildPalette(frames: GifFrame[], maxColors = 256): Uint8Array {
  const hist = new Map<number, number>();
  const total = frames.reduce((n, f) => n + f.rgba.length / 4, 0), step = Math.max(1, Math.floor(total / 200_000));
  let seen = 0;
  for (const f of frames) {
    for (let i = 0; i < f.rgba.length; i += 4) {
      if (seen++ % step) continue;
      const a = f.rgba[i + 3]! / 255, r = Math.round(f.rgba[i]! * a + 255 * (1 - a)), g = Math.round(f.rgba[i + 1]! * a + 255 * (1 - a)), b = Math.round(f.rgba[i + 2]! * a + 255 * (1 - a));
      const k = key15(r, g, b);
      hist.set(k, (hist.get(k) ?? 0) + 1);
    }
  }
  type Entry = { r: number; g: number; b: number; n: number };
  // Spread 5 bits over the full 0-255 range, so white stays white and black stays black.
  const up = (v: number) => (v << 3) | (v >> 2);
  const all: Entry[] = [...hist].map(([k, n]) => ({ r: up(k >> 10), g: up((k >> 5) & 31), b: up(k & 31), n }));
  let boxes: Entry[][] = [all];
  while (boxes.length < maxColors) {
    let bi = -1, best = 0;
    boxes.forEach((b, i) => { if (b.length > 1) { const sc = b.length; if (sc > best) { best = sc; bi = i; } } });
    if (bi < 0) break;
    const box = boxes[bi]!;
    const range = (c: "r" | "g" | "b") => Math.max(...box.map((e) => e[c])) - Math.min(...box.map((e) => e[c]));
    const rr = range("r"), rg = range("g"), rb = range("b");
    const ch: "r" | "g" | "b" = rr >= rg && rr >= rb ? "r" : rg >= rb ? "g" : "b";
    box.sort((a, b) => a[ch] - b[ch]);
    const half = box.reduce((s, e) => s + e.n, 0) / 2;
    let acc = 0, cut = 1;
    for (let i = 0; i < box.length - 1; i++) { acc += box[i]!.n; cut = i + 1; if (acc >= half) break; }
    boxes.splice(bi, 1, box.slice(0, cut), box.slice(cut));
  }
  boxes = boxes.filter((b) => b.length);
  const pal = new Uint8Array(boxes.length * 3);
  boxes.forEach((b, i) => {
    const n = b.reduce((s, e) => s + e.n, 0);
    pal[i * 3] = Math.round(b.reduce((s, e) => s + e.r * e.n, 0) / n);
    pal[i * 3 + 1] = Math.round(b.reduce((s, e) => s + e.g * e.n, 0) / n);
    pal[i * 3 + 2] = Math.round(b.reduce((s, e) => s + e.b * e.n, 0) / n);
  });
  return pal;
}

export function mapToPalette(rgba: Uint8ClampedArray | Uint8Array, pal: Uint8Array, cache: Map<number, number>): Uint8Array {
  const n = pal.length / 3, out = new Uint8Array(rgba.length / 4);
  for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
    const a = rgba[i + 3]! / 255, r = Math.round(rgba[i]! * a + 255 * (1 - a)), g = Math.round(rgba[i + 1]! * a + 255 * (1 - a)), b = Math.round(rgba[i + 2]! * a + 255 * (1 - a));
    const k = key15(r, g, b);
    let idx = cache.get(k);
    if (idx === undefined) {
      let bd = Infinity; idx = 0;
      for (let c = 0; c < n; c++) {
        const dr = r - pal[c * 3]!, dg = g - pal[c * 3 + 1]!, db = b - pal[c * 3 + 2]!, d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
        if (d < bd) { bd = d; idx = c; }
      }
      cache.set(k, idx);
    }
    out[p] = idx;
  }
  return out;
}

/** GIF-flavoured LZW. Returns raw bytes (not yet split into sub-blocks). */
export function lzwEncode(indices: Uint8Array, minCode: number): Uint8Array {
  const clear = 1 << minCode, eoi = clear + 1;
  const out: number[] = [];
  let cur = 0, shift = 0, size = minCode + 1, next = eoi + 1;
  const emit = (code: number) => {
    cur |= code << shift; shift += size;
    while (shift >= 8) { out.push(cur & 255); cur >>>= 8; shift -= 8; }
  };
  let table = new Map<number, number>();
  emit(clear);
  let prefix = indices[0]!;
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i]!, key = (prefix << 8) | k, hit = table.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix);
    if (next === 4096) { emit(clear); table = new Map(); next = eoi + 1; size = minCode + 1; }
    else { if (next >= 1 << size) size++; table.set(key, next++); }
    prefix = k;
  }
  emit(prefix);
  emit(eoi);
  if (shift > 0) out.push(cur & 255);
  return Uint8Array.from(out);
}

export function encodeGif(width: number, height: number, frames: GifFrame[], opts: { loop?: number } = {}): Uint8Array {
  if (!frames.length) throw new ToolError("There are no frames to put in the GIF.");
  if (width < 1 || height < 1 || width > 65535 || height > 65535) throw new ToolError("The GIF size is not valid.");
  for (const f of frames) if (f.rgba.length !== width * height * 4) throw new ToolError("The frames are not all the same size.");
  const pal = buildPalette(frames), count = pal.length / 3;
  const depth = Math.max(2, Math.ceil(Math.log2(Math.max(2, count))));
  const tableSize = 1 << depth;
  const out: number[] = [];
  const u16 = (n: number) => out.push(n & 255, (n >> 8) & 255);
  out.push(...[..."GIF89a"].map((c) => c.charCodeAt(0)));
  u16(width); u16(height);
  out.push(0x80 | 0x70 | (depth - 1), 0, 0);
  for (let i = 0; i < tableSize * 3; i++) out.push(i < pal.length ? pal[i]! : 0);
  const loop = opts.loop ?? 0;
  // No loop block at all means "play once"; a count of 1 would play twice.
  if (loop >= 0) { out.push(0x21, 0xff, 11, ...[..."NETSCAPE2.0"].map((c) => c.charCodeAt(0)), 3, 1); u16(loop); out.push(0); }
  const cache = new Map<number, number>();
  // GIF delays are whole hundredths of a second; carry the remainder so a 15 fps clip does not play slow.
  let wantMs = 0, doneCs = 0;
  for (const f of frames) {
    wantMs += f.delayMs;
    const cs = Math.max(2, Math.round(wantMs / 10) - doneCs);
    doneCs += cs;
    out.push(0x21, 0xf9, 4, 0x00); u16(cs); out.push(0, 0);
    out.push(0x2c); u16(0); u16(0); u16(width); u16(height); out.push(0);
    const data = lzwEncode(mapToPalette(f.rgba, pal, cache), depth);
    out.push(depth);
    for (let i = 0; i < data.length; i += 255) { const n = Math.min(255, data.length - i); out.push(n); for (let j = 0; j < n; j++) out.push(data[i + j]!); }
    out.push(0);
  }
  out.push(0x3b);
  return Uint8Array.from(out);
}
