"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PDFDocument } from "pdf-lib";
import { openPdf } from "@gizmobit/tools/src/pdfjs";
import { LAYOUTS, MAX_LANGS, OCR_LANGS, cleanLangs, combine, confidenceLabel, countWords, langByCode, stemOf, tidyText, type WordBox } from "@gizmobit/tools/src/ocr/ocr-lib";
import { DropZone } from "../dropzone";
import { useApp } from "../app";
import { SIcon } from "../studio/icons";
import { PixelIcon } from "../pixel";
import { platform } from "@/lib/platform";
import { takePending } from "@/lib/files";
import { onProgress, readPage, shutdown, type Settings } from "./engine";

const MAX_PAGES = 60, MAX_BYTES = 60 * 1024 * 1024;
const IMG_RE = /\.(png|jpe?g|webp|bmp|gif|avif)$/i;
type State = "idle" | "queued" | "running" | "done" | "error";
interface Page { nw: number; nh: number; id: number; name: string; blob: Blob; url: string; rot: number; state: State; raw: string; edited: string | null; conf: number; words: WordBox[]; w: number; h: number; pdf: Uint8Array | null; error?: string }
let nextId = 1;
const LS = "gb:ocr:v1";
function loadPrefs(): { langs: string[]; psm: string; levels: boolean; blackWhite: boolean; joinLines: boolean; fixHyphens: boolean } {
  const d = { langs: ["eng"], psm: "3", levels: true, blackWhite: false, joinLines: false, fixHyphens: true };
  try { return { ...d, ...JSON.parse(localStorage.getItem(LS) ?? "{}"), langs: cleanLangs(JSON.parse(localStorage.getItem(LS) ?? "{}").langs ?? d.langs) }; } catch { return d; }
}

/** A readable sample so people can try the tool without a file. Drawn here, so there is nothing to download. */
async function sampleBlob(): Promise<Blob> {
  const c = document.createElement("canvas"); c.width = 900; c.height = 560; const g = c.getContext("2d")!;
  g.fillStyle = "#fbfaf6"; g.fillRect(0, 0, 900, 560); g.fillStyle = "#1c1b19";
  g.font = "700 40px Arial"; g.fillText("Corner Cafe", 60, 90);
  g.font = "26px Arial"; ["Receipt no. 2048   12 March 2026", "", "2 x Filter coffee           6.00", "1 x Banana bread            3.50", "1 x Orange juice            4.25", "", "Total                      13.75", "", "Thank you, see you again!"].forEach((l, i) => g.fillText(l, 60, 150 + i * 42));
  return await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
}

async function pdfPages(file: File, limit: number): Promise<{ blobs: { name: string; blob: Blob; w: number; h: number }[]; cut: boolean }> {
  const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()), file.name), n = Math.min(pdf.numPages, limit), out: { name: string; blob: Blob; w: number; h: number }[] = [];
  for (let i = 1; i <= n; i++) {
    const page = await pdf.getPage(i), v1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(4, 2200 / Math.max(v1.width, v1.height)) });
    const c = document.createElement("canvas"); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp } as never).promise;
    out.push({ name: `${stemOf(file.name)} page ${i}`, w: c.width, h: c.height, blob: await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png")) });
  }
  return { blobs: out, cut: pdf.numPages > n };
}

