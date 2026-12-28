"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { FULL, convex, findPaper, flatSize, flatten, whiten, type Ink, type Quad } from "@flick/tools/src/studio-lib";
import { otsu, stretchLevels, toGray } from "@flick/tools/src/ocr/ocr-lib";
import { DropZone } from "../dropzone";
import { useApp } from "../app";
import { SIcon } from "../studio/icons";
import { platform } from "@/lib/platform";
import { Hero, Oops, Section, TryOne, saveBlob, stem, useIncoming } from "./kit";

interface Page { id: number; name: string; url: string; bmp: ImageBitmap; quad: Quad; auto: boolean; turn: 0 | 90 | 180 | 270; ink: Ink }
const MAX = 60, INKS: [Ink, string][] = [["clean", "Clean"], ["gray", "Grey"], ["bw", "B&W"], ["photo", "Photo"]], CORNERS = ["Top left", "Top right", "Bottom right", "Bottom left"];
let next = 1;
const px = (src: CanvasImageSource, w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true })!; g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, w, h); return g.getImageData(0, 0, w, h); };
function detect(b: ImageBitmap): Quad { const k = 220 / Math.max(b.width, b.height), w = Math.max(8, Math.round(b.width * k)), h = Math.max(8, Math.round(b.height * k)), g = stretchLevels(toGray(px(b, w, h).data)); return findPaper(g, w, h, otsu(g)); }
/** Straightens, cleans and turns one page. */
function develop(p: Page, max: number): HTMLCanvasElement {
  const k = Math.min(1, (max * 1.3) / Math.max(p.bmp.width, p.bmp.height)), sw = Math.round(p.bmp.width * k), sh = Math.round(p.bmp.height * k), src = px(p.bmp, sw, sh), size = flatSize(p.quad, sw, sh, max), data = flatten(src.data, sw, sh, p.quad, size); whiten(data, size.w, size.h, p.ink);
  const flat = document.createElement("canvas"); flat.width = size.w; flat.height = size.h; flat.getContext("2d")!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, size.w, size.h), 0, 0); if (!p.turn) return flat;
  const c = document.createElement("canvas"), swap = p.turn % 180 !== 0; c.width = swap ? size.h : size.w; c.height = swap ? size.w : size.h; const g = c.getContext("2d")!; g.translate(c.width / 2, c.height / 2); g.rotate((p.turn * Math.PI) / 180); g.drawImage(flat, -size.w / 2, -size.h / 2); return c;
}
const jpeg = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("empty"))), "image/jpeg", q));

