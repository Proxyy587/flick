import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { ToolError, type FileInput, type ToolInput } from "@flick/core";
import { registry, noopCtx } from "@flick/tools";
import { newStep, runWorkflow, validate, canFollow, produces, TEMPLATES, exportWorkflow, importWorkflow, toShareToken, fromShareToken, type Workflow, type StepState } from "./index";

const direct = (tool: string, input: ToolInput, options: never, onProgress: (f: number) => void) => registry.get(tool)!.run(input, options, { ...noopCtx(), onProgress });
const wf = (...steps: ReturnType<typeof newStep>[]): Workflow => ({ id: "t", name: "t", steps });
const pdfFile = async (n: number, name = "x.pdf"): Promise<FileInput> => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([100, 100 + i]); const bytes = await d.save(); return { name, type: "application/pdf", size: bytes.length, bytes }; };

describe("validation", () => {
  it("rejects empty workflows, unknown tools, and incompatible neighbours", () => {
    expect(validate(wf())).toEqual(["Add at least one step."]);
    expect(validate(wf(newStep("json-formatter"), { id: "x", tool: "nope", options: {} }))[0]).toMatch(/doesn’t exist/);
    expect(validate(wf(newStep("pdf-merge"), newStep("json-formatter")))[0]).toMatch(/can’t use what step 1/);
    expect(validate(wf(newStep("json-formatter"), newStep("yaml-json")))).toEqual([]);
    expect(validate({ id: "t", name: "t", steps: Array.from({ length: 21 }, () => newStep("base64")) })[0]).toMatch(/at most 20/);
  });
  it("every shipped template is valid", () => { for (const t of TEMPLATES) expect(validate(t.make()), t.make().name).toEqual([]); });
  it("canFollow and produces reflect real behaviour", () => {
    expect(produces(registry.get("pdf-metadata")!, { strip: false })).toBe("text");
    expect(produces(registry.get("pdf-metadata")!, { strip: true })).toBe("files");
    expect(canFollow(newStep("image-resizer"), registry.get("image-compressor")!)).toBe(true);
    expect(canFollow(newStep("image-resizer"), registry.get("json-formatter")!)).toBe(false);
  });
});

describe("step defaults", () => {
  it("template steps carry every option of their tool, not just the ones they set", () => {
    for (const t of TEMPLATES) for (const s of t.make().steps) for (const f of registry.get(s.tool)!.options) expect(s.options, `${s.tool}.${f.key}`).toHaveProperty(f.key);
    expect(newStep("image-resizer", { width: 1600 }).options).toMatchObject({ width: 1600, percent: 50, mode: "fit" });
  });
});

