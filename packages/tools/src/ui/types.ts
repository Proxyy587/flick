import type { FieldUi, ToolExample, ToolUi } from "@flick/core";

/** What a category file says about one tool. Labels and choices are renamed here; keys, values and defaults stay in the tool, so presets, workflows and saved links keep working. */
export interface UiEntry extends ToolUi {
  /** Plain one-line description, when the tool's own one speaks to experts. Shown on the page, in lists and in search. */
  description?: string;
  /** "Try an example", for a tool that has none, or a better one. */
  example?: ToolExample;
  /** Options in the order they should be shown. */
  fields?: Record<string, FieldUi & { label?: string; choices?: Record<string, string> }>;
}
export type UiFile = Record<string, UiEntry>;
