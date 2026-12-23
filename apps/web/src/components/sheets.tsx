"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FileInput, Options, OutputFile, ToolOutput } from "@flick/core";
import { BACKDROPS } from "@flick/tools/src/image";
import { PixelIcon } from "./pixel";
import { ProgressDisc } from "./wheel";
import { Field } from "./tool-view";
import { motionAllowed } from "./pixel";
import { getTool } from "@/lib/catalog";
import { downloadOutput, downloadZip } from "@/lib/files";
import { isCancel, runTool, type Run } from "@/lib/runner";
import { runEach } from "@/lib/run-each";
import { RAN_EVENT } from "@/lib/support";
import { formatBytes } from "@/lib/format";
import { platform, desktop } from "@/lib/platform";
import { errMsg, saveNextTo } from "@/lib/desktop";
import type { QuickAction } from "@/lib/actions";

const blobUrl = (b: Uint8Array, mime: string) => URL.createObjectURL(new Blob([b as BlobPart], { type: mime }));
const isImg = (m: string) => m.startsWith("image/") && !m.includes("svg");
function useObjectUrls(files: { bytes: Uint8Array; type?: string; mime?: string }[]) {
  const [urls, setUrls] = useState<(string | null)[]>(() => files.map(() => null));
  useEffect(() => { // created and revoked in the same effect, so strict-mode remounts never leave a dead URL behind
    const made = files.map((f) => (isImg(f.type ?? f.mime ?? "") ? blobUrl(f.bytes, f.type ?? f.mime ?? "") : null)); setUrls(made);
    return () => made.forEach((u) => u && URL.revokeObjectURL(u));
  }, [files]);
  return urls.length === files.length ? urls : files.map(() => null);
}

/** One tool run at a time; a newer run cancels the older one. */
function useToolRun(toolId: string) {
  const [out, setOut] = useState<ToolOutput | null>(null), [err, setErr] = useState<string | null>(null), [running, setRunning] = useState(false), [prog, setProg] = useState(0);
  const run = useRef<Run | null>(null), seq = useRef(0);
  const start = useCallback(async (files: FileInput[], options: Options) => {
    run.current?.cancel(); const mine = ++seq.current; setRunning(true); setErr(null); setProg(0);
    const t = getTool(toolId), textual = (f: FileInput) => !/^(image|audio|video)\//.test(f.type) && f.type !== "application/pdf" && f.type !== "application/zip";
    // Tools that work on text get the file's contents as text; the rest get the files.
    const one = (list: FileInput[], done: number, of: number) => {
      const input = t?.accepts.text && list.length === 1 && textual(list[0]!) ? { text: new TextDecoder().decode(list[0]!.bytes.slice(0, 5_000_000)) } : { files: list };
      const r = runTool(toolId, input, options, (p) => mine === seq.current && setProg((done + p) / of)); run.current = r;
      return r.promise;
    };
    const work = () => files.length > (t?.accepts.max ?? 1)
      ? runEach(files, EXT[toolId] ?? ".txt", (f, i) => (mine === seq.current ? one([f], i, files.length) : Promise.reject(Object.assign(new Error("Cancelled"), { name: "AbortError" }))))
      : one(files, 0, 1);
    try { const o = await work(); if (mine === seq.current) { setOut(o); setRunning(false); window.dispatchEvent(new Event(RAN_EVENT)); } return o; }
    catch (e) { if (isCancel(e)) return null; if (mine === seq.current) { setErr((e as Error).message); setOut(null); setRunning(false); } return null; }
  }, [toolId]);
  useEffect(() => () => run.current?.cancel(), []);
  return { out, err, running, prog, start, cancel: () => { seq.current++; run.current?.cancel(); setRunning(false); }, reset: () => { setOut(null); setErr(null); } };
}

