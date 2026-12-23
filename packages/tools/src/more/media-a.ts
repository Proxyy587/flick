import { ToolError, throwIfAborted, type FileInput, type OptionField, type Options, type OutputFile, type ToolDefinition, type ToolInput } from "@flick/core";
import { uniqueName } from "../files";
import { defineTool, formatBytes, getText, optB, optN, optS } from "../util";
import {
  applyGainFades, changeSpeed, convertChannels, generateBinaural, generateDtmf, generateMetronome, generateNoise, generateSweep, generateTone,
  joinAudio, normalizePeak, pitchShift, removeSilence, reverseAudio, timeStretch, trimAudio, type ChannelMode, type FadeCurve, type NoiseColor, type Wave,
} from "./media-a-dsp";
import { aacConfig, denoise, muxM4a, muxOgg } from "./media-c-lib";
import {
  changeSampleRate, computePeaks, countClipped, decodeAudio, dominantFrequency, duration, encodePng, fmtDb, frameSpectrum, frames, hann, isWav, mixToMono, parseId3v2,
  parseRiffInfo, peakOf, readWav, rmsOf, sniffAudioFormat, toChannelCount, writeWav, type Audio, type WavBits,
} from "./media-a-wav";

const AUDIO_IN = { mime: ["audio/", "video/", "application/ogg"], min: 1, max: 20 };
const stem = (n: string) => n.replace(/\.[^.]+$/, "") || "audio";
const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "audio";
const wavFile = (name: string, a: Audio, bits: WavBits): OutputFile => ({ name, mime: "audio/wav", bytes: writeWav(a, bits) });
// Round first, so 59.999 s reads 1:00.00 and never 0:60.00.
const mmss = (s: number) => { const c = Math.round(s * 100); return `${Math.floor(c / 6000)}:${((c % 6000) / 100).toFixed(2).padStart(5, "0")}`; };

const bitsOpt: OptionField = {
  kind: "select", key: "bits", label: "WAV quality", default: "16",
  options: [{ value: "16", label: "16-bit (CD quality, smallest)" }, { value: "24", label: "24-bit (studio)" }, { value: "32", label: "32-bit float (no clipping)" }],
};
const rateOpt: OptionField = {
  kind: "select", key: "rate", label: "Sample rate", default: "44100",
  options: [{ value: "22050", label: "22,050 Hz" }, { value: "44100", label: "44,100 Hz" }, { value: "48000", label: "48,000 Hz" }],
};
const bitsOf = (o: Options): WavBits => ((optN(o, "bits") === 24 ? 24 : optN(o, "bits") === 32 ? 32 : 16) as WavBits);

function needFiles(input: ToolInput, what = "an audio file"): FileInput[] {
  if (!input.files?.length) throw new ToolError(`Add ${what} first.`);
  return input.files;
}

const STRENGTH: Record<string, number> = { light: 0.45, medium: 0.75, strong: 1 };
/** Lets the page draw between slices of heavy work: the audio tools run on the page itself, because Workers have no audio decoder. */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/* ---------- one-in, one-out effect tools ---------- */

interface EffectSpec {
  id: string; name: string; description: string; keywords: string[]; suffix: string; options: OptionField[];
  accepts?: ToolDefinition["accepts"]; alsoIn?: ToolDefinition["alsoIn"]; empty?: string;
  apply: (a: Audio, o: Options, tick: (done: number) => Promise<void>) => Audio | { audio: Audio; note?: string } | Promise<Audio | { audio: Audio; note?: string }>;
}
function effectTool(s: EffectSpec): ToolDefinition {
  return defineTool({
    id: s.id, name: s.name, description: s.description, category: "media", alsoIn: s.alsoIn, keywords: s.keywords,
    accepts: s.accepts ?? AUDIO_IN, processing: "local", needsBrowser: true, options: [...s.options, bitsOpt],
    async run(input, o, ctx) {
      const fs = needFiles(input, s.empty), files: OutputFile[] = [], errors: string[] = [], used = new Set<string>(), notes: string[] = [];
      let clipped = 0, last: Audio | null = null;
      for (const [i, f] of fs.entries()) {
        throwIfAborted(ctx);
        try {
          const a = await decodeAudio(f.bytes, f.name);
          const r = await s.apply(a, o, async (p) => { ctx.onProgress((i + p) / fs.length, f.name); await breathe(); throwIfAborted(ctx); }), out = "audio" in r ? r.audio : r;
          if ("audio" in r && r.note) notes.push(`${f.name}: ${r.note}`);
          if (!frames(out)) throw new ToolError("Nothing is left of the audio after this change.");
          clipped += countClipped(out); last = out;
          files.push(wavFile(uniqueName(`${stem(f.name)}-${s.suffix}.wav`, used), out, bitsOf(o)));
        } catch (e) {
          if ((e as Error).name === "AbortError") throw e;
          errors.push(`${f.name}: ${(e as Error).message}`);
        }
        ctx.onProgress((i + 1) / fs.length, f.name);
      }
      if (!files.length) throw new ToolError(errors.join("\n") || "Nothing was produced.");
      const text = [...notes, ...(clipped && bitsOf(o) !== 32 ? [`${clipped} samples were too loud and got clipped. Lower the volume or pick 32-bit float.`] : []), ...(errors.length ? ["Some files were skipped:", ...errors] : [])].join("\n");
      return { files, text: text || undefined, meta: { done: files.length, ...(last ? { length: mmss(duration(last)), sampleRate: `${last.sampleRate} Hz`, channels: last.channels.length } : {}), ...(errors.length ? { skipped: errors.length } : {}) } };
    },
  });
}

