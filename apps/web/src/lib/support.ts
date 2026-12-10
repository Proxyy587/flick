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

/* ---- the nudge: once when the app starts, then once an hour while it stays open ----
   "Not now" (or ignoring it) waits a full hour. Someone who clicks the coffee button is never asked again. */
export interface SupportState { last: number; done: boolean }
export const SUPPORT_INITIAL: SupportState = { last: 0, done: false };
export const ASK_EVERY_MS = 60 * 60_000;
export const supportStore = createStore<SupportState>("gb:support:v2", SUPPORT_INITIAL);

/** True when an ask is due: never asked, or the last one was at least an hour ago. */
export const askDue = (s: SupportState, now: number) => !s.done && now - s.last >= ASK_EVERY_MS;

/** Record how an ask ended. "support" = they clicked the coffee button; otherwise it was dismissed or ignored. */
export function onAnswer(s: SupportState, how: "support" | "later", now: number): SupportState {
  return how === "support" ? { last: now, done: true } : { ...s, last: now };
}
