"use client";
/** Dither kit: ordered (Bayer) dither drawn on canvas. Deterministic, redraws only when something changes, jumps to the end state under reduced motion.
 *  DitherReveal: an image resolving from coarse 1-bit paper dither to the real picture as progress rises.
 *  DitherBurst: a radial dither halo for the drop card.
 *  UploadCard: the processing card (reveal + mono name + progress segments + done line).
 *  DragPill: a small pill that follows the pointer while a file is dragged over the page. */
import { useEffect, useRef, useState } from "react";
import { PixelIcon } from "./pixel";

export const reduced = () => {
  if (typeof document === "undefined") return true;
  const pref = document.documentElement.dataset.reducedMotion;
  if (pref === "true") return true;
  if (pref === "false") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
};

/* 8x8 Bayer matrix as thresholds in (0,1). */
const BAYER8 = (() => {
  let m = [[0, 2], [3, 1]];
  for (let k = 0; k < 2; k++) {
    const n = m.length, o: number[][] = [];
    for (let y = 0; y < n * 2; y++) { o.push([]); for (let x = 0; x < n * 2; x++) { const b = m[y % n]![x % n]! * 4; o[y]!.push(b + [[0, 2], [3, 1]][Math.floor(y / n)]![Math.floor(x / n)]!); } }
    m = o;
  }
  return m.map((r) => r.map((v) => (v + 0.5) / 64));
})();
export const bayer = (x: number, y: number) => BAYER8[y & 7]![x & 7]!;

const css = (el: Element, name: string, fallback: string) => getComputedStyle(el).getPropertyValue(name).trim() || fallback;
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

export type DitherSource = Blob | string | ImageBitmap | HTMLImageElement | HTMLCanvasElement | null | undefined;

async function toImage(src: DitherSource): Promise<CanvasImageSource | null> {
  if (!src) return null;
  try {
    if (typeof src === "string") {
      const img = new Image(); img.decoding = "async"; img.src = src; await img.decode(); return img;
    }
    if (src instanceof Blob) return await createImageBitmap(src);
    return src;
  } catch { return null; }
}
const dimsOf = (i: CanvasImageSource) => {
  const a = i as { width?: number; height?: number; naturalWidth?: number; videoWidth?: number; naturalHeight?: number };
  return { w: a.naturalWidth || a.width || 1, h: a.naturalHeight || a.height || 1 };
};
/** Stand-in picture for sources that cannot be decoded (PDF, HEIC, text): a seeded soft gradient with a few discs, so the reveal still reads as a reveal. */
function placeholder(seed: string): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = 160; c.height = 100;
  const g = c.getContext("2d")!, h = hash(seed), hue = h % 360;
  const gr = g.createLinearGradient(0, 0, 160, 100); gr.addColorStop(0, `hsl(${hue} 45% 62%)`); gr.addColorStop(1, `hsl(${(hue + 50) % 360} 50% 38%)`);
  g.fillStyle = gr; g.fillRect(0, 0, 160, 100);
  for (let i = 0; i < 4; i++) { g.fillStyle = `hsl(${(hue + 120 + i * 40) % 360} 55% ${60 + i * 6}% / 0.6)`; g.beginPath(); g.arc(((h >>> (i * 3)) % 140) + 10, ((h >>> (i * 2 + 1)) % 80) + 10, 14 + ((h >>> i) % 22), 0, 7); g.fill(); }
  return c;
}

interface Layers { w: number; h: number; dpr: number; coarse: HTMLCanvasElement; fine: HTMLCanvasElement; real: HTMLCanvasElement; row: number }