const curveOpt: OptionField = {
  kind: "select", key: "curve", label: "Fade shape", default: "smooth",
  options: [{ value: "smooth", label: "Smooth (S-curve)" }, { value: "linear", label: "Linear" }, { value: "exponential", label: "Exponential (slow start)" }],
};
const nonNeg = (x: number, what: string) => { if (!(x >= 0)) throw new ToolError(`${what} cannot be negative.`); return x; };

export const audioVolume = effectTool({
  id: "change-audio-volume", name: "Change Audio Volume", suffix: "volume",
  description: "Make audio louder or quieter in decibels, with optional fade in and out.", keywords: ["volume", "louder", "quieter", "gain", "boost", "amplify", "decibel"],
  options: [
    { kind: "number", key: "gainDb", label: "Change in decibels (+6 doubles the signal, -6 halves it)", default: 6, min: -60, max: 40, step: 0.5 },
    { kind: "number", key: "fadeIn", label: "Fade in (seconds)", default: 0, min: 0, step: 0.5 },
    { kind: "number", key: "fadeOut", label: "Fade out (seconds)", default: 0, min: 0, step: 0.5 },
    curveOpt,
  ],
  apply: (a, o) => applyGainFades(a, Math.pow(10, optN(o, "gainDb") / 20), nonNeg(optN(o, "fadeIn"), "Fade in"), nonNeg(optN(o, "fadeOut"), "Fade out"), optS(o, "curve") as FadeCurve),
});

export const audioFade = effectTool({
  id: "audio-fade-in-out", name: "Audio Fade In / Out", suffix: "fade",
  description: "Ramp the sound up at the start and down at the end.", keywords: ["fade", "fade in", "fade out", "ramp", "intro", "outro"],
  options: [
    { kind: "number", key: "fadeIn", label: "Fade in (seconds)", default: 2, min: 0, step: 0.5 },
    { kind: "number", key: "fadeOut", label: "Fade out (seconds)", default: 2, min: 0, step: 0.5 },
    curveOpt,
  ],
  apply: (a, o) => applyGainFades(a, 1, nonNeg(optN(o, "fadeIn"), "Fade in"), nonNeg(optN(o, "fadeOut"), "Fade out"), optS(o, "curve") as FadeCurve),
});

export const audioSpeed = effectTool({
  id: "change-audio-speed", name: "Change Audio Speed", suffix: "speed",
  description: "Play audio faster or slower. The pitch goes up or down with the speed.", keywords: ["speed", "faster", "slower", "slow down", "speed up", "playback rate", "chipmunk"],
  options: [{ kind: "number", key: "factor", label: "Speed (1 = normal, 2 = twice as fast)", default: 1.25, min: 0.1, max: 8, step: 0.05 }],
  apply: (a, o) => { const f = optN(o, "factor"); if (!(f >= 0.1 && f <= 8)) throw new ToolError("Speed must be between 0.1 and 8."); return changeSpeed(a, f); },
});

export const audioTempo = effectTool({
  id: "change-audio-tempo", name: "Change Tempo (Keep Pitch)", suffix: "tempo",
  description: "Speed up or slow down audio without changing its pitch.", keywords: ["tempo", "time stretch", "keep pitch", "speed up speech", "slow down", "podcast speed", "wsola"],
  options: [{ kind: "number", key: "factor", label: "Tempo (1 = normal, 1.5 = 50% faster)", default: 1.25, min: 0.5, max: 3, step: 0.05 }],
  apply: (a, o) => { const f = optN(o, "factor"); if (!(f >= 0.5 && f <= 3)) throw new ToolError("Tempo must be between 0.5 and 3."); return timeStretch(a, f); },
});

export const audioPitch = effectTool({
  id: "audio-pitch-shifter", name: "Pitch Shifter", suffix: "pitch",
  description: "Raise or lower the pitch in semitones and keep the same length.", keywords: ["pitch", "semitone", "transpose", "key change", "higher", "lower", "pitch shift"],
  options: [{ kind: "number", key: "semitones", label: "Semitones (12 = one octave up)", default: 2, min: -12, max: 12, step: 1 }],
  apply: (a, o) => { const s = optN(o, "semitones"); if (!(s >= -12 && s <= 12)) throw new ToolError("Shift must be between -12 and +12 semitones."); return pitchShift(a, s); },
});

export const audioReverse = effectTool({
  id: "reverse-audio", name: "Reverse Audio", suffix: "reversed", description: "Play a sound backwards.", keywords: ["reverse", "backwards", "rewind", "flip audio"],
  options: [], apply: (a) => reverseAudio(a),
});

export const audioNormalize = effectTool({
  id: "normalize-audio", name: "Normalize Audio", suffix: "normalized",
  description: "Scale the audio so its loudest point hits a chosen level.", keywords: ["normalize", "normalise", "peak", "loudness", "level", "maximize volume"],
  options: [{ kind: "number", key: "target", label: "Loudest peak (dBFS, 0 is the maximum)", default: -1, min: -40, max: 0, step: 0.5 }],
  apply: (a, o) => {
    const t = optN(o, "target"); if (!(t <= 0 && t >= -40)) throw new ToolError("The target must be between -40 and 0 dBFS.");
    const r = normalizePeak(a, t); return { audio: r.audio, note: `Changed the volume by ${r.gainDb.toFixed(1)} dB.` };
  },
});

