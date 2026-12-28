"use client";
/** Reusable previews: file thumbnails for inputs, and a result viewer (before/after, PDF pages, code, CSV table, swatches, fingerprint) for outputs. */
import { useEffect, useMemo, useRef, useState } from "react";
import { PixelIcon } from "./pixel";
import { runTool } from "@/lib/runner";
import { formatBytes } from "@/lib/format";
import { platform } from "@/lib/platform";

export interface PFile { name: string; type?: string; mime?: string; bytes: Uint8Array; blob?: Blob }
export type Kind = "image" | "pdf" | "audio" | "video" | "text" | "other";

const mimeOf = (f: PFile) => f.mime ?? f.type ?? "";
export function kindOf(f: PFile): Kind {
  const m = mimeOf(f), n = f.name;
  if (m.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(n)) return "image";
  if (m.startsWith("audio/") || /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/i.test(n)) return "audio";
  if (m.startsWith("video/") || /\.(mp4|webm|mov|mkv|m4v)$/i.test(n)) return "video";
  if (m === "application/pdf" || /\.pdf$/i.test(n)) return "pdf";
  if (m.startsWith("text/") || /json|csv|xml|yaml/.test(m) || /\.(txt|md|json|csv|tsv|ya?ml|xml|html|css|js|ts|log)$/i.test(n)) return "text";
  return "other";
}
const extOf = (n: string) => (n.includes(".") ? n.split(".").pop()! : "file").slice(0, 4).toUpperCase();

