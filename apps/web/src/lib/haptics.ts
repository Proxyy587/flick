"use client";
import { desktop } from "./platform";
import { hapticsStore, motionStore } from "./store";

type Kind = "tick" | "pick" | "success";
const VIBRATE: Record<Kind, number | number[]> = { tick: 8, pick: 12, success: [10, 40, 14] };
let last = 0;

const reduced = () => {
  if (motionStore.get() === "reduced") return true;
  if (motionStore.get() === "full") return false;
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};

function fire(kind: Kind) {
  if (typeof window === "undefined" || !hapticsStore.get() || reduced()) return;
  const t = desktop();
  if (t) { void t.core.invoke("haptic", { kind }).catch(() => {}); return; } // macOS trackpad; silent no-op elsewhere
  try { navigator.vibrate?.(VIBRATE[kind]); } catch { /* unsupported */ }
}

/** Moving onto a different petal. Throttled to one per 40ms. */
export function tick() { const n = performance.now(); if (n - last < 40) return; last = n; fire("tick"); }
/** A petal was chosen. */
export const pick = () => fire("pick");
/** The action finished. */
export const success = () => fire("success");
