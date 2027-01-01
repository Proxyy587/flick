"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { FileInput, Options, ToolOutput } from "@flick/core";
import { PixelIcon } from "./pixel";
import { Wheel } from "./wheel";
import { LogoMark } from "./logo";
import { MacDemo, useSamples } from "./landing-demo";
import { Reveal } from "./reveal";
import { Scene } from "./landing-art";
import { CountUp, DownloadSplit, Eyebrow, FinalCta, OS, ScrollPanel, SiteFooter, SiteNav, useOs, type Os } from "./marketing";
import { applyTheme } from "@/lib/store";
import { categories, tools, toolIcon } from "@/lib/catalog";
import { popularTools } from "@/lib/popular";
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
/** A shimmering bar shown while a preview is still being made. Never literal placeholder text. */
const Sk = ({ w = 56, h = 12 }: { w?: number | string; h?: number }) => <span className="skeleton" role="img" aria-label="loading" style={{ display: "inline-block", width: w, height: h, verticalAlign: "middle" }} />;
const clip = (t: string | undefined, n: number) => (t ?? "").split("\n").slice(0, n).join("\n");

/* ---------- how it works (dark band with dithered edges) ---------- */
export function StaticWheel() {
  const [on, setOn] = useState(false), items = wheelFor("image").actions;
  useEffect(() => setOn(true), []);
  return <div className="l-wheel" aria-hidden="true" inert>{on && <Wheel items={items} center="IMAGE" active={1} onActive={() => {}} onPick={() => {}} size={248} />}</div>;
}
function HowItWorks({ mac }: { mac: boolean }) {
  return (
    <div className="l-bleed l-bleed-blue"><Reveal as="section" className="l-sec" id="how">
      <Eyebrow n="01" label="HOW IT WORKS" tag="3 STEPS" />
      <div className="l-feat-head"><h2 className="h2">three moves, no app to open.</h2><p className="l-p">select a file, press the shortcut, pick a move. the result lands next to the original.</p></div>
      <div className="l-how-card">
        <ol className="l-steps">
          <li><span className="chip">01</span><div><h3>select a file</h3><p>in Finder, Explorer or Files. one file or many.</p></div></li>
          <li><span className="chip">02</span><div><h3>press the shortcut</h3><p>or right-click, or drag and hold shift{mac ? ", or tap fn + shift" : ""}. <Keys mac={mac} /></p></div></li>
          <li><span className="chip">03</span><div><h3>pick a move</h3><p>the ring shows only what fits that file.</p></div></li>
        </ol>
        <StaticWheel />
      </div>
    </Reveal></div>
  );
}