export const audioSilence = effectTool({
  id: "remove-silence-audio", name: "Remove Silence", suffix: "trimmed",
  description: "Cut out the quiet gaps in a recording.", keywords: ["silence", "remove silence", "trim pauses", "dead air", "gaps", "podcast"],
  options: [
    { kind: "number", key: "threshold", label: "Counts as silent below (dBFS)", default: -40, min: -90, max: -5, step: 1 },
    { kind: "number", key: "minLen", label: "Only cut gaps longer than (seconds)", default: 0.5, min: 0.05, step: 0.05 },
    { kind: "number", key: "keep", label: "Leave this much quiet at each cut (seconds)", default: 0.1, min: 0, step: 0.05 },
  ],
  apply: (a, o) => {
    const r = removeSilence(a, optN(o, "threshold"), Math.max(0.01, optN(o, "minLen")), nonNeg(optN(o, "keep"), "The padding"));
    return { audio: r.audio, note: r.regions ? `Removed ${r.regions} gap${r.regions === 1 ? "" : "s"} (${r.removedSeconds.toFixed(2)} s in total).` : "No silent gaps were long enough to cut." };
  },
});

export const audioTrimmer = effectTool({
  id: "audio-trimmer", name: "Audio Trimmer", suffix: "cut",
  description: "Keep only a section of the audio, from a start time to an end time.", keywords: ["trim", "cut", "crop", "clip", "section", "ringtone", "audio cutter"],
  options: [
    { kind: "number", key: "start", label: "Start (seconds)", default: 0, min: 0, step: 0.1 },
    { kind: "number", key: "end", label: "End (seconds, 0 = to the end)", default: 0, min: 0, step: 0.1 },
  ],
  apply: (a, o) => trimAudio(a, optN(o, "start"), optN(o, "end")),
});

export const audioChannels = effectTool({
  id: "stereo-mono-converter", name: "Stereo ↔ Mono", suffix: "channels",
  description: "Mix to mono, copy mono to stereo, swap left and right, or take one channel.", keywords: ["stereo", "mono", "channels", "left", "right", "swap", "downmix", "mix down"],
  options: [{
    kind: "select", key: "mode", label: "What to do", default: "mono",
    options: [{ value: "mono", label: "Mix everything down to mono" }, { value: "stereo", label: "Make stereo (copy mono to both sides)" }, { value: "swap", label: "Swap left and right" }, { value: "left", label: "Keep only the left channel" }, { value: "right", label: "Keep only the right channel" }],
  }],
  apply: (a, o) => convertChannels(a, optS(o, "mode") as ChannelMode),
});

export const audioToWav = effectTool({
  id: "audio-to-wav", name: "Audio to WAV Converter", suffix: "converted",
  description: "Turn MP3, M4A, Ogg, FLAC or the sound of a video into a WAV file.", keywords: ["wav", "convert", "mp3 to wav", "m4a to wav", "flac to wav", "ogg to wav", "decode"],
  options: [], apply: (a) => a,
});

export const extractAudio = effectTool({
  id: "extract-audio-from-video", name: "Extract Audio from Video", suffix: "audio", empty: "a video file",
  description: "Pull the soundtrack out of a video file as a WAV.", keywords: ["extract audio", "video to audio", "mp4 to wav", "strip video", "soundtrack", "rip audio"],
  accepts: { mime: ["video/", "audio/"], min: 1, max: 20 }, options: [], apply: (a) => a,
});

/* ---------- Audio Inspector ---------- */

export interface AudioReport { format: string; facts: Record<string, string>; tags: Record<string, string> }
/** Facts about a file that can be read without a decoder (WAV) or from its header, plus tags. */
export function inspectBytes(bytes: Uint8Array, decoded?: Audio): AudioReport {
  const facts: Record<string, string> = {}, format = sniffAudioFormat(bytes);
  let tags: Record<string, string> = {};
  let a = decoded;
  if (isWav(bytes)) {
    try {
      const w = readWav(bytes);
      a = { sampleRate: w.sampleRate, channels: w.channels };
      facts.encoding = `${w.facts.format === "float" ? "Float" : "PCM"} ${w.facts.bits}-bit`;
    } catch (e) { facts.problem = (e as Error).message; }
    tags = parseRiffInfo(bytes);
  } else tags = parseId3v2(bytes);
  if (a) {
    facts.duration = mmss(duration(a));
    // The browser decoder resamples to the sound card's rate, so only a WAV header tells the file's own rate.
    facts.sampleRate = `${a.sampleRate} Hz${isWav(bytes) ? "" : " (as decoded here; may differ from the file)"}`;
    facts.channels = a.channels.length === 1 ? "1 (mono)" : a.channels.length === 2 ? "2 (stereo)" : String(a.channels.length);
    const pk = peakOf(a); facts.peak = fmtDb(pk); facts.loudness = `${fmtDb(rmsOf(a))} (RMS)`;
    facts.clipping = String(countClipAtFull(a));
  }
  return { format, facts, tags };
}
function countClipAtFull(a: Audio): number {
  let n = 0;
  for (const c of a.channels) for (let i = 0; i < c.length; i++) if (Math.abs(c[i]!) >= 0.9999) n++;
  return n;
}

