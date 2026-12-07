"use client";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { loadPdfJs } from "@gizmobit/tools/src/pdfjs";
import { CSS_FONT, LINE_HEIGHT, arrowWings, smoothPath, type Annot, type FieldValue, type FormFieldInfo, type InkAnnot, type PageSpec, type TextAnnot } from "@gizmobit/tools/src/pdf-edit";
import { boundsOf, clamp, moveAnnot, thin, uid, type Defaults, type Tool } from "./model";
import { sampleColors, textLines, type Source, type TextLine } from "./source";

export interface Stamp { data: Uint8Array; mime: "image/png" | "image/jpeg"; w: number; h: number }
export interface PageApi {
  select(id: string | null): void;
  edit(id: string | null, unless?: string): void;
  create(a: Annot | Annot[], opts?: { edit?: boolean; keepTool?: boolean }): void;
  live(id: string, fn: (a: Annot) => Annot): void;
  settle(): void;
  commit(id: string, fn: (a: Annot) => Annot): void;
  remove(id: string): void;
  setField(name: string, v: FieldValue): void;
  toolDone(): void;
}
interface Props {
  spec: PageSpec; size: { w: number; h: number }; zoom: number; source: Source | null; srcPage: number;
  tool: Tool; defaults: Defaults; annots: Annot[]; selected: string | null; editing: string | null;
  fields: FormFieldInfo[]; values: Record<string, FieldValue>; showFields: boolean; stamp: Stamp | null; api: PageApi; number: number;
}
type Pt = [number, number];

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
const HPOS: Record<(typeof HANDLES)[number], [number, number, string]> = { nw: [0, 0, "nwse-resize"], n: [0.5, 0, "ns-resize"], ne: [1, 0, "nesw-resize"], e: [1, 0.5, "ew-resize"], se: [1, 1, "nwse-resize"], s: [0.5, 1, "ns-resize"], sw: [0, 1, "nesw-resize"], w: [0, 0.5, "ew-resize"] };

