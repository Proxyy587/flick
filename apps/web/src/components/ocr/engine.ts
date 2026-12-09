"use client";
/** Wraps tesseract.js. The worker, WebAssembly core and language models are all served from this site (/ocr/...), never from a third party. */
import type { Worker as TessWorker } from "tesseract.js";
import { prepare, targetScale, type Prep, type WordBox, wordBoxes } from "@gizmobit/tools/src/ocr/ocr-lib";

export interface Settings { langs: string[]; psm: string; prep: Prep }
export interface PageResult { text: string; confidence: number; words: WordBox[]; width: number; height: number; pdf: Uint8Array | null }

let current: { key: string; worker: TessWorker } | null = null;
let listener: (status: string, progress: number) => void = () => {};
let queue: Promise<unknown> = Promise.resolve();

const base = () => `${location.origin}/ocr`;
const STATUS: Record<string, string> = {
  "loading tesseract core": "Starting the reader",
  "initializing tesseract": "Starting the reader",
  "loading language traineddata": "Loading the language",
  "initializing api": "Getting ready",
  "recognizing text": "Reading",
};
export function onProgress(fn: (status: string, progress: number) => void) { listener = fn; }

async function worker(langs: string[]): Promise<TessWorker> {
  const key = langs.join("+");
  if (current?.key === key) return current.worker;
  if (current) { const old = current.worker; current = null; void old.terminate().catch(() => {}); }
  const mod = await import("tesseract.js");
  const create = (mod as unknown as { createWorker?: typeof import("tesseract.js").createWorker; default?: { createWorker: typeof import("tesseract.js").createWorker } });
  const createWorker = create.createWorker ?? create.default!.createWorker;
  const w = await createWorker(langs, 1, {
    workerPath: `${base()}/worker.min.js`, corePath: `${base()}/core`, langPath: `${base()}/lang`,
    gzip: true, workerBlobURL: false, cacheMethod: "none",
    logger: (m) => listener(STATUS[m.status] ?? m.status, m.progress ?? 0),
  });
  current = { key, worker: w };
  return w;
}

/** Draws the source picture rotated and scaled, then applies the chosen clean-up. */
export async function renderPage(src: Blob, rot: number, prep: Prep): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(src), k = targetScale(bmp.width, bmp.height), swap = rot % 180 !== 0;
  const w = Math.max(1, Math.round((swap ? bmp.height : bmp.width) * k)), h = Math.max(1, Math.round((swap ? bmp.width : bmp.height) * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);                       // transparent PNGs read as black on black otherwise
  g.translate(w / 2, h / 2); g.rotate((rot * Math.PI) / 180); g.imageSmoothingQuality = "high";
  g.drawImage(bmp, (-bmp.width * k) / 2, (-bmp.height * k) / 2, bmp.width * k, bmp.height * k); bmp.close();
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (prep.grayscale || prep.levels || prep.blackWhite) { const id = g.getImageData(0, 0, w, h); prepare(id.data, prep); g.putImageData(id, 0, 0); }
  return c;
}

/** Reads one page. Calls are queued, so two never use the worker at once. */
export function readPage(src: Blob, rot: number, s: Settings, signal: { cancelled: boolean }): Promise<PageResult> {
  const job = queue.then(async () => {
    if (signal.cancelled) throw new DOMException("Cancelled", "AbortError");
    const canvas = await renderPage(src, rot, s.prep), w = await worker(s.langs);
    await w.setParameters({ tessedit_pageseg_mode: s.psm as never, preserve_interword_spaces: "1" });
    if (signal.cancelled) throw new DOMException("Cancelled", "AbortError");
    const r = await w.recognize(canvas, {}, { text: true, blocks: true, pdf: true });
    const d = r.data;
    return { text: d.text ?? "", confidence: d.confidence ?? 0, words: wordBoxes(d.blocks as never), width: canvas.width, height: canvas.height, pdf: d.pdf ? Uint8Array.from(d.pdf) : null } satisfies PageResult;
  });
  queue = job.catch(() => {});
  return job;
}

/** Frees the worker (and its memory) when the editor closes or the language set changes a lot. */
export async function shutdown() { const c = current; current = null; if (c) await c.worker.terminate().catch(() => {}); }
