"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { takeHandoff } from "@/lib/native";
import { setPending } from "@/lib/files";
import { useEffect, useState, type ReactNode } from "react";
import { AppProvider, useApp } from "./app";
import { CoffeeButton } from "./coffee";
import { openFeedback } from "@/lib/feedback";
import { Palette } from "./palette";
import { PixelIcon } from "./pixel";
import { Logo } from "./logo";
import { DragPill } from "./dither";
import { BRAND } from "@/lib/brand";
import { CATEGORY_META, categories, counts, tools, getTool } from "@/lib/catalog";
import { applyTheme, themeStore, motionStore } from "@/lib/store";
import { desktop, applyHost } from "@/lib/platform";
import { runSelfTest } from "@/lib/selftest";
import { UpdateWatcher } from "./update-watcher";

function titleFor(path: string) {
  const seg = path.split("/").filter(Boolean);
  if (seg[0] === "tools" && seg[1]) return getTool(seg[1])?.name ?? "Tool";
  if (seg[0] === "c" && seg[1]) return CATEGORY_META[seg[1] as keyof typeof CATEGORY_META]?.name ?? "Category";
  return ({ home: "Home", tools: "All tools", workflows: "Workflows", favorites: "Favorites", recent: "Recent", settings: "Settings" } as Record<string, string>)[seg[0] ?? ""] ?? BRAND.name;
}
const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);


/** Desktop: the host asks for macOS Accessibility access when the shortcut cannot read the selection. */
function PermissionWatcher() {
  const { toast } = useApp();
  useEffect(() => {
    let un: (() => void) | undefined;
    void desktop()?.event.listen<{ message?: string }>("needs-permission", (e) => {
      toast(e.payload?.message ?? `Allow ${BRAND.name} in System Settings, Privacy & Security, Accessibility, so the shortcut can see your selection.`);
      void desktop()?.core.invoke("open_permission_settings");
    }).then((f) => { un = f; });
    return () => un?.();
  }, [toast]);
  return null;
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "/";
  const router = useRouter();
  const [menu, setMenu] = useState(false), [pal, setPal] = useState(false), [mac, setMac] = useState(true);
  const theme = themeStore.use(); motionStore.use();
  useEffect(() => { applyHost(); if (desktop() && /^\/download/.test(location.pathname)) router.replace("/home/"); setMac(isMac()); applyTheme(); document.documentElement.dataset.ready = "1"; }, []);
  useEffect(() => { setMenu(false); }, [path]);
  useEffect(() => { if (desktop() && path.startsWith("/download")) router.replace("/home/"); }, [path, router]);
  useEffect(() => {
    // Desktop: the quick launcher asks this window to open a page.
    let un: (() => void) | undefined;
    void desktop()?.core.invoke("debug_report", { msg: `shell mounted at ${location.pathname}` });
    try { if (localStorage.getItem("gb:dock:v1") === "on") void desktop()?.core.invoke("set_dock_enabled", { enabled: true }); } catch { /* storage blocked */ }   // the edge dock is opt-in
    void desktop()?.event.listen<string | null>("self-test", (e) => { void runSelfTest(e.payload); });
    void desktop()?.event.listen<string>("open-route", (e) => { if (typeof e.payload !== "string" || !e.payload.startsWith("/")) return; const go = e.payload.split("?")[0]!, withFiles = /[?&]files=[1-9]/.test(e.payload); void (withFiles ? takeHandoff().then(setPending).catch(() => {}) : Promise.resolve()).then(() => router.push(go)); }).then((f) => { un = f; });
    return () => un?.();
  }, [router]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal((p) => !p); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);
  const cur = (href: string) => (href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined;
  const [sysDark, setSysDark] = useState(false);
  useEffect(() => { const m = matchMedia("(prefers-color-scheme: dark)"); setSysDark(m.matches); const f = () => setSysDark(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  const dark = theme === "dark" || (theme === "system" && sysDark);
  const mod = mac ? "⌘" : "Ctrl";

  return (
    <AppProvider onPalette={() => setPal(true)} onMenu={() => setMenu(true)}>
      <div className="shell app-ui">
        {menu && <div className="drawer-scrim" onClick={() => setMenu(false)} />}
        <aside className="sidebar" data-open={menu} aria-label="Sidebar">
          <div className="titlebar" data-tauri-drag-region />
          <Link href="/home/" className="brand" aria-label={`${BRAND.name} home`}><Logo size={22} /><b>{BRAND.name}</b></Link>
          <button className="search-field side-search" onClick={() => setPal(true)} aria-label="Search tools"><PixelIcon name="search" size={16} /><span>Search</span><kbd className="kbd">{mod}K</kbd></button>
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
                <span className="tile ico" data-cat={c}><PixelIcon name={CATEGORY_META[c].icon} /></span>{CATEGORY_META[c].name}
                <span className="count">{counts[c] ?? "–"}</span>
              </Link>
            ))}
          </nav>
          <div className="sidebar-foot">
            <CoffeeButton />
            <button className="side-feedback" onClick={() => { setMenu(false); openFeedback(); }}><PixelIcon name="chat" size={16} />Send feedback</button>
            <div className="private"><i />Runs on this device</div>
            <Link className="icon-btn" href="/settings/" aria-label="Settings"><PixelIcon name="settings" /></Link>
            <button className="icon-btn" aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} onClick={() => { themeStore.set(dark ? "light" : "dark"); applyTheme(); }}><PixelIcon name={dark ? "sun" : "moon"} /></button>
            <span className="grow" />
            <Link className="web-only get-app" data-web-only href="/download/"><PixelIcon name="download" size={16} />Get desktop app</Link>
          </div>
        </aside>
        <div className="main">
          <div className="toolbar" data-tauri-drag-region>
            <button className="icon-btn menu-btn" aria-label="Open menu" onClick={() => setMenu(true)}><PixelIcon name="menu" /></button>
            <div className="toolbar-title" data-tauri-drag-region>{titleFor(path)}</div>
            <button className="search-field" onClick={() => setPal(true)} aria-label="Search tools">
              <PixelIcon name="search" size={18} /><span>Search</span><kbd className="kbd">{mod}K</kbd>
            </button>
            <button className="top-feedback" onClick={() => openFeedback()}><PixelIcon name="chat" size={16} /><span>Feedback</span></button>
            <CoffeeButton compact />
          </div>
          <main id="main">{children}</main>
        </div>
      </div>
      <UpdateWatcher />
      <DragPill />
      {pal && <Palette onClose={() => setPal(false)} mod={mod} />}
    </AppProvider>
  );
}
