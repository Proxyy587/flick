import { describe, expect, it } from "vitest";
import { ToolError } from "@gizmobit/core";
import { noopCtx } from "../util";
import {
  audioInspector, audioJoiner, audioTrimmer, audioVolume, audioChannels, audioSpeed, audioTempo, audioPitch, audioNormalize, audioSilence, audioReverse,
  audioToWav, audioFade, audioSpectrogram, waveformViewer, toneGenerator, noiseGenerator, sweepGenerator, binauralGenerator, dtmfGenerator, metronomeGenerator,
  extractAudio, inspectBytes, pitchName, renderWaveform, mediaATools,
} from "./media-a";
import {
  applyGainFades, convertChannels, dtmfFrequencies, generateBinaural, generateDtmf, generateMetronome, generateNoise, generateSweep, generateTone,
  joinAudio, normalizePeak, pitchShift, removeSilence, timeStretch, trimAudio,
} from "./media-a-dsp";
import {
  computePeaks, dominantFrequency, duration, encodePng, fft, frames, parseId3v2, parseRiffInfo, peakOf, readWav, writeWav, type Audio,
} from "./media-a-wav";

const sine = (f: number, sec: number, sr = 8000, amp = 0.5): Audio => generateTone("sine", f, sec, sr, amp, 0);
const file = (name: string, bytes: Uint8Array, type = "audio/wav") => ({ name, type, size: bytes.length, bytes });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const run = (t: { run: (...a: any[]) => Promise<any> }, input: unknown, o: unknown = {}): Promise<{ files?: { name: string; bytes: Uint8Array }[]; text?: string; meta?: Record<string, string | number> }> =>
  t.run(input, o, noopCtx());
const defaults = (t: { options: { key: string; default: unknown }[] }, over: Record<string, unknown> = {}) => ({ ...Object.fromEntries(t.options.map((x) => [x.key, x.default])), ...over });
const wavOf = (a: Audio) => writeWav(a, 16);
const zeroCrossings = (x: Float32Array) => { let n = 0; for (let i = 1; i < x.length; i++) if (x[i - 1]! < 0 !== x[i]! < 0) n++; return n; };

describe("catalog", () => {
  it("has unique ids and honest metadata", () => {
    const ids = mediaATools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of mediaATools) { expect(t.category).toBe("media"); expect(t.keywords.length).toBeGreaterThanOrEqual(3); expect(t.description.length).toBeLessThan(100); }
  });
});

describe("WAV read/write", () => {
  it("round-trips 16, 24 and 32-bit", () => {
    const a = sine(440, 0.1);
    for (const bits of [16, 24, 32] as const) {
      const r = readWav(writeWav(a, bits));
      expect(r.sampleRate).toBe(8000); expect(r.channels.length).toBe(1); expect(r.facts.bits).toBe(bits);
      expect(frames(r)).toBe(frames(a));
      const tol = bits === 16 ? 1e-4 : bits === 24 ? 1e-6 : 1e-7;
      for (let i = 0; i < 50; i++) expect(Math.abs(r.channels[0]![i]! - a.channels[0]![i]!)).toBeLessThan(tol);
    }
  });
  it("clips out-of-range samples instead of wrapping", () => {
    const a: Audio = { sampleRate: 8000, channels: [Float32Array.of(2, -2)] };
    expect([...readWav(writeWav(a, 16)).channels[0]!]).toEqual([32767 / 32768, -1]);
  });
  it("rejects junk, headerless and compressed WAVs", () => {
    expect(() => readWav(new Uint8Array(50))).toThrow(ToolError);
    const w = wavOf(sine(440, 0.01)); w[20] = 2; // ADPCM tag
    expect(() => readWav(w)).toThrow(/cannot read/);
    expect(() => readWav(wavOf(sine(440, 0.01)).subarray(0, 20))).toThrow(ToolError);
  });
  it("reads stereo and tolerates a truncated data chunk", () => {
    const a: Audio = { sampleRate: 8000, channels: [Float32Array.of(0.5, 0.25), Float32Array.of(-0.5, -0.25)] };
    const r = readWav(wavOf(a).subarray(0, 44 + 6));
    expect(r.channels.length).toBe(2); expect(frames(r)).toBe(1);
  });
});

