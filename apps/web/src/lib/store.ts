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
    try { bc?.postMessage(1); } catch { /* ignore */ }
  };
  // Another window (the floating wheel, the dock) changed this setting: forget the cached value and tell the listeners.
  const refresh = () => { cache = undefined; subs.forEach((f) => f()); };
  let bc: BroadcastChannel | undefined;
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (e) => { if (e.key === key || e.key === null) refresh(); });
    // WKWebView does not reliably fire `storage` between Tauri windows, so mirror every write on a BroadcastChannel too.
    try { bc = new BroadcastChannel("gb:sync:" + key); bc.onmessage = refresh; } catch { /* unsupported */ }
    // A window that was hidden/unfocused may have missed events: resync when it comes back.
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  }
  const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f); };
  const use = () => useSyncExternalStore(subscribe, read, () => initial);
  return { get: read, set, use, subscribe };
}

export const favoritesStore = createStore<string[]>("gb:favorites:v1", []);
export const recentStore = createStore<string[]>("gb:recent:v1", []);
export const themeStore = createStore<"system" | "light" | "dark">("gb:theme:v1", "system");
export type Accent = "blue" | "tangerine" | "green" | "violet" | "pink" | "ink";
export const ACCENTS: { id: Accent; name: string; swatch: string }[] = [{ id: "blue", name: "Blue", swatch: "#2f54ff" }, { id: "tangerine", name: "Tangerine", swatch: "#e8590c" }, { id: "green", name: "Green", swatch: "#1f9d63" }, { id: "violet", name: "Violet", swatch: "#7048e8" }, { id: "pink", name: "Pink", swatch: "#d6336c" }, { id: "ink", name: "Ink", swatch: "#1c1b19" }];
export const accentStore = createStore<Accent>("gb:accent:v1", "blue");
/** How the wheel looks. Four independent choices, so every combination works. */
export type WheelStyle = "dither" | "drawer" | "dial" | "ring" | "orbit" | "petals" | "halo";
export type WheelMaterial = "clear" | "frosted" | "solid";
export type WheelTone = "dark" | "light" | "auto";
export interface WheelLook { style: WheelStyle; material: WheelMaterial; tone: WheelTone; accent: string; size: number }
export const WHEEL_STYLES: { id: WheelStyle; name: string; blurb: string }[] = [
  { id: "dither", name: "Dither", blurb: "Pixels follow your pointer past the rim" }, { id: "drawer", name: "Drawer", blurb: "The slice you point at slides out" }, { id: "dial", name: "Dial", blurb: "Every label shown, with a needle" },
  { id: "ring", name: "Ring", blurb: "One solid disc with hairlines" }, { id: "orbit", name: "Orbit", blurb: "Round buttons around the hub" },
  { id: "petals", name: "Petals", blurb: "Rounded tiles, like our logo" }, { id: "halo", name: "Halo", blurb: "Bare icons, a lit arc" },
];
export const WHEEL_MATERIALS: { id: WheelMaterial; name: string }[] = [{ id: "clear", name: "Clear" }, { id: "frosted", name: "Frosted" }, { id: "solid", name: "Solid" }];
export const WHEEL_ACCENTS: { id: string; name: string; hex: string }[] = [
  { id: "signal", name: "Signal blue", hex: "#2f54ff" }, { id: "blue", name: "Sky", hex: "#4f7cff" }, { id: "mint", name: "Mint", hex: "#4fe0b5" }, { id: "amber", name: "Amber", hex: "#ffb020" },
  { id: "rose", name: "Rose", hex: "#ff6b9d" }, { id: "ice", name: "Ice", hex: "#9ec5ff" }, { id: "white", name: "White", hex: "#ffffff" },
];
export const DEFAULT_WHEEL_LOOK: WheelLook = { style: "dither", material: "frosted", tone: "auto", accent: "#2f54ff", size: 320 };
export const wheelLookStore = createStore<WheelLook>("gb:wheel-look:v1", DEFAULT_WHEEL_LOOK);
/** The "drop" look was removed (it was heavy and its highlight drifted off the slice). Anyone who saved it gets the default. */
{ const l = wheelLookStore.get(); if ((l.style as string) === "drop") wheelLookStore.set({ ...l, style: DEFAULT_WHEEL_LOOK.style }); }
/** Wheel diameter in CSS px, always inside the range the floating window can hold. Older saved looks have no size. */
/** The dial writes its labels around the ring, so it has to leave them room. */
export const wheelSize = (l: Partial<WheelLook>) => Math.max(240, Math.min(l.style === "dial" ? 290 : 360, Math.round(l.size ?? DEFAULT_WHEEL_LOOK.size)));
/** Black or white text, whichever reads on this colour. */
export const onColor = (hex: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim()); if (!m) return "#fff"; const n = parseInt(m[1]!, 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150 ? "#14151a" : "#ffffff"; };
/** Which moves each kind of file shows on the wheel, and in what order. `hidden` holds "kind.actionId"; `order` holds action ids per kind. */
/** `added` holds, per kind, ids of tools the user put on the wheel themselves. */
export interface WheelPrefs { hidden: string[]; order: Record<string, string[]>; added?: Record<string, string[]> }
export const wheelPrefsStore = createStore<WheelPrefs>("gb:wheel-prefs:v1", { hidden: [], order: {} });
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
if (typeof window !== "undefined") {
  // Any store change (this window, another window, focus resync) re-applies <html> attributes. Subscribing to the
  // stores directly means callers no longer need to call applyTheme() after set(), and cross-window updates just work.
  [themeStore, accentStore, motionStore].forEach((st) => st.subscribe(() => applyTheme()));
  // Apply synchronously at module load (before first paint / React effects) to avoid a flash of the wrong theme.
  applyTheme();
  // Keep a data attribute with the live macOS appearance so CSS / wheel 'auto' tone can follow it.
  try {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const sync = () => { document.documentElement.dataset.scheme = mq.matches ? "dark" : "light"; };
    sync(); mq.addEventListener("change", sync);
  } catch { /* ignore */ }
}
export function clearAllLocalData() {
  try { Object.keys(localStorage).filter((k) => k.startsWith("gb:")).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
  location.reload();
}
