import type { PageCopy } from "./types";
import { TOOL_SEO_A } from "./tools-a";
import { TOOL_SEO_B } from "./tools-b";

/** Per-tool SEO copy, keyed by registry id. */
export const TOOL_SEO: Record<string, PageCopy> = { ...TOOL_SEO_A, ...TOOL_SEO_B };
