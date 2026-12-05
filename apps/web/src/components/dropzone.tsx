"use client";
import { useRef, useState, type ReactNode } from "react";
import { PixelIcon } from "./pixel";

export function DropZone({ onFiles, compact, title = "Drop anything.", hint, multiple = true, accept, children }: { onFiles: (f: File[]) => void; compact?: boolean; title?: string; hint?: string; multiple?: boolean; accept?: string; children?: ReactNode }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={`dropzone ${compact ? "compact" : ""}`} data-over={over}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = [...e.dataTransfer.files]; if (f.length) onFiles(multiple ? f : f.slice(0, 1)); }}
      onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) onFiles(multiple ? f : f.slice(0, 1)); }}>
      <PixelIcon name="upload" size={compact ? 24 : 36} />
      <h3>{title}</h3>
      {hint && <p style={{ fontSize: "var(--t-sm)" }}>{hint}</p>}
      {children}
      <div className="row-flex gap-3 wrap" style={{ justifyContent: "center" }}>
        <button className="btn btn-primary" onClick={() => input.current?.click()}>Choose {multiple ? "files" : "a file"}</button>
        <span className="faint" style={{ fontSize: "var(--t-xs)" }}>or paste with <kbd className="kbd">Ctrl</kbd> <kbd className="kbd">V</kbd></span>
      </div>
      <input ref={input} type="file" hidden multiple={multiple} accept={accept} onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) onFiles(f); e.target.value = ""; }} />
    </div>
  );
}
