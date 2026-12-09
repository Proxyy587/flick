"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { zipOutputs } from "@gizmobit/tools/src/files";
import { BG_MODELS, DEFAULT_REFINE, GRADIENTS, PaintLayer, SWATCHES, exportSize, mergeAlpha, refineAlpha, stemOf, subjectBounds, workSize, type BgModel, type Refine } from "@gizmobit/tools/src/bgremove/bg-lib";
import { DropZone } from "../dropzone";
import { useApp } from "../app";
import { SIcon } from "../studio/icons";
import { platform } from "@/lib/platform";
import { takePending } from "@/lib/files";
import { cutOut, ensureModel, shutdown } from "./engine";
import { drawScene, paintMask, type Bg, type Scene } from "./compose";

const MAX_IMAGES = 40, MAX_BYTES = 60 * 1024 * 1024, MAX_EXPORT_PIXELS = 64_000_000;
type State = "idle" | "loading" | "running" | "done" | "error";
interface Item { id: number; name: string; thumb: string; state: State; error?: string }
/** The big arrays live outside React state so a brush stroke never copies them. */
interface Heavy { blob: Blob; nw: number; nh: number; w: number; h: number; src: HTMLCanvasElement; raw: Uint8ClampedArray | null; refined: Uint8ClampedArray | null; final: Uint8ClampedArray | null; paint: PaintLayer | null; mask: HTMLCanvasElement; key: string }
type Kind = Bg["kind"]; type Fmt = "png" | "webp" | "jpeg";
const MIME: Record<Fmt, string> = { png: "image/png", webp: "image/webp", jpeg: "image/jpeg" }, EXT: Record<Fmt, string> = { png: "png", webp: "webp", jpeg: "jpg" };
let nextId = 1;
const LS = "gb:bg:v1";
const readModel = (): BgModel["id"] => { try { const v = localStorage.getItem(LS); if (v === "fast" || v === "best") return v; } catch { /* blocked */ } return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ? "fast" : "best"; };
const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));

