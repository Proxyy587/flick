import { ToolError } from "@gizmobit/core";
import {
  changeSampleRate, frames, fromDb, hann, makeAudio, mapChannels, mixToMono, peakOf, resampleByRatio, sliceAudio, toChannelCount,
  type Audio,
} from "./media-a-wav";

/* ---------- gain and fades ---------- */

export type FadeCurve = "linear" | "smooth" | "exponential";
/** Fade position 0..1 -> gain 0..1. */
export const fadeShape = (t: number, curve: FadeCurve): number => {
  const x = Math.min(1, Math.max(0, t));
  return curve === "smooth" ? 0.5 - 0.5 * Math.cos(Math.PI * x) : curve === "exponential" ? x * x : x;
};

/** Multiply by a gain and apply a fade in and a fade out (seconds). Samples may exceed 1; the WAV writer clips them. */
export function applyGainFades(a: Audio, gain: number, fadeIn: number, fadeOut: number, curve: FadeCurve = "linear"): Audio {
  const n = frames(a), fi = Math.min(n, Math.round(fadeIn * a.sampleRate)), fo = Math.min(n, Math.round(fadeOut * a.sampleRate));
  return mapChannels(a, (c) => {
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let g = gain;
      if (i < fi) g *= fadeShape(i / fi, curve);
      if (i >= n - fo) g *= fadeShape((n - 1 - i) / fo, curve);
      o[i] = c[i]! * g;
    }
    return o;
  });
}

export function normalizePeak(a: Audio, targetDb: number): { audio: Audio; gainDb: number } {
  const p = peakOf(a);
  if (p === 0) throw new ToolError("This audio is completely silent, so there is nothing to normalise.");
  const g = fromDb(targetDb) / p;
  return { audio: applyGainFades(a, g, 0, 0), gainDb: 20 * Math.log10(g) };
}

export const reverseAudio = (a: Audio): Audio => mapChannels(a, (c) => c.slice().reverse());

export function trimAudio(a: Audio, startSec: number, endSec: number): Audio {
  const total = frames(a) / a.sampleRate, end = endSec > 0 ? Math.min(endSec, total) : total;
  if (startSec < 0) throw new ToolError("The start time cannot be negative.");
  if (startSec >= total) throw new ToolError(`The start time is past the end of the audio (${total.toFixed(2)} s long).`);
  if (end <= startSec) throw new ToolError("The end time must be after the start time.");
  return sliceAudio(a, Math.round(startSec * a.sampleRate), Math.round(end * a.sampleRate));
}

/* ---------- speed, tempo, pitch ---------- */

/** Play faster or slower; pitch follows. factor 2 = double speed, half the length. */
export function changeSpeed(a: Audio, factor: number): Audio {
  if (!(factor > 0)) throw new ToolError("The speed must be greater than zero.");
  return mapChannels(a, (c) => resampleByRatio(c, factor));
}

/**
 * Waveform-similarity overlap-add time stretch. rate 2 = twice as fast (half as long) with the pitch unchanged.
 * Best match is chosen on the mono mix, then the same offsets are applied to every channel.
 */