/* ---------- previews of files and results ---------- */
interface Blobish { name: string; mime: string; bytes: Uint8Array }
const asBlobish = (f: FileInput): Blobish => ({ name: f.name, mime: f.type, bytes: f.bytes });
const isText = (b: Blobish) => b.mime.startsWith("text/") || /json|xml|yaml|csv/.test(b.mime) || /\.(txt|md|json|csv|tsv|ya?ml|xml|html|log)$/i.test(b.name);
function usePdfPages(files: Blobish[]): number | null {
  const [n, setN] = useState<number | null>(null), f = files.find((x) => x.mime === "application/pdf" || /\.pdf$/i.test(x.name));
  useEffect(() => {
    setN(null); if (!f) return; let live = true;
    void import("pdf-lib").then(({ PDFDocument }) => PDFDocument.load(f.bytes, { ignoreEncryption: true, updateMetadata: false })).then((d) => live && setN(d.getPageCount())).catch(() => {});
    return () => { live = false; };
  }, [f]);
  return n;
}
function useDims(f: Blobish | undefined, url: string | null | undefined) {
  const [d, setD] = useState("");
  useEffect(() => { setD(""); if (!url || !f) return; const im = new Image(); im.onload = () => setD(`${im.naturalWidth}×${im.naturalHeight}`); im.src = url; }, [url, f]);
  return d;
}
/** A picture of whatever the files are: the image itself, a PDF page count, the first lines of text, or a file count. */
function Thumb({ files, text }: { files: Blobish[]; text?: string }) {
  const [url] = useObjectUrls(useMemo(() => files.slice(0, 1).map((f) => ({ bytes: f.bytes, mime: f.mime })), [files])), pages = usePdfPages(files);
  const txt = text ?? (files[0] && isText(files[0]) ? new TextDecoder().decode(files[0].bytes.slice(0, 1500)) : undefined);
  if (url) return /* eslint-disable-next-line @next/next/no-img-element */ <img src={url} alt={files[0]?.name ?? "Preview"} />;
  if (files.some((f) => f.mime === "application/pdf" || /\.pdf$/i.test(f.name))) return <div className="ba-big opreview-big"><PixelIcon name="file" size={32} /><b>{pages === null ? "…" : pages}</b><span>{pages === 1 ? "page" : "pages"}</span></div>;
  if (txt !== undefined) return <pre>{txt.split("\n").slice(0, 8).join("\n")}</pre>;
  return <div className="ba-big opreview-big"><PixelIcon name="files" size={32} /><b>{files.length}</b><span>{files.length === 1 ? "file" : "files"}</span></div>;
}
function Fig({ label, files, text, busy, size, extra, note }: { label: string; files: Blobish[] | null; text?: string; busy?: boolean; size: number; extra?: string; note?: string }) {
  const [url] = useObjectUrls(useMemo(() => (files ?? []).slice(0, 1).map((f) => ({ bytes: f.bytes, mime: f.mime })), [files])), dims = useDims(files?.[0], url);
  return (
    <figure>
      <div className="ba-img" data-busy={!!busy}>{files ? <Thumb files={files} text={text} /> : <div className="skeleton" style={{ width: "100%", height: "100%" }} />}</div>
      <figcaption><span>{label}</span><span><b>{note ?? formatBytes(size)}</b>{dims || extra ? ` · ${dims || extra}` : ""}</span></figcaption>
    </figure>
  );
}
/** Before and after, side by side, with sizes. `after` null = still working. */
function BeforeAfter({ before, after, busy, afterText, afterNote }: { before: Blobish[]; after: Blobish[] | null; busy?: boolean; afterText?: string; afterNote?: string }) {
  const sz = (f: Blobish[] | null) => (f ?? []).reduce((s, x) => s + x.bytes.length, 0);
  return <div className="ba" aria-label="Before and after"><Fig label="Before" files={before} size={sz(before)} /><Fig label="After" files={after} text={afterText} busy={busy} size={sz(after)} note={afterNote} /></div>;
}

