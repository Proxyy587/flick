"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FileInput, Options, OutputFile } from "@flick/core";
import { PixelIcon } from "./pixel";
import { Wheel } from "./wheel";
import { LogoMark } from "./logo";
import { ResolveThumb } from "./landing-art";
import { getTool } from "@/lib/catalog";
import { kindFromMime, satellitesOf, wheelFor, type Kind, type QuickAction } from "@/lib/actions";
import { makeSampleFiles, type Sample } from "@/lib/samples";
import { runTool } from "@/lib/runner";
import { formatBytes } from "@/lib/format";
import { BRAND } from "@/lib/brand";

/** The sample files, made once per page view. */
let cache: Promise<Sample[]> | null = null;
export const useSamples = () => {
  const [s, set] = useState<Sample[] | null>(null);
  useEffect(() => { let on = true; (cache ??= makeSampleFiles().catch(() => [])).then((v) => on && set(v)); return () => { on = false; }; }, []);
  return s;
};

/** Presets for moves that open an editor in the real app: here they run straight away with sensible values. */
const PRESET: Record<string, Options> = {
  compress: { quality: 55, format: "auto", maxWidth: 0 }, crop: { mode: "ratio", ratio: "1:1" }, resize: { mode: "fit", width: 1280, height: 0, percent: 50, noUpscale: true },
  background: { background: "sunset", padding: 120, radius: 40, shadow: 40, ratio: "auto", scale: 0.5 }, metadata: { strip: true },
  extract: { pages: "1" }, rotate: { angle: "90", pages: "" }, reorder: { order: "3,2,1" },
};
/** The moves that can finish inside the demo window: no full-size tools, no system moves. */
const here = (list: QuickAction[]): QuickAction[] => list.flatMap((a) => { if (a.menu) { const m = here(a.menu); return m.length ? [{ ...a, menu: m }] : []; } return a.mode === "instant" || (a.mode === "sheet" && PRESET[a.id]) ? (a.tool && !getTool(a.tool) ? [] : [a]) : []; });
const VERB: Record<string, string> = { compress: "Compressing", convert: "Converting", crop: "Cropping", resize: "Resizing", background: "Adding background to", metadata: "Cleaning", split: "Splitting", extract: "Extracting from", merge: "Merging", rotate: "Rotating", reorder: "Reordering", format: "Formatting", minify: "Minifying", csv: "Converting", yaml: "Converting", validate: "Checking", json: "Converting", hash: "Hashing", zip: "Zipping", "to-jpg": "Converting", "to-png": "Converting", "to-webp": "Converting", "to-txt": "Converting" };
const EXT_COLOR: Record<Kind, string> = { image: "#2f8f5b", pdf: "#d6453d", json: "#c98a14", csv: "#2f8f5b", text: "#6b7280", zip: "#8a5cf6", video: "#7048e8", audio: "#d6336c", office: "#2f54ff", other: "#6b7280" };

