import { ToolError, type Options, type ToolContext, type ToolDefinition, type ToolInput } from "@gizmobit/core";

export const MAX_TEXT = 5_000_000;

export const defineTool = (t: ToolDefinition): ToolDefinition => t;

export function getText(input: ToolInput): string {
  const t = input.text ?? "";
  if (t.length > MAX_TEXT) throw new ToolError("That is more than 5 MB of text. Split it and try again.");
  return t;
}
export function needText(input: ToolInput, what = "some text"): string {
  const t = getText(input);
  if (!t.trim()) throw new ToolError(`Add ${what} first.`);
  return t;
}
export const optS = (o: Options, k: string) => String(o[k] ?? "");
export const optN = (o: Options, k: string) => Number(o[k] ?? 0);
export const optB = (o: Options, k: string) => o[k] === true;

export const bytesToBase64 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
export const base64ToBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
export const formatBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`;

export const noopCtx = (): ToolContext => ({ signal: new AbortController().signal, onProgress() {} });