export function OcrEditor({ lang, heading, blurb }: { lang?: string; heading?: string; blurb?: string }) {
  const { toast } = useApp();
  const prefs = useRef((() => { const p = loadPrefs(); return lang ? { ...p, langs: cleanLangs([lang, ...p.langs.filter((l) => l !== lang)]) } : p; })()).current;
  const [pages, setPages] = useState<Page[]>([]), [cur, setCur] = useState(0), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const [langs, setLangs] = useState(prefs.langs), [psm, setPsm] = useState(prefs.psm), [levels, setLevels] = useState(prefs.levels), [blackWhite, setBW] = useState(prefs.blackWhite);
  const [joinLines, setJoin] = useState(prefs.joinLines), [fixHyphens, setFix] = useState(prefs.fixHyphens), [markers, setMarkers] = useState(true), [boxes, setBoxes] = useState(false);
  const [status, setStatus] = useState<{ text: string; p: number } | null>(null), [stale, setStale] = useState(false), [seconds, setSeconds] = useState<number | null>(null);
  const run = useRef({ cancelled: false }), pagesRef = useRef(pages); pagesRef.current = pages;
  const settings = useMemo<Settings>(() => ({ langs, psm, prep: { grayscale: levels || blackWhite, levels, blackWhite } }), [langs, psm, levels, blackWhite]);
  const settingsRef = useRef(settings); settingsRef.current = settings;
  const cjk = langs.some((l) => langByCode(l)?.cjk), rtl = langs.some((l) => langByCode(l)?.rtl);

  useEffect(() => { try { localStorage.setItem(LS, JSON.stringify({ langs, psm, levels, blackWhite, joinLines, fixHyphens })); } catch { /* storage blocked */ } }, [langs, psm, levels, blackWhite, joinLines, fixHyphens]);
  useEffect(() => { onProgress((text, p) => setStatus({ text, p })); return () => { run.current.cancelled = true; void shutdown(); }; }, []);
  useEffect(() => () => { for (const p of pagesRef.current) URL.revokeObjectURL(p.url); }, []);

  const patch = useCallback((id: number, d: Partial<Page>) => setPages((ps) => ps.map((p) => (p.id === id ? { ...p, ...d } : p))), []);

  /** Reads every page that is waiting, one after another. */
  const readAll = useCallback(async (only?: number[]) => {
    const sig = (run.current = { cancelled: false }), t0 = performance.now(), s = settingsRef.current;
    const todo = pagesRef.current.filter((p) => (only ? only.includes(p.id) : true)); if (!todo.length) return;
    setStale(false); setError(null); setSeconds(null);
    setPages((ps) => ps.map((p) => (todo.some((t) => t.id === p.id) ? { ...p, state: "queued", error: undefined } : p)));
    for (const p of todo) {
      if (sig.cancelled) break;
      patch(p.id, { state: "running" });
      try {
        const r = await readPage(p.blob, p.rot, s, sig);
        patch(p.id, { state: "done", raw: r.text, edited: null, conf: r.confidence, words: r.words, w: r.width, h: r.height, pdf: r.pdf });
      } catch (e) {
        if ((e as Error).name === "AbortError") { patch(p.id, { state: "idle" }); break; }
        patch(p.id, { state: "error", error: friendly(e) });
      }
    }
    setStatus(null); if (!sig.cancelled) setSeconds((performance.now() - t0) / 1000);
  }, [patch]);

  const add = useCallback(async (files: File[], read = true) => {
    setError(null); setBusy("Opening");
    const fresh: Page[] = [], notes: string[] = [];
    try {
      for (const f of files) {
        if (f.size > MAX_BYTES) { notes.push(`${f.name} is over 60 MB`); continue; }
        const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
        if (isPdf) {
          const room = MAX_PAGES - pagesRef.current.length - fresh.length; if (room <= 0) { notes.push("Page limit reached (60)"); break; }
          try { const r = await pdfPages(f, room); for (const b of r.blobs) fresh.push(mk(b.name, b.blob, b.w, b.h)); if (r.cut) notes.push(`${f.name}: only the first ${room} pages were opened`); }
          catch (e) { notes.push(friendly(e)); }
        } else if (f.type.startsWith("image/") || IMG_RE.test(f.name)) {
          if (pagesRef.current.length + fresh.length >= MAX_PAGES) { notes.push("Page limit reached (60)"); break; }
          try { const b = await createImageBitmap(f); fresh.push(mk(f.name || "pasted-image.png", f, b.width, b.height)); b.close(); } catch { notes.push(`${f.name} could not be opened as a picture. HEIC and some TIFF files are not supported by browsers: convert them to JPG first.`); }
        } else notes.push(`${f.name} is not a picture or a PDF`);
      }
    } finally { setBusy(null); }
    if (notes.length) setError(notes.join("\n"));
    if (!fresh.length) return;
    const first = pagesRef.current.length; pagesRef.current = [...pagesRef.current, ...fresh]; setPages(pagesRef.current); setCur(first);
    if (read) void readAll(fresh.map((p) => p.id));
  }, [readAll]);

  useEffect(() => {
    const pend = takePending().map((f) => new File([f.bytes as BlobPart], f.name, { type: f.type })); if (pend.length) void add(pend);
    const onPaste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith("image/")); if (f.length) { e.preventDefault(); void add(f); } };
    addEventListener("paste", onPaste); return () => removeEventListener("paste", onPaste);
  }, [add]);

  const text = (p: Page) => p.edited ?? tidyText(p.raw, { joinLines, fixHyphens, cjk });
  const done = pages.filter((p) => p.state === "done"), working = pages.some((p) => p.state === "running" || p.state === "queued");
  const all = () => combine(done.map((p) => ({ name: p.name, text: text(p) })), markers && done.length > 1);
  const page = pages[cur] ?? pages[0];
  const mark = () => { if (done.length) setStale(true); };

  if (!pages.length) return (
    <div className="st st-empty ocr-empty">
      <div className="st-hero">
        <h1 className="page-title">{heading ?? "Image to Text (OCR)"}</h1>
        <p className="muted">{blurb ?? "Read the text in a photo, screenshot, scan or PDF, in 26 languages. It runs on your device, so your documents are never uploaded."}</p>
        <DropZone accept="image/*,application/pdf,.pdf" title={busy ? "Opening…" : "Drop pictures or PDFs to read"} hint="JPG · PNG · WebP · PDF" onFiles={(f) => void add(f)} />
        <div className="ocr-start">
          <LangPicker langs={langs} setLangs={(l) => setLangs(l)} />
          <button className="btn btn-secondary btn-sm" onClick={() => void sampleBlob().then((b) => add([new File([b], "sample-receipt.png", { type: "image/png" })]))}>Try a sample receipt</button>
        </div>
        <p className="ocr-tip"><kbd className="kbd">{platform.kind === "desktop" && /Mac/.test(navigator.platform) ? "⌘" : "Ctrl"}</kbd> <kbd className="kbd">V</kbd> pastes a screenshot straight from your clipboard.</p>
        {error && <div className="notice err" role="alert"><div><div style={{ fontWeight: 500 }}>That didn’t work</div><pre>{error}</pre></div></div>}
      </div>
    </div>
  );

  const save = (name: string, mime: string, bytes: Uint8Array) => void platform.saveFile(name, mime, bytes).catch(() => toast("Could not save the file"));
  const stem = stemOf(pages[0]!.name).replace(/ page \d+$/i, "");
  const copyAll = async () => { try { await platform.copyText(all()); toast("Copied"); } catch { toast("Copy was blocked by the browser"); } };
  const pdfAll = async () => {
    setBusy("Building PDF");
    try {
      const withPdf = done.filter((p) => p.pdf); if (!withPdf.length) { toast("Read the pages first"); return; }
      const out = await PDFDocument.create();
      for (const p of withPdf) { const src = await PDFDocument.load(p.pdf!); for (const pg of await out.copyPages(src, src.getPageIndices())) out.addPage(pg); }
      save(`${stem}-searchable.pdf`, "application/pdf", await out.save());
    } catch { toast("Could not build the PDF"); } finally { setBusy(null); }
  };
  const words = countWords(all()), avg = done.length ? done.reduce((n, p) => n + p.conf, 0) / done.length : 0;

  return (
    <div className="st ocr">
      <div className="st-bar ocr-bar">
        <LangPicker langs={langs} setLangs={(l) => { setLangs(l); mark(); }} />
        <label className="ocr-field"><span>Layout</span>
          <select className="select" value={psm} onChange={(e) => { setPsm(e.target.value); mark(); }} title={LAYOUTS.find((l) => l.value === psm)?.hint}>{LAYOUTS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select></label>
        <label className="checkrow" title="Stretches faded or dim pictures so the text stands out"><input type="checkbox" checked={levels} onChange={(e) => { setLevels(e.target.checked); mark(); }} />Boost contrast</label>
        <label className="checkrow" title="Turns the picture pure black and white. Helps with clean scans of printed text; can hurt photos."><input type="checkbox" checked={blackWhite} onChange={(e) => { setBW(e.target.checked); mark(); }} />Black and white</label>
        <span className="ocr-sp" />
        {working
          ? <button className="btn btn-secondary btn-sm" onClick={() => { run.current.cancelled = true; setStatus(null); setPages((ps) => ps.map((p) => (p.state === "queued" || p.state === "running" ? { ...p, state: "idle" } : p))); }}>Stop</button>
          : <button className={`btn btn-sm ${stale || pages.some((p) => p.state !== "done") ? "btn-primary" : "btn-secondary"}`} onClick={() => void readAll()}>{done.length ? "Read again" : "Read text"}</button>}
        <button className="btn btn-ghost btn-sm" onClick={() => { run.current.cancelled = true; for (const p of pages) URL.revokeObjectURL(p.url); setPages([]); setCur(0); setStale(false); setStatus(null); setSeconds(null); }}>Start over</button>
      </div>
      {(working || stale) && <div className="ocr-note" role="status">
        {working ? <><span>{status ? `${status.text}${status.text === "Reading" ? ` page ${Math.max(1, pages.findIndex((p) => p.state === "running") + 1)} of ${pages.length}` : ""}` : "Working"}</span><div className="progress" aria-hidden="true"><i style={{ width: `${Math.round((status?.p ?? 0) * 100)}%` }} /></div></>
          : <span>Settings changed. Press Read again to apply them.</span>}
      </div>}
      {error && <div className="notice err st-err" role="alert"><div><pre>{error}</pre></div><button className="btn btn-ghost btn-sm" onClick={() => setError(null)}>Dismiss</button></div>}
      <div className="ocr-body">
        <aside className="ocr-pages" aria-label="Pages">
          {pages.map((p, i) => (
            <button key={p.id} className="ocr-thumb" aria-current={i === cur} onClick={() => setCur(i)} title={p.name}>
              <img src={p.url} alt="" style={{ transform: `rotate(${p.rot}deg)` }} draggable={false} />
              <span className="ocr-thumb-n"><b>{i + 1}</b><i data-state={p.state} aria-label={p.state} /></span>
            </button>
          ))}
          <label className="ocr-add" title="Add more pictures or PDFs">+<input type="file" hidden multiple accept="image/*,application/pdf,.pdf" onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ""; }} /></label>
        </aside>
        {page && <section className="ocr-view" aria-label="Picture">
          <div className="ocr-vbar">
            <span className="mono-name" title={page.name}>{page.name}</span>
            <span className="ocr-sp" />
            <button className="icon-btn" aria-label="Rotate left" title="Rotate left" onClick={() => { patch(page.id, { rot: (page.rot + 270) % 360, state: page.state === "done" ? "idle" : page.state }); mark(); }}><SIcon name="rotateL" /></button>
            <button className="icon-btn" aria-label="Rotate right" title="Rotate right" onClick={() => { patch(page.id, { rot: (page.rot + 90) % 360, state: page.state === "done" ? "idle" : page.state }); mark(); }}><SIcon name="rotateR" /></button>
            <label className="checkrow"><input type="checkbox" checked={boxes} disabled={page.state !== "done"} onChange={(e) => setBoxes(e.target.checked)} />Show words</label>
            <button className="icon-btn danger" aria-label="Remove this page" title="Remove this page" onClick={() => { URL.revokeObjectURL(page.url); const next = pages.filter((p) => p.id !== page.id); setPages(next); setCur(Math.max(0, Math.min(cur, next.length - 1))); }}><SIcon name="trash" /></button>
          </div>
          <div className="ocr-stage">
            <div className="ocr-img">
              <PreparedView page={page} boxes={boxes && page.state === "done"} />
              {(page.state === "running" || page.state === "queued") && <div className="ocr-scan" aria-hidden="true" />}
            </div>
          </div>
        </section>}
        <section className="ocr-out" aria-label="Text">
          <div className="ocr-vbar">
            <b>Text</b>
            {done.length > 0 && <span className="muted ocr-stat" title="How sure the reader is. Low means: check the words yourself.">{words.toLocaleString()} words · {confidenceLabel(avg)} confidence{seconds ? ` · ${seconds.toFixed(1)}s` : ""}</span>}
            <span className="ocr-sp" />
            <button className="btn btn-secondary btn-sm" disabled={!done.length} onClick={() => void copyAll()}>Copy</button>
            <button className="btn btn-primary btn-sm" disabled={!done.length} onClick={() => save(`${stem}.txt`, "text/plain;charset=utf-8", new TextEncoder().encode(all()))}>Download .txt</button>
            <button className="btn btn-secondary btn-sm" disabled={!done.length || busy === "Building PDF"} title="Your pictures as a PDF whose text can be searched and selected" onClick={() => void pdfAll()}>{busy === "Building PDF" ? "Building…" : "Searchable PDF"}</button>
          </div>
          <div className="ocr-opts">
            <label className="checkrow"><input type="checkbox" checked={joinLines} onChange={(e) => setJoin(e.target.checked)} />Join wrapped lines</label>
            <label className="checkrow"><input type="checkbox" checked={fixHyphens} onChange={(e) => setFix(e.target.checked)} />Fix split words</label>
            {pages.length > 1 && <label className="checkrow"><input type="checkbox" checked={markers} onChange={(e) => setMarkers(e.target.checked)} />Page headings</label>}
          </div>
          {page && (page.state === "done"
            ? <textarea className="ocr-text input" dir={rtl ? "rtl" : "auto"} spellCheck={false} aria-label={`Text of ${page.name}`} value={text(page)} onChange={(e) => patch(page.id, { edited: e.target.value })} placeholder="No text was found on this page." />
            : <div className="ocr-wait">{page.state === "error" ? <div className="notice err"><div><div style={{ fontWeight: 500 }}>This page could not be read</div><pre>{page.error}</pre></div></div>
              : page.state === "idle" ? <p className="muted">Press <b>Read text</b> to read this page.</p>
              : <><div className="skeleton" style={{ height: 14, width: "80%" }} /><div className="skeleton" style={{ height: 14, width: "92%" }} /><div className="skeleton" style={{ height: 14, width: "64%" }} /><p className="muted">{status?.text ?? "Waiting"}…{status?.text === "Loading the language" ? " The first time takes a few seconds." : ""}</p></>}</div>)}
          {page?.state === "done" && !text(page).trim() && <p className="muted ocr-hint">Nothing readable? Try another <b>Layout</b>, turn on <b>Black and white</b>, or check the language.</p>}
          {page?.state === "done" && page.edited !== null && <button className="btn btn-ghost btn-sm ocr-reset" onClick={() => patch(page.id, { edited: null })}>Undo my edits on this page</button>}
        </section>
      </div>
    </div>
  );
}

