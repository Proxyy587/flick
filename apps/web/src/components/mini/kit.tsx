"use client";
/** Parts shared by the small editors (annotate, share safely, scan, subtitles, read aloud, voice recorder). */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { FileInput } from "@flick/core";
import { takePending } from "@/lib/files";
import { platform } from "@/lib/platform";

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) { return <section className="bgr-sec"><h2>{title}</h2>{hint && <p className="muted bgr-note">{hint}</p>}{children}</section>; }
export function Range({ label, value, min, max, step = 1, onChange, suffix = "" }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; suffix?: string }) {
  return <label className="bgr-range"><span>{label}<b className="mono">{value}{suffix}</b></span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} /></label>;
}
export function Hero({ title, blurb, error, children }: { title: string; blurb: string; error?: string | null; children: ReactNode }) {
  return <div className="st st-empty"><div className="st-hero"><h1 className="page-title">{title}</h1><p className="muted">{blurb}</p>{children}<Oops error={error} /></div></div>;
}
export function Oops({ error, onClose }: { error?: string | null; onClose?: () => void }) {
  return error ? <div className={`notice err${onClose ? " st-err" : ""}`} role="alert"><div><div style={{ fontWeight: 500 }}>That didn’t work</div><pre>{error}</pre></div>{onClose && <button className="btn btn-ghost btn-sm" onClick={onClose}>Dismiss</button>}</div> : null;
}
/** "Try an example" under an editor's drop area. The sample is made on the spot, so nothing is downloaded. */
export function TryOne({ make, use, children = "Try an example" }: { make: () => Promise<File>; use: (f: File) => void; children?: ReactNode }) {
  const [busy, setBusy] = useState(false);
  return <div className="st-try"><button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => { setBusy(true); void make().then(use).finally(() => setBusy(false)); }}>{children}</button></div>;
}
export const COLOURS = ["#2f54ff", "#e5334b", "#f5a400", "#1f9d55", "#111111", "#ffffff"];
const NAMES: Record<string, string> = { "#2f54ff": "Blue", "#e5334b": "Red", "#f5a400": "Amber", "#1f9d55": "Green", "#111111": "Black", "#ffffff": "White" };
export function Swatches({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return <div className="bgr-sw">{COLOURS.map((c) => <button key={c} className="pp-sw" aria-label={NAMES[c]} title={NAMES[c]} aria-pressed={value === c} style={{ background: c }} onClick={() => onChange(c)} />)}<label className="pp-sw custom" data-active={!COLOURS.includes(value)} title="Any colour"><input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Any colour" /></label></div>;
}
export const toFile = (f: FileInput) => new File([f.bytes as BlobPart], f.name, { type: f.type });
/** Files handed over by the wheel or another tool, then anything pasted while the editor is open. */
export function useIncoming(add: (files: File[]) => void, want: (f: File) => boolean) {
  const cb = useRef(add), ok = useRef(want); cb.current = add; ok.current = want;
  useEffect(() => {
    const p = takePending().map(toFile); if (p.length) cb.current(p);
    const onPaste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].filter((x) => ok.current(x)); if (f.length) { e.preventDefault(); cb.current(f); } };
    addEventListener("paste", onPaste); return () => removeEventListener("paste", onPaste);
  }, []);
}
export const saveBlob = async (name: string, b: Blob) => platform.saveFile(name, b.type.split(";")[0]!, new Uint8Array(await b.arrayBuffer()));
export const stem = (n: string) => n.replace(/\.[^.\\/]+$/, "") || "file";
export const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement; return t.isContentEditable || (/INPUT|TEXTAREA|SELECT/.test(t.tagName) && (t as HTMLInputElement).type !== "range"); };