/** Result card: a preview of what was made, sizes, save, keep going. */
const EXT: Record<string, string> = { "json-formatter": ".json", "json-to-csv": ".csv", "csv-to-json": ".json", "yaml-json": ".yaml", "base64": ".txt" };
function ResultView({ out, inputBytes, onChain, onClose, name, toolId, srcPath }: { out: ToolOutput; inputBytes: number; onChain: (f: FileInput[]) => void; onClose: () => void; name?: string; toolId?: string; srcPath?: string }) {
  const textFile = out.text && !(out.files?.length) ? { name: `${(name ?? "result").replace(/\.[^.]+$/, "")}${EXT[toolId ?? ""] ?? ".txt"}`, mime: "text/plain", bytes: new TextEncoder().encode(out.text) } : null;
  const files = out.files?.length ? out.files : textFile ? [textFile] : [], [saved, setSaved] = useState("");
  const total = files.reduce((s, f) => s + f.bytes.length, 0), delta = inputBytes ? Math.round((1 - total / inputBytes) * 100) : 0;
  const save = async (f: OutputFile) => { try { await downloadOutput(f); setSaved(`Saved ${f.name}`); } catch (e) { setSaved(errMsg(e)); } };
  const beside = !!srcPath && !!desktop();
  const saveBeside = async () => { try { const paths: string[] = []; for (const f of files) paths.push(await saveNextTo(srcPath!, f.name, f.bytes)); setSaved(`Saved next to the original: ${paths.map((p) => p.split(/[\\/]/).pop()).join(", ")}`); } catch (e) { setSaved(errMsg(e)); } };
  const meta = Object.entries(out.meta ?? {}).filter(([k]) => !["swatches", "before", "after", "saved", "done"].includes(k));
  return (
    <div className="rcard">
      <div className="opreview"><Thumb files={files} text={out.text && !out.files?.length ? out.text : undefined} /></div>
      <div className="stack gap-1">
        {files.slice(0, 6).map((f, i) => <div key={i} className="row-flex between gap-3"><span style={{ fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span><span className="faint num" style={{ fontSize: 13 }}>{formatBytes(f.bytes.length)}</span></div>)}
        {files.length > 6 && <span className="faint" style={{ fontSize: 13 }}>and {files.length - 6} more</span>}
      </div>
      <div className="row-flex gap-2 wrap">
        {files.length > 0 && inputBytes > 0 && delta !== 0 && files.every((f) => isImg(f.mime) || f.mime === "application/pdf") && <span className="chip num" style={{ color: delta > 0 ? "var(--ok)" : undefined }}>{formatBytes(inputBytes)} → {formatBytes(total)} ({delta > 0 ? "−" : "+"}{Math.abs(delta)}%)</span>}
        {meta.slice(0, 4).map(([k, v]) => <span key={k} className="chip num">{k}: {String(v)}</span>)}
      </div>
      <div className="row-flex gap-2 wrap">
        {beside && files.length > 0 && <button className="btn btn-primary" onClick={saveBeside}><PixelIcon name="download" size={18} />Save next to original</button>}
        {files.length === 1 && <button className={beside ? "btn btn-secondary" : "btn btn-primary"} onClick={() => save(files[0]!)}><PixelIcon name="download" size={18} />{beside ? "Save as…" : "Save"}</button>}
        {files.length > 1 && <button className={beside ? "btn btn-secondary" : "btn btn-primary"} onClick={async () => { try { await downloadZip(files); setSaved("Saved ZIP"); } catch (e) { setSaved(errMsg(e)); } }}><PixelIcon name="download" size={18} />Save all as ZIP</button>}
        {out.text && <button className="btn btn-secondary" onClick={async () => { try { await platform.copyText(out.text!); setSaved("Copied"); } catch (e) { setSaved(errMsg(e)); } }}><PixelIcon name="copy" size={18} />Copy text</button>}
        {files.length > 0 && <button className="btn btn-secondary" onClick={() => onChain(files.map((f) => ({ name: f.name, type: f.mime, size: f.bytes.length, bytes: f.bytes })))}><PixelIcon name="wand" size={18} />Keep going</button>}
        <button className="btn btn-ghost" onClick={onClose}>Done</button>
        {saved && <span className="faint" role="status" style={{ fontSize: 13 }}>{saved}</span>}
      </div>
    </div>
  );
}

export function Frame({ title, onClose: close, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const onClose = (why = "button") => { void desktop()?.core.invoke("debug_report", { msg: `sheet "${title}" closed via ${why}` }); close(); };
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && onClose("escape key"); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); /* eslint-disable-next-line */ }, [close]);
  // Move focus into the dialog, and give it back when it closes.
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => { const from = document.activeElement as HTMLElement | null; if (!dialog.current?.contains(from)) dialog.current?.focus({ preventScroll: true }); return () => from?.focus?.({ preventScroll: true }); }, []);
  return (
    <div className="scrim" style={{ alignItems: "center", paddingTop: 0, zIndex: 140 }} onMouseDown={(e) => e.target === e.currentTarget && document.documentElement.dataset.surface !== "editor" && onClose("click outside")}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={dialog} tabIndex={-1} style={{ outline: "none" }}>
        <header className="sheet-head"><button className="icon-btn" onClick={() => onClose("x button")} aria-label="Close"><PixelIcon name="x" /></button><h2>{title}</h2><span style={{ width: 32 }} /></header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

/* ---------- running view shared by instant actions: a determinate ring that fills, then a check ---------- */
function Working({ files, prog, label, done }: { files: FileInput[]; prog: number; label: string; done?: boolean }) {
  const urls = useObjectUrls(files), [fake, setFake] = useState(0), m = files.length;
  useEffect(() => { if (done) return; let raf = 0; const t0 = performance.now(); const tick = () => { setFake(Math.min(0.9, (performance.now() - t0) / 1800)); raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf); }, [done]);
  const p = done ? 1 : Math.max(prog, fake * 0.85), n = Math.min(m, Math.floor(p * m) + 1);
  return (
    <div className="work" role="status" aria-live="polite">
      <ProgressDisc value={p} done={done} preview={{ src: urls[0] ?? undefined, icon: "file" }} />
      <div className="t">{done ? "Done" : label}</div>
      <div className="s">{done ? (m > 1 ? `${m} files` : files[0]!.name) : m > 1 ? `${n} of ${m} · ${Math.round(p * 100)}%` : `${files[0]!.name} · ${Math.round(p * 100)}%`}</div>
    </div>
  );
}

/* ---------- crop ---------- */
type Rect = { x: number; y: number; w: number; h: number };
const RATIOS: [string, number | null][] = [["Free", null], ["1:1", 1], ["16:9", 16 / 9], ["9:16", 9 / 16], ["4:3", 4 / 3], ["3:4", 3 / 4]];
function CropEditor({ file, onApply }: { file: FileInput; onApply: (r: Rect) => void }) {
  const [url] = useObjectUrls(useMemo(() => [file], [file])), [nat, setNat] = useState<{ w: number; h: number } | null>(null), [rect, setRect] = useState<Rect | null>(null), [ratio, setRatio] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null), after = useRef<HTMLCanvasElement>(null), imgEl = useRef<HTMLImageElement | null>(null), drag = useRef<{ h: string; sx: number; sy: number; r: Rect } | null>(null);
  const MAXW = 520, MAXH = 380, s = nat ? Math.min(MAXW / nat.w, MAXH / nat.h, 1) : 1;
  const fit = (r: Rect, ar: number | null): Rect => { if (!nat) return r; let { x, y, w, h } = r; if (ar) { h = w / ar; if (h > nat.h) { h = nat.h; w = h * ar; } if (w > nat.w) { w = nat.w; h = w / ar; } } w = Math.min(nat.w, Math.max(8, w)); h = Math.min(nat.h, Math.max(8, h)); x = Math.min(nat.w - w, Math.max(0, x)); y = Math.min(nat.h - h, Math.max(0, y)); return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }; };
  useEffect(() => { const im = new Image(); imgEl.current = im; im.onload = () => { setNat({ w: im.naturalWidth, h: im.naturalHeight }); setRect({ x: 0, y: 0, w: im.naturalWidth, h: im.naturalHeight }); }; if (url) im.src = url; }, [url]);
  useEffect(() => { // live "after": the cropped region, drawn small
    const c = after.current, im = imgEl.current; if (!c || !im || !rect || !im.complete) return;
    const k = Math.min(1, 168 / rect.h, 250 / rect.w), dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.max(1, Math.round(rect.w * k * dpr)); c.height = Math.max(1, Math.round(rect.h * k * dpr)); c.style.width = `${rect.w * k}px`; c.style.height = `${rect.h * k}px`;
    c.getContext("2d")?.drawImage(im, rect.x, rect.y, rect.w, rect.h, 0, 0, c.width, c.height);
  }, [rect, nat]);
  const down = (h: string) => (e: React.PointerEvent) => { if (!rect) return; e.preventDefault(); (e.target as Element).setPointerCapture(e.pointerId); drag.current = { h, sx: e.clientX, sy: e.clientY, r: rect }; };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || !nat) return; const dx = (e.clientX - d.sx) / s, dy = (e.clientY - d.sy) / s; let { x, y, w, h } = d.r;
    if (d.h === "move") { x += dx; y += dy; } else { if (d.h.includes("w")) { x += dx; w -= dx; } if (d.h.includes("e")) w += dx; if (d.h.includes("n")) { y += dy; h -= dy; } if (d.h.includes("s")) h += dy; if (ratio) { if (d.h.length === 1 && "ns".includes(d.h)) w = h * ratio; else h = w / ratio; if (d.h.includes("w")) x = d.r.x + d.r.w - w; if (d.h.includes("n")) y = d.r.y + d.r.h - h; } }
    setRect(fit({ x, y, w, h }, ratio));
  };
  const pickRatio = (r: number | null) => { setRatio(r); if (rect && nat) { const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2; let w = rect.w, h = r ? w / r : rect.h; if (r && h > nat.h) { h = nat.h; w = h * r; } setRect(fit({ x: cx - w / 2, y: cy - h / 2, w, h }, r)); } };
  const H = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  const pos = (h: string) => ({ left: h.includes("w") ? 0 : h.includes("e") ? "100%" : "50%", top: h.includes("n") ? 0 : h.includes("s") ? "100%" : "50%" });
  return (
    <div className="stack gap-4">
      <div ref={box} className="crop-stage" style={{ width: nat ? nat.w * s : MAXW, height: nat ? nat.h * s : 240 }} onPointerMove={move} onPointerUp={() => (drag.current = null)}>
        {url && <img src={url} alt="" draggable={false} style={{ width: "100%", height: "100%", display: "block", userSelect: "none" }} />}
        {rect && (<>
          <div className="crop-dim" style={{ clipPath: `polygon(0 0,100% 0,100% 100%,0 100%,0 0,${rect.x * s}px ${rect.y * s}px,${rect.x * s}px ${(rect.y + rect.h) * s}px,${(rect.x + rect.w) * s}px ${(rect.y + rect.h) * s}px,${(rect.x + rect.w) * s}px ${rect.y * s}px,${rect.x * s}px ${rect.y * s}px)` }} />
          <div className="crop-rect" style={{ left: rect.x * s, top: rect.y * s, width: rect.w * s, height: rect.h * s }} onPointerDown={down("move")}>
            {H.map((h) => <span key={h} className="crop-h" data-h={h} style={pos(h)} onPointerDown={(e) => { e.stopPropagation(); down(h)(e); }} />)}
          </div>
        </>)}
      </div>
      {rect && nat && <div className="ba" aria-label="Before and after">
        <figure><div className="ba-img">{url && <img src={url} alt="Original" />}</div><figcaption><span>Before</span><span><b>{formatBytes(file.size)}</b> · {nat.w}×{nat.h}</span></figcaption></figure>
        <figure><div className="ba-img"><canvas ref={after} aria-label="Cropped result" role="img" /></div><figcaption><span>After</span><span><b>{rect.w}×{rect.h}</b></span></figcaption></figure>
      </div>}
      <div className="row-flex between gap-3 wrap"><span className="label">Aspect ratio</span><div className="seg" role="group" aria-label="Aspect ratio">{RATIOS.map(([l, r]) => <button key={l} aria-pressed={ratio === r} onClick={() => pickRatio(r)}>{l}</button>)}</div></div>
      {rect && <div className="row-flex gap-3 wrap">{(["w", "h"] as const).map((k) => <label key={k} className="row-flex gap-2"><span className="label">{k.toUpperCase()}</span><input className="input num" style={{ width: 110 }} type="number" value={rect[k]} aria-label={k === "w" ? "Crop width" : "Crop height"} onChange={(e) => { const v = Number(e.target.value) || 8; setRect(fit(k === "w" ? { ...rect, w: v, h: ratio ? v / ratio : rect.h } : { ...rect, h: v, w: ratio ? v * ratio : rect.w }, ratio)); }} /></label>)}<span className="faint" style={{ fontSize: 13 }}>px</span></div>}
      <div className="row-flex between"><button className="btn btn-ghost" disabled={!nat} onClick={() => { setRatio(null); nat && setRect({ x: 0, y: 0, w: nat.w, h: nat.h }); }}>Reset</button><button className="btn btn-primary" disabled={!rect} onClick={() => rect && onApply(rect)}>Apply</button></div>
    </div>
  );
}