export function useObjectUrl(f: PFile | null | undefined) {
  const [url, set] = useState<string | null>(null);
  useEffect(() => {
    if (!f) { set(null); return; }
    const u = URL.createObjectURL(f.blob ?? new Blob([f.bytes as BlobPart], { type: mimeOf(f) || undefined }));
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [f]);
  return url;
}

/** At most three PDF previews render at once: each one is its own worker. */
let rendering = 0;
const queue: (() => void)[] = [];

/** Renders the first pages of a PDF through the same worker-run tool the app already ships. */
export function usePdfPages(f: PFile | null | undefined, pages = 3, scale = 0.6) {
  const [state, set] = useState<{ urls: string[]; error?: boolean; busy: boolean }>({ urls: [], busy: !!f }), shown = useRef<string[]>([]);
  useEffect(() => {
    if (!f) return;
    let dead = false;
    set((o) => ({ urls: o.urls, busy: true }));   // the old pages stay until the new ones are drawn, so a live preview does not blink
    let r: ReturnType<typeof runTool> | null = null;
    const start = () => {
      rendering++;
      r = runTool("pdf-to-images", { files: [{ name: f.name, type: "application/pdf", size: f.blob?.size ?? f.bytes.length, bytes: f.bytes, blob: f.blob }] }, { format: "image/jpeg", scale, pages: "", first: pages });
      void r.promise.then((o) => {
        if (dead) return;
        const made = (o.files ?? []).map((x) => URL.createObjectURL(new Blob([x.bytes as BlobPart], { type: x.mime })));
        shown.current.forEach((u) => URL.revokeObjectURL(u)); shown.current = made; set({ urls: made, busy: false });
      }).catch(() => { if (!dead) set({ urls: [], busy: false, error: true }); }).finally(() => { rendering--; queue.shift()?.(); });
    };
    if (rendering < 3) start(); else queue.push(start);
    return () => { dead = true; const q = queue.indexOf(start); if (q >= 0) queue.splice(q, 1); r?.cancel(); };
  }, [f, pages, scale]);
  useEffect(() => () => shown.current.forEach((u) => URL.revokeObjectURL(u)), []);
  return state;
}

const decode = (b: Uint8Array, max = 100_000) => new TextDecoder().decode(b.slice(0, max));

/** Small square thumbnail: image, first PDF page, text excerpt, or a type badge. */
export function Thumb({ file, size = 40 }: { file: PFile; size?: number }) {
  const kind = file.bytes.length ? kindOf(file) : "other"; // big files stay on disk and have no bytes here
  const url = useObjectUrl(kind === "image" ? file : null);
  const pdf = usePdfPages(kind === "pdf" ? file : null, 1, 0.35);
  const text = useMemo(() => (kind === "text" ? decode(file.bytes, 400).split("\n").slice(0, 5).join("\n") : ""), [file, kind]);
  const src = kind === "image" ? url : pdf.urls[0];
  return (
    <span className="pv-thumb" style={{ width: size, height: size }} data-kind={kind} aria-hidden="true">
      {src ? <img src={src} alt="" /> : kind === "text" ? <i className="pv-mini">{text}</i> : <b>{extOf(file.name)}</b>}
    </span>
  );
}

/** Larger card for one input file: preview plus name, type and size. */
export function Preview({ file, label }: { file: PFile; label?: string }) {
  const kind = kindOf(file);
  const url = useObjectUrl(kind === "image" ? file : null);
  const pdf = usePdfPages(kind === "pdf" ? file : null, 1, 0.7);
  const [dim, setDim] = useState("");
  const text = useMemo(() => (kind === "text" ? decode(file.bytes, 1200).split("\n").slice(0, 8).join("\n") : ""), [file, kind]);
  const src = kind === "image" ? url : pdf.urls[0];
  return (
    <figure className="pv-card">
      <div className="pv-stage" data-kind={kind}>
        {src ? <img src={src} alt={`Preview of ${file.name}`} onLoad={(e) => setDim(kind === "image" ? `${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight}` : "")} />
          : kind === "text" ? <pre className="pv-excerpt">{text}</pre>
          : kind === "pdf" && pdf.busy ? <span className="skeleton pv-skel" />
          : <b className="pv-badge">{extOf(file.name)}</b>}
      </div>
      <figcaption><span className="nm" title={file.name}>{label ?? file.name}</span><span className="faint num">{[formatBytes(file.bytes.length), dim].filter(Boolean).join(" · ")}</span></figcaption>
    </figure>
  );
}

/** Before/after slider for two images. Native range input drives it, so it works with keyboard and touch. */
export function Compare({ before, after, beforeLabel = "Original", afterLabel = "Result" }: { before: string; after: string; beforeLabel?: string; afterLabel?: string }) {
  const [x, setX] = useState(50);
  return (
    <div className="pv-compare" style={{ ["--x" as string]: `${x}%` }}>
      <img src={after} alt={afterLabel} />
      <img className="pv-before" src={before} alt={beforeLabel} />
      <span className="pv-tag l">{beforeLabel}</span><span className="pv-tag r">{afterLabel}</span>
      <span className="pv-handle" aria-hidden="true"><i /></span>
      <input type="range" min={0} max={100} value={x} onChange={(e) => setX(Number(e.target.value))} aria-label={`Compare ${beforeLabel.toLowerCase()} and ${afterLabel.toLowerCase()}`} />
    </div>
  );
}

export function Delta({ before, after }: { before: number; after: number }) {
  const pct = before ? Math.round(((after - before) / before) * 100) : 0;
  return <span className="pv-delta num" data-dir={pct < 0 ? "down" : pct > 0 ? "up" : "same"}>{formatBytes(before)} <PixelIcon name="chevron" size={16} /> {formatBytes(after)}<b>{pct === 0 ? "same size" : `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`}</b></span>;
}

const SHOWN = 200_000;
/** Text output with Copy, and Download when the tool made no file. Very long output is cut on screen only. */
export function CodePanel({ text, label = "Output", download, diff }: { text: string; label?: string; download?: string; diff?: boolean }) {
  const [copied, setCopied] = useState<"" | "Copied" | "Copy failed">("");
  const lines = useMemo(() => text.split("\n").length, [text]);
  const shown = text.length > SHOWN ? text.slice(0, SHOWN) : text;
  const copy = async () => { try { await platform.copyText(text); setCopied("Copied"); } catch { setCopied("Copy failed"); } setTimeout(() => setCopied(""), 1400); };
  return (
    <div className="pv-code">
      <div className="pv-code-bar"><span className="faint num">{label} · {lines} {lines === 1 ? "line" : "lines"} · {text.length.toLocaleString()} chars</span>
        <span className="row-flex">
          {download && <button className="btn btn-ghost btn-sm" onClick={() => void platform.saveFile(download, "text/plain", new TextEncoder().encode(text))}><PixelIcon name="download" size={16} />Download</button>}
          <button className="btn btn-ghost btn-sm" onClick={copy}><PixelIcon name="copy" size={16} /><span aria-live="polite">{copied || "Copy"}</span></button>
        </span></div>
      <pre tabIndex={0}>{diff ? shown.split("\n").map((l, i) => <span key={i} className="pv-dl" data-k={l.startsWith("+ ") ? "add" : l.startsWith("- ") ? "del" : ""}>{l}{"\n"}</span>) : shown}</pre>
      {shown !== text && <div className="pv-code-bar"><span className="faint">Showing the first {SHOWN.toLocaleString()} characters. Copy {download ? "or download " : ""}for all of it.</span></div>}
    </div>
  );
}

function parseCsv(t: string, max = 12) {
  // Whichever separator the first line uses most, so tab, semicolon and pipe tables read as tables too.
  const first = t.slice(0, 4000).split("\n")[0]!.replace(/"[^"]*"/g, ""), sep = [",", "\t", ";", "|"].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < t.length && rows.length <= max; i++) {
    const c = t[i]!;
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; } else cell += c;
  }
  if (rows.length <= max && (cell || row.length)) { row.push(cell); rows.push(row); }
  return rows;
}
export function CsvTable({ text }: { text: string }) {
  const rows = useMemo(() => parseCsv(text), [text]);
  if (!rows.length) return null;
  // A look, not the file: a row can hold thousands of cells, and drawing them all freezes the page.
  const [all, ...body] = rows, head = all!.slice(0, 40).map((h) => h.slice(0, 200)), more = all!.length - head.length;
  return (
    <div className="pv-table" tabIndex={0} role="region" aria-label="Table preview">
      <table><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}{more > 0 && <th>and {more.toLocaleString("en-US")} more columns</th>}</tr></thead><tbody>{body.slice(0, 11).map((r, i) => <tr key={i}>{head.map((_, j) => <td key={j}>{(r[j] ?? "").slice(0, 200)}</td>)}</tr>)}</tbody></table>
    </div>
  );
}

