"use client";
import type { Options, ToolInput, ToolOutput } from "@flick/core";
import { MAIN_THREAD_IDS, loadTool } from "@flick/tools/src/lite";

export interface Run { promise: Promise<ToolOutput>; cancel: () => void }
export class ToolRunError extends Error { constructor(m: string, public kind: string) { super(m); this.name = kind; } }
export const isCancel = (e: unknown) => (e as Error)?.name === "AbortError";

/** Runs a tool in its own Worker so the UI stays responsive and Cancel really stops it (even a runaway regex). */
export function runTool(id: string, input: ToolInput, options: Options, onProgress?: (f: number, m?: string) => void): Run {
  if (MAIN_THREAD_IDS.has(id)) return runOnMainThread(id, input, options, onProgress);
  const worker = new Worker(new URL("../workers/tool.worker.ts", import.meta.url), { type: "module" });
  let settled = false, rejectFn: (e: Error) => void = () => {};
  const promise = new Promise<ToolOutput>((resolve, reject) => {
    rejectFn = reject;
    worker.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (!m || (m.type !== "progress" && m.type !== "done" && m.type !== "error")) return; // not ours (libraries may post on the worker port)
      if (m.type === "progress") { onProgress?.(m.fraction, m.message); return; }
      settled = true; worker.terminate();
      if (m.type === "done") resolve(m.out); else reject(new ToolRunError(m.message || "The tool failed without a message.", m.name || "Error"));
    };
    worker.onerror = (e) => { settled = true; worker.terminate(); reject(new ToolRunError(e.message || "The tool crashed.", "Error")); };
    worker.onmessageerror = () => { settled = true; worker.terminate(); reject(new ToolRunError("The result could not be read back.", "Error")); };
    worker.postMessage({ id, input, options });
  });
  return { promise, cancel() { if (settled) return; settled = true; worker.terminate(); rejectFn(Object.assign(new Error("Cancelled"), { name: "AbortError" })); } };
}

/** SVG drawing and browser info need the page's DOM, so these few tools run here instead of in a Worker. */
function runOnMainThread(id: string, input: ToolInput, options: Options, onProgress?: (f: number, m?: string) => void): Run {
  const ac = new AbortController();
  // Cancel answers at once, even when the tool never looks at its signal.
  const aborted = new Promise<never>((_, reject) => ac.signal.addEventListener("abort", () => reject(Object.assign(new Error("Cancelled"), { name: "AbortError" }))));
  const work = (async () => {
    const tool = await loadTool(id);
    if (!tool) throw new ToolRunError(`Unknown tool ${id}`, "Error");
    for (const f of input.files ?? []) if (f.blob) { f.bytes = new Uint8Array(await f.blob.arrayBuffer()); f.blob = undefined; }
    if (ac.signal.aborted) throw Object.assign(new Error("Cancelled"), { name: "AbortError" });
    try { return await tool.run(input, options, { signal: ac.signal, onProgress: (f, m) => onProgress?.(f, m) }); }
    catch (e) { const er = e as Error; throw er.name === "AbortError" ? er : new ToolRunError(er.message || "The tool failed without a message.", er.name || "Error"); }
  })();
  return { promise: Promise.race([work, aborted]), cancel() { ac.abort(); } };
}