function coverRect(sw: number, sh: number, dw: number, dh: number) {
  const s = Math.max(dw / sw, dh / sh), w = sw * s, h = sh * s;
  return { x: (dw - w) / 2, y: (dh - h) / 2, w, h };
}
function sample(img: CanvasImageSource, cols: number, rows: number) {
  const s = document.createElement("canvas"); s.width = cols; s.height = rows;
  const g = s.getContext("2d", { willReadFrequently: true })!, { w, h } = dimsOf(img), r = coverRect(w, h, cols, rows);
  g.imageSmoothingQuality = "high"; g.drawImage(img, r.x, r.y, r.w, r.h);
  return g.getImageData(0, 0, cols, rows).data;
}
function buildLayers(img: CanvasImageSource, w: number, h: number, dpr: number, ink: string, paper: string): Layers {
  const mk = () => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * dpr)); c.height = Math.max(1, Math.round(h * dpr)); return c; };
  const coarse = mk(), fine = mk(), real = mk();
  // coarse: 1-bit ink on paper, 8 css px cells
  { const cell = 8, cols = Math.ceil(w / cell), rows = Math.ceil(h / cell), d = sample(img, cols, rows), g = coarse.getContext("2d")!;
    g.fillStyle = paper; g.fillRect(0, 0, coarse.width, coarse.height); g.fillStyle = ink;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const i = (y * cols + x) * 4, l = (0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!) / 255; if (l < bayer(x, y) * 0.92 + 0.04) g.fillRect(x * cell * dpr, y * cell * dpr, cell * dpr, cell * dpr); } }
  // fine: 3 css px cells, 4 levels per channel
  { const cell = 3, cols = Math.ceil(w / cell), rows = Math.ceil(h / cell), d = sample(img, cols, rows), g = fine.getContext("2d")!;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4, t = bayer(x, y) - 0.5, q = (v: number) => Math.max(0, Math.min(3, Math.floor((v / 255) * 3 + 0.5 + t * 0.9))) * 85;
      g.fillStyle = `rgb(${q(d[i]!)} ${q(d[i + 1]!)} ${q(d[i + 2]!)})`; g.fillRect(x * cell * dpr, y * cell * dpr, cell * dpr, cell * dpr);
    } }
  // real: the picture itself
  { const g = real.getContext("2d")!, { w: iw, h: ih } = dimsOf(img), r = coverRect(iw, ih, real.width, real.height); g.imageSmoothingQuality = "high"; g.drawImage(img, r.x, r.y, r.w, r.h); }
  return { w, h, dpr, coarse, fine, real, row: 8 * dpr };
}

/** Draws one layer over the area the scan front has passed: whole rows above it plus the left part of the current row. */
function paintFront(g: CanvasRenderingContext2D, L: Layers, layer: HTMLCanvasElement, front: number) {
  if (front <= 0) return;
  const W = layer.width, H = layer.height, rows = Math.ceil(H / L.row), u = Math.min(1, front) * rows, full = Math.floor(u);
  const fh = Math.min(H, full * L.row);
  if (fh > 0) g.drawImage(layer, 0, 0, W, fh, 0, 0, W, fh);
  if (full < rows) { const frac = u - full, y = full * L.row, hh = Math.min(L.row, H - y), ww = Math.round(W * frac); if (ww > 0) g.drawImage(layer, 0, y, ww, hh, 0, y, ww, hh); }
}

