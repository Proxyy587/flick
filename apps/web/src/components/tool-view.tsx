"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FileInput, Options, OptionField, OutputFile, ToolDefinition, ToolOutput } from "@flick/core";
import { PixelIcon, Progress, Sprite } from "./pixel";
import { DropZone } from "./dropzone";
import { UploadCard, useProgress } from "./dither";
import { Thumb, Preview, ResultPreview, type PFile } from "./preview";
import { useApp } from "./app";
import { getTool, isLive, toolIcon, toolsIn, CATEGORY_META } from "@/lib/catalog";
import { downloadOutput, downloadZip, readFiles, takePending } from "@/lib/files";
import { isCancel, runTool, type Run } from "@/lib/runner";
import { RAN_EVENT } from "@/lib/support";
import { favoritesStore, pushRecent, toggleFavorite } from "@/lib/store";
import { platform } from "@/lib/platform";
import { formatBytes } from "@/lib/format";

const defaults = (t: ToolDefinition): Options => Object.fromEntries(t.options.map((f) => [f.key, f.default]));
const textual = (n: string, ty: string) => ty.startsWith("text/") || /json|csv|xml|yaml/.test(ty) || /\.(txt|md|json|csv|tsv|yml|yaml|xml|html|css|js|ts|log|svg)$/i.test(n);

