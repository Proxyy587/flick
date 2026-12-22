import { ToolError, throwIfAborted, type FileInput, type OptionField, type OutputFile, type ToolContext, type ToolDefinition, type ToolInput } from "@flick/core";
import { defineTool, formatBytes, optB, optN, optS } from "../util";
import { zipOutputs } from "../files";
import { encodeGif } from "./media-b-gif";
import {
  baseMime, bitrateFor, clampSeek, cropRect, describeVideo, extForMime, formatTime, frameName, frameTimes, gifBudget, gridLayout,
  guessVideoMime, naturalCompare, parseTime, pickRecorderMime, planFrame, resizeTo, resolveRange, speedPlan, stem, type FramePlan, type Rect,
} from "./media-b-math";

const VIDEO = { mime: ["video/"], min: 1, max: 1 };
const MAX_VIDEO_BYTES = 1_500_000_000;
const NEEDS = "This browser can't process video here. Try a recent Chrome, Edge, Firefox or Safari.";

/* ---------- browser plumbing (UNVERIFIED in Node; the maths above it is tested) ---------- */

interface Opened { video: HTMLVideoElement; duration: number; width: number; height: number; dispose: () => void }

async function openVideo(f: FileInput, wantAudio = false): Promise<Opened> {
  if (typeof document === "undefined" || typeof URL === "undefined") throw new ToolError(NEEDS);
  if (f.bytes.length > MAX_VIDEO_BYTES) throw new ToolError(`${f.name} is larger than 1.5 GB, which is too much to process in the browser.`);
  const url = URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: guessVideoMime(f.name, f.type) }));
  const video = document.createElement("video");
  video.preload = "auto"; video.playsInline = true; video.muted = !wantAudio; video.src = url;
  const dispose = () => { video.pause(); video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); };
  try {
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error("timeout")), 30000);
      video.onloadeddata = () => { clearTimeout(t); res(); };
      video.onerror = () => { clearTimeout(t); rej(new Error("decode")); };
    });
  } catch {
    dispose();
    throw new ToolError(`${f.name} could not be opened. This browser may not support its video format or codec (try MP4 with H.264, or WebM).`);
  }
  // WebM files made by MediaRecorder (screen recorders, other tools) have no length written in them, so the browser reports Infinity.
  // Seeking far past the end makes it read the whole file and learn the real length.
  if (video.duration === Infinity && video.videoWidth) {
    try {
      await new Promise<void>((res, rej) => { const t = setTimeout(() => rej(new Error("timeout")), 20000); const done = () => { if (Number.isFinite(video.duration)) { clearTimeout(t); video.removeEventListener("timeupdate", done); res(); } }; video.addEventListener("timeupdate", done); video.currentTime = 1e101; });
      video.currentTime = 0; await new Promise<void>((res) => { if (video.currentTime === 0 && video.readyState >= 2) res(); else video.addEventListener("seeked", () => res(), { once: true }); });
    } catch { /* falls through to the error below */ }
  }
  if (!Number.isFinite(video.duration) || !video.videoWidth) { dispose(); throw new ToolError(`${f.name} has no readable picture or length (live streams and audio-only files do not work).`); }
  return { video, duration: video.duration, width: video.videoWidth, height: video.videoHeight, dispose };
}

async function seekTo(video: HTMLVideoElement, t: number) {
  if (Math.abs(video.currentTime - t) < 0.001 && video.readyState >= 2) return;
  await new Promise<void>((res, rej) => {
    const timer = setTimeout(() => { video.removeEventListener("seeked", ok); rej(new ToolError("The video stopped responding while jumping to a frame.")); }, 15000);
    const ok = () => { clearTimeout(timer); res(); };
    video.addEventListener("seeked", ok, { once: true });
    video.currentTime = t;
  });
}

