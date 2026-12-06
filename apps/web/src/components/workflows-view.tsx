"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FileInput, ToolOutput } from "@gizmobit/core";
import { searchPopular } from "@/lib/popular";
import { TEMPLATES, canFollow, exportWorkflow, fromShareToken, importWorkflow, newStep, runWorkflow, takesFiles, takesText, toShareToken, validate, type StepState, type Workflow } from "@gizmobit/workflows";
import { PixelIcon, Progress, Sprite } from "./pixel";
import { DropZone } from "./dropzone";
import { Field, Result } from "./tool-view";
import { useApp } from "./app";
import { getTool, tools, toolIcon } from "@/lib/catalog";
import { createStore } from "@/lib/store";
import { readFiles } from "@/lib/files";
import { isCancel, runTool, type Run } from "@/lib/runner";
import { platform } from "@/lib/platform";
import { formatBytes } from "@/lib/format";

const savedStore = createStore<Workflow[]>("gb:workflows:v1", []);
const uid = () => Math.random().toString(36).slice(2, 10);

export function WorkflowsView() {
  const { toast } = useApp();
  const saved = savedStore.use();
  const [cur, setCur] = useState<Workflow | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    const openFromUrl = () => {
      const q = new URLSearchParams(location.search).get("add");
      if (q && getTool(q)) { setCur({ id: uid(), name: "New workflow", steps: [newStep(q)] }); history.replaceState(null, "", "/workflows/"); return; }
      const m = location.hash.match(/^#w=([\w-]+)$/);
      if (location.hash.startsWith("#w=") && !m) { toast("That share link is damaged."); history.replaceState(null, "", "/workflows/"); return; }
      if (m) { try { setCur(fromShareToken(m[1]!)); toast("Workflow opened from a link. Nothing runs until you press Run."); } catch (e) { toast((e as Error).message); } history.replaceState(null, "", "/workflows/"); }
    };
    openFromUrl();
    window.addEventListener("hashchange", openFromUrl);
    return () => window.removeEventListener("hashchange", openFromUrl);
  }, [toast]);

  const save = (w: Workflow) => { const l = savedStore.get(); savedStore.set(l.some((x) => x.id === w.id) ? l.map((x) => (x.id === w.id ? w : x)) : [w, ...l]); toast("Saved"); };
  const remove = (id: string) => savedStore.set(savedStore.get().filter((x) => x.id !== id));
  const dup = (w: Workflow) => { const c = { ...w, id: uid(), name: `${w.name} copy`, steps: w.steps.map((s) => ({ ...s, id: uid(), options: { ...s.options } })) }; savedStore.set([c, ...savedStore.get()]); toast("Duplicated"); };

  if (cur) return <Builder key={cur.id} initial={cur} isSaved={saved.some((s) => s.id === cur.id)} onBack={() => setCur(null)} onSave={save} onDuplicate={dup} />;
  return (
    <div className="page stack gap-5">
      <header className="stack gap-2"><h1 className="page-title">Workflows</h1><p className="muted">Chain tools so a whole routine runs in one go. Everything still runs on this device.</p></header>
      <div className="row-flex gap-2 wrap">
        <button className="btn btn-primary" onClick={() => setCur({ id: uid(), name: "New workflow", steps: [] })}><PixelIcon name="plus" size={18} />New workflow</button>
        <button className="btn btn-secondary" onClick={() => setImporting(true)}><PixelIcon name="upload" size={18} />Import</button>
      </div>
      <section className="stack gap-3"><h2 className="section-title">Your workflows</h2>
        {saved.length === 0 ? <div className="empty" style={{ padding: "var(--s-6) var(--s-4)" }}><Sprite size={64} /><h3>No saved workflows yet</h3><p>Start from a template below, or build one from scratch.</p></div>
          : <div className="list">{saved.map((w) => (
            <div key={w.id} className="tool-row"><button className="row-flex gap-4 grow" style={{ textAlign: "left" }} onClick={() => setCur(w)}><span className="ico" data-cat="developer"><PixelIcon name="flow" /></span><div className="grow"><h3>{w.name}</h3><p>{w.steps.map((s) => getTool(s.tool)?.name ?? s.tool).join("  →  ")}</p></div></button>
              <button className="icon-btn" aria-label={`Duplicate ${w.name}`} onClick={() => dup(w)}><PixelIcon name="copy" /></button>
              <button className="icon-btn" aria-label={`Delete ${w.name}`} onClick={() => { if (confirm(`Delete “${w.name}”?`)) remove(w.id); }}><PixelIcon name="trash" /></button></div>))}</div>}
      </section>
      <section className="stack gap-3"><h2 className="section-title">Templates</h2>
        <div className="list">{TEMPLATES.map((t) => { const w = t.make(); return (
          <button key={w.id} className="tool-row" style={{ textAlign: "left" }} onClick={() => setCur({ ...w, id: uid() })}><span className="ico" data-cat="developer"><PixelIcon name="flow" /></span><div className="grow"><h3>{w.name}</h3><p>{t.blurb}</p></div><PixelIcon name="chevron" size={24} /></button>); })}</div>
      </section>
      {importing && <ImportDialog onClose={() => setImporting(false)} onImport={(w) => { setImporting(false); setCur(w); }} />}
    </div>
  );
}

