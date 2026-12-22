"use client";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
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
import { favoritesStore, pushRecent, toggleFavorite, wheelPrefsStore } from "@/lib/store";
import { arrange, wheelFor } from "@/lib/actions";
import { homeKind, MAX_MOVES } from "@/lib/wheel-moves";
import { desktop } from "@/lib/platform";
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
  const run = useRef<Run | null>(null), seq = useRef(0), outRef = useRef<HTMLDivElement>(null), openRef = useRef<HTMLInputElement>(null);
  /** What the shown result was made from, so it can be marked as out of date. */
  const [ranWith, setRanWith] = useState<{ text: string; files: FileInput[]; opts: Options } | null>(null);
  const [skipped, setSkipped] = useState<string | null>(null), [mac, setMac] = useState(false);
  const filesRef = useRef(files); filesRef.current = files;
  const keys = useRef(new WeakMap<FileInput, number>()), nextKey = useRef(0);
  const keyOf = (f: FileInput) => { let k = keys.current.get(f); if (k === undefined) keys.current.set(f, (k = ++nextKey.current)); return k; };
  const [pageOver, setPageOver] = useState(false), [dragIdx, setDragIdx] = useState<number | null>(null), [overIdx, setOverIdx] = useState<number | null>(null);
  const takesText = tool.accepts.text === true, takesFiles = (tool.accepts.mime?.length ?? 0) > 0;
  const needsInput = takesText || takesFiles;
  const live = isLive(tool);
  const shown = useProgress(running && !live, prog);
  const one = files.length === 1 ? files[0]! : null;
  const reorder = files.length > 1 && (tool.accepts.max ?? 1) > 1;
  const srcBlob = useMemo(() => (one && one.bytes.length > 0 && /^image\/(png|jpeg|gif|webp|bmp|svg\+xml|avif)$/.test(one.type) ? new Blob([one.bytes as BlobPart], { type: one.type }) : null), [one]);
  const stale = !!out && !err && !running && !!ranWith && !(live && text.trim() !== "") && (ranWith.opts !== opts || ranWith.files !== files || (takesText && ranWith.text !== text));
  const showCard = !!one && !live && (running || (!!out && !err && !stale));

  /** Drop the current run and result: they belong to input that is gone. */
  const reset = useCallback(() => { run.current?.cancel(); seq.current++; setRunning(false); setOut(null); setErr(null); }, []);

  const execute = useCallback(async (t: string, f: FileInput[], o: Options) => {
    run.current?.cancel();
    const mine = ++seq.current;
    setRunning(true); setErr(null); setProg(0); setProgMsg("");
    // An emptied number field means "use the default", not NaN.
    const clean = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "number" && !Number.isFinite(v) ? tool.options.find((x) => x.key === k)!.default : v]));
    const r = runTool(tool.id, { text: takesText ? t : undefined, files: takesFiles ? f : undefined }, clean, (p, m) => { if (mine === seq.current) { setProg(p); setProgMsg(m ?? ""); } });
    run.current = r;
    try { const res = await r.promise; if (mine === seq.current) { setOut(res); setRanWith({ text: t, files: f, opts: o }); setRunning(false); window.dispatchEvent(new Event(RAN_EVENT)); } }
    catch (e) { if (isCancel(e)) { if (mine === seq.current) setRunning(false); return; } if (mine === seq.current) { setErr((e as Error).message); setOut(null); setRunning(false); } }
  }, [tool.id, tool.options, takesText, takesFiles]);

  const addFiles = useCallback(async (list: File[], replace = false) => {
    const { files: fs, rejected } = await readFiles(list, tool);
    setSkipped(rejected.length ? rejected.join(". ") + "." : null);
    if (!fs.length) return;
    const first = fs[0]!;
    if (takesText && !takesFiles || (takesText && textual(first.name, first.type) && !(tool.accepts.mime ?? []).some((m) => m !== "application/json" && m !== "text/csv" && m !== "text/plain"))) {
      if (first.size > 5_000_000) setSkipped(`${first.name} is large, so only its first 5 MB was loaded.`);
      setText(first.blob ? await first.blob.slice(0, 5_000_000).text() : new TextDecoder().decode(first.bytes.slice(0, 5_000_000))); return;
    }
    const max = tool.accepts.max ?? 50, single = replace || max === 1;
    if (single ? fs.length > 1 : filesRef.current.length + fs.length > max) setSkipped([...rejected, single ? `This tool takes one file at a time, so only ${first.name} was added` : `This tool takes up to ${max} files, so the rest were left out`].join(". ") + ".");
    reset();
    setFiles((cur) => (single ? fs.slice(0, 1) : [...cur, ...fs].slice(0, max)));
  }, [takesText, takesFiles, tool, reset]);

  // On narrow screens the result sits below the input: bring it into view when it arrives.
  useEffect(() => {
    if ((!out && !err) || window.matchMedia("(min-width: 1100px)").matches) return;
    if (live && /^(TEXTAREA|INPUT)$/.test(document.activeElement?.tagName ?? "")) return; // never scroll away from what is being typed
    outRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }, [out, err, live]);

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= files.length) return;
    reset();
    setFiles((cur) => { const n = [...cur]; const [m] = n.splice(from, 1); n.splice(to, 0, m!); return n; });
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

  // Paste a file or screenshot anywhere on the page. Pasting text into a field is left alone.
  useEffect(() => {
    if (!takesFiles && !takesText) return;
    const paste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])], el = e.target as Element | null;
      if (e.defaultPrevented || !f.length || el?.closest?.('[role="dialog"]')) return;
      if (el?.closest?.("input, textarea, [contenteditable]") && e.clipboardData?.getData("text/plain")) return;
      e.preventDefault(); addRef.current(f);
    };
    window.addEventListener("paste", paste); return () => window.removeEventListener("paste", paste);
  }, [takesFiles, takesText]);

  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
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
    if (!live) return;
    if (!text.trim()) { if (!filesRef.current.length) reset(); return; }
    const h = setTimeout(() => execute(text, files, opts), 220);
    return () => clearTimeout(h);
  }, [live, text, opts, files, execute, reset]);

  const canRun = !needsInput || (takesText && text.trim() !== "") || (takesFiles && files.length > 0);
  const trigger = () => { if (canRun && !running) execute(text, files, opts); };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key !== "Enter" || e.defaultPrevented || (e.target as Element | null)?.closest?.('[role="dialog"]')) return;
      e.preventDefault(); if (!e.repeat) trigger();
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });

  const setOpt = (k: string, v: string | number | boolean) => setOpts((o) => ({ ...o, [k]: v }));
  const example = tool.example;
  const tryExample = async () => {
    if (!example) return;
    if (!live) reset(); // live tools re-run by themselves
    setSkipped(null);
    try {
      if (example.options) setOpts((o) => ({ ...o, ...example.options }));
      if (example.text !== undefined && takesText) setText(example.text);
      if (example.file && takesFiles) { const { exampleFile } = await import("@flick/tools/src/example-files"); setFiles((await Promise.all([example.file].flat().map(exampleFile))).slice(0, tool.accepts.max ?? 50)); }
    } catch (e) { toast(`Could not load the example: ${(e as Error).message}`); }
  };
  const isFav = favs.includes(tool.id);
  const related = useMemo(() => toolsIn(tool.category).filter((t) => t.id !== tool.id).slice(0, 5), [tool]);
  const mimes = (tool.accepts.mime ?? []).map((m) => m.split("/")[1]?.toUpperCase()).filter(Boolean).join(", ");

  return (
    <div className="page tool-page stack gap-5">
      {pageOver && <div className="page-drop" role="status" aria-live="polite"><div><PixelIcon name="upload" size={28} /><strong>{tool.accepts.max === 1 && files.length ? `Drop to replace the file` : `Drop to add to ${tool.name}`}</strong></div></div>}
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
        <div className="tool-head-actions">
          <WheelToggle tool={tool} />
          <button className="icon-btn" aria-pressed={isFav} aria-label={isFav ? "Remove from favorites" : "Add to favorites"} onClick={() => { toggleFavorite(tool.id); toast(isFav ? "Removed from favorites" : "Added to favorites"); }}><PixelIcon name="star" size={24} /></button>
        </div>
      </header>

      <div className="tool-split" data-has-result={!!out && !err}>
      <div className="tool-in stack gap-5">
      {takesText && (
        <section className="card stack gap-3" aria-label="Input">
          <div className="row-flex between"><span className="label">Input</span>
            <div className="row-flex gap-2">
              {takesFiles && <span className="faint" style={{ fontSize: "var(--t-xs)" }}>or drop a file anywhere</span>}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => openRef.current?.click()}>Open file</button>
              <input ref={openRef} type="file" hidden onChange={async (e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) await addFiles(f); }} />
              {text && <button className="btn btn-ghost btn-sm" onClick={() => { setText(""); setSkipped(null); reset(); }}>Clear</button>}
            </div>
          </div>
          <textarea className="textarea" value={text} onChange={(e) => setText(e.target.value)} placeholder={tool.id === "text-diff" ? "First text\n===\nSecond text" : "Type or paste here, or open a file"} spellCheck={false} aria-label="Input text"
            onDrop={(e) => { const f = [...e.dataTransfer.files]; if (f.length) { e.preventDefault(); addFiles(f); } }} />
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
                <div className={`filerow chip-in ${reorder ? "sortable" : ""}`} key={keyOf(f)} data-dragging={dragIdx === i} data-over={overIdx === i && dragIdx !== null && dragIdx !== i}
                  draggable={reorder} onDragStart={(e) => { setDragIdx(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/x-flick-row", String(i)); }}
                  onDragOver={(e) => { if (dragIdx === null) return; e.preventDefault(); e.stopPropagation(); setOverIdx(i); }}
                  onDrop={(e) => { if (dragIdx === null) return; e.preventDefault(); e.stopPropagation(); move(dragIdx, i); setDragIdx(null); setOverIdx(null); }}
                  onDragEnd={() => { setDragIdx(null); setOverIdx(null); }}>
                  {reorder && <span className="grip" aria-hidden="true">⠿</span>}
                  <Thumb file={f} /><span className="nm" title={f.name}>{f.name}</span><span className="sz">{formatBytes(f.size)}</span>
                  {reorder && <><button className="icon-btn" aria-label={`Move ${f.name} up`} aria-disabled={i === 0} onClick={() => move(i, i - 1)}>↑</button><button className="icon-btn" aria-label={`Move ${f.name} down`} aria-disabled={i === files.length - 1} onClick={() => move(i, i + 1)}>↓</button></>}
                  <button className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => { reset(); setSkipped(null); setFiles(files.filter((_, j) => j !== i)); }}><PixelIcon name="x" /></button>
                </div>
              ))}
              {files.length > 1 && <div className="row-flex between faint" style={{ fontSize: "var(--t-xs)" }}><span>{files.length} files{reorder ? " · drag to reorder, the order is kept" : ""}</span><button className="btn btn-ghost btn-sm" onClick={() => { reset(); setSkipped(null); setFiles([]); }}>Remove all</button></div>}
            </div>
          )}
        </section>
      )}

      {skipped && <div className="notice err" role="alert"><PixelIcon name="alert" /><span>{skipped}</span></div>}

      {tool.options.length > 0 && (
        <section className="card" aria-label="Options"><div className="options">{tool.options.slice(0, 6).map((f) => <Field key={f.key} f={f} v={opts[f.key]!} set={(v) => setOpt(f.key, v)} />)}</div>
          {tool.options.length > 6 && <details className="more-opts"><summary>More options ({tool.options.length - 6})</summary><div className="options">{tool.options.slice(6).map((f) => <Field key={f.key} f={f} v={opts[f.key]!} set={(v) => setOpt(f.key, v)} />)}</div></details>}</section>
      )}

      <div className="row-flex gap-3 wrap">
        {running
          ? <button className="btn btn-secondary" onClick={(e) => { if (e.detail < 2) run.current?.cancel(); /* a double-click on Run must not cancel it */ }}><PixelIcon name="x" size={18} />Cancel</button>
          : <button className="btn btn-primary" disabled={!canRun} title={!canRun ? (takesFiles && !takesText ? "Add a file first" : "Add some input first") : undefined} onClick={trigger}><PixelIcon name={needsInput ? "bolt" : "play"} size={18} />{needsInput ? (live && out ? "Run again" : "Run") : "Generate"}</button>}
        <span className="faint run-hint" style={{ fontSize: "var(--t-xs)" }}><kbd className="kbd">{mac ? "⌘" : "Ctrl"}</kbd> <kbd className="kbd">↵</kbd> {live && text.trim() ? "· updates as you type" : ""}</span>
        {example && !running && <button className="btn btn-ghost btn-sm" onClick={tryExample}><PixelIcon name="bolt" size={16} />Try an example</button>}
        <span className="grow" />
        <Link className="btn btn-ghost btn-sm" href={`/workflows/?add=${tool.id}`}><PixelIcon name="flow" size={16} />Add to workflow</Link>
      </div>

      </div>
      <div className="tool-out stack gap-5" ref={outRef}>
      <p className="sr-only" role="status">{running && !live ? "Working" : out && !err && !stale ? "Result ready" : ""}</p>
      {stale && <div className="notice"><PixelIcon name="alert" /><span>This result is from before your last change. {needsInput ? "Run" : "Generate"} again to update it.</span></div>}
      {running && !live && !one && (
        <div className="card stack gap-3"><div className="row-flex gap-3"><Sprite state="working" size={40} /><div className="grow"><div style={{ fontWeight: 500 }}>Working on it{prog > 0 && <span className="faint num"> · {Math.round(prog * 100)}%</span>}</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>{progMsg || "Processing on this device"}</div></div></div><Progress value={prog} /></div>
      )}
      {err && <div className="notice err" role="alert"><PixelIcon name="alert" /><div><div style={{ fontWeight: 500 }}>That didn’t work</div><pre>{err}</pre></div></div>}
      {out && !err && <Result toolId={tool.id} inputs={files} out={out} onUse={(t) => { if (!live || t !== text) reset(); setText(t); }} canUse={takesText} announce={false} />}

      {!out && !err && !running && !(showCard) && (
        <div className="out-empty" aria-hidden="true"><PixelIcon name={toolIcon(tool)} size={28} /><strong>Your result shows up here</strong><span>{needsInput ? (takesFiles && !takesText ? "Add a file, then press Run." : "Add some input, then press Run.") : "Press Generate."}</span></div>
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
/** Desktop only: put this tool on the wheel (or take it off) without going to Settings. */
function WheelToggle({ tool }: { tool: ToolDefinition }) {
  const { toast } = useApp(), prefs = wheelPrefsStore.use(), [host, setHost] = useState(false);
  useEffect(() => setHost(!!desktop()), []);
  const kind = homeKind(tool); if (!host || !kind) return null;
  const added = prefs.added?.[kind] ?? [], on = added.includes(tool.id), name = kind === "other" ? "any-file" : kind.length < 4 || kind === "json" ? kind.toUpperCase() : kind;
  if (!on && [...wheelFor(kind, 1).actions, ...wheelFor(kind, 2).actions].some((a) => [a, ...(a.menu ?? [])].some((x) => x.tool === tool.id))) return null;   // already a built-in move
  const full = !on && arrange(wheelFor(kind, 1), prefs).actions.length >= MAX_MOVES;
  const flip = () => { wheelPrefsStore.set({ ...prefs, added: { ...prefs.added, [kind]: on ? added.filter((x) => x !== tool.id) : [...added, tool.id] } }); toast(on ? `Removed from the ${name} wheel` : `Added to the ${name} wheel`); };
  return <button type="button" className="btn btn-secondary btn-sm" aria-pressed={on} disabled={full} title={full ? "That wheel is full. Switch a move off in Settings first." : `The wheel that opens on ${name} files`} onClick={flip}>{on ? "On the wheel" : "Add to wheel"}</button>;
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