/* ---------- add background ---------- */
const grad = (k: string) => { const s = BACKDROPS[k]!.stops; return s.length === 1 ? s[0]! : `linear-gradient(135deg, ${s.join(",")})`; };
function BackgroundEditor({ files, onApply }: { files: FileInput[]; onApply: (o: Options) => void }) {
  const [o, setO] = useState<Options>({ background: "sunset", padding: 120, radius: 40, shadow: 40, ratio: "auto", scale: 1 });
  const run = useToolRun("image-background");
  useEffect(() => { const first = files.slice(0, 1); const id = setTimeout(() => { void run.start(first, { ...o, scale: 0.25 }); }, 160); return () => clearTimeout(id); /* eslint-disable-next-line */ }, [o, files]);
  const before = useMemo(() => files.slice(0, 1).map(asBlobish), [files]), after = useMemo(() => run.out?.files?.[0] ? [{ ...run.out.files[0], mime: "image/png" }] : null, [run.out]);
  const set = (k: string, v: string | number) => setO((x) => ({ ...x, [k]: v }));
  const slider = (k: string, label: string, max: number) => <label className="row-flex gap-3"><span className="label" style={{ width: 70 }}>{label}</span><input type="range" min={0} max={max} value={Number(o[k])} onChange={(e) => set(k, Number(e.target.value))} aria-label={label} className="grow range" /><span className="num faint" style={{ width: 54, textAlign: "right", fontSize: 13 }}>{String(o[k])} px</span></label>;
  return (
    <div className="stack gap-4">
      <BeforeAfter before={before} after={after} busy={run.running} afterNote="preview" />
      <div className="row-flex gap-4"><span className="label" style={{ width: 70 }}>Background</span><div className="swatches grow" role="group" aria-label="Background">{Object.keys(BACKDROPS).map((k) => <button key={k} className="swatch" aria-pressed={o.background === k} aria-label={BACKDROPS[k]!.label} title={BACKDROPS[k]!.label} style={{ background: grad(k) }} onClick={() => set("background", k)} />)}</div></div>
      {slider("padding", "Padding", 400)}{slider("radius", "Corners", 200)}{slider("shadow", "Shadow", 120)}
      {run.err && <div className="notice err" role="alert"><PixelIcon name="alert" /><span>{run.err}</span></div>}
      <div className="row-flex gap-3"><span className="label" style={{ width: 70 }}>Ratio</span><div className="seg" role="group" aria-label="Ratio">{["auto", "1:1", "16:9", "4:5"].map((r) => <button key={r} aria-pressed={o.ratio === r} onClick={() => set("ratio", r)}>{r === "auto" ? "Auto" : r}</button>)}</div></div>
      <div className="row-flex" style={{ justifyContent: "flex-end" }}><button className="btn btn-primary" onClick={() => onApply({ ...o, scale: 1 })}>Apply</button></div>
    </div>
  );
}

