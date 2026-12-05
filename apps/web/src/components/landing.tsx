"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { FileInput, Options, ToolOutput } from "@gizmobit/core";
import { PixelIcon } from "./pixel";
import { Wheel } from "./wheel";
import { LogoMark } from "./logo";
import { Scene, EdgeStrip } from "./landing-art";
import { MacDemo, useSamples } from "./landing-demo";
import { Reveal } from "./reveal";
import { DownloadSplit, OS, SiteFooter, SiteNav, repo, useOs, type Os } from "./marketing";
import { applyTheme } from "@/lib/store";
import { categories, tools, toolIcon } from "@/lib/catalog";
import { wheelFor } from "@/lib/actions";
import { runTool } from "@/lib/runner";
import { desktop } from "@/lib/platform";
import { formatBytes } from "@/lib/format";
import { BRAND } from "@/lib/brand";

export { Logo } from "./logo";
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

/* ---------- how it works (dark band with dithered edges) ---------- */
export function StaticWheel() {
  const [on, setOn] = useState(false), items = wheelFor("image").actions;
  useEffect(() => setOn(true), []);
  return <div className="l-wheel" aria-hidden="true" inert>{on && <Wheel items={items} center="IMAGE" active={1} onActive={() => {}} onPick={() => {}} size={248} />}</div>;
}
function HowItWorks({ mac }: { mac: boolean }) {
  return (
    <section className="l-band l-dark" id="how">
      <EdgeStrip side="top" />
      <Reveal className="l-band-in">
        <div className="l-how">
          <h2 className="h2">Three moves, no app to open.</h2>
          <ol className="l-steps">
            <li><span className="chip">01</span><div><h3>Select a file</h3><p>In Finder, Explorer or Files. One file or many.</p></div></li>
            <li><span className="chip">02</span><div><h3>Press the shortcut</h3><p>Or right-click, or drag and hold shift. <Keys mac={mac} /></p></div></li>
            <li><span className="chip">03</span><div><h3>Pick a move</h3><p>The ring shows what fits that file. The result lands next to the original.</p></div></li>
          </ol>
        </div>
        <StaticWheel />
      </Reveal>
      <EdgeStrip side="bottom" />
    </section>
  );
}

/* ---------- works in any file manager ---------- */
const MANAGERS = { macos: { name: "Finder", title: "Documents" }, windows: { name: "Explorer", title: "Documents" }, linux: { name: "Files", title: "Documents" } } as const;
const FILES = [["jpg", "#2f8f5b", "studio-shoot-04"], ["pdf", "#d6453d", "quarterly-review"], ["json", "#c98a14", "project"], ["csv", "#2f8f5b", "team"]] as const;
function Managers({ mac }: { mac: boolean }) {
  const [os, setOs] = useState<Os>("macos"); const m = MANAGERS[os];
  return (
    <Reveal as="section" className="l-sec" id="managers">
      <h2 className="h2">Works in any file manager.</h2>
      <p className="l-p">{BRAND.name} sits on top of Finder, Explorer and Files. It reaches whichever file you have selected.</p>
      <div className="l-mgr">
        <div className="card l-mgr-win">
          <div className="seg" role="tablist" aria-label="File manager">
            {OS.map(([k]) => <button key={k} role="tab" aria-selected={os === k} onClick={() => setOs(k)}>{MANAGERS[k].name}</button>)}
          </div>
          <div className="xwin" data-os={os} aria-hidden="true">
            <div className="xbar">{os === "macos" && <span className="lights"><i /><i /><i /></span>}<b>{m.title}</b>{os === "windows" && <span className="wincap"><i>–</i><i>▢</i><i>×</i></span>}{os === "linux" && <span className="wincap"><i>×</i></span>}</div>
            <div className="xbody">{FILES.map(([e, c, n], i) => <span key={n} className="xf" data-on={i === 0}><span className="fi-doc" style={{ ["--ext" as string]: c }}><i>{e.toUpperCase()}</i></span><em>{n}.{e}</em></span>)}</div>
          </div>
        </div>
        <ul className="l-trig">
          <li><h3>Shortcut</h3><p>Select, press <Keys mac={mac} />, done. Works in any app with a selection.</p></li>
          <li><h3>Right-click</h3><p>Every file gets an Open in {BRAND.name} entry in its context menu.</p></li>
          <li><h3>Drag and hold shift</h3><p>Drag a file anywhere and hold <kbd>shift</kbd>. The ring opens under your hand.</p></li>
        </ul>
      </div>
    </Reveal>
  );
}