function needCanvas() { if (typeof OffscreenCanvas === "undefined") throw new ToolError(NEEDS); }
async function blobBytes(c: OffscreenCanvas, type: string, quality = 0.92): Promise<Uint8Array> {
  const b = await c.convertToBlob({ type, quality });
  if (b.type !== type) throw new ToolError(`This browser can't save ${type.split("/")[1]!.toUpperCase()}. Choose PNG instead.`);
  return new Uint8Array(await b.arrayBuffer());
}
function grab(video: HTMLVideoElement, w: number, h: number): OffscreenCanvas {
  const c = new OffscreenCanvas(w, h), g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high"; g.drawImage(video, 0, 0, w, h);
  return c;
}

interface TranscodeOpts { start: number | null; end: number | null; plan: (w: number, h: number) => FramePlan; keepAudio: boolean; speed: number; fps: number; mime: string; bitrate: (p: FramePlan) => number }

/** Plays the video in real time, redraws each frame on a canvas and records it with MediaRecorder. */
async function transcode(f: FileInput, o: TranscodeOpts, ctx: ToolContext): Promise<{ file: OutputFile; plan: FramePlan; seconds: number }> {
  if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement === "undefined" || !("captureStream" in HTMLCanvasElement.prototype)) throw new ToolError("This browser can't record video. Try a recent Chrome, Edge or Firefox.");
  const op = await openVideo(f, o.keepAudio);
  let audioCtx: AudioContext | undefined;
  try {
    const { video } = op, range = resolveRange(op.duration, o.start, o.end), plan = o.plan(op.width, op.height);
    const canvas = document.createElement("canvas"); canvas.width = plan.outW; canvas.height = plan.outH;
    const g = canvas.getContext("2d")!;
    const stream = canvas.captureStream(o.fps);
    if (o.keepAudio) {
      try {
        audioCtx = new AudioContext();
        const dest = audioCtx.createMediaStreamDestination();
        audioCtx.createMediaElementSource(video).connect(dest); // not connected to speakers, so nothing is heard
        dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
        await audioCtx.resume();
      } catch { /* no audio route: the video is still produced, without sound */ }
    }
    const rec = new MediaRecorder(stream, { mimeType: o.mime, videoBitsPerSecond: o.bitrate(plan) });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>((res) => { rec.onstop = () => res(); });
    await seekTo(video, clampSeek(range.start, op.duration));
    video.playbackRate = o.speed;
    (video as HTMLVideoElement & { preservesPitch: boolean }).preservesPitch = true;
    const draw = () => {
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, plan.outW, plan.outH);
      g.translate(plan.outW / 2, plan.outH / 2);
      g.scale(plan.flipH ? -1 : 1, plan.flipV ? -1 : 1);
      g.rotate((plan.rotate * Math.PI) / 180);
      g.drawImage(video, plan.crop.x, plan.crop.y, plan.crop.w, plan.crop.h, -plan.drawW / 2, -plan.drawH / 2, plan.drawW, plan.drawH);
    };
    rec.start(1000);
    try { await video.play(); } catch { rec.stop(); throw new ToolError("The browser would not start playing the video. Click Run again, and keep this tab open and in front."); }
    const rvfc = (video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }).requestVideoFrameCallback?.bind(video);
    const schedule = (fn: () => void) => (rvfc ? rvfc(fn) : requestAnimationFrame(fn));
    await new Promise<void>((resolve) => {
      const tick = () => {
        if (ctx.signal.aborted) return resolve();
        draw();
        ctx.onProgress(Math.min(0.99, (video.currentTime - range.start) / (range.end - range.start)), "Recording in real time");
        if (video.ended || video.currentTime >= range.end - 0.02) return resolve();
        schedule(tick);
      };
      tick();
    });
    video.pause();
    if (rec.state !== "inactive") rec.stop();
    await stopped;
    throwIfAborted(ctx);
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    if (!bytes.length) throw new ToolError("The browser produced an empty file. Try another output format.");
    return { file: { name: `${stem(f.name)}.${extForMime(o.mime)}`, mime: baseMime(o.mime), bytes }, plan, seconds: (range.end - range.start) / o.speed };
  } finally {
    void audioCtx?.close().catch(() => {});
    op.dispose();
  }
}

