import { ToolError, detectFile, type FileInput, type Options, type ToolDefinition, type ToolInput, type ToolOutput } from "@gizmobit/core";
import { registry } from "@gizmobit/tools";

export interface WorkflowStep { id: string; tool: string; options: Options }
export interface Workflow { id: string; name: string; steps: WorkflowStep[] }
export const MAX_STEPS = 20;

/** Tools whose result is a report, not a new file. Everything else with file input hands files on. */
const REPORT_ONLY = new Set(["file-checksum", "file-inspector", "color-palette-extractor"]);
const OPTIONAL_FILE = new Set(["pdf-metadata", "image-metadata"]); // text unless "strip" is on
export type Flow = "text" | "files";

/** What a step is expected to hand to the next one. */
export function produces(t: ToolDefinition, options: Options): Flow {
  if (REPORT_ONLY.has(t.id)) return "text";
  if (OPTIONAL_FILE.has(t.id)) return options.strip === true ? "files" : "text";
  // A tool that takes text (even if it can also open a .json/.csv file) writes text. File-only tools write files.
  return takesText(t) ? "text" : (t.accepts.mime?.length ?? 0) > 0 ? "files" : "text";
}
export const takesFiles = (t: ToolDefinition) => (t.accepts.mime?.length ?? 0) > 0;
export const takesText = (t: ToolDefinition) => t.accepts.text === true;
export const defaultOptions = (t: ToolDefinition): Options => Object.fromEntries(t.options.map((f) => [f.key, f.default]));
export const newStep = (tool: string, options?: Options): WorkflowStep => ({ id: Math.random().toString(36).slice(2, 10), tool, options: { ...defaultOptions(registry.get(tool)!), ...(options ?? {}) } });

/** File types a file-producing step writes. null = same kind it was given (e.g. the renamer). */
export function outputMimes(t: ToolDefinition): string[] | null {
  if (t.id === "zip-creator") return ["application/zip"];
  if (t.category === "images") return ["image/"];
  if (t.category === "pdf" || t.id.startsWith("pdf-")) return ["application/pdf"];
  return null;
}
const accepts = (next: ToolDefinition, mime: string) => (next.accepts.mime ?? []).some((m) => m === "*/*" || m === mime);

/** Can `next` take what `prev` hands over? Used by the step picker, so users only see steps that can work. */
export function canFollow(prev: WorkflowStep, next: ToolDefinition): boolean {
  const p = registry.get(prev.tool); if (!p) return false;
  if (produces(p, prev.options) === "text") return takesText(next);
  const out = outputMimes(p);
  if (!out) return takesFiles(next);
  return out.some((m) => (m.endsWith("/") ? (next.accepts.mime ?? []).some((x) => x === "*/*" || x.startsWith(m)) : accepts(next, m)));
}

export function validate(w: Workflow): string[] {
  const errs: string[] = [];
  if (!w.steps.length) errs.push("Add at least one step.");
  if (w.steps.length > MAX_STEPS) errs.push(`A workflow can have at most ${MAX_STEPS} steps.`);
  w.steps.forEach((s, i) => {
    const t = registry.get(s.tool);
    if (!t) { errs.push(`Step ${i + 1} uses a tool that doesn’t exist (${s.tool}).`); return; }
    const prev = w.steps[i - 1];
    if (prev && registry.get(prev.tool) && !canFollow(prev, t)) errs.push(`Step ${i + 1} (${t.name}) can’t use what step ${i} (${registry.get(prev.tool)!.name}) produces.`);
  });
  return errs;
}

export function toInput(out: ToolOutput, next: ToolDefinition): ToolInput {
  if (takesFiles(next) && out.files?.length) {
    const files: FileInput[] = out.files.map((f) => ({ name: f.name, type: f.mime, size: f.bytes.length, bytes: f.bytes }));
    for (const f of files) {
      const d = detectFile(f.name, f.type, f.bytes);
      const ok = (next.accepts.mime ?? []).some((m) => m === "*/*" || (m.endsWith("/") ? d.mime.startsWith(m) : m === d.mime));
      if (!ok) throw new ToolError(`${next.name} can’t open ${f.name} (it is ${d.kind}).`);
    }
    return { files };
  }
  if (takesText(next) && out.text !== undefined) return { text: out.text };
  throw new ToolError(`${next.name} needs ${takesFiles(next) ? "files" : "text"}, but the previous step produced ${out.files?.length ? "files" : "text"}.`);
}

export type StepState = "pending" | "running" | "done" | "error" | "skipped";
export interface RunHooks {
  /** Execute one tool. The web app runs it in a Worker; tests call tool.run directly. */
  runStep: (tool: string, input: ToolInput, options: Options, onProgress: (f: number, m?: string) => void) => Promise<ToolOutput>;
  onState?: (index: number, state: StepState, info?: { progress?: number; message?: string; error?: string; output?: ToolOutput }) => void;
  signal?: AbortSignal;
}
export interface RunResult { ok: boolean; output?: ToolOutput; failedAt?: number; error?: string }

export async function runWorkflow(w: Workflow, initial: ToolInput, hooks: RunHooks): Promise<RunResult> {
  const errs = validate(w);
  if (errs.length) return { ok: false, error: errs[0] };
  let current: ToolInput = initial, last: ToolOutput | undefined;
  for (let i = 0; i < w.steps.length; i++) {
    const s = w.steps[i]!, t = registry.get(s.tool)!;
    if (hooks.signal?.aborted) { for (let j = i; j < w.steps.length; j++) hooks.onState?.(j, "skipped"); return { ok: false, failedAt: i, error: "Cancelled" }; }
    hooks.onState?.(i, "running", { progress: 0 });
    try {
      if (i > 0) current = toInput(last!, t);
      const hasInput = !!(current.text?.trim() || current.files?.length);
      if (!hasInput && (takesText(t) || takesFiles(t))) throw new ToolError(i === 0 ? "Add some input to start the workflow." : `${t.name} received nothing to work on.`);
      last = await hooks.runStep(s.tool, current, s.options, (p, m) => hooks.onState?.(i, "running", { progress: p, message: m }));
      hooks.onState?.(i, "done", { output: last });
    } catch (e) {
      const err = e as Error;
      const cancelled = err.name === "AbortError";
      hooks.onState?.(i, cancelled ? "skipped" : "error", { error: cancelled ? undefined : err.message });
      for (let j = i + 1; j < w.steps.length; j++) hooks.onState?.(j, "skipped");
      return { ok: false, failedAt: i, error: cancelled ? "Cancelled" : `Step ${i + 1} (${t.name}): ${err.message}` };
    }
  }
  return { ok: true, output: last };
}
