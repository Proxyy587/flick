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
  /** Set for files too big to hold in memory. `bytes` is then empty; tools that declare `accepts.stream` read this Blob in slices. */
  blob?: Blob;
}

export interface OutputFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

/** The seven page layouts, plus "lookup" (a searchable reference list) and "editor" (a tool with its own full-screen editor). */
export const LAYOUTS = ["file", "visual", "text", "calculator", "generator", "document", "check", "lookup", "editor"] as const;
export type Layout = (typeof LAYOUTS)[number];

/** One column of a small table. `optional` cells may stay empty. */
export interface RowColumn { label: string; placeholder?: string; numeric?: boolean; start?: string; optional?: boolean }

/** How an option is shown. Nothing here changes what the tool does, so workflows and the wheel can ignore it. */
export interface FieldUi {
  /** For a choice of units: the size of one unit of other fields under each choice. Switching rewrites those numbers, so 175 cm becomes 68.9 inches. */
  converts?: Record<string, Record<string, number>>;
  /** One short sentence under the control. */
  help?: string;
  /** Shown inside the control: "%", "px", "px wide". */
  unit?: string;
  /** Section heading. Must be one of the tool's `ui.groups`. */
  group?: string;
  required?: boolean;
  /** Tucked under "More settings". Never set together with `required`. */
  more?: boolean;
  placeholder?: string;
  /** Show only while another option has one of these values. */
  showIf?: { key: string; is: (string | number | boolean)[] };
  /** Which control to use. Without it the kind decides: a select of up to four short choices becomes buttons. */
  control?: "select" | "slider" | "stepper" | "money" | "percent" | "date" | "month" | "time" | "chip" | "rows" | "color" | "colors" | "secret" | "details";
  /** Slider reach when it is narrower than what may be typed, and what its two ends mean. */
  slider?: { min: number; max: number; step?: number; ends?: [string, string] };
  /** For control "rows": the columns of a "a | b | c" list. */
  columns?: RowColumn[];
  /** For control "details": a form over text made of "key: value" lines and "a | b | c" item lines. */
  form?: { fields: { key: string; label: string; placeholder?: string; type?: "date" | "area" }[]; items: string; columns: RowColumn[] };
  /** Values offered while typing. Anything else may still be typed. */
  suggest?: string[];
  /** A number that means "leave it alone". It is shown as an empty box. */
  blank?: number;
  /** A select shown inside this number's box. `per` keeps the amount the same when the unit changes (12 months = 1 year). */
  unitFrom?: { key: string; per?: Record<string, number> };
}

export type OptionField = (
  | { kind: "text" | "textarea"; key: string; label: string; default: string; placeholder?: string }
  | { kind: "number"; key: string; label: string; default: number; min?: number; max?: number; step?: number }
  | { kind: "boolean"; key: string; label: string; default: boolean }
  | { kind: "select"; key: string; label: string; default: string; options: { value: string; label: string }[] }
) & { ui?: FieldUi };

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
  /** The same result in a shape a page can show well. `text` stays complete on its own: Copy, workflows and the wheel use it. */
  view?: ResultView;
}

export type Tone = "good" | "ok" | "bad";
export type ResultView =
  /** Calculators: one large answer, then the breakdown. `parts` draws a bar of shares. */
  | { kind: "answer"; label: string; value: string; rows?: { label: string; value: string }[]; parts?: { label: string; value: number }[]; table?: { head: string[]; rows: string[][] }; note?: string }
  /** Checkers: the verdict first, then why, then what to do. */
  | { kind: "verdict"; tone: Tone; title: string; detail?: string; score?: { value: number; max: number }; points?: { tone: Tone; text: string }[]; tips?: string[]; note?: string }
  /** Generators: things to copy one by one. */
  | { kind: "list"; items: string[]; note?: string; tone?: Tone }
  /** Reference tools: entries to scan and copy. `code` is what gets copied. */
  | { kind: "entries"; items: { title: string; detail?: string; code?: string }[] }
  /** Files: the one fact that matters. */
  | { kind: "headline"; title: string; detail?: string };

