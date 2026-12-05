"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FileInput } from "@gizmobit/core";
import { PixelIcon, Sprite } from "./pixel";
import { Wheel } from "./wheel";
import { useActions } from "./actions-host";
import { applyTheme } from "@/lib/store";
import { tools } from "@/lib/catalog";
import { kindFromDetected, wheelFor } from "@/lib/actions";
import { makeSampleFiles, type Sample } from "@/lib/samples";
import { formatBytes } from "@/lib/format";

const repo = process.env.NEXT_PUBLIC_REPO_URL;
const OS = [["macos", "macOS"], ["windows", "Windows"], ["linux", "Linux"]] as const;
export const Logo = ({ size = 28 }: { size?: number }) => <Sprite size={size} label="Gizmobit logo" />;

/** The OS-level flow in a browser: a wallpaper, files on it, a shortcut, a wheel. Every move runs the real tool. */
function DesktopDemo() {
  const { offer } = useActions();
  const [samples, setSamples] = useState<Sample[] | null>(null), [sel, setSel] = useState(0), [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [mac, setMac] = useState(true), [time, setTime] = useState("9:41");
  const desk = useRef<HTMLDivElement>(null), iconRefs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => { let on = true; makeSampleFiles().then((s) => on && setSamples(s)).catch(() => on && setSamples([])); setMac(/Mac/.test(navigator.platform)); const t = () => setTime(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })); t(); const id = setInterval(t, 30000); return () => { on = false; clearInterval(id); }; }, []);
  const at = useCallback((i: number) => { const r = iconRefs.current[i]?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : undefined; }, []);
  const wheel = useCallback((i: number) => samples?.[i] && offer([samples[i]!.file as FileInput], undefined, at(i)), [samples, offer, at]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.code === "Space") { e.preventDefault(); wheel(sel); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [sel, wheel]);
  const kind = (s: Sample) => kindFromDetected(s.file.type.includes("jpeg") ? "jpeg" : s.file.type.includes("pdf") ? "pdf" : s.file.type.includes("json") ? "json" : "csv");
  const quick = menu && samples?.[sel] ? wheelFor(kind(samples[sel]!)).actions.filter((a) => a.mode !== "menu").slice(0, 3) : [];
  return (
    <div className="desk" ref={desk} role="group" aria-label="Interactive desktop demo" onClick={() => setMenu(null)}>
      <div className="menubar"><b>Finder</b><span>File</span><span>Edit</span><span>View</span><span className="grow" /><span className="num">{time}</span></div>
      <div className="desk-icons">
        {!samples && [0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ width: 84, height: 96 }} />)}
        {samples?.map((s, i) => (
          <button key={s.file.name} ref={(el) => { iconRefs.current[i] = el; }} className="desk-icon" data-selected={sel === i} onClick={(e) => { e.stopPropagation(); setSel(i); setMenu(null); }} onDoubleClick={() => wheel(i)}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setSel(i); const r = desk.current!.getBoundingClientRect(); setMenu({ x: e.clientX - r.left, y: e.clientY - r.top }); }}>
            {s.thumb ? <img src={s.thumb} alt="" /> : <span className="di"><PixelIcon name={s.icon} size={36} /></span>}
            <span className="dl">{s.file.name}</span>
          </button>
        ))}
      </div>
      {menu && (
        <div className="ctx" style={{ left: menu.x, top: menu.y }} role="menu" onClick={(e) => e.stopPropagation()}>
          <div className="ctx-row dim">Open</div><div className="ctx-row dim">Get Info</div>
          <button role="menuitem" className="ctx-row" onClick={() => { setMenu(null); wheel(sel); }}><Logo size={18} />Open in gizmobit</button>
          {quick.map((a) => <button key={a.id} role="menuitem" className="ctx-row" onClick={() => { setMenu(null); samples && offer([samples[sel]!.file as FileInput], a.id, at(sel)); }}><PixelIcon name={a.icon} size={18} />{a.label}</button>)}
        </div>
      )}
      <div className="keys" aria-label="Shortcut">
        <span className="faint">select a file</span><span className="keycap">{mac ? "⌘" : "Ctrl"}</span><span className="keycap">⇧</span><span className="keycap wide">space</span>
        <button className="keyhint" onClick={() => wheel(sel)}>or click here</button>
      </div>
    </div>
  );
}

function LiveWheel() {
  const [active, setActive] = useState(0), spec = wheelFor("image");
  return <div className="wheel-static"><Wheel items={spec.actions} center="IMAGE" active={active} onActive={setActive} onPick={() => {}} size={360} hint="pick a move" /></div>;
}

