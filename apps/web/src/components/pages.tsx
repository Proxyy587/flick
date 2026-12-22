"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Category, ToolDefinition } from "@flick/core";
import { Sprite, PixelIcon } from "./pixel";
import { ToolList } from "./home";
import { byPopularity, popularTools, searchPopular } from "@/lib/popular";
import { CATEGORY_META, categories, counts, getTool, tools, toolIcon, toolsIn } from "@/lib/catalog";
import { favoritesStore, recentStore, hapticsStore, themeStore, motionStore, applyTheme, clearAllLocalData } from "@/lib/store";
import { desktop } from "@/lib/platform";
import { BRAND } from "@/lib/brand";
import { NEW_IDS, newTools } from "@/lib/new-tools";
import { COLLECTIONS } from "@/lib/collections";
import { UpdateCard } from "./update-watcher";
import { BackgroundCard, ShortcutCard, ThemeCard, WheelCard } from "./settings-native";

function Rows({ list }: { list: ToolDefinition[] }) {
  return <div className="list">{list.map((t) => <Link key={t.id} href={`/tools/${t.id}/`} className="tool-row"><span className="ico" data-cat={t.category}><PixelIcon name={toolIcon(t)} /></span><div className="grow"><div className="name"><h3>{t.name}</h3></div><p>{t.description}</p></div></Link>)}</div>;
}