describe("FFT and pitch", () => {
  it("fft finds the bin of a sine", () => {
    const n = 64, re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.sin((2 * Math.PI * 5 * i) / n);
    fft(re, im);
    const mags = [...re].map((r, i) => Math.hypot(r, im[i]!));
    expect(mags.indexOf(Math.max(...mags.slice(0, 32)))).toBe(5);
  });
  it("detects a 440 Hz sine and names it", () => {
    expect(dominantFrequency(sine(440, 1).channels[0]!, 8000)!).toBeCloseTo(440, 0);
    expect(pitchName(440)).toBe("A4"); expect(pitchName(261.63)).toBe("C4");
  });
  it("returns null for silence", () => { expect(dominantFrequency(new Float32Array(10000), 8000)).toBeNull(); });
});

describe("Audio Inspector", () => {
  it("reports a WAV with INFO tags", () => {
    const base = wavOf(sine(440, 0.5));
    const info = new TextEncoder().encode("INFO" + "INAM" + "\x05\0\0\0Demo\0\0" + "IART" + "\x04\0\0\0Me!\0");
    const list = new Uint8Array(8 + info.length); list.set(new TextEncoder().encode("LIST")); new DataView(list.buffer).setUint32(4, info.length, true); list.set(info, 8);
    const full = new Uint8Array(base.length + list.length); full.set(base); full.set(list, base.length);
    const r = inspectBytes(full);
    expect(r.format).toBe("WAV (RIFF)"); expect(r.facts.sampleRate).toBe("8000 Hz"); expect(r.facts.duration).toBe("0:00.50");
    expect(r.tags).toEqual({ title: "Demo", artist: "Me!" });
    expect(parseRiffInfo(full).title).toBe("Demo");
  });
  it("reads ID3v2.3 tags and names the format", () => {
    const frame = (id: string, text: string) => { const b = new TextEncoder().encode("\0" + text); const o = new Uint8Array(10 + b.length); o.set(new TextEncoder().encode(id)); new DataView(o.buffer).setUint32(4, b.length); o.set(b, 10); return o; };
    const f1 = frame("TIT2", "Song"), f2 = frame("TPE1", "Band"), size = f1.length + f2.length;
    const out = new Uint8Array(10 + size + 4); out.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, (size >> 7) & 127, size & 127]); out.set(f1, 10); out.set(f2, 10 + f1.length); out.set([0xff, 0xfb, 0x90, 0], 10 + size);
    expect(parseId3v2(out)).toEqual({ title: "Song", artist: "Band" });
    expect(inspectBytes(out).format).toBe("MP3 (MPEG audio)");
  });
  it("runs as a tool and fails without a file", async () => {
    const r = await run(audioInspector, { files: [file("a.wav", wavOf(sine(440, 0.2)))] });
    expect(r.text).toContain("a.wav"); expect(r.text).toContain("8000 Hz");
    await expect(run(audioInspector, {})).rejects.toThrow(ToolError);
  });
});

