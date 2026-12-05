"use client";
import { useEffect, useState } from "react";
import { Palette } from "./palette";
import { applyTheme } from "@/lib/store";
import { desktop } from "@/lib/platform";

/** Chromeless search window opened by the desktop global shortcut. Same palette component as the app. */
export function Launcher() {
  const [nonce, setNonce] = useState(0);
  const close = () => { void desktop()?.core.invoke("hide_launcher"); };
  useEffect(() => { applyTheme(); document.documentElement.dataset.ready = "1"; document.documentElement.style.background = "var(--raised)"; document.body.style.background = "var(--raised)"; }, []);
  useEffect(() => {
    // Fresh, focused search box every time the shortcut shows the window.
    let un: (() => void) | undefined;
    void desktop()?.event.listen("launcher-shown", () => setNonce((n) => n + 1)).then((f) => { un = f; });
    const h = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", h);
    return () => { un?.(); window.removeEventListener("keydown", h); };
  }, []);
  return <div className="launcher-root"><Palette key={nonce} onClose={close} mod="Ctrl" launcher onNavigate={(href) => void desktop()?.core.invoke("open_route", { href })} /></div>;
}
