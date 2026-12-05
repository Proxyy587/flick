"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FileInput } from "@gizmobit/core";
import { PixelIcon, Sprite } from "./pixel";
import { PixelField } from "./pixel-fx";
import { useActions } from "./actions-host";
import { applyTheme } from "@/lib/store";
import { tools } from "@/lib/catalog";
import { CATEGORY_META, categories } from "@/lib/catalog";
import { makeSampleFiles, type Sample } from "@/lib/samples";
import { formatBytes } from "@/lib/format";

const repo = process.env.NEXT_PUBLIC_REPO_URL;
const OS = [["macos", "macOS"], ["windows", "Windows"], ["linux", "Linux"]] as const;

function PixelSky() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, draw = () => {
      const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(2, devicePixelRatio || 1), cell = 8; c.width = w * dpr; c.height = h * dpr;
      const g = c.getContext("2d")!; g.scale(dpr, dpr);
      const bands = ["#38a6ee", "#4db4f3", "#63c0f7", "#7ccbfa", "#98d6fc", "#b4e1fd"], B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
      for (let y = 0; y < Math.ceil(h / cell); y++) for (let x = 0; x < Math.ceil(w / cell); x++) {
        const t = (y * cell) / h * (bands.length - 1), i = Math.floor(t), f = t - i, pick = f > B[(y % 4) * 4 + (x % 4)]! / 16 ? 1 : 0;
        g.fillStyle = bands[Math.min(bands.length - 1, i + pick)]!; g.fillRect(x * cell, y * cell, cell, cell);
      }
      const cloud = ["..XXXX......", ".XXXXXXX.XX.", "XXXXXXXXXXXX", "XXXXXXXXXXXX"], px = 14;
      const put = (cx: number, cy: number, k = 1) => cloud.forEach((r, ry) => [...r].forEach((ch, rx) => { if (ch === "X") { g.fillStyle = ry < 2 ? "#ffffff" : "#eaf6ff"; g.fillRect(cx + rx * px * k, cy + ry * px * k, px * k, px * k); } }));
      put(-10, h - 4 * px * 1.2); put(w - 12 * px - 10, h - 4 * px * 1.5, 1.2); put(w * 0.4, h - 2.2 * px);
    };
    draw(); const ro = new ResizeObserver(draw); ro.observe(c); return () => ro.disconnect();
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="sky-canvas" />;
}

function Demo() {
  const { offer, busy } = useActions();
  const [samples, setSamples] = useState<Sample[] | null>(null), [over, setOver] = useState(false), [pt, setPt] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => { let on = true; makeSampleFiles().then((s) => on && setSamples(s)).catch(() => on && setSamples([])); return () => { on = false; }; }, []);
  return (
    <div className="demo-win" role="group" aria-label="Live demo">
      <div className="demo-bar"><span className="dots" aria-hidden><i style={{ background: "#ff5f57" }} /><i style={{ background: "#febc2e" }} /><i style={{ background: "#28c840" }} /></span><b>gizmobit</b><span className="mono faint">a live demo. click a file.</span></div>
      <div className="demo-body">
        <aside className="demo-list" aria-label="Sample files">
          {!samples && [0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 58 }} />)}
          {samples?.map((s) => (
            <button key={s.file.name} className="demo-file" disabled={busy} onClick={() => offer([s.file as FileInput])}>
              {s.thumb ? <img src={s.thumb} alt="" /> : <span className="thumb-ico"><PixelIcon name={s.icon} /></span>}
              <span className="stack"><strong className="mono">{s.file.name}</strong><small className="faint num">{formatBytes(s.file.size)}</small></span>
            </button>
          ))}
        </aside>
        <div className="demo-stage" data-over={over}
          onDragOver={(e) => { const r = e.currentTarget.getBoundingClientRect(); setOver(true); setPt({ x: e.clientX - r.left, y: e.clientY - r.top }); }} onDragLeave={() => setOver(false)} onDrop={() => setOver(false)}>
          <PixelField active={over} point={pt} />
          <div className="demo-hint"><span className="hint-ico"><PixelIcon name="upload" size={36} /></span><strong>Drop a file anywhere</strong><span className="muted">or pick one on the left. A wheel of moves appears.</span></div>
        </div>
      </div>
    </div>
  );
}

