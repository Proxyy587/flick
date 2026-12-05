import { zlibSync } from "fflate";
import { ToolError } from "@gizmobit/core";

/** Decoded audio: one Float32Array per channel, samples in -1..1. */
export interface Audio { sampleRate: number; channels: Float32Array[] }

/** Refuse buffers that would use all of the user's memory (about 800 MB of floats). */
export const MAX_SAMPLES = 200_000_000;

export const frames = (a: Audio) => a.channels[0]?.length ?? 0;
export const duration = (a: Audio) => (a.sampleRate ? frames(a) / a.sampleRate : 0);
export function makeAudio(sampleRate: number, channelCount: number, length: number): Audio {
  if (length * channelCount > MAX_SAMPLES) throw new ToolError("That would be too much audio to hold in memory. Try a shorter length.");
  return { sampleRate, channels: Array.from({ length: channelCount }, () => new Float32Array(length)) };
}

const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));

export function isWav(b: Uint8Array): boolean {
  return b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WAVE";
}

export interface WavFacts { format: "PCM" | "float"; bits: number; channels: number; sampleRate: number; frames: number }

/** Read a RIFF/WAVE file: PCM 8/16/24/32-bit, float 32/64, WAVE_FORMAT_EXTENSIBLE. */
export function readWav(bytes: Uint8Array): Audio & { facts: WavFacts } {
  if (!isWav(bytes)) throw new ToolError("This is not a WAV file.");
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 12, fmt: { tag: number; ch: number; rate: number; bits: number; align: number } | null = null;
  let dataStart = -1, dataLen = 0;
  while (pos + 8 <= bytes.length) {
    const id = ascii(bytes, pos, 4);
    let size = dv.getUint32(pos + 4, true);
    const body = pos + 8;
    if (id === "fmt " && body + 16 <= bytes.length) {
      let tag = dv.getUint16(body, true);
      if (tag === 0xfffe && size >= 26 && body + 26 <= bytes.length) tag = dv.getUint16(body + 24, true);
      fmt = { tag, ch: dv.getUint16(body + 2, true), rate: dv.getUint32(body + 4, true), align: dv.getUint16(body + 12, true), bits: dv.getUint16(body + 14, true) };
    } else if (id === "data") {
      if (size > bytes.length - body) size = bytes.length - body; // streamed or truncated files
      dataStart = body; dataLen = size;
      if (fmt) break;
    }
    pos = body + size + (size & 1);
  }
  if (!fmt) throw new ToolError("This WAV file has no format header, so it may be damaged.");
  if (dataStart < 0) throw new ToolError("This WAV file has no audio data.");
  const { tag, ch, rate, bits } = fmt;
  if (ch < 1 || rate < 1) throw new ToolError("This WAV file has an invalid header.");
  const isFloat = tag === 3;
  if (!(tag === 1 || isFloat) || ![8, 16, 24, 32, 64].includes(bits) || (isFloat && bits !== 32 && bits !== 64) || (!isFloat && bits === 64)) {
    throw new ToolError(`This WAV uses an encoding Gizmobit cannot read (format ${tag}, ${bits}-bit). Convert it to PCM first.`);
  }
  const bps = bits / 8, n = Math.floor(dataLen / (bps * ch));
  const out = makeAudio(rate, ch, n);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const o = dataStart + (i * ch + c) * bps;
      let v: number;
      if (isFloat) v = bits === 32 ? dv.getFloat32(o, true) : dv.getFloat64(o, true);
      else if (bits === 8) v = (bytes[o]! - 128) / 128;
      else if (bits === 16) v = dv.getInt16(o, true) / 32768;
      else if (bits === 24) v = ((dv.getUint8(o) | (dv.getUint8(o + 1) << 8) | (dv.getInt8(o + 2) << 16))) / 8388608;
      else v = dv.getInt32(o, true) / 2147483648;
      out.channels[c]![i] = Number.isFinite(v) ? v : 0;
    }
  }
  return { ...out, facts: { format: isFloat ? "float" : "PCM", bits, channels: ch, sampleRate: rate, frames: n } };
}

