"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { baseOf, cleanPath, decodeText, detectMain, fromZip, isTextPath, toZip, uniquePath, ZipError, type Files } from "@flick/tools/src/latex/project";
import { bibKeys, labelsIn, missingFiles, outline, wordCount } from "@flick/tools/src/latex/symbols";
import { TEMPLATES, templateById, type Template } from "@flick/tools/src/latex/templates";
import type { Diagnostic } from "@flick/tools/src/latex/log";
import { useApp } from "../app";
import { SIcon } from "../studio/icons";
import { platform } from "@/lib/platform";
import { takePending } from "@/lib/files";
import { applyDiagnostics, extensions, gotoLine, spellCompartment, wrapSelection, type Symbols } from "./cm";
import { compile, ENGINES, forget, isNative, texInfo, prewarmWeb, type CompileOutput, type Engine, type TexInfo } from "./engine";
import { FilesPanel } from "./files-panel";
import { LogPanel } from "./log-panel";
import { PdfPreview } from "./preview";
import { giveConsent, hasConsent, loadSaved, newId, save } from "./store";

const stem = (p: string) => baseOf(p).replace(/\.[^.]+$/, "");
const IMG = /\.(png|jpe?g|gif|webp|svg)$/i;
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };

export function LatexEditor({ heading }: { heading?: string }) {
  const { toast } = useApp();
  const [ready, setReady] = useState(false), [id, setId] = useState(newId), [name, setName] = useState("Untitled");
  const [files, setFiles] = useState<Files>({}), [main, setMain] = useState("main.tex"), [current, setCurrent] = useState("main.tex"), [engine, setEngine] = useState<Engine>("pdflatex");
  const [out, setOut] = useState<CompileOutput | null>(null), [pdf, setPdf] = useState<Uint8Array | null>(null), [status, setStatus] = useState<string | null>(null), [auto, setAuto] = useState(false), [logOpen, setLogOpen] = useState(false), [spell, setSpell] = useState(false);
  const [pane, setPane] = useState<"files" | "editor" | "pdf">("editor"), [split, setSplit] = useState(0.44), [tex, setTex] = useState<TexInfo | null>(null);
  const [dialog, setDialog] = useState<null | "templates" | "consent" | "help" | "replace">(null), [pendingReplace, setPendingReplace] = useState<(() => void) | null>(null), [touched, setTouched] = useState(false);
  const host = useRef<HTMLDivElement>(null), view = useRef<EditorView | null>(null), states = useRef(new Map<string, EditorState>());
  const filesRef = useRef(files), currentRef = useRef(current), rev = useRef(0), compiledRev = useRef(-1), running = useRef(false), again = useRef(false), outRef = useRef<CompileOutput | null>(null);
  filesRef.current = files; currentRef.current = current; outRef.current = out;
  const native = isNative();

  // ----- load / save -----
  const adopt = useCallback((p: { id?: string; name: string; files: Files; main: string; engine: Engine; current?: string }) => {
    states.current.clear(); setId(p.id ?? newId()); setName(p.name); setFiles(p.files); setMain(p.main); setEngine(p.engine); setCurrent(p.current && p.files[p.current] ? p.current : p.main);
    setOut(null); setPdf(null); setTouched(false); rev.current++; compiledRev.current = -1;
  }, []);
  useEffect(() => {
    let dead = false;
    void (async () => {
      const [saved, info] = await Promise.all([loadSaved(), texInfo()]);
      if (dead) return; setTex(info);
      const pend = takePending().find((f) => /\.(tex|zip)$/i.test(f.name));
      if (pend) { try { if (/\.zip$/i.test(pend.name)) { const f = fromZip(pend.bytes); adopt({ name: stem(pend.name), files: f, main: detectMain(f) ?? "main.tex", engine: "pdflatex" }); } else adopt({ name: stem(pend.name), files: { "main.tex": { text: decodeText(pend.bytes) } }, main: "main.tex", engine: "pdflatex" }); } catch { /* fall through to saved */ } }
      else if (saved && Object.keys(saved.files).length) adopt(saved);
      else { const t = templateById("article")!; adopt({ name: t.name, files: structuredClone(t.files), main: t.main, engine: t.engine }); }
      setReady(true);
      if (!info && !isNative() && hasConsent()) prewarmWeb(() => {});
    })();
    return () => { dead = true; };
  }, [adopt]);
  useEffect(() => {
    if (!ready) return; const t = setTimeout(() => { void save({ id, name, files, main, engine, current, savedAt: Date.now() }); }, 700); return () => clearTimeout(t);
  }, [ready, id, name, files, main, engine, current]);

  // ----- symbols for completion and outline -----
  const symbols = useMemo<Symbols>(() => {
    const labels = new Set<string>(), cites: Symbols["cites"] = [], list: Symbols["files"] = [];
    for (const [p, f] of Object.entries(files)) {
      if (f.text !== undefined && /\.tex$/i.test(p)) labelsIn(f.text).forEach((l) => labels.add(l));
      if (f.text !== undefined && /\.bib$/i.test(p)) cites.push(...bibKeys(f.text));
      list.push({ path: p, kind: /\.tex$/i.test(p) ? "tex" : /\.bib$/i.test(p) ? "bib" : /\.(png|jpe?g|gif|svg|pdf|webp|eps)$/i.test(p) ? "image" : "other" });
    }
    return { labels: [...labels], cites, files: list };
  }, [files]);
  const symRef = useRef(symbols); symRef.current = symbols;
  const curText = files[current]?.text;
  const heads = useMemo(() => (curText !== undefined && /\.tex$/i.test(current) ? outline(curText) : []), [curText, current]);
  const words = useMemo(() => (curText !== undefined ? wordCount(curText) : 0), [curText]);

  // ----- compile -----
  const doCompile = useCallback(async (opts: { force?: boolean } = {}) => {
    if (running.current) { again.current = true; return; }
    const f = filesRef.current;
    if (!f[main]?.text?.trim()) { toast("The main file is empty."); return; }
    if (!isNative() && !hasConsent() && !opts.force) { setDialog("consent"); return; }
    running.current = true; setStatus("Compiling"); const startRev = rev.current;
    try {
      const o = await compile({ id, files: f, main, engine }, (s, d) => setStatus(d ? `${s}: ${d}` : s));
      const texts: Record<string, string> = {}; for (const [p, x] of Object.entries(f)) if (x.text !== undefined && /\.tex$/i.test(p)) texts[p] = x.text;
      const extra: Diagnostic[] = missingFiles(f, texts).map((m) => { const line = texts[m.from]!.split("\n").findIndex((l) => l.includes(m.name)) + 1; return { severity: "warning", file: m.from, line: line || null, message: `${m.kind === "image" ? "Picture" : m.kind === "bib" ? "Bibliography file" : "File"} “${m.name}” is not in the project.` }; });
      o.diagnostics = [...o.diagnostics, ...extra.filter((e) => !o.diagnostics.some((d) => d.file === e.file && d.line === e.line && /not found/i.test(d.message)))];
      setOut(o); if (o.pdf) setPdf(o.pdf); compiledRev.current = startRev;
      const errs = o.diagnostics.filter((d) => d.severity === "error").length;
      if (o.message && !o.pdf) setLogOpen(true);
      else if (errs) setLogOpen(true);
      if (!o.pdf && !o.message && errs === 0) toast("No PDF was produced. See the log.");
    } catch (e) { setOut({ pdf: null, log: "", diagnostics: [], message: (e as Error).message || "The build could not run.", tool: "", ms: 0 }); setLogOpen(true); }
    finally { running.current = false; setStatus(null); if (again.current) { again.current = false; setTimeout(() => void doCompile(), 0); } }
  }, [engine, id, main, toast]);
  const compileRef = useRef(doCompile); compileRef.current = doCompile;
  useEffect(() => { if (!auto || !ready) return; const t = setTimeout(() => { if (compiledRev.current !== rev.current) void compileRef.current(); }, 1600); return () => clearTimeout(t); }, [auto, ready, files]);

  // ----- editor view -----
  const stateFor = useCallback((path: string): EditorState => {
    const cached = states.current.get(path); if (cached) return cached;
    return EditorState.create({ doc: filesRef.current[path]?.text ?? "", extensions: extensions({
      getSymbols: () => symRef.current, spellcheck: false,
      onChange: (doc) => { const p = currentRef.current; rev.current++; setTouched(true); setFiles((fs) => (fs[p]?.text === doc ? fs : { ...fs, [p]: { text: doc } })); },
      onCompile: () => void compileRef.current(), onSave: () => void downloadZip(),
    }) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const isText = files[current]?.text !== undefined;
  useEffect(() => {
    if (!ready || !host.current) return;
    if (!view.current) { const v = new EditorView({ parent: host.current, state: stateFor(current) }); v.scrollDOM.tabIndex = 0; v.scrollDOM.addEventListener("focus", (e) => { if (e.target === v.scrollDOM) v.focus(); }); view.current = v; }
    return () => {};
  }, [ready, isText]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { return () => { view.current?.destroy(); view.current = null; }; }, []);
  const lastShown = useRef<string>("");
  useEffect(() => {
    const v = view.current; if (!v || !isText) return;
    if (lastShown.current && lastShown.current !== current) states.current.set(lastShown.current, v.state);
    if (lastShown.current !== current) { v.setState(stateFor(current)); if (out) applyDiagnostics(v, here(out.diagnostics, current)); }
    lastShown.current = current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, isText, ready, stateFor]);
  // the editor text follows external changes (rename, template, upload) because states were cleared; typing flows the other way
  useEffect(() => { const v = view.current; if (!v || !isText) return; const want = files[current]?.text ?? ""; if (v.state.doc.toString() !== want) { v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: want } }); } }, [files, current, isText]);
  useEffect(() => { const v = view.current; if (v && out && isText) applyDiagnostics(v, here(out.diagnostics, current)); }, [out, current, isText]);
  useEffect(() => { view.current?.dispatch({ effects: spellCompartment.reconfigure(EditorView.contentAttributes.of({ spellcheck: spell ? "true" : "false", autocorrect: "off", autocapitalize: "off" })) }); }, [spell]);
  const here = (d: Diagnostic[], path: string) => d.filter((x) => x.file && (x.file === path || path.endsWith(`/${x.file}`) || x.file.endsWith(`/${path}`)));
  const errorsByFile = useMemo(() => { const r: Record<string, number> = {}; for (const d of out?.diagnostics ?? []) if (d.severity === "error" && d.file) { const p = Object.keys(files).find((k) => k === d.file || k.endsWith(`/${d.file}`)) ?? d.file; r[p] = (r[p] ?? 0) + 1; } return r; }, [out, files]);

  // ----- project actions -----
  const openPath = useCallback((p: string) => { setCurrent(p); setPane("editor"); }, []);
  const jump = useCallback((file: string | null, line: number | null) => {
    const p = file ? Object.keys(filesRef.current).find((k) => k === file || k.endsWith(`/${file}`)) ?? main : main;
    setCurrent(p); setPane("editor");
    if (line) setTimeout(() => { if (view.current) gotoLine(view.current, line); }, 60);
  }, [main]);
  const addFile = (path: string, f: { text?: string; bytes?: Uint8Array }) => { setFiles((fs) => ({ ...fs, [path]: f })); setTouched(true); rev.current++; };
  const loadTemplate = (t: Template) => { adopt({ name: t.name, files: structuredClone(t.files), main: t.main, engine: t.engine }); setDialog(null); forget(id); toast(`Started from “${t.name}”`); };
  const guard = (go: () => void) => { if (touched && Object.keys(files).length) { setPendingReplace(() => go); setDialog("replace"); } else go(); };
  const upload = async (list: File[]) => {
    const zip = list.find((f) => /\.zip$/i.test(f.name));
    if (zip) { guard(async () => { try { const f = fromZip(new Uint8Array(await zip.arrayBuffer())); if (!Object.keys(f).length) { toast("That ZIP has no files."); return; } adopt({ name: stem(zip.name), files: f, main: detectMain(f) ?? Object.keys(f)[0]!, engine }); forget(id); toast(`Opened ${Object.keys(f).length} files`); } catch (e) { toast(e instanceof ZipError ? e.message : "Could not open that ZIP."); } }); return; }
    let n = 0; const next: Files = { ...filesRef.current };
    for (const f of list) {
      const p = cleanPath(f.name); if (!p) { toast(`“${f.name}” has a name that cannot be used.`); continue; }
      if (f.size > 60 * 1024 * 1024) { toast(`${f.name} is larger than 60 MB.`); continue; }
      const bytes = new Uint8Array(await f.arrayBuffer()), path = uniquePath(next, p);
      next[path] = isTextPath(path) ? { text: decodeText(bytes) } : { bytes }; n++;
    }
    if (n) { setFiles(next); setTouched(true); rev.current++; toast(`Added ${n} file${n === 1 ? "" : "s"}`); const only = list.length === 1 ? cleanPath(list[0]!.name) : null; if (only && /\.tex$/i.test(only) && !filesRef.current[main]) setMain(only); }
  };
  const rename = (from: string, to: string) => {
    if (to in files) return false;
    states.current.delete(from); lastShown.current = lastShown.current === from ? "" : lastShown.current;
    setFiles((fs) => { const n: Files = {}; for (const [k, v] of Object.entries(fs)) n[k === from ? to : k] = v; return n; });
    if (main === from) setMain(to); if (current === from) setCurrent(to); setTouched(true); rev.current++; return true;
  };
  const del = (p: string) => {
    const rest = { ...files }; delete rest[p]; states.current.delete(p);
    if (!Object.keys(rest).length) { toast("A project needs at least one file."); return; }
    setFiles(rest); if (main === p) setMain(detectMain(rest) ?? Object.keys(rest)[0]!); if (current === p) setCurrent(detectMain(rest) ?? Object.keys(rest)[0]!); setTouched(true); rev.current++;
  };
  const downloadPdf = async () => { if (pdf) await platform.saveFile(`${stem(main)}.pdf`, "application/pdf", pdf); };
  const downloadZip = async () => { await platform.saveFile(`${name.replace(/[^\w.-]+/g, "-") || "project"}.zip`, "application/zip", toZip(filesRef.current)); };
  const downloadFile = async (p: string) => { const f = files[p]; if (f) await platform.saveFile(baseOf(p), "application/octet-stream", f.bytes ?? new TextEncoder().encode(f.text ?? "")); };

  // ----- keyboard, divider -----
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); void compileRef.current(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);
  const body = useRef<HTMLDivElement>(null);
  const dragSplit = (e: React.PointerEvent) => {
    e.preventDefault(); const r = body.current!.getBoundingClientRect();
    const mv = (ev: PointerEvent) => setSplit(Math.min(0.75, Math.max(0.25, (ev.clientX - r.left - 220) / (r.width - 220))));
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const insert = (before: string, after = "") => { const v = view.current; if (!v) return; wrapSelection(before, after)(v); v.focus(); };

  if (!ready) return <div className="st lx" aria-busy="true"><div className="lx-loading">Opening your project…</div></div>;
  const imgSrc = !isText && IMG.test(current) && files[current]?.bytes ? URL.createObjectURL(new Blob([files[current]!.bytes! as BlobPart], { type: MIME[current.split(".").pop()!.toLowerCase()] ?? "image/png" })) : null;
  const noTex = native && tex && !tex.found;

  return (
    <div className="st lx" data-pane={pane}>
      <h1 className="sr-only">{heading ?? "LaTeX Editor"}</h1>
      <div className="st-bar lx-bar" role="toolbar" aria-label="Project">
        <button className="btn btn-secondary btn-sm" onClick={() => setDialog("templates")}><SIcon name="plus" size={16} />New</button>
        <input className="lx-title" value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} aria-label="Project name" spellCheck={false} />
        <span className="grow" />
        <label className="lx-sel"><span className="sr">Engine</span><select className="select" value={engine} onChange={(e) => { setEngine(e.target.value as Engine); rev.current++; }} aria-label="LaTeX engine">{ENGINES.map((x) => <option key={x.id} value={x.id} disabled={!native && !x.web}>{x.label}{!native && !x.web ? " (desktop app)" : ""}</option>)}</select></label>
        <label className="lx-auto" title="Compile again shortly after you stop typing"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />Auto</label>
        <button className="btn btn-primary btn-sm" onClick={() => void doCompile()} disabled={!!status && status.startsWith("Compiling")} title="Compile (Ctrl or ⌘ + Enter)"><SIcon name="play" size={14} />{status?.startsWith("Compiling") ? "Compiling…" : "Compile"}</button>
        <div className="st-grp">
          <button className="icon-btn" aria-label="Insert bold" title="Bold (Ctrl/⌘ B)" onClick={() => insert("\\textbf{", "}")}><SIcon name="bold" /></button>
          <button className="icon-btn" aria-label="Insert italic" title="Italic (Ctrl/⌘ I)" onClick={() => insert("\\textit{", "}")}><SIcon name="italic" /></button>
          <button className="icon-btn lx-m" aria-label="Insert inline maths" title="Inline maths ($…$)" onClick={() => insert("$", "$")}>∑</button>
        </div>
        <div className="st-grp">
          <button className="icon-btn" aria-pressed={spell} aria-label="Spell check" title="Spell check" onClick={() => setSpell((v) => !v)}><span className="lx-abc">abc</span></button>
          <button className="icon-btn" aria-label="Download project as ZIP" title="Download the project (ZIP)" onClick={() => void downloadZip()}><SIcon name="folder" /></button>
          <button className="icon-btn" aria-label="Help and shortcuts" title="Help" onClick={() => setDialog("help")}><SIcon name="help" /></button>
        </div>
      </div>
      {noTex && <div className="notice err lx-note" role="alert"><SIcon name="warn" size={16} /><div><b>TeX is not installed on this computer.</b> {tex!.hint} Then press Compile.</div></div>}
      {!native && !hasConsent() && <div className="lx-note info"><SIcon name="help" size={16} /><div>The browser version downloads a TeX engine (about 40 MB, kept after the first time) when you first compile. Your document stays on your device. The <a href="/download/">desktop app</a> uses the TeX on your computer instead.</div></div>}
      <div className="lx-tabsbar" role="tablist" aria-label="Panels">{(["files", "editor", "pdf"] as const).map((p) => <button key={p} role="tab" aria-selected={pane === p} onClick={() => setPane(p)}>{p === "files" ? "Files" : p === "editor" ? "Source" : "PDF"}</button>)}</div>
      <div className="lx-body" ref={body} style={{ ["--split" as string]: `${split * 100}%` }}>
        <FilesPanel files={files} current={current} main={main} outline={heads} words={words} errorsByFile={errorsByFile}
          onOpen={openPath} onNew={(p) => { if (p in files) return false; addFile(p, { text: /\.bib$/i.test(p) ? "" : /\.tex$/i.test(p) ? `% ${p}\n` : "" }); setCurrent(p); return true; }}
          onRename={rename} onDelete={del} onMain={(p) => { setMain(p); rev.current++; }} onUpload={(l) => void upload(l)} onDownload={(p) => void downloadFile(p)} onGoto={(l) => { if (view.current) gotoLine(view.current, l); }} />
        <div className="lx-editor">
          <div className="lx-edbar"><span className="lx-cur" title={current}>{current}{current === main && <i className="lx-main">main</i>}</span></div>
          {isText ? <div className="lx-cm" ref={host} aria-label={`Source of ${current}`} />
            : <div className="lx-binary">{imgSrc ? <img src={imgSrc} alt={current} /> : <p>{baseOf(current)} is not a text file ({((files[current]?.bytes?.length ?? 0) / 1024).toFixed(0)} KB). Use it in your document with <code>\includegraphics{"{" + current + "}"}</code>.</p>}</div>}
        </div>
        <div className="lx-split" role="separator" aria-orientation="vertical" aria-label="Resize the PDF preview" aria-valuemin={25} aria-valuemax={75} aria-valuenow={Math.round(split * 100)} tabIndex={0} onPointerDown={dragSplit} onKeyDown={(e) => { if (e.key === "ArrowLeft") setSplit((s) => Math.max(0.25, s - 0.03)); if (e.key === "ArrowRight") setSplit((s) => Math.min(0.75, s + 0.03)); }} />
        <PdfPreview bytes={pdf} busy={!!status} onDownload={() => void downloadPdf()} />
      </div>
      <LogPanel diagnostics={out?.diagnostics ?? []} log={out?.log ?? ""} message={out?.message} open={logOpen} onToggle={() => setLogOpen((v) => !v)} onJump={jump} status={status} tool={out?.tool} ms={out?.ms} hasPdf={!!pdf} />

      {dialog === "templates" && <Dialog title="Start a new project" onClose={() => setDialog(null)} wide>
        <div className="lx-tpls">{TEMPLATES.map((t) => <button key={t.id} className="lx-tpl" onClick={() => guard(() => loadTemplate(t))}><b>{t.name}</b><span>{t.blurb}</span></button>)}</div>
        <div className="row-flex gap-2"><label className="btn btn-secondary btn-sm" style={{ cursor: "pointer" }}><SIcon name="upload" size={16} />Open a ZIP or .tex file<input type="file" accept=".zip,.tex" hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; setDialog(null); if (f.length) void upload(f); }} /></label></div></Dialog>}
      {dialog === "consent" && <Dialog title="Compile in your browser" onClose={() => setDialog(null)}>
        <p className="muted">Your document is compiled by a TeX engine that runs in this page. The first time, the engine (about 40 MB) and the LaTeX packages your document uses are downloaded from <b>packages.siglum.org</b> and cached on this device. <b>Your document is never sent anywhere.</b></p>
        <p className="muted">The desktop app skips this and compiles with the TeX on your computer.</p>
        <footer><span className="grow" /><button className="btn btn-ghost" onClick={() => setDialog(null)}>Not now</button><button className="btn btn-primary" onClick={() => { giveConsent(); setDialog(null); void doCompile({ force: true }); }}>Download and compile</button></footer></Dialog>}
      {dialog === "replace" && <Dialog title="Replace this project?" onClose={() => { setDialog(null); setPendingReplace(null); }}>
        <p className="muted">You have changed “{name}”. Starting something else replaces it here. Download the project first if you want to keep it.</p>
        <footer><button className="btn btn-secondary" onClick={() => void downloadZip()}>Download ZIP</button><span className="grow" /><button className="btn btn-ghost" onClick={() => { setDialog(null); setPendingReplace(null); }}>Cancel</button><button className="btn btn-primary" onClick={() => { const go = pendingReplace; setDialog(null); setPendingReplace(null); go?.(); }}>Replace</button></footer></Dialog>}
      {dialog === "help" && <Dialog title="LaTeX editor" onClose={() => setDialog(null)}>
        <dl className="keys">{[["Compile", "Ctrl/⌘ Enter"], ["Bold · Italic · Underline", "Ctrl/⌘ B · I · U"], ["Inline maths", "Ctrl/⌘ Shift M"], ["Comment line", "Ctrl/⌘ /"], ["Find and replace", "Ctrl/⌘ F"], ["Complete a command", "Tab or Enter"], ["Close \\begin{…}", "Enter after it"], ["Jump to an error", "Click it in Problems"]].map(([a, b]) => <div key={a}><dt>{a}</dt><dd><kbd className="kbd">{b}</kbd></dd></div>)}</dl>
        <p className="faint" style={{ fontSize: "var(--t-xs)" }}>Type <code>\</code> for commands, <code>\ref{"{"}</code> for your labels, <code>\cite{"{"}</code> for keys from your .bib files. {native ? `Compiles with the TeX on this computer${tex?.found ? ` (${tex.tool})` : ""}.` : "Compiles in your browser with a WebAssembly TeX."}</p></Dialog>}
    </div>
  );
}

function Dialog({ title, children, onClose, wide }: { title: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  return <div className="dlg-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className="dlg" role="dialog" aria-modal="true" aria-label={title} style={wide ? { width: "min(720px,100%)" } : undefined}><header><h2>{title}</h2><button className="icon-btn" aria-label="Close" onClick={onClose}><SIcon name="close" /></button></header>{children}</div></div>;
}