export function timeStretch(a: Audio, rate: number): Audio {
  if (!(rate > 0)) throw new ToolError("The tempo must be greater than zero.");
  const n = frames(a);
  if (Math.abs(rate - 1) < 1e-9 || n === 0) return a;
  const N = Math.max(256, 2 * Math.round((a.sampleRate * 0.03) / 2)), Hs = N / 2, tol = Math.floor(N / 4), stride = 4;
  const win = hann(N), mono = mixToMono(a);
  const outLen = Math.max(1, Math.round(n / rate));
  const out = a.channels.map(() => new Float32Array(outLen + N)), norm = new Float32Array(outLen + N);
  let prev = 0;
  for (let k = 0; ; k++) {
    const outPos = k * Hs;
    if (outPos >= outLen) break;
    const nominal = Math.round(outPos * rate);
    if (nominal >= n) break;
    let pos = 0;
    if (k > 0) {
      const ref = prev + Hs, lo = Math.max(0, nominal - tol), hi = Math.min(n - 1, nominal + tol);
      let best = Infinity; pos = Math.min(Math.max(nominal, lo), hi);
      for (let cand = lo; cand <= hi; cand++) {
        let d = 0;
        for (let i = 0; i < Hs; i += stride) {
          const x = mono[cand + i] ?? 0, y = mono[ref + i] ?? 0;
          d += (x - y) * (x - y);
          if (d >= best) break;
        }
        if (d < best) { best = d; pos = cand; }
      }
    }
    for (let i = 0; i < N; i++) {
      const w = win[i]!, idx = outPos + i;
      norm[idx]! += w;
      for (let c = 0; c < out.length; c++) out[c]![idx]! += w * (a.channels[c]![pos + i] ?? 0);
    }
    prev = pos;
  }
  return { sampleRate: a.sampleRate, channels: out.map((o) => { for (let i = 0; i < outLen; i++) if (norm[i]! > 1e-3) o[i]! /= norm[i]!; return o.slice(0, outLen); }) };
}

/** Shift pitch by semitones, keeping the length: stretch by the ratio, then resample back. */
export function pitchShift(a: Audio, semitones: number): Audio {
  if (semitones === 0) return a;
  const r = Math.pow(2, semitones / 12), n = frames(a);
  const stretched = timeStretch(a, 1 / r);
  const out = mapChannels(stretched, (c) => resampleByRatio(c, r));
  return mapChannels(out, (c) => { const o = new Float32Array(n); o.set(c.subarray(0, n)); return o; });
}

/* ---------- silence ---------- */

export interface SilenceResult { audio: Audio; removedSeconds: number; regions: number }
/** Cut out quiet stretches. A stretch is quiet when every channel stays under thresholdDb for at least minSilence seconds; `keep` seconds of it stay on each side. */
export function removeSilence(a: Audio, thresholdDb: number, minSilence: number, keep: number): SilenceResult {
  const n = frames(a), sr = a.sampleRate, thr = fromDb(thresholdDb), block = Math.max(1, Math.round(sr * 0.01));
  const blocks = Math.ceil(n / block), quiet = new Uint8Array(blocks);
  for (let b = 0; b < blocks; b++) {
    let m = 0; const e = Math.min(n, (b + 1) * block);
    for (const c of a.channels) for (let i = b * block; i < e; i++) { const v = Math.abs(c[i]!); if (v > m) m = v; }
    quiet[b] = m < thr ? 1 : 0;
  }
  const keepN = Math.round(keep * sr), minBlocks = Math.max(1, Math.ceil((minSilence * sr) / block));
  const cuts: [number, number][] = [];
  for (let b = 0; b < blocks;) {
    if (!quiet[b]) { b++; continue; }
    let e = b; while (e < blocks && quiet[e]) e++;
    if (e - b >= minBlocks) {
      const s = b * block + (b === 0 ? 0 : keepN), t = Math.min(n, e * block) - (e === blocks ? 0 : keepN);
      if (t > s) cuts.push([s, t]);
    }
    b = e;
  }
  if (cuts.length === 1 && cuts[0]![0] === 0 && cuts[0]![1] >= n) throw new ToolError("Everything is quieter than the threshold. Raise the threshold (for example to -30 dB).");
  let removed = 0; for (const [s, t] of cuts) removed += t - s;
  const out = makeAudio(sr, a.channels.length, n - removed);
  a.channels.forEach((c, ci) => {
    let o = 0, p = 0;
    for (const [s, t] of cuts) { out.channels[ci]!.set(c.subarray(p, s), o); o += s - p; p = t; }
    out.channels[ci]!.set(c.subarray(p), o);
  });
  return { audio: out, removedSeconds: removed / sr, regions: cuts.length };
}

/* ---------- channels ---------- */

