"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PDFDocument } from "pdf-lib";
import { exportPdf, listFormFields, type Annot, type EditDoc, type FieldValue, type FormFieldInfo, type PageSpec } from "@flick/tools/src/pdf-edit";
import { DropZone } from "../dropzone";
import { TryOne, toFile } from "../mini/kit";
import { useApp } from "../app";
import { SIcon, type StudioIcon } from "../studio/icons";
import { useHistory } from "../studio/history";
import { platform } from "@/lib/platform";
import { takePending } from "@/lib/files";
import { DEFAULTS, TOOL_KEY, TOOL_LABEL, moveAnnot, uid, type Defaults, type Tool } from "./model";
import { PageView, type PageApi, type Stamp } from "./page-view";
import { PropsBar } from "./props";
import { loadSource, type Source } from "./source";
import { SignatureDialog, type SigResult } from "./signature";
import { Thumbs } from "./thumbs";
import { rasterPage, rasterText } from "./raster-text";

interface Doc { pages: PageSpec[]; annots: Annot[] }
const TOOLS: { id: Tool; icon: StudioIcon }[] = [
  { id: "select", icon: "select" }, { id: "edit", icon: "edit" }, { id: "text", icon: "text" }, { id: "cover", icon: "cover" }, { id: "redact", icon: "redact" }, { id: "highlight", icon: "highlight" }, { id: "underline", icon: "underline" }, { id: "strike", icon: "strike" },
  { id: "pen", icon: "pen" }, { id: "rect", icon: "rect" }, { id: "ellipse", icon: "ellipse" }, { id: "line", icon: "line" }, { id: "arrow", icon: "arrow" }, { id: "image", icon: "image" }, { id: "sign", icon: "sign" },
];
const MIN_ZOOM = 0.25, MAX_ZOOM = 4;
const baseName = (n: string) => n.replace(/\.pdf$/i, "");
const specsOf = (s: Source, docIndex: number): PageSpec[] => s.sizes.map((_, i) => ({ id: uid(), src: { doc: docIndex, page: i }, rotate: 0 }));