export function ToolView({ id, preset, heading, blurb }: { id: string; preset?: Options; heading?: string; blurb?: string }) {
  const tool = getTool(id)!;
  const { toast } = useApp();
  const favs = favoritesStore.use();
  const [text, setText] = useState(""), [files, setFiles] = useState<FileInput[]>([]), [opts, setOpts] = useState<Options>(() => ({ ...defaults(tool), ...preset }));
  const [out, setOut] = useState<ToolOutput | null>(null), [err, setErr] = useState<string | null>(null);
  const [running, setRunning] = useState(false), [prog, setProg] = useState(0), [progMsg, setProgMsg] = useState("");
  const run = useRef<Run | null>(null), seq = useRef(0), outRef = useRef<HTMLDivElement>(null);
  const [pageOver, setPageOver] = useState(false), [dragIdx, setDragIdx] = useState<number | null>(null), [overIdx, setOverIdx] = useState<number | null>(null);
  const takesText = tool.accepts.text === true, takesFiles = (tool.accepts.mime?.length ?? 0) > 0;
  const needsInput = takesText || takesFiles;
  const live = isLive(tool);
  const shown = useProgress(running && !live, prog);
  const one = files.length === 1 ? files[0]! : null;
  const reorder = files.length > 1 && (tool.accepts.max ?? 1) > 1;
  const srcBlob = useMemo(() => (one && one.bytes.length > 0 && /^image\/(png|jpeg|gif|webp|bmp|svg\+xml|avif)$/.test(one.type) ? new Blob([one.bytes as BlobPart], { type: one.type }) : null), [one]);
  const showCard = !!one && !live && (running || (!!out && !err));

  const execute = useCallback(async (t: string, f: FileInput[], o: Options) => {
    run.current?.cancel();
    const mine = ++seq.current;
    setRunning(true); setErr(null); setProg(0); setProgMsg("");
    const r = runTool(tool.id, { text: takesText ? t : undefined, files: takesFiles ? f : undefined }, o, (p, m) => { setProg(p); setProgMsg(m ?? ""); });
    run.current = r;
    try { const res = await r.promise; if (mine === seq.current) { setOut(res); setRunning(false); window.dispatchEvent(new Event(RAN_EVENT)); } }
    catch (e) { if (isCancel(e)) { if (mine === seq.current) setRunning(false); return; } if (mine === seq.current) { setErr((e as Error).message); setOut(null); setRunning(false); } }
  }, [tool.id, takesText, takesFiles]);

  const addFiles = useCallback(async (list: File[], replace = false) => {
    const { files: fs, rejected } = await readFiles(list, tool);
    if (rejected.length) setErr(rejected.join(". ") + ".");
    if (!fs.length) return;
    const first = list[0]!;
    if (takesText && !takesFiles || (takesText && textual(first.name, first.type) && !(tool.accepts.mime ?? []).some((m) => m !== "application/json" && m !== "text/csv" && m !== "text/plain"))) {
      setText(fs[0]!.blob ? await fs[0]!.blob.slice(0, 5_000_000).text() : new TextDecoder().decode(fs[0]!.bytes.slice(0, 5_000_000))); return;
    }
    setFiles((cur) => (replace || tool.accepts.max === 1 ? fs.slice(0, 1) : [...cur, ...fs].slice(0, tool.accepts.max ?? 50)));
    setOut(null);
  }, [takesText, takesFiles, tool, tool.accepts.max, tool.accepts.mime]);

  // On narrow screens the result sits below the input: bring it into view when it arrives.
  useEffect(() => {
    if ((!out && !err) || window.matchMedia("(min-width: 1100px)").matches) return;
    outRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }, [out, err]);

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= files.length) return;
    setFiles((cur) => { const n = [...cur]; const [m] = n.splice(from, 1); n.splice(to, 0, m!); return n; });
    setOut(null);
  };

  // Drop a file anywhere on the page, not only on the card. Elements that handle the drop themselves call preventDefault first.
  const addRef = useRef(addFiles); addRef.current = addFiles;
  useEffect(() => {
    if (!takesFiles && !takesText) return;
    const ext = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    let depth = 0;
    const enter = (e: DragEvent) => { if (!ext(e)) return; depth++; setPageOver(true); };
    const leave = (e: DragEvent) => { if (!ext(e)) return; depth = Math.max(0, depth - 1); if (!depth) setPageOver(false); };
    const over = (e: DragEvent) => { if (ext(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => { depth = 0; setPageOver(false); if (e.defaultPrevented || !ext(e)) return; e.preventDefault(); const f = [...(e.dataTransfer?.files ?? [])]; if (f.length) addRef.current(f); };
    window.addEventListener("dragenter", enter); window.addEventListener("dragleave", leave); window.addEventListener("dragover", over); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragenter", enter); window.removeEventListener("dragleave", leave); window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); };
  }, [takesFiles, takesText]);

  useEffect(() => { pushRecent(tool.id); }, [tool.id]);
  useEffect(() => {
    const p = takePending();
    if (p.length) {
      const f = p[0]!;
      if (takesText && textual(f.name, f.type) && !(tool.accepts.mime ?? []).some((m) => m === "image/png" || m === "application/pdf")) setText(new TextDecoder().decode(f.bytes.slice(0, 5_000_000)));
      else setFiles(p.slice(0, tool.accepts.max ?? 50));
    }
    return () => run.current?.cancel();
  }, [tool, takesText]);

  // live tools re-run as you type; others wait for the button
  useEffect(() => {
    if (!live || !text.trim()) { if (live && !text.trim()) { setOut(null); setErr(null); } return; }
    const h = setTimeout(() => execute(text, files, opts), 220);
    return () => clearTimeout(h);
  }, [live, text, opts, files, execute]);

  const canRun = !needsInput || (takesText && text.trim() !== "") || (takesFiles && files.length > 0);
  const trigger = () => { if (canRun && !running) execute(text, files, opts); };
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); trigger(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });

  const setOpt = (k: string, v: string | number | boolean) => setOpts((o) => ({ ...o, [k]: v }));
  const example = tool.example;
  const tryExample = async () => {
    if (!example) return;
    setErr(null); setOut(null);
    if (example.options) setOpts((o) => ({ ...o, ...example.options }));
    if (example.text !== undefined && takesText) setText(example.text);
    if (example.file && takesFiles) { const { exampleFile } = await import("@flick/tools/src/example-files"); setFiles((await Promise.all([example.file].flat().map(exampleFile))).slice(0, tool.accepts.max ?? 50)); }
  };
  const isFav = favs.includes(tool.id);
  const related = useMemo(() => toolsIn(tool.category).filter((t) => t.id !== tool.id).slice(0, 5), [tool]);
  const mimes = (tool.accepts.mime ?? []).map((m) => m.split("/")[1]?.toUpperCase()).filter(Boolean).join(", ");

  return (
    <div className="page tool-page stack gap-5">
      {pageOver && <div className="page-drop" role="status" aria-live="polite"><div><PixelIcon name="upload" size={28} /><strong>Drop to add to {tool.name}</strong></div></div>}
      <nav aria-label="Breadcrumb" className="faint" style={{ fontSize: "var(--t-sm)" }}><Link href={`/c/${tool.category}/`}>{CATEGORY_META[tool.category].name}</Link> / {tool.name}</nav>
      <header className="tool-head">
        <div className="ico" data-cat={tool.category}><PixelIcon name={toolIcon(tool)} size={24} /></div>
        <div className="grow stack gap-2">
          <h1 className="page-title">{heading ?? tool.name}</h1>
          <p className="muted">{blurb ?? tool.description}</p>
          <div className="row-flex gap-2 wrap">
            <span className={`badge ${tool.processing === "network" ? "net" : ""}`}><i />{tool.processing === "local" ? "Runs on this device" : "Uses the network"}</span>
            {mimes && <span className="badge">{mimes}</span>}
          </div>
        </div>
        <button className="icon-btn" aria-pressed={isFav} aria-label={isFav ? "Remove from favorites" : "Add to favorites"} onClick={() => { toggleFavorite(tool.id); toast(isFav ? "Removed from favorites" : "Added to favorites"); }}><PixelIcon name="star" size={24} /></button>
      </header>

      <div className="tool-split" data-has-result={!!out && !err}>
      <div className="tool-in stack gap-5">
      {takesText && (
        <section className="card stack gap-3" aria-label="Input">
          <div className="row-flex between"><span className="label">Input</span>
            <div className="row-flex gap-2">
              {takesFiles && <span className="faint" style={{ fontSize: "var(--t-xs)" }}>or drop a file below</span>}
              <label className="btn btn-ghost btn-sm" style={{ cursor: "pointer" }}>Open file<input type="file" hidden onChange={async (e) => { const f = [...(e.target.files ?? [])]; if (f.length) await addFiles(f); e.target.value = ""; }} /></label>
              {text && <button className="btn btn-ghost btn-sm" onClick={() => { setText(""); setOut(null); }}>Clear</button>}
            </div>
          </div>
          <textarea className="textarea" value={text} onChange={(e) => setText(e.target.value)} placeholder={tool.id === "text-diff" ? "First text\n===\nSecond text" : "Type or paste here, or open a file"} spellCheck={false} aria-label="Input text"
            onDrop={(e) => { e.preventDefault(); const f = [...e.dataTransfer.files]; if (f.length) addFiles(f); }} />
        </section>
      )}

      {takesFiles && (!takesText || files.length > 0) && (
        <section className="stack gap-3" aria-label="Files">
          {(files.length === 0 || (tool.accepts.max ?? 1) > 1) && !takesText && <DropZone compact multiple={(tool.accepts.max ?? 1) > 1} title={files.length ? "Add more." : "Drop a file."} hint={mimes ? `${mimes}${(tool.accepts.max ?? 1) > 1 ? ` · up to ${tool.accepts.max} files` : ""}` : "Any file"} onFiles={(f) => addFiles(f)} />}
          {one && showCard && <UploadCard name={one.name} size={one.size} source={srcBlob} progress={shown} done={!running} verb={progMsg || "Processing"} doneLabel="Done" resultSize={out?.files?.[0]?.bytes.length ?? (out?.text ? out.text.length : undefined)} />}
          {one && !showCard && one.bytes.length > 0 && <Preview file={one} />}
          {files.length > 0 && (
            <div className="stack gap-2 chips">
              {files.map((f, i) => (
                <div className={`filerow chip-in ${reorder ? "sortable" : ""}`} key={`${f.name}-${i}`} data-dragging={dragIdx === i} data-over={overIdx === i && dragIdx !== null && dragIdx !== i}
                  draggable={reorder} onDragStart={(e) => { setDragIdx(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/x-flick-row", String(i)); }}
                  onDragOver={(e) => { if (dragIdx === null) return; e.preventDefault(); e.stopPropagation(); setOverIdx(i); }}
                  onDrop={(e) => { if (dragIdx === null) return; e.preventDefault(); e.stopPropagation(); move(dragIdx, i); setDragIdx(null); setOverIdx(null); }}
                  onDragEnd={() => { setDragIdx(null); setOverIdx(null); }}>
                  {reorder && <span className="grip" aria-hidden="true">⠿</span>}
                  <Thumb file={f} /><span className="nm" title={f.name}>{f.name}</span><span className="sz">{formatBytes(f.size)}</span>
                  {reorder && <><button className="icon-btn" aria-label={`Move ${f.name} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>↑</button><button className="icon-btn" aria-label={`Move ${f.name} down`} disabled={i === files.length - 1} onClick={() => move(i, i + 1)}>↓</button></>}
                  <button className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => { setFiles(files.filter((_, j) => j !== i)); setErr(null); setOut(null); }}><PixelIcon name="x" /></button>
                </div>
              ))}
              {files.length > 1 && <div className="row-flex between faint" style={{ fontSize: "var(--t-xs)" }}><span>{files.length} files{reorder ? " · drag to reorder, the order is kept" : ""}</span><button className="btn btn-ghost btn-sm" onClick={() => { setFiles([]); setOut(null); setErr(null); }}>Remove all</button></div>}
            </div>
          )}
        </section>
      )}

      {tool.options.length > 0 && (
        <section className="card" aria-label="Options"><div className="options">{tool.options.slice(0, 6).map((f) => <Field key={f.key} f={f} v={opts[f.key]!} set={(v) => setOpt(f.key, v)} />)}</div>
          {tool.options.length > 6 && <details className="more-opts"><summary>More options ({tool.options.length - 6})</summary><div className="options">{tool.options.slice(6).map((f) => <Field key={f.key} f={f} v={opts[f.key]!} set={(v) => setOpt(f.key, v)} />)}</div></details>}</section>
      )}

      <div className="row-flex gap-3 wrap">
        {running
          ? <button className="btn btn-secondary" onClick={() => run.current?.cancel()}><PixelIcon name="x" size={18} />Cancel</button>
          : <button className="btn btn-primary" disabled={!canRun} title={!canRun ? (takesFiles && !takesText ? "Add a file first" : "Add some input first") : undefined} onClick={trigger}><PixelIcon name={needsInput ? "bolt" : "play"} size={18} />{needsInput ? (live && out ? "Run again" : "Run") : "Generate"}</button>}
        <span className="faint" style={{ fontSize: "var(--t-xs)" }}><kbd className="kbd">Ctrl</kbd> <kbd className="kbd">↵</kbd> {live && text.trim() ? "· updates as you type" : ""}</span>
        {example && !running && <button className="btn btn-ghost btn-sm" onClick={tryExample}><PixelIcon name="bolt" size={16} />Try an example</button>}
        <span className="grow" />
        <Link className="btn btn-ghost btn-sm" href={`/workflows/?add=${tool.id}`}><PixelIcon name="flow" size={16} />Add to workflow</Link>
      </div>

      </div>
      <div className="tool-out stack gap-5" ref={outRef}>
      {running && !live && !one && (
        <div className="card stack gap-3" role="status" aria-live="polite"><div className="row-flex gap-3"><Sprite state="working" size={40} /><div className="grow"><div style={{ fontWeight: 500 }}>Working on it{prog > 0 && <span className="faint num"> · {Math.round(prog * 100)}%</span>}</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>{progMsg || "Processing on this device"}</div></div></div><Progress value={prog} /></div>
      )}
      {err && <div className="notice err" role="alert"><PixelIcon name="alert" /><div><div style={{ fontWeight: 500 }}>That didn’t work</div><pre>{err}</pre></div></div>}
      {out && !err && <Result toolId={tool.id} inputs={files} out={out} onUse={(t) => { setText(t); setOut(null); }} canUse={takesText} />}

      {!out && !err && !running && !(showCard) && (
        <div className="out-empty" aria-hidden="true"><PixelIcon name={toolIcon(tool)} size={28} /><strong>Your result shows up here</strong><span>{needsInput ? (takesFiles && !takesText ? "Drop a file on the left, then press Run." : "Add some input on the left, then press Run.") : "Press Generate."}</span></div>
      )}
      </div>
      </div>

      {related.length > 0 && (
        <section className="stack gap-3" aria-label="Related tools"><h2 className="section-title">More in {CATEGORY_META[tool.category].name}</h2>
          <div className="list">{related.map((t) => <Link key={t.id} href={`/tools/${t.id}/`} className="tool-row"><span className="ico" data-cat={t.category}><PixelIcon name={toolIcon(t)} /></span><div className="grow"><h3>{t.name}</h3><p>{t.description}</p></div></Link>)}</div>
        </section>
      )}
    </div>
  );
}

export function Field({ f, v, set }: { f: OptionField; v: string | number | boolean; set: (v: string | number | boolean) => void }) {
  const id = `opt-${f.key}`;
  if (f.kind === "boolean") return <div className="checkrow wide"><button id={id} role="switch" aria-checked={v === true} className="switch" onClick={() => set(!(v === true))} /><label htmlFor={id} onClick={() => set(!(v === true))}>{f.label}</label></div>;
  return (
    <div className="field">
      <label htmlFor={id}>{f.label}</label>
      {f.kind === "select" ? <select id={id} className="select" value={String(v)} onChange={(e) => set(e.target.value)}>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        : f.kind === "number" ? <input id={id} className="input num" type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step} value={Number.isFinite(v as number) ? String(v) : ""} onChange={(e) => set(e.target.value === "" ? NaN : Number(e.target.value))} />
        : <input id={id} className="input" type="text" value={String(v)} placeholder={"placeholder" in f ? f.placeholder : undefined} onChange={(e) => set(e.target.value)} autoComplete="off" spellCheck={false} />}
    </div>
  );
}

export function Result({ out, onUse, canUse, toolId, inputs }: { out: ToolOutput; onUse: (t: string) => void; canUse: boolean; toolId: string; inputs: PFile[] }) {
  const { toast } = useApp();
  const files = out.files ?? [];
  const meta = Object.entries(out.meta ?? {}).filter(([k]) => k !== "swatches");
  const save = async (f: OutputFile) => { try { await downloadOutput(f); } catch (e) { toast(`Could not save: ${(e as Error).message}`); } };
  return (
    <section className="card result stack gap-4" aria-label="Result" aria-live="polite">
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
              <span className="nm" title={f.name}>{f.name}</span><span className="sz">{formatBytes(f.bytes.length)}</span>
              <button className="btn btn-primary btn-sm" onClick={() => save(f)}><PixelIcon name="download" size={18} />Save</button>
            </div>
          ))}
          {files.length > 1 && <button className="btn btn-secondary" onClick={() => downloadZip(files).catch((e) => toast(`Could not save: ${e.message}`))}><PixelIcon name="download" size={18} />Save all as ZIP</button>}
        </div>
      )}
    </section>
  );
}
