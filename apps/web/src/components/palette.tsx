"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { searchPopular } from "@/lib/popular";
import { PixelIcon } from "./pixel";
import { useEscape } from "./app";
import { CATEGORY_META, categories, tools, toolIcon } from "@/lib/catalog";
import { favoritesStore, recentStore } from "@/lib/store";
import type { IconName } from "@/lib/pixel-icons";

interface Item { key: string; label: string; hint: string; icon: IconName; href: string; group: string }
const NAV: Item[] = [
  { key: "nav-home", label: "Home", hint: "Go to", icon: "home", href: "/home/", group: "Go to" },
  { key: "nav-all", label: "All tools", hint: "Go to", icon: "grid", href: "/tools/", group: "Go to" },
  { key: "nav-flow", label: "Workflows", hint: "Go to", icon: "flow", href: "/workflows/", group: "Go to" },
  { key: "nav-fav", label: "Favorites", hint: "Go to", icon: "star", href: "/favorites/", group: "Go to" },
  { key: "nav-set", label: "Settings", hint: "Go to", icon: "settings", href: "/settings/", group: "Go to" },
];

export function Palette({ onClose, mod, launcher = false, onNavigate }: { onClose: () => void; mod: string; launcher?: boolean; onNavigate?: (href: string) => void }) {
  const router = useRouter();
  const [q, setQ] = useState(""), [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null), listRef = useRef<HTMLDivElement>(null);
  const recent = recentStore.use(), favs = favoritesStore.use();
  useEscape(onClose, !launcher);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const items = useMemo<Item[]>(() => {
    const toItem = (t: (typeof tools)[number], group: string): Item => ({ key: `${group}-${t.id}`, label: t.name, hint: CATEGORY_META[t.category].name, icon: toolIcon(t), href: `/tools/${t.id}/`, group });
    if (!q.trim()) {
      const byId = (ids: string[], g: string) => ids.map((id) => tools.find((t) => t.id === id)).filter(Boolean).slice(0, 5).map((t) => toItem(t!, g));
      const seen = new Set<string>();
      const first = [...byId(recent, "Recent"), ...byId(favs, "Favorites")].filter((i) => !seen.has(i.href) && seen.add(i.href));
      return [...first, ...NAV, ...categories.map((c): Item => ({ key: `c-${c}`, label: CATEGORY_META[c].name, hint: "Category", icon: CATEGORY_META[c].icon, href: `/c/${c}/`, group: "Categories" }))];
    }
    const found = searchPopular(tools, q, 30).map((t) => toItem(t, "Tools"));
    const nav = NAV.filter((n) => n.label.toLowerCase().includes(q.trim().toLowerCase()));
    return [...found, ...nav];
  }, [q, recent, favs]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [sel]);
  const go = (i?: Item) => { if (!i) return; if (onNavigate) { onNavigate(i.href); return; } onClose(); router.push(i.href); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); go(items[sel]); }
  };
  let last = "";
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && !launcher && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search tools" onKeyDown={onKey}>
        <div className="palette-input">
          <PixelIcon name="search" size={24} />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tools, or jump to a page" aria-label="Search" role="combobox" aria-expanded="true" aria-controls="pal-list" autoComplete="off" spellCheck={false} />
          <kbd className="kbd">esc</kbd>
        </div>
        <div className="palette-list" id="pal-list" role="listbox" ref={listRef}>
          {items.length === 0 && <div className="palette-empty">No tool matches “{q}”. Try a file type like “pdf”, or an action like “compress”.</div>}
          {items.map((it, i) => {
            const head = it.group !== last ? (last = it.group, <div className="palette-group" key={`g-${it.group}`}>{it.group}</div>) : null;
            return (<div key={it.key} style={{ display: "contents" }}>{head}
              <button role="option" aria-selected={i === sel} className="palette-item" onMouseMove={() => setSel(i)} onClick={() => go(it)}>
                <PixelIcon name={it.icon} /><span>{it.label}</span><span className="desc">{it.hint}</span>
              </button></div>);
          })}
        </div>
        <div className="palette-foot"><span><kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> move</span><span><kbd className="kbd">↵</kbd> open</span><span>{mod === "⌘" ? "⌘K" : "Ctrl+K"} toggles</span></div>
      </div>
    </div>
  );
}
