import type { Options } from "@flick/core";
import type { IconName } from "./pixel-icons";
import { wheelPrefsStore, type WheelPrefs } from "./store";
import { getTool } from "./catalog";
import { fitsWheel, toolMove, MAX_MOVES } from "./wheel-moves";

export type Kind = "image" | "pdf" | "json" | "csv" | "text" | "zip" | "other";
export interface QuickAction {
  id: string; label: string; icon: IconName;
  /** instant: run now with presets · sheet: open an editor · menu: sub-wheel */
  mode: "instant" | "sheet" | "menu";
  tool?: string; options?: Options;
  sheet?: "crop" | "background" | "compress" | "options";
  menu?: QuickAction[];
}
export interface WheelSpec { kind: Kind; center: string; actions: QuickAction[] }

const a = (id: string, label: string, icon: IconName, mode: QuickAction["mode"], rest: Partial<QuickAction> = {}): QuickAction => ({ id, label, icon, mode, ...rest });

export function kindFromMime(mime: string, name = ""): Kind {
  const n = name.toLowerCase();
  if (mime.startsWith("image/") && !mime.includes("svg")) return "image";
  if (mime === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (mime.includes("json") || n.endsWith(".json")) return "json";
  if (mime.includes("csv") || /\.(csv|tsv)$/.test(n)) return "csv";
  if (mime.includes("zip") || n.endsWith(".zip")) return "zip";
  if (mime.startsWith("text/") || /\.(txt|md|log|yml|yaml|xml|html|css|js|ts)$/.test(n)) return "text";
  if (/\.(png|jpe?g|webp|gif|bmp)$/.test(n)) return "image";
  return "other";
}
export function kindFromDetected(k: string): Kind {
  return ({ png: "image", jpeg: "image", gif: "image", webp: "image", bmp: "image", pdf: "pdf", json: "json", csv: "csv", text: "text", zip: "zip" } as Record<string, Kind>)[k] ?? "other";
}

export function wheelFor(kind: Kind, count = 1): WheelSpec {
  const many = count > 1;
  switch (kind) {
    case "image": return { kind, center: many ? `${count} IMAGES` : "IMAGE", actions: [
      a("compress", "Compress", "compress", "sheet", { tool: "image-compressor", sheet: "compress" }),
      a("convert", "Convert", "convert", "menu", { menu: [
        a("to-jpg", "JPG", "images", "instant", { tool: "image-converter", options: { format: "image/jpeg", quality: 92 } }),
        a("to-png", "PNG", "images", "instant", { tool: "image-converter", options: { format: "image/png" } }),
        a("to-webp", "WebP", "images", "instant", { tool: "image-converter", options: { format: "image/webp", quality: 90 } }),
      ] }),
      a("crop", "Crop", "crop", "sheet", { tool: "image-cropper", sheet: "crop" }),
      a("resize", "Resize", "resize", "sheet", { tool: "image-resizer", sheet: "options" }),
      a("background", "Add BG", "layers", "sheet", { tool: "image-background", sheet: "background" }),
      a("metadata", "Metadata", "tag", "sheet", { tool: "image-metadata", sheet: "options" }),
      a("rotate", "Rotate", "rotate", "instant", { tool: "image-rotate-flip", options: { angle: "90", flipH: false, flipV: false } }),
    ] };
    case "pdf": return { kind, center: many ? `${count} PDFS` : "PDF", actions: many ? [
      a("merge", "Merge", "merge", "instant", { tool: "pdf-merge" }),
      a("metadata", "Metadata", "tag", "sheet", { tool: "pdf-metadata", sheet: "options" }),
    ] : [
      a("convert", "Convert", "convert", "menu", { menu: [
        a("to-png", "PNG", "images", "instant", { tool: "pdf-to-images", options: { format: "image/png", scale: 2, pages: "" } }),
        a("to-jpg", "JPG", "images", "instant", { tool: "pdf-to-images", options: { format: "image/jpeg", scale: 2, pages: "" } }),
        a("to-txt", "TXT", "text", "instant", { tool: "pdf-to-text" }),
      ] }),
      a("split", "Split", "split", "instant", { tool: "pdf-split", options: { every: 1 } }),
      a("extract", "Extract", "file", "sheet", { tool: "pdf-extract-pages", sheet: "options" }),
      a("rotate", "Rotate", "rotate", "sheet", { tool: "pdf-rotate", sheet: "options" }),
      a("reorder", "Reorder", "sliders", "sheet", { tool: "pdf-reorder-pages", sheet: "options" }),
      a("metadata", "Metadata", "tag", "sheet", { tool: "pdf-metadata", sheet: "options" }),
    ] };
    case "json": return { kind, center: "JSON", actions: [
      a("format", "Format", "wand", "instant", { tool: "json-formatter", options: { mode: "format", indent: "2", sort: false } }),
      a("minify", "Minify", "compress", "instant", { tool: "json-formatter", options: { mode: "minify", indent: "2", sort: false } }),
      a("csv", "To CSV", "data", "instant", { tool: "json-to-csv", options: { delimiter: "," } }),
      a("yaml", "To YAML", "convert", "instant", { tool: "yaml-json", options: { mode: "j2y" } }),
      a("validate", "Validate", "check", "instant", { tool: "json-formatter", options: { mode: "validate", indent: "2", sort: false } }),
    ] };
    case "csv": return { kind, center: "CSV", actions: [
      a("json", "To JSON", "convert", "instant", { tool: "csv-to-json", options: { delimiter: ",", header: true } }),
      a("hash", "Checksum", "hash", "instant", { tool: "file-checksum" }),
      a("zip", "ZIP", "files", "instant", { tool: "zip-creator" }),
    ] };
    case "text": return { kind, center: "TEXT", actions: [
      a("count", "Count", "text", "instant", { tool: "word-counter" }),
      a("sort", "Sort", "sliders", "instant", { tool: "sort-lines" }),
      a("dedupe", "Dedupe", "layers", "instant", { tool: "remove-duplicate-lines" }),
      a("b64", "Base64", "developer", "instant", { tool: "base64", options: { mode: "encode", urlsafe: false } }),
      a("hash", "Hash", "hash", "instant", { tool: "hash-generator" }),
    ] };
    default: return { kind, center: many ? `${count} FILES` : kind === "zip" ? "ZIP" : "FILE", actions: [
      a("inspect", "Inspect", "search", "instant", { tool: "file-inspector" }),
      a("hash", "Checksum", "hash", "instant", { tool: "file-checksum" }),
      a("zip", "ZIP", "files", "instant", { tool: "zip-creator" }),
      a("rename", "Rename", "pencil", "sheet", { tool: "batch-file-renamer", sheet: "options" }),
    ] };
  }
}

/** The kind shared by every file, else "other": three photos get the image wheel, a photo and a PDF do not. */
export function kindOfNames(names: string[]): Kind {
  const kinds = new Set(names.map((n) => kindFromMime("", n)));
  return kinds.size === 1 ? [...kinds][0]! : "other";
}

/** The built-in moves plus the tools the user added to this wheel (those that can take this many files). */
export function withAdded(spec: WheelSpec, prefs: WheelPrefs, count = 1): WheelSpec {
  const extra = (prefs.added?.[spec.kind] ?? []).flatMap((id) => { const t = getTool(id), m = t && fitsWheel(t, spec.kind, count) ? toolMove(id, spec.kind) : undefined; return m ? [m] : []; });
  return extra.length ? { ...spec, actions: [...spec.actions, ...extra] } : spec;
}

/** The wheel as the user arranged it: hidden moves removed, the rest in their chosen order (new moves go last). Never empty. */
export function arrange(base: WheelSpec, prefs: WheelPrefs, count = 1): WheelSpec {
  const spec = withAdded(base, prefs, count);
  const order = prefs.order[spec.kind] ?? [], rank = (id: string) => { const i = order.indexOf(id); return i < 0 ? 1e6 : i; };
  const shown = spec.actions.filter((x) => !prefs.hidden.includes(`${spec.kind}.${x.id}`));
  if (!shown.length) return spec;
  return { ...spec, actions: [...shown].sort((x, y) => rank(x.id) - rank(y.id)).slice(0, MAX_MOVES) };
}
/** `wheelFor` plus the user's own arrangement (Settings > Wheel). Used wherever a real wheel opens. */
export const customWheelFor = (kind: Kind, count = 1): WheelSpec => arrange(wheelFor(kind, count), wheelPrefsStore.get(), count);

const FORMAT_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const kindIcon = (k: Kind): IconName => ({ image: "images", pdf: "file", json: "data", csv: "data", text: "text", zip: "files", other: "file" } as Record<Kind, IconName>)[k];

/** The name of what a move will produce, shown next to the cursor while a file hovers a petal. Undefined = nothing to promise. */
export function outputHint(action: QuickAction, kind: Kind, name?: string): string {
  const stem = (name ?? "").replace(/\.[^.]+$/, "") || (kind === "image" ? "Image" : kind === "pdf" ? "Document" : "File");
  const o = action.options as { format?: string } | undefined;
  if (action.tool === "pdf-to-images") return `Page 001.${FORMAT_EXT[o?.format ?? ""] ?? "png"}`;
  if (action.tool === "pdf-to-text") return `${stem}.txt`;
  if (action.tool === "image-converter") return `${stem}.${FORMAT_EXT[o?.format ?? ""] ?? "png"}`;
  if (action.mode === "menu") return "Choose a format";
  if (action.tool === "pdf-split") return "Page 001.pdf";
  if (action.tool === "json-to-csv" || action.tool === "csv-to-json" || action.tool === "yaml-json") return `${stem}.${action.tool === "json-to-csv" ? "csv" : action.tool === "csv-to-json" ? "json" : "yaml"}`;
  if (action.tool === "zip-creator") return `${stem}.zip`;
  return action.label;
}