export type WavBits = 16 | 24 | 32;
/** Write a WAV. 16 and 24 are integer PCM (clipped), 32 is 32-bit float. */
export function writeWav(a: Audio, bits: WavBits = 16): Uint8Array {
  const ch = a.channels.length, n = frames(a);
  if (!ch) throw new ToolError("There is no audio to save.");
  const bps = bits / 8, dataLen = n * ch * bps;
  if (dataLen + 44 > 0xffffffff) throw new ToolError("That is too long for a WAV file (over 4 GB).");
  const out = new Uint8Array(44 + dataLen), dv = new DataView(out.buffer);
  const tag = (o: number, s: string) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
  tag(0, "RIFF"); dv.setUint32(4, 36 + dataLen, true); tag(8, "WAVE"); tag(12, "fmt ");
  dv.setUint32(16, 16, true); dv.setUint16(20, bits === 32 ? 3 : 1, true); dv.setUint16(22, ch, true);
  dv.setUint32(24, a.sampleRate, true); dv.setUint32(28, a.sampleRate * ch * bps, true);
  dv.setUint16(32, ch * bps, true); dv.setUint16(34, bits, true); tag(36, "data"); dv.setUint32(40, dataLen, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++, o += bps) {
      const s = a.channels[c]![i]!;
      if (bits === 32) { dv.setFloat32(o, s, true); continue; }
      const x = s > 1 ? 1 : s < -1 ? -1 : s;
      if (bits === 16) dv.setInt16(o, Math.round(x < 0 ? x * 32768 : x * 32767), true);
      else {
        const v = Math.round(x < 0 ? x * 8388608 : x * 8388607);
        dv.setUint8(o, v & 255); dv.setUint8(o + 1, (v >> 8) & 255); dv.setUint8(o + 2, (v >> 16) & 255);
      }
    }
  }
  return out;
}

/* ---------- small helpers other tools can reuse ---------- */

export const mixToMono = (a: Audio): Float32Array => {
  const n = frames(a), out = new Float32Array(n), k = a.channels.length;
  for (const c of a.channels) for (let i = 0; i < n; i++) out[i]! += c[i]! / k;
  return out;
};
export const peakOf = (a: Audio): number => {
  let p = 0;
  for (const c of a.channels) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]!); if (v > p) p = v; }
  return p;
};
export const rmsOf = (a: Audio): number => {
  let s = 0, n = 0;
  for (const c of a.channels) { for (let i = 0; i < c.length; i++) s += c[i]! * c[i]!; n += c.length; }
  return n ? Math.sqrt(s / n) : 0;
};
export const toDb = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
export const fromDb = (db: number) => Math.pow(10, db / 20);
export const fmtDb = (x: number) => (x > 0 ? `${toDb(x).toFixed(1)} dBFS` : "silence");
export const countClipped = (a: Audio) => {
  let n = 0;
  for (const c of a.channels) for (let i = 0; i < c.length; i++) if (Math.abs(c[i]!) > 1) n++;
  return n;
};
export const mapChannels = (a: Audio, fn: (c: Float32Array, i: number) => Float32Array): Audio => ({ sampleRate: a.sampleRate, channels: a.channels.map(fn) });
export const sliceAudio = (a: Audio, from: number, to: number): Audio =>
  mapChannels(a, (c) => c.slice(Math.max(0, Math.floor(from)), Math.max(0, Math.min(c.length, Math.floor(to)))));

