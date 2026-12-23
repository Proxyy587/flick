"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Reveal } from "./reveal";
import { FinalCta, OS, SiteFooter, SiteNav, repo, useOs, type Os } from "./marketing";
import { PixelIcon } from "./pixel";
import { applyTheme } from "@/lib/store";
import { desktop } from "@/lib/platform";
import { RELEASES_URL, pick, useInstallers } from "@/lib/releases";
import { BRAND } from "@/lib/brand";

/** Honest status per platform. Installers are not published yet; what exists is stated plainly. */
const CARDS: Record<Os, { name: string; state: "tested" | "untested"; label: string; blurb: string; points: string[] }> = {
  macos: { name: "macOS", state: "tested", label: "tested on Apple silicon", blurb: "Download the .dmg, open it, and drag Flick into Applications.", points: ["native file dialogs and a menu-bar tray", "global shortcut opens the ring on your selection", "right-click and edge-dock entries (beta)"] },
  windows: { name: "Windows", state: "untested", label: "built in CI, untested", blurb: "Download the .exe and double-click it. The installer does the rest.", points: ["same tools and the same window", "context-menu entries come with the installer", "report what breaks and it gets fixed"] },
  linux: { name: "Linux", state: "untested", label: "built in CI, untested", blurb: "Download the AppImage, make it executable, and run it. A .deb is on the releases page.", points: ["same tools and the same window", "file-manager actions are planned", "report what breaks and it gets fixed"] },
};
/** The one-time steps after downloading. The installers are not signed by Apple or Microsoft, so each system asks once. */
const FIRST_OPEN: Record<Os, string[]> = {
  macos: ["Open the .dmg and drag Flick into Applications.", "Open Flick. macOS says it could not verify it: click Done, not Move to Trash.", "Open System Settings, then Privacy & Security, scroll down and click Open Anyway.", "For the wheel to see your selected files, switch Flick on under Privacy & Security, Accessibility."],
  windows: ["Run the downloaded .exe.", "If Windows protected your PC appears, click More info, then Run anyway.", "Finish the installer and open Flick from the Start menu."],
  linux: ["Make the AppImage executable: chmod +x Flick*.AppImage", "Run it. A .deb and .rpm are on the releases page."],
};
const BUILD = [`git clone ${repo}.git`, "cd flick", "pnpm install", "pnpm --filter @flick/desktop tauri build"];
const FAQ = [
  ["Is it free?", `Yes. ${BRAND.name} is MIT licensed, with no account and no trial timer.`],
  ["Does it upload my files?", "No. Every tool runs on your device, in the app or in your browser. The app makes no network calls for tools."],
  ["Windows or macOS says it is unrecognised.", "The installers are not code-signed yet. On Windows choose More info, then Run anyway. On a Mac, click Done (not Move to Trash), open System Settings, Privacy & Security, and press Open Anyway. You only do this once."],
  ["What does the desktop app add?", "A global shortcut and a ring of moves on your selection, native file dialogs, right-click entries and batch jobs. The tools themselves are the same."],
] as const;