/* ---------- features: four grey cards, each with a real preview (layout inspired by dusk.bot; own content) ---------- */
function Features() {
  const s = useSamples(), by = (n: string) => s?.find((x) => x.file.name === n)?.file, dec = (f?: FileInput) => (f ? new TextDecoder().decode(f.bytes) : undefined);
  const img = by("studio-shoot-04.jpg"), pdf = by("quarterly-review.pdf"), json = by("project.json");
  const c = useToolOut("image-compressor", img, { quality: 55, format: "auto", maxWidth: 0 });
  const j = useToolOut("json-formatter", json, { mode: "format", indent: "2", sort: false }, dec(json));
  const sp = useToolOut("pdf-split", pdf, { every: 1 });
  const after = c?.files?.reduce((n, f) => n + f.bytes.length, 0), before = img?.size, ok = !!(after && before);
  return (
    <Reveal as="section" className="l-sec l-feat" id="tools">
      <div className="l-feat-head"><h2 className="h2">work with every file, not one app at a time.</h2><p className="l-p">{tools.length} tools in {categories.length} categories. These previews were produced just now, in your browser, from sample files.</p></div>
      <div className="l-feat-grid">
        <article className="fcard"><h3>see the saving before you keep it</h3><p>compress an image and read the real before and after, in bytes.</p>
          <div className="fcard-in"><header><span><PixelIcon name="compress" size={16} />studio-shoot-04.jpg</span><small className="mono">local</small></header>
            <div className="cmp"><div><span>before</span><b className="mono">{before ? formatBytes(before) : "…"}</b><i style={{ width: "100%" }} /></div><div><span>after</span><b className="mono">{ok ? formatBytes(after!) : "…"}</b><i className="on" style={{ width: ok ? `${Math.max(6, (after! / before!) * 100)}%` : "0%" }} /></div></div></div></article>
        <article className="fcard"><h3>chain moves into a workflow</h3><p>save a recipe once, then run it on any batch of files.</p>
          <div className="fcard-in"><header><span><PixelIcon name="flow" size={16} />tidy photos</span><small className="mono">3 steps</small></header>
            <ol className="flow">{[["resize", "resize", "max 1600 px"], ["compress", "compress", "quality 70"], ["convert", "convert", "to jpg, auto"]].map(([ic, n, d], i) => <li key={n}><span className="fl-n mono">{i + 1}</span><PixelIcon name={ic as "resize"} size={16} /><b>{n}</b><small className="mono">{d}</small></li>)}</ol></div></article>
        <article className="fcard"><h3>read and fix data in place</h3><p>format, validate and convert text and data without leaving the page.</p>
          <div className="fcard-in"><header><span><PixelIcon name="developer" size={16} />project.json</span><small className="mono">formatted</small></header><pre className="code" aria-label="Formatted JSON">{clip(j?.text, 7) || "…"}</pre></div></article>
        <article className="fcard"><h3>split a pdf in one go</h3><p>every page becomes its own file, named and ready to save.</p>
          <div className="fcard-in"><header><span><PixelIcon name="split" size={16} />quarterly-review.pdf</span><small className="mono">{sp?.files?.length ?? "…"} files</small></header>
            <ul className="outs">{(sp?.files ?? []).slice(0, 3).map((f) => <li key={f.name}><span className="mono">{f.name}</span><small className="mono">{formatBytes(f.bytes.length)}</small></li>)}{!sp && <li><span className="mono">…</span></li>}</ul></div></article>
      </div>
    </Reveal>
  );
}

