"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { arrowHead, findPrivate, hitMark, moveMark, rectOf, stepNumber, type Found, type Mark, type MarkKind, type Pt, type Rect } from "@flick/tools/src/studio-lib";
import { DropZone } from "../dropzone";
import { useApp } from "../app";
import { SIcon } from "../studio/icons";
import { Hero, Oops, Range, Section, Swatches, TryOne, saveBlob, stem, typing, useIncoming } from "./kit";

const MAX_PIXELS = 50_000_000, FONT = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
type Tool = MarkKind | "select";
const TOOLS: [Tool, string, string, string][] = [["select", "Move", "select", "v"], ["arrow", "Arrow", "arrow", "a"], ["box", "Box", "rect", "b"], ["oval", "Oval", "ellipse", "o"], ["pen", "Pen", "pen", "p"], ["marker", "Highlight", "highlight", "h"], ["text", "Text", "text", "t"], ["step", "Number", "list", "n"], ["pixel", "Pixelate", "columns", "x"], ["cover", "Cover", "redact", "c"]];
const SAFE: Tool[] = ["select", "cover", "pixel"];
const readable = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? "#111111" : "#ffffff"; };

/** Draws every mark in picture pixels. The screen and the saved file both come from here. */
function paint(g: CanvasRenderingContext2D, img: ImageBitmap, marks: Mark[]) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(img, 0, 0);
  // Covers and pixelation first, so nothing drawn under them can peek out and arrows stay on top.
  for (const m of marks) if ((m.kind === "cover" || m.kind === "pixel") && !m.off) {
    const r = rectOf(m), x = Math.max(0, Math.floor(r.x)), y = Math.max(0, Math.floor(r.y)), w = Math.min(img.width, Math.ceil(r.x + r.w)) - x, h = Math.min(img.height, Math.ceil(r.y + r.h)) - y; if (w < 1 || h < 1) continue;
    if (m.kind === "cover") { g.fillStyle = m.color; g.fillRect(x, y, w, h); continue; }
    const cell = Math.max(12, Math.round(Math.min(w, h) / 3), Math.round(img.width / 90)), cw = Math.max(1, Math.ceil(w / cell)), ch = Math.max(1, Math.ceil(h / cell)), t = document.createElement("canvas"); t.width = cw; t.height = ch;
    const tg = t.getContext("2d")!; tg.imageSmoothingEnabled = true; tg.imageSmoothingQuality = "high"; tg.drawImage(img, x, y, w, h, 0, 0, cw, ch); g.imageSmoothingEnabled = false; g.drawImage(t, 0, 0, cw, ch, x, y, w, h); g.imageSmoothingEnabled = true;
  }
  g.lineCap = "round"; g.lineJoin = "round";
  for (const m of marks) {
    const r = rectOf(m); g.strokeStyle = m.color; g.fillStyle = m.color; g.lineWidth = m.size; g.globalAlpha = 1;
    if (m.kind === "arrow") { const [tip, l, k] = arrowHead(m.a, m.b, m.size); g.beginPath(); g.moveTo(m.a.x, m.a.y); g.lineTo((l.x + k.x) / 2, (l.y + k.y) / 2); g.stroke(); g.beginPath(); g.moveTo(tip.x, tip.y); g.lineTo(l.x, l.y); g.lineTo(k.x, k.y); g.closePath(); g.fill(); g.lineWidth = m.size * 0.4; g.stroke(); }
    else if (m.kind === "box") { g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, Math.min(m.size * 1.5, r.w / 2, r.h / 2)); g.stroke(); }
    else if (m.kind === "oval") { g.beginPath(); g.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2); g.stroke(); }
    else if (m.kind === "pen" || m.kind === "marker") {
      const p = m.pts ?? []; if (!p.length) continue; if (m.kind === "marker") { g.globalAlpha = 0.38; g.globalCompositeOperation = "multiply"; g.lineWidth = m.size * 5; g.lineCap = "butt"; }
      g.beginPath(); g.moveTo(p[0]!.x, p[0]!.y); for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i]!.x, p[i]!.y, (p[i]!.x + p[i + 1]!.x) / 2, (p[i]!.y + p[i + 1]!.y) / 2); g.lineTo(p.at(-1)!.x + 0.01, p.at(-1)!.y); g.stroke(); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; g.lineCap = "round";
    } else if (m.kind === "step") { const R = m.size * 3; g.beginPath(); g.arc(m.a.x, m.a.y, R, 0, Math.PI * 2); g.fill(); g.lineWidth = Math.max(1.5, m.size * 0.35); g.strokeStyle = readable(m.color); g.stroke(); g.fillStyle = readable(m.color); g.font = `600 ${R * 1.15}px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(stepNumber(marks, m.id)), m.a.x, m.a.y + R * 0.06); }
    else if (m.kind === "text" && m.text) { const px = m.size * 5; g.font = `600 ${px}px ${FONT}`; g.textAlign = "left"; g.textBaseline = "top"; m.text.split("\n").forEach((t, i) => { const y = m.a.y + i * px * 1.25; g.lineWidth = px * 0.2; g.strokeStyle = readable(m.color); g.globalAlpha = 0.9; g.strokeText(t, m.a.x, y); g.globalAlpha = 1; g.fillText(t, m.a.x, y); }); }
  }
}
const sizeText = (m: Mark): Mark => { const g = document.createElement("canvas").getContext("2d")!, px = m.size * 5, l = (m.text ?? "").split("\n"); g.font = `600 ${px}px ${FONT}`; return { ...m, b: { x: m.a.x + Math.max(px, ...l.map((t) => g.measureText(t).width)), y: m.a.y + l.length * px * 1.25 } }; };

export function MarkupEditor({ mode, heading, blurb }: { mode: "annotate" | "safe"; heading?: string; blurb?: string }) {
  const safe = mode === "safe", { toast } = useApp();
  const [img, setImg] = useState<{ bmp: ImageBitmap; name: string; blob: Blob } | null>(null), [marks, setMarks] = useState<Mark[]>([]), [sel, setSel] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>(safe ? "cover" : "arrow"), [color, setColor] = useState("#2f54ff"), [coverColor, setCoverColor] = useState("#111111"), [size, setSize] = useState(3), [error, setError] = useState<string | null>(null), [edit, setEdit] = useState<number | null>(null);
  const [scan, setScan] = useState<{ state: "idle" | "reading" | "done" | "failed"; text?: string; p?: number }>({ state: "idle" }), [, bump] = useState(0), [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null), past = useRef<Mark[][]>([]), future = useRef<Mark[][]>([]), live = useRef(marks), drag = useRef<{ id: number; at: Pt; what: "draw" | "move" | "end"; from: Mark[]; moved: boolean } | null>(null), ids = useRef(1), job = useRef({ cancelled: false }); live.current = marks;
  const unit = img ? Math.max(1.5, Math.max(img.bmp.width, img.bmp.height) / 420) : 1;
  const commit = useCallback((next: Mark[], from = live.current) => { past.current.push(from); if (past.current.length > 200) past.current.shift(); future.current = []; live.current = next; setMarks(next); }, []);
  const step = useCallback((back: boolean) => { const a = back ? past.current : future.current, b = back ? future.current : past.current, n = a.pop(); if (!n) return; b.push(live.current); setMarks(n); setSel(null); setEdit(null); bump((x) => x + 1); }, []);
  const remove = useCallback((id: number) => { commit(live.current.filter((m) => m.id !== id)); setSel(null); setEdit(null); }, [commit]);

  const look = useCallback(async (blob: Blob, w: number, h: number) => {
    job.current.cancelled = true; const my = { cancelled: false }; job.current = my; setScan({ state: "reading", text: "Getting the reader ready" });
    try {
      const e = await import("../ocr/engine"); e.onProgress((text, p) => { if (!my.cancelled) setScan({ state: "reading", text, p }); });
      const r = await e.readPage(blob, 0, { langs: ["eng"], psm: "11", prep: { grayscale: true, levels: true, blackWhite: false } }, my); if (my.cancelled) return;
      const kx = w / r.width, ky = h / r.height, hits: Found[] = findPrivate(r.words).map((f) => ({ ...f, x: f.x * kx, y: f.y * ky, w: f.w * kx, h: f.h * ky }));
      if (hits.length) commit([...live.current, ...hits.map((f): Mark => ({ id: ids.current++, kind: "cover", a: { x: f.x, y: f.y }, b: { x: f.x + f.w, y: f.y + f.h }, color: "#111111", size: 1, found: `${f.kind} · ${f.masked}` }))]);
      setScan({ state: "done" });
    } catch (e) { if (!my.cancelled && (e as Error).name !== "AbortError") setScan({ state: "failed" }); }
  }, [commit]);
  const open = useCallback(async (files: File[]) => {
    const f = files.find((x) => x.type.startsWith("image/")); setError(null); if (!f) { setError(`${files[0]?.name ?? "That file"} is not a picture.`); return; }
    try {
      const bmp = await createImageBitmap(f, { imageOrientation: "from-image" }); if (bmp.width * bmp.height > MAX_PIXELS) { bmp.close(); setError("This picture is too large to edit here. Make it smaller first."); return; }
      past.current = []; future.current = []; live.current = []; setMarks([]); setSel(null); setEdit(null); setImg({ bmp, name: f.name || "screenshot.png", blob: f }); if (safe) void look(f, bmp.width, bmp.height);
    } catch { setError(`${f.name} could not be opened. Convert it to JPG or PNG first.`); }
  }, [safe, look]);
  useIncoming((f) => void open(f), (f) => f.type.startsWith("image/"));
  useEffect(() => () => { job.current.cancelled = true; void import("../ocr/engine").then((e) => { if (safe) void e.shutdown(); }); }, [safe]);

  useEffect(() => {
    const c = canvas.current; if (!c || !img) return; c.width = img.bmp.width; c.height = img.bmp.height; const g = c.getContext("2d")!; paint(g, img.bmp, marks.filter((m) => m.id !== edit || m.kind !== "text"));
    const m = marks.find((x) => x.id === sel); if (!m || m.off) return; const r = m.kind === "step" ? { x: m.a.x - m.size * 3, y: m.a.y - m.size * 3, w: m.size * 6, h: m.size * 6 } : m.pts ? m.pts.reduce<Rect>((b, p) => ({ x: Math.min(b.x, p.x), y: Math.min(b.y, p.y), w: Math.max(b.w, p.x), h: Math.max(b.h, p.y) }), { x: 1e9, y: 1e9, w: 0, h: 0 }) : rectOf(m), box = m.pts ? { ...r, w: r.w - r.x, h: r.h - r.y } : r, p = unit * 3;
    g.save(); g.lineWidth = unit; g.setLineDash([unit * 4, unit * 3]); g.strokeStyle = "#ffffff"; g.strokeRect(box.x - p, box.y - p, box.w + 2 * p, box.h + 2 * p); g.lineDashOffset = unit * 3.5; g.strokeStyle = "#111111"; g.strokeRect(box.x - p, box.y - p, box.w + 2 * p, box.h + 2 * p); g.setLineDash([]);
    if (["arrow", "box", "oval", "cover", "pixel"].includes(m.kind)) { g.beginPath(); g.arc(m.b.x, m.b.y, unit * 5, 0, Math.PI * 2); g.fillStyle = "#ffffff"; g.fill(); g.strokeStyle = "#111111"; g.stroke(); } g.restore();
  }, [img, marks, sel, unit, edit]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (typing(e)) return; const mod = e.metaKey || e.ctrlKey, key = e.key.toLowerCase();
      if (mod && key === "z") { e.preventDefault(); step(!e.shiftKey); } else if (mod && key === "y") { e.preventDefault(); step(false); } else if ((key === "delete" || key === "backspace") && sel) { e.preventDefault(); remove(sel); } else if (key === "escape") setSel(null);
      else if (sel && key.startsWith("arrow")) { e.preventDefault(); const d = (e.shiftKey ? 10 : 1) * unit; commit(live.current.map((m) => (m.id === sel ? moveMark(m, key === "arrowleft" ? -d : key === "arrowright" ? d : 0, key === "arrowup" ? -d : key === "arrowdown" ? d : 0) : m))); }
      else if (!mod) { const t = TOOLS.find((x) => x[3] === key); if (t && (!safe || SAFE.includes(t[0]))) setTool(t[0]); }
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [step, remove, commit, sel, safe, unit]);

  const at = (e: React.PointerEvent): Pt => { const c = canvas.current!, r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height }; };
  const down = (e: React.PointerEvent) => {
    if (e.button || !img) return; const p = at(e), from = live.current; e.currentTarget.setPointerCapture(e.pointerId); if (edit !== null) { setEdit(null); return; }
    const cur = from.find((m) => m.id === sel); if (cur && !["step", "text", "pen", "marker"].includes(cur.kind) && Math.hypot(p.x - cur.b.x, p.y - cur.b.y) < unit * 9) { drag.current = { id: cur.id, at: p, what: "end", from, moved: false }; return; }
    if (tool === "select") { const m = hitMark(from, p, unit * 4); setSel(m?.id ?? null); if (m) drag.current = { id: m.id, at: p, what: "move", from, moved: false }; return; }
    const id = ids.current++, m: Mark = { id, kind: tool, a: p, b: p, color: tool === "cover" ? coverColor : color, size: size * unit, ...(tool === "pen" || tool === "marker" ? { pts: [p] } : {}) };
    if (tool === "text") { e.preventDefault(); commit([...from, sizeText({ ...m, text: "" })]); setSel(id); setEdit(id); return; } if (tool === "step") { commit([...from, m]); setSel(id); return; }
    live.current = [...from, m]; setMarks(live.current); setSel(null); drag.current = { id, at: p, what: "draw", from, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return; let p = at(e); d.moved = true;
    const next = live.current.map((m) => { if (m.id !== d.id) return m; if (d.what === "move") return moveMark(d.from.find((x) => x.id === d.id)!, p.x - d.at.x, p.y - d.at.y); if (e.shiftKey && !m.pts) { const dx = p.x - m.a.x, dy = p.y - m.a.y; if (m.kind === "arrow") { const n = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), l = Math.hypot(dx, dy); p = { x: m.a.x + Math.cos(n) * l, y: m.a.y + Math.sin(n) * l }; } else { const s = Math.max(Math.abs(dx), Math.abs(dy)); p = { x: m.a.x + Math.sign(dx || 1) * s, y: m.a.y + Math.sign(dy || 1) * s }; } } return m.pts ? { ...m, pts: [...m.pts, p], b: p } : { ...m, b: p }; });
    live.current = next; setMarks(next);
  };
  const up = () => { const d = drag.current; drag.current = null; if (!d) return; const m = live.current.find((x) => x.id === d.id)!, r = rectOf(m); if (d.what === "draw" && !m.pts && Math.hypot(r.w, r.h) < unit * 4) { live.current = d.from; setMarks(d.from); return; } if (d.moved || m.pts) { commit(live.current, d.from); if (d.what === "draw" && !m.pts) setSel(m.id); } };
  const patch = (d: Partial<Mark>) => { if (sel) commit(live.current.map((m) => (m.id === sel ? (m.kind === "text" ? sizeText({ ...m, ...d }) : { ...m, ...d }) : m))); };

  const out = async () => { const c = document.createElement("canvas"); c.width = img!.bmp.width; c.height = img!.bmp.height; paint(c.getContext("2d")!, img!.bmp, live.current); const jpg = /jpe?g$/i.test(img!.blob.type); return { ext: jpg ? "jpg" : "png", blob: await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("empty"))), jpg ? "image/jpeg" : "image/png", 0.94)), png: () => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("empty"))), "image/png")) }; };
  const save = async () => { setBusy(true); try { const o = await out(); await saveBlob(`${stem(img!.name)}-${safe ? "safe" : "marked"}.${o.ext}`, o.blob); } catch { toast("Could not save the picture"); } finally { setBusy(false); } };
  const copy = async () => { setBusy(true); try { await navigator.clipboard.write([new ClipboardItem({ "image/png": out().then((o) => o.png()) })]); toast("Copied"); } catch { toast("Copying a picture was blocked. Use Download instead."); } finally { setBusy(false); } };

  if (!img) return (
    <Hero title={heading ?? (safe ? "Share Safely" : "Annotate Image")} error={error} blurb={blurb ?? (safe ? "Drop a screenshot. Emails, phone, card and ID numbers are found and covered before you share it. The picture never leaves your device." : "Point at things, number the steps, add a note, or cover something. The picture never leaves your device.")}>
      <DropZone accept="image/*" multiple={false} title={safe ? "Drop a screenshot to check" : "Drop a picture to mark up"} hint="PNG · JPG · WebP, or paste one" onFiles={(f) => void open(f)} />
      <TryOne make={() => import("@/lib/example-art").then((m) => m.sampleChat())} use={(f) => void open([f])}>{safe ? "Try it with a sample chat" : "Try it with a sample screenshot"}</TryOne>
    </Hero>
  );
  const cur = marks.find((m) => m.id === sel), found = marks.filter((m) => m.found), ed = marks.find((m) => m.id === edit), W = img.bmp.width, H = img.bmp.height, shade = cur ? cur.kind === "cover" : tool === "cover";
  return (
    <div className="st bgr mini">
      <div className="st-bar ocr-bar">
        <div className="st-tools" role="toolbar" aria-label="Tools">{TOOLS.filter((t) => !safe || SAFE.includes(t[0])).map(([id, name, icon, key]) => <button key={id} className="st-tool" aria-pressed={tool === id} title={`${name} (${key.toUpperCase()})`} onClick={() => { setTool(id); setSel(null); }}><SIcon name={icon as never} />{name}</button>)}</div>
        <button className="icon-btn" aria-label="Undo" title="Undo" disabled={!past.current.length} onClick={() => step(true)}><SIcon name="undo" /></button>
        <button className="icon-btn" aria-label="Redo" title="Redo" disabled={!future.current.length} onClick={() => step(false)}><SIcon name="redo" /></button>
        <button className="btn btn-ghost btn-sm" onClick={() => { job.current.cancelled = true; img.bmp.close(); setImg(null); setScan({ state: "idle" }); }}>Start over</button>
      </div>
      {scan.state === "reading" && <div className="ocr-note" role="status"><span>Looking for private details. {scan.text}</span><div className="progress" aria-hidden="true"><i style={{ width: `${Math.round((scan.p ?? 0) * 100)}%` }} /></div></div>}
      <Oops error={error} onClose={() => setError(null)} />
      <div className="bgr-body mini-body">
        <section className="bgr-view" aria-label="Picture"><div className="bgr-stage">
          <div className="mini-canvas" style={{ aspectRatio: `${W} / ${H}`, ["--ar" as string]: W / H, maxWidth: W }}>
            <canvas ref={canvas} aria-label={`${img.name} with ${marks.length} marks`} style={{ cursor: tool === "select" ? "default" : tool === "text" ? "text" : "crosshair" }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={(e) => { const m = hitMark(live.current, at(e as never), unit * 4); if (m?.kind === "text") { setSel(m.id); setEdit(m.id); } }} />
            {ed && <textarea autoFocus aria-label="Note text" className="mini-text" rows={Math.max(1, (ed.text ?? "").split("\n").length)} value={ed.text} placeholder="Type a note" style={{ left: `${(ed.a.x / W) * 100}%`, top: `${(ed.a.y / H) * 100}%`, color: ed.color, fontSize: `calc(${(ed.size * 5) / W} * 100cqw)` }} onChange={(e) => { live.current = live.current.map((m) => (m.id === ed.id ? sizeText({ ...m, text: e.target.value }) : m)); setMarks(live.current); }} onKeyDown={(e) => { if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) { e.preventDefault(); setEdit(null); } }} onBlur={() => { setEdit(null); if (!ed.text?.trim()) { live.current = live.current.filter((m) => m.id !== ed.id); setMarks(live.current); setSel(null); } }} />}
          </div>
        </div></section>
        <aside className="bgr-side" aria-label="Options">
          {safe && <Section title={scan.state === "reading" ? "Looking…" : found.length ? `${found.length} covered for you` : "Nothing found"} hint={scan.state === "failed" ? "The reader could not start, so nothing was checked. Cover private parts by hand." : scan.state === "reading" ? "You can already cover things by hand." : "Look for yourself too: names, faces, addresses and handwriting are not found."}>
            {found.length > 0 && <ul className="mini-found">{found.map((m) => <li key={m.id}><label className="checkrow"><input type="checkbox" checked={!m.off} onChange={() => commit(live.current.map((x) => (x.id === m.id ? { ...x, off: !x.off } : x)))} />{m.found}</label></li>)}</ul>}
          </Section>}
          <Section title={cur ? "This mark" : "Style"}>
            <Swatches value={cur ? cur.color : shade ? coverColor : color} onChange={(c) => { if (cur) patch({ color: c }); if (shade) setCoverColor(c); else setColor(c); }} />
            {!shade && tool !== "pixel" && !safe && <Range label="Thickness" value={cur ? Math.round((cur.size / unit) * 10) / 10 : size} min={1} max={10} step={0.5} onChange={(v) => { setSize(v); if (cur) patch({ size: v * unit }); }} />}
            {(tool === "pixel" || cur?.kind === "pixel") && <p className="muted bgr-note">Pixelated text can sometimes be guessed. Use Cover for anything secret.</p>}
            {cur && <div className="row-flex">{cur.kind === "text" && <button className="btn btn-secondary btn-sm" onClick={() => setEdit(cur.id)}>Edit text</button>}<button className="btn btn-ghost btn-sm" onClick={() => remove(cur.id)}>Delete</button></div>}
          </Section>
          <Section title="Keep it" hint={safe ? "The download is a new picture: covers are part of it, and hidden data such as location is gone." : undefined}>
            <button className="btn btn-primary" disabled={busy || scan.state === "reading"} onClick={() => void save()}>Download picture</button>
            <button className="btn btn-secondary" disabled={busy || scan.state === "reading"} onClick={() => void copy()}>Copy picture</button>
          </Section>
        </aside>
      </div>
    </div>
  );
}
