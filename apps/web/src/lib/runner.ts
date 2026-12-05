"use client";
import type { Options, ToolInput, ToolOutput } from "@gizmobit/core";

export interface Run { promise: Promise<ToolOutput>; cancel: () => void }
export class ToolRunError extends Error { constructor(m: string, public kind: string) { super(m); this.name = kind; } }
export const isCancel = (e: unknown) => (e as Error)?.name === "AbortError";

/** Runs a tool in its own Worker so the UI stays responsive and Cancel really stops it (even a runaway regex). */
export function runTool(id: string, input: ToolInput, options: Options, onProgress?: (f: number, m?: string) => void): Run {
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
    worker.postMessage({ id, input, options });
  });
  return { promise, cancel() { if (settled) return; settled = true; worker.terminate(); rejectFn(Object.assign(new Error("Cancelled"), { name: "AbortError" })); } };
}