describe("Trimmer, volume, fades, normalise", () => {
  it("trims by seconds and rejects bad ranges", () => {
    const a = sine(440, 2);
    expect(frames(trimAudio(a, 0.5, 1.5))).toBe(8000);
    expect(frames(trimAudio(a, 1, 0))).toBe(8000);
    expect(() => trimAudio(a, 3, 0)).toThrow(/past the end/);
    expect(() => trimAudio(a, 1, 0.5)).toThrow(/after the start/);
  });
  it("applies gain and fades", () => {
    const a: Audio = { sampleRate: 100, channels: [new Float32Array(100).fill(0.5)] };
    const g = applyGainFades(a, 2, 0, 0).channels[0]!; expect(g[10]).toBeCloseTo(1);
    const f = applyGainFades(a, 1, 0.5, 0.5, "linear").channels[0]!;
    expect(f[0]).toBe(0); expect(f[99]).toBe(0); expect(f[25]).toBeCloseTo(0.25, 1); expect(f[50]).toBeCloseTo(0.49, 1);
  });
  it("normalises to a peak target and refuses silence", () => {
    const r = normalizePeak(sine(440, 0.2, 8000, 0.25), -6);
    expect(peakOf(r.audio)).toBeCloseTo(Math.pow(10, -6 / 20), 3);
    expect(() => normalizePeak({ sampleRate: 8000, channels: [new Float32Array(10)] }, -1)).toThrow(/silent/);
  });
  it("tools produce WAV files with sensible names", async () => {
    const f = file("clip.wav", wavOf(sine(440, 1)));
    const t = await run(audioTrimmer, { files: [f] }, defaults(audioTrimmer, { start: 0.25, end: 0.75 }));
    expect(t.files![0]!.name).toBe("clip-cut.wav"); expect(frames(readWav(t.files![0]!.bytes))).toBe(4000);
    const v = await run(audioVolume, { files: [f] }, defaults(audioVolume, { gainDb: 6 }));
    expect(peakOf(readWav(v.files![0]!.bytes))).toBeGreaterThan(0.95);
    const fd = await run(audioFade, { files: [f] }, defaults(audioFade, { fadeIn: 0.5, fadeOut: 0 }));
    expect(Math.abs(readWav(fd.files![0]!.bytes).channels[0]![0]!)).toBeLessThan(0.001);
    await expect(run(audioTrimmer, { files: [f] }, defaults(audioTrimmer, { start: 9 }))).rejects.toThrow(/past the end/);
    await expect(run(audioVolume, { files: [file("x.wav", new Uint8Array(30))] }, defaults(audioVolume))).rejects.toThrow(ToolError);
  });
  it("warns when clipping happens", async () => {
    const r = await run(audioVolume, { files: [file("l.wav", wavOf(sine(440, 0.2, 8000, 0.9)))] }, defaults(audioVolume, { gainDb: 12 }));
    expect(r.text).toMatch(/clipped/);
  });
});

describe("Speed, tempo and pitch", () => {
  it("speed changes length and pitch", async () => {
    const r = await run(audioSpeed, { files: [file("a.wav", wavOf(sine(440, 1)))] }, defaults(audioSpeed, { factor: 2 }));
    const out = readWav(r.files![0]!.bytes);
    expect(frames(out)).toBe(4000); expect(dominantFrequency(out.channels[0]!, 8000)!).toBeCloseTo(880, -1);
  });
  it("tempo changes length but keeps the pitch", () => {
    const a = sine(440, 2, 16000), out = timeStretch(a, 1.5);
    expect(Math.abs(frames(out) - Math.round(frames(a) / 1.5))).toBeLessThanOrEqual(1);
    const f = dominantFrequency(out.channels[0]!, 16000)!;
    expect(f).toBeGreaterThan(436); expect(f).toBeLessThan(444);
    const slow = timeStretch(a, 0.75);
    expect(frames(slow)).toBeGreaterThan(frames(a));
    expect(dominantFrequency(slow.channels[0]!, 16000)!).toBeCloseTo(440, -1);
  });
  it("tempo keeps stereo channels together", () => {
    const l = sine(300, 1).channels[0]!, a: Audio = { sampleRate: 8000, channels: [l, l.slice()] };
    const o = timeStretch(a, 1.2); expect([...o.channels[0]!]).toEqual([...o.channels[1]!]);
  });
  it("pitch shift moves frequency, keeps length", () => {
    const a = sine(440, 2, 16000), up = pitchShift(a, 12);
    expect(frames(up)).toBe(frames(a));
    const f = dominantFrequency(up.channels[0]!, 16000)!;
    expect(f).toBeGreaterThan(870); expect(f).toBeLessThan(890);
    expect(dominantFrequency(pitchShift(a, -12).channels[0]!, 16000)!).toBeCloseTo(220, -1);
  });
  it("rejects out-of-range settings", async () => {
    const f = file("a.wav", wavOf(sine(440, 0.3)));
    await expect(run(audioPitch, { files: [f] }, defaults(audioPitch, { semitones: 30 }))).rejects.toThrow(/semitones/);
    await expect(run(audioTempo, { files: [f] }, defaults(audioTempo, { factor: 10 }))).rejects.toThrow(/Tempo/);
    await expect(run(audioSpeed, { files: [f] }, defaults(audioSpeed, { factor: 0 }))).rejects.toThrow(/Speed/);
  });
});