/** Linear-interpolation resample by playback ratio: output[i] = input[i * ratio]. ratio 2 = twice as fast, half as long. */
export function resampleByRatio(x: Float32Array, ratio: number): Float32Array {
  if (!(ratio > 0)) throw new ToolError("The speed must be greater than zero.");
  const n = Math.floor(x.length / ratio), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * ratio, j = Math.floor(p), f = p - j, a = x[j]!, b = j + 1 < x.length ? x[j + 1]! : a;
    out[i] = a + (b - a) * f;
  }
  return out;
}
/** Convert to another sample rate (linear interpolation, with a plain average first when shrinking a lot). */
export function changeSampleRate(a: Audio, rate: number): Audio {
  if (rate === a.sampleRate) return a;
  return { sampleRate: rate, channels: a.channels.map((c) => resampleByRatio(c, a.sampleRate / rate)) };
}
/** Fit channel count: mono is copied up, extra channels wrap, surplus channels are averaged into the first ones. */
export function toChannelCount(a: Audio, count: number): Audio {
  const k = a.channels.length;
  if (k === count) return a;
  if (count === 1) return { sampleRate: a.sampleRate, channels: [mixToMono(a)] };
  return { sampleRate: a.sampleRate, channels: Array.from({ length: count }, (_, i) => a.channels[i % k]!) };
}

/** Peak (min/max) per bucket, for waveform pictures. */
export function computePeaks(x: Float32Array, buckets: number): { min: Float32Array; max: Float32Array } {
  const min = new Float32Array(buckets), max = new Float32Array(buckets);
  const n = x.length;
  for (let b = 0; b < buckets; b++) {
    const s = Math.floor((b * n) / buckets), e = Math.max(s + 1, Math.floor(((b + 1) * n) / buckets));
    let lo = 0, hi = 0;
    if (s < n) { lo = Infinity; hi = -Infinity; for (let i = s; i < Math.min(e, n); i++) { const v = x[i]!; if (v < lo) lo = v; if (v > hi) hi = v; } }
    min[b] = lo; max[b] = hi;
  }
  return { min, max };
}

/* ---------- FFT ---------- */

/** In-place radix-2 FFT. Length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n & (n - 1)) throw new Error("FFT length must be a power of two");
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang), h = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < h; k++) {
        const a = i + k, b = a + h;
        const tr = re[b]! * cr - im[b]! * ci, ti = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - tr; im[b] = im[a]! - ti; re[a]! += tr; im[a]! += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
export const hann = (n: number) => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

/** Magnitude spectrum (n/2 bins) of one Hann-windowed frame starting at `start`; samples past the end count as zero. */
export function frameSpectrum(x: Float32Array, start: number, size: number, win: Float64Array): Float64Array {
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let i = 0; i < size; i++) { const v = x[start + i]; re[i] = v === undefined ? 0 : v * win[i]!; }
  fft(re, im);
  const out = new Float64Array(size / 2);
  for (let i = 0; i < out.length; i++) out[i] = Math.hypot(re[i]!, im[i]!);
  return out;
}

/**
 * Strongest frequency in Hz, from the power spectrum averaged over up to 32 frames, or null for silence.
 * Uses parabolic interpolation between bins, and ignores everything under 20 Hz.
 */
export function dominantFrequency(x: Float32Array, sampleRate: number, size = 8192): number | null {
  if (x.length < 64) return null;
  while (size > x.length * 2 && size > 64) size >>= 1;
  const win = hann(size), count = Math.max(1, Math.min(32, Math.floor(x.length / size) || 1));
  const avg = new Float64Array(size / 2);
  for (let f = 0; f < count; f++) {
    const start = count === 1 ? Math.max(0, Math.floor((x.length - size) / 2)) : Math.floor((f * Math.max(0, x.length - size)) / (count - 1));
    const m = frameSpectrum(x, start, size, win);
    for (let i = 0; i < avg.length; i++) avg[i]! += m[i]! * m[i]!;
  }
  const lo = Math.max(1, Math.ceil((20 * size) / sampleRate));
  let best = lo;
  for (let i = lo; i < avg.length - 1; i++) if (avg[i]! > avg[best]!) best = i;
  if (!(avg[best]! > 1e-9)) return null;
  const a = Math.log(avg[best - 1]! + 1e-30), b = Math.log(avg[best]! + 1e-30), c = Math.log(avg[best + 1]! + 1e-30);
  const den = a - 2 * b + c, shift = den === 0 ? 0 : (0.5 * (a - c)) / den;
  return ((best + Math.max(-1, Math.min(1, shift))) * sampleRate) / size;
}