export function Landing() {
  const [menu, setMenu] = useState(false), [os, setOs] = useState<"macos" | "windows" | "linux">("macos");
  useEffect(() => { applyTheme(); document.documentElement.dataset.ready = "1"; document.documentElement.dataset.surface = "demo"; const p = navigator.userAgent; setOs(/Windows/.test(p) ? "windows" : /Linux|X11/.test(p) && !/Android/.test(p) ? "linux" : "macos"); return () => { delete document.documentElement.dataset.surface; }; }, []);
  const osName = OS.find(([k]) => k === os)![1];
  return (
    <div className="landing">
      <header className="l-nav">
        <Link href="/" className="l-logo" aria-label="Gizmobit home"><Logo size={30} /><b>gizmobit</b></Link>
        <nav aria-label="Main"><Link href="/download/">download</Link><Link href="/tools/">tools</Link><Link href="/workflows/">workflows</Link><Link href="/home/" className="l-pill-dark">open app</Link></nav>
      </header>

      <section className="l-hero">
        <p className="l-avail">available on <span>macos</span> · <span>windows</span> · <span>linux</span> · <span>web</span></p>
        <h1><span>meet</span><Logo size={96} /><span>gizmobit</span></h1>
        <p className="l-sub">select any file, press a shortcut, and a wheel of moves opens right on your desktop. <Chip icon="compress">compress</Chip>, <Chip icon="convert">convert</Chip>, <Chip icon="crop">crop</Chip> or <Chip icon="split">split</Chip> it without opening an app. nothing gets uploaded.</p>
        <div className="l-cta">
          <div className="l-split"><Link className="l-btn l-btn-dark" href="/download/"><PixelIcon name="download" size={18} />download for {osName.toLowerCase()}</Link><button className="l-btn l-btn-dark l-caret" aria-label="Other platforms" aria-expanded={menu} onClick={() => setMenu(!menu)}><PixelIcon name="arrowDown" size={18} /></button>
            {menu && <div className="l-menu" role="menu">{OS.map(([k, n]) => <Link key={k} role="menuitem" href="/download/" onClick={() => setMenu(false)}>{n}</Link>)}</div>}</div>
          <Link className="l-btn l-btn-soft" href="/home/">open on the web</Link>
          {repo && <Link className="l-btn l-btn-soft" href={repo}>star on github</Link>}
        </div>
        <p className="l-note">free and open source · {tools.length} tools · no sign-up</p>
      </section>

      <section className="l-stage" aria-label="Demo"><DesktopDemo /></section>

      <section className="l-sec">
        <h2 className="px">it lives where your files already are.</h2>
        <div className="l-trio">
          <article><span className="ti"><PixelIcon name="bolt" size={36} /></span><h3>a shortcut</h3><p>select files in Finder or Explorer, press the shortcut. the wheel opens at your cursor.</p></article>
          <article><span className="ti"><PixelIcon name="files" size={36} /></span><h3>right-click</h3><p>every image, pdf and file gets a gizmobit entry in its context menu.</p></article>
          <article><span className="ti"><PixelIcon name="upload" size={36} /></span><h3>drag to the edge</h3><p>drag a file to the screen edge and the wheel opens under your hand.</p></article>
        </div>
      </section>

      <section className="l-sec l-split2">
        <div><h2 className="px">a wheel, not a menu.</h2><p className="l-p">the moves depend on what the file is. an image gets compress, crop, add background. a pdf gets split, extract, to text. no hunting through a list of {tools.length} tools. hover it, it is real.</p></div>
        <LiveWheel />
      </section>

      <section className="l-sec l-wall">
        <div className="l-wall-in"><h2 className="px">everything stays on your device.</h2><p className="l-p">no uploads, no account, no tracking. every tool says whether it runs locally, and so far they all do.</p></div>
      </section>

      <section className="l-big" aria-label="Local"><span className="pxg">local.</span><p className="l-p">open source under the mit licence. read it, change it, add a tool.</p></section>

      <section className="l-cta-band">
        <h2 className="px">get gizmobit.</h2>
        <div className="l-cta"><Link className="l-btn l-btn-light" href="/download/"><PixelIcon name="download" size={18} />download</Link><Link className="l-btn l-btn-ghost-light" href="/home/">open on the web</Link></div>
      </section>

      <footer className="l-foot"><span className="l-logo"><Logo size={22} /><b>gizmobit</b></span><span className="faint">mit licensed · logo and pixel art drawn for this project</span></footer>
    </div>
  );
}
const Chip = ({ icon, children }: { icon: Parameters<typeof PixelIcon>[0]["name"]; children: React.ReactNode }) => <span className="l-chip"><PixelIcon name={icon} size={20} />{children}</span>;