/* ---------- works in any file manager ---------- */
const MANAGERS = { macos: { name: "Finder", title: "Documents" }, windows: { name: "Explorer", title: "Documents" }, linux: { name: "Files", title: "Documents" } } as const;
const FILES = [["jpg", "#2f8f5b", "studio-shoot-04"], ["pdf", "#d6453d", "quarterly-review"], ["json", "#c98a14", "project"], ["csv", "#2f8f5b", "team"]] as const;
function Managers({ mac }: { mac: boolean }) {
  const [os, setOs] = useState<Os>("macos"); const m = MANAGERS[os];
  return (
    <Reveal as="section" className="l-sec" id="managers">
      <Eyebrow n="04" label="DESKTOP" tag="FINDER · EXPLORER · FILES" />
      <div className="l-feat-head"><h2 className="h2">works in any file manager.</h2><p className="l-p">{BRAND.name} sits on top of Finder, Explorer and Files. it reaches whichever file you have selected.</p></div>
      <div className="l-how-card l-mgr">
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
          <li><h3>Drag and hold shift</h3><p>Drag a file anywhere and hold <kbd>shift</kbd>. The ring opens under your hand. Pick another key if you like.</p></li>
          <li><h3>Put any tool on it</h3><p>Add the tools you reach for, from Settings or from the tool’s own page.</p></li>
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
      <Eyebrow n="02" label="TOOLS" tag={`${tools.length} TOOLS · RUN LOCALLY`} />
      <div className="l-feat-head"><h2 className="h2">work with every file, not one app at a time.</h2><p className="l-p">{tools.length} tools in {categories.length} categories, from full editors to one-click utilities, all listed. These previews were produced just now, in your browser, from sample files.</p></div>
      <div className="l-feat-grid">
        <article className="fcard"><div className="fcard-n mono"><span>COMPRESS</span><b>LOCAL</b></div><h3>see the saving before you keep it</h3><p>compress an image and read the real before and after, in bytes.</p>
          <div className="fcard-in"><header><span><PixelIcon name="compress" size={16} />studio-shoot-04.jpg</span><small className="mono">local</small></header>
            <div className="cmp"><div><span>before</span><b className="mono">{before ? formatBytes(before) : <Sk />}</b><i style={{ width: "100%" }} /></div><div><span>after</span><b className="mono">{ok ? formatBytes(after!) : <Sk />}</b><i className="on" style={{ width: ok ? `${Math.max(6, (after! / before!) * 100)}%` : "0%" }} /></div></div></div></article>
        <article className="fcard"><div className="fcard-n mono"><span>WORKFLOW</span><b>CHAINED</b></div><h3>chain moves into a workflow</h3><p>save a recipe once, then run it on any batch of files.</p>
          <div className="fcard-in"><header><span><PixelIcon name="flow" size={16} />tidy photos</span><small className="mono">3 steps</small></header>
            <ol className="flow">{[["resize", "resize", "max 1600 px"], ["compress", "compress", "quality 70"], ["convert", "convert", "to jpg, auto"]].map(([ic, n, d], i) => <li key={n}><span className="fl-n mono">{i + 1}</span><PixelIcon name={ic as "resize"} size={16} /><b>{n}</b><small className="mono">{d}</small></li>)}</ol></div></article>
        <article className="fcard"><div className="fcard-n mono"><span>DATA</span><b>LOCAL</b></div><h3>read and fix data in place</h3><p>format, validate and convert text and data without leaving the page.</p>
          <div className="fcard-in"><header><span><PixelIcon name="developer" size={16} />project.json</span><small className="mono">formatted</small></header><pre className="code" aria-label="Formatted JSON">{clip(j?.text, 7) || <><Sk w="70%" /><br /><Sk w="55%" /><br /><Sk w="62%" /><br /><Sk w="40%" /></>}</pre></div></article>
        <article className="fcard"><div className="fcard-n mono"><span>PDF</span><b>LOCAL</b></div><h3>split a pdf in one go</h3><p>every page becomes its own file, named and ready to save.</p>
          <div className="fcard-in"><header><span><PixelIcon name="split" size={16} />quarterly-review.pdf</span><small className="mono">{sp?.files?.length ?? 3} files</small></header>
            <ul className="outs">{(sp?.files ?? []).slice(0, 3).map((f) => <li key={f.name}><span className="mono">{f.name}</span><small className="mono">{formatBytes(f.bytes.length)}</small></li>)}{!sp && [0, 1, 2].map((i) => <li key={i}><Sk w="60%" /><Sk w={40} /></li>)}</ul></div></article>
      </div>
    </Reveal>
  );
}

