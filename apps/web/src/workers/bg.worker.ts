/// <reference lib="webworker" />
import * as ort from "onnxruntime-web/wasm";
import { MODEL_SIZE } from "@gizmobit/tools/src/bgremove/bg-lib";

/** Runs the background-removal model off the main thread. Everything it loads comes from this site. */
const post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);
let session: ort.InferenceSession | null = null;

async function fetchModel(urls: string[], total: number): Promise<Uint8Array> {
  const out = new Uint8Array(total); let at = 0;
  for (const u of urls) {
    const r = await fetch(u); if (!r.ok || !r.body) throw new Error(`The model file is missing (${r.status}). Reload the page.`);
    const rd = r.body.getReader();
    for (;;) { const { done, value } = await rd.read(); if (done) break; if (at + value.length > total) throw new Error("The model file is the wrong size."); out.set(value, at); at += value.length; post({ type: "download", fraction: at / total }); }
  }
  if (at !== total) throw new Error("The model download was cut short. Try again.");
  return out;
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === "load") {
      session = null;
      ort.env.wasm.wasmPaths = m.wasmPaths; ort.env.wasm.numThreads = 1;      // threads need cross-origin isolation, which a plain static host does not give
      const bytes = await fetchModel(m.urls, m.total);
      post({ type: "status", text: "Starting the model" });
      session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
      post({ type: "ready" });
    } else if (m.type === "run") {
      if (!session) throw new Error("The model is not loaded.");
      const input = new ort.Tensor("float32", m.tensor as Float32Array, [1, 3, MODEL_SIZE, MODEL_SIZE]);
      const res = await session.run({ [session.inputNames[0]!]: input });
      const data = res[session.outputNames[0]!]!.data as Float32Array;
      const copy = new Float32Array(data); post({ type: "mask", id: m.id, data: copy }, [copy.buffer]);
    }
  } catch (err) { post({ type: "error", id: m.id, message: (err as Error).message || "The model failed." }); }
};