export type ChannelMode = "mono" | "left" | "right" | "stereo" | "swap";
export function convertChannels(a: Audio, mode: ChannelMode): Audio {
  const k = a.channels.length;
  switch (mode) {
    case "mono": return { sampleRate: a.sampleRate, channels: [mixToMono(a)] };
    case "left": return { sampleRate: a.sampleRate, channels: [a.channels[0]!] };
    case "right":
      if (k < 2) throw new ToolError("This audio has only one channel, so there is no right channel.");
      return { sampleRate: a.sampleRate, channels: [a.channels[1]!] };
    case "stereo": return k === 1 ? { sampleRate: a.sampleRate, channels: [a.channels[0]!, a.channels[0]!.slice()] } : { sampleRate: a.sampleRate, channels: [a.channels[0]!, a.channels[1]!] };
    case "swap":
      if (k < 2) throw new ToolError("Swapping needs stereo audio, but this has only one channel.");
      return { sampleRate: a.sampleRate, channels: [a.channels[1]!, a.channels[0]!, ...a.channels.slice(2)] };
  }
}

/* ---------- joining ---------- */

/** Join clips in order with a silent gap or an equal-power crossfade (seconds). The first clip sets the sample rate. */
export function joinAudio(clips: Audio[], gap: number, crossfade: number): Audio {
  if (clips.length < 2) throw new ToolError("Add at least two audio files to join.");
  const sr = clips[0]!.sampleRate, ch = Math.min(2, Math.max(...clips.map((c) => c.channels.length)));
  const parts = clips.map((c) => toChannelCount(changeSampleRate(c, sr), ch));
  const gapN = Math.round(Math.max(0, gap) * sr), xfN = crossfade > 0 ? Math.round(crossfade * sr) : 0;
  let total = 0, end = 0; const starts: number[] = [], xfs: number[] = [];
  parts.forEach((p, i) => {
    const n = frames(p), x = i === 0 ? 0 : Math.min(xfN, n, frames(parts[i - 1]!));
    const start = i === 0 ? 0 : end - x + (x ? 0 : gapN);
    starts.push(start); xfs.push(x); end = start + n; total = Math.max(total, end);
  });
  const out = makeAudio(sr, parts[0]!.channels.length, total);
  parts.forEach((p, i) => {
    const n = frames(p), x = xfs[i]!;
    for (let c = 0; c < out.channels.length; c++) {
      const o = out.channels[c]!, s = p.channels[c]!;
      for (let j = 0; j < n; j++) {
        let g = 1;
        if (j < x) g = Math.sin((j / x) * Math.PI / 2);
        if (i + 1 < parts.length && j >= n - xfs[i + 1]!) g *= Math.cos(((j - (n - xfs[i + 1]!)) / xfs[i + 1]!) * Math.PI / 2);
        o[starts[i]! + j]! += s[j]! * g;
      }
    }
  });
  return out;
}

/* ---------- generators ---------- */

export const MAX_GEN_SECONDS = 3600;
export function checkDuration(seconds: number, max = MAX_GEN_SECONDS): number {
  if (!Number.isFinite(seconds) || seconds <= 0) throw new ToolError("The length must be more than zero seconds.");
  if (seconds > max) throw new ToolError(`The length can be at most ${max} seconds.`);
  return seconds;
}
const checkRate = (r: number) => { if (!Number.isFinite(r) || r < 8000 || r > 192000) throw new ToolError("The sample rate must be between 8000 and 192000 Hz."); return Math.round(r); };
const checkFreq = (f: number, sr: number, what = "The frequency") => {
  if (!Number.isFinite(f) || f <= 0) throw new ToolError(`${what} must be more than 0 Hz.`);
  if (f >= sr / 2) throw new ToolError(`${what} must be below half the sample rate (${sr / 2} Hz).`);
  return f;
};
const clampAmp = (a: number) => { if (!(a > 0) || a > 1) throw new ToolError("The volume must be between 0 and 1."); return a; };

