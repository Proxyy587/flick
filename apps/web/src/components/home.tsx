"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { detectFile, searchTools, type Detected, type ToolDefinition } from "@gizmobit/core";
import { registry } from "@gizmobit/tools";
import { PixelIcon, Sprite, Dither, type SpriteState } from "./pixel";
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
  const [q, setQ] = useState(""), [state, setState] = useState<SpriteState>("idle");
  const [dropped, setDropped] = useState<{ files: File[]; det: Detected; matches: ToolDefinition[]; note?: string } | null>(null);
  const recent = recentStore.use(), favs = favoritesStore.use();
  const found = useMemo(() => searchTools(tools, q, 6), [q]);

  async function onFiles(files: File[]) {
    const first = files[0]!;
    const head = new Uint8Array(await first.slice(0, 5_000_000).arrayBuffer());
    const det = detectFile(first.name, first.type, head);
    let matches = registry.forFile(det);
    if (files.length > 1) matches = matches.filter((t) => (t.accepts.max ?? 1) > 1);
    setState(matches.length ? "happy" : "error");
    setDropped({ files, det, matches, note: det.mismatch ? `The name says one thing but the contents look like ${kindLabel[det.kind] ?? det.kind}. Showing tools for the contents.` : undefined });
  }
  async function pick(t: ToolDefinition) {
    const { files } = await readFiles(dropped!.files);
    setPending(files); router.push(`/tools/${t.id}/`);
  }

  return (
    <div className="page">
      <section className="hero">
        <div>
          <h1>Drop a file.<br />Get it done.</h1>
          <p>{tools.length} working tools for images, PDFs, code and text. Free, no sign-up, and your files stay on this device.</p>
        </div>
        <div className="mascot-wrap"><Sprite size={112} state={state} /></div>
      </section>

      <section className="finder" aria-label="Find a tool or drop a file">
        <label className="finder-input">
          <PixelIcon name="search" size={24} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="What do you need to do?" aria-label="Search tools" autoComplete="off"
            onKeyDown={(e) => { if (e.key === "Enter" && found[0]) router.push(`/tools/${found[0].id}/`); }} />
          <button type="button" className="kbd" onClick={openPalette} aria-label="Open command palette" style={{ cursor: "pointer" }}>⌘K</button>
        </label>
        {q.trim() ? (
          <div className="matches" style={{ padding: "0 var(--s-2) var(--s-2)" }}>
            {found.length === 0 && <p className="muted" style={{ padding: "var(--s-3)" }}>Nothing matches “{q}”. Try “pdf”, “json” or “compress”.</p>}
            {found.map((t) => <Link key={t.id} href={`/tools/${t.id}/`} className="tool-row" style={{ margin: 0 }}><span className="ico"><PixelIcon name={toolIcon(t)} /></span><div className="grow"><h3>{t.name}</h3><p>{t.description}</p></div></Link>)}
          </div>
        ) : dropped ? (
          <div className="stack gap-3" style={{ padding: "var(--s-3) var(--s-3) var(--s-4)" }} aria-live="polite">
            <div className="row-flex between gap-3 wrap"><div><div style={{ fontWeight: 600 }}>{dropped.files.length === 1 ? dropped.files[0]!.name : `${dropped.files.length} files`}</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>{kindLabel[dropped.det.kind]} · {formatBytes(dropped.files.reduce((s, f) => s + f.size, 0))}</div></div><button className="btn btn-ghost btn-sm" onClick={() => { setDropped(null); setState("idle"); }}>Start over</button></div>
            {dropped.note && <div className="notice"><PixelIcon name="alert" /><span>{dropped.note}</span></div>}
            {dropped.matches.length ? <div className="matches">{dropped.matches.map((t) => <button key={t.id} className="tool-row" style={{ margin: 0, textAlign: "left" }} onClick={() => pick(t)}><span className="ico"><PixelIcon name={toolIcon(t)} /></span><div className="grow"><h3>{t.name}</h3><p>{t.description}</p></div><PixelIcon name="chevron" size={24} /></button>)}</div>
              : <div className="empty" style={{ padding: "var(--s-5)" }}><h3>No tool for this one yet</h3><p>We can’t do anything useful with {kindLabel[dropped.det.kind]?.toLowerCase()} files. Try “File Inspector” to see what it contains.</p><Link className="btn btn-secondary" href="/tools/file-inspector/" onClick={async () => { setPending((await readFiles(dropped.files)).files); }}>Open File Inspector</Link></div>}
          </div>
        ) : (
          <DropZone onFiles={(f) => offer(f)} hint="A wheel of moves for that file opens. You can also drag a file anywhere on this page.">
            <div className="typebar">{TYPES.map((t) => <span className="chip" key={t}>{t}</span>)}</div>
          </DropZone>
        )}
      </section>

      <section className="stack gap-3" style={{ marginTop: "var(--s-6)" }} aria-label="Quick actions">
        <h2 className="section-title">Quick actions</h2>
        <div className="quick">{QUICK_ACTIONS.map((id) => getTool(id)).filter(Boolean).map((t) => <Link key={t!.id} href={`/tools/${t!.id}/`}><PixelIcon name={toolIcon(t!)} size={24} />{t!.name}</Link>)}</div>
      </section>

      {(recent.length > 0 || favs.length > 0) && (
        <section className="stack gap-3" style={{ marginTop: "var(--s-7)" }}>
          {recent.length > 0 && <><h2 className="section-title">Recent</h2><ToolList ids={recent.slice(0, 4)} /></>}
          {favs.length > 0 && <><h2 className="section-title" style={{ marginTop: "var(--s-4)" }}>Favorites</h2><ToolList ids={favs.slice(0, 4)} /></>}
        </section>
      )}

      <section className="stack gap-3" style={{ marginTop: "var(--s-7)" }} aria-label="Categories">
        <h2 className="section-title">Browse by category</h2>
        <div className="list">
          {categories.map((c) => (
            <Link key={c} href={`/c/${c}/`} className="tool-row"><span className="ico"><PixelIcon name={CATEGORY_META[c].icon} /></span><div className="grow"><h3>{CATEGORY_META[c].name}</h3><p>{CATEGORY_META[c].blurb}</p></div><span className="count">{counts[c] ? `${counts[c]} tools` : "Soon"}</span></Link>
          ))}
        </div>
      </section>

      <div style={{ margin: "var(--s-7) calc(var(--s-5) * -1) 0" }}><Dither /></div>
      <section className="card stack gap-3" style={{ borderRadius: 0, margin: "0 calc(var(--s-5) * -1)", padding: "var(--s-6) var(--s-5)", background: "var(--ink)", color: "var(--app)" }}>
        <h2 className="pixel" style={{ fontSize: 32 }}>Take it with you.</h2>
        <p style={{ opacity: 0.85, maxWidth: "36rem" }}>The desktop app adds a global shortcut launcher, native file dialogs and batch jobs. It is in beta for macOS, Windows and Linux.</p>
        <div><Link href="/download/" className="btn" style={{ background: "var(--app)", color: "var(--ink)" }}><PixelIcon name="download" size={18} />Desktop app</Link></div>
      </section>
    </div>
  );
}
