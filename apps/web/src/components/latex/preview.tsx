"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadPdfJs, openPdf } from "@gizmobit/tools/src/pdfjs";
import { SIcon } from "../studio/icons";

type Doc = Awaited<ReturnType<typeof openPdf>>;

function Page({ doc, n, width, scrollRoot }: { doc: Doc; n: number; width: number; scrollRoot: HTMLElement | null }) {
  const cv = useRef<HTMLCanvasElement>(null), host = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(1.414), [vis, setVis] = useState(false);
  useEffect(() => { let dead = false; void doc.getPage(n).then((p) => { if (!dead) { const v = p.getViewport({ scale: 1 }); setRatio(v.height / v.width); } }); return () => { dead = true; }; }, [doc, n]);
  useEffect(() => { const el = host.current; if (!el) return; const io = new IntersectionObserver(([e]) => setVis(!!e?.isIntersecting), { root: scrollRoot, rootMargin: "700px 0px" }); io.observe(el); return () => io.disconnect(); }, [scrollRoot]);
  useEffect(() => {
    const c = cv.current; if (!c) return;
    if (!vis || width < 40) { c.width = 1; c.height = 1; return; }
    let dead = false, task: { cancel(): void; promise: Promise<unknown> } | null = null;
    const t = setTimeout(async () => {
      try {
        const pdfjs = await loadPdfJs(), page = await doc.getPage(n), base = page.getViewport({ scale: 1 }), dpr = Math.min(window.devicePixelRatio || 1, 2);
        const vp = page.getViewport({ scale: (width / base.width) * dpr }), off = document.createElement("canvas"); off.width = Math.ceil(vp.width); off.height = Math.ceil(vp.height);
        task = page.render({ canvas: off, canvasContext: off.getContext("2d")!, viewport: vp, annotationMode: pdfjs.AnnotationMode.ENABLE } as never); await task.promise;
        if (!dead) { c.width = off.width; c.height = off.height; c.getContext("2d")!.drawImage(off, 0, 0); }
      } catch { /* cancelled */ }
    }, 40);
    return () => { dead = true; clearTimeout(t); task?.cancel(); };
  }, [vis, doc, n, width]);
  return <div ref={host} className="lx-page" style={{ width, height: width * ratio }}><canvas ref={cv} style={{ width, height: width * ratio }} aria-label={`Page ${n}`} /></div>;
}

/** The compiled PDF: pages stacked, zoom, and your place kept when a new build replaces the old one. */
export function PdfPreview({ bytes, busy, onDownload }: { bytes: Uint8Array | null; busy: boolean; onDownload: () => void }) {
  const [doc, setDoc] = useState<Doc | null>(null), [err, setErr] = useState<string | null>(null), [zoom, setZoom] = useState(1), [fit, setFit] = useState(true), [w, setW] = useState(480), [cur, setCur] = useState(1);
  const scroller = useRef<HTMLDivElement>(null), keep = useRef(0);
  useEffect(() => {
    if (!bytes) { return; }
    let dead = false;
    keep.current = scroller.current?.scrollTop ?? 0;
    openPdf(bytes, "output.pdf").then((d) => { if (!dead) { setDoc(d); setErr(null); requestAnimationFrame(() => { if (scroller.current) scroller.current.scrollTop = keep.current; }); } }).catch((e) => { if (!dead) setErr((e as Error).message); });
    return () => { dead = true; };
  }, [bytes]);
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const f = () => setW(Math.max(120, (el.clientWidth - 32) * (fit ? 1 : zoom)));
    f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect();
  }, [fit, zoom, doc]);
  const onScroll = useCallback(() => {
    const el = scroller.current; if (!el) return; const mid = el.getBoundingClientRect().top + el.clientHeight * 0.3;
    let n = 1; el.querySelectorAll<HTMLElement>(".lx-page").forEach((p, i) => { if (p.getBoundingClientRect().top <= mid) n = i + 1; }); setCur(n);
  }, []);
  const total = doc?.numPages ?? 0;
  const go = (n: number) => scroller.current?.querySelectorAll<HTMLElement>(".lx-page")[Math.min(Math.max(n, 1), total) - 1]?.scrollIntoView({ block: "start", behavior: "smooth" });
  return (
    <div className="lx-prev">
      <div className="lx-prev-bar">
        <button className="icon-btn" onClick={() => { setFit(false); setZoom((z) => Math.max(0.4, +(z / 1.2).toFixed(2))); }} aria-label="Zoom out" disabled={!doc}><SIcon name="zoomOut" /></button>
        <button className="st-pct" onClick={() => { setFit(true); setZoom(1); }} title="Fit width" disabled={!doc}>{fit ? "Fit" : `${Math.round(zoom * 100)}%`}</button>
        <button className="icon-btn" onClick={() => { setFit(false); setZoom((z) => Math.min(3, +(z * 1.2).toFixed(2))); }} aria-label="Zoom in" disabled={!doc}><SIcon name="zoomIn" /></button>
        <span className="grow" />
        {doc && <span className="lx-pg"><button className="icon-btn" aria-label="Previous page" onClick={() => go(cur - 1)} disabled={cur <= 1}><span style={{ display: "inline-block", transform: "rotate(180deg)" }}><SIcon name="chevron" size={16} /></span></button>{cur} / {total}<button className="icon-btn" aria-label="Next page" onClick={() => go(cur + 1)} disabled={cur >= total}><SIcon name="chevron" size={16} /></button></span>}
        <button className="btn btn-secondary btn-sm" onClick={onDownload} disabled={!bytes}><SIcon name="download" size={16} />PDF</button>
      </div>
      <div className="lx-prev-scroll" ref={scroller} onScroll={onScroll} aria-busy={busy}>
        {doc && <div className="lx-pages" data-stale={busy}>{Array.from({ length: total }, (_, i) => <Page key={i} doc={doc} n={i + 1} width={w} scrollRoot={scroller.current} />)}</div>}
        {!doc && !err && <div className="lx-empty"><SIcon name="file" size={28} /><b>{busy ? "Compiling…" : "No PDF yet"}</b><span>{busy ? "The preview appears here." : "Press Compile (Ctrl or ⌘ + Enter) to see your document."}</span></div>}
        {err && <div className="lx-empty"><b>The PDF could not be shown</b><span>{err}</span></div>}
      </div>
    </div>
  );
}