const needVideo = (i: ToolInput) => { const f = i.files?.[0]; if (!f) throw new ToolError("Add a video first."); return f; };
const TIME_OPTS = (what: string): OptionField[] => [
  { kind: "text", key: "start", label: `${what} start (seconds or m:ss)`, default: "0", placeholder: "0" },
  { kind: "text", key: "end", label: `${what} end (blank = to the end)`, default: "", placeholder: "1:30" },
];
const readRange = (o: Record<string, string | number | boolean>) => ({ start: parseTime(optS(o, "start")), end: parseTime(optS(o, "end")) });
const FORMAT_OPT: OptionField = { kind: "select", key: "format", label: "Output format", default: "auto", options: [{ value: "auto", label: "Best the browser can do" }, { value: "webm", label: "WebM" }, { value: "mp4", label: "MP4 (Chrome, Safari, Edge)" }] };
const AUDIO_OPT: OptionField = { kind: "boolean", key: "audio", label: "Keep the sound", default: true };
const supports = (t: string) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t);
const RT = "Re-encoded in real time, so it takes as long as the clip. Keep this tab in front.";

async function finish(f: FileInput, o: TranscodeOpts, ctx: ToolContext, extra: Record<string, string | number> = {}) {
  const r = await transcode(f, o, ctx);
  const out = { ...r.file, name: r.file.name.replace(/(\.[^.]+)$/, `-${extra.tag ?? "edited"}$1`) };
  delete extra.tag;
  const warn = r.file.bytes.length > f.size * 1.2 ? `The result is larger than the original; this browser's encoder is less efficient than the one that made your file. ${out.name.includes("-compressed.") ? "Try a smaller size or quality, or keep your original." : "Try the Compress Video tool."}` : undefined;
  return { files: [out], text: warn, meta: { size: formatBytes(r.file.bytes.length), original: formatBytes(f.size), length: formatTime(r.seconds), resolution: `${r.plan.outW}x${r.plan.outH}`, ...extra } };
}

const mk = (t: Omit<ToolDefinition, "processing" | "needsBrowser" | "accepts"> & { accepts?: ToolDefinition["accepts"] }) =>
  defineTool({ accepts: VIDEO, processing: "local", needsBrowser: true, ...t });

/* ---------- tools ---------- */

export const videoMetadata = mk({
  id: "video-metadata", name: "Video Metadata", category: "media",
  description: "See a video's length, size, shape and bitrate, with a preview frame.", keywords: ["video", "duration", "resolution", "info", "metadata", "mp4", "dimensions"],
  options: [{ kind: "text", key: "at", label: "Preview frame at (seconds or m:ss, blank = 10% in)", default: "", placeholder: "0:05" }],
  async run(input, o) {
    const f = needVideo(input); needCanvas();
    const at = parseTime(optS(o, "at"));
    const op = await openVideo(f);
    try {
      const d = describeVideo({ name: f.name, size: f.size, duration: op.duration, width: op.width, height: op.height });
      await seekTo(op.video, clampSeek(at ?? op.duration * 0.1, op.duration));
      const w = Math.min(op.width, 960), h = Math.max(1, Math.round((w * op.height) / op.width));
      const png = await blobBytes(grab(op.video, w, h), "image/png");
      const text = [`File        ${f.name}`, `Size        ${formatBytes(f.size)}`, `Length      ${formatTime(op.duration)} (${op.duration.toFixed(2)} s)`, `Picture     ${op.width} x ${op.height} (${d.aspect}, ${d.megapixels} MP)`, `Avg bitrate ${d.kbps} kbit/s (file size / length, includes sound)`, "", "Codec and frame rate are not exposed by the browser, so they are not shown."].join("\n");
      return { text, files: [{ name: `${stem(f.name)}-preview.png`, mime: "image/png", bytes: png }], meta: { length: formatTime(op.duration), resolution: `${op.width}x${op.height}`, bitrate: `${d.kbps} kbps` } };
    } finally { op.dispose(); }
  },
});

const IMG_FORMAT: OptionField = { kind: "select", key: "image", label: "Image format", default: "image/jpeg", options: [{ value: "image/jpeg", label: "JPEG (smaller)" }, { value: "image/png", label: "PNG (lossless)" }] };

