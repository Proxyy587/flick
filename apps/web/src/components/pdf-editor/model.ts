import type { Annot, AnnotKind, FontFamily, Align } from "@gizmobit/tools/src/pdf-edit";

export type Tool = "select" | "edit" | "text" | "cover" | "redact" | "highlight" | "underline" | "strike" | "pen" | "rect" | "ellipse" | "line" | "arrow" | "image" | "sign";
export interface Defaults {
  text: { font: FontFamily; bold: boolean; italic: boolean; underline: boolean; size: number; color: string; align: Align };
  cover: { color: string };
  highlight: { color: string }; underline: { color: string }; strike: { color: string };
  pen: { color: string; width: number; opacity: number };
  shape: { stroke: string; fill: string | null; width: number; opacity: number };
  line: { color: string; width: number };
}
export const DEFAULTS: Defaults = {
  text: { font: "sans", bold: false, italic: false, underline: false, size: 14, color: "#111111", align: "left" },
  cover: { color: "#ffffff" },
  highlight: { color: "#ffe600" }, underline: { color: "#e5252a" }, strike: { color: "#e5252a" },
  pen: { color: "#1f4fff", width: 2.5, opacity: 1 },
  shape: { stroke: "#e5252a", fill: null, width: 2, opacity: 1 },
  line: { color: "#e5252a", width: 2 },
};
export const HIGHLIGHT_COLORS = ["#ffe600", "#7cf27c", "#6fd3ff", "#ff9ed8", "#ffb347"];
export const INK_COLORS = ["#111111", "#e5252a", "#1f4fff", "#17803f", "#ff8a00", "#7a3cff", "#ffffff"];

export const TOOL_LABEL: Record<Tool, string> = {
  select: "Select", edit: "Edit text", text: "Add text", cover: "Whiteout", redact: "Redact", highlight: "Highlight", underline: "Underline", strike: "Strike", pen: "Draw",
  rect: "Rectangle", ellipse: "Ellipse", line: "Line", arrow: "Arrow", image: "Image", sign: "Sign",
};
export const TOOL_KEY: Partial<Record<Tool, string>> = { select: "V", edit: "E", text: "T", cover: "W", redact: "X", highlight: "H", pen: "P", rect: "R", ellipse: "O", line: "L", arrow: "A", image: "I", sign: "S" };

export type DraftKind = Extract<AnnotKind, "cover" | "highlight" | "underline" | "strike" | "rect" | "ellipse" | "line" | "ink">;
export const uid = () => Math.random().toString(36).slice(2, 10);
export const isBoxKind = (a: Annot): a is Extract<Annot, { w: number; h: number }> => "h" in a && "w" in a;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Bounding box of any annotation (text height is measured separately in the DOM). */
export function boundsOf(a: Annot, textH = 20): { x: number; y: number; w: number; h: number } {
  switch (a.kind) {
    case "text": return { x: a.x, y: a.y, w: a.w, h: textH };
    case "line": return { x: Math.min(a.x1, a.x2), y: Math.min(a.y1, a.y2), w: Math.abs(a.x1 - a.x2), h: Math.abs(a.y1 - a.y2) };
    case "ink": { const xs = a.points.map((p) => p[0]), ys = a.points.map((p) => p[1]); const x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; }
    default: return { x: a.x, y: a.y, w: a.w, h: a.h };
  }
}
export function moveAnnot<T extends Annot>(a: T, dx: number, dy: number): T {
  switch (a.kind) {
    case "line": return { ...a, x1: a.x1 + dx, y1: a.y1 + dy, x2: a.x2 + dx, y2: a.y2 + dy };
    case "ink": return { ...a, points: a.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) };
    default: return { ...a, x: (a as { x: number }).x + dx, y: (a as { y: number }).y + dy } as T;
  }
}
/** Drops pen points that are closer than `min` points to the previous one, keeping the last. */
export function thin(points: [number, number][], min = 1.2): [number, number][] {
  const out: [number, number][] = [];
  for (const p of points) { const l = out[out.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) >= min) out.push(p); }
  if (points.length > 1 && out[out.length - 1] !== points[points.length - 1]) out.push(points[points.length - 1]!);
  return out;
}
