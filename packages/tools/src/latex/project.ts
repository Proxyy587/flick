/** A LaTeX project: files by path. Text files hold their text, everything else (pictures, fonts, PDFs) holds bytes. */
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";

export interface ProjectFile { text?: string; bytes?: Uint8Array }
export type Files = Record<string, ProjectFile>;

const TEXT_EXT = /\.(tex|sty|cls|bib|bst|txt|md|csv|tsv|json|def|cfg|clo|fd|ltx|dtx|ins|lbx|cbx|bbx|tikz|pgf|latexmkrc|gitignore|log|aux|bbl|out|toc|svg|ist|xml|yaml|yml|html|css|js|py|r)$/i;
export const isTextPath = (p: string) => TEXT_EXT.test(p) || !/\.[a-z0-9]{1,5}$/i.test(p.split("/").pop() ?? "");
export const IMAGE_PATH = /\.(png|jpe?g|gif|webp|svg|pdf|eps)$/i;
export const MAX_FILES = 500, MAX_TOTAL = 150 * 1024 * 1024;

/** A safe relative path ("a/b.tex"), or null when the name is empty, absolute, hidden-system or escapes the project. */
export function cleanPath(input: string): string | null {
  if (/^[\\/]/.test(input) || /^[a-z]:/i.test(input)) return null;
  const p = input.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/{2,}/g, "/");
  if (!p || p.endsWith("/") || p.length > 200 || /[\0:*?"<>|]/.test(p)) return null;
  const parts = p.split("/");
  if (parts.some((s) => s === ".." || s === "." || s === "" || s.length > 120)) return null;
  if (parts[0] === "__MACOSX" || parts.some((s) => s === ".DS_Store" || s === "Thumbs.db")) return null;
  return p;
}
export const baseOf = (p: string) => p.split("/").pop() ?? p;
export const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

/** The file to compile: one called main.tex that has \documentclass, else any file with \documentclass, else main.tex or the first .tex. */
export function detectMain(files: Files): string | null {
  const tex = Object.keys(files).filter((p) => /\.tex$/i.test(p)).sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
  const has = (p: string) => /\\documentclass/.test(files[p]?.text ?? "");
  return tex.find((p) => baseOf(p).toLowerCase() === "main.tex" && has(p)) ?? tex.find(has) ?? tex.find((p) => baseOf(p).toLowerCase() === "main.tex") ?? tex[0] ?? null;
}

export function toZip(files: Files): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [p, f] of Object.entries(files)) entries[p] = f.bytes ?? strToU8(f.text ?? "");
  return zipSync(entries, { level: 6 });
}

export class ZipError extends Error {}
/** Reads a ZIP of a project. Drops system files, refuses unsafe paths and absurd sizes. If everything sits in one top folder, that folder is removed. */
export function fromZip(data: Uint8Array): Files {
  let raw: Record<string, Uint8Array>;
  try { raw = unzipSync(data, { filter: (f) => !f.name.endsWith("/") && f.originalSize <= 50 * 1024 * 1024 }); }
  catch { throw new ZipError("That ZIP file could not be read."); }
  const names = Object.keys(raw).filter((n) => cleanPath(n));
  if (names.length > MAX_FILES) throw new ZipError(`That ZIP has ${names.length} files; the editor handles up to ${MAX_FILES}.`);
  let total = 0; for (const n of names) total += raw[n]!.length;
  if (total > MAX_TOTAL) throw new ZipError("That ZIP is larger than 150 MB unpacked.");
  const tops = new Set(names.map((n) => n.split("/")[0])), strip = tops.size === 1 && names.every((n) => n.includes("/")) ? `${[...tops][0]}/` : "";
  const out: Files = {};
  for (const n of names) {
    const p = cleanPath(strip ? n.slice(strip.length) : n); if (!p) continue;
    out[p] = isTextPath(p) ? { text: decodeText(raw[n]!) } : { bytes: raw[n]! };
  }
  return out;
}
export function decodeText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? b.subarray(3) : b); } catch { return new TextDecoder("latin1").decode(b); }
}
export { strFromU8 };

export function uniquePath(files: Files, want: string): string {
  if (!(want in files)) return want;
  const dot = want.lastIndexOf("."), stem = dot > want.lastIndexOf("/") ? want.slice(0, dot) : want, ext = dot > want.lastIndexOf("/") ? want.slice(dot) : "";
  for (let i = 2; ; i++) { const c = `${stem}-${i}${ext}`; if (!(c in files)) return c; }
}