export function Landing() {
  const [menu, setMenu] = useState(false), [os, setOs] = useState<"macos" | "windows" | "linux">("macos");
  useEffect(() => { applyTheme(); document.documentElement.dataset.ready = "1"; const p = navigator.userAgent; setOs(/Windows/.test(p) ? "windows" : /Linux|X11/.test(p) && !/Android/.test(p) ? "linux" : "macos"); }, []);
  const osName = OS.find(([k]) => k === os)![1];
  return (
    <div className="landing">
      <header className="l-nav">
        <Link href="/" className="l-logo" aria-label="Gizmobit home"><Sprite size={30} /><b>gizmobit</b></Link>
        <nav aria-label="Main"><Link href="/download/">download</Link><Link href="/tools/">tools</Link><Link href="/workflows/">workflows</Link><Link href="/home/" className="l-pill-dark">open app</Link></nav>
      </header>

      <section className="l-hero">
        <p className="l-avail">available on <span>macos</span> · <span>windows</span> · <span>linux</span> · <span>web</span></p>
        <h1>meet <span className="l-sprite"><Sprite size={110} label="Bit, the mascot" /></span> gizmobit</h1>
        <p className="l-sub">one wheel for every file. drop an <Chip icon="images">image</Chip>, <Chip icon="pdf">pdf</Chip>, <Chip icon="data">json</Chip> or <Chip icon="files">zip</Chip> and pick what happens next. it runs on your device, so nothing gets uploaded.</p>
        <div className="l-cta">
          <div className="l-split"><Link className="l-btn l-btn-dark" href="/download/"><PixelIcon name="download" size={18} />download for {osName.toLowerCase()}</Link><button className="l-btn l-btn-dark l-caret" aria-label="Other platforms" aria-expanded={menu} onClick={() => setMenu(!menu)}><PixelIcon name="arrowDown" size={18} /></button>
            {menu && <div className="l-menu" role="menu">{OS.map(([k, n]) => <Link key={k} role="menuitem" href="/download/" onClick={() => setMenu(false)}>{n}</Link>)}</div>}</div>
          <Link className="l-btn l-btn-soft" href="/home/">open on the web</Link>
          {repo && <Link className="l-btn l-btn-soft" href={repo}>star on github</Link>}
        </div>
        <p className="l-note">free and open source. {tools.length} tools, no sign-up.</p>
      </section>

      <section className="l-stage" aria-label="Demo">
        <PixelSky />
        <div className="l-creatures" aria-hidden><span style={{ "--accent": "#3b5bdb" } as React.CSSProperties}><Sprite size={44} /></span><span style={{ "--accent": "#e8590c" } as React.CSSProperties}><Sprite size={44} /></span><span style={{ "--accent": "#2f9e44" } as React.CSSProperties}><Sprite size={44} /></span></div>
        <Demo />
      </section>

      <section className="l-art l-blue">
        <div className="l-art-text"><h2>right-click anything.</h2><p>on macos, windows and linux, gizmobit adds itself to the right-click menu of images, pdfs and files. choose a move, get the result next to the original.</p><p className="l-fine">macos finder actions are in beta. windows and linux are not tested yet.</p></div>
        <div className="l-menu-mock" aria-hidden><div className="mock-row">Open</div><div className="mock-row">Get Info</div><div className="mock-row mock-hi"><span>Quick Actions</span><PixelIcon name="chevron" size={18} /></div><div className="mock-sub"><div className="mock-row"><PixelIcon name="compress" size={18} />Compress</div><div className="mock-row"><PixelIcon name="convert" size={18} />Convert to JPG</div><div className="mock-row"><PixelIcon name="crop" size={18} />Crop…</div></div></div>
      </section>

      <section className="l-art l-rust"><div className="l-art-text"><h2>your files never leave.</h2><p>no uploads, no account, no tracking. every tool runs on your own machine, and each one says so. the few that might need the network will say that instead.</p></div></section>

      <section className="l-art l-teal"><div className="l-art-text r"><h2>{tools.length} tools underneath.</h2><p>the wheel is the fast path. when you want the full editor, it is all here, searchable with ⌘K.</p><div className="l-cats">{categories.slice(0, 12).map((c) => <Link key={c} href={`/c/${c}/`}><PixelIcon name={CATEGORY_META[c].icon} size={24} />{CATEGORY_META[c].name}</Link>)}</div></div></section>

      <section className="l-art l-slate"><div className="l-art-text"><h2>get the app.</h2><p>free for everyone. open source under the mit licence.</p><div className="l-cta"><Link className="l-btn l-btn-dark" href="/download/"><PixelIcon name="download" size={18} />download</Link><Link className="l-btn l-btn-light" href="/home/">open on the web</Link></div></div></section>

      <footer className="l-foot"><span>gizmobit · mit licensed</span><span className="faint">pixel art and mascot drawn for this project</span></footer>
    </div>
  );
}
const Chip = ({ icon, children }: { icon: Parameters<typeof PixelIcon>[0]["name"]; children: React.ReactNode }) => <span className="l-chip"><PixelIcon name={icon} size={20} />{children}</span>;