export function PdfEditor({ heading, blurb }: { heading?: string; blurb?: string }) {
  const { toast } = useApp();
  const hist = useHistory<Doc>({ pages: [], annots: [] });
  const doc = hist.value;
  const [sources, setSources] = useState<(Source | null)[]>([]);
  const [tool, setToolState] = useState<Tool>("select"), [defaults, setDefaults] = useState<Defaults>(DEFAULTS);
  const [selected, setSelected] = useState<string | null>(null), [editing, setEditing] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1), [fit, setFit] = useState(true), [current, setCurrent] = useState(0);
  const [fields, setFields] = useState<FormFieldInfo[]>([]), [values, setValues] = useState<Record<string, FieldValue>>({}), [flatten, setFlatten] = useState(false), [showFields, setShowFields] = useState(true);
  const [stamp, setStamp] = useState<Stamp | null>(null), [sig, setSig] = useState(false), [help, setHelp] = useState(false), [thumbs, setThumbs] = useState(true);
  const [locked, setLocked] = useState<{ name: string; bytes: Uint8Array } | null>(null), [pwErr, setPwErr] = useState("");
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null), [dirty, setDirty] = useState(false), [confirm, setConfirm] = useState<File[] | null>(null);
  const scroller = useRef<HTMLDivElement>(null), imageInput = useRef<HTMLInputElement>(null), addInput = useRef<HTMLInputElement>(null), clip = useRef<Annot[]>([]);
  const name = sources[0]?.name ?? "document.pdf";

  const sizeOf = useCallback((s: PageSpec) => (s.src ? sources[s.src.doc]?.sizes[s.src.page] ?? { w: 595, h: 842 } : s.blank ?? { w: 595.28, h: 841.89 }), [sources]);
  const latest = useRef({ doc, sources, selected, editing, tool, defaults, sizeOf, zoom, fit });
  latest.current = { doc, sources, selected, editing, tool, defaults, sizeOf, zoom, fit };

  const setTool = useCallback((t: Tool) => { setToolState(t); setEditing(null); if (t !== "select") setSelected(null); if (t !== "image" && t !== "sign") setStamp(null); }, []);
  const mark = useCallback(<T,>(fn: () => T) => { setDirty(true); return fn(); }, []);

  // ----- opening files -----
  const openFile = useCallback(async (file: { name: string; bytes: Uint8Array }) => {
    setBusy("Opening"); setError(null);
    try {
      const src = await loadSource(0, file.name, file.bytes);
      let ff: FormFieldInfo[] = [];
      try { ff = listFormFields(await PDFDocument.load(file.bytes, { updateMetadata: false })); } catch { /* damaged form: edit without it */ }
      sources.forEach((s) => (s?.pdf as { destroy?: () => void } | undefined)?.destroy?.());
      setSources([src]); hist.reset({ pages: specsOf(src, 0), annots: [] }); setFields(ff); setValues({}); setSelected(null); setEditing(null); setToolState("select"); setStamp(null); setDirty(false); setCurrent(0); setFit(true); setFlatten(false);
    } catch (e) {
      const { hasEncryptEntry } = await import("@flick/tools/src/more/pdf-qpdf");
      if (hasEncryptEntry(file.bytes)) { setLocked({ name: file.name, bytes: file.bytes }); setPwErr(""); } else setError((e as Error).message);
    }
    finally { setBusy(null); }
  }, [hist, sources]);
  const submitPassword = async (pw: string) => {
    if (!locked) return;
    setBusy("Unlocking"); setPwErr("");
    try { const { unlock } = await import("@flick/tools/src/more/pdf-qpdf"), r = await unlock(locked.bytes, pw), name = locked.name; setLocked(null); await openFile({ name, bytes: r.bytes }); }
    catch (e) { setPwErr((e as Error).message); setBusy(null); }
  };
  const openFiles = useCallback(async (list: File[], force = false) => {
    const f = list.find((x) => /\.pdf$/i.test(x.name) || x.type === "application/pdf") ?? list[0]; if (!f) return;
    if (dirty && sources[0] && !force) { setConfirm([f]); return; }
    setBusy("Opening");
    try { await openFile({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); } catch { setError(`${f.name} could not be read.`); setBusy(null); }
  }, [dirty, openFile, sources]);
  useEffect(() => { const p = takePending(); const f = p.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name)); if (f) void openFile({ name: f.name, bytes: f.bytes.length ? f.bytes : new Uint8Array(0) }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const addPdf = async (f: File | undefined) => {
    if (!f) return; setBusy("Adding pages");
    try {
      const idx = latest.current.sources.length, s = await loadSource(idx, f.name, new Uint8Array(await f.arrayBuffer()));
      setSources((cur) => [...cur, s]); hist.set((d) => ({ ...d, pages: [...d.pages, ...specsOf(s, idx)] })); setDirty(true); toast(`Added ${s.sizes.length} page${s.sizes.length === 1 ? "" : "s"} from ${f.name}`);
    } catch (e) { toast((e as Error).message); } finally { setBusy(null); }
  };

  // ----- annotation operations (stable api for the memoised pages) -----
  const api: PageApi = useMemo(() => ({
    select: (id) => setSelected(id),
    edit: (id, unless?: string) => { if (id === null && unless && latest.current.editing !== unless) return; setEditing(id); },
    create: (a, o) => { const list = Array.isArray(a) ? a : [a]; hist.set((d) => ({ ...d, annots: [...d.annots, ...list] })); setDirty(true); const last = list[list.length - 1]!; setSelected(o?.edit ? last.id : o?.keepTool ? null : last.id); setEditing(o?.edit ? last.id : null); if (!o?.keepTool) setToolState("select"); },
    live: (id, fn) => hist.live((d) => ({ ...d, annots: d.annots.map((x) => (x.id === id ? fn(x) : x)) })),
    settle: () => { hist.settle(); setDirty(true); },
    commit: (id, fn) => { hist.set((d) => ({ ...d, annots: d.annots.map((x) => (x.id === id ? fn(x) : x)) })); setDirty(true); },
    remove: (id) => { hist.set((d) => ({ ...d, annots: d.annots.filter((x) => x.id !== id) })); setSelected((s) => (s === id ? null : s)); setDirty(true); },
    setField: (n, v) => { setValues((cur) => ({ ...cur, [n]: v })); setDirty(true); },
    toolDone: () => setToolState("select"),
  } as PageApi), [hist]);

  const sel = doc.annots.find((a) => a.id === selected) ?? null;
  const patchSelected = (p: Record<string, unknown>) => { if (sel) api.commit(sel.id, (a) => ({ ...a, ...p }) as Annot); };
  const duplicate = useCallback((list: Annot[], offset = 12) => { if (!list.length) return; const copies = list.map((a) => ({ ...moveAnnot(a, offset, offset), id: uid() })); hist.set((d) => ({ ...d, annots: [...d.annots, ...copies] })); setSelected(copies[copies.length - 1]!.id); setDirty(true); }, [hist]);
  const arrange = (toFront: boolean) => { if (!sel) return; hist.set((d) => { const rest = d.annots.filter((a) => a.id !== sel.id); return { ...d, annots: toFront ? [...rest, sel] : [sel, ...rest] }; }); };
  const removeSel = useCallback(() => { const s = latest.current.selected; if (s) { api.remove(s); } }, [api]);

  // ----- page operations -----
  const pageOps = {
    move: (from: number, to: number) => hist.set((d) => { const p = [...d.pages]; const [m] = p.splice(from, 1); p.splice(to, 0, m!); return { ...d, pages: p }; }),
    rotate: (i: number, deg: 90 | -90) => hist.set((d) => ({ ...d, pages: d.pages.map((p, k) => (k === i ? { ...p, rotate: (((p.rotate + deg) % 360) + 360) % 360 } : p)) })),
    remove: (i: number) => { if (doc.pages.length < 2) return; const id = doc.pages[i]!.id; hist.set((d) => ({ pages: d.pages.filter((p) => p.id !== id), annots: d.annots.filter((a) => a.page !== id) })); setSelected(null); },
    duplicate: (i: number) => hist.set((d) => {
      const src = d.pages[i]!, nid = uid(), p = [...d.pages]; p.splice(i + 1, 0, { ...src, id: nid });
      return { pages: p, annots: [...d.annots, ...d.annots.filter((a) => a.page === src.id).map((a) => ({ ...a, id: uid(), page: nid }))] };
    }),
    blank: (i: number) => hist.set((d) => { const s = latest.current.sizeOf(d.pages[i]!), p = [...d.pages]; p.splice(i + 1, 0, { id: uid(), src: null, rotate: 0, blank: { w: s.w, h: s.h } }); return { ...d, pages: p }; }),
  };
  useEffect(() => { if (dirty || true) setDirty((x) => x); }, []);

  // ----- zoom, current page -----
  const widest = useMemo(() => Math.max(1, ...doc.pages.map((s) => { const z = sizeOf(s); return s.rotate === 90 || s.rotate === 270 ? z.h : z.w; })), [doc.pages, sizeOf]);
  useEffect(() => {
    const el = scroller.current; if (!el || !fit) return;
    const f = () => setZoom(Math.min(1.6, Math.max(MIN_ZOOM, (el.clientWidth - 48) / widest)));
    f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect();
  }, [fit, widest, sources.length, thumbs]);
  const zoomBy = (f: number) => { setFit(false); setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, +(z * f).toFixed(3)))); };
  useEffect(() => {
    const el = scroller.current; if (!el) return; let raf = 0;
    const f = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
      const mid = el.getBoundingClientRect().top + el.clientHeight * 0.35; let best = 0, bd = Infinity;
      el.querySelectorAll<HTMLElement>(".pv-page").forEach((n, i) => { const r = n.getBoundingClientRect(), d = mid < r.top ? r.top - mid : mid > r.bottom ? mid - r.bottom : 0; if (d < bd) { bd = d; best = i; } });
      setCurrent(best);
    }); };
    el.addEventListener("scroll", f, { passive: true }); f(); return () => { el.removeEventListener("scroll", f); cancelAnimationFrame(raf); };
  }, [doc.pages.length]);
  const goTo = (i: number) => { scroller.current?.querySelectorAll<HTMLElement>(".pv-page")[i]?.scrollIntoView({ block: "start", behavior: "smooth" }); setCurrent(i); };

  // ----- stamps: images and signatures -----
  const pickImage = async (f: File | undefined) => {
    if (!f) return;
    try {
      let bytes = new Uint8Array(await f.arrayBuffer()), mime: "image/png" | "image/jpeg" = f.type === "image/jpeg" ? "image/jpeg" : "image/png";
      const bmp = await createImageBitmap(new Blob([bytes as BlobPart]));
      if (f.type !== "image/png" && f.type !== "image/jpeg") { const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; c.getContext("2d")!.drawImage(bmp, 0, 0); const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png")); if (!b) throw new Error("convert"); bytes = new Uint8Array(await b.arrayBuffer()); mime = "image/png"; }
      const s = Math.min(1, 240 / Math.max(bmp.width, bmp.height));
      setStamp({ data: bytes, mime, w: Math.max(8, bmp.width * s), h: Math.max(8, bmp.height * s) }); setToolState("image"); setSelected(null); toast("Click on the page where the picture should go");
    } catch { toast("That file could not be read as a picture."); }
  };
  const onSig = (r: SigResult) => { const s = Math.min(1, 190 / r.w); setStamp({ data: r.data, mime: "image/png", w: r.w * s, h: r.h * s }); setToolState("sign"); setSig(false); setSelected(null); toast("Click on the page where the signature should go"); };
  const pickTool = (t: Tool) => { if (t === "image") { imageInput.current?.click(); return; } if (t === "sign") { setSig(true); return; } setTool(t); };

  // ----- saving -----
  const download = useCallback(async () => {
    const L = latest.current; if (!L.sources[0]) return;
    setBusy("Saving"); setError(null);
    try {
      const changed: Record<string, FieldValue> = {};
      for (const f of fields) if (f.name in values && JSON.stringify(values[f.name]) !== JSON.stringify(f.value)) changed[f.name] = values[f.name]!;
      const ed: EditDoc = { pages: L.doc.pages, annots: L.doc.annots, fields: changed, flatten };
      const r = await exportPdf(L.sources.map((s) => s!.bytes), ed, { rasterText: (a) => rasterText(a), rasterizePage: (d, p, boxes) => rasterPage(L.sources[d]!, p, boxes) });
      await platform.saveFile(`${baseName(L.sources[0].name)}-edited.pdf`, "application/pdf", r.bytes);
      setDirty(false); toast(r.warnings.length ? r.warnings[0]! : `Saved ${r.pages} page${r.pages === 1 ? "" : "s"}`);
    } catch (e) { setError((e as Error).message || "Could not save the PDF."); }
    finally { setBusy(null); }
  }, [fields, values, flatten, toast]);

  // ----- keyboard -----
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (sig || confirm) return;
      const L = latest.current, mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (!L.sources[0]) return;
      if (mod && k === "z") { e.preventDefault(); e.shiftKey ? hist.redo() : hist.undo(); return; }
      if (mod && k === "y") { e.preventDefault(); hist.redo(); return; }
      if (mod && k === "s") { e.preventDefault(); void download(); return; }
      if (mod && k === "d") { e.preventDefault(); const a = L.doc.annots.find((x) => x.id === L.selected); if (a) duplicate([a]); return; }
      if (mod && k === "c") { const a = L.doc.annots.find((x) => x.id === L.selected); if (a) { clip.current = [a]; } return; }
      if (mod && k === "v") { if (clip.current.length) { e.preventDefault(); const pg = L.doc.pages[current]?.id; const list = clip.current.map((a) => ({ ...moveAnnot(a, 12, 12), id: uid(), page: pg ?? a.page })); hist.set((d) => ({ ...d, annots: [...d.annots, ...list] })); setSelected(list[list.length - 1]!.id); clip.current = list; setDirty(true); } return; }
      if (mod && (k === "=" || k === "+")) { e.preventDefault(); zoomBy(1.2); return; }
      if (mod && k === "-") { e.preventDefault(); zoomBy(1 / 1.2); return; }
      if (mod && k === "0") { e.preventDefault(); setFit(true); return; }
      if (mod || e.altKey) return;
      if (e.key === "Escape") { if (L.editing) setEditing(null); else if (L.selected) setSelected(null); else setTool("select"); return; }
      if (e.key === "Delete" || e.key === "Backspace") { if (L.selected) { e.preventDefault(); removeSel(); } return; }
      if (e.key === "?") { setHelp((v) => !v); return; }
      if (e.key.startsWith("Arrow") && L.selected) {
        e.preventDefault(); const st = e.shiftKey ? 10 : 1, dx = e.key === "ArrowLeft" ? -st : e.key === "ArrowRight" ? st : 0, dy = e.key === "ArrowUp" ? -st : e.key === "ArrowDown" ? st : 0;
        hist.set((d) => ({ ...d, annots: d.annots.map((a) => (a.id === L.selected ? moveAnnot(a, dx, dy) : a)) })); setDirty(true); return;
      }
      if (e.key === "Enter" && L.selected) { const a = L.doc.annots.find((x) => x.id === L.selected); if (a?.kind === "text") { e.preventDefault(); setEditing(a.id); } return; }
      const hit = (Object.entries(TOOL_KEY) as [Tool, string][]).find(([, key]) => key.toLowerCase() === k);
      if (hit) { e.preventDefault(); pickTool(hit[0]); }
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist, download, duplicate, removeSel, sig, confirm, current]);
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } }; window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h); }, [dirty]);

  // ----- render -----
  if (!sources[0]) return (
    <div className="st st-empty">
      <div className="st-hero">
        <h1 className="page-title">{heading ?? "PDF Editor"}</h1>
        <p className="muted">{blurb ?? "Edit text, whiteout, highlight, draw, sign, fill forms, and rearrange pages. Your file never leaves this device."}</p>
        <DropZone multiple={false} accept="application/pdf,.pdf" title={busy ? "Opening…" : "Drop a PDF to edit"} hint="PDF · up to 200 MB" onFiles={(f) => void openFiles(f, true)} />
        {!busy && <TryOne make={() => import("@flick/tools/src/example-files").then((m) => m.exampleFile("pdf")).then(toFile)} use={(f) => void openFiles([f], true)}>Try it with a sample PDF</TryOne>}
        {error && <div className="notice err" role="alert"><div><div style={{ fontWeight: 500 }}>That didn’t work</div><pre>{error}</pre></div></div>}
      </div>
      {locked && <PasswordDialog name={locked.name} error={pwErr} busy={busy === "Unlocking"} onSubmit={(pw) => void submitPassword(pw)} onClose={() => { setLocked(null); setPwErr(""); }} />}
    </div>
  );

  const total = doc.pages.length, pct = Math.round(zoom * 100);
  return (
    <div className="st" data-tool={tool}>
      <div className="st-bar" role="toolbar" aria-label="Tools">
        <div className="st-file" title={name}><SIcon name="file" size={16} /><span>{name}</span>{dirty && <i className="st-dot" title="Unsaved changes" aria-label="Unsaved changes" />}</div>
        <div className="st-grp"><button className="icon-btn" onClick={hist.undo} disabled={!hist.canUndo} aria-label="Undo" title="Undo (Ctrl/⌘ Z)"><SIcon name="undo" /></button><button className="icon-btn" onClick={hist.redo} disabled={!hist.canRedo} aria-label="Redo" title="Redo (Ctrl/⌘ Shift Z)"><SIcon name="redo" /></button></div>
        <div className="st-tools">
          {TOOLS.map((t) => <button key={t.id} type="button" className="st-tool" aria-pressed={tool === t.id} aria-label={TOOL_LABEL[t.id]} aria-keyshortcuts={TOOL_KEY[t.id]} onClick={() => pickTool(t.id)} title={`${TOOL_LABEL[t.id]}${TOOL_KEY[t.id] ? ` (${TOOL_KEY[t.id]})` : ""}`}><SIcon name={t.icon} size={18} /><span>{TOOL_LABEL[t.id]}</span></button>)}
        </div>
        <div className="st-grp st-zoom">
          <button className="icon-btn" onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out" title="Zoom out"><SIcon name="zoomOut" /></button>
          <button className="st-pct" onClick={() => setFit(true)} aria-label={`Zoom ${pct}%. Fit to width`} title="Fit to width">{pct}%</button>
          <button className="icon-btn" onClick={() => zoomBy(1.2)} aria-label="Zoom in" title="Zoom in"><SIcon name="zoomIn" /></button>
        </div>
        <div className="st-grp"><button className="icon-btn" onClick={() => setThumbs((v) => !v)} aria-pressed={thumbs} aria-label="Show pages" title="Pages"><SIcon name="pages" /></button><button className="icon-btn" onClick={() => setHelp(true)} aria-label="Shortcuts and help" title="Help (?)"><SIcon name="help" /></button></div>
        <button className="btn btn-secondary btn-sm" onClick={() => document.getElementById("pdf-open-input")?.click()}><SIcon name="open" size={16} />Open</button>
        <input id="pdf-open-input" type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void openFiles(f); }} />
        <button className="btn btn-primary btn-sm" onClick={() => void download()} disabled={!!busy}><SIcon name="download" size={16} />{busy === "Saving" ? "Saving…" : "Download"}</button>
      </div>
      <PropsBar tool={tool} defaults={defaults} setDefaults={setDefaults} selected={sel} patch={patchSelected} actions={{ duplicate: () => sel && duplicate([sel]), front: () => arrange(true), back: () => arrange(false), remove: removeSel }} />
      {fields.length > 0 && (
        <div className="st-forms" role="group" aria-label="Form"><SIcon name="form" size={16} /><span><b>{fields.length}</b> form field{fields.length === 1 ? "" : "s"} — click a field on the page to fill it.</span><span className="grow" />
          <label className="checkrow"><input type="checkbox" checked={showFields} onChange={(e) => setShowFields(e.target.checked)} />Show fields</label>
          <label className="checkrow"><input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} />Flatten when saving</label></div>
      )}
      {error && <div className="notice err st-err" role="alert"><div>{error}</div><button className="icon-btn" aria-label="Dismiss" onClick={() => setError(null)}><SIcon name="close" size={16} /></button></div>}
      <div className="st-body" data-thumbs={thumbs}>
        {thumbs && <Thumbs pages={doc.pages} sources={sources} sizeOf={sizeOf} current={current} onGo={goTo} onMove={pageOps.move} onRotate={pageOps.rotate} onDelete={pageOps.remove} onDuplicate={pageOps.duplicate} onBlank={pageOps.blank} onAddPdf={() => addInput.current?.click()} />}
        <div className="st-scroll" ref={scroller} role="document" aria-label="Pages">
          <div className="st-pages">
            {doc.pages.map((s, i) => {
              const sp = s.src ? sources[s.src.doc] ?? null : null, srcPage = s.src?.page ?? 0;
              return <PageView key={s.id} spec={s} number={i + 1} size={sizeOf(s)} zoom={zoom} source={sp} srcPage={srcPage} tool={tool} defaults={defaults}
                annots={doc.annots.filter((a) => a.page === s.id)} selected={selected} editing={editing} fields={s.src?.doc === 0 ? fields.filter((f) => f.widgets.some((w) => w.page === srcPage)) : []} values={values} showFields={showFields} stamp={stamp} api={api} />;
            })}
          </div>
        </div>
        <div className="st-status" aria-live="polite">Page {Math.min(current + 1, total)} of {total}{busy && busy !== "Saving" ? ` · ${busy}…` : ""}</div>
      </div>
      <input ref={imageInput} type="file" accept="image/*" hidden onChange={(e) => { void pickImage(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={addInput} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { void addPdf(e.target.files?.[0]); e.target.value = ""; }} />
      {locked && <PasswordDialog name={locked.name} error={pwErr} busy={busy === "Unlocking"} onSubmit={(pw) => void submitPassword(pw)} onClose={() => { setLocked(null); setPwErr(""); }} />}
      {sig && <SignatureDialog onDone={onSig} onClose={() => setSig(false)} />}
      {help && <HelpDialog onClose={() => setHelp(false)} />}
      {confirm && (
        <div className="dlg-scrim"><div className="dlg" role="alertdialog" aria-modal="true" aria-label="Replace the open PDF?"><header><h2>Replace the open PDF?</h2></header>
          <p className="muted">You have changes that are not downloaded yet. Opening “{confirm[0]!.name}” discards them.</p>
          <footer><span className="grow" /><button className="btn btn-ghost" onClick={() => setConfirm(null)}>Keep editing</button><button className="btn btn-primary" onClick={() => { const f = confirm; setConfirm(null); void openFiles(f, true); }}>Discard and open</button></footer></div></div>
      )}
    </div>
  );
}