export function DownloadPage() {
  const os = useOs(), links = useInstallers(), [copied, setCopied] = useState(false);
  useEffect(() => { if (desktop()) { location.replace("/home/"); return; } applyTheme(); document.documentElement.dataset.ready = "1"; }, []);
  const copy = async () => { try { await navigator.clipboard.writeText(BUILD.join("\n")); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* clipboard blocked */ } };
  return (
    <div className="landing" id="main">
      <SiteNav current="download" />
      <section className="dl-hero">
        <p className="l-badge">{links.version ? `version ${links.version} · ` : ""}beta · free · no account</p>
        <h1>download {BRAND.lower}.</h1>
        <p className="l-sub">the same tools in a native window, plus a shortcut that opens the ring on whatever file you have selected.</p>
        <div className="l-cta"><a className="l-btn l-btn-white" href={pick(links, os)} rel="noopener"><PixelIcon name="download" size={16} />Download for {CARDS[os].name}{os === "macos" ? " (.dmg)" : os === "windows" ? " (.exe)" : ""}</a><Link className="l-btn l-btn-soft" href="/home/">use it on the web</Link></div>
        <p className="l-note">{os === "macos" ? "for Apple silicon. " : ""}no terminal, no GitHub account needed.</p>
      </section>

      <section className="l-sec dl-first" id="first-open" aria-label="Opening it the first time">
        <h2 className="h2">opening it the first time.</h2>
        <p className="l-p">{os === "linux" ? "two steps." : `the app is free and not yet signed with ${os === "windows" ? "Microsoft" : "Apple"}, so your computer asks you once.`}</p>
        <ol className="dl-steps">{FIRST_OPEN[os].map((s) => <li key={s}>{s}</li>)}</ol>
      </section>

      <Reveal className="dl-os">
        {OS.map(([k]) => { const c = CARDS[k]; return (
          <article key={k} id={k} className="dl-card" data-you={k === os}>
            <header><h2>{c.name}</h2><span className="dl-state" data-s={c.state}><i />{c.label}</span></header>
            <p>{c.blurb}</p>
            <div className="dl-get">{k === "macos" && <><a className="l-btn l-btn-dark" href={pick(links, k)} rel="noopener"><PixelIcon name="download" size={16} />Apple silicon (.dmg)</a><a className="l-btn l-btn-soft" href={links.macIntel ?? RELEASES_URL} rel="noopener">Intel (.dmg)</a></>}{k === "windows" && <><a className="l-btn l-btn-dark" href={pick(links, k)} rel="noopener"><PixelIcon name="download" size={16} />Installer (.exe)</a></>}{k === "linux" && <a className="l-btn l-btn-dark" href={pick(links, k)} rel="noopener"><PixelIcon name="download" size={16} />AppImage</a>}</div>
            <ul>{c.points.map((p) => <li key={p}>{p}</li>)}</ul>
          </article>); })}
      </Reveal>

      <Reveal as="section" className="dl-build" id="build">
        <div className="dl-build-in">
          <div><h2>for developers: build it yourself.</h2><p>you need Node, pnpm and Rust. the command below builds the desktop app for the machine you run it on.</p>{repo && <p><Link className="ul" href={repo}>source on github</Link></p>}</div>
          <div className="dl-term"><button type="button" onClick={copy}>{copied ? "copied" : "copy"}</button>{BUILD.map((l) => <div key={l}><b>$ </b>{l}</div>)}</div>
        </div>
      </Reveal>

      <Reveal as="section" className="l-sec" id="adds">
        <div className="l-feat-head"><h2 className="h2">what the app adds.</h2><p className="l-p">the tools are the same as on the web. the app puts them where your files already are. the ring only appears outside the app, never inside it.</p></div>
        <div className="l-feat-grid">
          <article className="fcard"><h3>a shortcut on your selection</h3><p>select a file in any app, press the shortcut, and the ring of moves opens.</p>
            <div className="fcard-in dl-mini"><div className="dl-keys"><kbd>⌘</kbd><kbd>⇧</kbd><kbd className="w">space</kbd></div><small className="mono">opens the ring on the selected file</small></div></article>
          <article className="fcard"><h3>right-click, anywhere</h3><p>file managers get an entry per move. beta, not yet tested by hand.</p>
            <div className="fcard-in dl-mini"><ul className="dl-menu" aria-hidden="true"><li className="dim">Open</li><li className="dim">Get Info</li><li data-on="true">Compress with Flick</li><li>Convert with Flick</li><li>Crop with Flick</li></ul></div></article>
          <article className="fcard"><h3>an edge dock</h3><p>a thin tab on the screen edge. drag any file onto it and the ring opens. beta.</p>
            <div className="fcard-in dl-mini"><div className="dl-screen" aria-hidden="true"><i /><span className="mono">drop on the tab</span></div></div></article>
          <article className="fcard"><h3>batch jobs</h3><p>run a move on many files at once, with a progress bar per file.</p>
            <div className="fcard-in dl-mini"><ul className="dl-jobs" aria-hidden="true">{[["photo-01.jpg", 100], ["photo-02.jpg", 64], ["photo-03.jpg", 18]].map(([n, v]) => <li key={n}><span className="mono">{n}</span><i><b style={{ width: `${v}%` }} /></i></li>)}</ul></div></article>
        </div>
      </Reveal>

      <Reveal as="section" className="l-sec dl-faq" id="faq">
        <h2 className="h2">good to know.</h2>
        <div className="acc">{FAQ.map(([q, a], i) => <details key={q} name="faq" open={i === 0}><summary>{q}<i aria-hidden="true" /></summary><p>{a}</p></details>)}</div>
      </Reveal>

      <FinalCta><h2 className="h2">or just start now.</h2><p>no install. drop a file and pick a move.</p><div className="l-cta"><Link className="l-btn l-btn-white" href="/home/">open on the web</Link></div></FinalCta>
      <SiteFooter />
    </div>
  );
}
