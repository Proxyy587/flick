import type { Category, ToolDefinition } from "@gizmobit/core";
import { formatBytes } from "./format";

const MB = 1024 * 1024, GB = 1024 * MB;
/** How much of a file a tool may hold in memory. A tab has a few GB at most, and decoding multiplies what a file needs, so each family gets its own honest ceiling. Tools that read in slices (`accepts.stream`) are only limited by the disk. */
const BY_CATEGORY: Partial<Record<Category, number>> = { images: 256 * MB, pdf: 384 * MB, media: 512 * MB, security: 512 * MB };
/** Above this size a file is handed to the worker as a Blob instead of being copied into the page first. */
export const LAZY_BYTES = 64 * MB;
export const STREAM_LIMIT = 64 * GB;

export function fileLimit(t: ToolDefinition): number {
  if (t.accepts.stream) return STREAM_LIMIT;
  return t.accepts.maxBytes ?? BY_CATEGORY[t.category] ?? 512 * MB;
}

export function tooBig(name: string, size: number, t: ToolDefinition): string | null {
  const max = fileLimit(t);
  if (size <= max) return null;
  const tail = t.accepts.stream ? "" : " This tool has to open the whole file in memory. For files this large, use File Checksum, File Compare, Hex Viewer or Duplicate File Finder, which read in slices, or split the file first.";
  return `${name} is ${formatBytes(size)}, over the ${formatBytes(max)} this tool can take.${tail}`;
}
