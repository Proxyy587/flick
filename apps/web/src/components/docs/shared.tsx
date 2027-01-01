"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { loadFonts, type Fonts } from "@flick/tools/src/docs/pdf";
import type { Cmd, Page } from "@flick/tools/src/docs/layout";
import { SIcon } from "../studio/icons";

/* ---------- fonts ---------- */
let fontsP: Promise<Fonts> | null = null;
/** Loads the Noto fonts the PDF uses (served from this site) once, and gives them to layout. */
export function useFonts(): { fonts: Fonts | null; failed: boolean } {
  const [fonts, setFonts] = useState<Fonts | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true; fontsP ??= loadFonts(async (f) => { const r = await fetch(`/fonts/noto/${f}`); if (!r.ok) throw new Error(`font ${f}: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); });
    fontsP.then((f) => on && setFonts(f), () => { fontsP = null; if (on) setFailed(true); }); return () => { on = false; };
  }, []);
  return { fonts, failed };
}

/* ---------- preview ---------- */
const cmdEl = (c: Cmd, i: number, images: Record<string, { url: string }>) => {
  if (c.k === "rect") return <rect key={i} x={c.x} y={c.y} width={c.w} height={c.h} rx={c.r} fill={c.fill ?? "none"} stroke={c.stroke} strokeWidth={c.stroke ? c.sw ?? 1 : 0} />;
  if (c.k === "line") return <line key={i} x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2} stroke={c.color} strokeWidth={c.w} />;
  if (c.k === "image") { const im = images[c.id]; return im ? <image key={i} href={im.url} x={c.x} y={c.y} width={c.w} height={c.h} preserveAspectRatio="xMidYMid meet" /> : null;  }
  return <text key={i} x={c.x} y={c.y} fontSize={c.size} fill={c.color} textAnchor={c.align === "r" ? "end" : c.align === "c" ? "middle" : "start"} fontWeight={c.font === "b" ? 700 : 400} fontStyle={c.font === "i" ? "italic" : "normal"} xmlSpace="preserve">{c.s}</text>;
};
/** The pages exactly as they will be saved: the same drawing commands the PDF exporter replays. */
export function DocPreview({ pages, images = {}, label }: { pages: Page[]; images?: Record<string, { url: string }>; label: string }) {
  return (
    <div className="doc-pages" role="img" aria-label={`${label}, ${pages.length} page${pages.length === 1 ? "" : "s"}`}>
      {pages.map((p, n) => <svg key={n} className="doc-page" viewBox={`0 0 ${p.w} ${p.h}`} style={{ aspectRatio: `${p.w} / ${p.h}` }} aria-hidden="true"><rect width={p.w} height={p.h} fill="#fff" />{p.cmds.map((c, i) => cmdEl(c, i, images))}</svg>)}
    </div>
  );
}

/* ---------- form pieces ---------- */
/** A labelled form field. Use `group` when the content is a button group: a <label> around buttons would rename the first button. */
export function Field({ label, children, hint, wide, group }: { label: string; children: ReactNode; hint?: string; wide?: boolean; group?: boolean }) {
  const body = <><span>{label}</span>{children}{hint && <small>{hint}</small>}</>;
  return group ? <div className="doc-field" data-wide={wide ? "" : undefined}>{body}</div> : <label className="doc-field" data-wide={wide ? "" : undefined}>{body}</label>;
}
export const Text = ({ value, onChange, ...p }: { value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value">) => <input className="input" value={value} onChange={(e) => onChange(e.target.value)} {...p} />;
export const Area = ({ value, onChange, rows = 3, ...p }: { value: string; onChange: (v: string) => void; rows?: number } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value">) => <textarea className="input doc-area" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} {...p} />;

/** `onOpen` hands the open state to the parent, so a form can show one section at a time. */
export function Section({ title, hint, children, open = true, actions, onOpen }: { title: string; hint?: string; children: ReactNode; open?: boolean; actions?: ReactNode; onOpen?: (open: boolean) => void }) {
  return <details className="doc-sec" open={open}><summary onClick={onOpen && ((e) => { e.preventDefault(); onOpen(!open); })}><span>{title}</span>{actions}</summary>{hint && <p className="muted doc-hint">{hint}</p>}<div className="doc-sec-body">{children}</div></details>;
}
/** One repeatable entry (a job, a school, an invoice line) with move and delete buttons. */
export function Card({ title, onUp, onDown, onRemove, children }: { title: string; onUp?: () => void; onDown?: () => void; onRemove: () => void; children: ReactNode }) {
  return (
    <div className="doc-card">
      <div className="doc-card-bar"><b title={title}>{title || "Untitled"}</b><span className="ocr-sp" />
        {onUp && <button className="icon-btn" aria-label="Move up" title="Move up" onClick={onUp}><SIcon name="rotateL" /></button>}
        {onDown && <button className="icon-btn" aria-label="Move down" title="Move down" onClick={onDown}><SIcon name="rotateR" /></button>}
        <button className="icon-btn danger" aria-label="Remove" title="Remove" onClick={onRemove}><SIcon name="trash" /></button></div>
      <div className="doc-grid">{children}</div>
    </div>
  );
}
export const move = <T,>(a: T[], i: number, d: number): T[] => { const j = i + d; if (j < 0 || j >= a.length) return a; const c = a.slice(); [c[i], c[j]] = [c[j]!, c[i]!]; return c; };
export const setAt = <T,>(a: T[], i: number, p: Partial<T>): T[] => a.map((x, k) => (k === i ? { ...x, ...p } : x));

/** State saved in this browser (never uploaded). Reads defensively: private windows and blocked storage just start fresh. */
export function useSaved<T>(key: string, initial: T, valid: (v: unknown) => v is T): [T, (v: T | ((p: T) => T)) => void, boolean] {
  const [v, setV] = useState<T>(initial), [ready, setReady] = useState(false), first = useRef(true);
  useEffect(() => { try { const raw = localStorage.getItem(key); if (raw) { const p = JSON.parse(raw); if (valid(p)) setV(p); } } catch { /* blocked or damaged: start fresh */ } setReady(true); }, [key]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!ready) return; if (first.current) { first.current = false; } const t = setTimeout(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or blocked */ } }, 400); return () => clearTimeout(t); }, [v, ready, key]);
  return [v, setV, ready];
}

export function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([k, n]) => <button key={k} aria-pressed={value === k} onClick={() => onChange(k)}>{n}</button>)}</div>;
}
export function Swatches({ value, onChange, colors, label }: { value: string; onChange: (c: string) => void; colors: string[]; label: string }) {
  return <div className="doc-sw" role="group" aria-label={label}>{colors.map((c) => <button key={c} className="pp-sw" aria-label={c} aria-pressed={value.toLowerCase() === c} style={{ background: c }} onClick={() => onChange(c)} />)}
    <label className="pp-sw custom" data-active={!colors.includes(value.toLowerCase())} title="Any colour"><input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Custom colour" /></label></div>;
}
export function download(name: string, mime: string, bytes: Uint8Array | string): Promise<void> | void { return import("@/lib/platform").then(({ platform }) => platform.saveFile(name, mime, typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes)); }
export const safeName = (s: string, fallback: string) => (s.trim().replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "-").slice(0, 60) || fallback);
