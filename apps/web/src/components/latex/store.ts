"use client";
/** The current LaTeX project is kept in IndexedDB so a reload or crash loses nothing. Per-device convenience only: it can be blocked or empty, and everything works without it. */
import type { Files } from "@gizmobit/tools/src/latex/project";
import type { Engine } from "./engine";

export interface Saved { id: string; name: string; files: Files; main: string; engine: Engine; current: string; savedAt: number }
const DB = "flick-latex", STORE = "projects", KEY = "current";
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
export async function loadSaved(): Promise<Saved | null> {
  try { const db = await open(); return await new Promise((res) => { const q = db.transaction(STORE).objectStore(STORE).get(KEY); q.onsuccess = () => res((q.result as Saved) ?? null); q.onerror = () => res(null); }); } catch { return null; }
}
export async function save(p: Saved): Promise<boolean> {
  try { const db = await open(); return await new Promise((res) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(p, KEY); tx.oncomplete = () => res(true); tx.onerror = () => res(false); tx.onabort = () => res(false); }); } catch { return false; }
}
export const newId = () => `p${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
const CONSENT = "gb:latex-web-consent:v1";
export const hasConsent = () => { try { return localStorage.getItem(CONSENT) === "1"; } catch { return false; } };
export const giveConsent = () => { try { localStorage.setItem(CONSENT, "1"); } catch { /* not stored: asked again next time */ } };