/* ---------- compress ---------- */
function CompressEditor({ files, onApply }: { files: FileInput[]; onApply: (o: Options) => void }) {
  const [q, setQ] = useState(75), [fmt, setFmt] = useState("auto"), run = useToolRun("image-compressor"), before = files.reduce((s, f) => s + f.size, 0);
  useEffect(() => { const id = setTimeout(() => { void run.start(files, { quality: q, format: fmt, maxWidth: 0 }); }, 250); return () => clearTimeout(id); /* eslint-disable-next-line */ }, [q, fmt, files]);
  const after = run.out?.files?.reduce((s, f) => s + f.bytes.length, 0), bf = useMemo(() => files.map(asBlobish), [files]), af = useMemo(() => run.out?.files ?? null, [run.out]);
  return (
    <div className="stack gap-4">
      <BeforeAfter before={bf} after={af} busy={run.running} />
      <div className="row-flex between"><div><div className="label">Original</div><div className="mono" style={{ fontSize: 22, fontWeight: 600 }}>{formatBytes(before)}</div></div><PixelIcon name="chevron" size={24} /><div style={{ textAlign: "right" }}><div className="label">Compressed</div><div className="mono num" style={{ fontSize: 22, fontWeight: 600, color: "var(--ok)" }}>{run.running || after === undefined ? "…" : `${formatBytes(after)} (${after > before ? "+" : "−"}${Math.abs(Math.round((1 - after / before) * 100))}%)`}</div></div></div>
      <label className="row-flex gap-3"><span className="label" style={{ width: 70 }}>Quality</span><input type="range" min={10} max={100} value={q} onChange={(e) => setQ(Number(e.target.value))} className="grow range" aria-label="Quality" /><span className="num" style={{ width: 40, textAlign: "right" }}>{q}</span></label>
      <div className="row-flex gap-3"><span className="label" style={{ width: 70 }}>Format</span><div className="seg" role="group" aria-label="Format">{[["auto", "Auto"], ["image/jpeg", "JPEG"], ["image/webp", "WebP"]].map(([v, l]) => <button key={v} aria-pressed={fmt === v} onClick={() => setFmt(v!)}>{l}</button>)}</div></div>
      {run.err && <div className="notice err" role="alert"><PixelIcon name="alert" /><span>{run.err}</span></div>}
      <div className="row-flex" style={{ justifyContent: "flex-end" }}><button className="btn btn-primary" disabled={run.running || !run.out} onClick={() => onApply({ quality: q, format: fmt, maxWidth: 0 })}>Apply</button></div>
    </div>
  );
}

