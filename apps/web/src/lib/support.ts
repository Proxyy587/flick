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

/* ---- the nudge: once when the app starts, then it waits longer each time: 15, 30, 45 minutes, then every hour ----
   "Not now" (or ignoring it) moves to the next, longer wait. Someone who clicks the coffee button is never asked again. */
export interface SupportState { last: number; asks: number; done: boolean }
export const SUPPORT_INITIAL: SupportState = { last: 0, asks: 0, done: false };
export const STEP_MS = 15 * 60_000;
export const MAX_WAIT_MS = 60 * 60_000;
export const supportStore = createStore<SupportState>("gb:support:v3", SUPPORT_INITIAL);

/** How long to wait after the nth ask (1-based): 15, 30, 45 minutes, then capped at an hour. */
export const waitAfter = (asks: number) => Math.min(Math.max(asks, 1) * STEP_MS, MAX_WAIT_MS);

/** True when an ask is due: never asked, or enough time has passed since the last one. */
export const askDue = (s: SupportState, now: number) =>
  !s.done && (s.asks === 0 || now - s.last >= waitAfter(s.asks));

/** Record how an ask ended. "support" = they clicked the coffee button; otherwise it was dismissed or ignored. */
export function onAnswer(s: SupportState, how: "support" | "later", now: number): SupportState {
  return how === "support" ? { ...s, last: now, asks: s.asks + 1, done: true } : { ...s, last: now, asks: s.asks + 1 };
}