/** What the window shows before (or without) the generated sample files, so it is never empty. Not clickable. */
const GHOSTS: [string, Kind][] = [["studio-shoot-04.jpg", "image"], ["quarterly-review.pdf", "pdf"], ["project.json", "json"], ["team.csv", "csv"]];
interface Entry { id: string; file: FileInput; kind: Kind; thumb?: string; fresh?: boolean }
const toEntry = (file: FileInput, thumb?: string, fresh = false): Entry => ({ id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 6)}`, file, kind: kindFromMime(file.type, file.name), thumb, fresh });
const fromOut = (o: OutputFile): FileInput => ({ name: o.name, type: o.mime, size: o.bytes.length, bytes: o.bytes });
const ext = (n: string) => (n.split(".").pop() ?? "").slice(0, 4).toUpperCase();

function FileGlyph({ e }: { e: Entry }) {
  if (e.thumb && e.fresh) return <ResolveThumb src={e.thumb} />;
  if (e.thumb) return <img className="fi-thumb" src={e.thumb} alt="" draggable={false} />;
  return <span className="fi-doc" style={{ ["--ext" as string]: EXT_COLOR[e.kind] }}><i>{ext(e.file.name)}</i></span>;
}

/** A macOS-style Finder window running the real tools. Select, press the shortcut, pick a move, watch it run, get the result file. */
export function MacDemo() {
  const samples = useSamples();
  const [entries, setEntries] = useState<Entry[]>([]), [sel, setSel] = useState<string | null>(null);
  const [wheel, setWheel] = useState<{ id: string; sub?: QuickAction } | null>(null), [active, setActive] = useState(-1);
  const [job, setJob] = useState<{ name: string; verb: string; pct: number } | null>(null), [note, setNote] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null), [mac, setMac] = useState(true), [wsize, setWsize] = useState(340);
  const body = useRef<HTMLDivElement>(null), refs = useRef<Record<string, HTMLButtonElement | null>>({}), busy = useRef(false);
  useEffect(() => { setMac(/Mac/.test(navigator.platform)); }, []);
  useEffect(() => { if (samples && !entries.length) { const made = samples.map((s) => toEntry(s.file, s.thumb)); setEntries(made); if (made[0]) setSel(made[0].id); } }, [samples, entries.length]);

  const spec = useMemo(() => {
    const e = entries.find((x) => x.id === wheel?.id); if (!e) return null;
    const base = wheelFor(e.kind, 1), list = wheel?.sub ? wheel.sub.menu! : here(base.actions);
    return { entry: e, center: wheel?.sub ? wheel.sub.label.toUpperCase() : base.center, items: list };
  }, [wheel, entries]);

  const place = useCallback((id: string) => {
    const b = body.current?.getBoundingClientRect(), r = refs.current[id]?.getBoundingClientRect(); if (!b || !r) return { x: 0, y: 0, size: 320 };
    const size = Math.max(250, Math.min(430, b.width - 16, b.height - 16)), h = size / 2 + 6;
    return { size, x: Math.max(h, b.width / 2), y: Math.max(h, b.height / 2) };   // the wheel is as tall as the window, so the middle is where it reads best
  }, []);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const openWheel = useCallback((id?: string) => {
    const target = id ?? sel ?? entries[0]?.id; if (!target || busy.current) return;
    const p = place(target); setSel(target); setPos({ x: p.x, y: p.y }); setWsize(p.size); setMenu(null); setActive(-1); setWheel({ id: target });
  }, [sel, entries, place]);

  const perform = useCallback(async (e: Entry, a: QuickAction) => {
    if (!a.tool) return; busy.current = true; setWheel(null); setNote(null);
    const MIN = 1700, t0 = performance.now(); let real = 0, done = false;
    setJob({ name: e.file.name, verb: VERB[a.id] ?? "Working on", pct: 0 });
    const tick = setInterval(() => setJob((j) => j && { ...j, pct: done ? 1 : Math.min(0.96, Math.max(real * 0.9, ((performance.now() - t0) / MIN) * 0.96)) }), 60);
    try {
      const run = runTool(a.tool, { files: [e.file] }, a.options ?? PRESET[a.id] ?? {}, (f) => { real = f; });
      const [out] = await Promise.all([run.promise, new Promise((r) => setTimeout(r, MIN))]);
      done = true; setJob((j) => j && { ...j, pct: 1 }); await new Promise((r) => setTimeout(r, 260));
      const base = e.file.name.replace(/\.[^.]+$/, ""), files = out.files?.length ? out.files.map(fromOut) : out.text ? [{ name: `${base}-${a.id}.txt`, type: "text/plain", size: out.text.length, bytes: new TextEncoder().encode(out.text) }] : [];
      const made = files.slice(0, 3).map((f) => toEntry(f, f.type.startsWith("image/") && !f.type.includes("svg") ? URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: f.type })) : undefined, true));
      if (!made.length) setNote("Done, nothing to save."); else { setEntries((l) => [...l.map((x) => ({ ...x, fresh: false })), ...made]); setSel(made[0]!.id); setNote(`${made[0]!.file.name} · ${formatBytes(made[0]!.file.size)}`); }
    } catch (err) { setNote(err instanceof Error ? err.message : "That did not work."); }
    finally { clearInterval(tick); setJob(null); busy.current = false; }
  }, []);

  const pick = useCallback((i: number) => {
    if (!spec) return; const a = spec.items[i]; if (!a) return;
    if (a.mode === "menu") { setWheel({ id: spec.entry.id, sub: a }); setActive(-1); } else void perform(spec.entry, a);
  }, [spec, perform]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.code === "Space") { e.preventDefault(); if (wheel) setWheel(null); else openWheel(); return; }
      if (!wheel || !spec) return; const n = spec.items.length;
      if (e.key === "Escape") { e.preventDefault(); if (wheel.sub) setWheel({ id: wheel.id }); else setWheel(null); }
      else if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) { e.preventDefault(); pick(Number(e.key) - 1); }
      else if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % n); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? n - 1 : a - 1)); }
      else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(active); }
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [wheel, spec, active, pick, openWheel]);

  // The window plays one short round by itself once it is in view: the wheel opens on the photo, sweeps, makes it smaller,
  // then opens on the PDF and rests there. Any touch, key or pointer over it hands the window to the visitor for good.
  const win = useRef<HTMLDivElement>(null), auto = useRef(true), live = useRef({ openWheel, pick, spec, entries }); live.current = { openWheel, pick, spec, entries };
  const ready = entries.length > 0;
  useEffect(() => {
    const el = win.current; if (!el || !ready || !auto.current) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.reducedMotion === "true") return;
    let begun = false, gone = false;
    const stop = () => { auto.current = false; }, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), on = () => auto.current && !gone;
    const sweep = async (to: number, ms: number) => { for (let i = 0; i <= to && on(); i++) { setActive(i); await wait(ms); } };
    const at = (...ids: string[]) => (live.current.spec?.items ?? []).findIndex((x) => ids.includes(x.id));
    const play = async () => {
      await wait(700); if (!on()) return; live.current.openWheel(live.current.entries[0]?.id); await wait(900);
      const n = live.current.spec?.items.length ?? 0; await sweep(n - 1, 260); if (!on()) return;
      const size = at("size"); if (size < 0) return; setActive(size); await wait(750); if (!on()) return; live.current.pick(size); await wait(900);
      const small = at("compress"); if (!on() || small < 0) return; setActive(small); await wait(700); if (!on()) return; live.current.pick(small);
      do await wait(300); while (busy.current && !gone); await wait(2200); if (!on()) return;
      const pdf = live.current.entries.find((e) => e.kind === "pdf"); if (!pdf) return; live.current.openWheel(pdf.id); await wait(800);
      await sweep((live.current.spec?.items.length ?? 1) - 1, 260); if (on()) setActive(0); stop();
    };
    const io = new IntersectionObserver(([x]) => { if (x?.isIntersecting && !begun) { begun = true; io.disconnect(); void play(); } }, { threshold: 0.45 });
    io.observe(el); el.addEventListener("pointermove", stop); el.addEventListener("pointerdown", stop); window.addEventListener("keydown", stop);
    return () => { gone = true; io.disconnect(); el.removeEventListener("pointermove", stop); el.removeEventListener("pointerdown", stop); window.removeEventListener("keydown", stop); };
  }, [ready]);

  const selected = entries.find((e) => e.id === sel);
  return (
    <div className="macwin" ref={win} role="group" aria-label={`Interactive demo: a Finder window running ${BRAND.name}`}>
      <div className="mac-title">
        <span className="lights" aria-hidden="true"><i /><i /><i /></span>
        <span className="mac-nav" aria-hidden="true"><PixelIcon name="chevron" size={14} /></span>
        <b className="mono">Studio</b><span className="grow" />
        <span className="mac-search" aria-hidden="true"><PixelIcon name="search" size={13} />Search</span>
      </div>
      <div className="mac-main">
        <aside className="mac-side" aria-hidden="true">
          <small>Favorites</small>
          {([["clock", "Recents"], ["home", "Home"], ["download", "Downloads"], ["file", "Documents"], ["images", "Pictures"]] as const).map(([i, l]) => <span key={l} data-on={l === "Documents"}><PixelIcon name={i} size={15} />{l}</span>)}
        </aside>
        <div className="mac-body" ref={body} onClick={() => { setSel(null); setMenu(null); }}>
          <div className="mac-grid">
            {!entries.length && GHOSTS.map(([n, kind]) => <span key={n} className="mac-file" aria-hidden="true" style={{ opacity: samples ? 1 : 0.6 }}><span className="fi-doc" style={{ ["--ext" as string]: EXT_COLOR[kind] }}><i>{ext(n)}</i></span><span className="fn">{n}</span></span>)}
            {entries.map((e) => (
              <button key={e.id} ref={(el) => { refs.current[e.id] = el; }} className="mac-file" data-selected={sel === e.id} data-fresh={e.fresh} aria-pressed={sel === e.id}
                onClick={(ev) => { ev.stopPropagation(); setSel(e.id); setMenu(null); }} onDoubleClick={() => openWheel(e.id)}
                onContextMenu={(ev) => { ev.preventDefault(); ev.stopPropagation(); setSel(e.id); const b = body.current!.getBoundingClientRect(); setMenu({ x: Math.min(ev.clientX - b.left, b.width - 190), y: Math.min(ev.clientY - b.top, b.height - 120), id: e.id }); }}>
                <FileGlyph e={e} /><span className="fn">{e.file.name}</span><small>{formatBytes(e.file.size)}</small>
              </button>
            ))}
          </div>
          {menu && (
            <div className="mac-ctx" style={{ left: menu.x, top: menu.y }} role="menu" onClick={(ev) => ev.stopPropagation()}>
              <span className="dim">Open</span><span className="dim">Get Info</span><span className="dim">Quick Look</span><hr />
              <button role="menuitem" onClick={() => openWheel(menu.id)}><LogoMark size={15} />Open in {BRAND.name}</button>
            </div>
          )}
          {wheel && spec && (
            <div className="mac-wheel-layer" onClick={(ev) => { if (ev.target === ev.currentTarget) setWheel(null); }}>
              <div className="mac-wheel-pos" style={{ left: pos.x, top: pos.y }}>
                <Wheel items={spec.items} center={spec.center} active={active} onActive={setActive} onPick={pick} size={wsize} hint={spec.entry.file.name} back={wheel.sub ? () => { setWheel({ id: wheel.id }); setActive(-1); } : undefined} />
              </div>
            </div>
          )}
          {job && (
            <div className="mac-job" role="status" aria-live="polite">
              <div className="job-ico"><LogoMark size={26} /></div>
              <div className="job-t"><b>{job.verb} {job.name}</b><span className="num">{Math.round(job.pct * 100)}%</span><div className="job-bar"><i style={{ width: `${job.pct * 100}%` }} /></div></div>
            </div>
          )}
        </div>
        <aside className="mac-pane" aria-label="Preview">
          {selected ? (<>
            <div className="pane-art">{selected.thumb ? <img src={selected.thumb} alt="" /> : <FileGlyph e={selected} />}</div>
            <b className="mono pane-name">{selected.file.name}</b>
            <dl><div><dt>Kind</dt><dd>{selected.kind}</dd></div><div><dt>Size</dt><dd>{formatBytes(selected.file.size)}</dd></div></dl>
            <p className="pane-hint">Press <kbd>⌘</kbd><kbd>⇧</kbd><kbd>space</kbd> for the ring of moves.</p>
          </>) : <p className="pane-empty">Select a file to preview it.</p>}
        </aside>
      </div>
      <div className="mac-status" aria-live="polite">{note ?? (selected ? `${selected.file.name} selected` : `${entries.length || GHOSTS.length} items`)}</div>
      <div className="mac-keys" aria-label="Shortcut">
        <span>select a file</span><kbd>{mac ? "⌘" : "Ctrl"}</kbd><kbd>⇧</kbd><kbd className="w">space</kbd><span>or</span>
        <button className="mac-open" onClick={() => openWheel()}>open the wheel</button>
      </div>
    </div>
  );
}
