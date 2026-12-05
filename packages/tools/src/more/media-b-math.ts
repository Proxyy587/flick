/** Pure video maths for the media-b tools. No DOM, so it is tested in Node. */
import { ToolError } from "@gizmobit/core";

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** "90", "1:30", "01:02:03.5" -> seconds. Empty -> null. */
export function parseTime(raw: string): number | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const parts = s.split(":");
  if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p.trim()))) throw new ToolError(`"${s}" is not a time. Use seconds (90) or minutes:seconds (1:30).`);
  return r3(parts.reduce((acc, p) => acc * 60 + Number(p), 0));
}

export function formatTime(sec: number): string {
  const s = Math.max(0, sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s - h * 3600 - m * 60;
  const ss = (x < 10 ? "0" : "") + x.toFixed(1);
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Resolve start/end (seconds, end null = to the end) against a duration. */
export function resolveRange(duration: number, start: number | null, end: number | null): { start: number; end: number } {
  if (!Number.isFinite(duration) || duration <= 0) throw new ToolError("This video does not report a length, so it can't be processed here.");
  const s = Math.max(0, start ?? 0), e = Math.min(duration, end ?? duration);
  if (s >= duration) throw new ToolError(`The start time is past the end of the video (${formatTime(duration)} long).`);
  if (e - s < 0.1) throw new ToolError("The end time must be later than the start time.");
  return { start: r3(s), end: r3(e) };
}

/** Seeking exactly to the last instant often gives a black frame, so keep a hair inside. */
export const clampSeek = (t: number, duration: number) => r3(Math.min(Math.max(0, t), Math.max(0, duration - 0.05)));

export interface FrameTimesOpts { mode: "interval" | "count"; every: number; count: number; start: number; end: number; max: number }
export function frameTimes(o: FrameTimesOpts): number[] {
  const span = o.end - o.start;
  if (!(span > 0)) throw new ToolError("There is no time between the start and the end.");
  const times: number[] = [];
  if (o.mode === "count") {
    const n = Math.floor(o.count);
    if (!(n >= 1)) throw new ToolError("Ask for at least one frame.");
    if (n > o.max) throw new ToolError(`That is ${n} frames. The limit is ${o.max}.`);
    for (let i = 0; i < n; i++) times.push(r3(o.start + ((i + 0.5) * span) / n));
  } else {
    if (!(o.every > 0)) throw new ToolError("The gap between frames must be more than zero seconds.");
    const n = Math.floor((span - 1e-9) / o.every) + 1;
    if (n > o.max) throw new ToolError(`One frame every ${o.every}s would make ${n} frames. The limit is ${o.max}. Use a longer gap or a shorter range.`);
    for (let i = 0; i < n; i++) times.push(r3(o.start + i * o.every));
  }
  return times;
}

export interface GridLayout { width: number; height: number; thumbW: number; thumbH: number; cols: number; rows: number; cells: { x: number; y: number }[] }
export function gridLayout(count: number, cols: number, thumbW: number, srcW: number, srcH: number, gap = 8, pad = 8): GridLayout {
  if (count < 1) throw new ToolError("Nothing to lay out.");
  if (!(srcW > 0 && srcH > 0)) throw new ToolError("This video has no picture size.");
  const c = Math.max(1, Math.min(Math.floor(cols) || 1, count)), rows = Math.ceil(count / c);
  const tw = Math.max(16, Math.round(thumbW)), th = Math.max(1, Math.round((tw * srcH) / srcW));
  const cells = Array.from({ length: count }, (_, i) => ({ x: pad + (i % c) * (tw + gap), y: pad + Math.floor(i / c) * (th + gap) }));
  return { width: pad * 2 + c * tw + (c - 1) * gap, height: pad * 2 + rows * th + (rows - 1) * gap, thumbW: tw, thumbH: th, cols: c, rows, cells };
}

export const evenSize = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Fit inside a box without upscaling; keeps aspect; even numbers (encoders prefer them). */
export function fitSize(w: number, h: number, maxW: number, maxH: number): [number, number] {
  const k = Math.min(1, maxW > 0 ? maxW / w : 1, maxH > 0 ? maxH / h : 1);
  return k >= 1 ? [evenSize(w), evenSize(h)] : [evenSize(w * k), evenSize(h * k)];
}

/** Resize by width and/or height, keeping the shape unless both are given and `keep` is false. */
export function resizeTo(w: number, h: number, width: number, height: number, keep: boolean): [number, number] {
  if (!(width > 0) && !(height > 0)) throw new ToolError("Enter a width, a height, or both.");
  let nw: number, nh: number;
  if (width > 0 && height > 0) {
    if (keep) { const k = Math.min(width / w, height / h); nw = w * k; nh = h * k; } else { nw = width; nh = height; }
  } else if (width > 0) { nw = width; nh = (h * width) / w; } else { nh = height; nw = (w * height) / h; }
  if (nw > 7680 || nh > 7680) throw new ToolError("That is bigger than 8K. Pick a smaller size.");
  return [evenSize(nw), evenSize(nh)];
}

export interface Rect { x: number; y: number; w: number; h: number }
/** Largest rectangle of the ratio inside w x h. `pos` 0..100 slides it along the side that is cut (50 = centred). */
export function cropRect(w: number, h: number, rw: number, rh: number, pos = 50): Rect {
  if (!(rw > 0 && rh > 0)) throw new ToolError("Pick a shape to crop to.");
  const t = rw / rh;
  let cw = w, ch = Math.round(w / t);
  if (ch > h) { ch = h; cw = Math.round(h * t); }
  cw = Math.max(2, cw - (cw % 2)); ch = Math.max(2, ch - (ch % 2));
  const p = Math.min(100, Math.max(0, pos)) / 100;
  return { x: Math.round((w - cw) * p), y: Math.round((h - ch) * p), w: cw, h: ch };
}

export type Rotation = 0 | 90 | 180 | 270;
export interface FramePlan { crop: Rect; drawW: number; drawH: number; outW: number; outH: number; rotate: Rotation; flipH: boolean; flipV: boolean }
/**
 * Where each source frame goes. Order: crop, scale, rotate clockwise, then flip the result
 * left-right / top-bottom (so "flip horizontal" always means what you see on screen).
 */
export function planFrame(o: { srcW: number; srcH: number; crop?: Rect; rotate?: number; flipH?: boolean; flipV?: boolean; maxW?: number; maxH?: number; width?: number; height?: number }): FramePlan {
  if (!(o.srcW > 0 && o.srcH > 0)) throw new ToolError("This video has no picture size, so it can't be processed here.");
  const rot = (((Math.round((o.rotate ?? 0) / 90) * 90) % 360) + 360) % 360 as Rotation;
  const crop = o.crop ?? { x: 0, y: 0, w: o.srcW, h: o.srcH };
  let dw: number, dh: number;
  if (o.width && o.height) { dw = o.width; dh = o.height; }
  else if (o.maxW || o.maxH) [dw, dh] = fitSize(crop.w, crop.h, o.maxW ?? 0, o.maxH ?? 0);
  else { dw = evenSize(crop.w); dh = evenSize(crop.h); }
  const swap = rot === 90 || rot === 270;
  return { crop, drawW: dw, drawH: dh, outW: swap ? dh : dw, outH: swap ? dw : dh, rotate: rot, flipH: !!o.flipH, flipV: !!o.flipV };
}

export interface SpeedPlan { speed: number; outDuration: number }
export function speedPlan(start: number, end: number, speed: number): SpeedPlan {
  if (!(speed >= 0.25 && speed <= 4)) throw new ToolError("Speed must be between 0.25x and 4x.");
  return { speed, outDuration: r3((end - start) / speed) };
}

export const QUALITY_BPP = { high: 0.1, balanced: 0.06, small: 0.03 } as const;
/** Video bitrate in bits per second from picture size, frame rate and a quality preset. */
export function bitrateFor(w: number, h: number, fps: number, quality: keyof typeof QUALITY_BPP): number {
  return Math.round(Math.min(25_000_000, Math.max(150_000, QUALITY_BPP[quality] * w * h * fps)));
}

export const WEBM_TYPES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
export const MP4_TYPES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4;codecs=avc1", "video/mp4"];
export function pickRecorderMime(want: "webm" | "mp4" | "auto", supported: (t: string) => boolean): string {
  const order = want === "webm" ? WEBM_TYPES : want === "mp4" ? MP4_TYPES : [...WEBM_TYPES, ...MP4_TYPES];
  const hit = order.find((t) => supported(t));
  if (!hit) throw new ToolError(want === "mp4" ? "This browser can't write MP4. Choose WebM instead." : "This browser can't record video files. Try a recent Chrome, Edge or Firefox.");
  return hit;
}
export const extForMime = (m: string) => (m.startsWith("video/mp4") ? "mp4" : "webm");
export const baseMime = (m: string) => m.split(";")[0]!;

export const stem = (n: string) => n.replace(/\.[^.\\/]+$/, "") || "video";
export function frameName(base: string, i: number, total: number, t: number, ext: string): string {
  const w = Math.max(3, String(total).length);
  return `${base}-frame-${String(i + 1).padStart(w, "0")}-${t.toFixed(2)}s.${ext}`;
}

export const naturalCompare = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** Guard so a GIF job cannot eat all memory (RGBA bytes held at once). */
export function gifBudget(frames: number, w: number, h: number, limit = 400_000_000) {
  if (frames * w * h * 4 > limit) throw new ToolError(`${frames} frames at ${w}x${h} is too much to hold in memory. Lower the width, frame rate or length.`);
}

export function describeVideo(f: { name: string; size: number; duration: number; width: number; height: number }) {
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a), d = g(f.width, f.height) || 1;
  const kbps = f.duration > 0 ? Math.round((f.size * 8) / f.duration / 1000) : 0;
  return { aspect: `${f.width / d}:${f.height / d}`, kbps, megapixels: r3((f.width * f.height) / 1e6) };
}

export function guessVideoMime(name: string, declared: string): string {
  if (declared.startsWith("video/")) return declared;
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return ({ mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", ogv: "video/ogg", mkv: "video/x-matroska" } as Record<string, string>)[ext] ?? "video/mp4";
}
