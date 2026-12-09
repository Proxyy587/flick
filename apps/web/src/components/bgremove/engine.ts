"use client";
import { BG_MODELS, MODEL_SIZE, resizeAlpha, toAlpha, toTensor, type BgModel } from "@gizmobit/tools/src/bgremove/bg-lib";

/** Client for the background-removal worker: one model loaded at a time, one picture at a time. */
let worker: Worker | null = null, loaded: BgModel["id"] | null = null, loading: Promise<void> | null = null;
let onDownload: (f: number, s?: string) => void = () => {};
let pending = new Map<number, { ok: (a: Float32Array) => void; fail: (e: Error) => void }>(), seq = 0;

function spawn(): Worker {
  const w = new Worker(new URL("../../workers/bg.worker.ts", import.meta.url), { type: "module" });
  w.addEventListener("message", (e: MessageEvent) => {
    const m = e.data; if (!m) return;
    if (m.type === "download") onDownload(m.fraction); else if (m.type === "status") onDownload(1, m.text);
    else if (m.type === "mask") pending.get(m.id)?.ok(m.data), pending.delete(m.id);
    else if (m.type === "error" && m.id !== undefined) pending.get(m.id)?.fail(new Error(m.message)), pending.delete(m.id);
  });
  return w;
}

export function ensureModel(id: BgModel["id"], progress: (f: number, status?: string) => void): Promise<void> {
  onDownload = progress;
  if (loaded === id) return Promise.resolve();
  if (loading) return loading.then(() => ensureModel(id, progress));
  const model = BG_MODELS.find((m) => m.id === id)!;
  worker?.terminate(); worker = spawn(); loaded = null;
  const w = worker, base = `${location.origin}/bg`;
  loading = new Promise<void>((resolve, reject) => {
    const on = (e: MessageEvent) => {
      if (e.data?.type === "ready") { w.removeEventListener("message", on); loaded = id; resolve(); }
      else if (e.data?.type === "error" && e.data.id === undefined) { w.removeEventListener("message", on); reject(new Error(e.data.message)); }
    };
    w.addEventListener("message", on); w.addEventListener("error", (e) => reject(new Error(e.message || "The model could not start.")), { once: true });
    const urls = model.parts === 1 ? [`${base}/models/${model.file}`] : Array.from({ length: model.parts }, (_, i) => `${base}/models/${model.file}.${i}`);
    w.postMessage({ type: "load", urls, total: model.bytes, wasmPaths: `${base}/ort/` });
  }).finally(() => { loading = null; });
  return loading;
}

/** Returns the raw subject mask for a picture at the size `w` x `h`. */
export async function cutOut(src: CanvasImageSource, w: number, h: number): Promise<Uint8ClampedArray> {
  if (!worker || !loaded) throw new Error("The model is not loaded.");
  const c = document.createElement("canvas"); c.width = c.height = MODEL_SIZE;
  const g = c.getContext("2d", { willReadFrequently: true })!; g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, MODEL_SIZE, MODEL_SIZE);
  const tensor = toTensor(g.getImageData(0, 0, MODEL_SIZE, MODEL_SIZE).data), id = ++seq;
  const out = await new Promise<Float32Array>((ok, fail) => { pending.set(id, { ok, fail }); worker!.postMessage({ type: "run", id, tensor }, [tensor.buffer]); });
  return resizeAlpha(toAlpha(out), MODEL_SIZE, MODEL_SIZE, w, h);
}

export function shutdown() { worker?.terminate(); worker = null; loaded = null; loading = null; for (const p of pending.values()) p.fail(new Error("Cancelled")); pending = new Map(); }
