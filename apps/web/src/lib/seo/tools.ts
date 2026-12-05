import { registry } from "@gizmobit/tools";
import type { PageCopy } from "./types";
import { TOOL_SEO_A } from "./tools-a";
import { TOOL_SEO_B } from "./tools-b";
import { autoToolSeo } from "./tools-auto";

const hand: Record<string, PageCopy> = { ...TOOL_SEO_A, ...TOOL_SEO_B };

/** Per-tool SEO copy, keyed by registry id. Hand-written pages win; every other tool gets copy built from its own definition. */
export const TOOL_SEO: Record<string, PageCopy> = (() => {
  const out: Record<string, PageCopy> = {};
  for (const t of registry.all()) out[t.id] = hand[t.id] ?? autoToolSeo(t, registry.byCategory(t.category));
  return out;
})();
