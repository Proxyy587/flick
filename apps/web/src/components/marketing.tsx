"use client";
import { openFeedback } from "@/lib/feedback";
import { CoffeeButton } from "./coffee";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Reveal } from "./reveal";
import { PixelIcon } from "./pixel";
import { Scene } from "./landing-art";
import { LogoMark } from "./logo";
import { BRAND } from "@/lib/brand";
import { applyTheme, themeStore } from "@/lib/store";
import { CATEGORIES } from "@flick/core";
import { CATEGORY_META } from "@/lib/catalog";
import { pick, useInstallers } from "@/lib/releases";

export const repo = BRAND.repo;
export const OS = [["macos", "macOS"], ["windows", "Windows"], ["linux", "Linux"]] as const;
export type Os = (typeof OS)[number][0];

export function useOs(): Os {
  const [os, setOs] = useState<Os>("macos");
  useEffect(() => { const p = navigator.userAgent; setOs(/Windows/.test(p) ? "windows" : /Linux|X11/.test(p) && !/Android/.test(p) ? "linux" : "macos"); }, []);
  return os;
}

/** Primary download button: starts the .dmg / .exe download straight away. The menu picks another platform. */
export function DownloadSplit({ os, soft }: { os: Os; soft?: boolean }) {
  const tone = soft ? "l-btn l-btn-soft" : "l-btn l-btn-white";
  const [menu, setMenu] = useState(false), name = OS.find(([k]) => k === os)![1], links = useInstallers();
  return (
    <div className="l-split">
      <a className={tone} href={pick(links, os)} rel="noopener"><PixelIcon name={os === "macos" ? "apple" : "download"} size={16} />Download for {name === "macOS" ? "Mac" : name}</a>
      <button className={`${tone} l-caret`} aria-label="Other platforms" aria-expanded={menu} onClick={() => setMenu(!menu)}><PixelIcon name="arrowDown" size={16} /></button>
      {menu && <div className="l-menu" role="menu">{OS.map(([k, n]) => <a key={k} role="menuitem" href={pick(links, k)} rel="noopener" onClick={() => setMenu(false)}>{n}</a>)}<Link role="menuitem" href="/download/" onClick={() => setMenu(false)}>All downloads</Link></div>}
    </div>
  );
}

/** Mono section label in the spec-sheet style: "02 · TOOLS" on the left, a status tag on the right. */
export function Eyebrow({ n, label, tag }: { n: string; label: string; tag?: string }) {
  return <div className="l-eyebrow mono"><span>{n} · {label}</span>{tag && <b>{tag}</b>}</div>;
}

function ThemeToggle() {
  const t = themeStore.use();
  const dark = () => t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  return <button type="button" className="l-theme" aria-label="Switch between light and dark" onClick={() => { themeStore.set(dark() ? "light" : "dark"); applyTheme(); }}><PixelIcon name="sun" size={16} /></button>;
}

/** Sticky top bar: logo, links, theme switch, open app. Gets a hairline and a blur once the page scrolls. */
export function SiteNav({ current }: { current?: "download" | "tools" }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { const on = () => setScrolled(scrollY > 8); on(); addEventListener("scroll", on, { passive: true }); return () => removeEventListener("scroll", on); }, []);
  return (
    <header className="l-nav" data-scrolled={scrolled}>
      <a className="l-skip" href="#main">Skip to content</a>
      <Link href="/" className="l-logo" aria-label={`${BRAND.name} home`}><LogoMark size={28} /><span>{BRAND.lower}</span></Link>
      <nav aria-label="Main">
        <Link href="/download/" aria-current={current === "download" ? "page" : undefined}>download</Link>
        <Link href="/tools/" aria-current={current === "tools" ? "page" : undefined}>tools</Link>
        <Link href="/workflows/">workflows</Link>
        <button type="button" className="l-feedback" onClick={() => openFeedback()}><PixelIcon name="chat" size={16} /><span>feedback</span></button>
        <CoffeeButton compact />
        <ThemeToggle />
        <Link href="/home/" className="l-pill-dark">open app<PixelIcon name="arrowUpRight" size={14} /></Link>
      </nav>
    </header>
  );
}