export const audioInspector = defineTool({
  id: "audio-inspector", name: "Audio Inspector", category: "media",
  description: "See an audio file's format, length, sample rate, channels, tags and peak level.", keywords: ["audio info", "metadata", "id3", "tags", "sample rate", "duration", "bitrate", "inspect audio"],
  accepts: AUDIO_IN, processing: "local", needsBrowser: true, options: [],
  async run(input, _o, ctx) {
    const fs = needFiles(input), blocks: string[] = [];
    for (const f of fs) {
      throwIfAborted(ctx);
      let decoded: Audio | undefined, note = "";
      if (!isWav(f.bytes)) { try { decoded = await decodeAudio(f.bytes, f.name); } catch (e) { note = `\n  (length and levels unavailable: ${(e as Error).message})`; } }
      const r = inspectBytes(f.bytes, decoded);
      const lines = [`${f.name}  (${formatBytes(f.size)})`, `  format      ${r.format}`, ...Object.entries(r.facts).map(([k, v]) => `  ${k.padEnd(11)} ${v}`)];
      const tg = Object.entries(r.tags);
      lines.push(tg.length ? "  tags" : "  tags        none found", ...tg.map(([k, v]) => `    ${k.padEnd(12)}${v}`));
      blocks.push(lines.join("\n") + note);
    }
    return { text: blocks.join("\n\n"), meta: { files: fs.length } };
  },
});

/* ---------- Waveform Viewer ---------- */

const THEMES = { dark: { bg: [17, 20, 26], line: [60, 66, 78], wave: [94, 196, 160] }, light: { bg: [250, 250, 248], line: [205, 205, 200], wave: [30, 120, 100] } } as const;
/** Draw min/max peaks as vertical bars on a flat background. Returns packed RGB. */
export function renderWaveform(peaks: { min: Float32Array; max: Float32Array }, height: number, theme: keyof typeof THEMES = "dark", scale = 1): Uint8Array {
  const w = peaks.min.length, t = THEMES[theme], px = new Uint8Array(w * height * 3), mid = (height - 1) / 2;
  for (let i = 0; i < w * height; i++) px.set(t.bg, i * 3);
  const put = (x: number, y: number, c: readonly number[]) => px.set(c, (y * w + x) * 3);
  for (let x = 0; x < w; x++) put(x, Math.round(mid), t.line);
  for (let x = 0; x < w; x++) {
    const hi = Math.min(1, peaks.max[x]! * scale), lo = Math.max(-1, peaks.min[x]! * scale);
    let y0 = Math.round(mid - hi * mid), y1 = Math.round(mid - lo * mid);
    if (y1 < y0) [y0, y1] = [y1, y0];
    if (y1 - y0 < 1) { y0 = Math.floor(mid); y1 = Math.ceil(mid); }
    for (let y = Math.max(0, y0); y <= Math.min(height - 1, y1); y++) put(x, y, t.wave);
  }
  return px;
}
export const waveformViewer = defineTool({
  id: "audio-waveform-viewer", name: "Waveform Viewer", category: "media",
  description: "Draw the waveform of an audio file as a PNG picture.", keywords: ["waveform", "wave", "peaks", "audio picture", "visualize audio", "png"],
  accepts: AUDIO_IN, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "width", label: "Width (pixels)", default: 1200, min: 100, max: 4000, step: 100 },
    { kind: "number", key: "height", label: "Height (pixels)", default: 300, min: 50, max: 1500, step: 10 },
    { kind: "select", key: "theme", label: "Colours", default: "dark", options: [{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }] },
    { kind: "boolean", key: "fill", label: "Stretch to fill the height (scale to the loudest peak)", default: false },
  ],
  async run(input, o, ctx) {
    const fs = needFiles(input), files: OutputFile[] = [], used = new Set<string>(), lines: string[] = [];
    const w = Math.round(Math.min(4000, Math.max(100, optN(o, "width")))), h = Math.round(Math.min(1500, Math.max(50, optN(o, "height"))));
    for (const f of fs) {
      throwIfAborted(ctx);
      const a = await decodeAudio(f.bytes, f.name);
      if (!frames(a)) throw new ToolError(`${f.name} has no audio in it.`);
      const pk = computePeaks(mixToMono(a), w), top = peakOf(a);
      const scale = optB(o, "fill") && top > 0 ? 1 / top : 1;
      files.push({ name: uniqueName(`${stem(f.name)}-waveform.png`, used), mime: "image/png", bytes: encodePng(renderWaveform(pk, h, optS(o, "theme") === "light" ? "light" : "dark", scale), w, h) });
      lines.push(`${f.name}: ${mmss(duration(a))}, peak ${fmtDb(top)}`);
    }
    return { files, text: lines.join("\n"), meta: { images: files.length } };
  },
});

/* ---------- Spectrogram ---------- */

