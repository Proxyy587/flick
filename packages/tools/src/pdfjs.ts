/** pdf.js loader shared by the PDF reading tools (text extraction, page rendering). Apache-2.0. */
import { ToolError } from "@flick/core";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let lib: Promise<PdfJs> | null = null;
export function loadPdfJs(): Promise<PdfJs> {
  // Inside a Web Worker pdf.js would load its worker module *into this worker* and take over its message channel, breaking the tool protocol.
  // Pretending a `window` exists makes it start its own nested worker instead. Only this isolated tool worker is affected.
  const inWorker = typeof window === "undefined" && typeof (globalThis as { importScripts?: unknown }).importScripts === "function";
  if (inWorker) (globalThis as { window?: unknown }).window = globalThis;
  return (lib ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
    // Node finds its own worker. In browsers the worker module must be given explicitly.
    if (typeof window !== "undefined" || typeof (globalThis as { importScripts?: unknown }).importScripts === "function") m.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url).toString();
    return m;
  }));
}

/** pdf.js needs scratch canvases; a Worker has no `document`, so give it OffscreenCanvas ones (mirrors pdf.js's BaseCanvasFactory API). */
export class OffscreenCanvasFactory {
  constructor(_opts?: { enableHWA?: boolean }) {}
  create(width: number, height: number) {
    if (width <= 0 || height <= 0) throw new Error("Invalid canvas size");
    const canvas = new OffscreenCanvas(width, height);
    return { canvas, context: canvas.getContext("2d", { willReadFrequently: true }) };
  }
  reset(cc: { canvas: OffscreenCanvas | null }, width: number, height: number) { if (!cc.canvas) throw new Error("Canvas is not specified"); cc.canvas.width = width; cc.canvas.height = height; }
  destroy(cc: { canvas: OffscreenCanvas | null; context: unknown }) { if (cc.canvas) { cc.canvas.width = 0; cc.canvas.height = 0; } cc.canvas = null; cc.context = null; }
  getNoAlphaContext(canvas: OffscreenCanvas) { return canvas.getContext("2d", { alpha: false, willReadFrequently: true }); }
  _createCanvas(width: number, height: number) { return new OffscreenCanvas(width, height); }
}
/** pdf.js's default filter factory needs the DOM. These filters only matter for high-contrast mode, which an exporter doesn't use. */
export class NoopFilterFactory {
  addFilter() { return "none"; } addHCMFilter() { return "none"; } addAlphaFilter() { return "none"; } addLuminosityFilter() { return "none"; }
  addKnockoutFilter() { return "none"; } addHighlightHCMFilter() { return "none"; } addSelectionHCMFilter() { return "none"; } addSelectionFilter() { return "none"; }
  destroy() {}
}

/** pdf.js's own loader asks `document` where it is, which fails in a Worker, so the fonts it ships with were never found there. */
export class FetchDataFactory {
  constructor(private urls: { cMapUrl?: string | null; standardFontDataUrl?: string | null; wasmUrl?: string | null }) {}
  async fetch({ kind, filename }: { kind: "cMapUrl" | "standardFontDataUrl" | "wasmUrl"; filename: string }) {
    const base = this.urls[kind]; if (!base) throw new Error(`${kind} is not set`);
    const r = await fetch(`${base}${filename}`); if (!r.ok) throw new Error(`Could not load ${filename}`);
    return new Uint8Array(await r.arrayBuffer());
  }
}

export async function openPdf(bytes: Uint8Array, name: string, canvas = false) {
  const pdfjs = await loadPdfJs();
  try {
    // Standard-14 font files are shipped with the app (copied to /pdfjs/standard_fonts at build) so un-embedded Helvetica etc. render offline.
    const fonts = typeof location !== "undefined" && /^(https?|tauri):/.test(location.protocol) ? { standardFontDataUrl: `${location.origin}/pdfjs/standard_fonts/` } : {};
    return await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false, ...fonts, ...(canvas ? {
      // A Worker has no page to register a PDF's own fonts with. Drawing letters as shapes needs none; without this, embedded fonts come out as the wrong letters.
      disableFontFace: typeof document === "undefined", BinaryDataFactory: FetchDataFactory as never, CanvasFactory: OffscreenCanvasFactory as never, FilterFactory: NoopFilterFactory as never } : {}) }).promise;
  } catch (e) {
    const m = (e as Error).name;
    if (m === "PasswordException") throw new ToolError(`${name} is password-protected. Run it through Unlock PDF first, then try again.`);
    throw new ToolError(`${name} could not be read as a PDF. It may be damaged or not a PDF at all; Repair PDF can often recover a damaged one.`);
  }
}