function mk(name: string, blob: Blob, nw: number, nh: number): Page { return { nw, nh, id: nextId++, name, blob, url: URL.createObjectURL(blob), rot: 0, state: "idle", raw: "", edited: null, conf: 0, words: [], w: 0, h: 0, pdf: null }; }
function friendly(e: unknown) { const m = (e as Error)?.message ?? ""; return /network|fetch|Failed to load|importScripts/i.test(m) ? "The reader could not start. Reload the page and try again." : m || "Something went wrong while reading."; }

/** The picture, rotated the way it will be read, with optional boxes around each word. Low-confidence words are outlined in orange. */
function PreparedView({ page, boxes }: { page: Page; boxes: boolean }) {
  const swap = page.rot % 180 !== 0, w = swap ? page.nh : page.nw, h = swap ? page.nw : page.nh;
  const img: React.CSSProperties = swap
    ? { position: "absolute", top: "50%", left: "50%", width: `${(h / w) * 100}%`, height: `${(w / h) * 100}%`, transform: `translate(-50%,-50%) rotate(${page.rot}deg)` }
    : { width: "100%", height: "100%", transform: page.rot ? `rotate(${page.rot}deg)` : undefined };
  return (
    <div className="ocr-prep" style={{ aspectRatio: `${w} / ${h}` }}>
      <img src={page.url} alt={page.name} style={{ ...img, objectFit: "fill" }} draggable={false} />
      {boxes && page.w > 0 && <svg viewBox={`0 0 ${page.w} ${page.h}`} preserveAspectRatio="none" aria-hidden="true">{page.words.map((x, i) => <rect key={i} x={x.x0} y={x.y0} width={x.x1 - x.x0} height={x.y1 - x.y0} data-low={x.conf < 65}><title>{`${x.text} (${Math.round(x.conf)}%)`}</title></rect>)}</svg>}
    </div>
  );
}

function LangPicker({ langs, setLangs }: { langs: string[]; setLangs: (l: string[]) => void }) {
  const free = OCR_LANGS.filter((l) => !langs.includes(l.code));
  return (
    <div className="ocr-langs" role="group" aria-label="Languages in the picture">
      {langs.map((c) => <span key={c} className="chip">{langByCode(c)?.name}{langs.length > 1 && <button aria-label={`Remove ${langByCode(c)?.name}`} onClick={() => setLangs(langs.filter((x) => x !== c))}>×</button>}</span>)}
      {langs.length < MAX_LANGS && <select className="select ocr-add-lang" aria-label="Add a language" value="" onChange={(e) => e.target.value && setLangs(cleanLangs([...langs, e.target.value]))}>
        <option value="">{langs.length ? "Add language" : "Language"}</option>{free.map((l) => <option key={l.code} value={l.code}>{l.name} · {l.native}</option>)}</select>}
    </div>
  );
}
