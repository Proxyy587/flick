"use client";
/** The desktop app's side of the wheel: which system moves it can do, running them, and handing files to the main window. */
import { useEffect, useState } from "react";
import type { FileInput } from "@flick/core";
import { desktop, detectOS } from "./platform";
import { setSystemMoves } from "./actions";
import { systemMovesFor } from "./system-wheel";
import { setPending } from "./files";

type RawInvoke = (cmd: string, body: unknown, options?: unknown) => Promise<unknown>;
const NONE: ReadonlySet<string> = new Set();
let known: ReadonlySet<string> | null = null, asking: Promise<ReadonlySet<string>> | null = null;
/** What this computer can do. Empty in a browser, where the page has no such powers. */
export function systemMoves(): Promise<ReadonlySet<string>> {
  const t = desktop(); if (!t) return Promise.resolve(NONE);
  return (asking ??= t.core.invoke<string[]>("system_moves").catch(() => []).then((ids) => { known = new Set(systemMovesFor(detectOS(), Array.isArray(ids) ? ids : [])); setSystemMoves(known); return known; }));
}
export function useSystemMoves(): ReadonlySet<string> {
  const [can, setCan] = useState<ReadonlySet<string>>(known ?? NONE);
  useEffect(() => { void systemMoves().then(setCan); }, []);
  return can;
}
/** Runs a system move. Resolves to a short line worth telling the user, or nothing; rejects with a sentence that says what to do. */
export const runNative = <T = string | null>(id: string, arg?: unknown): Promise<T> => desktop()!.core.invoke<T>("system_run", { id, arg: arg ?? null });
export const hideWheel = async () => { await desktop()?.core.invoke("hide_editor"); };

/** The copied text as a file, so every text tool can take it. Null when nothing (or nothing readable) is copied. */
export async function clipboardFile(): Promise<FileInput | null> {
  const t = desktop(), text = t ? await t.core.invoke<string | null>("clipboard_text") : await navigator.clipboard.readText();
  if (!text?.trim()) return null;
  const bytes = new TextEncoder().encode(text); return { name: "Copied text.txt", type: "text/plain", size: bytes.length, bytes };
}

/** Opens a full-size tool with these files loaded. From the floating wheel that means the main Flick window. */
export async function openTool(tool: string, files: FileInput[], router: { push: (href: string) => void }) {
  const t = desktop();
  if (!t || !location.pathname.startsWith("/editor")) { setPending(files); router.push(`/tools/${tool}/`); return; }
  const raw = t.core.invoke as unknown as RawInvoke;
  await raw("handoff_clear", {});
  for (const f of files) { const bytes = f.blob ? new Uint8Array(await f.blob.arrayBuffer()) : f.bytes; await raw("handoff_put", bytes, { headers: { name: encodeURIComponent(f.name), type: encodeURIComponent(f.type) } }); }
  await t.core.invoke("open_route", { href: `/tools/${tool}/?files=${files.length}` });
}
/** The main window's half: collects what the wheel handed over. */
export async function takeHandoff(): Promise<FileInput[]> {
  const t = desktop(); if (!t) return [];
  const list = (await t.core.invoke<{ name: string; type: string }[]>("handoff_list")) ?? [], out: FileInput[] = [];
  for (const [i, f] of list.entries()) { const b = await t.core.invoke<ArrayBuffer | number[]>("handoff_bytes", { index: i }), bytes = b instanceof ArrayBuffer ? new Uint8Array(b) : Uint8Array.from(b); out.push({ ...f, size: bytes.length, bytes }); }
  if (list.length) await t.core.invoke("handoff_clear");
  return out;
}
/** A strong password from Flick's own generator, with its default settings. */
export async function newPassword(): Promise<string> {
  const { runTool } = await import("./runner"), { getTool } = await import("./catalog");
  const out = await runTool("password-generator", { files: [] }, { ...Object.fromEntries(getTool("password-generator")!.options.map((f) => [f.key, f.default])), count: 1 }).promise;
  return (out.text ?? "").split("\n")[0]!.trim();
}
