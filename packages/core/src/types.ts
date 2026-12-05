export const CATEGORIES = [
  "images", "pdf", "media", "developer", "data", "text",
  "design", "utilities", "business", "social", "security", "files",
] as const;
export type Category = (typeof CATEGORIES)[number];

export interface FileInput {
  name: string;
  /** MIME type as reported by the browser/OS. Never trusted alone; see detectFile(). */
  type: string;
  size: number;
  bytes: Uint8Array;
  /** Desktop only: where the file lives, so results can be saved next to it. */
  path?: string;
}

export interface OutputFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

export type OptionField =
  | { kind: "text" | "textarea"; key: string; label: string; default: string; placeholder?: string }
  | { kind: "number"; key: string; label: string; default: number; min?: number; max?: number; step?: number }
  | { kind: "boolean"; key: string; label: string; default: boolean }
  | { kind: "select"; key: string; label: string; default: string; options: { value: string; label: string }[] };

export type Options = Record<string, string | number | boolean>;

export interface ToolInput {
  text?: string;
  files?: FileInput[];
}

export interface ToolContext {
  signal: AbortSignal;
  onProgress: (fraction: number, message?: string) => void;
}

export interface ToolOutput {
  text?: string;
  files?: OutputFile[];
  /** Small key/value facts shown beside the result (sizes, counts, etc.). */
  meta?: Record<string, string | number>;
}

export interface Accepts {
  /** Tool works on pasted/typed text. */
  text?: boolean;
  /** MIME prefixes or exact types, e.g. "image/", "application/pdf". */
  mime?: string[];
  min?: number;
  max?: number;
}

export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  category: Category;
  /** Extra categories this tool is also listed under. */
  alsoIn?: Category[];
  keywords: string[];
  accepts: Accepts;
  options: OptionField[];
  /** "local" tools never touch the network. Anything else must say so in the UI. */
  processing: "local" | "network";
  /** Needs a browser canvas/DOM; cannot run in plain Node. */
  needsBrowser?: boolean;
  run: (input: ToolInput, options: Options, ctx: ToolContext) => Promise<ToolOutput>;
}

export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}

export function throwIfAborted(ctx: ToolContext) {
  if (ctx.signal.aborted) throw new DOMException("Cancelled", "AbortError");
}
