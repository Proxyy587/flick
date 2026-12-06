"use client";
import { createStore } from "./store";
import { BRAND } from "./brand";
import { desktop } from "./platform";

/** Fired (window event) after a tool run the user started has finished successfully. */
export const RAN_EVENT = "gb:ran";

/** Opens the support page. The desktop webview refuses to navigate to the internet, so the shell opens it (fixed URL, see open_support). */
export async function openSupport(): Promise<void> {
  const d = desktop();
  if (d) { try { await d.core.invoke("open_support"); return; } catch { /* fall back below */ } }
  window.open(BRAND.support, "_blank", "noopener,noreferrer");
}

/* ---- the nudge: rare, random, easy to dismiss, never after a "yes" ----
   First ask after 4-7 successful runs, then every 12-25 runs, at most 3 asks in total, never twice within 10 minutes.
   Someone who clicks the coffee button is never asked again. */
export interface SupportState { runs: number; next: number; shown: number; done: boolean; last: number }
export const SUPPORT_INITIAL: SupportState = { runs: 0, next: 0, shown: 0, done: false, last: 0 };
export const MAX_ASKS = 3, MIN_GAP_MS = 10 * 60_000;
export const supportStore = createStore<SupportState>("gb:support:v1", SUPPORT_INITIAL);

/** Runs to wait before the next ask. */
export const gapFor = (shown: number, rnd: () => number) => (shown === 0 ? 4 + Math.floor(rnd() * 4) : 12 + Math.floor(rnd() * 14));

/** Count one successful run; says whether to show the nudge now. */
export function onRun(s: SupportState, now: number, rnd: () => number): { state: SupportState; show: boolean } {
  const runs = s.runs + 1;
  const next = s.next || gapFor(s.shown, rnd);
  const state = { ...s, runs, next };
  if (s.done || s.shown >= MAX_ASKS || runs < next || (s.last && now - s.last < MIN_GAP_MS)) return { state, show: false };
  return { state, show: true };
}

/** Record how an ask ended. "support" = they clicked the coffee button; otherwise it was dismissed or ignored. */
export function onAnswer(s: SupportState, how: "support" | "later", now: number, rnd: () => number): SupportState {
  const shown = s.shown + 1;
  if (how === "support" || shown >= MAX_ASKS) return { ...s, shown, done: true, last: now };
  return { ...s, shown, last: now, next: s.runs + gapFor(shown, rnd) };
}
