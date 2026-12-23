/** Any tool can be a move: which tools fit which kind of file, and how they appear on the wheel. */
import type { ToolDefinition } from "@flick/core";
import { getTool, toolIcon, tools } from "./catalog";
import { STUDIO_IDS } from "./seo/pages";
import type { Kind, QuickAction } from "./actions";

/** Keys 1 to 9 pick a move, and past nine slices they get too thin to hit. */
export const MAX_MOVES = 9;
export const TOOL_MOVE = "tool:";

export function fitsWheel(t: ToolDefinition, kind: Kind, count = 1): boolean {
  if (STUDIO_IDS.has(t.id) || (t.accepts.min ?? 1) > count) return false;
  const mime = t.accepts.mime ?? [], has = (p: string) => mime.some((m) => m.startsWith(p)), any = mime.includes("*/*");
  switch (kind) {
    case "image": return any || mime.some((m) => m.startsWith("image/") && !m.includes("svg"));
    case "pdf": return any || has("application/pdf");
    case "video": return any || has("video/");
    case "audio": return any || has("audio/");
    case "office": return any || mime.some((m) => m.includes("officedocument"));
    case "zip": return any || has("application/zip");
    case "json": return any || has("application/json") || (!!t.accepts.text && /(^|-)json(-|$)/.test(t.id));
    case "csv": return any || has("text/csv") || (!!t.accepts.text && /(^|-)csv(-|$)/.test(t.id));
    case "text": return any || !!t.accepts.text;
    default: return any;
  }
}

/** "Image Watermark" reads as "Watermark" on the image wheel. */
const short = (name: string, kind: Kind) => name.replace(new RegExp(`^(${kind === "image" ? "Image|Photo" : kind}) `, "i"), "").replace(/ \(.*\)$/, "");

export function toolMove(id: string, kind: Kind): QuickAction | undefined {
  const t = getTool(id);
  return t && { id: TOOL_MOVE + id, label: short(t.name, kind), icon: toolIcon(t), mode: "sheet", sheet: "options", tool: id };
}

/** Tools that can be added to this wheel, best name matches first. `skip` are tools already on it. */
export function findMoves(query: string, kind: Kind, skip: Set<string>, limit = 6): ToolDefinition[] {
  const q = query.trim().toLowerCase(); if (!q) return [];
  const rank = (t: ToolDefinition) => (t.name.toLowerCase().startsWith(q) ? 0 : t.name.toLowerCase().includes(q) ? 1 : t.keywords.some((k) => k.includes(q)) ? 2 : 3);
  return tools.filter((t) => !skip.has(t.id) && fitsWheel(t, kind) && rank(t) < 3).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, limit);
}

/** The wheel a tool is added to from its own page: the most specific kind it takes. */
export const homeKind = (t: ToolDefinition): Kind | undefined =>
  t.accepts.mime?.includes("*/*") ? (STUDIO_IDS.has(t.id) ? undefined : "other") : (["image", "pdf", "video", "audio", "office", "json", "csv", "zip", "text"] as Kind[]).find((k) => fitsWheel(t, k, t.accepts.min ?? 1));