export function DitherReveal({ source, progress, seed = "", className, label, onDimensions }: { source?: DitherSource; progress: number; seed?: string; className?: string; label?: string; onDimensions?: (w: number, h: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const st = useRef({ layers: null as Layers | null, shown: 0, target: 0, raf: 0, bytes: 0 });
  const [rev, setRev] = useState(0);
  const dimsCb = useRef(onDimensions); dimsCb.current = onDimensions;

  const draw = () => {
    const c = ref.current, s = st.current;
    if (!c || !s.layers) return;
    const g = c.getContext("2d")!, L = s.layers, p = s.shown;
    g.fillStyle = css(c, "--paper", "#f8f5ef"); g.fillRect(0, 0, c.width, c.height);
    const f = p * 1.5;
    paintFront(g, L, L.coarse, f); paintFront(g, L, L.fine, f - 0.25); paintFront(g, L, L.real, f - 0.5);
  };
  const tick = () => {
    const s = st.current; s.raf = 0;
    const d = s.target - s.shown;
    if (Math.abs(d) < 0.002 || reduced()) s.shown = s.target; else { s.shown += d * 0.2; s.raf = requestAnimationFrame(tick); }
    draw();
  };
  const kick = () => { const s = st.current; if (reduced()) { s.shown = s.target; draw(); } else if (!s.raf) s.raf = requestAnimationFrame(tick); };

  // (re)build layers when the source or the size changes
  useEffect(() => {
    const c = ref.current; if (!c) return;
    let dead = false;
    const build = async () => {
      const box = c.getBoundingClientRect(); if (box.width < 2 || box.height < 2) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.round(box.width * dpr); c.height = Math.round(box.height * dpr);
      const img = (await toImage(source)) ?? placeholder(seed || "x");
      if (dead) return;
      const { w, h } = dimsOf(img); if (source) dimsCb.current?.(w, h);
      const cs = getComputedStyle(c);
      st.current.layers = buildLayers(img, box.width, box.height, dpr, cs.getPropertyValue("--ink").trim() || "#1c1b19", cs.getPropertyValue("--paper").trim() || "#f8f5ef");
      setRev((r) => r + 1);
      draw();
    };
    void build();
    const ro = new ResizeObserver(() => { void build(); }); ro.observe(c);
    const mo = new MutationObserver(() => { void build(); }); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => { dead = true; ro.disconnect(); mo.disconnect(); if (st.current.raf) cancelAnimationFrame(st.current.raf); st.current.raf = 0; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, seed]);

  useEffect(() => { st.current.target = Math.min(1, Math.max(0, progress)); kick(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [progress, rev]);

  return <canvas ref={ref} className={className} role="img" aria-label={label ?? "Preview"} style={{ display: "block", width: "100%", height: "100%" }} />;
}

/** Radial dither halo behind the drop icon. Grows while `active`. */
export function DitherBurst({ active, hover = false, className = "dz-burst" }: { active: boolean; hover?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const st = useRef({ r: 0.12, target: 0.12, raf: 0 });
  const redraw = useRef<() => void>(() => {});
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const s = st.current;
    const draw = () => {
      const box = c.getBoundingClientRect(); if (box.width < 2) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== Math.round(box.width * dpr)) { c.width = Math.round(box.width * dpr); c.height = Math.round(box.height * dpr); }
      const g = c.getContext("2d")!; g.clearRect(0, 0, c.width, c.height);
      const cell = 6, cols = Math.ceil(box.width / cell), rows = Math.ceil(box.height / cell), ico = c.parentElement?.querySelector(".dz-ico")?.getBoundingClientRect(), pb = c.getBoundingClientRect(), cx = ico ? ico.left - pb.left + ico.width / 2 : box.width / 2, cy = ico ? ico.top - pb.top + ico.height / 2 : box.height / 2;
      const R = Math.hypot(box.width, box.height) * 0.5 * s.r;
      g.fillStyle = css(c, "--ink", "#1c1b19"); g.globalAlpha = 0.34;
      const px = cell * dpr;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const d = Math.hypot((x + 0.5) * cell - cx, (y + 0.5) * cell - cy) / R;
        if (d >= 1) continue;
        const v = (1 - d) ** 1.6;
        if (v > bayer(x, y)) { const sz = px * (0.45 + 0.4 * v); g.fillRect(x * px + (px - sz) / 2, y * px + (px - sz) / 2, sz, sz); }
      }
    };
    redraw.current = draw;
    const tick = () => { s.raf = 0; const d = s.target - s.r; if (Math.abs(d) < 0.004 || reduced()) s.r = s.target; else { s.r += d * 0.14; s.raf = requestAnimationFrame(tick); } draw(); };
    const kick = () => { if (reduced()) { s.r = s.target; draw(); } else if (!s.raf) s.raf = requestAnimationFrame(tick); };
    (redraw as unknown as { kick: () => void }).kick = kick;
    draw();
    const ro = new ResizeObserver(draw); ro.observe(c);
    const mo = new MutationObserver(draw); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => { ro.disconnect(); mo.disconnect(); if (s.raf) cancelAnimationFrame(s.raf); s.raf = 0; };
  }, []);
  useEffect(() => { st.current.target = active ? 1 : hover ? 0.45 : 0.12; (redraw as unknown as { kick?: () => void }).kick?.(); }, [active, hover]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

/** Progress for work that may not report any: real progress when it does, else an eased determinate estimate that never reaches 100% on its own. */
export function useProgress(running: boolean, real = 0, tauMs = 1600) {
  const [p, setP] = useState(0);
  const was = useRef(false), t0 = useRef(0);
  useEffect(() => {
    if (running) {
      if (!was.current) { t0.current = performance.now(); setP(0); }
      was.current = true;
      const id = setInterval(() => { const t = performance.now() - t0.current; setP(Math.max(real, 0.92 * (1 - Math.exp(-t / tauMs)))); }, 80);
      return () => clearInterval(id);
    }
    if (was.current) { was.current = false; setP(1); }
  }, [running, real, tauMs]);
  return p;
}

const SEGS = 28;
export function SegmentBar({ value, label }: { value: number; label?: string }) {
  const on = Math.round(Math.min(1, Math.max(0, value)) * SEGS);
  return <div className="seg-bar" role="progressbar" aria-label={label ?? "Progress"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>{Array.from({ length: SEGS }, (_, i) => <i key={i} data-on={i < on} />)}</div>;
}

const mb = (n: number) => (n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(n < 10485760 ? 2 : 1)} MB`);

export interface UploadCardProps {
  name: string; size: number; source?: DitherSource; progress: number; done?: boolean;
  /** shown in the done line; filled automatically from the image when omitted */
  dims?: string; doneLabel?: string; resultSize?: number; verb?: string; onDismiss?: () => void;
}
export function UploadCard({ name, size, source, progress, done, dims, doneLabel = "Done", resultSize, verb = "Processing", onDismiss }: UploadCardProps) {
  const [auto, setAuto] = useState("");
  const t0 = useRef<number | null>(null), [now, setNow] = useState(0);
  useEffect(() => { if (done || progress <= 0 || progress >= 1) return; if (t0.current == null) t0.current = performance.now(); const id = setInterval(() => setNow(performance.now()), 250); return () => clearInterval(id); }, [done, progress]);
  const p = done ? 1 : Math.min(1, Math.max(0, progress));
  const elapsed = t0.current != null && now ? (now - t0.current) / 1000 : 0;
  const rate = elapsed > 0.4 && p > 0.02 ? (size * p) / elapsed : 0;
  const eta = rate ? Math.max(0, Math.ceil((size * (1 - p)) / rate)) : 0;
  const d = dims ?? auto;
  return (
    <div className="ucard" data-done={!!done} role="group" aria-label={`${name}, ${done ? "done" : `${verb} ${Math.round(p * 100)} percent`}`}>
      <div className="ucard-stage"><DitherReveal source={source} progress={p} seed={name} label={`Preview of ${name}`} onDimensions={(w, h) => setAuto(`${w} × ${h}`)} /></div>
      <div className="ucard-row">
        <span className="ucard-name" title={name}>{name}</span>
        {onDismiss ? <button className="icon-btn ucard-x" aria-label={`Remove ${name}`} onClick={onDismiss}><PixelIcon name="x" size={18} /></button> : <span />}
        {done
          ? <span className="ucard-done" aria-live="polite">{doneLabel} · {mb(resultSize ?? size)}{d ? ` · ${d}` : ""}</span>
          : <span className="ucard-sub">{mb(size * p)} of {mb(size)}{rate ? ` · ${mb(rate)}/s` : ""}{rate && eta ? ` · ${eta}s left` : ""}</span>}
      </div>
      <SegmentBar value={p} label={`${verb} ${name}`} />
    </div>
  );
}

/** Floating pill following the pointer while files are dragged over the page. Names are not readable during dragover, so it shows a file icon and the count; after the drop it shows the real name and a thumbnail, then fades. */
export function DragPill() {
  const el = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ on: boolean; label: string; thumb?: string }>({ on: false, label: "" });
  useEffect(() => {
    let depth = 0, hide = 0, url: string | undefined;
    const pos = (e: DragEvent) => { if (el.current) el.current.style.transform = `translate3d(${e.clientX + 16}px, ${e.clientY + 14}px, 0)`; };
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; depth++; window.clearTimeout(hide); pos(e); const n = [...(e.dataTransfer?.items ?? [])].filter((i) => i.kind === "file"); setState({ on: true, label: n.length > 1 ? `${n.length} files` : "1 file" }); };
    const over = (e: DragEvent) => { if (hasFiles(e)) pos(e); };
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) setState((s) => ({ ...s, on: false })); };
    const drop = (e: DragEvent) => {
      depth = 0;
      const f = e.dataTransfer?.files?.[0];
      if (!f) { setState((s) => ({ ...s, on: false })); return; }
      if (url) URL.revokeObjectURL(url);
      url = f.type.startsWith("image/") && f.type !== "image/heic" ? URL.createObjectURL(f) : undefined;
      pos(e); setState({ on: true, label: f.name, thumb: url });
      hide = window.setTimeout(() => { setState((s) => ({ ...s, on: false })); }, 900);
    };
    const end = () => { depth = 0; setState((s) => (s.thumb ? s : { ...s, on: false })); };
    window.addEventListener("dragenter", enter); window.addEventListener("dragover", over); window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop, true); window.addEventListener("dragend", end);
    return () => { window.removeEventListener("dragenter", enter); window.removeEventListener("dragover", over); window.removeEventListener("dragleave", leave); window.removeEventListener("drop", drop, true); window.removeEventListener("dragend", end); window.clearTimeout(hide); if (url) URL.revokeObjectURL(url); };
  }, []);
  return (
    <div ref={el} className="drag-pill" data-on={state.on} aria-hidden="true">
      <span className="dp-thumb">{state.thumb ? <img src={state.thumb} alt="" /> : <PixelIcon name="files" size={16} />}</span>
      <span className="dp-name">{state.label}</span>
    </div>
  );
}