describe("Reverse, silence, channels", () => {
  it("reverses", async () => {
    const a: Audio = { sampleRate: 8000, channels: [Float32Array.of(0.1, 0.2, 0.3)] };
    const r = await run(audioReverse, { files: [file("r.wav", writeWav(a, 32))] }, defaults(audioReverse, { bits: 32 }));
    expect([...readWav(r.files![0]!.bytes).channels[0]!].map((x) => +x.toFixed(2))).toEqual([0.3, 0.2, 0.1]);
  });
  it("removes silent gaps and keeps the loud parts", () => {
    const tone = sine(440, 0.5).channels[0]!, gap = new Float32Array(4000);
    const x = new Float32Array(tone.length * 2 + gap.length); x.set(tone); x.set(gap, tone.length); x.set(tone, tone.length + gap.length);
    const r = removeSilence({ sampleRate: 8000, channels: [x] }, -40, 0.3, 0.05);
    expect(r.regions).toBe(1);
    expect(r.removedSeconds).toBeGreaterThan(0.35); expect(r.removedSeconds).toBeLessThan(0.45);
    expect(frames(r.audio)).toBe(x.length - Math.round(r.removedSeconds * 8000));
  });
  it("leaves short pauses alone and refuses all-silent audio", () => {
    const x = new Float32Array([...sine(440, 0.2).channels[0]!, ...new Float32Array(400), ...sine(440, 0.2).channels[0]!]);
    expect(removeSilence({ sampleRate: 8000, channels: [x] }, -40, 0.5, 0).regions).toBe(0);
    expect(() => removeSilence({ sampleRate: 8000, channels: [new Float32Array(8000)] }, -40, 0.5, 0)).toThrow(/quieter than/);
  });
  it("converts channels", () => {
    const st: Audio = { sampleRate: 8000, channels: [Float32Array.of(1, 0), Float32Array.of(0, 1)] }, mono: Audio = { sampleRate: 8000, channels: [Float32Array.of(0.5)] };
    expect([...convertChannels(st, "mono").channels[0]!]).toEqual([0.5, 0.5]);
    expect([...convertChannels(st, "swap").channels[0]!]).toEqual([0, 1]);
    expect([...convertChannels(st, "right").channels[0]!]).toEqual([0, 1]);
    expect(convertChannels(mono, "stereo").channels.length).toBe(2);
    expect(() => convertChannels(mono, "swap")).toThrow(/stereo/);
    expect(() => convertChannels(mono, "right")).toThrow(/right channel/);
  });
  it("silence, channel and normalise tools run end to end", async () => {
    const st: Audio = { sampleRate: 8000, channels: [sine(440, 0.3).channels[0]!, sine(440, 0.3).channels[0]!] };
    const r = await run(audioChannels, { files: [file("s.wav", wavOf(st))] }, defaults(audioChannels, { mode: "mono" }));
    expect(readWav(r.files![0]!.bytes).channels.length).toBe(1);
    const n = await run(audioNormalize, { files: [file("q.wav", wavOf(sine(440, 0.2, 8000, 0.1)))] }, defaults(audioNormalize));
    expect(peakOf(readWav(n.files![0]!.bytes))).toBeGreaterThan(0.85); expect(n.text).toMatch(/dB/);
    await expect(run(audioSilence, { files: [file("z.wav", wavOf({ sampleRate: 8000, channels: [new Float32Array(8000)] }))] }, defaults(audioSilence))).rejects.toThrow(/quieter/);
  });
});