const cats = CATEGORIES;
export function SiteFooter() {
  return (
    <footer className="l-footer">
      <div className="l-footer-in">
        <div className="lf-brand"><span className="l-logo"><LogoMark size={24} /><span>{BRAND.lower}</span></span><p>{BRAND.tagline} Free, local and open source.</p>
          <a className="lf-ph" href="https://www.producthunt.com/products/flick-13?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-flick-16" target="_blank" rel="noopener noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="Flick - Flick: Free Image, PDF and Developer Tools | Product Hunt" width="250" height="54" src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1345759&theme=neutral&t=1796885572414" />
          </a>
        </div>
        <div className="lf-col"><h4>product</h4><Link href="/download/">download</Link><Link href="/home/">open on the web</Link><Link href="/tools/">all tools</Link><Link href="/workflows/">workflows</Link></div>
        <div className="lf-col lf-cats"><h4>tools</h4>{cats.map((c) => <Link key={c} href={`/c/${c}/`}>{CATEGORY_META[c].name.toLowerCase()}</Link>)}</div>
        <div className="lf-col"><h4>project</h4><Link href={repo} target="_blank" rel="noopener noreferrer">star on github</Link><Link href={BRAND.support} target="_blank" rel="noopener noreferrer">buy me a coffee</Link><button type="button" onClick={() => openFeedback()}>send feedback</button><span>MIT licensed</span><Link href="/#privacy">privacy</Link><Link href="/settings/">settings</Link></div>
      </div>
      <p className="lf-fine">© 2027 Flick. MIT licensed. Files you open are processed on your device and never uploaded. The website counts page views with Umami: no cookies, no file data.</p>
    </footer>
  );
}

/** Hero panel: grows from 95% to full width over the first 300px of scroll. One transform, no other motion. */
export function ScrollPanel({ children }: { children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const quiet = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.reducedMotion === "true";
    if (quiet) return; let raf = 0;
    const tick = () => { raf = 0; const p = Math.min(1, Math.max(0, scrollY / 300)); el.current?.style.setProperty("--p", p.toFixed(3)); };
    const on = () => { if (!raf) raf = requestAnimationFrame(tick); };
    tick(); addEventListener("scroll", on, { passive: true }); return () => { removeEventListener("scroll", on); if (raf) cancelAnimationFrame(raf); };
  }, []);
  return <div ref={el} className="l-panel">{children}</div>;
}

/** Closing call to action: a blue rounded panel with the text on solid colour and the pixel scene along its bottom edge. */
export function FinalCta({ children }: { children: ReactNode }) {
  return (
    <Reveal as="section" className="l-sec l-final" aria-label="Get started">
      <div className="l-final-panel"><div className="l-final-in">{children}</div><div className="l-final-scene"><Scene kind="sky" /></div></div>
    </Reveal>
  );
}

/** Counts up to a number the first time it scrolls into view. Non-numeric values are shown as they are. */
export function CountUp({ to }: { to: string }) {
  const n = Number(to), ok = Number.isFinite(n) && n > 0, [v, setV] = useState(ok ? 0 : n), el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!ok) return;
    const quiet = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.reducedMotion === "true";
    if (quiet) { setV(n); return; }
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return; io.disconnect(); const t0 = performance.now();
      const step = (t: number) => { const p = Math.min(1, (t - t0) / 900); setV(Math.round(n * (1 - (1 - p) ** 3))); if (p < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }, { threshold: 0.6 });
    if (el.current) io.observe(el.current); return () => io.disconnect();
  }, [n, ok]);
  return <span ref={el}>{ok ? v : to}</span>;
}
