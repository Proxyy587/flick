"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { zipOutputs } from "@flick/tools/src/files";
import { BG_MODES, DEFAULT_REFINE, GRADIENTS, PaintLayer, SWATCHES, exportSize, mergeAlpha, refineAlpha, stemOf, subjectBounds, workSize, isMode, type BgMode, type BgModel, type Choice, type Refine } from "@flick/tools/src/bgremove/bg-lib";
import { DropZone } from "../dropzone";
import { useApp } from "../app";
import { SIcon } from "../studio/icons";
import { platform } from "@/lib/platform";
import { takePending } from "@/lib/files";
import { DidItWork } from "../tool/after";
import { PixelIcon, Progress } from "../pixel";
import { getTool } from "@/lib/catalog";
import { openFeedback, scrubError } from "@/lib/feedback";
import { examplePicture } from "./example";
import { CANCELLED, bigDownload, cutOut, forgetFailures, readDevice, shutdown, type Loading } from "./engine";
import { cleanPicture, drawScene, paintMask, type Bg, type Scene } from "./compose";

const MAX_IMAGES = 40, MAX_BYTES = 60 * 1024 * 1024, MAX_EXPORT_PIXELS = 64_000_000;
type State = "idle" | "loading" | "running" | "done" | "error";
interface Item { id: number; name: string; thumb: string; state: State; error?: string; used?: Choice }
/** The big arrays live outside React state so a brush stroke never copies them. */
interface Heavy { blob: Blob; nw: number; nh: number; w: number; h: number; src: HTMLCanvasElement; raw: Uint8ClampedArray | null; refined: Uint8ClampedArray | null; final: Uint8ClampedArray | null; paint: PaintLayer | null; mask: HTMLCanvasElement; key: string; clean: HTMLCanvasElement | null }
type Kind = Bg["kind"]; type Fmt = "png" | "webp" | "jpeg";
const MIME: Record<Fmt, string> = { png: "image/png", webp: "image/webp", jpeg: "image/jpeg" }, EXT: Record<Fmt, string> = { png: "png", webp: "webp", jpeg: "jpg" };
let nextId = 1;
const LS = "gb:bg:v2";
const readMode = (): BgMode => { try { const v = localStorage.getItem(LS); if (isMode(v)) return v; } catch { /* blocked */ } return "auto"; };
const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));

/** The three versions as a person would compare them. Sizes come from the models themselves where they are known. */
const VERSIONS: Record<Exclude<BgMode, "auto">, { name: string; good: string; mb: number }> = {
  small: { name: "Quick", good: "Fine for products and clear shapes.", mb: 42 },
  lite: { name: "Better edges", good: "Keeps hair, fur and fine detail.", mb: 94 },
  full: { name: "Finest edges", good: "The most detail. Needs a fast computer.", mb: 451 },
};
const idMode = (m: BgModel): Exclude<BgMode, "auto"> => (m.id === "full" ? "full" : m.id === "lite" ? "lite" : "small");
/** Nothing large is fetched until someone chose it. The version their device can handle is picked for them, or the quick one when they asked their browser to save data. */
function DownloadChoice({ ask, onPick }: { ask: BgModel; onPick: (m: Exclude<BgMode, "auto">) => void }) {
  const best = idMode(ask), [v, setV] = useState<Exclude<BgMode, "auto">>(() => ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData ? "small" : best));
  const list = (best === "full" ? ["full", "lite", "small"] : ["lite", "small"]) as Exclude<BgMode, "auto">[];
  return (
    <form className="bgr-ask" onSubmit={(e) => { e.preventDefault(); onPick(v); }}>
      <fieldset><legend>How good should the edges be?</legend>
        {list.map((m) => <label key={m} data-on={v === m}><input type="radio" name="bgr-version" value={m} checked={v === m} onChange={() => setV(m)} /><span><b>{VERSIONS[m].name}{m === best && <i>Suggested</i>}</b>{VERSIONS[m].good}</span><span className="num">{VERSIONS[m].mb} MB</span></label>)}</fieldset>
      <button className="btn btn-primary tk-main" data-main-action>Remove background</button>
      <p>Downloads {VERSIONS[v].mb} MB, once. After that it works offline. Your photo stays on this device.</p>
    </form>
  );
}

