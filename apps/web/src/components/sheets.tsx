"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FileInput, Options, OutputFile, ToolOutput } from "@gizmobit/core";
import { BACKDROPS } from "@gizmobit/tools";
import { PixelIcon } from "./pixel";
import { PixelatedImage, PixelBar } from "./pixel-fx";
import { Field } from "./tool-view";
import { motionAllowed } from "./pixel";
import { getTool } from "@/lib/catalog";
import { downloadOutput, downloadZip } from "@/lib/files";
import { isCancel, runTool, type Run } from "@/lib/runner";
import { formatBytes } from "@/lib/format";
import { platform, desktop } from "@/lib/platform";
import { errMsg, saveNextTo } from "@/lib/desktop";
import type { QuickAction } from "@/lib/actions";

const blobUrl = (b: Uint8Array, mime: string) => URL.createObjectURL(new Blob([b as BlobPart], { type: mime }));
const isImg = (m: string) => m.startsWith("image/") && !m.includes("svg");
function useObjectUrls(files: { bytes: Uint8Array; type?: string; mime?: string }[]) {
  const urls = useMemo(() => files.map((f) => (isImg(f.type ?? f.mime ?? "") ? blobUrl(f.bytes, f.type ?? f.mime ?? "") : null)), [files]);
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls]);
  return urls;
}

/** One tool run at a time; a newer run cancels the older one. */
function useToolRun(toolId: string) {
  const [out, setOut] = useState<ToolOutput | null>(null), [err, setErr] = useState<string | null>(null), [running, setRunning] = useState(false), [prog, setProg] = useState(0);
  const run = useRef<Run | null>(null), seq = useRef(0);
  const start = useCallback(async (files: FileInput[], options: Options) => {
    run.current?.cancel(); const mine = ++seq.current; setRunning(true); setErr(null); setProg(0);
    const t = getTool(toolId), textual = (f: FileInput) => !/^(image|audio|video)\//.test(f.type) && f.type !== "application/pdf" && f.type !== "application/zip";
    // Tools that work on text get the file's contents as text; the rest get the files.
    const input = t?.accepts.text && files.length === 1 && textual(files[0]!) ? { text: new TextDecoder().decode(files[0]!.bytes.slice(0, 5_000_000)) } : { files };
    const r = runTool(toolId, input, options, (p) => mine === seq.current && setProg(p)); run.current = r;
    try { const o = await r.promise; if (mine === seq.current) { setOut(o); setRunning(false); } return o; }
    catch (e) { if (isCancel(e)) return null; if (mine === seq.current) { setErr((e as Error).message); setOut(null); setRunning(false); } return null; }
  }, [toolId]);
  useEffect(() => () => run.current?.cancel(), []);
  return { out, err, running, prog, start, cancel: () => run.current?.cancel(), reset: () => { setOut(null); setErr(null); } };
}