/** 8x8 mirrored pixel grid derived from a hash: a real visual for "did this change?" at a glance. */
export function Fingerprint({ hex }: { hex: string }) {
  const bits = hex.replace(/[^0-9a-f]/gi, "").slice(0, 32).padEnd(32, "0");
  const cells: boolean[] = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const sx = x < 4 ? x : 7 - x; cells.push((parseInt(bits[(y * 4 + sx) % 32]!, 16) & (1 << ((y + sx) % 4))) !== 0); }
  return <svg className="pv-fp" viewBox="0 0 8 8" width="64" height="64" role="img" aria-label="Fingerprint of this hash">{cells.map((on, i) => on && <rect key={i} x={i % 8} y={Math.floor(i / 8)} width="1" height="1" rx="0.2" />)}</svg>;
}

const COLOR_RE = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b|(?:rgba?|hsla?)\([^)]+\)/gi;
export function Swatches({ colors }: { colors: string[] }) {
  const [copied, setCopied] = useState("");
  const copy = async (c: string) => { try { await platform.copyText(c); setCopied(c); setTimeout(() => setCopied(""), 1400); } catch { /* clipboard blocked: the value stays on screen */ } };
  return <div className="pv-swatches">{colors.map((c, i) => <button key={`${c}-${i}`} className="pv-sw" onClick={() => void copy(c)} title={`Copy ${c}`}><i style={{ background: c }} /><span className="mono" aria-live="polite">{copied === c ? "Copied" : c}</span></button>)}</div>;
}

export function PdfPages({ file, pages = 4 }: { file: PFile; pages?: number }) {
  const { urls, busy, error } = usePdfPages(file, pages, 0.5);
  return (
    <div className="pv-pages" tabIndex={0} role="group" aria-label={`Pages of ${file.name}`}>
      {busy && !urls.length && Array.from({ length: 2 }, (_, i) => <span key={i} className="skeleton pv-page" />)}
      {urls.map((u, i) => <img key={u} className="pv-page" src={u} alt={`${file.name}, page ${i + 1}`} style={{ animationDelay: `${i * 60}ms` }} />)}
      {error && <span className="faint">No preview: this PDF is locked or cannot be drawn here.</span>}
    </div>
  );
}

