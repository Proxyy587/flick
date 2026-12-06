"use client";
import type { FileInput, OutputFile } from "@gizmobit/core";
import { zipOutputs } from "@gizmobit/tools/src/files";
import { platform } from "./platform";

import type { ToolDefinition } from "@gizmobit/core";
import { LAZY_BYTES, tooBig } from "./limits";

export const MAX_FILE_BYTES = 512 * 1024 * 1024;

/** Small files are read into memory. Big ones, and every file for a tool that streams, stay as a Blob: the page never copies them, and the worker reads only what it needs. */
export async function readFiles(list: File[], tool?: ToolDefinition): Promise<{ files: FileInput[]; rejected: string[] }> {
  const files: FileInput[] = [], rejected: string[] = [];
  for (const f of list) {
    const bad = tool ? tooBig(f.name, f.size, tool) : f.size > MAX_FILE_BYTES ? `${f.name} is over 512 MB` : null;
    if (bad) { rejected.push(bad); continue; }
    try {
      if (tool?.accepts.stream || f.size > LAZY_BYTES) files.push({ name: f.name, type: f.type, size: f.size, bytes: new Uint8Array(0), blob: f });
      else files.push({ name: f.name, type: f.type, size: f.size, bytes: new Uint8Array(await f.arrayBuffer()) });
    } catch { rejected.push(`${f.name} could not be read`); }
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