/** Result card: dithered reveal of the new picture, sizes, save, keep going. */
const EXT: Record<string, string> = { "json-formatter": ".json", "json-to-csv": ".csv", "csv-to-json": ".json", "yaml-json": ".yaml", "base64": ".txt" };
function ResultView({ out, inputBytes, onChain, onClose, name, toolId, srcPath }: { out: ToolOutput; inputBytes: number; onChain: (f: FileInput[]) => void; onClose: () => void; name?: string; toolId?: string; srcPath?: string }) {
  const textFile = out.text && !(out.files?.length) ? { name: `${(name ?? "result").replace(/\.[^.]+$/, "")}${EXT[toolId ?? ""] ?? ".txt"}`, mime: "text/plain", bytes: new TextEncoder().encode(out.text) } : null;
  const files = out.files?.length ? out.files : textFile ? [textFile] : [], urls = useObjectUrls(files), [reveal, setReveal] = useState(motionAllowed() ? 0 : 1), [saved, setSaved] = useState("");
  useEffect(() => { if (reveal >= 1) return; const t0 = performance.now(); let raf = 0; const tick = () => { const p = Math.min(1, (performance.now() - t0) / 800); setReveal(p); if (p < 1) raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf); }, []); // eslint-disable-line
  const total = files.reduce((s, f) => s + f.bytes.length, 0), delta = inputBytes ? Math.round((1 - total / inputBytes) * 100) : 0;
  const save = async (f: OutputFile) => { await downloadOutput(f); setSaved(`Saved ${f.name}`); };
  const beside = !!srcPath && !!desktop();
  const saveBeside = async () => { try { const paths: string[] = []; for (const f of files) paths.push(await saveNextTo(srcPath!, f.name, f.bytes)); setSaved(`Saved next to the original: ${paths.map((p) => p.split(/[\\/]/).pop()).join(", ")}`); } catch (e) { setSaved(errMsg(e)); } };
  const meta = Object.entries(out.meta ?? {}).filter(([k]) => !["swatches", "before", "after", "saved", "done"].includes(k));
  return (
    <div className="stack gap-4">
      {urls[0] && <PixelatedImage src={urls[0]} progress={reveal} width={520} height={300} alt={files[0]?.name} />}
      {out.text && !out.files?.length && <pre className="mono card" style={{ whiteSpace: "pre-wrap", maxHeight: 280, overflow: "auto", margin: 0, fontSize: 13 }}>{out.text}</pre>}
      <div className="stack gap-1">
        {files.slice(0, 6).map((f, i) => <div key={i} className="row-flex between gap-3"><span className="mono" style={{ fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span><span className="faint num" style={{ fontSize: 13 }}>{formatBytes(f.bytes.length)}</span></div>)}
        {files.length > 6 && <span className="faint" style={{ fontSize: 13 }}>and {files.length - 6} more</span>}
      </div>
      <div className="row-flex gap-2 wrap">
        {files.length > 0 && inputBytes > 0 && delta !== 0 && files.every((f) => isImg(f.mime) || f.mime === "application/pdf") && <span className="chip num" style={{ color: delta > 0 ? "var(--ok)" : undefined }}>{formatBytes(inputBytes)} → {formatBytes(total)} ({delta > 0 ? "−" : "+"}{Math.abs(delta)}%)</span>}
        {meta.slice(0, 4).map(([k, v]) => <span key={k} className="chip num">{k}: {String(v)}</span>)}
      </div>
      <div className="row-flex gap-2 wrap">
        {beside && files.length > 0 && <button className="btn btn-primary" onClick={saveBeside}><PixelIcon name="download" size={18} />Save next to original</button>}
        {files.length === 1 && <button className={beside ? "btn btn-secondary" : "btn btn-primary"} onClick={() => save(files[0]!)}><PixelIcon name="download" size={18} />{beside ? "Save as…" : "Save"}</button>}
        {files.length > 1 && <button className={beside ? "btn btn-secondary" : "btn btn-primary"} onClick={async () => { await downloadZip(files); setSaved("Saved ZIP"); }}><PixelIcon name="download" size={18} />Save all as ZIP</button>}
        {out.text && <button className="btn btn-secondary" onClick={async () => { await platform.copyText(out.text!); setSaved("Copied"); }}><PixelIcon name="copy" size={18} />Copy text</button>}
        {files.length > 0 && <button className="btn btn-secondary" onClick={() => onChain(files.map((f) => ({ name: f.name, type: f.mime, size: f.bytes.length, bytes: f.bytes })))}><PixelIcon name="wand" size={18} />Keep going</button>}
        <button className="btn btn-ghost" onClick={onClose}>Done</button>
        {saved && <span className="faint" role="status" style={{ fontSize: 13 }}>{saved}</span>}
      </div>
    </div>
  );
}

function Frame({ title, onClose: close, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const onClose = (why = "button") => { void desktop()?.core.invoke("debug_report", { msg: `sheet "${title}" closed via ${why}` }); close(); };
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && onClose("escape key"); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); /* eslint-disable-next-line */ }, [close]);
  return (
    <div className="scrim" style={{ alignItems: "center", paddingTop: 0, zIndex: 140 }} onMouseDown={(e) => e.target === e.currentTarget && document.documentElement.dataset.surface !== "editor" && onClose("click outside")}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header className="sheet-head"><button className="icon-btn" onClick={() => onClose("x button")} aria-label="Close"><PixelIcon name="x" /></button><h2>{title}</h2><span style={{ width: 32 }} /></header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

/* ---------- running view shared by instant actions ---------- */
function Working({ files, prog, label }: { files: FileInput[]; prog: number; label: string }) {
  const urls = useObjectUrls(files), [fake, setFake] = useState(0);
  useEffect(() => { let raf = 0; const t0 = performance.now(); const tick = () => { setFake(Math.min(0.9, (performance.now() - t0) / 1800)); raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf); }, []);
  const p = Math.max(prog, fake * 0.85);
  return (
    <div className="stack gap-3" role="status" aria-live="polite">
      {urls[0] ? <PixelatedImage src={urls[0]} progress={p} width={520} height={300} alt={files[0]!.name} /> : <div className="empty" style={{ padding: "var(--s-6)" }}><PixelIcon name="file" size={48} /></div>}
      <div className="row-flex between"><strong className="mono" style={{ fontSize: 14 }}>{files[0]!.name}{files.length > 1 ? ` +${files.length - 1}` : ""}</strong><span className="faint" style={{ fontSize: 13 }}>{label}</span></div>
      <PixelBar value={p} />
    </div>
  );
}

/* ---------- crop ---------- */
type Rect = { x: number; y: number; w: number; h: number };
const RATIOS: [string, number | null][] = [["Free", null], ["1:1", 1], ["16:9", 16 / 9], ["9:16", 9 / 16], ["4:3", 4 / 3], ["3:4", 3 / 4]];
function CropEditor({ file, onApply }: { file: FileInput; onApply: (r: Rect) => void }) {
  const [url] = useObjectUrls([file]), [nat, setNat] = useState<{ w: number; h: number } | null>(null), [rect, setRect] = useState<Rect | null>(null), [ratio, setRatio] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null), drag = useRef<{ h: string; sx: number; sy: number; r: Rect } | null>(null);
  const MAXW = 520, MAXH = 380, s = nat ? Math.min(MAXW / nat.w, MAXH / nat.h, 1) : 1;
  const fit = (r: Rect, ar: number | null): Rect => { if (!nat) return r; let { x, y, w, h } = r; if (ar) { h = w / ar; if (h > nat.h) { h = nat.h; w = h * ar; } if (w > nat.w) { w = nat.w; h = w / ar; } } w = Math.min(nat.w, Math.max(8, w)); h = Math.min(nat.h, Math.max(8, h)); x = Math.min(nat.w - w, Math.max(0, x)); y = Math.min(nat.h - h, Math.max(0, y)); return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }; };
  useEffect(() => { const im = new Image(); im.onload = () => { setNat({ w: im.naturalWidth, h: im.naturalHeight }); setRect({ x: 0, y: 0, w: im.naturalWidth, h: im.naturalHeight }); }; if (url) im.src = url; }, [url]);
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
  const run = useToolRun("image-background"), url = useMemo(() => (run.out?.files?.[0] ? blobUrl(run.out.files[0].bytes, "image/png") : null), [run.out]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => { const first = files.slice(0, 1); const id = setTimeout(() => { void run.start(first, { ...o, scale: 0.25 }); }, 160); return () => clearTimeout(id); /* eslint-disable-next-line */ }, [o, files]);
  const set = (k: string, v: string | number) => setO((x) => ({ ...x, [k]: v }));
  const Slider = ({ k, label, max }: { k: string; label: string; max: number }) => <label className="row-flex gap-3"><span className="label" style={{ width: 70 }}>{label}</span><input type="range" min={0} max={max} value={Number(o[k])} onChange={(e) => set(k, Number(e.target.value))} aria-label={label} className="grow range" /><span className="num faint" style={{ width: 54, textAlign: "right", fontSize: 13 }}>{String(o[k])} px</span></label>;
  return (
    <div className="stack gap-4">
      <div className="bg-preview">{url ? <img src={url} alt="Preview" /> : <div className="skeleton" style={{ width: "100%", height: 220 }} />}</div>
      <div className="row-flex gap-4"><span className="label" style={{ width: 70 }}>Background</span><div className="swatches grow" role="group" aria-label="Background">{Object.keys(BACKDROPS).map((k) => <button key={k} className="swatch" aria-pressed={o.background === k} aria-label={BACKDROPS[k]!.label} title={BACKDROPS[k]!.label} style={{ background: grad(k) }} onClick={() => set("background", k)} />)}</div></div>
      <Slider k="padding" label="Padding" max={400} /><Slider k="radius" label="Corners" max={200} /><Slider k="shadow" label="Shadow" max={120} />
      <div className="row-flex gap-3"><span className="label" style={{ width: 70 }}>Ratio</span><div className="seg" role="group" aria-label="Ratio">{["auto", "1:1", "16:9", "4:5"].map((r) => <button key={r} aria-pressed={o.ratio === r} onClick={() => set("ratio", r)}>{r === "auto" ? "Auto" : r}</button>)}</div></div>
      <div className="row-flex" style={{ justifyContent: "flex-end" }}><button className="btn btn-primary" onClick={() => onApply({ ...o, scale: 1 })}>Apply</button></div>
    </div>
  );
}