/** Dark-to-bright colour ramp for 0..1. */
export function heat(t: number): [number, number, number] {
  const stops: [number, number, number][] = [[0, 0, 4], [60, 15, 110], [160, 40, 110], [235, 100, 40], [252, 240, 130]];
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  const a = stops[i]!, b = stops[i + 1]!;
  return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)];
}
export interface SpectrogramOptions { size: number; maxFreq: number; width: number; height: number; rangeDb: number }
/** Time on x, frequency on y (low at the bottom), loudness as colour. */
export function renderSpectrogram(x: Float32Array, sampleRate: number, opt: SpectrogramOptions): { rgb: Uint8Array; width: number; height: number } {
  const { size, width, height } = opt, nyq = sampleRate / 2, maxF = opt.maxFreq > 0 ? Math.min(opt.maxFreq, nyq) : nyq;
  const bins = Math.max(2, Math.min(size / 2, Math.floor((maxF / nyq) * (size / 2))));
  const hop = Math.max(Math.floor(size / 4), Math.ceil(Math.max(1, x.length - size) / width)), cols = Math.max(1, Math.min(width, Math.floor(Math.max(0, x.length - size) / hop) + 1));
  const win = hann(size), db: Float32Array[] = []; let maxDb = -Infinity;
  for (let c = 0; c < cols; c++) {
    const m = frameSpectrum(x, c * hop, size, win), col = new Float32Array(bins);
    for (let b = 0; b < bins; b++) { col[b] = 20 * Math.log10(m[b]! / size + 1e-12); if (col[b]! > maxDb) maxDb = col[b]!; }
    db.push(col);
  }
  const rgb = new Uint8Array(cols * height * 3);
  for (let c = 0; c < cols; c++) for (let y = 0; y < height; y++) {
    const b0 = Math.floor(((height - 1 - y) / height) * bins), b1 = Math.max(b0 + 1, Math.floor(((height - y) / height) * bins));
    let v = -Infinity; for (let b = b0; b < Math.min(bins, b1); b++) if (db[c]![b]! > v) v = db[c]![b]!;
    rgb.set(heat((v - (maxDb - opt.rangeDb)) / opt.rangeDb), (y * cols + c) * 3);
  }
  return { rgb, width: cols, height };
}
export function pitchName(freq: number): string {
  const n = Math.round(12 * Math.log2(freq / 440)) + 69, names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  return `${names[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
}
export const audioSpectrogram = defineTool({
  id: "audio-spectrogram", name: "Audio Spectrogram", category: "media",
  description: "Picture of how a sound's frequencies change over time, plus its strongest pitch.", keywords: ["spectrogram", "fft", "frequency", "pitch detector", "spectrum", "audio analysis", "dominant frequency"],
  accepts: AUDIO_IN, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "size", label: "Detail", default: "2048", options: [{ value: "1024", label: "Faster, blurrier in pitch" }, { value: "2048", label: "Balanced" }, { value: "4096", label: "Sharper in pitch, blurrier in time" }] },
    { kind: "number", key: "maxFreq", label: "Highest frequency shown (Hz, 0 = all)", default: 0, min: 0, max: 96000, step: 500 },
    { kind: "number", key: "range", label: "Brightness range (dB)", default: 80, min: 20, max: 120, step: 5 },
  ],
  async run(input, o, ctx) {
    const fs = needFiles(input), files: OutputFile[] = [], used = new Set<string>(), lines: string[] = [];
    for (const f of fs) {
      throwIfAborted(ctx);
      const a = await decodeAudio(f.bytes, f.name);
      if (frames(a) < 256) throw new ToolError(`${f.name} is too short to analyse.`);
      const mono = mixToMono(a), size = Math.min(4096, Math.max(512, optN(o, "size") || 2048));
      const img = renderSpectrogram(mono, a.sampleRate, { size, maxFreq: optN(o, "maxFreq"), width: 1000, height: 400, rangeDb: Math.min(120, Math.max(20, optN(o, "range") || 80)) });
      files.push({ name: uniqueName(`${stem(f.name)}-spectrogram.png`, used), mime: "image/png", bytes: encodePng(img.rgb, img.width, img.height) });
      const p = dominantFrequency(mono, a.sampleRate);
      lines.push(`${f.name}: ${p ? `strongest pitch ${p.toFixed(1)} Hz (about ${pitchName(p)})` : "no clear pitch (silence)"}`);
    }
    return { files, text: lines.join("\n"), meta: { images: files.length } };
  },
});

/* ---------- Audio Joiner ---------- */

export const audioJoiner = defineTool({
  id: "audio-joiner", name: "Audio Joiner", category: "media",
  description: "Join several audio files into one WAV, with a gap or a crossfade between them.", keywords: ["join", "merge", "combine", "concatenate", "audio merger", "crossfade", "append"],
  accepts: { mime: ["audio/", "video/", "application/ogg"], min: 2, max: 50 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "gap", label: "Silence between clips (seconds)", default: 0, min: 0, max: 60, step: 0.1 },
    { kind: "number", key: "crossfade", label: "Crossfade (seconds, replaces the gap)", default: 0, min: 0, max: 30, step: 0.1 },
    bitsOpt,
  ],
  async run(input, o, ctx) {
    const fs = input.files ?? [];
    if (fs.length < 2) throw new ToolError("Add at least two audio files to join. They are joined in the order you added them.");
    const clips: Audio[] = [];
    for (const [i, f] of fs.entries()) { throwIfAborted(ctx); clips.push(await decodeAudio(f.bytes, f.name)); ctx.onProgress((i + 1) / fs.length, f.name); }
    const out = joinAudio(clips, optN(o, "gap"), optN(o, "crossfade"));
    return { files: [wavFile("joined.wav", out, bitsOf(o))], meta: { clips: fs.length, length: mmss(duration(out)), sampleRate: `${out.sampleRate} Hz` } };
  },
});

/* ---------- cleaning and shrinking ---------- */

export const audioCleaner = effectTool({
  id: "audio-cleaner", name: "Audio Cleaner", suffix: "clean",
  description: "Turn down steady hiss, hum and fan noise in a recording, then even out its volume.", keywords: ["noise reduction", "remove background noise", "denoise", "clean audio", "hiss", "hum", "improve sound", "voice cleaner"],
  options: [
    { kind: "select", key: "strength", label: "How much to clean", default: "medium", options: [{ value: "light", label: "Light: barely touches the voice" }, { value: "medium", label: "Medium" }, { value: "strong", label: "Strong: may sound a little hollow" }] },
    { kind: "boolean", key: "rumble", label: "Cut low rumble (wind, desk bumps)", default: true }, { kind: "boolean", key: "level", label: "Bring the volume up to a normal level", default: true },
  ],
  async apply(a, o, tick) { const c = await denoise(a, { strength: STRENGTH[optS(o, "strength")] ?? 0.75, rumble: optB(o, "rumble") }, tick); return optB(o, "level") && peakOf(c) > 0 ? normalizePeak(c, -1).audio : c; },
});

/** Compressed sound from the browser's own encoder: AAC in an .m4a where it has one (macOS, Windows), Opus in an .ogg elsewhere. */
async function encodeSmall(a: Audio, bitrate: number, tick: (done: number) => Promise<void>): Promise<{ bytes: Uint8Array; ext: string; mime: string }> {
  if (typeof AudioEncoder === "undefined") throw new ToolError("This browser cannot make compressed audio. Try a recent Chrome, Edge, Firefox or Safari.");
  const channels = Math.min(2, a.channels.length), ok = async (c: AudioEncoderConfig) => { try { return (await AudioEncoder.isConfigSupported(c)).supported === true; } catch { return false; } };
  const rate = a.sampleRate >= 44100 ? (a.sampleRate === 44100 ? 44100 : 48000) : 32000, aac = { codec: "mp4a.40.2", sampleRate: rate, numberOfChannels: channels, bitrate }, opus = { codec: "opus", sampleRate: 48000, numberOfChannels: channels, bitrate };
  const cfg = (await ok(aac)) ? aac : (await ok(opus)) ? opus : null; if (!cfg) throw new ToolError("This browser has no encoder for this sound.");
  const src = changeSampleRate(toChannelCount(a, channels), cfg.sampleRate), total = frames(src), packets: { data: Uint8Array; samples: number }[] = []; let failed: Error | null = null, head: Uint8Array | null = null;
  const enc = new AudioEncoder({ error: (e) => { failed = e as Error; }, output: (c, m) => { const d = new Uint8Array(c.byteLength); c.copyTo(d); packets.push({ data: d, samples: Math.round(((c.duration ?? 0) * cfg.sampleRate) / 1e6) || (cfg === aac ? 1024 : 960) }); const x = m?.decoderConfig?.description; if (x && !head) head = new Uint8Array(ArrayBuffer.isView(x) ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) as ArrayBuffer : (x as ArrayBuffer)); } });
  try {
    enc.configure(cfg);
    const STEP = 48000; for (let at = 0; at < total; at += STEP) {
      const n = Math.min(STEP, total - at), data = new Float32Array(n * channels); src.channels.slice(0, channels).forEach((c, i) => data.set(c.subarray(at, at + n), i * n));
      const d = new AudioData({ format: "f32-planar", sampleRate: cfg.sampleRate, numberOfFrames: n, numberOfChannels: channels, timestamp: Math.round((at / cfg.sampleRate) * 1e6), data }); enc.encode(d); d.close();
      await tick(at / total); while (enc.encodeQueueSize > 20 && !failed) await breathe(); if (failed) break;
    }
    if (!failed) await enc.flush();
  } finally { if (enc.state !== "closed") enc.close(); }
  if (failed || !packets.length) throw new ToolError("The browser's encoder could not finish this sound. Try another bitrate.");
  const h = head as Uint8Array | null;
  if (cfg === aac) { const got = packets.reduce((n, p) => n + p.samples, 0); return { ext: "m4a", mime: "audio/mp4", bytes: muxM4a(packets.map((p) => ({ ...p, samples: 1024 })), { sampleRate: rate, channels, bitrate, config: h && h.length <= 8 ? h : aacConfig(rate, channels), skip: Math.max(0, Math.min(2112, got - total)) }) }; }
  const skip = h && h.length >= 12 && h[0] === 0x4f ? h[10]! | (h[11]! << 8) : 312; return { ext: "ogg", mime: "audio/ogg", bytes: muxOgg(packets, { channels, sampleRate: a.sampleRate, skip }) };
}
export const audioCompressor = defineTool({
  id: "audio-compressor", name: "Audio Compressor", category: "media", alsoIn: ["files"],
  description: "Make a WAV or any recording much smaller, as M4A or Ogg, whichever the browser can write.", keywords: ["compress audio", "wav to m4a", "reduce audio size", "smaller audio", "audio to aac", "compress mp3", "shrink recording"],
  accepts: AUDIO_IN, processing: "local", needsBrowser: true,
  options: [{ kind: "select", key: "bitrate", label: "Quality", default: "96", options: [{ value: "160", label: "High: music" }, { value: "96", label: "Balanced" }, { value: "48", label: "Small: speech" }, { value: "32", label: "Smallest" }] }, { kind: "boolean", key: "mono", label: "One channel (half the data, fine for speech)", default: false }],
  async run(input, o, ctx) {
    const fs = needFiles(input), files: OutputFile[] = [], errors: string[] = [], used = new Set<string>(); let before = 0, after = 0, grew = false;
    for (const [i, f] of fs.entries()) {
      throwIfAborted(ctx);
      try {
        const a = await decodeAudio(f.bytes, f.name), r = await encodeSmall(optB(o, "mono") ? convertChannels(a, "mono") : a, (optN(o, "bitrate") || 96) * 1000, async (p) => { ctx.onProgress((i + p) / fs.length, f.name); await breathe(); throwIfAborted(ctx); });
        files.push({ name: uniqueName(`${stem(f.name)}-small.${r.ext}`, used), mime: r.mime, bytes: r.bytes }); before += f.size; after += r.bytes.length; grew ||= r.bytes.length >= f.size;
      } catch (e) { if ((e as Error).name === "AbortError") throw e; errors.push(`${f.name}: ${(e as Error).message}`); }
    }
    if (!files.length) throw new ToolError(errors.join("\n") || "Nothing was produced.");
    return { files, text: [...(grew ? ["One or more files were already smaller than this setting. Pick a lower quality, or keep the original."] : []), ...(errors.length ? ["Some files were skipped:", ...errors] : [])].join("\n") || undefined, meta: { before: formatBytes(before), after: formatBytes(after), saved: `${Math.max(0, Math.round((1 - after / Math.max(1, before)) * 100))}%` } };
  },
});

/* ---------- generators ---------- */

function genResult(name: string, a: Audio, o: Options, text?: string) {
  return { files: [wavFile(name, a, bitsOf(o))], text, meta: { length: mmss(duration(a)), sampleRate: `${a.sampleRate} Hz`, channels: a.channels.length } };
}
const durOpt = (def: number, label = "Length (seconds)"): OptionField => ({ kind: "number", key: "seconds", label, default: def, min: 0.1, max: 3600, step: 1 });
const volOpt = (def = 0.5): OptionField => ({ kind: "number", key: "amp", label: "Volume (0.01 quiet, 1 full)", default: def, min: 0.01, max: 1, step: 0.05 });

export const toneGenerator = defineTool({
  id: "audio-tone-generator", name: "Tone Generator", category: "media", alsoIn: ["utilities"],
  description: "Make a sine, square, sawtooth or triangle tone at any pitch as a WAV.", keywords: ["tone", "sine wave", "square wave", "frequency generator", "beep", "test tone", "oscillator"],
  accepts: { text: true }, processing: "local", needsBrowser: false,
  options: [
    { kind: "select", key: "wave", label: "Wave shape", default: "sine", options: [{ value: "sine", label: "Sine (pure)" }, { value: "square", label: "Square (buzzy)" }, { value: "sawtooth", label: "Sawtooth (bright)" }, { value: "triangle", label: "Triangle (soft)" }] },
    { kind: "number", key: "freq", label: "Frequency (Hz, 440 is concert A)", default: 440, min: 1, max: 20000, step: 1 },
    durOpt(5), volOpt(), rateOpt, bitsOpt,
  ],
  async run(input, o) {
    const freq = optN(o, "freq"), wave = optS(o, "wave") as Wave;
    const a = generateTone(wave, freq, optN(o, "seconds"), optN(o, "rate") || 44100, optN(o, "amp"));
    return genResult(`${wave}-${safe(String(freq))}hz.wav`, a, o);
  },
});

export const noiseGenerator = defineTool({
  id: "white-pink-brown-noise", name: "White / Pink / Brown Noise", category: "media", alsoIn: ["utilities"],
  description: "Make white, pink or brown noise as a WAV, for focus, sleep or testing.", keywords: ["noise", "white noise", "pink noise", "brown noise", "sleep", "focus", "masking"],
  accepts: { text: true }, processing: "local", needsBrowser: false,
  options: [
    { kind: "select", key: "color", label: "Type of noise", default: "pink", options: [{ value: "white", label: "White (hiss)" }, { value: "pink", label: "Pink (rain-like)" }, { value: "brown", label: "Brown (deep rumble)" }] },
    durOpt(60), volOpt(0.4),
    { kind: "boolean", key: "stereo", label: "Stereo (different noise in each ear)", default: false },
    rateOpt, bitsOpt,
  ],
  async run(input, o) {
    const color = optS(o, "color") as NoiseColor, seed = crypto.getRandomValues(new Uint32Array(1))[0]! | 1;
    return genResult(`${color}-noise.wav`, generateNoise(color, optN(o, "seconds"), optN(o, "rate") || 44100, optN(o, "amp"), seed, optB(o, "stereo") ? 2 : 1), o);
  },
});

export const sweepGenerator = defineTool({
  id: "audio-frequency-sweep", name: "Frequency Sweep", category: "media",
  description: "Make a tone that glides from a low frequency to a high one, as a WAV.", keywords: ["sweep", "chirp", "glide", "frequency response", "speaker test", "sine sweep"],
  accepts: { text: true }, processing: "local", needsBrowser: false,
  options: [
    { kind: "number", key: "from", label: "Start frequency (Hz)", default: 20, min: 1, max: 20000, step: 10 },
    { kind: "number", key: "to", label: "End frequency (Hz)", default: 20000, min: 1, max: 20000, step: 10 },
    { kind: "select", key: "mode", label: "Glide", default: "log", options: [{ value: "log", label: "Logarithmic (even steps in pitch)" }, { value: "linear", label: "Linear" }] },
    { kind: "number", key: "seconds", label: "Length (seconds)", default: 10, min: 0.5, max: 600, step: 1 },
    volOpt(), rateOpt, bitsOpt,
  ],
  async run(input, o) {
    const a = generateSweep(optN(o, "from"), optN(o, "to"), optN(o, "seconds"), optS(o, "mode") === "log", optN(o, "rate") || 44100, optN(o, "amp"));
    return genResult(`sweep-${optN(o, "from")}-${optN(o, "to")}hz.wav`, a, o);
  },
});

export const binauralGenerator = defineTool({
  id: "binaural-beats-generator", name: "Binaural Beats", category: "media",
  description: "Make a stereo WAV with a slightly different tone in each ear. Use headphones.", keywords: ["binaural", "binaural beats", "brainwave", "alpha", "theta", "meditation", "focus"],
  accepts: { text: true }, processing: "local", needsBrowser: false,
  options: [
    { kind: "number", key: "base", label: "Tone in the left ear (Hz)", default: 200, min: 20, max: 1000, step: 5 },
    { kind: "number", key: "beat", label: "Beat (Hz): 4 sleepy, 10 calm, 20 alert", default: 10, min: 0.5, max: 100, step: 0.5 },
    { kind: "number", key: "seconds", label: "Length (seconds)", default: 300, min: 1, max: 7200, step: 30 },
    volOpt(0.4), rateOpt, bitsOpt,
  ],
  async run(input, o) {
    const a = generateBinaural(optN(o, "base"), optN(o, "beat"), optN(o, "seconds"), optN(o, "rate") || 44100, optN(o, "amp"));
    return genResult(`binaural-${optN(o, "base")}-${optN(o, "beat")}hz.wav`, a, o, "Play this through headphones. Each ear needs its own channel for the effect to work.");
  },
});

export const dtmfGenerator = defineTool({
  id: "dtmf-tone-generator", name: "DTMF Tone Generator", category: "media",
  description: "Turn a phone number or keys into touch-tone dialing sounds as a WAV.", keywords: ["dtmf", "touch tone", "phone dial", "keypad tones", "dial tones", "telephone"],
  accepts: { text: true }, processing: "local", needsBrowser: false,
  options: [
    { kind: "number", key: "toneMs", label: "Tone length (milliseconds)", default: 150, min: 20, max: 2000, step: 10 },
    { kind: "number", key: "gapMs", label: "Pause between keys (milliseconds)", default: 80, min: 0, max: 2000, step: 10 },
    volOpt(), rateOpt, bitsOpt,
  ],
  async run(input, o) {
    const keys = getText(input);
    if (!keys.trim()) throw new ToolError("Type the number or keys to dial, for example 555-0123.");
    const a = generateDtmf(keys.trim(), optN(o, "toneMs"), optN(o, "gapMs"), optN(o, "rate") || 44100, optN(o, "amp"));
    return genResult("dtmf.wav", a, o);
  },
});

export const metronomeGenerator = defineTool({
  id: "metronome-click-track", name: "Metronome", category: "media", alsoIn: ["utilities"],
  description: "Make a click track at 30 to 260 BPM with an accented first beat, as a WAV.", keywords: ["metronome", "click track", "bpm", "tempo", "beat", "practice", "rhythm"],
  accepts: { text: true }, processing: "local", needsBrowser: false,
  options: [
    { kind: "number", key: "bpm", label: "Tempo (beats per minute)", default: 120, min: 30, max: 260, step: 1 },
    { kind: "number", key: "beats", label: "Beats per bar", default: 4, min: 1, max: 16, step: 1 },
    { kind: "number", key: "bars", label: "Number of bars", default: 16, min: 1, max: 1000, step: 1 },
    { kind: "boolean", key: "accent", label: "Higher click on the first beat of each bar", default: true },
    rateOpt, bitsOpt,
  ],
  async run(input, o) {
    const a = generateMetronome(optN(o, "bpm"), optN(o, "beats"), optN(o, "bars"), optB(o, "accent"), optN(o, "rate") || 44100);
    return genResult(`metronome-${optN(o, "bpm")}bpm.wav`, a, o);
  },
});

export const mediaATools: ToolDefinition[] = [
  audioInspector, waveformViewer, audioTrimmer, audioSpectrogram, extractAudio, audioVolume, audioFade, audioSpeed, audioTempo, audioPitch,
  audioCleaner, audioCompressor, audioReverse, audioNormalize, audioSilence, audioChannels, audioToWav, audioJoiner, toneGenerator, noiseGenerator, sweepGenerator,
  binauralGenerator, dtmfGenerator, metronomeGenerator,
];