/* ---------- PNG (RGB, no canvas needed) ---------- */

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]!) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** Encode packed RGB pixels (width*height*3 bytes) as a PNG. */
export function encodePng(rgb: Uint8Array, width: number, height: number): Uint8Array {
  if (rgb.length !== width * height * 3) throw new Error("Pixel buffer does not match the size");
  const raw = new Uint8Array((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  const idat = zlibSync(raw, { level: 6 });
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13), hv = new DataView(ihdr.buffer);
  hv.setUint32(0, width); hv.setUint32(4, height); ihdr[8] = 8; ihdr[9] = 2;
  const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/* ---------- decoding any audio file ---------- */

/** Decode a file to samples. WAV is read directly (works anywhere); everything else needs the browser's decoder. */
export async function decodeAudio(bytes: Uint8Array, name = "this file"): Promise<Audio> {
  if (isWav(bytes)) {
    try { const w = readWav(bytes); return { sampleRate: w.sampleRate, channels: w.channels }; }
    catch (e) { if (typeof AudioContext === "undefined") throw e; }
  }
  const Ctx = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
  if (!Ctx) throw new ToolError("This browser cannot decode audio here. Try a recent Chrome, Edge, Firefox or Safari, or use a WAV file.");
  const ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(bytes.slice().buffer as ArrayBuffer);
    if (buf.length * buf.numberOfChannels > MAX_SAMPLES) throw new ToolError(`${name} is too long to process in memory.`);
    return { sampleRate: buf.sampleRate, channels: Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i).slice()) };
  } catch (e) {
    if (e instanceof ToolError) throw e;
    throw new ToolError(`${name} could not be decoded as audio. It may be damaged, or its format is not supported by this browser.`);
  } finally { void ctx.close?.(); }
}

/* ---------- tags ---------- */