export const videoFrameExtractor = mk({
  id: "video-frame-extractor", name: "Video Frame Extractor", category: "media",
  description: "Save still frames from a video, every few seconds or a set number, as a ZIP of images.", keywords: ["video", "frames", "extract", "screenshot", "stills", "snapshot", "zip"],
  options: [
    { kind: "select", key: "mode", label: "Pick frames by", default: "interval", options: [{ value: "interval", label: "A frame every N seconds" }, { value: "count", label: "A total number of frames" }] },
    { kind: "number", key: "every", label: "Seconds between frames", default: 5, min: 0.1, step: 0.5 },
    { kind: "number", key: "count", label: "Number of frames", default: 10, min: 1, max: 200 },
    ...TIME_OPTS("Range"), IMG_FORMAT,
  ],
  async run(input, o, ctx) {
    const f = needVideo(input); needCanvas();
    const op = await openVideo(f);
    try {
      const r = readRange(o), range = resolveRange(op.duration, r.start, r.end);
      const times = frameTimes({ mode: optS(o, "mode") === "count" ? "count" : "interval", every: optN(o, "every"), count: optN(o, "count"), start: range.start, end: range.end, max: 200 });
      const mime = optS(o, "image") === "image/png" ? "image/png" : "image/jpeg", ext = mime === "image/png" ? "png" : "jpg";
      const files: OutputFile[] = [];
      for (const [i, t] of times.entries()) {
        throwIfAborted(ctx);
        await seekTo(op.video, clampSeek(t, op.duration));
        files.push({ name: frameName(stem(f.name), i, times.length, t, ext), mime, bytes: await blobBytes(grab(op.video, op.width, op.height), mime) });
        ctx.onProgress((i + 1) / times.length, `Frame ${i + 1} of ${times.length}`);
      }
      return { files: [{ name: `${stem(f.name)}-frames.zip`, mime: "application/zip", bytes: zipOutputs(files) }], meta: { frames: files.length, resolution: `${op.width}x${op.height}` } };
    } finally { op.dispose(); }
  },
});

export const videoThumbnails = mk({
  id: "video-thumbnails", name: "Video Thumbnails", category: "media",
  description: "Make one contact-sheet image of evenly spaced thumbnails from a video.", keywords: ["video", "thumbnails", "contact sheet", "grid", "storyboard", "preview", "sprite"],
  options: [
    { kind: "number", key: "count", label: "Number of thumbnails", default: 12, min: 1, max: 100 },
    { kind: "number", key: "cols", label: "Thumbnails per row", default: 4, min: 1, max: 12 },
    { kind: "number", key: "width", label: "Thumbnail width (px)", default: 320, min: 64, max: 960 },
    { kind: "boolean", key: "labels", label: "Print the time on each thumbnail", default: true },
    { kind: "select", key: "image", label: "Image format", default: "image/png", options: [{ value: "image/png", label: "PNG" }, { value: "image/jpeg", label: "JPEG (smaller)" }] },
  ],
  async run(input, o, ctx) {
    const f = needVideo(input); needCanvas();
    const op = await openVideo(f);
    try {
      const times = frameTimes({ mode: "count", every: 0, count: optN(o, "count"), start: 0, end: op.duration, max: 100 });
      const lay = gridLayout(times.length, optN(o, "cols"), optN(o, "width"), op.width, op.height);
      if (lay.width * lay.height > 80_000_000) throw new ToolError("That sheet would be too large. Use fewer or smaller thumbnails.");
      const sheet = new OffscreenCanvas(lay.width, lay.height), g = sheet.getContext("2d")!;
      g.fillStyle = "#111"; g.fillRect(0, 0, lay.width, lay.height);
      g.imageSmoothingQuality = "high";
      for (const [i, t] of times.entries()) {
        throwIfAborted(ctx);
        await seekTo(op.video, clampSeek(t, op.duration));
        const c = lay.cells[i]!;
        g.drawImage(op.video, c.x, c.y, lay.thumbW, lay.thumbH);
        if (optB(o, "labels")) {
          const label = formatTime(t); g.font = `${Math.max(11, Math.round(lay.thumbW / 22))}px sans-serif`;
          const tw = g.measureText(label).width + 8, th = Math.max(11, Math.round(lay.thumbW / 22)) + 6;
          g.fillStyle = "rgba(0,0,0,0.65)"; g.fillRect(c.x + lay.thumbW - tw - 4, c.y + lay.thumbH - th - 4, tw, th);
          g.fillStyle = "#fff"; g.textBaseline = "middle"; g.fillText(label, c.x + lay.thumbW - tw, c.y + lay.thumbH - th / 2 - 4);
        }
        ctx.onProgress((i + 1) / times.length);
      }
      const mime = optS(o, "image") === "image/jpeg" ? "image/jpeg" : "image/png";
      return { files: [{ name: `${stem(f.name)}-thumbnails.${mime === "image/png" ? "png" : "jpg"}`, mime, bytes: await blobBytes(sheet, mime) }], meta: { thumbnails: times.length, sheet: `${lay.width}x${lay.height}` } };
    } finally { op.dispose(); }
  },
});

