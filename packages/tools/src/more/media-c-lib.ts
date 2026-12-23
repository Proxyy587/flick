// Pure logic for the sound cleaner, the audio compressor's containers, subtitles on a picture and size targets. No DOM.
import { fft, type Audio } from "./media-a-wav";
import type { Cue } from "./tranche1-lib";

/* ---------- steady-noise removal ---------- */

const N = 2048, HOP = N / 2;
const WIN = Float64Array.from({ length: N }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / N));   // sine window twice (in and out) with half overlap adds up to exactly 1
export interface CleanOpts { strength: number; rumble: boolean }
/**
 * Learns the steady background (hiss, hum, fan) from the quietest moments and turns those frequencies down.
 * Both channels go through one transform as a complex signal and share one gain, so the stereo picture does not wobble.
 */
export async function denoise(a: Audio, o: CleanOpts, tick?: (done: number) => void | Promise<void>): Promise<Audio> {
  const len = a.channels[0]?.length ?? 0, L = a.channels[0] ?? new Float32Array(0), R = a.channels[1] ?? null, count = Math.ceil(len / HOP) + 1, half = N / 2;
  if (len < N * 4) return a;
  const re = new Float64Array(N), im = new Float64Array(N), power = new Float64Array(half + 1), s = Math.min(1, Math.max(0, o.strength));
  const load = (f: number) => { const at = (f - 1) * HOP; for (let i = 0; i < N; i++) { const p = at + i, w = WIN[i]!; re[i] = p >= 0 && p < len ? L[p]! * w : 0; im[i] = R && p >= 0 && p < len ? R[p]! * w : 0; } fft(re, im); };
  const measure = () => { for (let k = 0; k <= half; k++) { const m = (N - k) % N; power[k] = (re[k]! ** 2 + im[k]! ** 2 + re[m]! ** 2 + im[m]! ** 2) / 2; } };
  // 1. The quietest frames, skipping digital silence, which says nothing about the noise.
  const level = new Float64Array(count);
  for (let f = 0; f < count; f++) { let e = 0; const at = (f - 1) * HOP; for (let i = Math.max(0, at); i < Math.min(len, at + N); i += 4) e += L[i]! ** 2 + (R ? R[i]! ** 2 : 0); level[f] = e; }
  const live = Array.from(level.keys()).filter((f) => f > 1 && f < count - 3 && level[f]! > 1e-7).sort((x, y) => level[x]! - level[y]!), quiet = live.slice(0, Math.max(4, Math.min(400, Math.floor(live.length * 0.1))));
  if (live.length < 8) return a;
  const noise = new Float64Array(half + 1); for (const f of quiet) { load(f); measure(); for (let k = 0; k <= half; k++) noise[k]! += power[k]! / quiet.length; }
  // 2. Every frame: keep what stands above the noise. Gains fall slowly and rise fast, so words keep their starts and nothing twinkles.
  const outL = new Float32Array(len), outR = R ? new Float32Array(len) : null, gain = new Float64Array(half + 1).fill(1), g2 = new Float64Array(half + 1), floor = 1 - 0.94 * s, over = 1 + 3 * s, hz = a.sampleRate / N;
  for (let f = 0; f < count; f++) {
    load(f); measure();
    for (let k = 0; k <= half; k++) { const want = Math.max(floor, Math.sqrt(Math.max(0, 1 - (over * noise[k]!) / (power[k]! + 1e-20)))); g2[k] = want > gain[k]! ? 0.3 * gain[k]! + 0.7 * want : 0.65 * gain[k]! + 0.35 * want; }
    for (let k = 0; k <= half; k++) {
      let g = (g2[Math.max(0, k - 1)]! + 2 * g2[k]! + g2[Math.min(half, k + 1)]!) / 4; gain[k] = g2[k]!;
      if (o.rumble) { const h = k * hz; if (h < 70) g *= (h / 70) ** 2; }
      re[k]! *= g; im[k]! *= g; if (k && k < half) { re[N - k]! *= g; im[N - k]! *= g; }
    }
    // Inverse transform by conjugation: conj(fft(conj(x))) / N.
    for (let i = 0; i < N; i++) im[i] = -im[i]!; fft(re, im);
    const at = (f - 1) * HOP; for (let i = 0; i < N; i++) { const p = at + i; if (p < 0 || p >= len) continue; const w = WIN[i]! / N; outL[p]! += re[i]! * w; if (outR) outR[p]! -= im[i]! * w; }
    if (f % 256 === 255) await tick?.(f / count);
  }
  return { sampleRate: a.sampleRate, channels: outR ? [outL, outR, ...a.channels.slice(2)] : [outL] };
}

/* ---------- containers for compressed sound ---------- */