export function BgEditor({ heading }: { heading?: string; blurb?: string }) {
  const { toast } = useApp();
  const [items, setItems] = useState<Item[]>([]), [cur, setCur] = useState(0), [error, setError] = useState<string | null>(null);
  const [mode, setModeState] = useState<BgMode>("auto"), [dl, setDl] = useState<Loading | null>(null), [phone, setPhone] = useState(false), modeRef = useRef(mode), fellBack = useRef(false);
  const [kind, setKind] = useState<Kind>("transparent"), [color, setColor] = useState("#ffffff"), [grad, setGrad] = useState(GRADIENTS[0]!.id), [blur, setBlur] = useState(50), [photo, setPhoto] = useState<ImageBitmap | null>(null);
  const [refine, setRefine] = useState<Refine>(DEFAULT_REFINE), [shadow, setShadow] = useState(false), [tidy, setTidy] = useState(true), [crop, setCrop] = useState(false), [pad, setPad] = useState(8);
  const [fmt, setFmt] = useState<Fmt>("png"), [quality, setQuality] = useState(92), [maxSide, setMaxSide] = useState(0);
  const [tool, setTool] = useState<"erase" | "restore" | null>(null), [brush, setBrush] = useState(36), [hard, setHard] = useState(0.6), [zoom, setZoom] = useState(1), [compare, setCompare] = useState(false);
  const [, bump] = useState(0), [busy, setBusy] = useState<string | null>(null), [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  /** A big model that is not on this device yet waits for a yes; how far the before/after line is from the left. */
  const [ask, setAsk] = useState<BgModel | null>(null), agreed = useRef(false), [split, setSplit] = useState(45), original = useRef<HTMLCanvasElement>(null);
  const heavy = useRef(new Map<number, Heavy>()), canvas = useRef<HTMLCanvasElement>(null), raf = useRef(0), drawing = useRef<{ x: number; y: number } | null>(null), queue = useRef<number[]>([]), running = useRef(false), itemsRef = useRef(items);
  itemsRef.current = items;
  const it = items[cur] ?? items[0], hv = it ? heavy.current.get(it.id) : undefined;
  const bg: Bg = useMemo(() => kind === "color" ? { kind, color } : kind === "gradient" ? { kind, stops: GRADIENTS.find((g) => g.id === grad)!.stops, angle: GRADIENTS.find((g) => g.id === grad)!.angle } : kind === "blur" ? { kind, amount: blur } : kind === "image" ? { kind, image: photo } : { kind: "transparent" }, [kind, color, grad, blur, photo]);
  const bgRef = useRef(bg); bgRef.current = bg;
  const refineKey = `${refine.cutoff}|${refine.softness}|${refine.shift}`;

  useEffect(() => { modeRef.current = readMode(); setModeState(modeRef.current); void readDevice().then((d) => setPhone(d.phone)); return () => { shutdown(); for (const i of itemsRef.current) URL.revokeObjectURL(i.thumb); }; }, []);
  const patch = useCallback((id: number, d: Partial<Item>) => setItems((a) => a.map((x) => (x.id === id ? { ...x, ...d } : x))), []);

  /** The scene for one picture. `full` uses the original-resolution picture and scales to the chosen export size. */
  const scene = useCallback((h: Heavy, full: ImageBitmap | null): Scene | null => {
    if (!h.final) return null;
    const k = full ? h.nw / h.w : 1; let c = { x: 0, y: 0, w: h.w, h: h.h };
    if (crop) { const b = subjectBounds(h.final, h.w, h.h); if (b) { const p = Math.round((Math.max(b.w, b.h) * pad) / 100), x0 = Math.max(0, b.x - p), y0 = Math.max(0, b.y - p), x1 = Math.min(h.w, b.x + b.w + p), y1 = Math.min(h.h, b.y + b.h + p); c = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; } }
    const sc = { x: c.x * k, y: c.y * k, w: c.w * k, h: c.h * k }, o = full ? exportSize(Math.round(sc.w), Math.round(sc.h), maxSide) : { w: Math.round(sc.w), h: Math.round(sc.h) };
    const b2: Bg = full && fmt === "jpeg" && bgRef.current.kind === "transparent" ? { kind: "color", color: "#ffffff" } : bgRef.current;
    return { src: full ? (tidy ? cleanPicture(full, h.nw, h.nh, h.mask) : full) : (tidy && (h.clean ??= cleanPicture(h.src, h.w, h.h, h.mask))) || h.src, srcW: full ? h.nw : h.w, srcH: full ? h.nh : h.h, mask: h.mask, crop: sc, outW: Math.max(1, o.w), outH: Math.max(1, o.h), bg: b2, shadow };
  }, [crop, pad, shadow, tidy, maxSide, fmt]);

  const redraw = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => { const h = itemsRef.current[cur] && heavy.current.get(itemsRef.current[cur]!.id), c = canvas.current; if (!h || !c) return; const s = scene(h, null); if (!s) return; drawScene(c, s); if (original.current) drawScene(original.current, { ...s, src: h.src }, true); });
  }, [cur, scene, compare]);
  useEffect(() => { redraw(); }, [redraw, bg, items, refineKey, tool]);

  /** Recomputes the final mask from the raw one: refine settings first, brush corrections on top. */
  const rebuild = useCallback((h: Heavy) => {
    if (!h.raw || !h.paint) return; h.refined = refineAlpha(h.raw, h.w, h.h, refine); h.final = mergeAlpha(h.refined, h.paint.data); h.key = refineKey; paintMask(h.mask, h.final); h.clean = null;
  }, [refine, refineKey]);
  const rebuildRef = useRef(rebuild); rebuildRef.current = rebuild;
  useEffect(() => { if (!hv || !hv.raw || hv.key === refineKey) return; const t = setTimeout(() => { rebuild(hv); redraw(); bump((n) => n + 1); }, 60); return () => clearTimeout(t); }, [refineKey, hv, rebuild, redraw]);

  const runQueue = useCallback(async () => {
    if (running.current) return; running.current = true;
    try {
      if (!agreed.current && queue.current.length) { const big = await bigDownload(modeRef.current); if (big) { setAsk(big); return; } }
      while (queue.current.length) {
        const id = queue.current.shift()!, h = heavy.current.get(id); if (!h) continue;
        try {
          patch(id, { state: "loading", error: undefined });
          const { alpha, used } = await cutOut(h.src, h.w, h.h, modeRef.current, (l) => { setDl(l); patch(id, { state: l ? "loading" : "running" }); });
          if (!heavy.current.has(id)) continue;
          h.raw = alpha; h.paint ??= new PaintLayer(h.w, h.h); rebuildRef.current(h);   // brush strokes survive a change of mode
          patch(id, { state: "done", used }); if (used.model.id === "compact" && modeRef.current !== "small" && !fellBack.current && !(await readDevice()).phone) { fellBack.current = true; toast("The better version could not be downloaded, so a smaller one did this. To try again, open More settings and choose a Quality."); }
        } catch (e) {
          setDl(null); if ((e as Error).message === CANCELLED) { if (queue.current.includes(id)) continue; }
          patch(id, h.raw ? { state: "done" } : { state: "error", error: friendly(e) }); if (h.raw) toast(friendly(e));
        }
      }
    } finally { running.current = false; }
  }, [patch, toast]);
  /** A new mode redoes the picture on screen and everything still waiting. Finished pictures keep what they have. */
  const setMode = (m: BgMode) => {
    const small = (i?: Item) => !phone && modeRef.current !== "small" && i?.used?.model.id === "compact"; if (m === modeRef.current && !small(it)) return; forgetFailures(); fellBack.current = false; agreed.current = true; setAsk(null); setDl(null); modeRef.current = m; setModeState(m); try { localStorage.setItem(LS, m); } catch { /* blocked */ }
    const again = itemsRef.current.filter((i, n) => n === cur || i.state !== "done").map((i) => i.id); if (!again.length) return;
    queue.current = again; again.forEach((id) => patch(id, { state: "idle", error: undefined })); shutdown(); void runQueue();
  };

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
        const id = nextId++; heavy.current.set(id, { blob: f, nw: Math.round(ws.w / ws.k), nh: Math.round(ws.h / ws.k), w: ws.w, h: ws.h, src, raw: null, refined: null, final: null, paint: null, mask, key: "", clean: null });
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
  const up = () => { if (!drawing.current) return; drawing.current = null; hv?.paint?.end(); if (hv) hv.clean = null; redraw(); bump((n) => n + 1); };
  const undo = (redo = false) => { if (!hv?.paint || !hv.refined || !hv.final) return; if (redo ? hv.paint.redo() : hv.paint.undo()) { mergeInto(hv); paintMask(hv.mask, hv.final); hv.clean = null; redraw(); bump((n) => n + 1); } };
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
  const pickPhoto = async (f?: File) => { if (!f) return; try { setPhoto(await createImageBitmap(f)); setKind("image"); setSplit(0); } catch { toast("That picture could not be opened"); } };

  const ready = it?.state === "done", fixing = tool !== null, doneCount = items.filter((i) => i.state === "done").length, opened = items.some((i) => i.used);   // the choices stay put while a picture is redone
  const pick = (k: Kind) => { if (k === "image" && !photo) { document.getElementById("bgr-photo")?.click(); return; } setKind(k); setSplit(0); };
  const startOver = () => { queue.current = []; shutdown(); setAsk(null); setDl(null); for (const i of items) URL.revokeObjectURL(i.thumb); heavy.current.clear(); itemsRef.current = []; setItems([]); setCur(0); setTool(null); setError(null); setSplit(45); };
  const problem = error && <div className="tk-warn" role="alert"><span style={{ whiteSpace: "pre-wrap" }}>{error}</span><button className="btn btn-secondary btn-sm" onClick={() => setError(null)}>OK</button></div>;
  if (!items.length) return (
    <div className="st st-empty">
      <div className="st-hero bgr-start tk">
        <h1 className="page-title">{heading ?? "Remove the background from a picture"}</h1>
        <p className="muted">Add a photo and get it back without its background. It never leaves your device.</p>
        {problem}
        <DropZone accept="image/*" title="Drop a photo here" hint="JPG, PNG or WebP" onFiles={(f) => void add(f)} />
        <button type="button" className="bgr-try" onClick={() => void examplePicture().then((f) => add([f]))}><ExampleThumb /><span><b>No photo at hand?</b>Try it with this one</span></button>
      </div>
    </div>
  );

  const s0 = hv && ready ? scene(hv, null) : null, shown = s0 ? { w: s0.outW, h: s0.outH } : { w: hv?.w ?? 1, h: hv?.h ?? 1 };
  const smaller: BgMode | null = !ask && !dl ? null : (ask ?? dl!.choice.model).id === "full" ? "lite" : (ask ?? dl!.choice.model).id === "lite" ? "small" : null, smallerSize = smaller === "lite" ? "94 MB" : "42 MB";
  const cursorSize = canvas.current && cursor ? (brush * canvas.current.getBoundingClientRect().width) / shown.w : 0;
  return (
    <div className="st bgr tk">
      <h1 className="sr-only">{heading ?? "Background Remover"}</h1>
      <div className="bgr-body" data-alone={!opened}>
        <section className="bgr-view" aria-label="Picture">
          {problem}
          <div className="bgr-stage">
            {ready ? (
              <div className="bgr-canvaswrap" data-transparent={bg.kind === "transparent" ? "" : undefined} style={{ aspectRatio: `${shown.w} / ${shown.h}`, ["--r" as string]: shown.w / shown.h, ["--zoom" as string]: fixing ? zoom : 1, ["--x" as string]: `${split}%` }}>
                <canvas ref={canvas} className="bgr-canvas" aria-label="Your picture without its background" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { setCursor(null); up(); }} style={{ cursor: tool ? "none" : "default", touchAction: tool ? "none" : "auto" }} />
                {!fixing && <><canvas ref={original} className="bgr-orig" aria-hidden="true" />{split > 12 && <span className="pv-tag l">Before</span>}{split < 88 && <span className="pv-tag r">After</span>}<span className="pv-handle" aria-hidden="true"><i /></span>
                  <input className="bgr-split" type="range" min={0} max={100} value={split} aria-label="Compare before and after" onChange={(e) => setSplit(+e.target.value)} /></>}
                {fixing && compare && <canvas ref={original} className="bgr-orig bgr-whole" aria-hidden="true" />}
                {fixing && cursor && <span className="bgr-cursor" aria-hidden="true" style={{ left: cursor.x, top: cursor.y, width: cursorSize, height: cursorSize }} />}
              </div>
            ) : (
              <div className="bgr-wait">
                <img src={it?.thumb} alt={it?.name} className="bgr-preview" />
                {it?.state === "error" ? (
                  <div className="tk-error" role="alert"><div><strong>This picture didn’t work</strong><p>{it.error}</p><div className="row-flex gap-2 wrap"><button className="btn btn-primary" onClick={() => { queue.current.push(it.id); void runQueue(); }}>Try again</button><button className="btn btn-secondary" onClick={() => openFeedback({ tool: "Background Remover", error: scrubError(it.error ?? "", [], [it.name]) })}>Tell us what happened</button></div></div></div>
                ) : ask ? (
                  <DownloadChoice ask={ask} onPick={(m) => { if (m !== idMode(ask)) { setMode(m); return; } agreed.current = true; setAsk(null); setDl({ choice: { model: ask, provider: "wasm" }, fraction: 0 }); void runQueue(); }} />
                ) : (
                  <div className="bgr-busy" role="status"><strong>{it?.state === "running" ? "Removing the background" : dl && !dl.status ? "Getting ready, first time only" : dl ? "Almost ready" : "Waiting its turn"}</strong>
                    <Progress value={dl && !dl.status ? dl.fraction : 0} />
                    <p>{dl && !dl.status ? `${Math.round(dl.fraction * mb(dl.choice.model))} of ${mb(dl.choice.model)} MB. Your photo stays on this device.` : "This takes a few seconds, longer on older devices."}</p>
                    {dl && !dl.status && smaller && <button className="btn btn-secondary" onClick={() => setMode(smaller)}>Use a smaller one instead ({smallerSize})</button>}</div>
                )}
              </div>
            )}
          </div>
          <div className="bgr-strip" aria-label="Pictures" role="group">
            {items.map((i, n) => <button key={i.id} className="ocr-thumb" aria-current={n === cur} aria-label={`Picture ${n + 1}, ${i.name}, ${WORD[i.state]}`} onClick={() => setCur(n)} title={i.name}><img src={i.thumb} alt="" draggable={false} /><span className="ocr-thumb-n"><b>{n + 1}</b><i data-state={i.state} /></span></button>)}
            <label className="bgr-add"><PixelIcon name="plus" size={16} />Add photos<input type="file" className="sr-only" multiple accept="image/*" onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ""; }} /></label>
            {!opened && <button className="btn btn-ghost btn-sm" onClick={startOver}>Start over</button>}
          </div>
        </section>
        {opened && <aside className="bgr-side" aria-label={fixing ? "Fix the edges" : "Your result"}>
          {fixing ? <>
            <div className="bgr-sec"><h2>Fix the edges</h2><p className="tk-help">Paint over the picture. Erase what should go, or bring back what is missing.</p>
              <div className="tk-seg" role="group" aria-label="Brush"><button aria-pressed={tool === "erase"} onClick={() => setTool("erase")}>Erase</button><button aria-pressed={tool === "restore"} onClick={() => setTool("restore")}>Bring back</button></div>
              <Range label="Brush size" value={brush} min={4} max={200} step={2} onChange={setBrush} suffix=" px" />
              <Range label="Soft brush" value={Math.round((1 - hard) * 100)} min={0} max={100} step={5} onChange={(v) => setHard(1 - v / 100)} suffix="%" />
              <div className="row-flex gap-2 wrap"><button className="btn btn-secondary" title="Undo (Ctrl Z)" disabled={!hv?.paint?.canUndo} onClick={() => undo()}><SIcon name="undo" />Undo</button><button className="btn btn-secondary" title="Redo (Ctrl Shift Z)" disabled={!hv?.paint?.canRedo} onClick={() => undo(true)}><SIcon name="redo" />Redo</button>
                <button className="btn btn-secondary" aria-pressed={compare} onPointerDown={() => setCompare(true)} onPointerUp={() => setCompare(false)} onPointerLeave={() => setCompare(false)} onKeyDown={(e) => e.key === " " && setCompare(true)} onKeyUp={() => setCompare(false)}>Hold to see the original</button></div>
              <label className="ocr-field"><span>Zoom</span><select className="select" value={zoom} onChange={(e) => setZoom(+e.target.value)}>{[1, 1.5, 2, 3, 4].map((z) => <option key={z} value={z}>{z === 1 ? "Fit" : `${z * 100}%`}</option>)}</select></label></div>
            <button className="btn btn-primary tk-main" data-main-action onClick={() => setTool(null)}>Done fixing</button>
          </> : <>
            <div className="bgr-sec"><button className="btn btn-primary tk-main" data-main-action disabled={!ready || busy !== null} onClick={() => void download()}><PixelIcon name="download" size={18} />{busy === "Saving" ? "Saving…" : "Download"}</button>
              {doneCount > 1 && <button className="btn btn-secondary tk-main" disabled={busy !== null} onClick={() => void downloadAll()}>Download all {doneCount} as a ZIP</button>}
              {fmt === "jpeg" && bg.kind === "transparent" && <p className="tk-help">JPG can’t be see-through, so the background will be white.</p>}</div>
            <fieldset className="bgr-sec" disabled={!ready}><legend>New background</legend>
              <div className="bgr-bgs" role="group" aria-label="New background">{([["transparent", "None"], ["color", "Colour"], ["image", "Photo"]] as [Kind, string][]).map(([k, n]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => pick(k)}><i data-k={k} style={k === "color" ? { background: color } : undefined}>{k === "image" && <PixelIcon name="images" size={20} />}</i>{n}</button>)}</div>
              <input id="bgr-photo" type="file" hidden accept="image/*" onChange={(e) => { void pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
              {kind === "color" && <div className="bgr-sw">{SWATCHES.map((c) => <button key={c} type="button" className="pp-sw" aria-label={`Colour ${c}`} aria-pressed={color === c} style={{ background: c }} onClick={() => setColor(c)} />)}<label className="pp-sw custom" data-active={!SWATCHES.includes(color)} title="Any colour"><input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Any colour" /></label></div>}
              {kind === "image" && <button type="button" className="btn btn-secondary btn-sm" onClick={() => document.getElementById("bgr-photo")?.click()}>Choose another photo</button>}</fieldset>
            <button className="btn btn-secondary bgr-fix" disabled={!ready} onClick={() => { setTool("erase"); setCompare(false); }}><PixelIcon name="pencil" size={18} /><span>Fix the edges<small>Something missing or left over?</small></span></button>
            {ready && mode === "small" && !phone && it?.used?.model.id === "compact" && <button className="btn btn-secondary bgr-fix" onClick={() => setMode("lite")}><PixelIcon name="download" size={18} /><span>Get better edges<small>{VERSIONS.lite.mb} MB, once. Best for hair and fur.</small></span></button>}
            <details className="tk-more bgr-more"><summary><PixelIcon name="chevron" size={16} /><span>More settings<small>File type, size, edges, quality</small></span></summary>
              <Section title="File">
                <label className="ocr-field"><span>Type</span><select className="select" value={fmt} onChange={(e) => setFmt(e.target.value as Fmt)}><option value="png">PNG, see-through</option><option value="webp">WebP, smaller</option><option value="jpeg">JPG, filled in</option></select></label>
                {fmt !== "png" && <Range label="Picture quality" value={quality} min={40} max={100} step={1} onChange={setQuality} suffix="%" />}
                <label className="ocr-field"><span>Size</span><select className="select" value={maxSide} onChange={(e) => setMaxSide(+e.target.value)}><option value={0}>Same as the photo</option><option value={4096}>Up to 4096 px</option><option value={2048}>Up to 2048 px</option><option value={1024}>Up to 1024 px</option><option value={512}>Up to 512 px</option></select></label>
                <label className="checkrow"><input type="checkbox" checked={crop} onChange={(e) => setCrop(e.target.checked)} />Trim empty space around it</label>
                {crop && <Range label="Space to leave" value={pad} min={0} max={40} step={1} onChange={setPad} suffix="%" />}
                <button className="btn btn-secondary btn-sm" disabled={!ready || busy !== null} onClick={() => void copy()}>Copy picture</button>
              </Section>
              <Section title="Other backgrounds">
                <div className="tk-seg" role="group" aria-label="Other backgrounds"><button aria-pressed={kind === "gradient"} onClick={() => pick("gradient")}>Gradient</button><button aria-pressed={kind === "blur"} onClick={() => pick("blur")}>Blur the original</button></div>
                {kind === "gradient" && <div className="bgr-sw">{GRADIENTS.map((g) => <button key={g.id} className="pp-sw" aria-label={g.name} title={g.name} aria-pressed={grad === g.id} style={{ background: `linear-gradient(${g.angle}deg, ${g.stops[0]}, ${g.stops[1]})` }} onClick={() => setGrad(g.id)} />)}</div>}
                {kind === "blur" && <Range label="How blurry" value={blur} min={5} max={100} step={1} onChange={setBlur} />}
                <label className="checkrow"><input type="checkbox" checked={shadow} onChange={(e) => setShadow(e.target.checked)} />Soft shadow</label>
              </Section>
              <Section title="Outline">
                <Range label="Cut closer" value={Math.round(refine.cutoff * 100)} min={10} max={90} step={1} onChange={(v) => setRefine({ ...refine, cutoff: v / 100 })} suffix="%" />
                <Range label="Softness" value={Math.round(refine.softness * 100)} min={0} max={100} step={1} onChange={(v) => setRefine({ ...refine, softness: v / 100 })} suffix="%" />
                <Range label="Grow or shrink" value={refine.shift} min={-6} max={6} step={1} onChange={(v) => setRefine({ ...refine, shift: v })} suffix=" px" />
                <label className="checkrow"><input type="checkbox" checked={tidy} onChange={(e) => setTidy(e.target.checked)} />Remove old background colour from the edge</label>
                <button className="btn btn-ghost btn-sm" onClick={() => { setRefine(DEFAULT_REFINE); setTidy(true); }}>Reset the outline</button>
              </Section>
              <Section title="Cut-out quality"><ModePick mode={mode} setMode={setMode} phone={phone} />{ready && it?.used && <p className="tk-help bgr-used">This picture used the {it.used.model.name} version.</p>}</Section>
            </details>
            <div className="bgr-end">{ready && <DidItWork tool={getTool("background-remover")!} />}<div className="row-flex gap-2 wrap"><button className="btn btn-ghost btn-sm" onClick={startOver}>Start over</button>{items.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => { if (!it) return; URL.revokeObjectURL(it.thumb); heavy.current.delete(it.id); const next = items.filter((x) => x.id !== it.id); setItems(next); setCur(Math.max(0, Math.min(cur, next.length - 1))); }}>Remove this picture</button>}</div></div>
          </>}
        </aside>}
      </div>
    </div>
  );
}
/** Sizes as the rest of the site states them. */
const mb = (m: BgModel) => ({ full: 451, lite: 94, compact: 42 })[m.id];
const WORD: Record<State, string> = { idle: "waiting", loading: "getting ready", running: "working", done: "done", error: "did not work" };

