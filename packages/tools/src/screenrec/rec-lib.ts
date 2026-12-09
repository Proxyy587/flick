/** Pure helpers for the screen recorder: picking a recording format, bitrates, clocks, file names, webcam placement, and a WebM duration fix. No DOM, tested in Node. */

export interface RecFormat { mime: string; ext: "mp4" | "webm"; label: string }
const CANDIDATES: { mime: string; ext: RecFormat["ext"]; label: string }[] = [
  { mime: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4", label: "MP4 (H.264)" },
  { mime: "video/mp4", ext: "mp4", label: "MP4" },
  { mime: "video/webm;codecs=vp9,opus", ext: "webm", label: "WebM (VP9)" },
  { mime: "video/webm;codecs=vp8,opus", ext: "webm", label: "WebM (VP8)" },
  { mime: "video/webm", ext: "webm", label: "WebM" },
];
/** Every format this browser can record, best first, one entry per container. */
export function recFormats(isSupported: (mime: string) => boolean): RecFormat[] {
  const out: RecFormat[] = []; for (const c of CANDIDATES) if (isSupported(c.mime) && !out.some((o) => o.ext === c.ext)) out.push(c); return out;
}

export type Quality = "high" | "medium" | "low";
export const QUALITIES: { id: Quality; label: string; hint: string }[] = [
  { id: "high", label: "High", hint: "Sharp text, larger file" },
  { id: "medium", label: "Balanced", hint: "Good for most recordings" },
  { id: "low", label: "Small file", hint: "Easy to send" },
];
/** Bits per second for a picture of `w` x `h` at `fps`. About 0.1 / 0.05 / 0.025 bits per pixel, within sane limits. */
export function bitrateFor(q: Quality, w: number, h: number, fps: number): number {
  const bpp = q === "high" ? 0.1 : q === "medium" ? 0.05 : 0.025;
  return Math.round(Math.max(500_000, Math.min(20_000_000, w * h * fps * bpp)) / 1000) * 1000;
}

/** 3725000 ms to "1:02:05"; under an hour "02:05". */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60, p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
}
export const recordingName = (d: Date, ext: string) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `flick-recording-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}.${ext}`;
};

export type Corner = "bl" | "br" | "tl" | "tr"; export type CamSize = "s" | "m" | "l";
/** Where the webcam bubble goes: a square (or circle) of `size` pixels in a corner with a margin, on a W x H picture. */
export function webcamRect(corner: Corner, size: CamSize, W: number, H: number): { x: number; y: number; d: number } {
  const d = Math.round(Math.min(W, H) * (size === "s" ? 0.16 : size === "m" ? 0.22 : 0.3)), m = Math.round(Math.min(W, H) * 0.03);
  return { d, x: corner.endsWith("l") ? m : W - d - m, y: corner.startsWith("t") ? m : H - d - m };
}
/** Largest picture no taller than `maxH` with the same aspect (even numbers, as encoders need). 0 keeps the size. */
export function fitHeight(w: number, h: number, maxH: number): { w: number; h: number } {
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  if (!maxH || h <= maxH) return { w: even(w), h: even(h) }; const k = maxH / h; return { w: even(w * k), h: even(maxH) };
}

/* ---------- WebM duration ---------- */
/** Browsers write live WebM without a duration, so players cannot show a length or seek. This adds one. Returns the input unchanged if it is not a WebM it understands. */
export function fixWebmDuration(bytes: Uint8Array, durationMs: number): Uint8Array {
  const ID = (b: number[], o: number) => b.every((v, i) => bytes[o + i] === v);
  const readSize = (o: number): { len: number; size: number; unknown: boolean } | null => {
    const first = bytes[o]; if (first === undefined || first === 0) return null;
    let len = 1, mask = 0x80; while (!(first & mask)) { len++; mask >>= 1; }
    if (len > 8 || o + len > bytes.length) return null;
    let v = first & (mask - 1), allOnes = (first & (mask - 1)) === mask - 1;
    for (let i = 1; i < len; i++) { v = v * 256 + bytes[o + i]!; if (bytes[o + i] !== 0xff) allOnes = false; }
    return { len, size: v, unknown: allOnes };
  };
  const idLen = (o: number) => { const f = bytes[o]; if (f === undefined) return 0; return f & 0x80 ? 1 : f & 0x40 ? 2 : f & 0x20 ? 3 : f & 0x10 ? 4 : 0; };
  if (!ID([0x1a, 0x45, 0xdf, 0xa3], 0) || !(durationMs > 0)) return bytes;
  let o = 4; const hs = readSize(o); if (!hs) return bytes; o += hs.len + hs.size;                    // skip the EBML header
  if (!ID([0x18, 0x53, 0x80, 0x67], o)) return bytes; o += 4; const ss = readSize(o); if (!ss) return bytes; o += ss.len;   // inside Segment
  const end = ss.unknown ? bytes.length : Math.min(bytes.length, o + ss.size);
  while (o < end) {
    const il = idLen(o); if (!il) return bytes; const sz = readSize(o + il); if (!sz || sz.unknown) return bytes;
    const bodyStart = o + il + sz.len, bodyEnd = bodyStart + sz.size;
    if (ID([0x15, 0x49, 0xa9, 0x66], o)) {                                                       // Info
      if (bodyEnd > bytes.length) return bytes;
      let p = bodyStart, scale = 1_000_000;
      while (p < bodyEnd) {                                                                     // already has a Duration? then leave it.
        const cl = idLen(p), cs = readSize(p + cl); if (!cl || !cs) return bytes;
        if (ID([0x44, 0x89], p)) return bytes;
        if (ID([0x2a, 0xd7, 0xb1], p)) { let v = 0; for (let i = 0; i < cs.size; i++) v = v * 256 + bytes[p + cl + cs.len + i]!; scale = v; }
        p += cl + cs.len + cs.size;
      }
      const dur = new Uint8Array(11); dur[0] = 0x44; dur[1] = 0x89; dur[2] = 0x88; new DataView(dur.buffer).setFloat64(3, (durationMs * 1_000_000) / scale);
      const newSize = sz.size + dur.length, head = new Uint8Array(il + 8); head.set(bytes.subarray(o, o + il), 0);
      head[il] = 0x01; for (let i = 0; i < 7; i++) head[il + 1 + i] = Math.floor(newSize / 2 ** (8 * (6 - i))) & 0xff;   // 8-byte size: never overflows
      const out = new Uint8Array(o + head.length + sz.size + dur.length + (bytes.length - bodyEnd));
      out.set(bytes.subarray(0, o), 0); out.set(head, o); out.set(bytes.subarray(bodyStart, bodyEnd), o + head.length); out.set(dur, o + head.length + sz.size); out.set(bytes.subarray(bodyEnd), o + head.length + sz.size + dur.length);
      return out;
    }
    if (ID([0x1f, 0x43, 0xb6, 0x75], o)) return bytes;                                          // reached a Cluster without finding Info
    o = bodyEnd;
  }
  return bytes;
}
