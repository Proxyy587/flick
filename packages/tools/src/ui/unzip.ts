import { unzipSync } from "fflate";
import type { OutputFile } from "@flick/core";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml", gif: "image/gif", ico: "image/x-icon" };
/** The pictures inside a ZIP a tool just made, so a page can show them instead of a file icon. */
export function picturesInZip(bytes: Uint8Array, max = 40): OutputFile[] {
  let n = 0; const all = unzipSync(bytes, { filter: (f) => /\.(png|jpe?g|webp|svg|gif|ico)$/i.test(f.name) && f.originalSize < 40e6 && n++ < max });
  return Object.entries(all).map(([name, b]) => ({ name, mime: TYPES[name.split(".").pop()!.toLowerCase()]!, bytes: b as Uint8Array<ArrayBuffer> }));
}