/* ---------- compress ---------- */
function CompressEditor({ files, onApply }: { files: FileInput[]; onApply: (o: Options) => void }) {
  const [q, setQ] = useState(75), [fmt, setFmt] = useState("auto"), run = useToolRun("image-compressor"), before = files.reduce((s, f) => s + f.size, 0);
  useEffect(() => { const id = setTimeout(() => { void run.start(files, { quality: q, format: fmt, maxWidth: 0 }); }, 250); return () => clearTimeout(id); /* eslint-disable-next-line */ }, [q, fmt, files]);
  const after = run.out?.files?.reduce((s, f) => s + f.bytes.length, 0);
  return (
    <div className="stack gap-4">
      <div className="row-flex between"><div><div className="label">Original</div><div className="mono" style={{ fontSize: 22, fontWeight: 600 }}>{formatBytes(before)}</div></div><PixelIcon name="chevron" size={24} /><div style={{ textAlign: "right" }}><div className="label">Compressed</div><div className="mono num" style={{ fontSize: 22, fontWeight: 600, color: "var(--ok)" }}>{run.running || after === undefined ? "…" : `${formatBytes(after)} (−${Math.max(0, Math.round((1 - after / before) * 100))}%)`}</div></div></div>
      <label className="row-flex gap-3"><span className="label" style={{ width: 70 }}>Quality</span><input type="range" min={10} max={100} value={q} onChange={(e) => setQ(Number(e.target.value))} className="grow range" aria-label="Quality" /><span className="num" style={{ width: 40, textAlign: "right" }}>{q}</span></label>
      <div className="row-flex gap-3"><span className="label" style={{ width: 70 }}>Format</span><div className="seg" role="group" aria-label="Format">{[["auto", "Auto"], ["image/jpeg", "JPEG"], ["image/webp", "WebP"]].map(([v, l]) => <button key={v} aria-pressed={fmt === v} onClick={() => setFmt(v!)}>{l}</button>)}</div></div>
      {run.err && <div className="notice err" role="alert"><PixelIcon name="alert" /><span>{run.err}</span></div>}
      <div className="row-flex" style={{ justifyContent: "flex-end" }}><button className="btn btn-primary" disabled={run.running || !run.out} onClick={() => onApply({ quality: q, format: fmt, maxWidth: 0 })}>Apply</button></div>
    </div>
  );
}

