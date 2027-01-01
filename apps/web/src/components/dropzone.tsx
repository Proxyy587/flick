"use client";
import { useRef, useState, type ReactNode } from "react";
import { PixelIcon } from "./pixel";
import { DitherBurst } from "./dither";

/** Drop card: warm paper, dotted halftone, dashed outline, a dither burst that grows while a file is dragged over it. */
export function DropZone({ onFiles, compact, title = "Drop to upload", overTitle = "Release to upload", passthrough, hint, multiple = true, accept, children }: { onFiles: (f: File[]) => void; compact?: boolean; title?: string; overTitle?: string; passthrough?: boolean; hint?: string; multiple?: boolean; accept?: string; children?: ReactNode }) {
  const [over, setOver] = useState(false), [hover, setHover] = useState(false), [done, setDone] = useState(false);
  const depth = useRef(0), input = useRef<HTMLInputElement>(null), ico = useRef<HTMLSpanElement>(null);
  /** Magnetic icon: leans toward the pointer (max 10px), springs back on leave. Mouse only, skipped for reduced motion. */
  const pull = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ico.current; if (!el || e.pointerType !== "mouse" || over || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = e.currentTarget.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, k = Math.min(10, d * 0.08) / d;
    el.style.transform = `translate(${dx * k}px, ${dy * k}px) scale(1.06)`;
  };
  const release = () => { if (ico.current) ico.current.style.transform = ""; };
  const take = (f: File[]) => { if (!f.length) return; setDone(true); setTimeout(() => setDone(false), 700); onFiles(multiple ? f : f.slice(0, 1)); };
  return (
    <div className={`dropzone ${compact ? "compact" : ""}`} data-over={over} data-done={done}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setHover(true); }} onPointerMove={pull} onPointerLeave={() => { setHover(false); release(); }}
      onDragEnter={(e) => { e.preventDefault(); depth.current++; setOver(true); release(); }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); depth.current = 0; setOver(false); if (passthrough) { setDone(true); setTimeout(() => setDone(false), 700); } else take([...e.dataTransfer.files]); }}
      onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); take(f); } }}
      onClick={(e) => { if (!(e.target as Element).closest("button, a, input, label, select, textarea")) input.current?.click(); }}>
      <DitherBurst active={over} hover={hover} />
      <span className="dz-ico" ref={ico}><PixelIcon name="upload" size={compact ? 20 : 26} /></span>
      <h3 aria-live="polite">{over ? overTitle : title}</h3>
      <button type="button" className="btn btn-primary dz-pick" onClick={() => input.current?.click()}>{multiple ? "Choose files" : "Choose a file"}</button>
      {hint ? <p className="dz-sub"><span className="mono-name">{hint}</span></p> : null}
      {children}
      <input ref={input} type="file" hidden multiple={multiple} accept={accept} onChange={(e) => { take([...(e.target.files ?? [])]); e.target.value = ""; }} />
    </div>
  );
}