/* ---------- GIF tools ---------- */

export const videoToGif = mk({
  id: "video-to-gif", name: "Video to GIF", category: "media",
  description: "Turn a short part of a video into an animated GIF (no sound, up to 20 seconds).", keywords: ["gif", "video to gif", "animated", "clip", "meme", "convert", "loop"],
  options: [
    { kind: "text", key: "start", label: "Start (seconds or m:ss)", default: "0" },
    { kind: "number", key: "length", label: "Length (seconds, max 20)", default: 5, min: 0.5, max: 20, step: 0.5 },
    { kind: "number", key: "fps", label: "Frames per second", default: 10, min: 1, max: 20 },
    { kind: "number", key: "width", label: "Width (px, never enlarged)", default: 480, min: 48, max: 800 },
    { kind: "boolean", key: "loop", label: "Loop forever", default: true },
  ],
  async run(input, o, ctx) {
    const f = needVideo(input); needCanvas();
    const op = await openVideo(f);
    try {
      const start = parseTime(optS(o, "start")) ?? 0, len = Math.min(20, Math.max(0.5, optN(o, "length"))), fps = Math.min(20, Math.max(1, Math.round(optN(o, "fps"))));
      const range = resolveRange(op.duration, start, start + len);
      const w = Math.min(op.width, Math.max(48, Math.round(optN(o, "width")))), h = Math.max(1, Math.round((w * op.height) / op.width));
      const times = frameTimes({ mode: "interval", every: 1 / fps, count: 0, start: range.start, end: range.end, max: 400 });
      gifBudget(times.length, w, h);
      const frames = [];
      for (const [i, t] of times.entries()) {
        throwIfAborted(ctx);
        await seekTo(op.video, clampSeek(t, op.duration));
        frames.push({ rgba: grab(op.video, w, h).getContext("2d")!.getImageData(0, 0, w, h).data, delayMs: 1000 / fps });
        ctx.onProgress((i + 1) / times.length, `Frame ${i + 1} of ${times.length}`);
      }
      const bytes = encodeGif(w, h, frames, { loop: optB(o, "loop") ? 0 : -1 });
      return { files: [{ name: `${stem(f.name)}.gif`, mime: "image/gif", bytes }], meta: { frames: frames.length, size: formatBytes(bytes.length), resolution: `${w}x${h}` } };
    } finally { op.dispose(); }
  },
});

