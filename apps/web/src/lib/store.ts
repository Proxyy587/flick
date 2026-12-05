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
export const motionStore = createStore<"system" | "reduced" | "full">("gb:motion:v1", "system");

export const hapticsStore = createStore<boolean>("gb:haptics:v1", true);

export const toggleFavorite = (id: string) => { const f = favoritesStore.get(); favoritesStore.set(f.includes(id) ? f.filter((x) => x !== id) : [id, ...f]); };
export const pushRecent = (id: string) => recentStore.set([id, ...recentStore.get().filter((x) => x !== id)].slice(0, 12));
export function applyTheme() {
  const t = themeStore.get(), m = motionStore.get(), d = document.documentElement;
  if (t === "system") d.removeAttribute("data-theme"); else d.dataset.theme = t;
  const a = accentStore.get(); if (a === "blue") d.removeAttribute("data-accent"); else d.dataset.accent = a;
  if (m === "system") d.removeAttribute("data-reduced-motion"); else d.dataset.reducedMotion = String(m === "reduced");
}
export function clearAllLocalData() {
  try { Object.keys(localStorage).filter((k) => k.startsWith("gb:")).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
  location.reload();
}