export function ScanEditor({ heading, blurb }: { heading?: string; blurb?: string }) {
  const { toast } = useApp(), [pages, setPages] = useState<Page[]>([]), [cur, setCur] = useState(0), [error, setError] = useState<string | null>(null), [view, setView] = useState<"corners" | "result">("corners"), [busy, setBusy] = useState<string | null>(null), [paper, setPaper] = useState("a4"), out = useRef<HTMLCanvasElement>(null), held = useRef<number | null>(null), stage = useRef<HTMLDivElement>(null), all = useRef(pages); all.current = pages;
  const p = pages[cur]; const patch = (d: Partial<Page>, every = false) => setPages((a) => a.map((x, i) => (every || i === cur ? { ...x, ...d } : x)));
  useEffect(() => () => { for (const x of all.current) { URL.revokeObjectURL(x.url); x.bmp.close(); } }, []);
  const add = useCallback(async (files: File[]) => {
    const bad: string[] = [], ok: Page[] = []; setError(null);
    for (const f of files) { if (all.current.length + ok.length >= MAX) { bad.push(`Only ${MAX} pages at a time.`); break; } try { if (!f.type.startsWith("image/")) throw 0; const bmp = await createImageBitmap(f, { imageOrientation: "from-image" }), quad = detect(bmp); ok.push({ id: next++, name: f.name || "scan.png", url: URL.createObjectURL(f), bmp, quad, auto: quad !== FULL, turn: 0, ink: "clean" }); } catch { bad.push(`${f.name} could not be opened as a picture. HEIC photos need converting to JPG first.`); } }
    if (bad.length) setError(bad.join("\n")); if (ok.length) { const n = all.current.length; setPages((a) => [...a, ...ok]); setCur(n); }
  }, []);
  useIncoming((f) => void add(f), (f) => f.type.startsWith("image/"));
  useEffect(() => { if (view !== "result" || !p) return; const t = setTimeout(() => { const c = develop(p, 1100), o = out.current; if (!o) return; o.width = c.width; o.height = c.height; o.getContext("2d")!.drawImage(c, 0, 0); }, 20); return () => clearTimeout(t); }, [view, p]);
  const pull = (e: React.PointerEvent) => { if (held.current === null || !p) return; const r = stage.current!.getBoundingClientRect(), at = { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }, q = p.quad.map((c, i) => (i === held.current ? at : c)) as Quad; if (convex(q)) patch({ quad: q, auto: false }); };
  const nudge = (i: number, e: React.KeyboardEvent) => { const d = e.shiftKey ? 0.02 : 0.004, m: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }, v = m[e.key]; if (!v || !p) return; e.preventDefault(); const q = p.quad.map((c, k) => (k === i ? { x: Math.max(0, Math.min(1, c.x + v[0])), y: Math.max(0, Math.min(1, c.y + v[1])) } : c)) as Quad; if (convex(q)) patch({ quad: q, auto: false }); };
  const shift = (by: number) => { const to = cur + by; if (to < 0 || to >= pages.length) return; setPages((a) => { const b = [...a]; [b[cur], b[to]] = [b[to]!, b[cur]!]; return b; }); setCur(to); };
  const drop = () => { if (!p) return; URL.revokeObjectURL(p.url); p.bmp.close(); setPages((a) => a.filter((x) => x.id !== p.id)); setCur((c) => Math.max(0, Math.min(c, pages.length - 2))); };
  const savePdf = async () => {
    try {
      const { PDFDocument } = await import("pdf-lib"), doc = await PDFDocument.create(); doc.setProducer("Flick"); doc.setTitle(stem(pages[0]!.name));
      for (const [i, x] of pages.entries()) {
        setBusy(`Page ${i + 1} of ${pages.length}`); await new Promise((r) => setTimeout(r, 0)); const c = develop(x, 2200), im = await doc.embedJpg(new Uint8Array(await (await jpeg(c, x.ink === "bw" ? 0.7 : 0.82)).arrayBuffer())), land = c.width > c.height, base = paper === "letter" ? [612, 792] : [595.28, 841.89];
        if (paper === "fit") { const k = 842 / Math.max(c.width, c.height), pg = doc.addPage([c.width * k, c.height * k]); pg.drawImage(im, { x: 0, y: 0, width: c.width * k, height: c.height * k }); }
        else { const [W, H] = land ? [base[1]!, base[0]!] : [base[0]!, base[1]!], k = Math.min(W / c.width, H / c.height), w = c.width * k, h = c.height * k; doc.addPage([W, H]).drawImage(im, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h }); }
      }
      await platform.saveFile(`${stem(pages[0]!.name)}-scan.pdf`, "application/pdf", await doc.save());
    } catch { toast("Could not make the PDF"); } finally { setBusy(null); }
  };
  const saveJpg = async () => { if (!p) return; setBusy("Saving"); try { await saveBlob(`${stem(p.name)}-scan.jpg`, await jpeg(develop(p, 2600), 0.9)); } catch { toast("Could not save the picture"); } finally { setBusy(null); } };
  if (!p) return <Hero title={heading ?? "Scan to PDF"} error={error} blurb={blurb ?? "Turn photos of paper into a clean PDF. The page is found, straightened and whitened on your device."}><DropZone accept="image/*" title="Drop photos of your pages" hint="JPG · PNG · WebP, one photo per page" onFiles={(f) => void add(f)} /><TryOne make={() => import("@/lib/example-art").then((m) => m.samplePaper())} use={(f) => void add([f])}>Try it with a sample photo</TryOne></Hero>;
  return (
    <div className="st bgr mini">
      <div className="st-bar ocr-bar">
        <div className="seg" role="group" aria-label="View"><button aria-pressed={view === "corners"} onClick={() => setView("corners")}>Corners</button><button aria-pressed={view === "result"} onClick={() => setView("result")}>Result</button></div><span className="ocr-sp" />
        <button className="btn btn-ghost btn-sm" disabled={cur === 0} onClick={() => shift(-1)}>Move up</button><button className="btn btn-ghost btn-sm" disabled={cur === pages.length - 1} onClick={() => shift(1)}>Move down</button>
        <button className="icon-btn danger" aria-label="Remove this page" title="Remove this page" onClick={drop}><SIcon name="trash" /></button>
      </div>
      <Oops error={error} onClose={() => setError(null)} />
      <div className="bgr-body">
        <aside className="ocr-pages" aria-label="Pages">{pages.map((x, n) => <button key={x.id} className="ocr-thumb" aria-current={n === cur} aria-label={`Page ${n + 1}, ${x.name}`} onClick={() => setCur(n)}><img src={x.url} alt="" draggable={false} style={{ transform: `rotate(${x.turn}deg)` }} /><span className="ocr-thumb-n"><b>{n + 1}</b></span></button>)}<label className="ocr-add" title="Add more pages">+<input type="file" hidden multiple accept="image/*" aria-label="Add more pages" onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ""; }} /></label></aside>
        <section className="bgr-view" aria-label="Page"><div className="bgr-stage">
          {view === "result" ? <canvas ref={out} className="mini-page" aria-label="Finished page" /> :
            <div className="mini-canvas" ref={stage} style={{ aspectRatio: `${p.bmp.width} / ${p.bmp.height}`, ["--ar" as string]: p.bmp.width / p.bmp.height, maxWidth: p.bmp.width }} onPointerMove={pull} onPointerUp={() => { held.current = null; }}>
              <img src={p.url} alt={p.name} draggable={false} />
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path fillRule="evenodd" d={`M0 0H100V100H0Z M${p.quad.map((c) => `${c.x * 100} ${c.y * 100}`).join("L")}Z`} /><polygon points={p.quad.map((c) => `${c.x * 100},${c.y * 100}`).join(" ")} /></svg>
              {p.quad.map((c, i) => <button key={i} className="mini-corner" aria-label={`${CORNERS[i]} corner. Arrow keys move it.`} style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }} onPointerDown={(e) => { e.preventDefault(); e.currentTarget.focus(); held.current = i; stage.current!.setPointerCapture(e.pointerId); }} onKeyDown={(e) => nudge(i, e)} />)}
            </div>}
        </div></section>
        <aside className="bgr-side" aria-label="Options">
          <Section title="Corners" hint={p.auto ? "The page was found for you. Drag a corner to fix it." : "Drag the corners onto the edges of the page."}><div className="row-flex"><button className="btn btn-secondary btn-sm" onClick={() => { const q = detect(p.bmp); patch({ quad: q, auto: q !== FULL }); if (q === FULL) toast("No clear page edge was found"); }}>Find again</button><button className="btn btn-ghost btn-sm" onClick={() => patch({ quad: FULL, auto: false })}>Whole photo</button></div></Section>
          <Section title="Look"><div className="seg" role="group" aria-label="Look">{INKS.map(([k, n]) => <button key={k} aria-pressed={p.ink === k} onClick={() => { patch({ ink: k }); setView("result"); }}>{n}</button>)}</div><div className="row-flex"><button className="btn btn-secondary btn-sm" onClick={() => { patch({ turn: ((p.turn + 90) % 360) as Page["turn"] }); setView("result"); }}>Turn right</button>{pages.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => { patch({ ink: p.ink }, true); toast("Same look on every page"); }}>Use on all</button>}</div></Section>
          <Section title="Keep it"><label className="ocr-field"><span>Page size</span><select className="select" value={paper} onChange={(e) => setPaper(e.target.value)}><option value="a4">A4</option><option value="letter">US Letter</option><option value="fit">Same shape as the scan</option></select></label>
            <button className="btn btn-primary" disabled={!!busy} onClick={() => void savePdf()}>{busy ?? `Download PDF (${pages.length} ${pages.length === 1 ? "page" : "pages"})`}</button><button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => void saveJpg()}>Download this page as JPG</button></Section>
        </aside>
      </div>
    </div>
  );
}