export type Wave = "sine" | "square" | "sawtooth" | "triangle";
export const waveSample = (wave: Wave, phase: number): number => {
  const t = phase - Math.floor(phase);
  switch (wave) {
    case "sine": return Math.sin(2 * Math.PI * t);
    case "square": return t < 0.5 ? 1 : -1;
    case "sawtooth": return 2 * t - 1;
    case "triangle": return t < 0.25 ? 4 * t : t < 0.75 ? 2 - 4 * t : 4 * t - 4;
  }
};
/** Short linear ramps at both ends so the tone does not click. */
function edgeRamp(x: Float32Array, sr: number, ms: number) {
  const r = Math.min(Math.floor(x.length / 2), Math.round((ms / 1000) * sr));
  for (let i = 0; i < r; i++) { const g = i / r; x[i]! *= g; x[x.length - 1 - i]! *= g; }
}

export function generateTone(wave: Wave, freq: number, seconds: number, sampleRate = 44100, amp = 0.5, rampMs = 5): Audio {
  const sr = checkRate(sampleRate); checkDuration(seconds); checkFreq(freq, sr); clampAmp(amp);
  const a = makeAudio(sr, 1, Math.round(seconds * sr)), x = a.channels[0]!;
  for (let i = 0; i < x.length; i++) x[i] = amp * waveSample(wave, (freq * i) / sr);
  edgeRamp(x, sr, rampMs);
  return a;
}

/** Deterministic PRNG (mulberry32) so noise can be reproduced from a seed. */
export const prng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export type NoiseColor = "white" | "pink" | "brown";
/** Noise scaled so its loudest sample equals `amp`. */
export function generateNoise(color: NoiseColor, seconds: number, sampleRate = 44100, amp = 0.5, seed = 1, channelCount = 1): Audio {
  const sr = checkRate(sampleRate); checkDuration(seconds); clampAmp(amp);
  const a = makeAudio(sr, channelCount, Math.round(seconds * sr));
  a.channels.forEach((x, ci) => {
    const rnd = prng(seed + ci * 7919);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0, peak = 0;
    for (let i = 0; i < x.length; i++) {
      const w = rnd() * 2 - 1;
      let v = w;
      if (color === "pink") { // Paul Kellet's economy filter
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        v = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
      } else if (color === "brown") { last = (last + 0.02 * w) / 1.02; v = last; }
      x[i] = v; const m = Math.abs(v); if (m > peak) peak = m;
    }
    const g = peak > 0 ? amp / peak : 0;
    for (let i = 0; i < x.length; i++) x[i]! *= g;
  });
  return a;
}

export function generateSweep(f0: number, f1: number, seconds: number, log: boolean, sampleRate = 44100, amp = 0.5): Audio {
  const sr = checkRate(sampleRate); checkDuration(seconds, 600); checkFreq(f0, sr, "The start frequency"); checkFreq(f1, sr, "The end frequency"); clampAmp(amp);
  const a = makeAudio(sr, 1, Math.round(seconds * sr)), x = a.channels[0]!;
  const k = (f1 - f0) / seconds, r = f1 / f0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    const cycles = log && r !== 1 ? (f0 * seconds * (Math.pow(r, t / seconds) - 1)) / Math.log(r) : f0 * t + 0.5 * k * t * t;
    x[i] = amp * Math.sin(2 * Math.PI * cycles);
  }
  edgeRamp(x, sr, 5);
  return a;
}

/** Stereo: left plays `base` Hz, right plays base + beat Hz; headphones make you hear the difference. */
export function generateBinaural(base: number, beat: number, seconds: number, sampleRate = 44100, amp = 0.4): Audio {
  const sr = checkRate(sampleRate); checkDuration(seconds, 7200); checkFreq(base, sr, "The base frequency"); clampAmp(amp);
  if (!(beat > 0) || beat > 100) throw new ToolError("The beat frequency must be between 0 and 100 Hz.");
  checkFreq(base + beat, sr, "The right-ear frequency");
  const a = makeAudio(sr, 2, Math.round(seconds * sr));
  for (let i = 0; i < frames(a); i++) {
    a.channels[0]![i] = amp * Math.sin((2 * Math.PI * base * i) / sr);
    a.channels[1]![i] = amp * Math.sin((2 * Math.PI * (base + beat) * i) / sr);
  }
  edgeRamp(a.channels[0]!, sr, 20); edgeRamp(a.channels[1]!, sr, 20);
  return a;
}

