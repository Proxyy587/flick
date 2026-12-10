"use client";
import { useSyncExternalStore } from "react";

/** Tiny localStorage-backed store. Safe when storage is blocked: falls back to memory. */
export function createStore<T>(key: string, initial: T) {
  let cache: T | undefined;
  const subs = new Set<() => void>();
  const read = (): T => {
    if (cache !== undefined) return cache;
    try { const raw = localStorage.getItem(key); cache = raw ? (JSON.parse(raw) as T) : initial; } catch { cache = initial; }
    return cache;
  };
  const set = (v: T) => {
    cache = v;
    try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* memory only */ }
    subs.forEach((f) => f());
  };
  // Another window (the floating wheel, the dock) changed this setting: forget the cached value and tell the listeners.
  if (typeof window !== "undefined") window.addEventListener("storage", (e) => { if (e.key === key) { cache = undefined; subs.forEach((f) => f()); } });
  const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f); };
  const use = () => useSyncExternalStore(subscribe, read, () => initial);
  return { get: read, set, use };
}

export const favoritesStore = createStore<string[]>("gb:favorites:v1", []);
export const recentStore = createStore<string[]>("gb:recent:v1", []);
export const themeStore = createStore<"system" | "light" | "dark">("gb:theme:v1", "system");
export type Accent = "blue" | "tangerine" | "green" | "violet" | "pink" | "ink";
export const ACCENTS: { id: Accent; name: string; swatch: string }[] = [{ id: "blue", name: "Blue", swatch: "#2f54ff" }, { id: "tangerine", name: "Tangerine", swatch: "#e8590c" }, { id: "green", name: "Green", swatch: "#1f9d63" }, { id: "violet", name: "Violet", swatch: "#7048e8" }, { id: "pink", name: "Pink", swatch: "#d6336c" }, { id: "ink", name: "Ink", swatch: "#1c1b19" }];
export const accentStore = createStore<Accent>("gb:accent:v1", "blue");
export type WheelTheme = "glass" | "midnight" | "paper" | "mono" | "aurora" | "forest" | "sunset" | "accent";
export const WHEEL_THEMES: { id: WheelTheme; name: string; swatch: string; ring: string }[] = [
  { id: "glass", name: "Glass", swatch: "#c9ceda", ring: "#ffffff" }, { id: "midnight", name: "Midnight", swatch: "#12152a", ring: "#7c8cff" },
  { id: "paper", name: "Paper", swatch: "#f6f3ec", ring: "#1c1b19" }, { id: "mono", name: "Mono", swatch: "#050505", ring: "#ffffff" },
  { id: "aurora", name: "Aurora", swatch: "#2a1750", ring: "#b779ff" }, { id: "forest", name: "Forest", swatch: "#0e3022", ring: "#94e56f" },
  { id: "sunset", name: "Sunset", swatch: "#4b1c1a", ring: "#ff8a4c" }, { id: "accent", name: "Accent", swatch: "#243a9e", ring: "#ffffff" },
];
export const wheelThemeStore = createStore<WheelTheme>("gb:wheel-theme:v1", "glass");
/** Which moves each kind of file shows on the wheel, and in what order. `hidden` holds "kind.actionId"; `order` holds action ids per kind. */
export interface WheelPrefs { hidden: string[]; order: Record<string, string[]> }
export const wheelPrefsStore = createStore<WheelPrefs>("gb:wheel-prefs:v1", { hidden: [], order: {} });
export const motionStore = createStore<"system" | "reduced" | "full">("gb:motion:v1", "system");

export const hapticsStore = createStore<boolean>("gb:haptics:v1", true);

export const toggleFavorite = (id: string) => { const f = favoritesStore.get(); favoritesStore.set(f.includes(id) ? f.filter((x) => x !== id) : [id, ...f]); };
export const pushRecent = (id: string) => recentStore.set([id, ...recentStore.get().filter((x) => x !== id)].slice(0, 12));
export function applyTheme() {
  const t = themeStore.get(), m = motionStore.get(), d = document.documentElement;
  if (t === "system") d.removeAttribute("data-theme"); else d.dataset.theme = t;
  const w = wheelThemeStore.get(); if (w === "glass") d.removeAttribute("data-wheel"); else d.dataset.wheel = w;
  const a = accentStore.get(); if (a === "blue") d.removeAttribute("data-accent"); else d.dataset.accent = a;
  if (m === "system") d.removeAttribute("data-reduced-motion"); else d.dataset.reducedMotion = String(m === "reduced");
}
if (typeof window !== "undefined") window.addEventListener("storage", (e) => { if (e.key?.startsWith("gb:")) queueMicrotask(applyTheme); });
export function clearAllLocalData() {
  try { Object.keys(localStorage).filter((k) => k.startsWith("gb:")).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
  location.reload();
}
