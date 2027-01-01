"use client";
import { searchPopular } from "@/lib/popular";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { detectFile, type Detected, type ToolDefinition } from "@flick/core";
import { liteRegistry as registry } from "@flick/tools/src/lite";
import { PixelIcon } from "./pixel";
import { Preview, type PFile } from "./preview";
import { DropZone } from "./dropzone";
import { FileAsk } from "./file-ask";
import { UploadCard, useProgress } from "./dither";
import { useApp } from "./app";
import { CATEGORY_META, QUICK_ACTIONS, categories, counts, getTool, tools, toolIcon } from "@/lib/catalog";
import { FILES_EVENT, readFiles, readWithProgress, setPending, takeDropped } from "@/lib/files";
import { favoritesStore, recentStore } from "@/lib/store";
import { formatBytes } from "@/lib/format";
import { newTools } from "@/lib/new-tools";

const TYPES = ["Image", "PDF", "JSON", "CSV", "Text", "ZIP", "Any file"];
const kindLabel: Record<string, string> = { png: "PNG image", jpeg: "JPEG image", gif: "GIF image", webp: "WebP image", bmp: "BMP image", svg: "SVG", pdf: "PDF", zip: "ZIP archive", json: "JSON", csv: "CSV", text: "Text", audio: "Audio", video: "Video", font: "Font", unknown: "Unknown file type" };

export function ToolList({ ids }: { ids: string[] }) {
  const list = ids.map((i) => getTool(i)).filter(Boolean) as ToolDefinition[];
  return <div className="list">{list.map((t) => <Link key={t.id} href={`/tools/${t.id}/`} className="tool-row"><span className="ico" data-cat={t.category}><PixelIcon name={toolIcon(t)} /></span><div className="grow"><div className="name"><h3>{t.name}</h3></div><p>{t.description}</p></div></Link>)}</div>;
}