/* ---------- the tape: every real tool, scrolling ---------- */
function Tape() {
  const [paused, setPaused] = useState(false);
  const row = tools.map((t) => <span key={t.id} className="tape-i"><span className="ico" data-cat={t.category}><PixelIcon name={toolIcon(t)} size={16} /></span>{t.name.toLowerCase()}</span>);
  return (
    <section className="l-tapesec" aria-label="Every tool">
      <div className="l-sec l-tape-head"><h2 className="h2">bring the file you already have.</h2></div>
      <div className="tape" data-paused={paused} aria-hidden="true"><div className="tape-track">{row}{row}</div></div>
      <div className="l-sec l-tape-cols">
        <p>drop in a photo, a pdf, a spreadsheet export or a json blob. {BRAND.name} reads the real type, not just the name.</p>
        <p>then pick a move from the ring or the list. every tool runs on your device.</p>
        <p><Link className="ul" href="/tools/">browse all {tools.length} tools</Link><button className="tape-pause mono" onClick={() => setPaused(!paused)} aria-pressed={paused}>{paused ? "play the tape" : "pause the tape"}</button></p>
      </div>
    </section>
  );
}

/* ---------- free ---------- */
function Free() {
  return (
    <Reveal as="section" className="l-sec l-free" id="free">
      <p className="l-free-top">{BRAND.lower} is</p>
      <div className="l-free-word pixel" aria-label="free">free</div>
      <ul className="l-free-list"><li><i />$0, no account</li><li><i />every tool, no limits</li><li><i />runs on your own device</li></ul>
    </Reveal>
  );
}

function Closing() {
  return (
    <Reveal as="section" className="l-sec l-two" id="privacy">
      <div><h2 className="h2">Stays on your device.</h2><p className="l-p">No uploads, no account, no tracking. Files you drop are processed here and never leave your machine. Every tool says whether it runs locally.</p></div>
      <div><h2 className="h2">Open source.</h2><p className="l-p">MIT licensed. Read it, change it, add a tool.{repo && <> <Link className="ul" href={repo}>View the source</Link></>}</p></div>
    </Reveal>
  );
}

const TRUST = [["Runs on your device", "Files are processed locally. Nothing is uploaded."], ["No account", "Open it and go. No sign-up, no email."], ["Open source", "MIT licensed, so you can check every claim."]] as const;

export function Landing() {
  const os = useOs();
  useEffect(() => {
    if (desktop()) { location.replace("/home/"); return; }   // the landing is for the web; the native app opens straight into the product
    applyTheme(); document.documentElement.dataset.ready = "1";
  }, []);
  const mac = os === "macos";
  return (
    <div className="landing">
      <section className="l-hero">
        <SiteNav />
        <div className="l-hero-in">
          <p className="l-badge">available on <b>macos</b><i>·</i><b>windows</b><i>·</i><b>linux</b><i>·</i><b>web</b></p>
          <h1>{BRAND.lower} a file, <LogoMark size={72} /> pick a move.</h1>
          <p className="l-sub">select any file, press a shortcut, and a ring of moves opens right where you are. <span className="l-chip"><PixelIcon name="compress" size={16} />compress</span>, <span className="l-chip"><PixelIcon name="convert" size={16} />convert</span>, <span className="l-chip"><PixelIcon name="crop" size={16} />crop</span> or <span className="l-chip"><PixelIcon name="split" size={16} />split</span> it without opening an app.</p>
          <div className="l-cta"><DownloadSplit os={os} />{repo ? <Link className="l-btn l-btn-soft" href={repo}>star on github</Link> : <Link className="l-btn l-btn-soft" href="/home/">open on the web</Link>}</div>
          <p className="l-note">free and open source. nothing is uploaded.</p>
        </div>
        <div className="l-panel"><Scene kind="sky" /><div className="l-demo-wrap"><MacDemo /></div></div>
      </section>

      <Reveal as="section" className="l-sec l-trustsec" aria-label="Why it is safe">
        <ul className="l-trust">{TRUST.map(([t, d]) => <li key={t}><PixelIcon name="check" size={14} /><div><b>{t}</b><span>{d}</span></div></li>)}</ul>
      </Reveal>

      <HowItWorks mac={mac} />
      <Features />
      <Tape />
      <Managers mac={mac} />
      <Free />
      <Closing />

      <section className="l-final" aria-label="Download">
        <Scene kind="sky" />
        <Reveal className="l-final-in"><h2 className="h2">flick your first file.</h2><p className="l-sub">it could be working in two minutes. free on your own device.</p><div className="l-cta"><DownloadSplit os={os} /><Link className="l-btn l-btn-white-soft" href="/home/">open on the web</Link></div></Reveal>
      </section>
      <SiteFooter />
    </div>
  );
}