function PageViewImpl(p: Props) {
  const { spec, size, zoom, source, srcPage, tool, defaults, annots, selected, editing, fields, values, showFields, stamp, api } = p;
  const rot = spec.rotate;
  const sideways = rot === 90 || rot === 270;
  const outer = { w: (sideways ? size.h : size.w) * zoom, h: (sideways ? size.w : size.h) * zoom };
  const wrap = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false), [rendered, setRendered] = useState(false);
  const [lines, setLines] = useState<TextLine[] | null>(null);
  const [draft, setDraft] = useState<Annot | null>(null);

  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { rootMargin: "900px 0px" });
    io.observe(el); return () => io.disconnect();
  }, []);

  // Draw the page. Re-draws when the zoom settles; frees the bitmap when far off screen.
  useEffect(() => {
    const cv = canvas.current; if (!cv || !source) return;
    if (!visible) { cv.width = 1; cv.height = 1; setRendered(false); return; }
    let task: { cancel(): void; promise: Promise<unknown> } | null = null, dead = false;
    const t = setTimeout(async () => {
      try {
        const pdfjs = await loadPdfJs(), page = await source.pdf.getPage(srcPage + 1);
        const dpr = Math.min(window.devicePixelRatio || 1, 2), s = Math.min(zoom * dpr, 4096 / Math.max(size.w, size.h, 1), 6);
        const vp = page.getViewport({ scale: s }), off = document.createElement("canvas"); off.width = Math.ceil(vp.width); off.height = Math.ceil(vp.height);
        const octx = off.getContext("2d"); if (!octx) return;
        task = page.render({ canvas: off, canvasContext: octx, viewport: vp, annotationMode: pdfjs.AnnotationMode.ENABLE_FORMS } as never);
        await task.promise;
        if (dead) return;
        cv.width = off.width; cv.height = off.height; cv.getContext("2d")!.drawImage(off, 0, 0); setRendered(true);
      } catch (e) { if ((e as Error)?.name !== "RenderingCancelledException") console.warn("page render", e); }
    }, 60);
    return () => { dead = true; clearTimeout(t); task?.cancel(); };
  }, [visible, source, srcPage, zoom, size.w, size.h]);

  useEffect(() => {
    if (!visible || !source || lines) return;
    let dead = false;
    source.pdf.getPage(srcPage + 1).then(textLines).then((l) => { if (!dead) setLines(l); }).catch(() => { if (!dead) setLines([]); });
    return () => { dead = true; };
  }, [visible, source, srcPage, lines]);

  const toLocal = useCallback((cx: number, cy: number): Pt => {
    const r = inner.current!.getBoundingClientRect(), th = (rot * Math.PI) / 180, dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    return [(dx * Math.cos(th) + dy * Math.sin(th)) / zoom + size.w / 2, (-dx * Math.sin(th) + dy * Math.cos(th)) / zoom + size.h / 2];
  }, [rot, zoom, size.w, size.h]);
  const inPage = (pt: Pt): Pt => [clamp(pt[0], 0, size.w), clamp(pt[1], 0, size.h)];

  const drag = useCallback((e: { clientX: number; clientY: number }, onMove: (p: Pt, s: Pt) => void, onEnd: (moved: boolean, p: Pt, s: Pt) => void) => {
    const start = toLocal(e.clientX, e.clientY); let moved = false, last = start;
    const mv = (ev: PointerEvent) => { const pt = toLocal(ev.clientX, ev.clientY); if (!moved && Math.hypot(pt[0] - start[0], pt[1] - start[1]) * zoom < 3) return; moved = true; last = pt; onMove(pt, start); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); onEnd(moved, last, start); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }, [toLocal, zoom]);

  const base = { page: spec.id };
  const intersectingLines = (x1: number, y1: number, x2: number, y2: number) =>
    (lines ?? []).filter((l) => Math.min(y2, l.y + l.h) - Math.max(y1, l.y) > l.h * 0.4 && Math.min(x2, l.x + l.w) - Math.max(x1, l.x) > 1);

  /** Creation gestures on the empty page. */
  const onBackgroundDown = (e: RPointerEvent) => {
    if (e.button !== 0) return;
    if (tool === "select" || tool === "edit") { api.select(null); api.edit(null); return; }
    const t = e.target as HTMLElement; if (t.closest("[data-annot]") || t.closest("[data-field]")) return;
    e.preventDefault();
    if (tool === "text") {
      const [x0, y0] = toLocal(e.clientX, e.clientY), d = defaults.text, w = clamp(size.w - x0 - 8, 40, 260), x = clamp(x0, 4, Math.max(4, size.w - 44));
      const a: TextAnnot = { ...base, kind: "text", id: uid(), x, y: Math.max(2, y0 - d.size * 0.6), w, text: "", ...d };
      api.create(a, { edit: true }); return;
    }
    if ((tool === "image" || tool === "sign") && stamp) {
      const [x0, y0] = toLocal(e.clientX, e.clientY), w = Math.min(stamp.w, size.w - 8), h = (w * stamp.h) / stamp.w;
      api.create({ ...base, kind: "image", id: uid(), x: clamp(x0 - w / 2, 0, size.w - w), y: clamp(y0 - h / 2, 0, size.h - h), w, h, data: stamp.data, mime: stamp.mime }); return;
    }
    if (tool === "pen") {
      let pts: Pt[] = [inPage(toLocal(e.clientX, e.clientY))];
      const d = defaults.pen, mk = (): InkAnnot => ({ ...base, kind: "ink", id: "draft", points: pts, ...d });
      setDraft(mk());
      drag(e, (pt) => { pts = [...pts, inPage(pt)]; setDraft(mk()); }, (moved) => { setDraft(null); api.create({ ...mk(), id: uid(), points: thin(pts) }); void moved; });
      // a click without a move leaves a dot
      return;
    }
    const kinds: Partial<Record<Tool, "cover" | "highlight" | "underline" | "strike" | "rect" | "ellipse" | "line">> = { cover: "cover", redact: "cover", highlight: "highlight", underline: "underline", strike: "strike", rect: "rect", ellipse: "ellipse", line: "line", arrow: "line" };
    const kind = kinds[tool]; if (!kind) return;
    const isMark = kind === "highlight" || kind === "underline" || kind === "strike";
    const build = (a: Pt, b: Pt, shift: boolean): Annot => {
      if (kind === "line") {
        let [x2, y2] = b; if (shift) { const dx = x2 - a[0], dy = y2 - a[1], ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(dx, dy); x2 = a[0] + Math.cos(ang) * len; y2 = a[1] + Math.sin(ang) * len; }
        return { ...base, kind: "line", id: "draft", x1: a[0], y1: a[1], x2, y2, arrow: tool === "arrow", ...defaults.line, opacity: 1 };
      }
      let x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1]);
      if (shift && (kind === "rect" || kind === "ellipse")) { w = h = Math.max(w, h); }
      const common = { ...base, id: "draft", x, y, w, h };
      if (kind === "cover") return tool === "redact" ? { ...common, kind, color: "#000000", redact: true } : { ...common, kind, color: defaults.cover.color };
      if (isMark) return { ...common, kind, color: defaults[kind as "highlight"].color };
      return { ...common, kind, ...defaults.shape };
    };
    let shiftKey = e.shiftKey;
    const onKey = (ev: KeyboardEvent) => { shiftKey = ev.shiftKey; };
    window.addEventListener("keydown", onKey); window.addEventListener("keyup", onKey);
    drag(e, (pt, s) => { setDraft(build(isMark || kind === "cover" || kind === "rect" || kind === "ellipse" ? inPage(s) : s, inPage(pt), shiftKey)); },
      (moved, pt, s) => {
        window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); setDraft(null);
        if (isMark) {
          const m = kind as "highlight" | "underline" | "strike", color = defaults[m].color;
          const [x1, y1] = moved ? [Math.min(s[0], pt[0]), Math.min(s[1], pt[1])] : s, [x2, y2] = moved ? [Math.max(s[0], pt[0]), Math.max(s[1], pt[1])] : s;
          const hit = moved ? intersectingLines(x1, y1, x2, y2) : (lines ?? []).filter((l) => s[0] >= l.x && s[0] <= l.x + l.w && s[1] >= l.y && s[1] <= l.y + l.h);
          if (hit.length) { api.create(hit.map((l) => { const lx = moved ? Math.max(x1, l.x) : l.x, rx = moved ? Math.min(x2, l.x + l.w) : l.x + l.w; return { ...base, kind: m, id: uid(), x: lx, y: l.y, w: rx - lx, h: l.h, color } as Annot; }), { keepTool: true }); return; }
          if (moved && x2 - x1 > 3 && y2 - y1 > 3) api.create({ ...base, kind: m, id: uid(), x: x1, y: y1, w: x2 - x1, h: y2 - y1, color } as Annot, { keepTool: true });
          return;
        }
        if (!moved) { if (kind === "rect" || kind === "ellipse") { const w = 120, h = kind === "rect" ? 70 : 70; api.create({ ...build([s[0] - w / 2, s[1] - h / 2], [s[0] + w / 2, s[1] + h / 2], false), id: uid() }); } return; }
        const a = build(kind === "line" ? s : inPage(s), kind === "line" ? pt : inPage(pt), shiftKey);
        if ((a.kind === "line" && Math.hypot(a.x2 - a.x1, a.y2 - a.y1) < 4) || ("h" in a && (a.w < 3 || a.h < 3))) return;
        api.create({ ...a, id: uid() }, { keepTool: kind === "cover" });
      });
  };

  const startMove = (e: RPointerEvent, a: Annot) => {
    if (e.button !== 0 || tool !== "select") return;
    e.stopPropagation();
    if (editing === a.id) return;
    api.select(a.id); api.edit(null);
    const orig = a;
    drag(e, (pt, s) => api.live(a.id, () => moveAnnot(orig, pt[0] - s[0], pt[1] - s[1])), () => api.settle());
  };
  const startResize = (e: RPointerEvent, a: Annot, h: string) => {
    e.stopPropagation(); e.preventDefault();
    const orig = a;
    drag(e, (pt, s) => {
      const dx = pt[0] - s[0], dy = pt[1] - s[1];
      api.live(a.id, () => resize(orig, h, dx, dy, orig.kind === "image" || e.shiftKey));
    }, () => api.settle());
  };

  const selAnnot = annots.find((a) => a.id === selected);
  const hasCoverOn = (l: TextLine) => annots.some((a) => a.kind === "cover" && a.x <= l.x + 1 && a.y <= l.y + l.h * 0.3 && a.x + a.w >= l.x + l.w - 2 && a.y + a.h >= l.y + l.h * 0.7);
  const editLine = (l: TextLine) => {
    const cv = canvas.current, s = cv && size.w ? cv.width / size.w : 1;
    const { bg, ink } = cv && rendered ? sampleColors(cv, s, { x: l.x, y: l.y, w: l.w, h: l.h }) : { bg: "#ffffff", ink: "#000000" };
    const cover: Annot = { ...base, kind: "cover", id: uid(), x: l.x - 1, y: l.y, w: l.w + 2, h: l.h, color: bg };
    const text: TextAnnot = { ...base, kind: "text", id: uid(), x: l.x, y: l.baseline - 0.8555 * l.size, w: l.w + l.size * 0.6, text: l.text, font: l.font, bold: l.bold, italic: l.italic, underline: false, size: Math.round(l.size * 10) / 10, color: ink, align: "left" };
    api.create([cover, text], { edit: true, keepTool: true });
  };

  const stampHint = (tool === "image" || tool === "sign") && stamp;
  const cursor = tool === "select" || tool === "edit" ? "default" : tool === "text" ? "text" : "crosshair";
  const shapes = [...annots.filter((a) => a.kind !== "text"), ...(draft ? [draft] : [])];

  return (
    <div ref={wrap} className="pv-page" data-page={p.number} style={{ width: outer.w, height: outer.h }}>
      <div ref={inner} className="pv-inner" style={{ width: size.w * zoom, height: size.h * zoom, transform: `translate(-50%,-50%) rotate(${rot}deg)` }}>
        {source ? <canvas ref={canvas} className="pv-canvas" data-ready={rendered} style={{ width: size.w * zoom, height: size.h * zoom }} /> : <div className="pv-blank" style={{ width: size.w * zoom, height: size.h * zoom }} />}
        {!rendered && source && <div className="pv-skel" aria-hidden="true" />}
        <div className="pv-ov" data-tool={tool} style={{ width: size.w, height: size.h, transform: `scale(${zoom})`, cursor, ["--z" as string]: zoom, ["--hz" as string]: 1 / zoom } as CSSProperties} onPointerDown={onBackgroundDown}>
          <svg className="pv-svg" width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`}>
            {shapes.map((a) => <Shape key={a.id} a={a} interactive={tool === "select" && a.id !== "draft"} selected={a.id === selected} onDown={startMove} />)}
          </svg>
          {annots.filter((a): a is TextAnnot => a.kind === "text").map((a) => (
            <TextBox key={a.id} a={a} selected={a.id === selected} editing={a.id === editing} interactive={tool === "select" || a.id === editing}
              onDown={(e) => startMove(e, a)} onResize={(e, h) => startResize(e, a, h)}
              onChange={(text) => api.live(a.id, (x) => ({ ...x, text }) as Annot)} onCommit={(text) => { if (!text.trim()) { api.remove(a.id); } else api.commit(a.id, (x) => ({ ...x, text }) as Annot); api.edit(null, a.id); }}
              onEdit={() => { api.select(a.id); api.edit(a.id); }} />
          ))}
          {selAnnot && selAnnot.kind !== "text" && tool === "select" && <SelectionFrame a={selAnnot} onHandle={(e, h) => startResize(e, selAnnot, h)} />}
          {tool === "edit" && lines?.map((l, i) => !hasCoverOn(l) && <button key={i} type="button" className="pv-line" aria-label={`Edit text: ${l.text}`} title="Click to edit this text" style={{ left: l.x - 1, top: l.y, width: l.w + 2, height: l.h }} onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); editLine(l); }} />)}
          {showFields && source && fields.map((f) => <FieldInputs key={f.name} f={f} page={srcPage} value={values[f.name] ?? f.value} set={(v) => api.setField(f.name, v)} />)}
          {stampHint && <div className="pv-stamp-hint">Click to place</div>}
        </div>
      </div>
      <div className="pv-num" aria-hidden="true">{p.number}</div>
    </div>
  );
}
export const PageView = memo(PageViewImpl);

/** New geometry for one resize handle. Boxes keep a 4-point minimum; text only changes width; lines move one end. */
export function resize(a: Annot, h: string, dx: number, dy: number, keepAspect: boolean): Annot {
  if (a.kind === "line") return h === "p1" ? { ...a, x1: a.x1 + dx, y1: a.y1 + dy } : { ...a, x2: a.x2 + dx, y2: a.y2 + dy };
  if (a.kind === "text") return h === "w" ? { ...a, x: a.x + Math.min(dx, a.w - 20), w: Math.max(20, a.w - dx) } : { ...a, w: Math.max(20, a.w + dx) };
  if (a.kind === "ink") return a;
  let { x, y, w, h: hh } = a; const ox = x, oy = y, ow = w, oh = hh, aspect = ow / oh;
  if (h.includes("e")) w = ow + dx; if (h.includes("w")) { w = ow - dx; x = ox + dx; }
  if (h.includes("s")) hh = oh + dy; if (h.includes("n")) { hh = oh - dy; y = oy + dy; }
  if (keepAspect && h.length === 2) { const sc = Math.max(w / ow, hh / oh); w = ow * sc; hh = oh * sc; if (h.includes("w")) x = ox + ow - w; if (h.includes("n")) y = oy + oh - hh; }
  if (keepAspect && h.length === 1) { if (h === "e" || h === "w") { hh = w / aspect; } else { w = hh * aspect; } }
  if (w < 4) { if (h.includes("w")) x = ox + ow - 4; w = 4; }
  if (hh < 4) { if (h.includes("n")) y = oy + oh - 4; hh = 4; }
  return { ...a, x, y, w, h: hh };
}

function Shape({ a, interactive, selected, onDown }: { a: Annot; interactive: boolean; selected: boolean; onDown: (e: RPointerEvent, a: Annot) => void }) {
  const ev = interactive ? { onPointerDown: (e: RPointerEvent) => onDown(e, a), "data-annot": a.id, style: { cursor: "move", pointerEvents: "all" as const } } : { style: { pointerEvents: "none" as const } };
  switch (a.kind) {
    case "cover": return <rect x={a.x} y={a.y} width={a.w} height={a.h} fill={a.color} data-redact={a.redact ? "1" : undefined} {...ev} />;
    case "rect": return <rect x={a.x} y={a.y} width={a.w} height={a.h} fill={a.fill ?? "transparent"} fillOpacity={a.fill ? a.opacity : 1} stroke={a.stroke ?? "none"} strokeWidth={a.width} strokeOpacity={a.opacity} {...ev} />;
    case "ellipse": return <ellipse cx={a.x + a.w / 2} cy={a.y + a.h / 2} rx={a.w / 2} ry={a.h / 2} fill={a.fill ?? "transparent"} fillOpacity={a.fill ? a.opacity : 1} stroke={a.stroke ?? "none"} strokeWidth={a.width} strokeOpacity={a.opacity} {...ev} />;
    case "line": {
      const wings = a.arrow ? arrowWings({ x: a.x1, y: a.y1 }, { x: a.x2, y: a.y2 }, Math.max(8, a.width * 4)) : [];
      return <g {...ev}><line x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} stroke="transparent" strokeWidth={Math.max(a.width, 12)} />
        <g stroke={a.color} strokeWidth={a.width} strokeLinecap="round" strokeOpacity={a.opacity}><line x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} />{wings.map((w, i) => <line key={i} x1={a.x2} y1={a.y2} x2={w.x} y2={w.y} />)}</g></g>;
    }
    case "ink": return <g {...ev}><path d={smoothPath(a.points)} fill="none" stroke="transparent" strokeWidth={Math.max(a.width, 12)} strokeLinecap="round" strokeLinejoin="round" />
      <path d={smoothPath(a.points)} fill="none" stroke={a.color} strokeWidth={a.width} strokeOpacity={a.opacity} strokeLinecap="round" strokeLinejoin="round" /></g>;
    case "highlight": return <rect x={a.x} y={a.y} width={a.w} height={a.h} fill={a.color} style={{ mixBlendMode: "multiply", ...ev.style }} {...(interactive ? { onPointerDown: (e: RPointerEvent) => onDown(e, a), "data-annot": a.id } : {})} />;
    case "underline": return <g {...ev}><rect x={a.x} y={a.y} width={a.w} height={a.h} fill="transparent" /><line x1={a.x} x2={a.x + a.w} y1={a.y + a.h - 0.5} y2={a.y + a.h - 0.5} stroke={a.color} strokeWidth={Math.max(0.8, a.h / 14)} /></g>;
    case "strike": return <g {...ev}><rect x={a.x} y={a.y} width={a.w} height={a.h} fill="transparent" /><line x1={a.x} x2={a.x + a.w} y1={a.y + a.h * 0.55} y2={a.y + a.h * 0.55} stroke={a.color} strokeWidth={Math.max(0.8, a.h / 14)} /></g>;
    case "image": return <image href={`data:${a.mime};base64,${b64(a.data)}`} x={a.x} y={a.y} width={a.w} height={a.h} preserveAspectRatio="none" opacity={a.opacity ?? 1} {...ev} />;
    default: void selected; return null;
  }
}
const b64Cache = new WeakMap<Uint8Array, string>();
function b64(d: Uint8Array): string {
  const c = b64Cache.get(d); if (c) return c;
  let s = ""; for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
  const r = btoa(s); b64Cache.set(d, r); return r;
}

function SelectionFrame({ a, onHandle }: { a: Annot; onHandle: (e: RPointerEvent, h: string) => void }) {
  const b = boundsOf(a), pad = 2;
  if (a.kind === "line") return <>{(["p1", "p2"] as const).map((h) => <i key={h} className="pv-h" data-annot-ui style={{ left: h === "p1" ? a.x1 : a.x2, top: h === "p1" ? a.y1 : a.y2, cursor: "move" }} onPointerDown={(e) => onHandle(e, h)} />)}</>;
  const ids = a.kind === "ink" ? [] : a.kind === "image" ? (["nw", "ne", "se", "sw"] as const) : HANDLES;
  return (
    <div className="pv-sel" style={{ left: b.x - pad, top: b.y - pad, width: b.w + pad * 2, height: b.h + pad * 2 }}>
      {ids.map((h) => <i key={h} className="pv-h" style={{ left: `${HPOS[h][0] * 100}%`, top: `${HPOS[h][1] * 100}%`, cursor: HPOS[h][2] }} onPointerDown={(e) => onHandle(e, h)} />)}
    </div>
  );
}

function TextBox({ a, selected, editing, interactive, onDown, onResize, onChange, onCommit, onEdit }: {
  a: TextAnnot; selected: boolean; editing: boolean; interactive: boolean; onDown: (e: RPointerEvent) => void; onResize: (e: RPointerEvent, h: string) => void;
  onChange: (t: string) => void; onCommit: (t: string) => void; onEdit: () => void;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const style: CSSProperties = {
    left: a.x, top: a.y, width: a.w, fontFamily: CSS_FONT[a.font], fontSize: a.size, fontWeight: a.bold ? 700 : 400, fontStyle: a.italic ? "italic" : "normal", color: a.color, textAlign: a.align,
    lineHeight: LINE_HEIGHT, textDecoration: a.underline ? "underline" : "none", opacity: a.opacity ?? 1,
  };
  useLayoutEffect(() => { const t = ta.current; if (t) { t.style.height = "0"; t.style.height = `${t.scrollHeight}px`; } }, [a.text, a.w, a.size, a.font, a.bold, editing]);
  useEffect(() => { if (editing) { const t = ta.current; t?.focus(); t?.setSelectionRange(t.value.length, t.value.length); } }, [editing]);
  return (
    <div className="pv-text" data-annot={a.id} data-selected={selected} data-editing={editing} style={{ ...style, pointerEvents: interactive ? "all" : "none" }} onPointerDown={onDown} onDoubleClick={onEdit}>
      {editing
        ? <textarea ref={ta} className="pv-ta" value={a.text} spellCheck={false} aria-label="Text" style={{ fontFamily: "inherit", fontSize: "inherit", fontWeight: "inherit", fontStyle: "inherit", color: "inherit", textAlign: a.align, lineHeight: "inherit", textDecoration: "inherit" }}
            onChange={(e) => onChange(e.target.value)} onBlur={(e) => onCommit(e.target.value)} onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); (e.target as HTMLTextAreaElement).blur(); } e.stopPropagation(); }} />
        : <div className="pv-tx">{a.text || " "}</div>}
      {selected && !editing && <><i className="pv-h" style={{ left: 0, top: "50%", cursor: "ew-resize" }} onPointerDown={(e) => onResize(e, "w")} /><i className="pv-h" style={{ left: "100%", top: "50%", cursor: "ew-resize" }} onPointerDown={(e) => onResize(e, "e")} /></>}
    </div>
  );
}

function FieldInputs({ f, page, value, set }: { f: FormFieldInfo; page: number; value: FieldValue; set: (v: FieldValue) => void }) {
  if (f.readOnly || f.type === "button" || f.type === "signature") return null;
  return <>{f.widgets.map((w, i) => {
    if (w.page !== page) return null;
    const style: CSSProperties = { left: w.x, top: w.y, width: w.w, height: w.h, fontSize: Math.max(7, Math.min(14, w.h * 0.62)) };
    const common = { "data-field": f.name, style, "aria-label": f.name } as const;
    if (f.type === "checkbox") return <label key={i} className="pv-field pv-check" {...common}><input type="checkbox" checked={value === true} onChange={(e) => set(e.target.checked)} aria-label={f.name} /><span /></label>;
    if (f.type === "radio") return <label key={i} className="pv-field pv-check pv-radio" {...common}><input type="radio" name={`${f.name}-${page}`} checked={value === w.option} onChange={() => set(w.option ?? "")} aria-label={`${f.name}: ${w.option}`} /><span /></label>;
    if (f.type === "dropdown") return <select key={i} className="pv-field" {...common} value={String(value)} onChange={(e) => set(e.target.value)}><option value="" />{f.options?.map((o) => <option key={o}>{o}</option>)}</select>;
    if (f.type === "list") return <select key={i} className="pv-field" multiple {...common} value={Array.isArray(value) ? value : []} onChange={(e) => set([...e.target.selectedOptions].map((o) => o.value))}>{f.options?.map((o) => <option key={o}>{o}</option>)}</select>;
    return f.multiline
      ? <textarea key={i} className="pv-field" {...common} value={String(value)} maxLength={f.maxLength || undefined} onChange={(e) => set(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      : <input key={i} className="pv-field" {...common} type="text" value={String(value)} maxLength={f.maxLength || undefined} onChange={(e) => set(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />;
  })}</>;
}
void useMemo;
