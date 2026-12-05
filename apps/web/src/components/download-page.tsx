"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Scene } from "./landing-art";
import { StaticWheel } from "./landing";
import { Reveal } from "./reveal";
import { OS, SiteFooter, SiteNav, repo, useOs, type Os } from "./marketing";
import { PixelIcon } from "./pixel";
import { applyTheme } from "@/lib/store";
import { desktop } from "@/lib/platform";
import { BRAND } from "@/lib/brand";

/** Honest status per platform. Installers are not published yet; what exists is stated plainly. */
const CARDS: Record<Os, { name: string; state: "tested" | "untested"; label: string; blurb: string; points: string[] }> = {
  macos: { name: "macOS", state: "tested", label: "tested on Apple silicon", blurb: "Builds and runs from source. The release workflow produces a .dmg.", points: ["native file dialogs and a menu-bar tray", "global shortcut opens the ring on your selection", "right-click and edge-dock entries (beta)"] },
  windows: { name: "Windows", state: "untested", label: "built in CI, untested", blurb: "Built by the CI workflow. It has not been run on a real Windows machine yet, so treat it as untested.", points: ["same tools and the same window", "context-menu entries come with the installer", "report what breaks and it gets fixed"] },
  linux: { name: "Linux", state: "untested", label: "built in CI, untested", blurb: "Built by the CI workflow as an AppImage and a .deb. Not yet run on a real Linux machine.", points: ["same tools and the same window", "file-manager actions are planned", "report what breaks and it gets fixed"] },
};
const BUILD = ["git clone <repo>", "cd gizmobit", "pnpm install", "pnpm --filter @gizmobit/desktop tauri build"];
const FAQ = [
  ["Is it free?", `Yes. ${BRAND.name} is MIT licensed, with no account and no trial timer.`],
  ["Does it upload my files?", "No. Every tool runs on your device, in the app or in your browser. The app makes no network calls for tools."],
  ["Why is there no installer link?", "Signed installers are not published yet. Until they are, you can build it yourself in a few minutes, or use the web version now."],
  ["What does the desktop app add?", "A global shortcut and a ring of moves on your selection, native file dialogs, right-click entries and batch jobs. The tools themselves are the same."],
] as const;

export function DownloadPage() {
  const os = useOs(), [copied, setCopied] = useState(false);
  useEffect(() => { if (desktop()) { location.replace("/home/"); return; } applyTheme(); document.documentElement.dataset.ready = "1"; }, []);
  const copy = async () => { try { await navigator.clipboard.writeText(BUILD.join("\n")); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* clipboard blocked */ } };
  return (
    <div className="landing">
      <div className="l-hero"><SiteNav current="download" /></div>
      <section className="dl-hero">
        <p className="l-badge">beta · macOS tested · windows and linux built in CI</p>
        <h1>download {BRAND.lower}.</h1>
        <p className="l-sub">the same tools in a native window, plus a shortcut that opens the ring on whatever file you have selected.</p>
        <div className="l-cta"><a className="l-btn l-btn-white" href="#build"><PixelIcon name="download" size={16} />Build for {CARDS[os].name}</a><Link className="l-btn l-btn-soft" href="/home/">use it on the web</Link></div>
        <p className="l-note">installers are not published yet. building takes a few minutes.</p>
      </section>

      <Reveal className="dl-os">
        {OS.map(([k]) => { const c = CARDS[k]; return (
          <article key={k} id={k} className="dl-card" data-you={k === os}>
            <header><h2>{c.name}</h2><span className="dl-state" data-s={c.state}><i />{c.label}</span></header>
            <p>{c.blurb}</p>
            <ul>{c.points.map((p) => <li key={p}>{p}</li>)}</ul>
          </article>); })}
      </Reveal>

      <Reveal as="section" className="dl-build" id="build">
        <div className="dl-build-in">
          <div><h2>build it yourself.</h2><p>you need Node, pnpm and Rust. the command below builds the desktop app for the machine you run it on.</p>{repo && <p><Link className="ul" href={repo}>source on github</Link></p>}</div>
          <div className="dl-term"><button type="button" onClick={copy}>{copied ? "copied" : "copy"}</button>{BUILD.map((l) => <div key={l}><b>$ </b>{l}</div>)}</div>
        </div>
      </Reveal>

      <Reveal as="section" className="l-sec l-band-lite">
        <div className="l-feat-head"><h2 className="h2">the ring, on your desktop.</h2><p className="l-p">select a file in Finder, Explorer or Files and press the shortcut. the ring shows what fits that file. it only appears outside the app, never inside it.</p></div>
        <div className="dl-ring"><StaticWheel /></div>
      </Reveal>

      <Reveal as="section" className="dl-faq"><h2>good to know.</h2><dl>{FAQ.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl></Reveal>

      <section className="l-final" aria-label="Open on the web">
        <Scene kind="sky" />
        <Reveal className="l-final-in"><h2 className="h2">or just start now.</h2><p className="l-sub">no install. drop a file and pick a move.</p><div className="l-cta"><Link className="l-btn l-btn-white" href="/home/">open on the web</Link></div></Reveal>
      </section>
      <SiteFooter />
    </div>
  );
}