export interface Accepts {
  /** Tool works on pasted/typed text. */
  text?: boolean;
  /** MIME prefixes or exact types, e.g. "image/", "application/pdf". */
  mime?: string[];
  min?: number;
  max?: number;
  /** The tool reads `FileInput.blob` in slices, so it can take files far larger than memory. */
  stream?: boolean;
  /** Largest file in bytes this tool can take (default 512 MB for tools that load whole files). */
  maxBytes?: number;
}

/** Sample files the app and the tests can build without any asset. */
export type ExampleFileKind = "png" | "pdf" | "wav" | "zip" | "csv" | "json" | "text" | "jpeg" | "gif" | "enc" | "pdf-form" | "png-large" | "jpeg-photo";
/** What "Try an example" fills in. Every tool should have one: it is also run by the test suite. */
export interface ToolExample {
  text?: string;
  options?: Options;
  /** Sample file(s) to load, for tools that take files. */
  file?: ExampleFileKind | ExampleFileKind[];
}

export interface ToolUi {
  layout: Exclude<Layout, "editor">;
  /** The main button, as a task: "Merge PDFs". */
  action: string;
  /** While it runs: "Joining your PDFs". */
  working: string;
  /** Instant tools answer as you type or move a slider, without a button. */
  live?: boolean;
  /** What to give it. `label` is the drop area's title or the text box's label. */
  input?: {
    label: string; more?: string; placeholder?: string;
    /** `secret` hides it, `line` is one growing line, `date` and `time` are pickers, `pair` is two boxes (or two dates) sent as two lines, `rows` is a table of "a | b | c" lines, `none` means this tool reads no text at all. */
    control?: "secret" | "line" | "date" | "time" | "pair" | "rows" | "none";
    /** For `pair`: what each box is called, and whether they are dates. */
    pair?: { labels: [string, string]; date?: boolean };
    columns?: RowColumn[];
    /** What separates the cells of a line. " | " otherwise. */
    sep?: string;
    /** The tool works without it. */
    optional?: boolean;
    /** Filled in from the start so an answer is on screen at once. {today}, {today+30} and {now} are worked out on the page. */
    start?: string; help?: string;
  };
  /** Try each picture on its own while settings change, and do all of them on download. For tools that treat files separately. */
  each?: boolean;
  /** Which line of a text answer is the answer: the start of its label. The first one is used otherwise. */
  key?: string;
  /** How to show text that comes out: laid out as a report, one copyable line each, as a table (CSV), or plain. Calculators and checks default to `report`. */
  show?: "report" | "list" | "table" | "text" | "page";
  /** Point at the thing instead of typing numbers. It fills in the named options, which stay available as boxes. */
  picker?: { kind: "box"; x: string; y: string; w: string; h: string; when?: { key: string; is: (string | number | boolean)[] } } | { kind: "boxes"; key: string } | { kind: "pages"; key: string } | { kind: "order"; key: string } | { kind: "trim"; start: string; end: string };
  /** What a CSS tool is shown on. */
  preview?: "box" | "text" | "button" | "background" | "blob" | "colors";
  /** Two options that can be swapped with one press, such as "from" and "to". */
  swap?: [string, string];
  /** Whether the files can be put in order. Left out: yes when the tool needs two or more. */
  order?: boolean;
  /** Seconds between fresh answers, for tools whose answer depends on the time of day. */
  every?: number;
  /** What will come out, shown before there is a result. */
  empty: string;
  /** Section order for documents. `open` sections start unfolded. */
  groups?: { name: string; open?: boolean }[];
  /** Page-only starting values, when the tool's defaults are sample data nobody would want in their own document. */
  start?: Options;
  /** Tools that take this result further. */
  next?: string[];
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
  /** How the tool's page looks and speaks. Lives in packages/tools/src/ui, one file per category. */
  ui?: ToolUi;
  /** A realistic input that works on first click. */
  example?: ToolExample;
  /** "local" tools never touch the network. Anything else must say so in the UI. */
  processing: "local" | "network";
  /** Needs a browser canvas/DOM; cannot run in plain Node. */
  needsBrowser?: boolean;
  /** A full-screen editor with its own page instead of an options form. `run` is not used; workflows and the headless runner skip it. */
  studio?: boolean;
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