/** Applies the brush layer on top of the refined mask. */
function mergeInto(h: Heavy) { if (!h.refined || !h.final || !h.paint) return; for (let i = 0; i < h.final.length; i++) h.final[i] = Math.max(0, Math.min(255, h.refined[i]! + h.paint.data[i]!)); }
function friendly(e: unknown) { const m = (e as Error)?.message ?? ""; return /Cancelled/.test(m) ? "Cancelled." : m || "Something went wrong."; }

function Section({ title, children }: { title: string; children: React.ReactNode }) { return <section className="bgr-sec"><h3>{title}</h3>{children}</section>; }
function Range({ label, value, min, max, step, onChange, suffix = "" }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; suffix?: string }) {
  return <label className="bgr-range"><span>{label}<b>{value}{suffix}</b></span><input type="range" className="tk-range" style={{ ["--fill" as string]: `${((value - min) / (max - min)) * 100}%` }} min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} /></label>;
}
function ModePick({ mode, setMode, phone }: { mode: BgMode; setMode: (m: BgMode) => void; phone: boolean }) {
  if (phone) return <p className="tk-help">Phones use the Quick version, 42 MB. On a computer you get finer edges.</p>;
  return <><div className="tk-seg" role="group" aria-label="Quality">{BG_MODES.map((x) => <button key={x.id} aria-pressed={mode === x.id} onClick={() => setMode(x.id)}>{x.name}</button>)}</div><p className="tk-help bgr-note">{BG_MODES.find((x) => x.id === mode)!.blurb}</p></>;
}
function ExampleThumb() {
  const [url, setUrl] = useState(""); useEffect(() => { let u = "", off = false; void examplePicture().then((f) => { if (!off) setUrl(u = URL.createObjectURL(f)); }); return () => { off = true; URL.revokeObjectURL(u); }; }, []);
  return url ? <img src={url} alt="" /> : <i />;
}
