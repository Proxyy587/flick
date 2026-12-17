import { ToolError, type Options } from "@flick/core";
import { registry } from "@flick/tools";
import { MAX_STEPS, newStep, validate, type Workflow } from "./engine";

export const FORMAT = "flick-workflow";
/** Files exported before the rename still import. */
const LEGACY_FORMAT = "gizmobit-workflow";
const MAX_BYTES = 100_000;

export function exportWorkflow(w: Workflow): string {
  return JSON.stringify({ format: FORMAT, version: 1, name: w.name, steps: w.steps.map((s) => ({ tool: s.tool, options: s.options })) }, null, 2);
}

/** Imported workflows are untrusted: unknown keys dropped, option values re-typed against the tool's own schema. */
export function importWorkflow(raw: string): Workflow {
  if (raw.length > MAX_BYTES) throw new ToolError("That workflow file is too large.");
  let j: unknown;
  try { j = JSON.parse(raw); } catch { throw new ToolError("That isn’t a workflow file (not valid JSON)."); }
  const o = j as { format?: unknown; version?: unknown; name?: unknown; steps?: unknown };
  if (!o || typeof o !== "object" || (o.format !== FORMAT && o.format !== LEGACY_FORMAT)) throw new ToolError("That isn’t a Flick workflow.");
  if (o.version !== 1) throw new ToolError("This workflow was made by a newer version of Flick.");
  if (!Array.isArray(o.steps) || o.steps.length === 0) throw new ToolError("The workflow has no steps.");
  if (o.steps.length > MAX_STEPS) throw new ToolError(`A workflow can have at most ${MAX_STEPS} steps.`);
  const steps = o.steps.map((s, i) => {
    const st = s as { tool?: unknown; options?: unknown };
    const t = typeof st?.tool === "string" ? registry.get(st.tool) : undefined;
    if (!t) throw new ToolError(`Step ${i + 1} uses a tool this version doesn’t have.`);
    const given = (st.options && typeof st.options === "object" ? st.options : {}) as Record<string, unknown>;
    const options: Options = {};
    for (const f of t.options) {
      const v = given[f.key];
      if (f.kind === "boolean") options[f.key] = typeof v === "boolean" ? v : f.default;
      else if (f.kind === "number") options[f.key] = typeof v === "number" && Number.isFinite(v) ? Math.min(f.max ?? 1e9, Math.max(f.min ?? -1e9, v)) : f.default;
      else if (f.kind === "select") options[f.key] = typeof v === "string" && f.options.some((x) => x.value === v) ? v : f.default;
      else options[f.key] = typeof v === "string" ? v.slice(0, 2000) : f.default;
    }
    return newStep(t.id, options);
  });
  const w: Workflow = { id: Math.random().toString(36).slice(2, 10), name: (typeof o.name === "string" ? o.name : "Imported workflow").slice(0, 80) || "Imported workflow", steps };
  const errs = validate(w);
  if (errs.length) throw new ToolError(errs[0]!);
  return w;
}

/** Shareable link payload: the workflow JSON, base64url. Opening it only pre-fills the builder; nothing runs. */
export const toShareToken = (w: Workflow) => btoa(String.fromCharCode(...new TextEncoder().encode(exportWorkflow(w)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function fromShareToken(t: string): Workflow {
  try { const b = atob(t.replace(/-/g, "+").replace(/_/g, "/")); return importWorkflow(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0)))); }
  catch (e) { if (e instanceof ToolError) throw e; throw new ToolError("That share link is damaged."); }
}