describe("Joiner and converter", () => {
  it("joins with a gap and with a crossfade", () => {
    const a = sine(440, 1), b = sine(660, 1);
    expect(frames(joinAudio([a, b], 0, 0))).toBe(16000);
    expect(frames(joinAudio([a, b], 0.5, 0))).toBe(20000);
    const x = joinAudio([a, b], 0, 0.25);
    expect(frames(x)).toBe(14000); expect(peakOf(x)).toBeLessThan(1.05);
  });
  it("matches rate and channels of different clips", () => {
    const st: Audio = { sampleRate: 16000, channels: [sine(440, 1, 16000).channels[0]!, sine(440, 1, 16000).channels[0]!] };
    const j = joinAudio([sine(440, 1), st], 0, 0);
    expect(j.sampleRate).toBe(8000); expect(j.channels.length).toBe(2); expect(frames(j)).toBe(16000);
  });
  it("needs two files", async () => {
    expect(() => joinAudio([sine(440, 1)], 0, 0)).toThrow(ToolError);
    await expect(run(audioJoiner, { files: [file("a.wav", wavOf(sine(440, 0.1)))] }, defaults(audioJoiner))).rejects.toThrow(/two/);
    const r = await run(audioJoiner, { files: [file("a.wav", wavOf(sine(440, 0.1))), file("b.wav", wavOf(sine(440, 0.1)))] }, defaults(audioJoiner));
    expect(r.files![0]!.name).toBe("joined.wav"); expect(frames(readWav(r.files![0]!.bytes))).toBe(1600);
  });
  it("converts WAV depth, names duplicates uniquely, and fails cleanly on undecodable input", async () => {
    const w = wavOf(sine(440, 0.1));
    const r = await run(audioToWav, { files: [file("a.wav", w), file("a.wav", w)] }, defaults(audioToWav, { bits: 24 }));
    expect(r.files!.map((f) => f.name)).toEqual(["a-converted.wav", "a-converted (2).wav"]);
    expect(readWav(r.files![0]!.bytes).facts.bits).toBe(24);
    await expect(run(audioToWav, { files: [file("a.mp3", new Uint8Array([0xff, 0xfb, 1, 2]), "audio/mpeg")] }, defaults(audioToWav))).rejects.toThrow(/decode/);
    await expect(run(extractAudio, { files: [file("v.mp4", new Uint8Array(20), "video/mp4")] }, defaults(extractAudio))).rejects.toThrow(ToolError);
  });
});