export function ToolIndex({ title, blurb, category }: { title: string; blurb: string; category?: Category }) {
  const base = useMemo(() => (category ? toolsIn(category) : tools), [category]);
  const [q, setQ] = useState(""), [sort, setSort] = useState<"popular" | "az" | "recent">("popular");
  const recent = recentStore.use();
  const list = useMemo(() => {
    const l = q.trim() ? searchPopular(base, q, 100) : [...base];
    if (!q.trim() && sort === "popular") return byPopularity(l);
    if (!q.trim()) l.sort(sort === "recent" ? (a, b) => (recent.indexOf(a.id) + 1 || 99) - (recent.indexOf(b.id) + 1 || 99) || a.name.localeCompare(b.name) : (a, b) => a.name.localeCompare(b.name));
    return l;
  }, [base, q, sort, recent]);
  return (
    <div className="page stack gap-5">
      <header className="stack gap-2"><h1 className="page-title">{title}</h1><p className="muted">{blurb} {base.length > 0 && <span className="faint num">· {base.length} {base.length === 1 ? "tool" : "tools"}</span>}</p></header>
      {base.length === 0 ? (
        <div className="empty"><Sprite size={80} /><h3>Nothing here yet</h3><p>This category is on the roadmap. Every tool we list works, so we don’t show placeholders.</p><Link className="btn btn-secondary" href="/tools/">Browse all tools</Link></div>
      ) : (<>
        <div className="row-flex gap-3 wrap">
          <input className="input grow" style={{ maxWidth: 360, borderRadius: "var(--r-pill)" }} placeholder={`Filter ${title.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter tools" />
          <div className="seg" role="group" aria-label="Sort"><button aria-pressed={sort === "popular"} onClick={() => setSort("popular")}>Most used</button><button aria-pressed={sort === "az"} onClick={() => setSort("az")}>A–Z</button><button aria-pressed={sort === "recent"} onClick={() => setSort("recent")}>Recently used</button></div>
        </div>
        {list.length ? <Rows list={list} /> : <div className="empty"><Sprite size={64} state="error" /><h3>No match for “{q}”</h3><p>Try a shorter word, or clear the filter.</p></div>}
      </>)}
    </div>
  );
}


const Card = ({ t }: { t: ToolDefinition }) => <Link href={`/tools/${t.id}/`} className="tx-card"><span className="ico" data-cat={t.category}><PixelIcon name={toolIcon(t)} /></span><h3>{t.name}{NEW_IDS.has(t.id) && <em className="new-tag">New</em>}</h3><p>{t.description}</p></Link>;

/** The all-tools page: big headline, one search, trust row, a strip of every tool, then tools grouped by category (layout inspired by backbencher). */
export function AllTools() {
  const [q, setQ] = useState(""), [cat, setCat] = useState<Category | "all" | "new" | "top">("all");
  const [set, setSet] = useState(""), picked = COLLECTIONS.find((c) => c.id === set);
  useEffect(() => { const v = new URLSearchParams(location.search).get("q"); if (v) setQ(v.slice(0, 80)); }, []);
  const found = useMemo(() => (q.trim() ? searchPopular(tools, q, 100) : null), [q]);
  const groups = useMemo(() => categories.filter((c) => (cat === "all" || cat === c) && toolsIn(c).length).map((c) => [c, byPopularity(toolsIn(c))] as const), [cat]);
  const [open, setOpen] = useState<Record<string, boolean>>({}), LIMIT = 12;
  // One moving row of new tools and most-used tools, mixed so both show up; every pill opens its tool.
  const reel = useMemo(() => { const fresh = newTools(tools, 16), top = popularTools(tools, 40).filter((t) => !NEW_IDS.has(t.id)), out: typeof tools = []; for (let i = 0; i < Math.max(fresh.length, top.length); i++) { if (top[i * 2]) out.push(top[i * 2]!); if (fresh[i]) out.push(fresh[i]!); if (top[i * 2 + 1]) out.push(top[i * 2 + 1]!); } return out; }, []);
  const strip = (copy: number) => reel.map((t) => <Link key={t.id} href={`/tools/${t.id}/`} tabIndex={copy ? -1 : undefined} aria-hidden={copy ? true : undefined}><span className="ico" data-cat={t.category}><PixelIcon name={toolIcon(t)} size={14} /></span>{t.name}{NEW_IDS.has(t.id) && <em>New</em>}</Link>);
  return (
    <div className="page stack gap-5">
      <header className="tx-hero">
        <span className="pill-badge"><i />local · runs on this device</span>
        <h1 className="pixel">{tools.length} tools. For every file.</h1>
        <p>PDFs, images, code and data. Free, no sign-up, and nothing ever gets uploaded.</p>
        <label className="tx-search"><PixelIcon name="search" size={20} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="What do you need to do?" aria-label="Search tools" autoComplete="off" /><span className="btn">Find a tool</span></label>
        <div className="tx-trust"><div><b>Nothing is uploaded.</b>There is no server to send it to.</div><div><b>No sign-up, no limits.</b>Open a tool and get on with it.</div><div><b>Works offline.</b>Your device does all the work.</div></div>
      </header>
      {found ? (
        <section className="tx-group" aria-live="polite"><h2>{found.length} {found.length === 1 ? "match" : "matches"}<small>for “{q}”</small></h2>
          {found.length ? <div className="tx-grid">{found.map((t) => <Card key={t.id} t={t} />)}</div> : <div className="empty"><Sprite size={64} state="error" /><h3>No match for “{q}”</h3><p>Try “pdf”, “json” or “compress”.</p></div>}</section>
      ) : (<>
        <div className="tx-strip" role="region" aria-label="New and most used tools"><div className="tx-strip-track" style={{ ["--tape-s" as string]: `${reel.length * 4}s` }}>{strip(0)}{strip(1)}</div></div>
        {cat === "all" && <section className="tx-sets" aria-label="Collections">{COLLECTIONS.map((c) => <button key={c.id} type="button" className="tx-set" aria-pressed={set === c.id} onClick={() => setSet(set === c.id ? "" : c.id)}><b>{c.name}</b><span>{c.blurb}</span></button>)}</section>}
        {cat === "all" && picked && <section className="tx-group" aria-label={picked.name}><h2>{picked.name}<small>{picked.tools.length}</small></h2><div className="tx-grid">{picked.tools.map((id) => { const t = getTool(id); return t ? <Card key={id} t={t} /> : null; })}</div></section>}
        <div className="tx-cats" role="group" aria-label="Category"><button aria-pressed={cat === "all"} onClick={() => setCat("all")}>All<small>{tools.length}</small></button><button aria-pressed={cat === "new"} onClick={() => setCat("new")}>New<small>{newTools(tools, 999).length}</small></button><button aria-pressed={cat === "top"} onClick={() => setCat("top")}>Most used<small>{popularTools(tools, 24).length}</small></button>{categories.filter((c) => counts[c]).map((c) => <button key={c} aria-pressed={cat === c} onClick={() => setCat(c)}><span className="ico" data-cat={c} style={{ width: 20, height: 20, borderRadius: 6, display: "grid", placeItems: "center" }}><PixelIcon name={CATEGORY_META[c].icon} size={12} /></span>{CATEGORY_META[c].name}<small>{counts[c]}</small></button>)}</div>
        {(cat === "new" || cat === "top") && (() => { const list = cat === "new" ? newTools(tools, 999) : popularTools(tools, 24); return <section className="tx-group" aria-label={cat === "new" ? "New tools" : "Most used tools"}><h2>{cat === "new" ? "New" : "Most used"}<small>{cat === "new" ? "just added" : "what people open every day"}</small></h2><div className="tx-grid">{list.map((t) => <Card key={t.id} t={t} />)}</div></section>; })()}
        {cat !== "new" && cat !== "top" && groups.map(([c, list]) => {
          const all = cat !== "all" || open[c] || list.length <= LIMIT + 3, left = list.length - LIMIT;
          return <section key={c} className="tx-group"><h2>{CATEGORY_META[c].name}<small>{list.length}</small></h2>
            <div className="tx-grid">{list.map((t, i) => <div key={t.id} hidden={!all && i >= LIMIT} style={{ display: !all && i >= LIMIT ? "none" : undefined }}><Card t={t} /></div>)}</div>
            {list.length > LIMIT + 3 && cat === "all" && <button className="tx-more" aria-expanded={!!open[c]} onClick={() => setOpen((o) => ({ ...o, [c]: !o[c] }))}>{open[c] ? "Show fewer" : `Show all (${left} more)`}</button>}
          </section>;
        })}
      </>)}
    </div>
  );
}

export function SavedList({ kind }: { kind: "favorites" | "recent" }) {
  const ids = (kind === "favorites" ? favoritesStore : recentStore).use();
  return (
    <div className="page stack gap-5">
      <header className="stack gap-2"><h1 className="page-title">{kind === "favorites" ? "Favorites" : "Recent"}</h1><p className="muted">{kind === "favorites" ? "Tools you starred. Kept in this browser only." : "Tools you opened lately. We keep names only, never your files."}</p></header>
      {ids.length ? <ToolList ids={ids} /> : <div className="empty"><Sprite size={80} /><h3>{kind === "favorites" ? "No favorites yet" : "Nothing here yet"}</h3><p>{kind === "favorites" ? "Press the star on any tool to keep it close." : "Open a tool and it will show up here."}</p><Link className="btn btn-primary" href="/tools/">Browse tools</Link></div>}
    </div>
  );
}

export function Settings() {
  const motion = motionStore.use();
  const Seg = <T extends string>({ value, opts, set }: { value: T; opts: [T, string][]; set: (v: T) => void }) => <div className="seg" role="group">{opts.map(([v, l]) => <button key={v} aria-pressed={value === v} onClick={() => { set(v); applyTheme(); }}>{l}</button>)}</div>;
  const haptics = hapticsStore.use();
  const [canHaptic, setCanHaptic] = useState(false);
  useEffect(() => { setCanHaptic((!!desktop() && /Mac/.test(navigator.platform)) || typeof navigator.vibrate === "function"); }, []);
  const [confirm, setConfirm] = useState(false), [isDesktop, setIsDesktop] = useState(false), [mac, setMac] = useState(false), [ctxMsg, setCtxMsg] = useState<string | null>(null), [dock, setDock] = useState(true);
  useEffect(() => { try { setDock(localStorage.getItem("gb:dock:v1") === "on"); } catch { /* default off */ } }, []);
  const toggleDock = (on: boolean) => { setDock(on); try { localStorage.setItem("gb:dock:v1", on ? "on" : "off"); } catch { /* ignore */ } void desktop()?.core.invoke("set_dock_enabled", { enabled: on }); };
  const installCtx = async () => { try { setCtxMsg(await desktop()!.core.invoke<string>("install_context_actions")); } catch (e) { setCtxMsg(String(e)); } };
  useEffect(() => { setIsDesktop(!!desktop()); setMac(/Mac/.test(navigator.platform)); }, []);
  return (
    <div className="page stack gap-5">
      <header><h1 className="page-title">Settings</h1></header>
      <ThemeCard />
      <section className="card stack gap-5">
        <div className="row-flex between gap-4 wrap"><div><div style={{ fontWeight: 500 }}>Motion</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>Reduced motion swaps movement for simple fades.</div></div><Seg value={motion} set={(v) => motionStore.set(v)} opts={[["system", "System"], ["reduced", "Reduced"], ["full", "Full"]]} /></div>
      </section>
      {isDesktop && <ShortcutCard />}
      <WheelCard />
      {isDesktop && <BackgroundCard />}
      {isDesktop && <UpdateCard />}
      {isDesktop && <section className="card stack gap-4">
        <div className="row-flex between gap-4 wrap"><div><div style={{ fontWeight: 500 }}>Edge dock</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>Off by default. A thin tab on the right edge of your screen: drag any file onto it and the wheel opens.</div></div><button role="switch" aria-checked={dock} className="switch" aria-label="Edge dock" onClick={() => toggleDock(!dock)} /></div>
        <div className="row-flex between gap-4 wrap"><div style={{ maxWidth: 440 }}><div style={{ fontWeight: 500 }}>Right-click actions</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>{mac ? "Adds Compress, Convert, Crop and more to Finder’s Quick Actions menu." : "Adds entries to your file manager’s right-click menu (Windows entries come with the installer)."} Beta: not yet tested by hand.</div></div><button className="btn btn-secondary" onClick={installCtx}>Add to my file manager</button></div>
        {ctxMsg && <div className="notice" role="status"><span>{ctxMsg}</span></div>}
      </section>}
      {canHaptic && <section className="card stack gap-3"><div className="row-flex between gap-4 wrap"><div><div style={{ fontWeight: 500 }}>Haptic feedback</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>Feels the wheel on your trackpad.</div></div><button role="switch" aria-checked={haptics} className="switch" aria-label="Haptic feedback" onClick={() => hapticsStore.set(!haptics)} /></div></section>}
      <section className="card stack gap-3">
        <div style={{ fontWeight: 500 }}>Your data</div>
        <p className="muted" style={{ fontSize: "var(--t-sm)" }}>Favorites, recent tools, saved workflows and these settings are stored in this browser only. Files you open are processed in memory and are never saved or sent anywhere.</p>
        <div><button className="btn btn-secondary" onClick={() => setConfirm(true)}>Clear local data…</button></div>
      </section>
      {confirm && <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && setConfirm(false)} style={{ alignItems: "center", paddingTop: 0 }}><div className="dialog stack gap-4" role="dialog" aria-modal="true" aria-label="Clear local data"><h2 className="section-title">Clear local data?</h2><p className="muted">This removes favorites, recent tools, saved workflows and settings from this device. It can’t be undone.</p><div className="row-flex gap-2" style={{ justifyContent: "flex-end" }}><button className="btn btn-ghost" onClick={() => setConfirm(false)}>Cancel</button><button className="btn" style={{ background: "var(--danger)", color: "#fff" }} onClick={clearAllLocalData}>Clear data</button></div></div></div>}
      <p className="faint" style={{ fontSize: "var(--t-xs)" }}>{BRAND.name} beta · MIT licensed · {tools.length} tools · {Object.keys(CATEGORY_META).length} categories</p>
    </div>
  );
}
