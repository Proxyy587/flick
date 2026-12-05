"use client";
import { useRef, useState, type ReactNode } from "react";
import { PixelIcon } from "./pixel";

/** Drop target. States: idle, over (lifts, ring, new title), accepted (ring settles with a short pulse). */
export function DropZone({ onFiles, compact, title = "Drop anything.", overTitle = "Drop to add", passthrough, hint, multiple = true, accept, children }: { onFiles: (f: File[]) => void; compact?: boolean; title?: string; overTitle?: string; passthrough?: boolean; hint?: string; multiple?: boolean; accept?: string; children?: ReactNode }) {
  const [over, setOver] = useState(false), [done, setDone] = useState(false);
  const depth = useRef(0), input = useRef<HTMLInputElement>(null);
  const take = (f: File[]) => { if (!f.length) return; setDone(true); setTimeout(() => setDone(false), 700); onFiles(multiple ? f : f.slice(0, 1)); };
  return (
    <div className={`dropzone ${compact ? "compact" : ""}`} data-over={over} data-done={done}
      onDragEnter={(e) => { e.preventDefault(); depth.current++; setOver(true); }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); depth.current = 0; setOver(false); if (passthrough) { setDone(true); setTimeout(() => setDone(false), 700); } else take([...e.dataTransfer.files]); }}
      onPaste={(e) => take([...e.clipboardData.files])}>
      <span className="dz-ico"><PixelIcon name="upload" size={compact ? 24 : 32} /></span>
      <h3 aria-live="polite">{over ? overTitle : title}</h3>
      {hint && <p className="dz-hint">{hint}</p>}
      {children}
      <div className="row-flex gap-3 wrap" style={{ justifyContent: "center" }}>
        <button className="btn btn-primary" onClick={() => input.current?.click()}>Choose {multiple ? "files" : "a file"}</button>
        <span className="faint" style={{ fontSize: "var(--t-xs)" }}>or paste with <kbd className="kbd">Ctrl</kbd> <kbd className="kbd">V</kbd></span>
      </div>
      <input ref={input} type="file" hidden multiple={multiple} accept={accept} onChange={(e) => { take([...(e.target.files ?? [])]); e.target.value = ""; }} />
    </div>
  );
}