export interface Packet { data: Uint8Array; samples: number }
const join = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const u32 = (...v: number[]) => { const b = new Uint8Array(v.length * 4), d = new DataView(b.buffer); v.forEach((x, i) => d.setUint32(i * 4, x >>> 0)); return b; };
const u16 = (...v: number[]) => { const b = new Uint8Array(v.length * 2), d = new DataView(b.buffer); v.forEach((x, i) => d.setUint16(i * 2, x)); return b; };
const box = (type: string, ...c: Uint8Array[]) => { const body = join(c); return join([u32(body.length + 8), ascii(type), body]); };
const desc = (tag: number, body: Uint8Array) => join([Uint8Array.of(tag, 0x80 | ((body.length >> 21) & 127), 0x80 | ((body.length >> 14) & 127), 0x80 | ((body.length >> 7) & 127), body.length & 127), body]);
/** The two bytes that tell a player how AAC-LC packets were made. */
export function aacConfig(rate: number, channels: number): Uint8Array { const i = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000].indexOf(rate); if (i < 0) throw new Error(`AAC has no ${rate} Hz mode`); return Uint8Array.of((2 << 3) | (i >> 1), ((i & 1) << 7) | (channels << 3)); }
/** AAC packets in an .m4a file that Apple, Windows and Android players open. `skip` samples of encoder warm-up are hidden with an edit list. */
export function muxM4a(packets: Packet[], o: { sampleRate: number; channels: number; bitrate: number; config: Uint8Array; skip?: number }): Uint8Array {
  const total = packets.reduce((n, p) => n + p.samples, 0), skip = Math.min(o.skip ?? 0, total), size = packets.reduce((n, p) => n + p.data.length, 0), matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
  const runs: [number, number][] = []; for (const p of packets) { const l = runs.at(-1); if (l && l[1] === p.samples) l[0]++; else runs.push([1, p.samples]); }
  const esds = box("esds", u32(0), desc(3, join([Uint8Array.of(0, 1, 0), desc(4, join([Uint8Array.of(0x40, 0x15, 0, 0, 0), u32(o.bitrate, o.bitrate), desc(5, o.config)])), desc(6, Uint8Array.of(2))])));
  const mp4a = box("mp4a", new Uint8Array(6), u16(1), u32(0, 0), u16(o.channels, 16, 0, 0), u32(o.sampleRate * 65536), esds), ftyp = box("ftyp", ascii("M4A "), u32(0x200), ascii("M4A mp42isom"));
  const moov = (at: number) => box("moov",
    box("mvhd", u32(0, 0, 0, o.sampleRate, total - skip, 0x10000), u16(0x100, 0), u32(0, 0), matrix, u32(0, 0, 0, 0, 0, 0, 2)),
    box("trak", box("tkhd", u32(7, 0, 0, 1, 0, total - skip, 0, 0), u16(0, 0, 0x100, 0), matrix, u32(0, 0)), box("edts", box("elst", u32(0, 1, total - skip, skip, 0x10000))),
      box("mdia", box("mdhd", u32(0, 0, 0, o.sampleRate, total), u16(0x55c4, 0)), box("hdlr", u32(0, 0), ascii("soun"), u32(0, 0, 0), Uint8Array.of(0)),
        box("minf", box("smhd", u32(0, 0)), box("dinf", box("dref", u32(0, 1), box("url ", u32(1)))),
          box("stbl", box("stsd", u32(0, 1), mp4a), box("stts", u32(0, runs.length, ...runs.flat())), box("stsc", u32(0, 1, 1, packets.length, 1)), box("stsz", u32(0, 0, packets.length), u32(...packets.map((p) => p.data.length))), box("stco", u32(0, 1, at)))))));
  const at = ftyp.length + moov(0).length + 8; return join([ftyp, moov(at), u32(size + 8), ascii("mdat"), ...packets.map((p) => p.data)]);
}

