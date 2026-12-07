"use client";
import { useEffect, useRef, useState } from "react";
import { SIcon } from "../studio/icons";

export interface SigResult { data: Uint8Array; w: number; h: number }
const STYLES = [
  { id: "script", label: "Script", css: '"Snell Roundhand","Segoe Script","Brush Script MT","Apple Chancery",cursive', italic: true },
  { id: "hand", label: "Handwritten", css: '"Bradley Hand","Segoe Print","Comic Sans MS","Chalkboard SE",cursive', italic: false },
  { id: "serif", label: "Classic", css: 'Georgia,"Times New Roman",serif', italic: true },
];
const KEY = "gb:signatures:v1";
const loadSaved = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]").filter((s: unknown) => typeof s === "string").slice(0, 4); } catch { return []; } };
const saveSaved = (l: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, 4))); } catch { /* storage blocked */ } };

/** Trims transparent margins and returns PNG bytes. */
async function trim(c: HTMLCanvasElement): Promise<SigResult | null> {
  const ctx = c.getContext("2d")!, { width, height } = c, d = ctx.getImageData(0, 0, width, height).data;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (d[(y * width + x) * 4 + 3]! > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const pad = 4, w = x1 - x0 + 1 + pad * 2, h = y1 - y0 + 1 + pad * 2, out = document.createElement("canvas"); out.width = w; out.height = h;
  out.getContext("2d")!.drawImage(c, x0 - pad, y0 - pad, w, h, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/png")); if (!blob) return null;
  return { data: new Uint8Array(await blob.arrayBuffer()), w: w / 3, h: h / 3 };   // drawn at 3x, so points are a third
}

export function SignatureDialog({ onDone, onClose }: { onDone: (s: SigResult) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"draw" | "type" | "image">("draw"), [name, setName] = useState(""), [style, setStyle] = useState(STYLES[0]!.id), [color, setColor] = useState("#111111");
  const [saved, setSaved] = useState<string[]>([]), [err, setErr] = useState(""), [dirty, setDirty] = useState(false);
  const pad = useRef<HTMLCanvasElement>(null), drawing = useRef(false);
  useEffect(() => { setSaved(loadSaved()); }, []);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  useEffect(() => {
    const c = pad.current; if (!c || tab !== "draw") return;
    const ctx = c.getContext("2d")!; ctx.lineCap = "round"; ctx.lineJoin = "round";
  }, [tab]);
  const pos = (e: React.PointerEvent) => { const r = pad.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * pad.current!.width, ((e.clientY - r.top) / r.height) * pad.current!.height] as const; };
  const down = (e: React.PointerEvent) => { const c = pad.current!, ctx = c.getContext("2d")!; c.setPointerCapture(e.pointerId); drawing.current = true; const [x, y] = pos(e); ctx.strokeStyle = color; ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 0.1, y); ctx.stroke(); setDirty(true); };
  const move = (e: React.PointerEvent) => { if (!drawing.current) return; const ctx = pad.current!.getContext("2d")!, [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, y); };
  const up = () => { drawing.current = false; };
  const clear = () => { const c = pad.current; if (c) c.getContext("2d")!.clearRect(0, 0, c.width, c.height); setDirty(false); };

  const finish = async (res: SigResult | null, dataUrl?: string) => {
    if (!res) { setErr("Nothing to use yet."); return; }
    if (dataUrl) saveSaved([dataUrl, ...saved.filter((s) => s !== dataUrl)]);
    onDone(res);
  };
  const useDrawn = async () => { const c = pad.current; if (!c) return; const r = await trim(c); await finish(r, r ? dataUrlOf(r.data) : undefined); };
  const useTyped = async () => {
    if (!name.trim()) { setErr("Type your name first."); return; }
    const st = STYLES.find((s) => s.id === style)!, c = document.createElement("canvas"); c.width = 1800; c.height = 360;
    const ctx = c.getContext("2d")!; ctx.fillStyle = color; ctx.textBaseline = "alphabetic"; ctx.font = `${st.italic ? "italic " : ""}170px ${st.css}`; ctx.fillText(name.trim(), 20, 230);
    const r = await trim(c); await finish(r, r ? dataUrlOf(r.data) : undefined);
  };
  const useFile = async (f: File | undefined) => {
    if (!f) return; setErr("");
    try {
      const bmp = await createImageBitmap(f), s = Math.min(1, 900 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas"); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      // a scanned signature has a white page: make near-white transparent
      const ctx = c.getContext("2d")!, img = ctx.getImageData(0, 0, c.width, c.height), d = img.data;
      for (let i = 0; i < d.length; i += 4) { const lum = (d[i]! + d[i + 1]! + d[i + 2]!) / 3; if (lum > 235) d[i + 3] = 0; else if (lum > 190) d[i + 3] = Math.round(((235 - lum) / 45) * d[i + 3]!); }
      ctx.putImageData(img, 0, 0);
      const big = document.createElement("canvas"); big.width = c.width * 3; big.height = c.height * 3; big.getContext("2d")!.drawImage(c, 0, 0, big.width, big.height);
      const r = await trim(big); await finish(r, r ? dataUrlOf(r.data) : undefined);
    } catch { setErr("That file could not be read as a picture."); }
  };
  const useSaved = async (url: string) => { const b = await (await fetch(url)).blob(), bmp = await createImageBitmap(b); onDone({ data: new Uint8Array(await b.arrayBuffer()), w: bmp.width / 3, h: bmp.height / 3 }); };

  return (
    <div className="dlg-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dlg" role="dialog" aria-modal="true" aria-label="Add a signature">
        <header><h2>Add a signature</h2><button className="icon-btn" aria-label="Close" onClick={onClose}><SIcon name="close" /></button></header>
        <div className="dseg" role="tablist">{(["draw", "type", "image"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setErr(""); }}>{t === "draw" ? "Draw" : t === "type" ? "Type" : "Upload"}</button>)}</div>
        {tab === "draw" && <div className="sig-pad"><canvas ref={pad} width={1200} height={360} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Draw your signature here" /><span className="sig-line" /><span className="sig-hint">{dirty ? "" : "Sign here with your mouse, finger or pen"}</span></div>}
        {tab === "type" && <div className="stack gap-3"><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={60} />
          <div className="sig-styles">{STYLES.map((s) => <button key={s.id} className="sig-style" aria-pressed={style === s.id} onClick={() => setStyle(s.id)} style={{ fontFamily: s.css, fontStyle: s.italic ? "italic" : "normal", color }}>{name.trim() || "Your name"}</button>)}</div></div>}
        {tab === "image" && <label className="sig-drop"><SIcon name="upload" size={22} /><span>Choose a picture of your signature</span><small>A photo or scan on white paper works. The white is removed.</small><input type="file" accept="image/*" hidden onChange={(e) => { void useFile(e.target.files?.[0]); e.target.value = ""; }} /></label>}
        {saved.length > 0 && <div className="sig-saved"><span>Saved on this device</span><div>{saved.map((s) => <button key={s.slice(-24)} className="sig-chip" onClick={() => void useSaved(s)} aria-label="Use saved signature"><img src={s} alt="" /></button>)}<button className="btn btn-ghost btn-sm" onClick={() => { saveSaved([]); setSaved([]); }}>Forget</button></div></div>}
        {err && <p className="dlg-err" role="alert">{err}</p>}
        <footer>
          {tab !== "image" && <div className="row-flex gap-2">{["#111111", "#1f4fff", "#e5252a"].map((c) => <button key={c} className="swatch" aria-label={`Ink ${c}`} aria-pressed={color === c} style={{ background: c }} onClick={() => setColor(c)} />)}</div>}
          <span className="grow" />
          {tab === "draw" && <button className="btn btn-ghost" onClick={clear} disabled={!dirty}>Clear</button>}
          {tab !== "image" && <button className="btn btn-primary" onClick={() => void (tab === "draw" ? useDrawn() : useTyped())} disabled={tab === "draw" ? !dirty : !name.trim()}>Use signature</button>}
        </footer>
      </div>
    </div>
  );
}
function dataUrlOf(d: Uint8Array) { let s = ""; for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000)); return `data:image/png;base64,${btoa(s)}`; }