/* ---------- generic options ---------- */
function OptionsEditor({ toolId, files, preset, onApply }: { toolId: string; files: FileInput[]; preset?: Options; onApply: (o: Options) => void }) {
  const t = getTool(toolId)!; const [o, setO] = useState<Options>({ ...Object.fromEntries(t.options.map((f) => [f.key, f.default])), ...(preset ?? {}) });
  /** Video is re-encoded in real time and passwords are typed letter by letter: neither should run on every change. */
  const slow = (t.accepts.mime ?? []).every((m) => m.startsWith("video/")) || t.options.some((f) => f.key === "password"), [touched, setTouched] = useState(false);
  const run = useToolRun(toolId), big = slow || files.reduce((s, f) => s + f.size, 0) > 25_000_000, bf = useMemo(() => files.map(asBlobish), [files]), af = useMemo(() => run.out?.files ?? null, [run.out]);
  useEffect(() => { if (big) return; const id = setTimeout(() => { void run.start(files, o); }, 300); return () => clearTimeout(id); /* eslint-disable-next-line */ }, [o, files, big]);
  return (<div className="stack gap-4"><p className="muted" style={{ fontSize: 14 }}>{t.description}</p>
    {!big && <BeforeAfter before={bf} after={run.out && !af && !run.out.text ? [] : af ?? (run.out?.text ? [{ name: "result.txt", mime: "text/plain", bytes: new TextEncoder().encode(run.out.text) }] : null)} busy={run.running} />}
    {run.err && touched && <div className="notice err" role="alert"><PixelIcon name="alert" /><span>{run.err}</span></div>}<div className="options">{t.options.map((f) => <Field key={f.key} f={f} v={o[f.key]!} set={(v) => { setTouched(true); setO({ ...o, [f.key]: v }); }} />)}</div><div className="row-flex" style={{ justifyContent: "flex-end" }}><button className="btn btn-primary" onClick={() => onApply(o)}>Run</button></div></div>);
}

