"use client";
import { COMPACT_REFINE, chooseModels, focusCrop, hasSubject, pasteAlpha, refineAlpha, resizeAlpha, scoresToAlpha, toAlpha, toTensor, type BgMode, type BgModel, type Choice, type Device } from "@flick/tools/src/bgremove/bg-lib";

/** Client for the background-removal worker: one model loaded at a time, one picture at a time. When a model will not download, start or give a sane answer, the next one on the list takes over. */
export interface Loading { choice: Choice; fraction: number; status?: string }
let worker: Worker | null = null, stop: ((e: Error) => void) | null = null, loaded: Choice | null = null, seq = 0, broken = new Set<string>();
const pending = new Map<number, { ok: (a: Float32Array) => void; fail: (e: Error) => void }>();
const key = (c: Choice) => `${c.model.id}:${c.provider}`;
export const CANCELLED = "Cancelled";

interface Gpu { requestAdapter(o?: object): Promise<{ features: { has(f: string): boolean }; limits: { maxBufferSize: number; maxStorageBufferBindingSize: number }; isFallbackAdapter?: boolean; info?: { isFallbackAdapter?: boolean } } | null> }
let device: Promise<Device> | null = null;
/** Looks at the device once. The graphics card is used only in Chromium with JSPI, where ONNX Runtime supports it. */
export function readDevice(): Promise<Device> {
  return (device ??= (async () => {
    const n = navigator as Navigator & { gpu?: Gpu; deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } }, ua = n.userAgent;
    const phone = /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && n.maxTouchPoints > 1), slowNet = !!n.connection?.saveData || /2g|3g/.test(n.connection?.effectiveType ?? "");
    let gpu: Device["gpu"] = null;
    if (!phone && n.gpu && /Chrome\/\d/.test(ua) && "Suspending" in WebAssembly) try {
      const a = await Promise.race([n.gpu.requestAdapter({ powerPreference: "high-performance" }), new Promise<null>((r) => setTimeout(r, 5000, null))]);   // a stuck graphics process must not hold everything up
      if (a) gpu = { f16: a.features.has("shader-f16"), fallback: !!(a.isFallbackAdapter ?? a.info?.isFallbackAdapter), maxBuffer: a.limits.maxBufferSize, maxBinding: a.limits.maxStorageBufferBindingSize };
    } catch { /* switched off by the browser or the driver */ }
    return { gpu, memoryGB: n.deviceMemory, phone, slowNet };
  })());
}

function start(choice: Choice, progress: (l: Loading) => void): Promise<void> {
  shutdown(); const w = (worker = new Worker(new URL("../../workers/bg.worker.ts", import.meta.url), { type: "module" }));
  return new Promise<void>((ok, no) => {
    stop = no;
    w.addEventListener("error", (e) => { const err = new Error(e.message || "The model could not start."); no(err); for (const p of pending.values()) p.fail(err); pending.clear(); });
    w.addEventListener("message", (e: MessageEvent) => {
      const m = e.data; if (!m || w !== worker) return;
      if (m.type === "download") progress({ choice, fraction: m.fraction }); else if (m.type === "status") progress({ choice, fraction: 1, status: m.text });
      else if (m.type === "ready") { loaded = choice; ok(); }
      else if (m.type === "mask") { pending.get(m.id)?.ok(m.data); pending.delete(m.id); }
      else if (m.type === "error") { const err = new Error(m.message); if (m.id === undefined) no(err); else { pending.get(m.id)?.fail(err); pending.delete(m.id); } }
    });
    w.postMessage({ type: "load", model: choice.model, provider: choice.provider, origin: location.origin });
  });
}

/** One look at part of the picture. Returns the model's own mask at its own size, or null when the numbers are broken. */
async function look(src: CanvasImageSource, r: { x: number; y: number; w: number; h: number }): Promise<Uint8ClampedArray | null> {
  const { model } = loaded!, s = model.size, c = document.createElement("canvas"); c.width = c.height = s;
  const g = c.getContext("2d", { willReadFrequently: true })!; g.imageSmoothingQuality = "high"; g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, s, s);
  const tensor = toTensor(g.getImageData(0, 0, s, s).data, s, model.kind === "u2net"), id = ++seq;
  const out = await new Promise<Float32Array>((ok, fail) => { pending.set(id, { ok, fail }); worker!.postMessage({ type: "run", id, tensor, size: s }, [tensor.buffer]); });
  return model.kind === "u2net" ? refineAlpha(toAlpha(out), s, s, COMPACT_REFINE) : scoresToAlpha(out, s * s);
}

/** The raw subject mask for a picture of `w` x `h`, and the model that made it. */
export async function cutOut(src: CanvasImageSource, w: number, h: number, mode: BgMode, progress: (l: Loading | null) => void): Promise<{ alpha: Uint8ClampedArray; used: Choice }> {
  const list = chooseModels(mode, await readDevice()), open = list.filter((c) => !broken.has(key(c))); let last: unknown;
  for (const choice of open.length ? open : list.slice(-1)) {
    try {
      if (!loaded || key(loaded) !== key(choice)) await start(choice, progress);
      progress(null);
      const s = choice.model.size, first = await look(src, { x: 0, y: 0, w, h }); if (!first) throw new Error("The model gave a broken answer.");
      const alpha = resizeAlpha(first, s, s, w, h), near = choice.model.kind === "birefnet" ? focusCrop(first, s, s, w, h) : null;
      if (near) { const second = await look(src, near).catch((e) => { if ((e as Error).message === CANCELLED) throw e; return null; }); if (second && hasSubject(second)) pasteAlpha(alpha, w, resizeAlpha(second, s, s, near.w, near.h), near); }
      return { alpha, used: choice };
    } catch (e) {
      if ((e as Error).message === CANCELLED) throw e;
      console.warn(`background remover: ${key(choice)} failed`, e); last = e; shutdown(); if (navigator.onLine !== false) broken.add(key(choice));
    }
  }
  broken = new Set(); throw last;   // "Try again" starts from the top
}

/** The big model this device would have to download before it can start, or null when nothing big is missing. */
export async function bigDownload(mode: BgMode): Promise<BgModel | null> {
  const model = chooseModels(mode, await readDevice()).find((c) => !broken.has(key(c)))?.model; if (!model || model.id === "compact") return null;
  const have = await new Promise<boolean>((ok) => {
    try { const r = indexedDB.open("flick-models", 1); r.onupgradeneeded = () => r.result.createObjectStore("files"); r.onerror = r.onblocked = () => ok(false);
      r.onsuccess = () => { const d = r.result; try { const q = d.transaction("files").objectStore("files").count(model.sha256); q.onsuccess = () => { d.close(); ok(q.result > 0); }; q.onerror = () => { d.close(); ok(false); }; } catch { d.close(); ok(false); } }; } catch { ok(false); }
  });
  return have ? null : model;
}

/** Gives models that failed before another chance. */
export const forgetFailures = () => { broken = new Set(); };

/** Stops everything, including a download. */
export function shutdown() { const s = stop; stop = null; worker?.terminate(); worker = null; loaded = null; s?.(new Error(CANCELLED)); for (const p of pending.values()) p.fail(new Error(CANCELLED)); pending.clear(); }