function PasswordDialog({ name, error, busy, onSubmit, onClose }: { name: string; error: string; busy: boolean; onSubmit: (pw: string) => void; onClose: () => void }) {
  const [pw, setPw] = useState("");
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  return (
    <div className="dlg-scrim"><form className="dlg" role="dialog" aria-modal="true" aria-label="This PDF needs a password" onSubmit={(e) => { e.preventDefault(); onSubmit(pw); }}>
      <header><h2>This PDF needs a password</h2><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><SIcon name="close" /></button></header>
      <p className="muted">“{name}” is protected. Type its password to edit it. The password stays on this device and the saved copy will not be protected.</p>
      <input className="input" type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" aria-label="Password" autoComplete="off" />
      {error && <p className="dlg-err" role="alert">{error}</p>}
      <footer><span className="grow" /><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy || !pw}>{busy ? "Unlocking…" : "Unlock and open"}</button></footer>
    </form></div>
  );
}

function HelpDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "?") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  const mod = typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "⌘" : "Ctrl";
  const rows: [string, string][] = [["Select / move", "V"], ["Edit existing text", "E"], ["Add text", "T"], ["Whiteout · Redact", "W · X"], ["Highlight", "H"], ["Draw", "P"], ["Rectangle · Ellipse", "R · O"], ["Line · Arrow", "L · A"], ["Image · Signature", "I · S"],
    ["Undo · Redo", `${mod} Z · ${mod} Shift Z`], ["Duplicate", `${mod} D`], ["Copy · Paste", `${mod} C · ${mod} V`], ["Delete", "Del"], ["Nudge (×10)", "Arrows (Shift)"], ["Edit selected text", "Enter"], ["Stop · Deselect", "Esc"], ["Zoom", `${mod} + / − / 0`], ["Download", `${mod} S`]];
  return (
    <div className="dlg-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className="dlg" role="dialog" aria-modal="true" aria-label="Help"><header><h2>Shortcuts</h2><button className="icon-btn" aria-label="Close" onClick={onClose}><SIcon name="close" /></button></header>
      <dl className="keys">{rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd><kbd className="kbd">{b}</kbd></dd></div>)}</dl>
      <p className="faint" style={{ fontSize: "var(--t-xs)" }}>Edit existing text replaces the line with a box in a matching standard font (Helvetica, Times or Courier). Whiteout hides what is under it but does not remove it; to remove text for good, use the Redact PDF tool.</p></div></div>
  );
}
