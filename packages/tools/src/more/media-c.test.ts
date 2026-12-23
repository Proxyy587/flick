import { describe, expect, it } from "vitest";
import { generateNoise, generateTone } from "./media-a-dsp";
import { rmsOf, sliceAudio, type Audio } from "./media-a-wav";
import { aacConfig, cuesAt, denoise, drawCaptions, muxM4a, muxOgg, plainCue, sizePlan, wrapLines } from "./media-c-lib";

const SR = 16000, mix = (a: Audio, b: Audio, gate: (t: number) => number): Audio => ({ sampleRate: a.sampleRate, channels: a.channels.map((c, k) => c.map((v, i) => v * gate(i / SR) + b.channels[k % b.channels.length]![i]!)) });
const db = (x: number) => 20 * Math.log10(x);
describe("denoise", () => {
  const tone = generateTone("sine", 440, 4, SR, 0.4), hiss = generateNoise("white", 4, SR, 0.03, 3), noisy = mix(tone, hiss, (t) => (t % 2 < 1 ? 1 : 0));
  it("turns the gaps down a lot and leaves the sound alone", async () => {
    const out = await denoise(noisy, { strength: 1, rumble: false }), gap = (a: Audio) => rmsOf(sliceAudio(a, Math.round(1.3 * SR), Math.round(1.8 * SR))), on = (a: Audio) => rmsOf(sliceAudio(a, Math.round(2.3 * SR), Math.round(2.8 * SR)));
    expect(db(gap(out) / gap(noisy))).toBeLessThan(-15); expect(Math.abs(db(on(out) / on(noisy)))).toBeLessThan(0.6); expect(out.channels[0]).toHaveLength(noisy.channels[0]!.length);
  });
  it("strength 0 gives the sound back, both channels in place", async () => {
    const st: Audio = { sampleRate: SR, channels: [tone.channels[0]!, hiss.channels[0]!] }, out = await denoise(st, { strength: 0, rumble: false });
    for (let c = 0; c < 2; c++) { let worst = 0; for (let i = 3000; i < SR * 3; i++) worst = Math.max(worst, Math.abs(out.channels[c]![i]! - st.channels[c]![i]!)); expect(worst).toBeLessThan(0.02); }
  });
  it("cuts rumble, survives silence and very short sounds", async () => {
    const low = generateTone("sine", 25, 2, SR, 0.5); expect(rmsOf(await denoise(low, { strength: 0, rumble: true }))).toBeLessThan(rmsOf(low) * 0.35);
    const none: Audio = { sampleRate: SR, channels: [new Float32Array(SR)] }; expect(rmsOf(await denoise(none, { strength: 1, rumble: true }))).toBe(0); const tiny: Audio = { sampleRate: SR, channels: [new Float32Array(10)] }; expect(await denoise(tiny, { strength: 1, rumble: true })).toBe(tiny);
  });
});
describe("containers", () => {
  const text = (b: Uint8Array) => String.fromCharCode(...b), packets = Array.from({ length: 120 }, (_, i) => ({ data: new Uint8Array(200 + i).fill(i), samples: 960 }));
  it("m4a: the sample table points at the first packet and boxes add up", () => {
    const f = muxM4a(packets.map((p) => ({ ...p, samples: 1024 })), { sampleRate: 44100, channels: 2, bitrate: 96000, config: aacConfig(44100, 2) }), d = new DataView(f.buffer), names: string[] = [];
    for (let o = 0; o < f.length; ) { names.push(text(f.subarray(o + 4, o + 8))); o += d.getUint32(o); } expect(names).toEqual(["ftyp", "moov", "mdat"]);
    const at = d.getUint32(text(f).indexOf("stco") + 12); expect([...f.subarray(at, at + 4)]).toEqual([0, 0, 0, 0]); expect(f[at + 200]).toBe(1); expect(at + packets.reduce((n, p) => n + p.data.length, 0)).toBe(f.length);
  });
  it("AAC settings match the standard values", () => { expect([...aacConfig(44100, 2)]).toEqual([0x12, 0x10]); expect([...aacConfig(48000, 1)]).toEqual([0x11, 0x88]); expect(() => aacConfig(12345, 1)).toThrow(); });
  it("ogg: pages are numbered, end is marked, time adds up", () => {
    const f = muxOgg(packets, { channels: 1, sampleRate: 44100, skip: 312 }), d = new DataView(f.buffer); let n = 0, last = 0, flags = 0;
    for (let o = 0; o < f.length; ) { expect(text(f.subarray(o, o + 4))).toBe("OggS"); expect(d.getUint32(o + 18, true)).toBe(n++); flags = f[o + 5]!; last = d.getUint32(o + 6, true); const segs = f[o + 26]!; o += 27 + segs + f.subarray(o + 27, o + 27 + segs).reduce((a, b) => a + b, 0); }
    expect(n).toBeGreaterThan(3); expect(flags).toBe(4); expect(last).toBe(120 * 960);
  });
});
describe("size plan and captions", () => {
  it("spends less for longer videos and gives up when it must", () => { const a = sizePlan(25e6, 60, 1920, true)!, b = sizePlan(25e6, 600, 1920, true)!; expect(((a.bitrate + a.audio) * 60) / 8).toBeLessThan(25e6); expect(b.maxSide).toBeLessThan(a.maxSide); expect(sizePlan(1e6, 3600, 1920, true)).toBeNull(); expect(sizePlan(25e6, 5, 640, false)!.maxSide).toBe(640); });
  it("shows the right cue and plain words", () => { const c = [{ start: 0, end: 1000, text: "<i>Hi</i> &amp; bye" }, { start: 1000, end: 2000, text: "two" }]; expect(cuesAt(c, 999)).toHaveLength(1); expect(cuesAt(c, 1000)[0]!.text).toBe("two"); expect(cuesAt(c, 5000)).toEqual([]); expect(plainCue(c[0]!.text)).toBe("Hi & bye"); });
  it("wraps long lines and draws each", () => {
    expect(wrapLines("one two three", 7, (s) => s.length)).toEqual(["one two", "three"]); const drawn: string[] = [];
    const g = { save() {}, restore() {}, setTransform() {}, measureText: (s: string) => ({ width: s.length * 20 }), fillText: (s: string) => drawn.push(s), strokeText() {}, fillRect() {}, beginPath() {}, fill() {} };
    drawCaptions(g as never, 200, 100, 500, [{ start: 0, end: 1000, text: "hello wide world" }], { size: 6, color: "#fff", back: "outline", place: "bottom", font: "sans-serif" }); expect(drawn).toEqual(["hello", "wide", "world"]);
  });
});
