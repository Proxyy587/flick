"use client";
/** Two ways to turn a project into a PDF: the TeX installed on this computer (desktop app), or a WebAssembly TeX that runs in the page (web). */
import { desktop } from "@/lib/platform";
import { parseLatexLog, type Diagnostic } from "@gizmobit/tools/src/latex/log";
import type { Files } from "@gizmobit/tools/src/latex/project";

export type Engine = "pdflatex" | "xelatex" | "lualatex";
export interface CompileInput { id: string; files: Files; main: string; engine: Engine }
export interface CompileOutput { pdf: Uint8Array | null; log: string; diagnostics: Diagnostic[]; message?: string; tool: string; ms: number }
export type Status = (stage: string, detail?: string) => void;

export const isNative = () => !!desktop();
export const ENGINES: { id: Engine; label: string; web: boolean }[] = [
  { id: "pdflatex", label: "pdfLaTeX", web: true }, { id: "xelatex", label: "XeLaTeX", web: true }, { id: "lualatex", label: "LuaLaTeX", web: false },
];

export function toB64(b: Uint8Array): string { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }
export function fromB64(s: string): Uint8Array { const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
const bytesOf = (f: { text?: string; bytes?: Uint8Array }) => f.bytes ?? new TextEncoder().encode(f.text ?? "");

export interface TexInfo { found: boolean; tool: string; hint: string }
export async function texInfo(): Promise<TexInfo | null> {
  const d = desktop(); if (!d) return null;
  try { return await d.core.invoke<TexInfo>("latex_info"); } catch { return { found: false, tool: "", hint: "Could not look for TeX on this computer." }; }
}

async function compileNative(i: CompileInput): Promise<CompileOutput> {
  const t0 = performance.now(), d = desktop()!;
  const r = await d.core.invoke<{ ok: boolean; pdf_b64: string | null; log: string; tool: string; message: string | null }>("latex_compile", {
    req: { id: i.id, main: i.main, engine: i.engine, files: Object.entries(i.files).map(([path, f]) => ({ path, b64: toB64(bytesOf(f)) })) },
  });
  return { pdf: r.pdf_b64 ? fromB64(r.pdf_b64) : null, log: r.log, diagnostics: r.log ? parseLatexLog(r.log, i.main) : [], message: r.message ?? undefined, tool: r.tool, ms: performance.now() - t0 };
}

type Compiler = { compile(source: string, o: { engine?: string; mainFile?: string; additionalFiles?: Record<string, string | Uint8Array> }): Promise<{ success: boolean; pdf?: Uint8Array; error?: string; log?: string }>; terminate(): void };
let t1Loaded = false;
let web: { compiler: Promise<Compiler>; status: { cb: Status } } | null = null;
/** Starts (or reuses) the in-page engine. The first call downloads the runtime from the Siglum package service (verified by hash); later calls come from the cache. */
function webCompiler(onStatus: Status) {
  if (!web) {
    const status = { cb: onStatus };
    web = { status, compiler: (async () => {
      const { SiglumCompiler, resolveRuntime } = await import("@siglum/engine");
      status.cb("Loading the TeX engine", "first time only");
      const rt = await resolveRuntime();
      const c = new SiglumCompiler({ wasmUrl: rt.wasmUrl, jsUrl: rt.jsUrl, bundlesUrl: rt.bundlesUrl, ctanProxyUrl: rt.ctanProxyUrl, xzwasmUrl: rt.xzwasmUrl, enableCtan: true,
        onProgress: (stage: string, detail: string) => status.cb(stage, detail) });
      await c.init();
      return c as unknown as Compiler;
    })().catch((e) => { web = null; throw e; }) };
  }
  web.status.cb = onStatus;
  return web.compiler;
}
export const prewarmWeb = (onStatus: Status) => { void webCompiler(onStatus).catch(() => {}); };
export const webReady = () => !!web;

async function compileWeb(i: CompileInput, onStatus: Status): Promise<CompileOutput> {
  const t0 = performance.now();
  const main = i.files[i.main]?.text ?? "";
  const extra: Record<string, string | Uint8Array> = {};
  for (const [p, f] of Object.entries(i.files)) if (p !== i.main) extra[p] = f.bytes ?? f.text ?? "";
  let c: Compiler;
  try { c = await webCompiler(onStatus); }
  catch (e) { return { pdf: null, log: "", diagnostics: [], tool: "browser", ms: performance.now() - t0, message: `The in-browser TeX engine could not start: ${(e as Error).message}. Check your connection and try again.` }; }
  const usesT1 = Object.entries(i.files).some(([p, f]) => /\.(tex|sty|cls)$/i.test(p) && /\\usepackage\s*\[[^\]]*T1[^\]]*\]\s*\{fontenc\}/.test(f.text ?? ""));
  if (usesT1 && !t1Loaded) { onStatus("Loading fonts", "T1 outline fonts"); try { await (c as unknown as { preloadBundles(b: string[]): Promise<unknown> }).preloadBundles(["cm-super"]); t1Loaded = true; } catch { /* the engine falls back to what it has */ } }
  onStatus("Compiling");
  const engine = i.engine === "lualatex" ? "pdflatex" : i.engine;
  const r = await c.compile(main, { engine, mainFile: i.main, additionalFiles: extra });
  const log = r.log ?? "", diagnostics = parseLatexLog(log || r.error || "", i.main).filter((d) => !/Shell escape feature is not enabled/.test(d.message));
  for (const d of diagnostics) { if (d.file) d.file = d.file.replace(/^\/(?!texlive\/)/, ""); d.message = d.message.replace(/^\/?[^\s:]+\.(?:tex|sty|cls): (?=pdfTeX|Xe|Lua)/, ""); }
  if (!r.success && !diagnostics.some((d) => d.severity === "error") && r.error) diagnostics.push({ severity: "error", file: i.main, line: null, message: r.error.split("\n")[0]!.slice(0, 300) });
  return { pdf: r.success && r.pdf ? new Uint8Array(r.pdf) : null, log: log || r.error || "", diagnostics, tool: `${engine} in your browser`, ms: performance.now() - t0, message: r.success ? undefined : r.error && !log ? r.error : undefined };
}

export async function compile(i: CompileInput, onStatus: Status): Promise<CompileOutput> {
  if (isNative()) return compileNative(i);
  try { return await compileWeb(i, onStatus); }
  finally { if (web) web.status.cb = () => {}; }   // the engine keeps reporting while it prepares formats in the background; that must not reach the screen
}
export function forget(id: string) { void desktop()?.core.invoke("latex_forget", { id }); }
