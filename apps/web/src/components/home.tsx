"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { detectFile, searchTools, type Detected, type ToolDefinition } from "@gizmobit/core";
import { registry } from "@gizmobit/tools";
import { PixelIcon } from "./pixel";
import { Preview, type PFile } from "./preview";
import { DropZone } from "./dropzone";
import { useApp } from "./app";
import { useActions } from "./actions-host";
import { CATEGORY_META, QUICK_ACTIONS, categories, counts, getTool, tools, toolIcon } from "@/lib/catalog";
import { readFiles, setPending } from "@/lib/files";
import { favoritesStore, recentStore } from "@/lib/store";
import { formatBytes } from "@/lib/format";

const TYPES = ["Image", "PDF", "JSON", "CSV", "Text", "ZIP", "Any file"];
const kindLabel: Record<string, string> = { png: "PNG image", jpeg: "JPEG image", gif: "GIF image", webp: "WebP image", bmp: "BMP image", svg: "SVG", pdf: "PDF", zip: "ZIP archive", json: "JSON", csv: "CSV", text: "Text", audio: "Audio", video: "Video", font: "Font", unknown: "Unknown file type" };

export function ToolList({ ids }: { ids: string[] }) {
  const list = ids.map((i) => getTool(i)).filter(Boolean) as ToolDefinition[];
  return <div className="list">{list.map((t) => <Link key={t.id} href={`/tools/${t.id}/`} className="tool-row"><span className="ico"><PixelIcon name={toolIcon(t)} /></span><div className="grow"><div className="name"><h3>{t.name}</h3></div><p>{t.description}</p></div></Link>)}</div>;
}