/* ---------- the sheet ---------- */
export function ActionSheet({ action, files, onClose, onChain }: { action: QuickAction; files: FileInput[]; onClose: () => void; onChain: (f: FileInput[]) => void }) {
  const tool = action.tool!, run = useToolRun(tool), [phase, setPhase] = useState<"edit" | "run">(action.mode === "instant" ? "run" : "edit");
  const inputBytes = files.reduce((s, f) => s + f.size, 0), last = useRef<Options | null>(null), [stage, setStage] = useState<"idle" | "done" | "result">("idle");
  const apply = useCallback((o: Options) => { last.current = o; setPhase("run"); void run.start(files, o); }, [files]); // eslint-disable-line
  useEffect(() => { // finished: show the check for a beat, then the result card slides in
    if (phase === "run" && run.out && !run.running) { setStage("done"); const t = setTimeout(() => setStage("result"), motionAllowed() ? 750 : 0); return () => clearTimeout(t); }
    setStage("idle");
  }, [run.out, run.running, phase]);
  const started = useRef(false);
  useEffect(() => { if (action.mode === "instant" && !started.current) { started.current = true; void run.start(files, action.options ?? {}); } }, []); // eslint-disable-line
  const crop = (r: Rect) => apply({ mode: "rect", ratio: "1:1", x: r.x, y: r.y, w: r.w, h: r.h });
  return (
    <Frame title={action.label} onClose={onClose}>
      {phase === "edit" && (action.sheet === "crop" ? <CropEditor file={files[0]!} onApply={crop} />
        : action.sheet === "background" ? <BackgroundEditor files={files} onApply={apply} />
        : action.sheet === "compress" ? <CompressEditor files={files} onApply={apply} />
        : <OptionsEditor toolId={tool} files={files} preset={action.options} onApply={apply} />)}
      {phase === "run" && (run.running || stage === "done") && <Working files={files} prog={run.prog} done={!run.running && stage === "done"} label={action.label + "…"} />}
      {phase === "run" && run.err && <div className="stack gap-3"><div className="notice err" role="alert"><PixelIcon name="alert" /><div><div style={{ fontWeight: 600 }}>That didn’t work</div><pre>{run.err}</pre></div></div><div className="row-flex gap-2"><button className="btn btn-secondary" onClick={() => { run.reset(); setPhase("run"); void run.start(files, last.current ?? action.options ?? {}); }}>Try again</button>{action.mode !== "instant" && <button className="btn btn-secondary" onClick={() => { run.reset(); setPhase("edit"); }}>Change options</button>}<button className="btn btn-ghost" onClick={onClose}>Close</button></div></div>}
      {phase === "run" && stage === "result" && run.out && !run.running && <ResultView out={run.out} inputBytes={inputBytes} onChain={onChain} onClose={onClose} name={files[0]?.name} toolId={tool} srcPath={files[0]?.path} />}
    </Frame>
  );
}