const decodeText = (b: Uint8Array, enc: number): string => {
  const label = enc === 1 ? "utf-16" : enc === 2 ? "utf-16be" : enc === 3 ? "utf-8" : "windows-1252";
  let s = b;
  if (enc === 1 && b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) s = b.subarray(2);
  const d = enc === 1 && b[0] === 0xfe && b[1] === 0xff ? new TextDecoder("utf-16be").decode(b.subarray(2)) : new TextDecoder(enc === 1 ? "utf-16le" : label).decode(s);
  return d.replace(/\u0000+$/g, "").replace(/\u0000/g, " / ").trim();
};
const ID3_NAMES: Record<string, string> = {
  TIT2: "title", TT2: "title", TPE1: "artist", TP1: "artist", TALB: "album", TAL: "album", TYER: "year", TYE: "year", TDRC: "year",
  TRCK: "track", TRK: "track", TCON: "genre", TCO: "genre", TCOM: "composer", TCM: "composer", TPE2: "album artist", TP2: "album artist",
};
/** Read ID3v2 text tags (v2.2, v2.3, v2.4) from the start of a file. Returns {} when there is none. */
export function parseId3v2(b: Uint8Array): Record<string, string> {
  const tags: Record<string, string> = {};
  if (b.length < 10 || ascii(b, 0, 3) !== "ID3") return tags;
  const ver = b[3]!, size = ((b[6]! & 127) << 21) | ((b[7]! & 127) << 14) | ((b[8]! & 127) << 7) | (b[9]! & 127);
  if (ver < 2 || ver > 4) return tags;
  const end = Math.min(b.length, 10 + size), idLen = ver === 2 ? 3 : 4, hdr = ver === 2 ? 6 : 10;
  let p = 10;
  while (p + hdr <= end) {
    const id = ascii(b, p, idLen);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    let len: number;
    if (ver === 2) len = (b[p + 3]! << 16) | (b[p + 4]! << 8) | b[p + 5]!;
    else if (ver === 4) len = ((b[p + 4]! & 127) << 21) | ((b[p + 5]! & 127) << 14) | ((b[p + 6]! & 127) << 7) | (b[p + 7]! & 127);
    else len = ((b[p + 4]! << 24) | (b[p + 5]! << 16) | (b[p + 6]! << 8) | b[p + 7]!) >>> 0;
    const body = b.subarray(p + hdr, Math.min(end, p + hdr + len));
    if (len === 0 || p + hdr + len > end) break;
    const name = ID3_NAMES[id];
    if (name && body.length > 1 && !tags[name]) {
      let v = decodeText(body.subarray(1), body[0]!);
      if (name === "genre") v = v.replace(/^\((\d+)\)/, "").trim() || v;
      if (v) tags[name] = v;
    } else if ((id === "COMM" || id === "COM") && body.length > 4 && !tags.comment) {
      const enc = body[0]!, wide = enc === 1 || enc === 2, rest = body.subarray(4);
      let t = -1;
      for (let i = 0; i < rest.length - (wide ? 1 : 0); i += wide ? 2 : 1) if (rest[i] === 0 && (!wide || rest[i + 1] === 0)) { t = i; break; }
      const v = decodeText(t < 0 ? rest : rest.subarray(t + (wide ? 2 : 1)), enc);
      if (v) tags.comment = v;
    }
    p += hdr + len;
  }
  return tags;
}
const INFO_NAMES: Record<string, string> = {
  INAM: "title", IART: "artist", IPRD: "album", ICRD: "year", IGNR: "genre", ICMT: "comment", ISFT: "software", ICOP: "copyright", ITRK: "track", IENG: "engineer",
};
/** Read RIFF LIST/INFO text tags from a WAV file. */
export function parseRiffInfo(b: Uint8Array): Record<string, string> {
  const tags: Record<string, string> = {};
  if (!isWav(b)) return tags;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 12;
  while (p + 8 <= b.length) {
    const id = ascii(b, p, 4), size = dv.getUint32(p + 4, true), body = p + 8;
    if (id === "LIST" && ascii(b, body, 4) === "INFO") {
      let q = body + 4; const end = Math.min(b.length, body + size);
      while (q + 8 <= end) {
        const sid = ascii(b, q, 4), sl = dv.getUint32(q + 4, true), name = INFO_NAMES[sid];
        if (name) { const v = decodeText(b.subarray(q + 8, Math.min(end, q + 8 + sl)), 3); if (v) tags[name] = v; }
        q += 8 + sl + (sl & 1);
      }
    }
    p = body + size + (size & 1);
  }
  return tags;
}

/** Name a container from its first bytes. */
export function sniffAudioFormat(b: Uint8Array): string {
  const s4 = ascii(b, 0, 4);
  if (isWav(b)) return "WAV (RIFF)";
  if (s4 === "fLaC") return "FLAC";
  if (s4 === "OggS") return "Ogg";
  if (s4 === "FORM" && /^(AIFF|AIFC)$/.test(ascii(b, 8, 4))) return "AIFF";
  if (ascii(b, 4, 4) === "ftyp") return /^M4A|^M4B/.test(ascii(b, 8, 4)) ? "M4A (MPEG-4 audio)" : "MP4 / MPEG-4";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "WebM / Matroska";
  if (s4.startsWith("ID3") || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0)) return "MP3 (MPEG audio)";
  if (b[0] === 0xff && (b[1]! & 0xf6) === 0xf0) return "AAC (ADTS)";
  return "unknown";
}
