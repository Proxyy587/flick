"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { SupportNudge } from "./support-nudge";

interface Ctx { openPalette: () => void; toast: (msg: string) => void; openMenu: () => void }
const AppCtx = createContext<Ctx>({ openPalette() {}, toast() {}, openMenu() {} });
export const useApp = () => useContext(AppCtx);

export function AppProvider({ children, onPalette, onMenu }: { children: ReactNode; onPalette: () => void; onMenu: () => void }) {
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);
  const toast = useCallback((msg: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);
  return (
    <AppCtx.Provider value={{ openPalette: onPalette, openMenu: onMenu, toast }}>
      {children}
      <SupportNudge />
      <div className="toasts" role="status" aria-live="polite">{toasts.map((t) => <div key={t.id} className="toast">{t.msg}</div>)}</div>
    </AppCtx.Provider>
  );
}
export function useEscape(fn: () => void, on = true) {
  useEffect(() => { if (!on) return; const h = (e: KeyboardEvent) => e.key === "Escape" && fn(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [fn, on]);
}
