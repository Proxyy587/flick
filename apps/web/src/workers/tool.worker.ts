import { loadTool } from "@flick/tools/src/lite";
import type { Options, ToolInput } from "@flick/core";

const post = (m: unknown, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

self.onmessage = async (e: MessageEvent<{ id: string; input: ToolInput; options: Options }>) => {
  const { id, input, options } = e.data;
  try {
    const tool = await loadTool(id).catch(() => { throw new Error("This tool couldn’t be loaded. Check your connection and reload the page."); });
    if (!tool) throw new Error(`Unknown tool ${id}`);
    // A tool that does not stream gets real bytes: read here, in the worker, so the page never holds a second copy.
    if (!tool.accepts.stream) for (const f of input.files ?? []) if (f.blob) { f.bytes = new Uint8Array(await f.blob.arrayBuffer()); f.blob = undefined; }
    const out = await tool.run(input, options, { signal: new AbortController().signal, onProgress: (f, m) => post({ type: "progress", fraction: f, message: m }) });
    // Hand result buffers over instead of copying them.
    const buffers = [...new Set((out.files ?? []).map((f) => f.bytes.buffer).filter((b): b is ArrayBuffer => b instanceof ArrayBuffer && b.byteLength > 0))];
    post({ type: "done", out }, buffers);
  } catch (err) {
    const er = err as Error;
    post({ type: "error", name: er.name, message: er.message });
  }
};