const OGG = Uint32Array.from({ length: 256 }, (_, i) => { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; return r >>> 0; });
/** Opus packets in an .ogg file. Opus always counts time at 48,000 per second. */
export function muxOgg(packets: Packet[], o: { channels: number; sampleRate: number; skip: number }): Uint8Array {
  const pages: Uint8Array[] = [], le = (n: number, bytes: number) => Uint8Array.from({ length: bytes }, (_, i) => Math.floor(n / 2 ** (8 * i)) & 255); let seq = 0;
  const page = (list: Uint8Array[], flags: number, granule: number) => {
    const lace: number[] = []; for (const p of list) { let n = p.length; while (n >= 255) { lace.push(255); n -= 255; } lace.push(n); }
    const pg = join([ascii("OggS"), Uint8Array.of(0, flags), le(granule, 8), le(0x464c4b31, 4), le(seq++, 4), new Uint8Array(4), Uint8Array.of(lace.length), Uint8Array.from(lace), ...list]);
    let c = 0; for (const b of pg) c = ((c << 8) ^ OGG[((c >>> 24) ^ b) & 255]!) >>> 0; pg.set(le(c, 4), 22); pages.push(pg);
  };
  page([join([ascii("OpusHead"), Uint8Array.of(1, o.channels), le(o.skip, 2), le(o.sampleRate, 4), Uint8Array.of(0, 0, 0)])], 2, 0);
  page([join([ascii("OpusTags"), le(5, 4), ascii("Flick"), le(0, 4)])], 0, 0);
  let cur: Uint8Array[] = [], segs = 0, granule = 0, held = 0;
  packets.forEach((p, i) => { const need = Math.floor(p.data.length / 255) + 1; if (cur.length && (segs + need > 255 || held >= 48000)) { page(cur, 0, granule); cur = []; segs = 0; held = 0; } cur.push(p.data); segs += need; granule += p.samples; held += p.samples; if (i === packets.length - 1) page(cur, 4, granule); });
  return join(pages);
}

/* ---------- fitting a video into a size ---------- */

export interface SizePlan { bitrate: number; audio: number; maxSide: number }
/** Bits to spend so the file lands just under `bytes`, and a picture size those bits can still fill. Null when the video is too long for that size. */
export function sizePlan(bytes: number, seconds: number, side: number, sound: boolean): SizePlan | null {
  const all = (bytes * 8 * 0.92) / Math.max(0.5, seconds), audio = sound ? Math.round(Math.min(128_000, Math.max(32_000, all * 0.12))) : 0, bitrate = Math.floor(Math.min(20_000_000, all - audio));
  if (bitrate < 90_000) return null;
  const fit = bitrate >= 5_000_000 ? 1920 : bitrate >= 2_200_000 ? 1280 : bitrate >= 1_100_000 ? 960 : bitrate >= 600_000 ? 854 : bitrate >= 300_000 ? 640 : 426; return { bitrate, audio, maxSide: Math.min(side, fit) };
}

/* ---------- subtitles ---------- */

export interface SubStyle { size: number; color: string; back: "box" | "outline"; place: "bottom" | "top"; font: string }
export const cuesAt = (cues: Cue[], ms: number) => cues.filter((c) => ms >= c.start && ms < c.end);
/** SRT and WebVTT carry small tags such as <i>; pictures show plain words. */
export const plainCue = (s: string) => s.replace(/<[^>]*>|\{\\[^}]*\}/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
export function wrapLines(text: string, max: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const line of text.split("\n")) { let cur = ""; for (const w of line.split(/\s+/).filter(Boolean)) { const t = cur ? `${cur} ${w}` : w; if (cur && measure(t) > max) { out.push(cur); cur = w; } else cur = t; } if (cur) out.push(cur); }
  return out;
}
type Ctx2d = Pick<CanvasRenderingContext2D, "save" | "restore" | "measureText" | "fillText" | "strokeText" | "fillRect" | "beginPath" | "fill"> & { font: string; fillStyle: unknown; strokeStyle: unknown; lineWidth: number; textAlign: string; textBaseline: string; lineJoin: string; setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void; roundRect?: (x: number, y: number, w: number, h: number, r: number) => void };
/** Draws the captions for one moment. The preview and the exported film both use this, so they always match. */
export function drawCaptions(g: Ctx2d, w: number, h: number, ms: number, cues: Cue[], s: SubStyle) {
  const now = cuesAt(cues, ms); if (!now.length) return;
  const px = Math.max(10, Math.round((Math.min(w, h) * s.size) / 100)), lh = Math.round(px * 1.32), pad = Math.round(px * 0.35);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.font = `600 ${px}px ${s.font}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  const lines = now.flatMap((c) => wrapLines(plainCue(c.text), w * 0.86, (t) => g.measureText(t).width)), top = s.place === "top" ? h * 0.06 : h * 0.94 - lines.length * lh;
  lines.forEach((t, i) => {
    const y = top + i * lh + lh / 2, tw = g.measureText(t).width;
    if (s.back === "box") { g.fillStyle = "rgba(0,0,0,.72)"; if (g.roundRect) { g.beginPath(); g.roundRect(w / 2 - tw / 2 - pad, y - lh / 2, tw + pad * 2, lh, px * 0.18); g.fill(); } else g.fillRect(w / 2 - tw / 2 - pad, y - lh / 2, tw + pad * 2, lh); }
    else { g.strokeStyle = "rgba(0,0,0,.9)"; g.lineWidth = Math.max(2, px * 0.16); g.strokeText(t, w / 2, y); }
    g.fillStyle = s.color; g.fillText(t, w / 2, y);
  });
  g.restore();
}