export function Home() {
  const router = useRouter();
  const { openPalette } = useApp();
  const { offer } = useActions();
  const [q, setQ] = useState("");
  const [dropped, setDropped] = useState<{ files: File[]; det: Detected; matches: ToolDefinition[]; note?: string } | null>(null);
  const recent = recentStore.use(), favs = favoritesStore.use();
  const found = useMemo(() => searchTools(tools, q, 6), [q]);

  async function onFiles(files: File[]) {
    const first = files[0]!;
    const head = new Uint8Array(await first.slice(0, 5_000_000).arrayBuffer());
    const det = detectFile(first.name, first.type, head);
    let matches = registry.forFile(det);
    if (files.length > 1) matches = matches.filter((t) => (t.accepts.max ?? 1) > 1);
    setDropped({ files, det, matches, note: det.mismatch ? `The name says one thing but the contents look like ${kindLabel[det.kind] ?? det.kind}. Showing tools for the contents.` : undefined });
  }
  async function pick(t: ToolDefinition) {
    const { files } = await readFiles(dropped!.files);
    setPending(files); router.push(`/tools/${t.id}/`);
  }

  const first = dropped?.files[0];
  const [pf, setPf] = useState<PFile | null>(null);
  useEffect(() => {
    let dead = false;
    if (!first || first.size > 40_000_000) { setPf(null); return; }
    void first.arrayBuffer().then((b) => { if (!dead) setPf({ name: first.name, type: first.type, bytes: new Uint8Array(b) }); });
    return () => { dead = true; };
  }, [first]);

  return (
    <div className="page home">
      <header className="home-head">
        <h1 className="page-title">What are we doing today?</h1>
        <p className="muted">{tools.length} tools for images, PDFs, code and text. Everything runs on this device.</p>
      </header>

      <section className="finder" aria-label="Find a tool or drop a file">
        <label className="finder-input">
          <PixelIcon name="search" size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tools" aria-label="Search tools" autoComplete="off"
            onKeyDown={(e) => { if (e.key === "Enter" && found[0]) router.push(`/tools/${found[0].id}/`); }} />
          <button type="button" className="kbd" onClick={openPalette} aria-label="Open command palette">⌘K</button>
        </label>
        {q.trim() ? (
          <div className="matches">
            {found.length === 0 && <p className="muted" style={{ padding: "var(--s-3)" }}>Nothing matches “{q}”. Try “pdf”, “json” or “compress”.</p>}
            {found.map((t) => <Link key={t.id} href={`/tools/${t.id}/`} className="tool-row"><span className="ico"><PixelIcon name={toolIcon(t)} /></span><div className="grow"><h3>{t.name}</h3><p>{t.description}</p></div></Link>)}
          </div>
        ) : dropped ? (
          <div className="drop-result" aria-live="polite">
            <div className="drop-head">
              {pf ? <Preview file={pf} /> : <div className="pv-card"><div className="pv-stage"><span className="skeleton pv-skel" /></div></div>}
              <div className="stack gap-2 grow">
                <div className="row-flex between gap-3 wrap"><div><div style={{ fontWeight: 600 }}>{dropped.files.length === 1 ? dropped.files[0]!.name : `${dropped.files.length} files`}</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>{kindLabel[dropped.det.kind]} · {formatBytes(dropped.files.reduce((s, f) => s + f.size, 0))}</div></div><button className="btn btn-ghost btn-sm" onClick={() => { setDropped(null); setPf(null); }}>Start over</button></div>
                {dropped.note && <div className="notice"><PixelIcon name="alert" /><span>{dropped.note}</span></div>}
              </div>
            </div>
            <div className="section-label">What you can do</div>
            {dropped.matches.length ? <div className="matches">{dropped.matches.map((t, i) => <button key={t.id} className="tool-row chip-in" style={{ animationDelay: `${i * 30}ms`, textAlign: "left" }} onClick={() => pick(t)}><span className="ico"><PixelIcon name={toolIcon(t)} /></span><div className="grow"><h3>{t.name}</h3><p>{t.description}</p></div><PixelIcon name="chevron" size={20} /></button>)}</div>
              : <div className="empty"><h3>No tool for this one yet</h3><p>We can’t do anything useful with {kindLabel[dropped.det.kind]?.toLowerCase()} files. Try “File Inspector” to see what it contains.</p><Link className="btn btn-secondary" href="/tools/file-inspector/" onClick={async () => { setPending((await readFiles(dropped.files)).files); }}>Open File Inspector</Link></div>}
          </div>
        ) : (
          <DropZone onFiles={(f) => offer(f)} title="Drop a file" overTitle="Drop to see what you can do" hint="Drag a file anywhere on this window and a wheel of moves opens. Or choose one to see what it can become.">
            <div className="typebar">{TYPES.map((t) => <span className="chip" key={t}>{t}</span>)}</div>
          </DropZone>
        )}
      </section>

      <section className="home-sec" aria-label="Quick actions">
        <h2 className="section-label">Quick actions</h2>
        <div className="quick">{QUICK_ACTIONS.map((id) => getTool(id)).filter(Boolean).map((t) => <Link key={t!.id} href={`/tools/${t!.id}/`}><PixelIcon name={toolIcon(t!)} size={20} />{t!.name}</Link>)}</div>
      </section>

      {(recent.length > 0 || favs.length > 0) && (
        <section className="home-sec">
          {recent.length > 0 && <><h2 className="section-label">Recent</h2><ToolList ids={recent.slice(0, 4)} /></>}
          {favs.length > 0 && <><h2 className="section-label" style={{ marginTop: "var(--s-4)" }}>Favorites</h2><ToolList ids={favs.slice(0, 4)} /></>}
        </section>
      )}

      <section className="home-sec" aria-label="Categories">
        <h2 className="section-label">Categories</h2>
        <div className="list">
          {categories.map((c) => (
            <Link key={c} href={`/c/${c}/`} className="tool-row"><span className="ico"><PixelIcon name={CATEGORY_META[c].icon} /></span><div className="grow"><h3>{CATEGORY_META[c].name}</h3><p>{CATEGORY_META[c].blurb}</p></div><span className="count">{counts[c] ? `${counts[c]} tools` : "Soon"}</span></Link>
          ))}
        </div>
      </section>
    </div>
  );
}
