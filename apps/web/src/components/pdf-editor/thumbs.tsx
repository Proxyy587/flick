"use client";
import { memo, useEffect, useRef, useState } from "react";
import type { PageSpec } from "@gizmobit/tools/src/pdf-edit";
import { SIcon } from "../studio/icons";
import type { Source } from "./source";

function Thumb({ source, page, size }: { source: Source | null; page: number; size: { w: number; h: number } }) {
  const cv = useRef<HTMLCanvasElement>(null), host = useRef<HTMLDivElement>(null);
  const [vis, setVis] = useState(false), [done, setDone] = useState(false);
  useEffect(() => { const el = host.current; if (!el) return; const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) setVis(true); }, { rootMargin: "300px" }); io.observe(el); return () => io.disconnect(); }, []);
  useEffect(() => {
    if (!vis || !source || !cv.current) return;
    let dead = false, task: { cancel(): void; promise: Promise<unknown> } | null = null;
    (async () => {
      try {
        const pg = await source.pdf.getPage(page + 1), s = (140 * Math.min(window.devicePixelRatio || 1, 2)) / Math.max(size.w, 1), vp = pg.getViewport({ scale: s });
        const off = document.createElement("canvas"); off.width = Math.ceil(vp.width); off.height = Math.ceil(vp.height);
        task = pg.render({ canvas: off, canvasContext: off.getContext("2d")!, viewport: vp } as never); await task.promise;
        if (dead || !cv.current) return; cv.current.width = off.width; cv.current.height = off.height; cv.current.getContext("2d")!.drawImage(off, 0, 0); setDone(true);
      } catch { /* cancelled */ }
    })();
    return () => { dead = true; task?.cancel(); };
  }, [vis, source, page, size.w]);
  return <div ref={host} className="th-img">{source ? <canvas ref={cv} data-ready={done} /> : <span className="th-blank" />}</div>;
}
const ThumbMemo = memo(Thumb);

export interface ThumbsProps {
  pages: PageSpec[]; sources: (Source | null)[]; sizeOf: (s: PageSpec) => { w: number; h: number }; current: number;
  onGo(i: number): void; onMove(from: number, to: number): void; onRotate(i: number, d: 90 | -90): void; onDelete(i: number): void; onDuplicate(i: number): void; onBlank(i: number): void; onAddPdf(): void;
}
export function Thumbs(p: ThumbsProps) {
  const [drag, setDrag] = useState<number | null>(null), [over, setOver] = useState<number | null>(null);
  const cur = useRef<HTMLLIElement>(null);
  useEffect(() => { cur.current?.scrollIntoView({ block: "nearest" }); }, [p.current]);
  return (
    <aside className="th" aria-label="Pages">
      <div className="th-head"><span>Pages</span><b>{p.pages.length}</b></div>
      <ol className="th-list">
        {p.pages.map((s, i) => {
          const size = p.sizeOf(s), sideways = s.rotate === 90 || s.rotate === 270, src = s.src ? p.sources[s.src.doc] ?? null : null;
          return (
            <li key={s.id} ref={i === p.current ? cur : undefined} className="th-item" data-current={i === p.current} data-over={over === i && drag !== null && drag !== i ? (drag < i ? "after" : "before") : undefined}
              draggable onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); }} onDragEnd={() => { setDrag(null); setOver(null); }}
              onDragOver={(e) => { if (drag === null) return; e.preventDefault(); setOver(i); }} onDrop={(e) => { e.preventDefault(); if (drag !== null && drag !== i) p.onMove(drag, i); setDrag(null); setOver(null); }}>
              <button type="button" className="th-open" onClick={() => p.onGo(i)} aria-label={`Go to page ${i + 1}`} aria-current={i === p.current ? "page" : undefined}>
                {(() => {
                  const fw = 84, fh = sideways ? (fw * size.w) / size.h : (fw * size.h) / size.w, iw = sideways ? fh : fw, ih = sideways ? fw : fh;
                  return <div className="th-frame" style={{ width: fw, height: fh }}><div className="th-rot" style={{ width: iw, height: ih, transform: `translate(-50%,-50%) rotate(${s.rotate}deg)` }}><ThumbMemo source={src} page={s.src?.page ?? 0} size={size} /></div></div>;
                })()}
                <span className="th-n">{i + 1}</span>
              </button>
              <div className="th-tools" role="toolbar" aria-label={`Page ${i + 1} actions`}>
                <button type="button" className="icon-btn" title="Rotate left" aria-label={`Rotate page ${i + 1} left`} onClick={() => p.onRotate(i, -90)}><SIcon name="rotateL" size={16} /></button>
                <button type="button" className="icon-btn" title="Rotate right" aria-label={`Rotate page ${i + 1} right`} onClick={() => p.onRotate(i, 90)}><SIcon name="rotateR" size={16} /></button>
                <button type="button" className="icon-btn" title="Duplicate page" aria-label={`Duplicate page ${i + 1}`} onClick={() => p.onDuplicate(i)}><SIcon name="copy" size={16} /></button>
                <button type="button" className="icon-btn" title="Insert blank page after" aria-label={`Insert a blank page after page ${i + 1}`} onClick={() => p.onBlank(i)}><SIcon name="plus" size={16} /></button>
                <button type="button" className="icon-btn danger" title="Delete page" aria-label={`Delete page ${i + 1}`} disabled={p.pages.length < 2} onClick={() => p.onDelete(i)}><SIcon name="trash" size={16} /></button>
              </div>
            </li>
          );
        })}
      </ol>
      <button type="button" className="btn btn-secondary btn-sm th-add" onClick={p.onAddPdf}><SIcon name="plus" size={16} />Add pages from a PDF</button>
    </aside>
  );
}
