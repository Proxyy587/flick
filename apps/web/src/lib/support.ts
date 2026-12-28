"use client";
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
