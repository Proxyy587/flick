"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { PixelIcon } from "../pixel";
import { usePdfPages } from "../preview";
import type { Session } from "./use-session";

/** All in shares of the picture, 0 to 1, so nothing depends on how large it is on screen. */
export interface Box { x: number; y: number; w: number; h: number }
const MIN = 0.01, lim = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const CORNERS = ["nw", "ne", "sw", "se"] as const;

/** Draw, move and resize boxes on top of a picture or a video. Arrow keys move the chosen box, Shift and arrows resize it. */
export function Boxes({ boxes, set, single, children }: { boxes: Box[]; set: (b: Box[]) => void; single?: boolean; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null), act = useRef<{ i: number; how: "move" | "new" | (typeof CORNERS)[number]; from: { x: number; y: number }; was: Box } | null>(null), [on, setOn] = useState(0);
  const at = (e: PointerEvent) => { const r = area.current!.getBoundingClientRect(); return { x: lim((e.clientX - r.left) / r.width, 0, 1), y: lim((e.clientY - r.top) / r.height, 0, 1) }; };
  const put = (i: number, b: Box) => set(boxes.map((o, j) => (j === i ? b : o)));
  const down = (e: PointerEvent, i: number | null, how: "move" | "new" | (typeof CORNERS)[number]) => {
    if (e.button) return; e.preventDefault(); e.stopPropagation(); const p = at(e); area.current!.setPointerCapture(e.pointerId);
    if (i === null) { const n = { x: p.x, y: p.y, w: 0, h: 0 }, k = single ? 0 : boxes.length; act.current = { i: k, how: "new", from: p, was: n }; setOn(k); return; }
    act.current = { i, how, from: p, was: boxes[i]! }; setOn(i);
  };
  const move = (e: PointerEvent) => {
    const a = act.current; if (!a) return; const p = at(e), dx = p.x - a.from.x, dy = p.y - a.from.y, w = a.was;
    if (a.how === "move") return put(a.i, { ...w, x: lim(w.x + dx, 0, 1 - w.w), y: lim(w.y + dy, 0, 1 - w.h) });
    const fix = a.how === "new" ? a.from : { x: a.how.endsWith("w") ? w.x + w.w : w.x, y: a.how.startsWith("n") ? w.y + w.h : w.y };
    const b = { x: Math.min(fix.x, p.x), y: Math.min(fix.y, p.y), w: Math.max(MIN, Math.abs(p.x - fix.x)), h: Math.max(MIN, Math.abs(p.y - fix.y)) };
    if (a.how === "new" && (b.w < 0.02 || b.h < 0.02)) return;   // a click is not a box
    if (a.i >= boxes.length) set([...boxes, b]); else put(a.i, b);
  };
  const key = (e: KeyboardEvent, i: number) => {
    if ((e.key === "Delete" || e.key === "Backspace") && !single) { e.preventDefault(); set(boxes.filter((_, j) => j !== i)); return; }
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]; if (!d) return; e.preventDefault(); const b = boxes[i]!, k = 0.01;
    put(i, e.shiftKey ? { ...b, w: lim(b.w + d[0] * k, MIN, 1 - b.x), h: lim(b.h + d[1] * k, MIN, 1 - b.y) } : { ...b, x: lim(b.x + d[0] * k, 0, 1 - b.w), y: lim(b.y + d[1] * k, 0, 1 - b.h) });
  };
  return (
    <div className="tk-boxes" ref={area} data-single={single} onPointerDown={(e) => down(e, null, "new")} onPointerMove={move} onPointerUp={() => { act.current = null; }} onPointerCancel={() => { act.current = null; }}>
      {children}
      {boxes.map((b, i) => <div key={i} className="tk-boxed" data-on={on === i} tabIndex={0} role="group" aria-label={`${single ? "Chosen area" : `Area ${i + 1}`}. Arrow keys move it, Shift and arrows change its size.`} style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} onFocus={() => setOn(i)} onPointerDown={(e) => down(e, i, "move")} onKeyDown={(e) => key(e, i)}>
        {CORNERS.map((c) => <i key={c} data-c={c} onPointerDown={(e) => down(e, i, c)} />)}
        {!single && <button type="button" aria-label={`Remove area ${i + 1}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => set(boxes.filter((_, j) => j !== i))}><PixelIcon name="x" size={16} /></button>}
      </div>)}
    </div>
  );
}

const pct = (n: number) => `${Number((n * 100).toFixed(1))}%`;
export const readBoxes = (t: string, w: number, h: number): Box[] => t.split("\n").map((l) => l.split(/[,\s]+/).filter(Boolean)).filter((c) => c.length >= 4).map((c) => { const v = c.slice(0, 4).map((x, i) => (x.endsWith("%") ? parseFloat(x) / 100 : parseFloat(x) / (i % 2 ? h : w))); return { x: v[0]!, y: v[1]!, w: v[2]!, h: v[3]! }; }).filter((b) => Object.values(b).every(Number.isFinite));
export const writeBoxes = (b: Box[]) => b.map((x) => [x.x, x.y, x.w, x.h].map(pct).join(", ")).join("\n");

/** The picker the tool asked for, laid over `children` (the picture or video it belongs to). */
export function StagePicker({ s, size, children }: { s: Session; size: { w: number; h: number } | null; children: ReactNode }) {
  const p = s.ui.picker, first = useRef(false);
  const box = p?.kind === "box" ? p : null;
  // The tool's own numbers rarely fit this picture, so the first box is most of it.
  useEffect(() => { if (!box || !size || first.current) return; first.current = true; if (s.touched) return; const put = (k: string, v: number) => s.setOpt(k, Math.round(v)); put(box.x, size.w * 0.1); put(box.y, size.h * 0.1); put(box.w, size.w * 0.8); put(box.h, size.h * 0.8); }, [box, size, s]);
  if (!size || !p) return <>{children}</>;
  if (box) { const n = (k: string) => Number(s.opts[k]) || 0, b = { x: n(box.x) / size.w, y: n(box.y) / size.h, w: Math.min(1, n(box.w) / size.w), h: Math.min(1, n(box.h) / size.h) };
    return <Boxes single boxes={[b]} set={([v]) => { if (!v) return; s.setOpt(box.x, Math.round(v.x * size.w)); s.setOpt(box.y, Math.round(v.y * size.h)); s.setOpt(box.w, Math.max(1, Math.round(v.w * size.w))); s.setOpt(box.h, Math.max(1, Math.round(v.h * size.h))); }}>{children}</Boxes>; }
  if (p.kind === "boxes") return <Boxes boxes={readBoxes(String(s.opts[p.key] ?? ""), size.w, size.h)} set={(b) => s.setOpt(p.key, writeBoxes(b))}>{children}</Boxes>;
  return <>{children}</>;
}

/* ---------- pages of a PDF ---------- */
const readPages = (t: string, n: number) => { const out = new Set<number>(); for (const part of t.split(/[,\s]+/)) { const m = /^(\d+)?(-)?(\d+)?$/.exec(part); if (!m || !part) continue; const a = m[1] ? +m[1] : 1, b = m[2] ? (m[3] ? +m[3] : n) : a; for (let i = a; i <= Math.min(b, n); i++) out.add(i); } return out; };
const writePages = (set: Set<number>) => { const a = [...set].sort((x, y) => x - y), out: string[] = []; for (let i = 0; i < a.length; i++) { const from = a[i]!; while (a[i + 1] === a[i]! + 1) i++; out.push(a[i] === from ? `${from}` : `${from}-${a[i]}`); } return out.join(", "); };
const MAX_THUMBS = 60;
/** Page thumbnails to press, or to put in order. The text box with the same choice stays below for long documents. */
export function PagePicker({ s }: { s: Session }) {
  const p = s.ui.picker, file = s.files[0], { urls, busy, error } = usePdfPages(p?.kind === "pages" || p?.kind === "order" ? file : null, MAX_THUMBS, 0.28), [drag, setDrag] = useState<number | null>(null), [said, setSaid] = useState("");
  if (!file || (p?.kind !== "pages" && p?.kind !== "order") || error) return null;
  if (busy && !urls.length) return <div className="tk-pages" aria-busy="true">{Array.from({ length: 4 }, (_, i) => <span key={i} className="skeleton" />)}</div>;
  const n = urls.length, v = String(s.opts[p.key] ?? "");
  if (p.kind === "pages") { const on = readPages(v, n); return (
    <div className="tk-field wide"><span className="tk-label" id="tk-pp">Press the pages to choose them</span>
      <div className="tk-pages" role="group" aria-labelledby="tk-pp">{urls.map((u, i) => <button key={u} type="button" aria-pressed={on.has(i + 1)} aria-label={`Page ${i + 1}`} onClick={() => { const x = new Set(on); if (!x.delete(i + 1)) x.add(i + 1); s.setOpt(p.key, writePages(x)); }}><img src={u} alt="" /><span>{i + 1}</span></button>)}</div>
      {n === MAX_THUMBS && <p className="tk-help">The first {MAX_THUMBS} pages are shown. Type any other page below.</p>}</div>); }
  const given = v.split(/[,\s]+/).flatMap((x) => { const m = /^(\d+)-(\d+)$/.exec(x); if (!m) return /^\d+$/.test(x) ? [+x] : []; const a = +m[1]!, b = +m[2]!, st = a <= b ? 1 : -1; return Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => a + i * st); }).filter((x) => x >= 1 && x <= n), order = given.length ? given : urls.map((_, i) => i + 1);
  const to = (a: number, b: number) => { if (a === b || b < 0 || b >= order.length) return; const x = [...order], [m] = x.splice(a, 1); x.splice(b, 0, m!); setSaid(`Page ${m} is now number ${b + 1}`); s.setOpt(p.key, x.join(", ")); };
  return (
    <div className="tk-field wide"><span className="tk-label" id="tk-pp">Drag the pages into the order you want</span>
      <ol className="tk-pages" aria-labelledby="tk-pp">{order.map((pg, i) => <li key={`${pg}-${i}`} draggable data-drag={drag === i} onDragStart={(e) => { setDrag(i); e.dataTransfer.setData("text/x-flick-row", ""); e.dataTransfer.effectAllowed = "move"; }} onDragOver={(e) => { if (drag !== null) { e.preventDefault(); e.stopPropagation(); } }} onDrop={(e) => { if (drag === null) return; e.preventDefault(); e.stopPropagation(); to(drag, i); setDrag(null); }} onDragEnd={() => setDrag(null)}>
        <img src={urls[pg - 1]} alt={`Page ${pg}`} draggable={false} /><span><button type="button" aria-label={`Move page ${pg} earlier`} disabled={!i} onClick={() => to(i, i - 1)}><PixelIcon name="chevron" size={16} className="flip" /></button>{pg}<button type="button" aria-label={`Move page ${pg} later`} disabled={i === order.length - 1} onClick={() => to(i, i + 1)}><PixelIcon name="chevron" size={16} /></button></span></li>)}</ol>
      <p className="sr-only" role="status">{said}</p>
      {n === MAX_THUMBS && <p className="tk-help">The first {MAX_THUMBS} pages are shown. Type the full order below for more.</p>}</div>
  );
}

/* ---------- a part of a sound or video ---------- */
const clock = (n: number) => { const m = Math.floor(n / 60), x = (n - m * 60).toFixed(1).padStart(4, "0"); return `${m}:${x}`; };
export const seconds = (v: unknown) => (typeof v === "number" ? v : String(v ?? "").split(":").reduce((a, x) => a * 60 + (parseFloat(x) || 0), 0));
/** Two handles on one line, and the player to find the spot by ear or eye. */
export function TrimPicker({ s, player, length }: { s: Session; player: HTMLMediaElement | null; length: number }) {
  const p = s.ui.picker; if (p?.kind !== "trim" || !Number.isFinite(length) || length <= 0) return null;
  const a = lim(seconds(s.opts[p.start]), 0, length), endv = seconds(s.opts[p.end]), b = endv > 0 ? lim(endv, a, length) : length, text = typeof s.tool.options.find((f) => f.key === p.start)!.default === "string";
  const put = (k: string, v: number) => s.setOpt(k, text ? String(Number(v.toFixed(1))) : Number(v.toFixed(1)));
  const from = (v: number) => { put(p.start, lim(v, 0, b - 0.1)); if (player) player.currentTime = v; }, till = (v: number) => { put(p.end, lim(v, a + 0.1, length)); if (player) player.currentTime = v; };
  return (
    <div className="tk-trim" style={{ ["--a" as string]: `${(a / length) * 100}%`, ["--b" as string]: `${(b / length) * 100}%` }}>
      <div className="tk-trim-line"><input type="range" className="tk-range" min={0} max={length} step={0.1} value={a} aria-label="Start" aria-valuetext={clock(a)} onChange={(e) => from(+e.target.value)} /><input type="range" className="tk-range" min={0} max={length} step={0.1} value={b} aria-label="End" aria-valuetext={clock(b)} onChange={(e) => till(+e.target.value)} /></div>
      <div className="tk-trim-nums"><span>{clock(a)}</span><b>Keeps {clock(b - a)}</b><span>{clock(b)}</span></div>
      <div className="tk-act"><button type="button" className="btn btn-secondary btn-sm" onClick={() => player && from(player.currentTime)}>Start where it is now</button><button type="button" className="btn btn-secondary btn-sm" onClick={() => player && till(player.currentTime)}>End where it is now</button></div>
    </div>
  );
}
