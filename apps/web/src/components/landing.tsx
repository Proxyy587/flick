"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { FileInput, Options, ToolOutput } from "@gizmobit/core";
import { PixelIcon } from "./pixel";
import { Wheel } from "./wheel";
import { LogoMark } from "./logo";
import { ArtCanvas } from "./landing-art";
import { MacDemo, useSamples } from "./landing-demo";
import { applyTheme } from "@/lib/store";
import { CATEGORY_META, categories, counts, tools } from "@/lib/catalog";
import { wheelFor } from "@/lib/actions";
import { runTool } from "@/lib/runner";
import { desktop } from "@/lib/platform";
import { formatBytes } from "@/lib/format";

export { Logo } from "./logo";
const repo = process.env.NEXT_PUBLIC_REPO_URL;
const OS = [["macos", "macOS"], ["windows", "Windows"], ["linux", "Linux"]] as const;
type Os = (typeof OS)[number][0];
type Icon = Parameters<typeof PixelIcon>[0]["name"];
const Chip = ({ icon, children }: { icon: Icon; children: React.ReactNode }) => <span className="l-chip"><PixelIcon name={icon} size={18} />{children}</span>;
const Keys = ({ mac }: { mac: boolean }) => <span className="l-keys"><kbd>{mac ? "⌘" : "Ctrl"}</kbd><kbd>⇧</kbd><kbd className="w">space</kbd></span>;