export function Home() {
  const router = useRouter();
  const { openPalette, toast } = useApp();
  const [q, setQ] = useState("");
  const [dropped, setDropped] = useState<{ files: File[]; det: Detected; matches: ToolDefinition[]; note?: string } | null>(null);
  const recent = recentStore.use(), favs = favoritesStore.use();
  const found = useMemo(() => searchPopular(tools, q, 6), [q]);

  const [detecting, setDetecting] = useState(false), [readP, setReadP] = useState(0);
  const token = useRef(0);
  /** Reads the dropped file with real progress, detects it, then asks what to do with it. */
  const onFiles = useCallback(async (files: File[]) => {
    const first = files[0]; if (!first) return; setQ(""); const me = ++token.current, t0 = performance.now();
    setDropped({ files, det: detectFile(first.name, first.type, new Uint8Array(0)), matches: [] }); setDetecting(true); setReadP(0);
    let head: Uint8Array;
    try { head = await readWithProgress(first.size > 64_000_000 ? first.slice(0, 5_000_000) as File : first, (p) => { if (me === token.current) setReadP(first.size > 64_000_000 ? 1 : p); }); }
    catch { if (me === token.current) { setDetecting(false); setDropped(null); toast("That file couldn’t be read."); } return; }
    const wait = 900 - (performance.now() - t0); if (wait > 0) await new Promise((r) => setTimeout(r, wait));   // small files read instantly; keep the reveal visible
    if (me !== token.current) return;
    const det = detectFile(first.name, first.type, head.subarray(0, 5_000_000));
    let matches = registry.forFile(det);
    if (files.length > 1) matches = matches.filter((t) => (t.accepts.max ?? 1) > 1);
    setDetecting(false);
    setDropped({ files, det, matches, note: det.mismatch ? `The name says one thing but the contents look like ${kindLabel[det.kind] ?? det.kind}. Showing tools for the contents.` : undefined });
  }, [toast]);
  useEffect(() => {
    const early = takeDropped(); if (early.length) void onFiles(early);
    const h = (e: Event) => void onFiles((e as CustomEvent<File[]>).detail);
    window.addEventListener(FILES_EVENT, h); return () => window.removeEventListener(FILES_EVENT, h);
  }, [onFiles]);
  const prog = useProgress(detecting, readP, 500);
  async function pick(t: ToolDefinition) {
    try { const { files } = await readFiles(dropped!.files); setPending(files); router.push(`/tools/${t.id}/`); } catch { toast("That file couldn’t be read."); }
  }

  const first = dropped?.files[0];
  const [pf, setPf] = useState<PFile | null>(null);
  useEffect(() => {
    let dead = false;
    if (!first || first.size > 40_000_000) { setPf(null); return; }
    void first.arrayBuffer().then((b) => { if (!dead) setPf({ name: first.name, type: first.type, bytes: new Uint8Array(b) }); });
    return () => { dead = true; };
  }, [first]);

  const srcBlob = useMemo(() => (pf && /^image\/(png|jpeg|gif|webp|bmp|svg\+xml|avif)$/.test(pf.type ?? "") ? new Blob([pf.bytes as BlobPart], { type: pf.type }) : null), [pf]);
  return (
    <div className="page home" data-file={dropped ? "true" : undefined}>
      <header className="home-head">
        <span className="pill-badge"><i />runs on this device</span>
        <h1 className="page-title">What are we doing today?</h1>
        <p className="muted">{tools.length} tools for images, PDFs, code and text. Drop a file and pick a move, or search.</p>
      </header>

      <section className="finder" aria-label="Find a tool or drop a file">
        {dropped ? (
          <div className="drop-result" aria-live="polite">
            <div className="drop-head">
              <UploadCard name={dropped.files.length === 1 ? dropped.files[0]!.name : `${dropped.files.length} files`} size={dropped.files.reduce((s, f) => s + f.size, 0)} source={srcBlob} progress={detecting ? prog : 1} done={!detecting} doneLabel={kindLabel[dropped.det.kind] ?? "Ready"} onDismiss={() => { setDropped(null); setPf(null); }} />
              {dropped.note && <div className="notice"><PixelIcon name="alert" /><span>{dropped.note}</span></div>}
            </div>
            {detecting || dropped.matches.length ? <FileAsk key={token.current} matches={dropped.matches} det={dropped.det} many={dropped.files.length > 1} reading={detecting} onPick={(t) => void pick(t)} />
              : <div className="empty"><h3>No tool for this one yet</h3><p>We can’t do anything useful with {kindLabel[dropped.det.kind]?.toLowerCase()} files. Try “File Inspector” to see what it contains.</p><Link className="btn btn-secondary" href="/tools/file-inspector/" onClick={(e) => { const t = getTool("file-inspector"); if (t) { e.preventDefault(); void pick(t); } }}>Open File Inspector</Link></div>}
          </div>
        ) : q.trim() ? null : (
          <DropZone onFiles={(f) => void onFiles(f)} title="Drop to upload" overTitle="Release to upload" hint="JPG, PNG, PDF, JSON, CSV and more">
            <div className="typebar" aria-hidden="true">{TYPES.map((t) => <span className="chip" key={t}>{t}</span>)}</div>
          </DropZone>
        )}
        {!dropped && <label className="finder-input">
          <PixelIcon name="search" size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tools" aria-label="Search tools" autoComplete="off"
            onKeyDown={(e) => { if (e.key === "Enter" && found[0]) router.push(`/tools/${found[0].id}/`); }} />
          <button type="button" className="kbd" onClick={openPalette} aria-label="Open command palette">⌘K</button>
        </label>}
        {!dropped && q.trim() && (
          <div className="matches">
            {found.length === 0 && <p className="muted" style={{ padding: "var(--s-3)" }}>Nothing matches “{q}”. Try “pdf”, “json” or “compress”.</p>}
            {found.map((t) => <Link key={t.id} href={`/tools/${t.id}/`} className="tool-row"><span className="ico" data-cat={t.category}><PixelIcon name={toolIcon(t)} /></span><div className="grow"><h3>{t.name}</h3><p>{t.description}</p></div></Link>)}
          </div>
        )}
      </section>

      {/* A file is waiting for an answer: nothing below may compete with the question, and these links would not carry the file. */}
      {!dropped && <>
      {(recent.length > 0 || favs.length > 0) && (
        <section className="home-sec">
          {recent.length > 0 && <><h2 className="section-label">Recent</h2><ToolList ids={recent.slice(0, 4)} />{recent.length > 4 && <Link href="/recent/" className="faint" style={{ display: "inline-block", marginTop: "var(--s-3)", fontSize: "var(--t-sm)" }}>See all recent tools</Link>}</>}
          {favs.length > 0 && <><h2 className="section-label" style={{ marginTop: "var(--s-5)" }}>Favorites</h2><ToolList ids={favs.slice(0, 4)} /></>}
        </section>
      )}

      <section className="home-sec" aria-label="Quick actions">
        <h2 className="section-label">Quick actions</h2>
        <div className="quick">{QUICK_ACTIONS.map((id) => getTool(id)).filter(Boolean).map((t) => <Link key={t!.id} href={`/tools/${t!.id}/`}><span className="ico" data-cat={t!.category}><PixelIcon name={toolIcon(t!)} size={14} /></span>{t!.name}</Link>)}</div>
      </section>

      <section className="home-sec" aria-label="New tools">
        <h2 className="section-label">New</h2>
        <ToolList ids={newTools(tools, 5).map((t) => t.id)} />
        <Link href="/tools/" className="faint" style={{ display: "inline-block", marginTop: "var(--s-3)", fontSize: "var(--t-sm)" }}>See all tools</Link>
      </section>

      <section className="home-sec" aria-label="Categories">
        <h2 className="section-label">Categories</h2>
        <div className="cat-grid">
          {categories.map((c) => (
            <Link key={c} href={`/c/${c}/`} className="cat-card"><span className="ico" data-cat={c}><PixelIcon name={CATEGORY_META[c].icon} /></span><h3>{CATEGORY_META[c].name}</h3><span className="count">{counts[c] ? `${counts[c]} tools` : "Soon"}</span></Link>
          ))}
        </div>
      </section>

      </>}

      <section className="trust" aria-label="Why it is private">
        <div><b>On this device</b><span>Files are processed here and never uploaded.</span></div>
        <div><b>No account</b><span>Open it and start. Nothing to sign in to.</span></div>
        <div><b>{tools.length} tools</b><span>Images, PDFs, data, code and text.</span></div>
      </section>
    </div>
  );
}