describe("Waveform and spectrogram", () => {
  it("computes peaks per bucket", () => {
    const p = computePeaks(Float32Array.of(0.1, -0.5, 0.9, -0.2), 2);
    expect([...p.max]).toEqual([Math.fround(0.1), Math.fround(0.9)]); expect([...p.min]).toEqual([Math.fround(-0.5), Math.fround(-0.2)]);
  });
  it("renders a picture whose loud column is taller than a quiet one", () => {
    const pk = { min: Float32Array.of(-1, -0.1), max: Float32Array.of(1, 0.1) }, h = 101, px = renderWaveform(pk, h);
    const col = (x: number) => { let n = 0; for (let y = 0; y < h; y++) if (px[(y * 2 + x) * 3 + 1] === 196) n++; return n; };
    expect(col(0)).toBeGreaterThan(col(1) * 4);
  });
  it("encodes a valid PNG", () => {
    const png = encodePng(new Uint8Array(4 * 2 * 3), 4, 2), dv = new DataView(png.buffer, png.byteOffset);
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(dv.getUint32(16)).toBe(4); expect(dv.getUint32(20)).toBe(2);
    expect(() => encodePng(new Uint8Array(5), 4, 2)).toThrow();
  });
  it("tools output PNGs, and the spectrogram reports the pitch", async () => {
    const f = file("s.wav", wavOf(sine(1000, 1)));
    const w = await run(waveformViewer, { files: [f] }, defaults(waveformViewer, { width: 200, height: 80 }));
    expect(w.files![0]!.name).toBe("s-waveform.png"); expect(w.files![0]!.bytes[1]).toBe(80);
    const s = await run(audioSpectrogram, { files: [f] }, defaults(audioSpectrogram));
    expect(s.files![0]!.name).toBe("s-spectrogram.png"); expect(s.text).toMatch(/1000\.\d Hz/);
    await expect(run(audioSpectrogram, { files: [file("t.wav", wavOf(sine(1000, 0.001)))] }, defaults(audioSpectrogram))).rejects.toThrow(/too short/);
    await expect(run(waveformViewer, {})).rejects.toThrow(ToolError);
  });
});

