"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { AppProvider } from "./app";
import { Palette } from "./palette";
import { PixelIcon, Sprite } from "./pixel";
import { CATEGORY_META, categories, counts, tools } from "@/lib/catalog";
import { applyTheme, themeStore, motionStore } from "@/lib/store";
import { desktop } from "@/lib/platform";
import { runSelfTest } from "@/lib/selftest";

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "/";
  const router = useRouter();
  const [menu, setMenu] = useState(false), [pal, setPal] = useState(false), [mac, setMac] = useState(true);
  const theme = themeStore.use(); motionStore.use();
  useEffect(() => { setMac(isMac()); applyTheme(); document.documentElement.dataset.ready = "1"; }, []);
  useEffect(() => { setMenu(false); }, [path]);
  useEffect(() => {
    // Desktop: the quick launcher asks this window to open a page.
    let un: (() => void) | undefined;
    void desktop()?.core.invoke("debug_report", { msg: `shell mounted at ${location.pathname}` });
    void desktop()?.event.listen<string | null>("self-test", (e) => { void runSelfTest(e.payload); });
    void desktop()?.event.listen<string>("open-route", (e) => { if (typeof e.payload === "string" && e.payload.startsWith("/")) router.push(e.payload); }).then((f) => { un = f; });
    return () => un?.();
  }, [router]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal((p) => !p); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);
  const cur = (href: string) => (href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined;
  const dark = theme === "dark" || (theme === "system" && typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches);
  const mod = mac ? "⌘" : "Ctrl";

  return (
    <AppProvider onPalette={() => setPal(true)} onMenu={() => setMenu(true)}>
      <div className="shell">
        {menu && <div className="drawer-scrim" onClick={() => setMenu(false)} />}
        <aside className="sidebar" data-open={menu} aria-label="Sidebar">
          <Link href="/home/" className="brand" aria-label="Gizmobit home"><Sprite size={32} state="idle" /><b>gizmobit</b></Link>
          <button className="search-field" onClick={() => setPal(true)} aria-label="Search tools">
            <PixelIcon name="search" size={24} /><span>Search tools</span><kbd className="kbd">{mod}</kbd><kbd className="kbd">K</kbd>
          </button>
          <nav className="nav" aria-label="Main">
            <Link href="/home/" aria-current={cur("/home")}><PixelIcon name="home" />Home</Link>
            <Link href="/tools/" aria-current={path === "/tools/" || path === "/tools" ? "page" : undefined}><PixelIcon name="grid" />All tools<span className="count">{tools.length}</span></Link>
            <Link href="/workflows/" aria-current={cur("/workflows")}><PixelIcon name="flow" />Workflows</Link>
            <Link href="/favorites/" aria-current={cur("/favorites")}><PixelIcon name="star" />Favorites</Link>
            <Link href="/recent/" aria-current={cur("/recent")}><PixelIcon name="clock" />Recent</Link>
          </nav>
          <nav className="nav" aria-label="Categories">
            <div className="nav-label">Categories</div>
            {categories.map((c) => (
              <Link key={c} href={`/c/${c}/`} aria-current={path.startsWith(`/c/${c}`) ? "page" : undefined}>
                <PixelIcon name={CATEGORY_META[c].icon} />{CATEGORY_META[c].name}
                <span className="count">{counts[c] ?? "–"}</span>
              </Link>
            ))}
          </nav>
          <div className="sidebar-foot">
            <span className="badge"><i />Runs on this device</span>
            <span className="grow" />
            <Link className="icon-btn" href="/settings/" aria-label="Settings"><PixelIcon name="settings" /></Link>
            <button className="icon-btn" aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} onClick={() => { themeStore.set(dark ? "light" : "dark"); applyTheme(); }}><PixelIcon name={dark ? "sun" : "moon"} /></button>
          </div>
        </aside>
        <div className="main">
          <div className="topbar">
            <button className="icon-btn" aria-label="Open menu" onClick={() => setMenu(true)}><PixelIcon name="menu" /></button>
            <button className="search-field" onClick={() => setPal(true)} aria-label="Search tools"><PixelIcon name="search" size={24} /><span>Search tools</span></button>
          </div>
          <main id="main">{children}</main>
        </div>
      </div>
      {pal && <Palette onClose={() => setPal(false)} mod={mod} />}
    </AppProvider>
  );
}