/** Runs a real tool in a worker once, for the previews below. Failure just leaves the preview empty. */
function useToolOut(tool: string, file: FileInput | undefined, options: Options = {}, text?: string) {
  const [out, set] = useState<ToolOutput | null>(null);
  useEffect(() => {
    if (!file && text === undefined) return; const r = runTool(tool, text !== undefined ? { text } : { files: [file!] }, options); let on = true;
    r.promise.then((o) => on && set(o)).catch(() => {}); return () => { on = false; r.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, file, text]);
  return out;
}
const clip = (t: string | undefined, n: number) => (t ?? "").split("\n").slice(0, n).join("\n");

/* ---------- how it works ---------- */
function MiniWheel() {
  const [a, setA] = useState(-1), [on, setOn] = useState(false), items = wheelFor("image").actions;
  useEffect(() => { setOn(true); setA(0); }, []);
  useEffect(() => { if (matchMedia("(prefers-reduced-motion: reduce)").matches) return; const id = setInterval(() => setA((x) => (x + 1) % items.length), 1300); return () => clearInterval(id); }, [items.length]);
  return <div className="mini-wheel">{on && <Wheel items={items} center="IMAGE" active={a} onActive={setA} onPick={() => {}} size={236} />}</div>;
}
function HowItWorks({ mac }: { mac: boolean }) {
  return (
    <section className="l-sec" id="how">
      <h2 className="h2">how it works.</h2>
      <p className="l-p">three moves, no app to open. it runs on whatever file you already have selected.</p>
      <div className="l-steps">
        <article className="soft"><div className="pv pv-select" aria-hidden="true">{["jpg", "pdf", "csv"].map((e, i) => <span key={e} className="pv-file" data-on={i === 0}><span className="fi-doc" style={{ ["--ext" as string]: ["#2f8f5b", "#d6453d", "#2f8f5b"][i] }}><i>{e.toUpperCase()}</i></span></span>)}</div><h3><b>1</b> select a file</h3><p>in finder, explorer or files. one file or many.</p></article>
        <article className="soft"><div className="pv pv-keys" aria-hidden="true"><Keys mac={mac} /></div><h3><b>2</b> press the shortcut</h3><p>the wheel opens right at your cursor, over whatever you are doing.</p></article>
        <article className="soft"><div className="pv"><MiniWheel /></div><h3><b>3</b> pick a move</h3><p>the moves depend on the file. the result lands next to the original.</p></article>
      </div>
    </section>
  );
}

/* ---------- works in any file manager ---------- */
const MANAGERS = {
  macos: { name: "Finder", title: "Documents" }, windows: { name: "Explorer", title: "Documents" }, linux: { name: "Files", title: "Documents" },
} as const;
function Managers({ mac }: { mac: boolean }) {
  const [os, setOs] = useState<Os>("macos"); const m = MANAGERS[os];
  return (
    <section className="l-sec" id="managers">
      <h2 className="h2">any file manager.</h2>
      <p className="l-p">gizmobit does not replace your file manager. it sits on top of finder, explorer and files, and reaches the file you have selected.</p>
      <div className="l-mgr">
        <div className="soft l-mgr-win">
          <div className="seg-pill" role="tablist" aria-label="File manager">
            {OS.map(([k]) => <button key={k} role="tab" aria-selected={os === k} onClick={() => setOs(k)}>{MANAGERS[k].name}</button>)}
          </div>
          <div className="xwin" data-os={os} aria-hidden="true">
            <div className="xbar">{os === "macos" && <span className="lights"><i /><i /><i /></span>}<b>{m.title}</b>{os === "windows" && <span className="wincap"><i>–</i><i>▢</i><i>×</i></span>}{os === "linux" && <span className="wincap"><i>×</i></span>}</div>
            <div className="xbody">{[["jpg", "#2f8f5b", "studio-shoot-04"], ["pdf", "#d6453d", "quarterly-review"], ["json", "#c98a14", "project"], ["csv", "#2f8f5b", "team"]].map(([e, c, n], i) => <span key={n} className="xf" data-on={i === 0}><span className="fi-doc" style={{ ["--ext" as string]: c }}><i>{e!.toUpperCase()}</i></span><em>{n}.{e}</em></span>)}</div>
          </div>
        </div>
        <div className="l-trig">
          <article className="soft"><div className="pv-t"><Keys mac={mac} /></div><h3>shortcut</h3><p>select, press, done. works in any app that has a selection.</p></article>
          <article className="soft"><div className="pv-t"><div className="mini-ctx"><span>Open</span><span>Get Info</span><b><LogoMark size={14} />Open in Gizmobit</b></div></div><h3>right-click</h3><p>every file gets a gizmobit entry in its context menu.</p></article>
          <article className="soft"><div className="pv-t"><span className="drag-chip"><span className="fi-doc" style={{ ["--ext" as string]: "#2f8f5b" }}><i>JPG</i></span></span><kbd className="w">shift</kbd></div><h3>drag + hold shift</h3><p>drag a file anywhere and hold shift. the wheel opens under your hand.</p></article>
        </div>
      </div>
    </section>
  );
}

/* ---------- tool bento ---------- */
function Bento() {
  const s = useSamples(), by = (n: string) => s?.find((x) => x.file.name === n)?.file, dec = (f?: FileInput) => (f ? new TextDecoder().decode(f.bytes) : undefined);
  const img = by("studio-shoot-04.jpg"), pdf = by("quarterly-review.pdf"), json = by("project.json"), csv = by("team.csv");
  const c = useToolOut("image-compressor", img, { quality: 55, format: "auto", maxWidth: 0 });
  const j = useToolOut("json-formatter", json, { mode: "format", indent: "2", sort: false }, dec(json));
  const sp = useToolOut("pdf-split", pdf, { every: 1 });
  const cj = useToolOut("csv-to-json", csv, { delimiter: ",", header: true }, dec(csv));
  const h = useToolOut("file-checksum", csv);
  const after = c?.files?.reduce((n, f) => n + f.bytes.length, 0), before = img?.size;
  return (
    <section className="l-sec" id="tools">
      <h2 className="h2">{tools.length} tools, one wheel.</h2>
      <p className="l-p">the moves are real tools, not stubs. the previews below were produced just now, in your browser, from sample files.</p>
      <div className="l-bento">
        <article className="soft b-compress"><header><Chip icon="compress">compress</Chip><span className="faint">images</span></header>
          <div className="cmp"><div><small>before</small><b className="num">{before ? formatBytes(before) : "…"}</b><i style={{ width: "100%" }} /></div><div><small>after</small><b className="num">{after && before ? formatBytes(after) : "…"}</b><i className="on" style={{ width: after && before ? `${Math.max(6, (after / before) * 100)}%` : "0%" }} /></div></div>
          <p>{after && before ? `${Math.max(0, Math.round((1 - after / before) * 100))}% smaller at quality 55, same dimensions.` : "compressing a sample photo…"}</p></article>
        <article className="soft b-json"><header><Chip icon="developer">format json</Chip><span className="faint">developer</span></header>
          <pre className="code" aria-label="Formatted JSON">{clip(j?.text, 9) || "formatting…"}</pre></article>
        <article className="soft b-pdf"><header><Chip icon="split">split pdf</Chip><span className="faint">pdf</span></header>
          <ul className="outs">{(sp?.files ?? []).slice(0, 3).map((f) => <li key={f.name}><span className="fi-doc" style={{ ["--ext" as string]: "#d6453d" }}><i>PDF</i></span><span>{f.name}</span><small className="num">{formatBytes(f.bytes.length)}</small></li>)}{!sp && <li className="faint">splitting…</li>}</ul></article>
        <article className="soft b-csv"><header><Chip icon="data">csv to json</Chip><span className="faint">data</span></header><pre className="code">{clip(cj?.text, 7) || "converting…"}</pre></article>
        <article className="soft b-hash"><header><Chip icon="hash">checksum</Chip><span className="faint">files</span></header><pre className="code wrap">{clip(h?.text, 3) || "hashing…"}</pre></article>
        <article className="soft b-cats"><header><b>across {categories.length} categories</b></header>
          <div className="cats">{categories.map((cat) => <span key={cat} className="l-chip"><PixelIcon name={CATEGORY_META[cat].icon} size={16} />{CATEGORY_META[cat].name.toLowerCase()}<small className="num">{(counts as Record<string, number>)[cat] ?? ""}</small></span>)}</div></article>
      </div>
    </section>
  );
}

/* ---------- privacy ---------- */
function Privacy() {
  return (
    <section className="l-sec" id="privacy">
      <div className="soft l-priv">
        <div className="priv-copy"><h2 className="h2">everything stays on your device.</h2><p className="l-p">no uploads, no account, no tracking. every tool is marked as local or not, and the files you drop never leave your machine.</p>
          <ul className="ticks">{["no account or sign-up", "files are processed on this device", "open source, so you can check"].map((t) => <li key={t}><PixelIcon name="check" size={16} />{t}</li>)}</ul></div>
        <svg className="priv-art" viewBox="0 0 320 240" role="img" aria-label="A file stays inside your device, and a cloud outside is crossed out">
          <rect x="20" y="40" width="200" height="170" rx="26" fill="var(--app)" stroke="var(--edge)" strokeWidth="2" /><text x="40" y="74" className="svg-t">your device</text>
          <g transform="translate(70 96)"><rect width="76" height="92" rx="14" fill="var(--accent)" /><path d="M20 30h36M20 46h36M20 62h22" stroke="var(--on-accent)" strokeWidth="6" strokeLinecap="round" /></g>
          <g transform="translate(200 18)" opacity="0.9"><path d="M30 64h62a22 22 0 0 0 2-44 30 30 0 0 0-58-6 26 26 0 0 0-6 50z" fill="var(--control)" /><path d="M10 78 110 6" stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" /></g>
          <path d="M226 118c26 10 40 30 40 56" stroke="var(--ink-3)" strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round" fill="none" />
        </svg>
      </div>
    </section>
  );
}

export function Landing() {
  const [menu, setMenu] = useState(false), [os, setOs] = useState<Os>("macos");
  useEffect(() => {
    if (desktop()) { location.replace("/home/"); return; }   // the landing is for the web; the native app opens straight into the product
    applyTheme(); document.documentElement.dataset.ready = "1";
    const p = navigator.userAgent; setOs(/Windows/.test(p) ? "windows" : /Linux|X11/.test(p) && !/Android/.test(p) ? "linux" : "macos");
  }, []);
  const osName = OS.find(([k]) => k === os)![1], mac = os === "macos";
  return (
    <div className="landing">
      <header className="l-nav">
        <Link href="/" className="l-logo" aria-label="Gizmobit home"><LogoMark size={30} /><b>gizmobit</b></Link>
        <nav aria-label="Main"><Link href="/download/">download</Link><Link href="/tools/">tools</Link><Link href="/workflows/">workflows</Link><Link href="/home/" className="l-pill-dark">open app</Link></nav>
      </header>

      <section className="l-hero">
        <p className="l-avail">available on <span>macos</span> · <span>windows</span> · <span>linux</span> · <span>web</span></p>
        <h1><span>your files,</span><LogoMark size={96} /><span>in one move</span></h1>
        <p className="l-sub">select any file, press a shortcut, and a wheel of moves opens right where you are. <Chip icon="compress">compress</Chip> <Chip icon="convert">convert</Chip> <Chip icon="crop">crop</Chip> or <Chip icon="split">split</Chip> it without opening an app. nothing gets uploaded.</p>
        <div className="l-cta">
          <div className="l-split"><Link className="l-btn l-btn-dark" href="/download/"><PixelIcon name="download" size={18} />download for {osName.toLowerCase()}</Link><button className="l-btn l-btn-dark l-caret" aria-label="Other platforms" aria-expanded={menu} onClick={() => setMenu(!menu)}><PixelIcon name="arrowDown" size={18} /></button>
            {menu && <div className="l-menu" role="menu">{OS.map(([k, n]) => <Link key={k} role="menuitem" href="/download/" onClick={() => setMenu(false)}>{n}</Link>)}</div>}</div>
          <Link className="l-btn l-btn-soft" href="/home/">open on the web</Link>
        </div>
        <p className="l-note">free and open source · {tools.length} tools · no sign-up</p>
      </section>

      <section className="l-stage" aria-label="Demo"><div className="l-panel"><ArtCanvas kind="horizon" /><MacDemo /></div></section>

      <HowItWorks mac={mac} />
      <Managers mac={mac} />
      <Bento />
      <Privacy />

      <section className="l-big" aria-label="Local"><span className="pxg">local.</span><p className="l-p">open source under the mit licence. read it, change it, add a tool.{repo && <> <Link className="ul" href={repo}>view the source</Link></>}</p></section>

      <section className="l-cta-band"><ArtCanvas kind="waves" /><div className="band-in"><LogoMark size={64} /><h2 className="h2">get gizmobit.</h2>
        <div className="l-cta"><Link className="l-btn l-btn-light" href="/download/"><PixelIcon name="download" size={18} />download</Link><Link className="l-btn l-btn-ghost-light" href="/home/">open on the web</Link></div></div></section>

      <footer className="l-foot"><span className="l-logo"><LogoMark size={22} /><b>gizmobit</b></span><span className="faint">mit licensed · free, local, open source</span></footer>
    </div>
  );
}
