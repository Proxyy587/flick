"use client";
import type { FileInput, OutputFile } from "@gizmobit/core";
import { zipOutputs } from "@gizmobit/tools";
import { platform } from "./platform";

export const MAX_FILE_BYTES = 512 * 1024 * 1024;

export async function readFiles(list: File[]): Promise<{ files: FileInput[]; rejected: string[] }> {
  const files: FileInput[] = [], rejected: string[] = [];
  for (const f of list) {
    if (f.size > MAX_FILE_BYTES) { rejected.push(`${f.name} is over 512 MB`); continue; }
    try { files.push({ name: f.name, type: f.type, size: f.size, bytes: new Uint8Array(await f.arrayBuffer()) }); }
    catch { rejected.push(`${f.name} could not be read`); }
  }
  return { files, rejected };
}
export async function downloadOutput(f: OutputFile) { await platform.saveFile(f.name, f.mime, f.bytes); }
export async function downloadZip(files: OutputFile[], name = "flick-output.zip") { await platform.saveFile(name, "application/zip", zipOutputs(files)); }

/** In-memory handoff so a file dropped on Home is already loaded when the tool page opens. Never persisted. */
let pending: FileInput[] = [];
export const setPending = (f: FileInput[]) => { pending = f; };
export const takePending = () => { const p = pending; pending = []; return p; };

/** Reads a file in chunks and reports real progress (0..1). Used by the upload card so the bar follows the actual read. */
export async function readWithProgress(f: File, onProgress: (p: number) => void): Promise<Uint8Array> {
  if (!f.stream) { const b = new Uint8Array(await f.arrayBuffer()); onProgress(1); return b; }
  const out = new Uint8Array(f.size), rd = f.stream().getReader(); let at = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; out.set(value, at); at += value.length; onProgress(f.size ? at / f.size : 1); }
  return out;
}

/** Files dropped anywhere outside a drop card. Home listens for `flick:files`; if it is not mounted the files wait here and Home takes them on mount. */
let stash: File[] = [];
export const FILES_EVENT = "flick:files";
export const stashDropped = (f: File[]) => { stash = f; };
export const takeDropped = () => { const s = stash; stash = []; return s; };