/** Everything visual about a tool result. Pass the inputs so image results can be compared with the original. */
export function ResultPreview({ toolId, out, inputs = [] }: { toolId: string; out: { text?: string; files?: { name: string; mime: string; bytes: Uint8Array }[]; meta?: Record<string, string | number> }; inputs?: PFile[] }) {
  const files = out.files ?? [];
  const imgs = files.filter((f) => kindOf(f) === "image"), pdfs = files.filter((f) => kindOf(f) === "pdf");
  const srcImg = inputs.find((f) => f.bytes.length > 0 && kindOf(f) === "image");
  const srcPdf = inputs.find((f) => f.bytes.length > 0 && kindOf(f) === "pdf");
  const first = imgs[0], beforeUrl = useObjectUrl(srcImg), afterUrl = useObjectUrl(first);
  const swatches = typeof out.meta?.swatches === "string" ? out.meta.swatches.split(",") : [];
  const colors = useMemo(() => (toolId === "color-converter" && out.text ? [...new Set(out.text.match(COLOR_RE) ?? [])].slice(0, 6) : []), [toolId, out.text]);
  const [view, setView] = useState<"table" | "raw">("table");
  const isCsv = toolId === "json-to-csv";
  const hash = (toolId === "hash-generator" || toolId === "file-checksum") && out.text ? out.text.match(/\b[0-9a-f]{32,128}\b/i)?.[0] : undefined;
  const diff = toolId === "text-diff" && out.text;
  return (
    <div className="pv-result">
      {first && afterUrl && (
        <div className="pv-image-result">
          {beforeUrl && srcImg && imgs.length === 1 ? <Compare before={beforeUrl} after={afterUrl} /> : <div className="pv-grid">{imgs.slice(0, 12).map((f, i) => <ImgTile key={`${f.name}-${i}`} f={f} />)}</div>}
          {srcImg && imgs.length === 1 && <div className="row-flex gap-3 wrap"><Delta before={srcImg.bytes.length} after={first.bytes.length} /></div>}
        </div>
      )}
      {imgs.length === 1 && !srcImg && afterUrl && <div className="pv-single"><img src={afterUrl} alt={first!.name} /></div>}
      {pdfs.length > 0 && <div className="stack gap-3">{pdfs.slice(0, 3).map((f, i) => <div key={`${f.name}-${i}`} className="stack gap-2"><div className="faint num" style={{ fontSize: "var(--t-xs)" }}>{f.name}</div><PdfPages file={f} /></div>)}</div>}
      {pdfs.length === 0 && imgs.length === 0 && srcPdf && out.text && <PdfPages file={srcPdf} pages={3} />}
      {(swatches.length > 0 || colors.length > 0) && <Swatches colors={swatches.length ? swatches : colors} />}
      {hash && <div className="row-flex gap-4 wrap"><Fingerprint hex={hash} /><span className="faint" style={{ fontSize: "var(--t-xs)", maxWidth: "30ch" }}>A picture made from the hash. Same file, same picture; any change gives a different one.</span></div>}
      {out.text && isCsv && (<div className="stack gap-2"><div className="seg" role="group" aria-label="View"><button aria-pressed={view === "table"} onClick={() => setView("table")}>Table</button><button aria-pressed={view === "raw"} onClick={() => setView("raw")}>CSV</button></div>{view === "table" ? <CsvTable text={out.text} /> : <CodePanel text={out.text} download={files.length ? undefined : `${toolId}.csv`} />}</div>)}
      {out.text && !isCsv && <CodePanel text={out.text} download={files.length ? undefined : `${toolId}.txt`} diff={!!diff} />}
    </div>
  );
}
function ImgTile({ f }: { f: { name: string; mime: string; bytes: Uint8Array } }) {
  const u = useObjectUrl(f);
  return <figure className="pv-tile">{u && <img src={u} alt={f.name} />}<figcaption className="num">{formatBytes(f.bytes.length)}</figcaption></figure>;
}
