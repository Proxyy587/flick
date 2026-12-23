"use client";
import type { FileInput } from "@flick/core";
import { desktop } from "./platform";

export interface Delivery { paths: string[]; action?: string | null }
export const basename = (p: string) => p.split(/[\\/]/).pop() ?? p;
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", bmp: "image/bmp", pdf: "application/pdf", json: "application/json", csv: "text/csv", txt: "text/plain", zip: "application/zip",
  md: "text/markdown", html: "text/html", srt: "application/x-subrip", vtt: "text/vtt", svg: "image/svg+xml", heic: "image/heic", tif: "image/tiff", tiff: "image/tiff",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska", avi: "video/x-msvideo",
  mp3: "audio/mpeg", m4a: "audio/mp4", m4r: "audio/mp4", aac: "audio/aac", wav: "audio/wav", aif: "audio/aiff", aiff: "audio/aiff", flac: "audio/flac", ogg: "audio/ogg", opus: "audio/ogg", caf: "audio/x-caf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };

/** Reads a file the host app has allowed (it arrived via the dock, a Finder action, "Open with" or the command line). */
export async function readHostFile(path: string): Promise<FileInput> {
  const t = desktop(); if (!t) throw new Error("Not running in the desktop app.");
  const buf = (await (t.core.invoke as unknown as (c: string, a: unknown) => Promise<ArrayBuffer | number[]>)("read_file", { path }));
  const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : new Uint8Array(buf);
  const name = basename(path), ext = name.split(".").pop()?.toLowerCase() ?? "";
  return { name, type: MIME[ext] ?? "", size: bytes.length, bytes, path };
}
export async function takePending(): Promise<Delivery[]> { return (await desktop()?.core.invoke<Delivery[]>("take_pending")) ?? []; }

/** Result beside the original, collision-safe ("photo-compressed (2).jpg"). Returns the final path. */
export async function saveNextTo(srcPath: string, name: string, bytes: Uint8Array): Promise<string> {
  const t = desktop(); if (!t) throw new Error("Not running in the desktop app.");
  return (t.core.invoke as unknown as (c: string, a: unknown, o: unknown) => Promise<string>)("save_next_to", bytes, { headers: { src: encodeURIComponent(srcPath), name: encodeURIComponent(name) } });
}

/** Tauri rejects with plain strings; browsers reject with Error objects. */
export const errMsg = (e: unknown) => (typeof e === "string" ? e : (e as Error)?.message || "Something went wrong.");