/* ---------- generic options ---------- */
function OptionsEditor({ toolId, preset, onApply }: { toolId: string; preset?: Options; onApply: (o: Options) => void }) {
  const t = getTool(toolId)!; const [o, setO] = useState<Options>({ ...Object.fromEntries(t.options.map((f) => [f.key, f.default])), ...(preset ?? {}) });
  return (<div className="stack gap-4"><p className="muted" style={{ fontSize: 14 }}>{t.description}</p><div className="options">{t.options.map((f) => <Field key={f.key} f={f} v={o[f.key]!} set={(v) => setO({ ...o, [f.key]: v })} />)}</div><div className="row-flex" style={{ justifyContent: "flex-end" }}><button className="btn btn-primary" onClick={() => onApply(o)}>Run</button></div></div>);
}

/* ---------- the sheet ---------- */
export function ActionSheet({ action, files, onClose, onChain }: { action: QuickAction; files: FileInput[]; onClose: () => void; onChain: (f: FileInput[]) => void }) {
  const tool = action.tool!, run = useToolRun(tool), [phase, setPhase] = useState<"edit" | "run">(action.mode === "instant" ? "run" : "edit");
  const inputBytes = files.reduce((s, f) => s + f.size, 0);
  const apply = useCallback((o: Options) => { setPhase("run"); void run.start(files, o); }, [files]); // eslint-disable-line
  const started = useRef(false);
  useEffect(() => { if (action.mode === "instant" && !started.current) { started.current = true; void run.start(files, action.options ?? {}); } }, []); // eslint-disable-line
  const crop = (r: Rect) => apply({ mode: "rect", ratio: "1:1", x: r.x, y: r.y, w: r.w, h: r.h });
  return (
    <Frame title={action.label} onClose={onClose}>
      {phase === "edit" && (action.sheet === "crop" ? <CropEditor file={files[0]!} onApply={crop} />
        : action.sheet === "background" ? <BackgroundEditor files={files} onApply={apply} />
        : action.sheet === "compress" ? <CompressEditor files={files} onApply={apply} />
        : <OptionsEditor toolId={tool} preset={action.options} onApply={apply} />)}
      {phase === "run" && run.running && <Working files={files} prog={run.prog} label={action.label + "…"} />}
      {phase === "run" && run.err && <div className="stack gap-3"><div className="notice err" role="alert"><PixelIcon name="alert" /><div><div style={{ fontWeight: 600 }}>That didn’t work</div><pre>{run.err}</pre></div></div><div className="row-flex gap-2"><button className="btn btn-secondary" onClick={() => { run.reset(); setPhase(action.mode === "instant" ? "run" : "edit"); if (action.mode === "instant") void run.start(files, action.options ?? {}); }}>Try again</button><button className="btn btn-ghost" onClick={onClose}>Close</button></div></div>}
      {phase === "run" && run.out && !run.running && <ResultView out={run.out} inputBytes={inputBytes} onChain={onChain} onClose={onClose} name={files[0]?.name} toolId={tool} srcPath={files[0]?.path} />}
    </Frame>
  );
}