export const imageSequenceToGif = defineTool({
  id: "image-sequence-to-gif", name: "Images to GIF", category: "media", alsoIn: ["images"],
  description: "Turn several images into one animated GIF, in name order or the order you add them.", keywords: ["gif", "images to gif", "animation", "slideshow", "frames", "animated", "sequence"],
  accepts: { mime: ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"], min: 1, max: 200 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "number", key: "delay", label: "Time per image (milliseconds)", default: 500, min: 20, max: 10000, step: 50 },
    { kind: "number", key: "width", label: "Width (px, first image sets the shape)", default: 480, min: 16, max: 1000 },
    { kind: "boolean", key: "sort", label: "Sort by file name (1, 2, 10 in order)", default: true },
    { kind: "boolean", key: "loop", label: "Loop forever", default: true },
  ],
  async run(input, o, ctx) {
    const fs = [...(input.files ?? [])];
    if (!fs.length) throw new ToolError("Add some images first.");
    if (typeof createImageBitmap === "undefined" || typeof OffscreenCanvas === "undefined") throw new ToolError(NEEDS);
    if (optB(o, "sort")) fs.sort((a, b) => naturalCompare(a.name, b.name));
    const bitmaps: ImageBitmap[] = [];
    try {
      for (const f of fs) {
        try { bitmaps.push(await createImageBitmap(new Blob([f.bytes as BlobPart]))); }
        catch { throw new ToolError(`${f.name} could not be read as an image.`); }
      }
      const first = bitmaps[0]!, w = Math.min(first.width, Math.max(16, Math.round(optN(o, "width")))), h = Math.max(1, Math.round((w * first.height) / first.width));
      gifBudget(bitmaps.length, w, h);
      const delay = Math.min(10000, Math.max(20, optN(o, "delay")));
      const frames = bitmaps.map((b, i) => {
        throwIfAborted(ctx);
        const c = new OffscreenCanvas(w, h), g = c.getContext("2d", { willReadFrequently: true })!;
        g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
        const k = Math.min(w / b.width, h / b.height), dw = b.width * k, dh = b.height * k;
        g.drawImage(b, (w - dw) / 2, (h - dh) / 2, dw, dh);
        ctx.onProgress((i + 1) / bitmaps.length);
        return { rgba: g.getImageData(0, 0, w, h).data, delayMs: delay };
      });
      const bytes = encodeGif(w, h, frames, { loop: optB(o, "loop") ? 0 : -1 });
      return { files: [{ name: "animation.gif", mime: "image/gif", bytes }], meta: { frames: frames.length, size: formatBytes(bytes.length), resolution: `${w}x${h}` } };
    } finally { bitmaps.forEach((b) => b.close()); }
  },
});

/* ---------- re-encoding tools ---------- */

const fpsOf = (o: Record<string, string | number | boolean>) => Math.min(60, Math.max(5, Math.round(optN(o, "fps") || 30)));
const FPS_OPT: OptionField = { kind: "number", key: "fps", label: "Frames per second of the result", default: 30, min: 5, max: 60 };
const mimeOf = (o: Record<string, string | number | boolean>) => pickRecorderMime((["webm", "mp4"].includes(optS(o, "format")) ? optS(o, "format") : "auto") as "auto" | "webm" | "mp4", supports);
const bitrateQ = (o: Record<string, string | number | boolean>, fps: number) => (p: FramePlan) => bitrateFor(p.outW, p.outH, fps, (["high", "balanced", "small"].includes(optS(o, "quality")) ? optS(o, "quality") : "high") as "high");
const QUALITY_OPT = (d: string): OptionField => ({ kind: "select", key: "quality", label: "Quality", default: d, options: [{ value: "high", label: "High" }, { value: "balanced", label: "Balanced" }, { value: "small", label: "Small file" }] });

export const trimVideo = mk({
  id: "trim-video", name: "Trim Video", category: "media",
  description: `Cut a video to a start and end time. ${RT}`, keywords: ["trim", "cut", "clip", "video", "shorten", "crop time", "split"],
  options: [...TIME_OPTS("Keep from"), AUDIO_OPT, FORMAT_OPT, FPS_OPT, QUALITY_OPT("high")],
  async run(input, o, ctx) {
    const f = needVideo(input), r = readRange(o), fps = fpsOf(o);
    return finish(f, { ...r, plan: (w, h) => planFrame({ srcW: w, srcH: h }), keepAudio: optB(o, "audio"), speed: 1, fps, mime: mimeOf(o), bitrate: bitrateQ(o, fps) }, ctx, { tag: "trimmed" });
  },
});