describe("running", () => {
  it("chains text steps and reports states in order", async () => {
    const states: string[] = [];
    const w = wf(newStep("json-formatter", { mode: "minify", indent: "2", sort: true }), newStep("base64", { mode: "encode", urlsafe: false }));
    const r = await runWorkflow(w, { text: '{ "b": 1, "a": 2 }' }, { runStep: direct as never, onState: (i, s) => states.push(`${i}:${s}`) });
    expect(r.ok).toBe(true);
    expect(atob(r.output!.text!)).toBe('{"a":2,"b":1}');
    expect(states).toEqual(["0:running", "0:done", "1:running", "1:done"]);
  });
  it("chains files: merge two PDFs, then strip metadata, valid 3-page PDF out", async () => {
    const w = wf(newStep("pdf-merge"), newStep("pdf-metadata", { strip: true }));
    const r = await runWorkflow(w, { files: [await pdfFile(1, "a.pdf"), await pdfFile(2, "b.pdf")] }, { runStep: direct as never });
    expect(r.ok).toBe(true);
    expect((await PDFDocument.load(r.output!.files![0]!.bytes)).getPageCount()).toBe(3);
  });
  it("rename then zip produces a zip with the renamed files", async () => {
    const enc = (s: string): FileInput => ({ name: `${s}.txt`, type: "text/plain", size: 1, bytes: new TextEncoder().encode(s) });
    const w = TEMPLATES[3]!.make();
    const r = await runWorkflow(w, { files: [enc("a"), enc("b")] }, { runStep: direct as never });
    expect(r.ok).toBe(true);
    expect(r.output!.files![0]!.name).toBe("archive.zip");
  });
  it("stops at the failing step, names it, marks later steps skipped", async () => {
    const states: Record<number, StepState> = {};
    const w = wf(newStep("json-formatter"), newStep("yaml-json"), newStep("base64"));
    const r = await runWorkflow(w, { text: "{broken" }, { runStep: direct as never, onState: (i, s) => (states[i] = s) });
    expect(r).toMatchObject({ ok: false, failedAt: 0 });
    expect(r.error).toMatch(/Step 1 \(JSON Formatter\): That is not valid JSON\. Line 1/);
    expect(states).toEqual({ 0: "error", 1: "skipped", 2: "skipped" });
  });
  it("needs input for step one", async () => {
    const r = await runWorkflow(wf(newStep("json-formatter")), { text: "  " }, { runStep: direct as never });
    expect(r.error).toMatch(/Add some input/);
  });
  it("can be cancelled between steps", async () => {
    const ac = new AbortController();
    const w = wf(newStep("base64", { mode: "encode", urlsafe: false }), newStep("base64", { mode: "encode", urlsafe: false }), newStep("base64", { mode: "encode", urlsafe: false }));
    const r = await runWorkflow(w, { text: "x" }, { signal: ac.signal, runStep: async (...a) => { const o = await (direct as never as (...x: unknown[]) => Promise<never>)(...a); ac.abort(); return o; } });
    expect(r).toMatchObject({ ok: false, error: "Cancelled", failedAt: 1 });
  });
  it("a step that throws AbortError is reported as cancelled, not failed", async () => {
    const r = await runWorkflow(wf(newStep("base64")), { text: "x" }, { runStep: async () => { throw Object.assign(new Error("x"), { name: "AbortError" }); } });
    expect(r.error).toBe("Cancelled");
  });
  it("repeated execution gives the same result", async () => {
    const w = wf(newStep("slug-generator", { sep: "-" }));
    const a = await runWorkflow(w, { text: "Hello World" }, { runStep: direct as never }), b = await runWorkflow(w, { text: "Hello World" }, { runStep: direct as never });
    expect(a.output!.text).toBe(b.output!.text);
  });
});

describe("import / export / share", () => {
  const w = TEMPLATES[2]!.make();
  it("round-trips", () => {
    const back = importWorkflow(exportWorkflow(w));
    expect(back.name).toBe(w.name);
    expect(back.steps.map((s) => [s.tool, s.options])).toEqual(w.steps.map((s) => [s.tool, s.options]));
    expect(fromShareToken(toShareToken(w)).steps).toHaveLength(2);
  });
  it("rejects hostile or malformed input", () => {
    const bad = (s: string) => expect(() => importWorkflow(s)).toThrow(ToolError);
    bad("not json"); bad("{}"); bad('{"format":"gizmobit-workflow","version":2,"steps":[{"tool":"base64"}]}');
    bad('{"format":"gizmobit-workflow","version":1,"steps":[]}');
    bad('{"format":"gizmobit-workflow","version":1,"steps":[{"tool":"rm-rf"}]}');
    bad('{"format":"gizmobit-workflow","version":1,"steps":[{"tool":"pdf-merge"},{"tool":"json-formatter"}]}');
    bad("x".repeat(200_000));
    expect(() => fromShareToken("%%%")).toThrow(ToolError);
  });
  it("re-types option values against the tool schema and strips unknown keys", () => {
    const j = JSON.stringify({ format: "gizmobit-workflow", version: 1, name: "n".repeat(500), evil: "<script>", steps: [{ tool: "image-compressor", options: { quality: 99999, format: "image/evil", maxWidth: "wide", __proto__: { x: 1 }, extra: 1 } }] });
    const r = importWorkflow(j);
    expect(r.name).toHaveLength(80);
    expect(r.steps[0]!.options).toEqual({ quality: 100, format: "keep", maxWidth: 0 });
  });
  it("exports as flick-workflow and still imports files exported before the rename", () => {
    expect(JSON.parse(exportWorkflow({ name: "n", steps: [newStep("base64")] } as Workflow)).format).toBe("flick-workflow");
    const old = importWorkflow(JSON.stringify({ format: "gizmobit-workflow", version: 1, name: "Old", steps: [{ tool: "base64", options: { mode: "encode" } }] }));
    expect(old.name).toBe("Old"); expect(old.steps).toHaveLength(1);
  });
});