describe("generators", () => {
  it("tone has the right frequency, length and shape", () => {
    const t = generateTone("sine", 440, 1, 8000, 0.5);
    expect(frames(t)).toBe(8000); expect(dominantFrequency(t.channels[0]!, 8000)!).toBeCloseTo(440, 0); expect(peakOf(t)).toBeCloseTo(0.5, 2);
    const sq = generateTone("square", 100, 0.1, 8000, 0.5, 0).channels[0]!;
    expect(new Set([...sq])).toEqual(new Set([0.5, -0.5]));
    expect(generateTone("triangle", 100, 0.1, 8000, 1, 0).channels[0]![20]).toBeCloseTo(1, 1);
    expect(generateTone("sawtooth", 100, 0.1, 8000, 1, 0).channels[0]![0]).toBe(-1);
  });
  it("tone rejects bad input", async () => {
    expect(() => generateTone("sine", 5000, 1, 8000)).toThrow(/half the sample rate/);
    expect(() => generateTone("sine", 440, 0)).toThrow(ToolError);
    expect(() => generateTone("sine", 440, 1, 44100, 2)).toThrow(/volume/);
    await expect(run(toneGenerator, { text: "" }, defaults(toneGenerator, { seconds: 99999 }))).rejects.toThrow(/at most/);
    const r = await run(toneGenerator, { text: "" }, defaults(toneGenerator, { seconds: 0.5 }));
    expect(r.files![0]!.name).toBe("sine-440hz.wav"); expect(readWav(r.files![0]!.bytes).sampleRate).toBe(44100);
  });
  it("noise is bounded, reproducible and coloured", () => {
    const w = generateNoise("white", 1, 8000, 0.5, 7), w2 = generateNoise("white", 1, 8000, 0.5, 7), b = generateNoise("brown", 1, 8000, 0.5, 7), p = generateNoise("pink", 1, 8000, 0.5, 7);
    expect(peakOf(w)).toBeCloseTo(0.5, 3); expect([...w.channels[0]!.slice(0, 20)]).toEqual([...w2.channels[0]!.slice(0, 20)]);
    expect(zeroCrossings(b.channels[0]!)).toBeLessThan(zeroCrossings(p.channels[0]!));
    expect(zeroCrossings(p.channels[0]!)).toBeLessThan(zeroCrossings(w.channels[0]!));
    expect(generateNoise("pink", 0.5, 8000, 0.5, 1, 2).channels.length).toBe(2);
    expect(() => generateNoise("white", -1)).toThrow(ToolError);
  });
  it("noise tool runs", async () => {
    const r = await run(noiseGenerator, { text: "" }, defaults(noiseGenerator, { seconds: 1, stereo: true }));
    expect(readWav(r.files![0]!.bytes).channels.length).toBe(2);
  });
  it("sweep glides between its end points", () => {
    const s = generateSweep(100, 200, 1, false, 8000, 0.5).channels[0]!;
    expect(Math.abs(zeroCrossings(s) - 300)).toBeLessThanOrEqual(3);
    const l = generateSweep(100, 1600, 1, true, 8000, 0.5).channels[0]!;
    expect(dominantFrequency(l.slice(0, 800), 8000, 512)!).toBeLessThan(250);
    expect(dominantFrequency(l.slice(7200), 8000, 512)!).toBeGreaterThan(1000);
    expect(() => generateSweep(100, 9000, 1, true, 8000)).toThrow(/half the sample rate/);
  });
  it("binaural has two different ear tones", () => {
    const b = generateBinaural(200, 10, 1, 8000);
    expect(b.channels.length).toBe(2);
    expect(dominantFrequency(b.channels[0]!, 8000)!).toBeCloseTo(200, 0); expect(dominantFrequency(b.channels[1]!, 8000)!).toBeCloseTo(210, 0);
    expect(() => generateBinaural(200, 0, 1)).toThrow(/beat/);
  });
  it("DTMF uses the standard frequency pairs", () => {
    expect(dtmfFrequencies("1")).toEqual([697, 1209]); expect(dtmfFrequencies("#")).toEqual([941, 1477]); expect(dtmfFrequencies("d")).toEqual([941, 1633]); expect(dtmfFrequencies("x")).toBeNull();
    const d = generateDtmf("5-5", 100, 50, 8000);
    expect(frames(d)).toBe(2 * 1200);
    const f = dominantFrequency(d.channels[0]!.slice(0, 800), 8000, 512)!;
    expect(Math.abs(f - 770) < 25 || Math.abs(f - 1336) < 25).toBe(true);
    expect(() => generateDtmf("12x", 100, 50)).toThrow(/not a keypad key/);
    expect(() => generateDtmf("--", 100, 50)).toThrow(/number/);
  });
  it("DTMF tool takes typed text", async () => {
    const r = await run(dtmfGenerator, { text: "555 0123" }, defaults(dtmfGenerator));
    expect(r.files![0]!.name).toBe("dtmf.wav");
    await expect(run(dtmfGenerator, { text: "  " }, defaults(dtmfGenerator))).rejects.toThrow(ToolError);
  });
  it("metronome puts clicks on exact beats and accents the bar start", () => {
    const m = generateMetronome(120, 4, 2, true, 8000), x = m.channels[0]!;
    expect(frames(m)).toBe(8 * 4000);
    const energy = (b: number) => { let e = 0; for (let i = b * 4000; i < b * 4000 + 240; i++) e += Math.abs(x[i]!); return e; };
    expect(energy(0)).toBeGreaterThan(0); expect(energy(1)).toBeGreaterThan(0);
    expect(Math.abs(x[3000]!)).toBe(0);
    expect(peakOf(m)).toBeGreaterThan(0.7);
    let max1 = 0; for (let i = 4000; i < 4240; i++) max1 = Math.max(max1, Math.abs(x[i]!));
    expect(max1).toBeLessThan(peakOf(m));
    expect(() => generateMetronome(20, 4, 4, true)).toThrow(/30 and 260/);
    expect(() => generateMetronome(120, 4, 0, true)).toThrow(/Bars/);
  });
  it("binaural, metronome and sweep tools return WAVs", async () => {
    for (const [t, over] of [[binauralGenerator, { seconds: 1 }], [metronomeGenerator, { bars: 1 }], [sweepGenerator, { seconds: 1 }]] as const) {
      const r = await run(t, { text: "" }, defaults(t, over));
      expect(r.files![0]!.name.endsWith(".wav")).toBe(true); expect(duration(readWav(r.files![0]!.bytes))).toBeGreaterThan(0.5);
    }
  });
});