const RATIOS: Record<string, [number, number]> = { "1:1": [1, 1], "9:16": [9, 16], "4:5": [4, 5], "16:9": [16, 9] };
export const cropVideo = mk({
  id: "crop-video", name: "Crop Video", category: "media",
  description: `Crop a video to 1:1, 9:16, 4:5 or 16:9. ${RT}`, keywords: ["crop", "video", "square", "vertical", "reels", "tiktok", "aspect ratio", "9:16"],
  options: [
    { kind: "select", key: "ratio", label: "Shape", default: "1:1", options: [{ value: "1:1", label: "Square 1:1" }, { value: "9:16", label: "Vertical 9:16" }, { value: "4:5", label: "Portrait 4:5" }, { value: "16:9", label: "Widescreen 16:9" }] },
    { kind: "number", key: "pos", label: "Position of the crop (0 = left/top, 100 = right/bottom)", default: 50, min: 0, max: 100 },
    AUDIO_OPT, FORMAT_OPT, FPS_OPT, QUALITY_OPT("high"),
  ],
  async run(input, o, ctx) {
    const f = needVideo(input), fps = fpsOf(o), [rw, rh] = RATIOS[optS(o, "ratio")] ?? [1, 1];
    return finish(f, { start: null, end: null, plan: (w, h) => planFrame({ srcW: w, srcH: h, crop: cropRect(w, h, rw, rh, optN(o, "pos")) }), keepAudio: optB(o, "audio"), speed: 1, fps, mime: mimeOf(o), bitrate: bitrateQ(o, fps) }, ctx, { tag: `${rw}x${rh}` });
  },
});

export const compressVideo = mk({
  id: "compress-video", name: "Compress Video", category: "media",
  description: `Shrink a video with a lower resolution and bitrate. ${RT}`, keywords: ["compress", "video", "reduce size", "smaller", "bitrate", "shrink", "optimize"],
  options: [
    { kind: "select", key: "height", label: "Largest side", default: "720", options: [{ value: "0", label: "Keep size" }, { value: "1080", label: "1080" }, { value: "720", label: "720" }, { value: "480", label: "480" }, { value: "360", label: "360" }] },
    QUALITY_OPT("small"), AUDIO_OPT, FORMAT_OPT, { ...FPS_OPT, default: 24 },
  ],
  async run(input, o, ctx) {
    const f = needVideo(input), fps = fpsOf(o), cap = Number(optS(o, "height")) || 0;
    return finish(f, { start: null, end: null, plan: (w, h) => planFrame({ srcW: w, srcH: h, maxW: cap, maxH: cap }), keepAudio: optB(o, "audio"), speed: 1, fps, mime: mimeOf(o), bitrate: bitrateQ(o, fps) }, ctx, { tag: "compressed" });
  },
});

export const resizeVideo = mk({
  id: "resize-video", name: "Resize Video", category: "media",
  description: `Change a video's width and height. ${RT}`, keywords: ["resize", "video", "scale", "dimensions", "resolution", "width", "height"],
  options: [
    { kind: "number", key: "width", label: "Width (px, 0 = automatic)", default: 1280, min: 0, max: 7680 },
    { kind: "number", key: "height", label: "Height (px, 0 = automatic)", default: 0, min: 0, max: 7680 },
    { kind: "boolean", key: "keep", label: "Keep the original shape", default: true },
    AUDIO_OPT, FORMAT_OPT, FPS_OPT, QUALITY_OPT("high"),
  ],
  async run(input, o, ctx) {
    const f = needVideo(input), fps = fpsOf(o);
    return finish(f, {
      start: null, end: null, keepAudio: optB(o, "audio"), speed: 1, fps, mime: mimeOf(o), bitrate: bitrateQ(o, fps),
      plan: (w, h) => { const [nw, nh] = resizeTo(w, h, optN(o, "width"), optN(o, "height"), optB(o, "keep")); return planFrame({ srcW: w, srcH: h, width: nw, height: nh }); },
    }, ctx, { tag: "resized" });
  },
});

export const removeAudioFromVideo = mk({
  id: "remove-audio-from-video", name: "Remove Audio from Video", category: "media",
  description: `Make a silent copy of a video. ${RT}`, keywords: ["remove audio", "mute", "silent", "video", "strip sound", "no sound"],
  options: [FORMAT_OPT, FPS_OPT, QUALITY_OPT("high")],
  async run(input, o, ctx) {
    const f = needVideo(input), fps = fpsOf(o);
    return finish(f, { start: null, end: null, plan: (w, h) => planFrame({ srcW: w, srcH: h }), keepAudio: false, speed: 1, fps, mime: mimeOf(o), bitrate: bitrateQ(o, fps) }, ctx, { tag: "silent" });
  },
});

