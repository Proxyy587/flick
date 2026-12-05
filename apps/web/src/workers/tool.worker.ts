import { registry } from "@gizmobit/tools";
import type { Options, ToolInput } from "@gizmobit/core";

self.onmessage = async (e: MessageEvent<{ id: string; input: ToolInput; options: Options }>) => {
  const { id, input, options } = e.data;
  const tool = registry.get(id);
  if (!tool) { (self as unknown as Worker).postMessage({ type: "error", name: "Error", message: `Unknown tool ${id}` }); return; }
  try {
    const out = await tool.run(input, options, { signal: new AbortController().signal, onProgress: (f, m) => (self as unknown as Worker).postMessage({ type: "progress", fraction: f, message: m }) });
    (self as unknown as Worker).postMessage({ type: "done", out });
  } catch (err) {
    const er = err as Error;
    (self as unknown as Worker).postMessage({ type: "error", name: er.name, message: er.message });
  }
};