export function BgEditor({ heading, blurb }: { heading?: string; blurb?: string }) {
  const { toast } = useApp();
  const [items, setItems] = useState<Item[]>([]), [cur, setCur] = useState(0), [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState<BgModel["id"]>("best"), [dl, setDl] = useState<{ f: number; text?: string } | null>(null);
  const [kind, setKind] = useState<Kind>("transparent"), [color, setColor] = useState("#ffffff"), [grad, setGrad] = useState(GRADIENTS[0]!.id), [blur, setBlur] = useState(50), [photo, setPhoto] = useState<ImageBitmap | null>(null);
  const [refine, setRefine] = useState<Refine>(DEFAULT_REFINE), [shadow, setShadow] = useState(false), [crop, setCrop] = useState(false), [pad, setPad] = useState(8);
  const [fmt, setFmt] = useState<Fmt>("png"), [quality, setQuality] = useState(92), [maxSide, setMaxSide] = useState(0);
  const [tool, setTool] = useState<"erase" | "restore" | null>(null), [brush, setBrush] = useState(36), [hard, setHard] = useState(0.6), [zoom, setZoom] = useState(1), [compare, setCompare] = useState(false);
  const [, bump] = useState(0), [busy, setBusy] = useState<string | null>(null), [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const heavy = useRef(new Map<number, Heavy>()), canvas = useRef<HTMLCanvasElement>(null), raf = useRef(0), drawing = useRef<{ x: number; y: number } | null>(null), queue = useRef<number[]>([]), running = useRef(false), itemsRef = useRef(items);
  itemsRef.current = items;
  const it = items[cur] ?? items[0], hv = it ? heavy.current.get(it.id) : undefined;
  const bg: Bg = useMemo(() => kind === "color" ? { kind, color } : kind === "gradient" ? { kind, stops: GRADIENTS.find((g) => g.id === grad)!.stops, angle: GRADIENTS.find((g) => g.id === grad)!.angle } : kind === "blur" ? { kind, amount: blur } : kind === "image" ? { kind, image: photo } : { kind: "transparent" }, [kind, color, grad, blur, photo]);
  const bgRef = useRef(bg); bgRef.current = bg;
  const refineKey = `${refine.cutoff}|${refine.softness}|${refine.shift}`;

  useEffect(() => { setModel(readModel()); return () => { shutdown(); for (const i of itemsRef.current) URL.revokeObjectURL(i.thumb); }; }, []);
  useEffect(() => { try { localStorage.setItem(LS, model); } catch { /* blocked */ } }, [model]);
  const patch = useCallback((id: number, d: Partial<Item>) => setItems((a) => a.map((x) => (x.id === id ? { ...x, ...d } : x))), []);

  /** The scene for one picture. `full` uses the original-resolution picture and scales to the chosen export size. */
  const scene = useCallback((h: Heavy, full: ImageBitmap | null): Scene | null => {
    if (!h.final) return null;
    const k = full ? h.nw / h.w : 1; let c = { x: 0, y: 0, w: h.w, h: h.h };
    if (crop) { const b = subjectBounds(h.final, h.w, h.h); if (b) { const p = Math.round((Math.max(b.w, b.h) * pad) / 100), x0 = Math.max(0, b.x - p), y0 = Math.max(0, b.y - p), x1 = Math.min(h.w, b.x + b.w + p), y1 = Math.min(h.h, b.y + b.h + p); c = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; } }
    const sc = { x: c.x * k, y: c.y * k, w: c.w * k, h: c.h * k }, o = full ? exportSize(Math.round(sc.w), Math.round(sc.h), maxSide) : { w: Math.round(sc.w), h: Math.round(sc.h) };
    const b2: Bg = full && fmt === "jpeg" && bgRef.current.kind === "transparent" ? { kind: "color", color: "#ffffff" } : bgRef.current;
    return { src: full ?? h.src, srcW: full ? h.nw : h.w, srcH: full ? h.nh : h.h, mask: h.mask, crop: sc, outW: Math.max(1, o.w), outH: Math.max(1, o.h), bg: b2, shadow };
  }, [crop, pad, shadow, maxSide, fmt]);

  const redraw = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => { const h = itemsRef.current[cur] && heavy.current.get(itemsRef.current[cur]!.id), c = canvas.current; if (!h || !c) return; const s = scene(h, null); if (s) drawScene(c, s, compare); });
  }, [cur, scene, compare]);
  useEffect(() => { redraw(); }, [redraw, bg, items, refineKey, tool]);

  /** Recomputes the final mask from the raw one: refine settings first, brush corrections on top. */
  const rebuild = useCallback((h: Heavy) => {
    if (!h.raw || !h.paint) return; h.refined = refineAlpha(h.raw, h.w, h.h, refine); h.final = mergeAlpha(h.refined, h.paint.data); h.key = refineKey; paintMask(h.mask, h.final);
  }, [refine, refineKey]);
  useEffect(() => { if (!hv || !hv.raw || hv.key === refineKey) return; const t = setTimeout(() => { rebuild(hv); redraw(); bump((n) => n + 1); }, 60); return () => clearTimeout(t); }, [refineKey, hv, rebuild, redraw]);

  const runQueue = useCallback(async () => {
    if (running.current) return; running.current = true;
    try {
      while (queue.current.length) {
        const id = queue.current.shift()!, h = heavy.current.get(id); if (!h) continue;
        try {
          patch(id, { state: "loading", error: undefined });
          await ensureModel(model, (f, text) => setDl({ f, text }));
          setDl(null); patch(id, { state: "running" });
          h.raw = await cutOut(h.src, h.w, h.h); h.paint = new PaintLayer(h.w, h.h); rebuild(h);
          patch(id, { state: "done" });
        } catch (e) { setDl(null); patch(id, { state: "error", error: friendly(e) }); }
      }
    } finally { running.current = false; }
  }, [model, patch, rebuild]);

  const add = useCallback(async (files: File[]) => {
    setError(null); const notes: string[] = [], fresh: Item[] = [];
    for (const f of files) {
      if (itemsRef.current.length + fresh.length >= MAX_IMAGES) { notes.push(`Only ${MAX_IMAGES} pictures at a time.`); break; }
      if (f.size > MAX_BYTES) { notes.push(`${f.name} is over 60 MB.`); continue; }
      if (!f.type.startsWith("image/")) { notes.push(`${f.name} is not a picture.`); continue; }
      try {
        const bmp = await createImageBitmap(f, { imageOrientation: "from-image" }), ws = workSize(bmp.width, bmp.height);
        const src = document.createElement("canvas"); src.width = ws.w; src.height = ws.h; const g = src.getContext("2d")!; g.imageSmoothingQuality = "high"; g.drawImage(bmp, 0, 0, ws.w, ws.h); bmp.close();
        const mask = document.createElement("canvas"); mask.width = ws.w; mask.height = ws.h;
        const id = nextId++; heavy.current.set(id, { blob: f, nw: Math.round(ws.w / ws.k), nh: Math.round(ws.h / ws.k), w: ws.w, h: ws.h, src, raw: null, refined: null, final: null, paint: null, mask, key: "" });
        fresh.push({ id, name: f.name || "pasted-image.png", thumb: URL.createObjectURL(f), state: "idle" });
      } catch { notes.push(`${f.name} could not be opened. HEIC and some other formats are not supported by browsers: convert it to JPG first.`); }
    }
    if (notes.length) setError(notes.join("\n")); if (!fresh.length) return;
    const first = itemsRef.current.length; itemsRef.current = [...itemsRef.current, ...fresh]; setItems(itemsRef.current); setCur(first);
    queue.current.push(...fresh.map((f) => f.id)); void runQueue();
  }, [runQueue]);

  useEffect(() => {
    const pend = takePending().map((f) => new File([f.bytes as BlobPart], f.name, { type: f.type })); if (pend.length) void add(pend);
    const onPaste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith("image/")); if (f.length) { e.preventDefault(); void add(f); } };
    addEventListener("paste", onPaste); return () => removeEventListener("paste", onPaste);
  }, [add]);

  // ---- brush ----
  const toWork = (e: React.PointerEvent) => { const c = canvas.current!, r = c.getBoundingClientRect(), s = scene(hv!, null)!; return { x: ((e.clientX - r.left) / r.width) * s.outW + s.crop.x, y: ((e.clientY - r.top) / r.height) * s.outH + s.crop.y, r }; };
  const touch = (x0: number, y0: number, x1: number, y1: number) => {
    if (!hv?.paint || !hv.refined || !hv.final || !tool) return; const rad = brush / 2, p = hv.paint; p.line(x0, y0, x1, y1, rad, hard, tool);
    const bx = Math.max(0, Math.floor(Math.min(x0, x1) - rad - 1)), by = Math.max(0, Math.floor(Math.min(y0, y1) - rad - 1)), ex = Math.min(hv.w, Math.ceil(Math.max(x0, x1) + rad + 1)), ey = Math.min(hv.h, Math.ceil(Math.max(y0, y1) + rad + 1));
    for (let y = by; y < ey; y++) for (let x = bx; x < ex; x++) { const i = y * hv.w + x; hv.final[i] = Math.max(0, Math.min(255, hv.refined[i]! + p.data[i]!)); }
    paintMask(hv.mask, hv.final, { x: bx, y: by, w: ex - bx, h: ey - by }); redraw();
  };
  const down = (e: React.PointerEvent) => { if (!tool || !hv?.paint || it?.state !== "done") return; e.currentTarget.setPointerCapture(e.pointerId); const p = toWork(e); hv.paint.begin(); drawing.current = { x: p.x, y: p.y }; touch(p.x, p.y, p.x, p.y); };
  const move = (e: React.PointerEvent) => { if (!tool) return; const p = toWork(e); setCursor({ x: e.clientX - p.r.left, y: e.clientY - p.r.top }); if (drawing.current) { touch(drawing.current.x, drawing.current.y, p.x, p.y); drawing.current = { x: p.x, y: p.y }; } };
  const up = () => { if (!drawing.current) return; drawing.current = null; hv?.paint?.end(); bump((n) => n + 1); };
  const undo = (redo = false) => { if (!hv?.paint || !hv.refined || !hv.final) return; if (redo ? hv.paint.redo() : hv.paint.undo()) { mergeInto(hv); paintMask(hv.mask, hv.final); redraw(); bump((n) => n + 1); } };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) && (t as HTMLInputElement).type !== "range") return; const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); undo(e.shiftKey); } else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); undo(true); }
      else if (!mod && e.key.toLowerCase() === "e") setTool((x) => (x === "erase" ? null : "erase")); else if (!mod && e.key.toLowerCase() === "r") setTool((x) => (x === "restore" ? null : "restore"));
      else if (e.key === "[") setBrush((b) => Math.max(4, b - 6)); else if (e.key === "]") setBrush((b) => Math.min(200, b + 6));
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  });

  // ---- export ----
  const render = async (h: Heavy, name: string): Promise<{ name: string; blob: Blob } | null> => {
    const full = await createImageBitmap(h.blob, { imageOrientation: "from-image" }); const s = scene(h, full);
    try {
      if (!s) return null; if (s.outW * s.outH > MAX_EXPORT_PIXELS) { toast("That size is too large for the browser. Pick a smaller Size."); return null; }
      const c = document.createElement("canvas"); drawScene(c, s); const b = await toBlob(c, MIME[fmt], fmt === "png" ? undefined : quality / 100); return b ? { name: `${stemOf(name)}-no-bg.${EXT[fmt]}`, blob: b } : null;
    } finally { full.close(); }
  };
  const save = async (blob: Blob, name: string) => { await platform.saveFile(name, blob.type, new Uint8Array(await blob.arrayBuffer())); };
  const download = async () => { if (!it || !hv) return; setBusy("Saving"); try { const r = await render(hv, it.name); if (r) await save(r.blob, r.name); else toast("Could not make the picture"); } catch { toast("Could not save the picture"); } finally { setBusy(null); } };
  const copy = async () => {
    if (!it || !hv) return; setBusy("Copying");
    try { const full = await createImageBitmap(hv.blob, { imageOrientation: "from-image" }), s = scene(hv, full); if (!s) return; const c = document.createElement("canvas"); if (s.outW * s.outH > MAX_EXPORT_PIXELS) { toast("That size is too large to copy. Pick a smaller Size."); full.close(); return; } drawScene(c, s); full.close(); const b = await toBlob(c, "image/png"); await navigator.clipboard.write([new ClipboardItem({ "image/png": b! })]); toast("Copied to the clipboard"); }
    catch { toast("Your browser blocked copying a picture. Use Download instead."); } finally { setBusy(null); }
  };
  const downloadAll = async () => {
    setBusy("Saving"); try {
      const out = []; for (const i of items) { const h = heavy.current.get(i.id); if (!h || i.state !== "done") continue; const r = await render(h, i.name); if (r) out.push({ name: r.name, mime: r.blob.type, bytes: new Uint8Array(await r.blob.arrayBuffer()) }); }
      if (!out.length) { toast("Nothing is ready yet"); return; } await platform.saveFile("flick-no-background.zip", "application/zip", zipOutputs(out));
    } catch { toast("Could not build the ZIP"); } finally { setBusy(null); }
  };
  const pickPhoto = async (f?: File) => { if (!f) return; try { setPhoto(await createImageBitmap(f)); setKind("image"); } catch { toast("That picture could not be opened"); } };

  if (!items.length) return (
    <div className="st st-empty">
      <div className="st-hero">
        <h1 className="page-title">{heading ?? "Background Remover"}</h1>
        <p className="muted">{blurb ?? "Cut the background out of a photo in one click. It runs on your device, so your pictures are never uploaded."}</p>
        <DropZone accept="image/*" title="Drop pictures to remove the background" hint="JPG · PNG · WebP" onFiles={(f) => void add(f)} />
        <ModelPick model={model} setModel={setModel} />
        <p className="ocr-tip"><kbd className="kbd">{/Mac/.test(navigator.platform) ? "⌘" : "Ctrl"}</kbd> <kbd className="kbd">V</kbd> pastes a picture from your clipboard.</p>
        {error && <div className="notice err" role="alert"><div><div style={{ fontWeight: 500 }}>That didn’t work</div><pre>{error}</pre></div></div>}
      </div>
    </div>
  );

  const ready = it?.state === "done", many = items.filter((i) => i.state === "done").length > 1;
  const s0 = hv && ready ? scene(hv, null) : null, shown = s0 ? { w: s0.outW, h: s0.outH } : { w: hv?.w ?? 1, h: hv?.h ?? 1 };
  return (
    <div className="st bgr">
      <div className="st-bar ocr-bar">
        <ModelPick model={model} setModel={(m) => { setModel(m); for (const i of items) if (i.state === "error") { queue.current.push(i.id); } void runQueue(); }} compact />
        <span className="ocr-sp" />
        <button className="icon-btn" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!hv?.paint?.canUndo} onClick={() => undo()}><SIcon name="undo" /></button>
        <button className="icon-btn" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!hv?.paint?.canRedo} onClick={() => undo(true)}><SIcon name="redo" /></button>
        <button className="btn btn-secondary btn-sm" aria-pressed={compare} disabled={!ready} onPointerDown={() => setCompare(true)} onPointerUp={() => setCompare(false)} onPointerLeave={() => setCompare(false)} onKeyDown={(e) => e.key === " " && setCompare(true)} onKeyUp={() => setCompare(false)} title="Hold to see the original">Hold to compare</button>
        <label className="ocr-field"><span>Zoom</span><select className="select" value={zoom} onChange={(e) => setZoom(+e.target.value)}>{[1, 1.5, 2, 3, 4].map((z) => <option key={z} value={z}>{z === 1 ? "Fit" : `${z * 100}%`}</option>)}</select></label>
        <button className="btn btn-ghost btn-sm" onClick={() => { shutdown(); queue.current = []; for (const i of items) URL.revokeObjectURL(i.thumb); heavy.current.clear(); setItems([]); setCur(0); setTool(null); }}>Start over</button>
      </div>
      {dl && <div className="ocr-note" role="status"><span>{dl.text ?? `Downloading the ${model === "best" ? "44 MB" : "4.5 MB"} model, once`}</span><div className="progress" aria-hidden="true"><i style={{ width: `${Math.round(dl.f * 100)}%` }} /></div><small>{Math.round(dl.f * 100)}%</small></div>}
      {error && <div className="notice err st-err" role="alert"><div><pre>{error}</pre></div><button className="btn btn-ghost btn-sm" onClick={() => setError(null)}>Dismiss</button></div>}
      <div className="bgr-body">
        <aside className="ocr-pages" aria-label="Pictures">
          {items.map((i, n) => <button key={i.id} className="ocr-thumb" aria-current={n === cur} onClick={() => setCur(n)} title={i.name}><img src={i.thumb} alt="" draggable={false} /><span className="ocr-thumb-n"><b>{n + 1}</b><i data-state={i.state} aria-label={i.state} /></span></button>)}
          <label className="ocr-add" title="Add more pictures">+<input type="file" hidden multiple accept="image/*" onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ""; }} /></label>
        </aside>
        <section className="bgr-view" aria-label="Picture">
          <div className="bgr-vbar"><span className="mono-name" title={it?.name}>{it?.name}</span><span className="ocr-sp" />
            <button className="icon-btn danger" aria-label="Remove this picture" title="Remove this picture" onClick={() => { if (!it) return; URL.revokeObjectURL(it.thumb); heavy.current.delete(it.id); const next = items.filter((x) => x.id !== it.id); setItems(next); setCur(Math.max(0, Math.min(cur, next.length - 1))); }}><SIcon name="trash" /></button></div>
          <div className="bgr-stage">
            {ready ? (
              <div className="bgr-canvaswrap" data-transparent={bg.kind === "transparent" || compare ? "" : undefined} style={{ aspectRatio: `${shown.w} / ${shown.h}`, width: `${zoom * 100}%`, maxHeight: zoom === 1 ? "100%" : undefined }}>
                <canvas ref={canvas} className="bgr-canvas" aria-label="Result" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { setCursor(null); up(); }} style={{ cursor: tool ? "none" : "default", touchAction: tool ? "none" : "auto" }} />
                {tool && cursor && canvas.current && <span className="bgr-cursor" aria-hidden="true" style={{ left: cursor.x, top: cursor.y, width: (brush * canvas.current.getBoundingClientRect().width) / shown.w, height: (brush * canvas.current.getBoundingClientRect().width) / shown.w }} />}
              </div>
            ) : (
              <div className="bgr-wait" role="status">
                {it?.state === "error" ? <div className="notice err"><div><div style={{ fontWeight: 500 }}>This picture could not be processed</div><pre>{it.error}</pre></div></div>
                  : <><img src={it?.thumb} alt={it?.name} className="bgr-preview" /><p className="muted">{it?.state === "running" ? "Finding the subject…" : dl ? "Getting the model ready…" : "Waiting…"}</p></>}
                {it?.state === "error" && <button className="btn btn-secondary btn-sm" onClick={() => { queue.current.push(it.id); void runQueue(); }}>Try again</button>}
              </div>
            )}
          </div>
        </section>
        <aside className="bgr-side" aria-label="Options">
          <Section title="Background">
            <div className="seg" role="tablist" aria-label="Background type">{([["transparent", "None"], ["color", "Color"], ["gradient", "Gradient"], ["blur", "Blur"], ["image", "Photo"]] as [Kind, string][]).map(([k, n]) => <button key={k} role="tab" aria-selected={kind === k} onClick={() => k === "image" && !photo ? document.getElementById("bgr-photo")?.click() : setKind(k)}>{n}</button>)}</div>
            <input id="bgr-photo" type="file" hidden accept="image/*" onChange={(e) => { void pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
            {kind === "color" && <div className="bgr-sw">{SWATCHES.map((c) => <button key={c} className="pp-sw" aria-label={c} aria-pressed={color === c} style={{ background: c }} onClick={() => setColor(c)} />)}<label className="pp-sw custom" data-active={!SWATCHES.includes(color)} title="Any color"><input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Custom color" /></label></div>}
            {kind === "gradient" && <div className="bgr-sw">{GRADIENTS.map((g) => <button key={g.id} className="pp-sw" aria-label={g.name} title={g.name} aria-pressed={grad === g.id} style={{ background: `linear-gradient(${g.angle}deg, ${g.stops[0]}, ${g.stops[1]})` }} onClick={() => setGrad(g.id)} />)}</div>}
            {kind === "blur" && <Range label="Blur" value={blur} min={5} max={100} step={1} onChange={setBlur} />}
            {kind === "image" && <button className="btn btn-secondary btn-sm" onClick={() => document.getElementById("bgr-photo")?.click()}>Choose another photo</button>}
            <label className="checkrow"><input type="checkbox" checked={shadow} onChange={(e) => setShadow(e.target.checked)} />Soft shadow</label>
          </Section>
          <Section title="Touch up" hint="Erase leftovers or bring back parts that were cut by mistake.">
            <div className="seg" role="group" aria-label="Brush"><button aria-pressed={tool === "erase"} onClick={() => setTool(tool === "erase" ? null : "erase")} disabled={!ready}>Erase (E)</button><button aria-pressed={tool === "restore"} onClick={() => setTool(tool === "restore" ? null : "restore")} disabled={!ready}>Restore (R)</button></div>
            <Range label="Brush size" value={brush} min={4} max={200} step={2} onChange={setBrush} suffix=" px" />
            <Range label="Edge softness" value={Math.round((1 - hard) * 100)} min={0} max={100} step={5} onChange={(v) => setHard(1 - v / 100)} suffix="%" />
          </Section>
          <Section title="Edges">
            <Range label="Cutoff" value={Math.round(refine.cutoff * 100)} min={10} max={90} step={1} onChange={(v) => setRefine({ ...refine, cutoff: v / 100 })} suffix="%" />
            <Range label="Softness" value={Math.round(refine.softness * 100)} min={0} max={100} step={1} onChange={(v) => setRefine({ ...refine, softness: v / 100 })} suffix="%" />
            <Range label="Grow or shrink" value={refine.shift} min={-6} max={6} step={1} onChange={(v) => setRefine({ ...refine, shift: v })} suffix=" px" />
            <button className="btn btn-ghost btn-sm" onClick={() => setRefine(DEFAULT_REFINE)}>Reset edges</button>
          </Section>
          <Section title="Save">
            <label className="checkrow"><input type="checkbox" checked={crop} onChange={(e) => setCrop(e.target.checked)} />Crop to the subject</label>
            {crop && <Range label="Space around" value={pad} min={0} max={40} step={1} onChange={setPad} suffix="%" />}
            <label className="ocr-field"><span>Format</span><select className="select" value={fmt} onChange={(e) => setFmt(e.target.value as Fmt)}><option value="png">PNG (keeps transparency)</option><option value="webp">WebP</option><option value="jpeg">JPG (no transparency)</option></select></label>
            {fmt !== "png" && <Range label="Quality" value={quality} min={40} max={100} step={1} onChange={setQuality} suffix="%" />}
            <label className="ocr-field"><span>Size</span><select className="select" value={maxSide} onChange={(e) => setMaxSide(+e.target.value)}><option value={0}>Original</option><option value={4096}>Up to 4096 px</option><option value={2048}>Up to 2048 px</option><option value={1024}>Up to 1024 px</option><option value={512}>Up to 512 px</option></select></label>
            {fmt === "jpeg" && bg.kind === "transparent" && <p className="muted bgr-note">JPG cannot be transparent, so the background will be white.</p>}
            <button className="btn btn-primary" disabled={!ready || busy !== null} onClick={() => void download()}>{busy === "Saving" ? "Saving…" : "Download"}</button>
            <div className="row-flex"><button className="btn btn-secondary btn-sm" disabled={!ready || busy !== null} onClick={() => void copy()}>Copy image</button>{many && <button className="btn btn-secondary btn-sm" disabled={busy !== null} onClick={() => void downloadAll()}>Download all (ZIP)</button>}</div>
          </Section>
        </aside>
      </div>
    </div>
  );
}

/** Applies the brush layer on top of the refined mask. */
function mergeInto(h: Heavy) { if (!h.refined || !h.final || !h.paint) return; for (let i = 0; i < h.final.length; i++) h.final[i] = Math.max(0, Math.min(255, h.refined[i]! + h.paint.data[i]!)); }
function friendly(e: unknown) { const m = (e as Error)?.message ?? ""; return /Cancelled/.test(m) ? "Cancelled." : m || "Something went wrong."; }

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) { return <section className="bgr-sec"><h2>{title}</h2>{hint && <p className="muted bgr-note">{hint}</p>}{children}</section>; }
function Range({ label, value, min, max, step, onChange, suffix = "" }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; suffix?: string }) {
  return <label className="bgr-range"><span>{label}<b className="mono">{value}{suffix}</b></span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} /></label>;
}
function ModelPick({ model, setModel, compact }: { model: BgModel["id"]; setModel: (m: BgModel["id"]) => void; compact?: boolean }) {
  const m = BG_MODELS.find((x) => x.id === model)!;
  return (
    <div className="bgr-model">
      <div className="seg" role="group" aria-label="Quality">{BG_MODELS.map((x) => <button key={x.id} aria-pressed={model === x.id} onClick={() => setModel(x.id)}>{x.name}</button>)}</div>
      {!compact && <p className="muted bgr-note">{m.blurb}</p>}
    </div>
  );
}
