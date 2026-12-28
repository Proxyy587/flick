"use client";
import { useId, useState } from "react";
import type { Options, OptionField, OutputFile, ToolOutput } from "@flick/core";
import { PixelIcon } from "./pixel";
import { Thumb, ResultPreview, type PFile } from "./preview";
import { useApp } from "./app";
import { ToolPage } from "./tool/page";
import { getTool } from "@/lib/catalog";
import { downloadOutput, downloadZip } from "@/lib/files";
import { formatBytes } from "@/lib/format";

export interface ToolViewProps { id: string; preset?: Options; heading?: string; blurb?: string }
/** Every tool that does not have its own editor is described in packages/tools/src/ui, and a test checks that none is missing. */
export function ToolView(p: ToolViewProps) { return <ToolPage key={p.id} tool={getTool(p.id)!} preset={p.preset} heading={p.heading} blurb={p.blurb} />; }

export function Field({ f, v, set }: { f: OptionField; v: string | number | boolean; set: (v: string | number | boolean) => void }) {
  const id = `opt-${f.key}`;
  // Clicking the label clicks the button natively; a second onClick on it would toggle straight back.
  if (f.kind === "boolean") return <div className="checkrow wide"><button id={id} type="button" role="switch" aria-checked={v === true} className="switch" onClick={() => set(!(v === true))} /><label htmlFor={id}>{f.label}</label></div>;
  return (
    <div className={`field ${f.kind === "textarea" ? "wide" : ""}`}>
      <label htmlFor={id}>{f.label}</label>
      {f.kind === "textarea" ? <textarea id={id} className="textarea opt-area" value={String(v)} placeholder={f.placeholder} onChange={(e) => set(e.target.value)} spellCheck={false} />
        : f.kind === "select" ? <select id={id} className="select" value={String(v)} onChange={(e) => set(e.target.value)}>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        : f.kind === "number" ? <input id={id} className="input num" type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step} value={Number.isFinite(v as number) ? String(v) : ""} onChange={(e) => set(e.target.value === "" ? NaN : Number(e.target.value))} />
        : f.key === "password" || f.key === "secret" ? <SecretInput id={id} value={String(v)} placeholder={"placeholder" in f ? f.placeholder : undefined} set={set} />
        : <input id={id} className="input" type="text" value={String(v)} placeholder={"placeholder" in f ? f.placeholder : undefined} onChange={(e) => set(e.target.value)} autoComplete="off" spellCheck={false} />}
    </div>
  );
}

export function Result({ out, onUse, canUse, toolId, inputs, announce = true }: { out: ToolOutput; onUse: (t: string) => void; canUse: boolean; toolId: string; inputs: PFile[]; announce?: boolean }) {
  const { toast } = useApp(), rowId = useId();
  const files = out.files ?? [];
  const meta = Object.entries(out.meta ?? {}).filter(([k]) => k !== "swatches");
  const save = async (f: OutputFile) => { try { await downloadOutput(f); } catch (e) { toast(`Could not save: ${(e as Error).message}`); } };
  return (
    <section className="card result stack gap-4" aria-label="Result" aria-live={announce ? "polite" : undefined}>
      <div className="row-flex between wrap gap-3"><h2 className="section-title">Result</h2>
        {out.text && canUse && <button className="btn btn-ghost btn-sm" onClick={() => onUse(out.text!)}>Use as input</button>}
      </div>
      {meta.length > 0 && <div className="meta">{meta.map(([k, v]) => <span className="chip num" key={k}>{k}: {String(v)}</span>)}</div>}
      <ResultPreview toolId={toolId} out={out} inputs={inputs} />
      {files.length > 0 && (
        <div className="stack gap-2">
          {files.map((f, i) => (
            <div className="filerow chip-in" key={`${f.name}-${i}`}>
              <Thumb file={f} />
              <span className="nm" id={`${rowId}-${i}`} title={f.name}>{f.name}</span><span className="sz">{formatBytes(f.bytes.length)}</span>
              <button className="btn btn-primary btn-sm" aria-describedby={`${rowId}-${i}`} onClick={() => save(f)}><PixelIcon name="download" size={18} />Save</button>
            </div>
          ))}
          {files.length > 1 && <button className="btn btn-secondary" onClick={() => downloadZip(files).catch((e) => toast(`Could not save: ${e.message}`))}><PixelIcon name="download" size={18} />Save all as ZIP</button>}
        </div>
      )}
    </section>
  );
}
/** A password or secret: hidden as you type, with a button to check it. */
function SecretInput({ id, value, placeholder, set }: { id: string; value: string; placeholder?: string; set: (v: string) => void }) {
  const [show, setShow] = useState(false);
  return (
    <div className="secret-field">
      <input id={id} className="input" type={show ? "text" : "password"} value={value} placeholder={placeholder} onChange={(e) => set(e.target.value)} autoComplete="off" spellCheck={false} />
      <button type="button" className="btn btn-ghost btn-sm" aria-pressed={show} aria-controls={id} onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
    </div>
  );
}

