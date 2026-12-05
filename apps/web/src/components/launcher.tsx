"use client";
import { useEffect } from "react";
import { Palette } from "./palette";
import { applyTheme } from "@/lib/store";

/** Chromeless search window opened by the desktop global shortcut. Same palette component as the app. */
export function Launcher() {
  useEffect(() => { applyTheme(); document.body.style.background = "transparent"; }, []);
  const close = () => { (window as unknown as { __TAURI__?: { core: { invoke: (c: string) => Promise<void> } } }).__TAURI__?.core.invoke("hide_launcher"); };
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && close(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  return <Palette onClose={close} mod="Ctrl" launcher />;
}