/* ---------- the tape: every real tool, scrolling ---------- */
function Tape() {
  const [paused, setPaused] = useState(false);
  const row = popularTools(tools, 36).map((t) => <span key={t.id} className="tape-i"><span className="ico" data-cat={t.category}><PixelIcon name={toolIcon(t)} size={16} /></span>{t.name.toLowerCase()}</span>);
  return (
    <section className="l-tapesec" aria-label="Every tool">
      <div className="l-sec l-tape-head"><Eyebrow n="03" label="FILES" tag="DETECTED BY CONTENT" /><h2 className="h2">bring the file you already have.</h2></div>
      <div className="tape" data-paused={paused} aria-hidden="true"><div className="tape-track" style={{ ["--tape-s" as string]: `${36 * 22}s` }}>{row}{row}</div></div>
      <div className="l-sec l-tape-cols">
        <p>drop in a photo, a pdf, a spreadsheet export or a json blob. {BRAND.name} reads the real type, not just the name.</p>
        <p>then pick a move from the ring or the list. every tool runs on your device.</p>
        <p><Link className="ul" href="/tools/">browse all {tools.length} tools</Link><button className="tape-pause mono" onClick={() => setPaused(!paused)} aria-pressed={paused}>{paused ? "play the tape" : "pause the tape"}</button></p>
      </div>
    </section>
  );
}

const STATS = [["0", "UPLOADS", "Files are read, changed and saved on your device."], ["0", "ACCOUNTS", "Open it and go. No sign-up, no email."], [String(tools.length), "TOOLS", "Images, PDFs, data, code and text, with many small one-click utilities."], ["0", "ADS", "No ads and no pop-ups between you and your file."]] as const;

export function Landing() {
  const os = useOs();
  useEffect(() => {
    if (desktop()) { location.replace("/home/"); return; }   // the landing is for the web; the native app opens straight into the product
    applyTheme(); document.documentElement.dataset.ready = "1";
  }, []);
  const mac = os === "macos";
  return (
    <div className="landing" id="main">
      <SiteNav />
      <section className="l-hero">
        <div className="l-hero-in">
          <p className="l-badge"><b>free</b><i>·</i><b>no account</b><i>·</i><b>runs in your browser</b></p>
          <h1 className="pixel"><span>free file tools.</span><LogoMark size={72} /><span className="l-h1-2">no upload, no signup.</span></h1>
          <p className="l-sub">
            <span className="l-chip"><PixelIcon name="compress" size={16} />compress</span>, <span className="l-chip"><PixelIcon name="merge" size={16} />merge</span> or <span className="l-chip"><PixelIcon name="split" size={16} />split</span> files, <span className="l-chip"><PixelIcon name="convert" size={16} />convert</span> and <span className="l-chip"><PixelIcon name="crop" size={16} />crop</span> images, read text from a photo or record your screen. all on your own device.
          </p>
          <div className="l-cta"><DownloadSplit os={os} /><Link className="l-btn l-btn-soft" href="/home/"><PixelIcon name="globe" size={16} />start with a file</Link></div>
          <p className="l-note">no account, nothing uploaded. desktop app for macos, windows and linux (beta).</p>
        </div>
        <div className="l-panel-wrap"><ScrollPanel><Scene kind="sky" /><div className="mac-bar" aria-hidden="true"><LogoMark size={15} /><b>Finder</b><span>File</span><span>Edit</span><span>View</span><span>Go</span><i /><LogoMark size={15} /><span>Fri 9:41</span></div><div className="l-demo-wrap"><MacDemo /></div></ScrollPanel></div>
      </section>

      <Reveal as="section" className="l-sec l-trustsec" id="privacy" aria-label="Why it is safe">
        <ul className="l-stats">{STATS.map(([big, t, d]) => <li key={t}><span className="pixel"><CountUp to={big} /></span><b className="mono">{t}</b><small>{d}</small></li>)}</ul>
      </Reveal>

      <HowItWorks mac={mac} />
      <Features />
      <Tape />
      <Managers mac={mac} />

      <FinalCta><h2 className="h2">flick your first file.</h2><p>it could be working in two minutes. free on your own device.</p><div className="l-cta"><DownloadSplit os={os} /><Link className="l-btn l-btn-white-soft" href="/home/"><PixelIcon name="globe" size={16} />open in browser</Link></div></FinalCta>
      <SiteFooter />
    </div>
  );
}