function ImportDialog({ onClose, onImport }: { onClose: () => void; onImport: (w: Workflow) => void }) {
  const [txt, setTxt] = useState(""), [err, setErr] = useState<string | null>(null);
  const go = (s: string) => { try { onImport(importWorkflow(s)); } catch (e) { setErr((e as Error).message); } };
  return (
    <div className="scrim" style={{ alignItems: "center", paddingTop: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog stack gap-4" role="dialog" aria-modal="true" aria-label="Import a workflow">
        <h2 className="section-title">Import a workflow</h2>
        <textarea className="textarea" style={{ minHeight: 140 }} placeholder="Paste a workflow file’s contents" value={txt} onChange={(e) => { setTxt(e.target.value); setErr(null); }} aria-label="Workflow JSON" />
        {err && <div className="notice err" role="alert"><PixelIcon name="alert" /><span>{err}</span></div>}
        <div className="row-flex gap-2 between wrap">
          <label className="btn btn-ghost" style={{ cursor: "pointer" }}>Open a file<input type="file" hidden accept=".json,application/json" onChange={async (e) => { const f = e.target.files?.[0]; if (f) go(await f.text()); e.target.value = ""; }} /></label>
          <div className="row-flex gap-2"><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!txt.trim()} onClick={() => go(txt)}>Import</button></div>
        </div>
      </div>
    </div>
  );
}

function Builder({ initial, isSaved, onBack, onSave, onDuplicate }: { initial: Workflow; isSaved: boolean; onBack: () => void; onSave: (w: Workflow) => void; onDuplicate: (w: Workflow) => void }) {
  const { toast } = useApp();
  const [w, setW] = useState(initial);
  const [open, setOpen] = useState<string | null>(null), [picker, setPicker] = useState(false);
  const [text, setText] = useState(""), [files, setFiles] = useState<FileInput[]>([]);
  const [states, setStates] = useState<Record<number, { s: StepState; p?: number; m?: string; e?: string; o?: ToolOutput }>>({});
  const [running, setRunning] = useState(false), [result, setResult] = useState<ToolOutput | null>(null), [error, setError] = useState<string | null>(null);
  const ac = useRef<AbortController | null>(null), cur = useRef<Run | null>(null);
  useEffect(() => () => { ac.current?.abort(); cur.current?.cancel(); }, []);

  const first = w.steps[0] ? getTool(w.steps[0].tool) : undefined;
  const problems = useMemo(() => (w.steps.length ? validate(w) : []), [w]);
  const edit = (fn: (s: Workflow["steps"]) => Workflow["steps"]) => { setW((x) => ({ ...x, steps: fn(x.steps) })); setStates({}); setResult(null); setError(null); };
  const move = (i: number, d: -1 | 1) => edit((s) => { const a = [...s], j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j]!, a[i]!]; return a; });
  const canRun = !running && w.steps.length > 0 && problems.length === 0 && (!first || (takesText(first) && text.trim() !== "") || (takesFiles(first) && files.length > 0) || (!takesText(first) && !takesFiles(first)));

  const run = useCallback(async () => {
    ac.current = new AbortController(); setRunning(true); setResult(null); setError(null); setStates({});
    const r = await runWorkflow(w, { text: first && takesText(first) ? text : undefined, files: first && takesFiles(first) ? files : undefined }, {
      signal: ac.current.signal,
      runStep: (tool, input, options, onProgress) => { cur.current = runTool(tool, input, options, onProgress); return cur.current.promise; },
      onState: (i, s, info) => setStates((st) => ({ ...st, [i]: { s, p: info?.progress, m: info?.message, e: info?.error, o: info?.output } })),
    });
    setRunning(false);
    if (r.ok) setResult(r.output!); else if (r.error !== "Cancelled") setError(r.error ?? "The workflow stopped.");
  }, [w, text, files, first]);
  const cancel = () => { ac.current?.abort(); cur.current?.cancel(); };

  const exportIt = async () => { await platform.saveFile(`${w.name.replace(/[^\w-]+/g, "-").toLowerCase() || "workflow"}.gizmobit-workflow.json`, "application/json", new TextEncoder().encode(exportWorkflow(w))); };
  const share = async () => { const url = `${location.origin}/workflows/#w=${toShareToken(w)}`; await platform.copyText(url); toast("Link copied. It carries the steps, never your files."); };

  return (
    <div className="page stack gap-5">
      <div><button className="btn btn-ghost btn-sm" onClick={onBack}><PixelIcon name="chevron" size={18} className="flip" />Back</button></div>
      <header className="row-flex gap-3 wrap"><input className="input page-title grow" style={{ fontSize: 24, height: 52, fontWeight: 500, background: "transparent", boxShadow: "none", paddingLeft: 0, flex: "1 1 280px" }} value={w.name} onChange={(e) => setW({ ...w, name: e.target.value.slice(0, 80) })} aria-label="Workflow name" />
        <div className="row-flex gap-2 wrap">
          <button className="btn btn-secondary btn-sm" disabled={!w.steps.length || problems.length > 0} onClick={() => onSave(w)}>{isSaved ? "Save changes" : "Save"}</button>
          {isSaved && <button className="btn btn-ghost btn-sm" onClick={() => onDuplicate(w)}>Duplicate</button>}
          <button className="btn btn-ghost btn-sm" disabled={!w.steps.length || problems.length > 0} onClick={exportIt}>Export</button>
          <button className="btn btn-ghost btn-sm" disabled={!w.steps.length || problems.length > 0} onClick={share}>Copy link</button>
        </div></header>

      <section className="stack" aria-label="Steps">
        {w.steps.length === 0 && <div className="empty" style={{ padding: "var(--s-6) var(--s-4)" }}><Sprite size={64} /><h3>No steps yet</h3><p>Add the first tool. Later steps can only be tools that accept what the step before produces.</p></div>}
        <div className="steps">
          {w.steps.map((s, i) => { const t = getTool(s.tool)!, st = states[i], exp = open === s.id; return (
            <div key={s.id}>
              <div className="step" data-state={st?.s ?? "pending"}>
                <span className="n">{st?.s === "done" ? <PixelIcon name="check" size={18} /> : i + 1}</span>
                <div className="row-flex gap-2" style={{ minHeight: 28 }}><PixelIcon name={toolIcon(t)} /><strong>{t.name}</strong></div>
                <div className="row-flex">
                  <button className="icon-btn" aria-label={`Move ${t.name} up`} disabled={i === 0 || running} onClick={() => move(i, -1)}><PixelIcon name="arrowUp" /></button>
                  <button className="icon-btn" aria-label={`Move ${t.name} down`} disabled={i === w.steps.length - 1 || running} onClick={() => move(i, 1)}><PixelIcon name="arrowDown" /></button>
                  <button className="icon-btn" aria-label={`Remove ${t.name}`} disabled={running} onClick={() => edit((all) => all.filter((x) => x.id !== s.id))}><PixelIcon name="trash" /></button>
                </div>
                <div className="stack gap-3" style={{ gridColumn: "2 / -1", minWidth: 0 }}>
                  {st?.s === "running" && <Progress value={st.p ?? 0} />}
                  {st?.s === "running" && st.m && <span className="faint" style={{ fontSize: "var(--t-xs)" }}>{st.m}</span>}
                  {st?.s === "error" && <span style={{ color: "var(--danger)", fontSize: "var(--t-sm)" }}>{st.e}</span>}
                  {st?.s === "done" && st.o?.meta && <div className="meta">{Object.entries(st.o.meta).filter(([k]) => k !== "swatches").slice(0, 4).map(([k, v]) => <span className="chip num" key={k}>{k}: {String(v)}</span>)}</div>}
                  {st?.s === "skipped" && <span className="faint" style={{ fontSize: "var(--t-xs)" }}>Skipped</span>}
                  {t.options.length > 0 && <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start", marginLeft: -12 }} aria-expanded={exp} onClick={() => setOpen(exp ? null : s.id)}>{exp ? "Hide options" : "Options"}</button>}
                  {exp && <div className="options">{t.options.map((f) => <Field key={f.key} f={f} v={s.options[f.key]!} set={(v) => edit((all) => all.map((x) => (x.id === s.id ? { ...x, options: { ...x.options, [f.key]: v } } : x)))} />)}</div>}
                </div>
              </div>
              {i < w.steps.length - 1 && <div className="step-link" aria-hidden />}
            </div>); })}
        </div>
        <div><button className="btn btn-secondary" style={{ marginTop: "var(--s-3)" }} disabled={running} onClick={() => setPicker(true)}><PixelIcon name="plus" size={18} />Add step</button></div>
      </section>

      {problems.length > 0 && <div className="notice err" role="alert"><PixelIcon name="alert" /><div>{problems.map((p) => <div key={p}>{p}</div>)}</div></div>}

      {first && (takesText(first) || takesFiles(first)) && (
        <section className="card stack gap-3" aria-label="Starting input"><span className="label">Starting input for “{first.name}”</span>
          {takesText(first) && <textarea className="textarea" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type or paste here" aria-label="Workflow input text" />}
          {takesFiles(first) && !takesText(first) && <DropZone compact multiple={(first.accepts.max ?? 1) > 1} title="Drop files." hint="They go into step 1." onFiles={async (f) => { const r = await readFiles(f); setFiles((c) => [...c, ...r.files].slice(0, first.accepts.max ?? 50)); setResult(null); }} />}
          {files.length > 0 && <div className="stack gap-2">{files.map((f, i) => <div className="filerow" key={i}><PixelIcon name="file" /><span className="nm">{f.name}</span><span className="sz">{formatBytes(f.size)}</span><button className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><PixelIcon name="x" /></button></div>)}</div>}
        </section>
      )}

      <div className="row-flex gap-3 wrap">
        {running ? <button className="btn btn-secondary" onClick={cancel}><PixelIcon name="x" size={18} />Cancel</button>
          : <button className="btn btn-primary" disabled={!canRun} title={!canRun ? "Add steps and starting input first" : undefined} onClick={run}><PixelIcon name="play" size={18} />Run workflow</button>}
        {running && <Sprite state="working" size={36} />}
      </div>
      {error && <div className="notice err" role="alert"><PixelIcon name="alert" /><div><div style={{ fontWeight: 500 }}>The workflow stopped</div><pre>{error}</pre></div></div>}
      {result && <Result toolId="workflow" inputs={[]} out={result} canUse={false} onUse={() => {}} />}
      {picker && <StepPicker last={w.steps.at(-1)} onClose={() => setPicker(false)} onPick={(id) => { edit((s) => [...s, newStep(id)]); setPicker(false); }} />}
    </div>
  );
}

function StepPicker({ last, onClose, onPick }: { last?: Workflow["steps"][number]; onClose: () => void; onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const pool = useMemo(() => tools.filter((t) => (last ? canFollow(last, t) : takesText(t) || takesFiles(t))), [last]);
  const list = q.trim() ? searchPopular(pool, q, 40) : pool;
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Add a step">
        <div className="palette-input"><PixelIcon name="search" size={24} /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={last ? `Tools that can follow ${getTool(last.tool)?.name}` : "Pick the first tool"} aria-label="Search steps" /></div>
        <div className="palette-list">
          {list.length === 0 && <div className="palette-empty">Nothing matches.</div>}
          {list.map((t) => <button key={t.id} className="palette-item" onClick={() => onPick(t.id)}><PixelIcon name={toolIcon(t)} /><span>{t.name}</span><span className="desc">{t.description.slice(0, 44)}</span></button>)}
        </div>
      </div>
    </div>
  );
}