export const rotateFlipVideo = mk({
  id: "rotate-flip-video", name: "Rotate / Flip Video", category: "media",
  description: `Rotate a video by 90 degrees steps or mirror it. ${RT}`, keywords: ["rotate", "flip", "mirror", "video", "turn", "sideways", "orientation"],
  options: [
    { kind: "select", key: "rotate", label: "Rotate clockwise", default: "90", options: [{ value: "0", label: "Don't rotate" }, { value: "90", label: "90 degrees" }, { value: "180", label: "180 degrees" }, { value: "270", label: "270 degrees (90 anticlockwise)" }] },
    { kind: "boolean", key: "flipH", label: "Mirror left to right", default: false },
    { kind: "boolean", key: "flipV", label: "Flip top to bottom", default: false },
    AUDIO_OPT, FORMAT_OPT, FPS_OPT, QUALITY_OPT("high"),
  ],
  async run(input, o, ctx) {
    const f = needVideo(input), fps = fpsOf(o), rot = Number(optS(o, "rotate")) || 0;
    if (!rot && !optB(o, "flipH") && !optB(o, "flipV")) throw new ToolError("Choose a rotation or a flip first.");
    return finish(f, { start: null, end: null, plan: (w, h) => planFrame({ srcW: w, srcH: h, rotate: rot, flipH: optB(o, "flipH"), flipV: optB(o, "flipV") }), keepAudio: optB(o, "audio"), speed: 1, fps, mime: mimeOf(o), bitrate: bitrateQ(o, fps) }, ctx, { tag: "rotated" });
  },
});

export const changeVideoSpeed = mk({
  id: "change-video-speed", name: "Change Video Speed", category: "media",
  description: `Speed a video up or slow it down. Pitch is kept where the browser allows. ${RT}`, keywords: ["speed", "slow motion", "fast forward", "timelapse", "video", "playback rate", "slowmo"],
  options: [
    { kind: "number", key: "speed", label: "Speed (0.25 = quarter speed, 2 = double)", default: 2, min: 0.25, max: 4, step: 0.25 },
    ...TIME_OPTS("Range"), AUDIO_OPT, FORMAT_OPT, FPS_OPT, QUALITY_OPT("high"),
  ],
  async run(input, o, ctx) {
    const f = needVideo(input), fps = fpsOf(o), r = readRange(o), speed = optN(o, "speed");
    speedPlan(0, 1, speed);
    return finish(f, { ...r, plan: (w, h) => planFrame({ srcW: w, srcH: h }), keepAudio: optB(o, "audio"), speed, fps, mime: mimeOf(o), bitrate: bitrateQ(o, fps) }, ctx, { tag: `${speed}x` });
  },
});

export const videoConverter = mk({
  id: "video-converter", name: "Video Converter (WebM / MP4)", category: "media",
  description: `Re-encode a video to WebM or MP4, whichever this browser can write. ${RT}`, keywords: ["convert", "video", "webm", "mp4", "mov", "format", "transcode", "re-encode"],
  options: [FORMAT_OPT, AUDIO_OPT, FPS_OPT, QUALITY_OPT("high")],
  async run(input, o, ctx) {
    const f = needVideo(input), fps = fpsOf(o), mime = mimeOf(o);
    return finish(f, { start: null, end: null, plan: (w, h) => planFrame({ srcW: w, srcH: h }), keepAudio: optB(o, "audio"), speed: 1, fps, mime, bitrate: bitrateQ(o, fps) }, ctx, { tag: "converted", container: extForMime(mime).toUpperCase() });
  },
});

export const mediaBTools: ToolDefinition[] = [
  videoMetadata, videoFrameExtractor, videoThumbnails, videoToGif, trimVideo, cropVideo, compressVideo, resizeVideo,
  removeAudioFromVideo, imageSequenceToGif, rotateFlipVideo, changeVideoSpeed, videoConverter,
];
