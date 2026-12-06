import { Registry, ToolError, type ToolDefinition } from "@gizmobit/core";
import { MANIFEST } from "./manifest.generated";
import { MODULES } from "./modules";

/** The tool list without any tool code: names, options, examples and where each tool lives. This is all the pages, search and listings need, so they stay small. */
const notHere = async () => { throw new ToolError("This tool runs in a background worker."); };
export const liteTools: ToolDefinition[] = MANIFEST.map(({ module: _m, ...t }) => ({ ...t, run: notHere }) as ToolDefinition);
export const liteRegistry = new Registry().register(...liteTools);
export const moduleOf = (id: string) => MANIFEST.find((t) => t.id === id)?.module;

const cache = new Map<string, Promise<ToolDefinition[]>>();
/** Loads one tool's real code (only its group's chunk). Used by the worker. */
export async function loadTool(id: string): Promise<ToolDefinition | undefined> {
  const m = moduleOf(id); if (!m) return undefined;
  let p = cache.get(m); if (!p) { p = MODULES[m]!(); cache.set(m, p); }
  return (await p).find((t) => t.id === id);
}

/** Tools that draw SVG or read the page itself need the DOM (Image, window, screen), which a Worker does not have. They run on the main thread. */
export const MAIN_THREAD_IDS: ReadonlySet<string> = new Set(MANIFEST.filter((t) => t.id === "browser-info" || (t.accepts.mime ?? []).some((m) => m.includes("svg"))).map((t) => t.id));