export const DTMF_ROWS = [697, 770, 852, 941], DTMF_COLS = [1209, 1336, 1477, 1633];
const DTMF_KEYS = ["123A", "456B", "789C", "*0#D"];
export function dtmfFrequencies(key: string): [number, number] | null {
  for (let r = 0; r < 4; r++) { const c = DTMF_KEYS[r]!.indexOf(key.toUpperCase()); if (c >= 0 && key.length === 1) return [DTMF_ROWS[r]!, DTMF_COLS[c]!]; }
  return null;
}
export function generateDtmf(keys: string, toneMs: number, gapMs: number, sampleRate = 44100, amp = 0.5): Audio {
  const sr = checkRate(sampleRate); clampAmp(amp);
  const seq = [...keys].filter((c) => !/[\s\-().+,]/.test(c));
  if (!seq.length) throw new ToolError("Type the number or keys to dial, for example 555-0123.");
  if (seq.length > 500) throw new ToolError("That is more than 500 keys. Split it into parts.");
  if (!(toneMs >= 20 && toneMs <= 2000) || !(gapMs >= 0 && gapMs <= 2000)) throw new ToolError("Tone length must be 20-2000 ms and the gap 0-2000 ms.");
  const toneN = Math.round((toneMs / 1000) * sr), gapN = Math.round((gapMs / 1000) * sr);
  const a = makeAudio(sr, 1, seq.length * (toneN + gapN)), x = a.channels[0]!;
  seq.forEach((k, idx) => {
    const f = dtmfFrequencies(k);
    if (!f) throw new ToolError(`"${k}" is not a keypad key. Use 0-9, *, # and A-D.`);
    const base = idx * (toneN + gapN), seg = new Float32Array(toneN);
    for (let i = 0; i < toneN; i++) seg[i] = (amp / 2) * (Math.sin((2 * Math.PI * f[0] * i) / sr) + Math.sin((2 * Math.PI * f[1] * i) / sr));
    edgeRamp(seg, sr, 2); x.set(seg, base);
  });
  return a;
}

/** Click track. Beat positions are rounded from exact times so a long track never drifts. */
export function generateMetronome(bpm: number, beatsPerBar: number, bars: number, accent: boolean, sampleRate = 44100, amp = 0.8): Audio {
  const sr = checkRate(sampleRate); clampAmp(amp);
  if (!(bpm >= 30 && bpm <= 260)) throw new ToolError("Tempo must be between 30 and 260 BPM.");
  if (!Number.isInteger(beatsPerBar) || beatsPerBar < 1 || beatsPerBar > 16) throw new ToolError("Beats per bar must be a whole number from 1 to 16.");
  if (!Number.isInteger(bars) || bars < 1 || bars > 1000) throw new ToolError("Bars must be a whole number from 1 to 1000.");
  const beats = beatsPerBar * bars, beatLen = (60 / bpm) * sr, a = makeAudio(sr, 1, Math.round(beats * beatLen)), x = a.channels[0]!;
  const clickN = Math.round(0.03 * sr);
  for (let b = 0; b < beats; b++) {
    const start = Math.round(b * beatLen), strong = accent && b % beatsPerBar === 0, f = strong ? 1500 : 1000, g = strong ? amp : amp * 0.7;
    for (let i = 0; i < clickN && start + i < x.length; i++) x[start + i] = g * Math.sin((2 * Math.PI * f * i) / sr) * Math.exp((-6 * i) / clickN);
  }
  return a;
}
