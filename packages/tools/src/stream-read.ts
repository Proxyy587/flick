import type { FileInput } from "@gizmobit/core";

export const SLICE = 8 * 1024 * 1024;

/** Read a file front to back in slices. Uses the Blob when the app passed one (so a 10 GB file is never in memory), else the bytes. */
export async function* slices(f: FileInput, size = SLICE, signal?: AbortSignal): AsyncGenerator<Uint8Array> {
  const total = f.blob ? f.blob.size : f.bytes.length;
  for (let at = 0; at < total; at += size) {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    yield f.blob ? new Uint8Array(await f.blob.slice(at, Math.min(total, at + size)).arrayBuffer()) : f.bytes.subarray(at, Math.min(total, at + size));
  }
}

/** Random access: bytes [start, end) of the file. */
export async function readRange(f: FileInput, start: number, end: number): Promise<Uint8Array> {
  const total = f.blob ? f.blob.size : f.bytes.length;
  const a = Math.max(0, start), b = Math.min(total, end);
  if (b <= a) return new Uint8Array(0);
  return f.blob ? new Uint8Array(await f.blob.slice(a, b).arrayBuffer()) : f.bytes.subarray(a, b);
}
