"use client";
/** One place for anything that differs between the browser and the desktop app. */
export interface Platform {
  kind: "web" | "desktop";
  saveFile(name: string, mime: string, bytes: Uint8Array): Promise<void>;
  copyText(text: string): Promise<void>;
}
type TauriGlobal = {
  core: { invoke: <T>(cmd: string, args?: unknown) => Promise<T> };
  dialog: { save: (o: { defaultPath?: string }) => Promise<string | null> };
  fs: { writeFile: (path: string, data: Uint8Array) => Promise<void> };
  event: { listen: <T>(name: string, cb: (e: { payload: T }) => void) => Promise<() => void> };
};
const tauri = (): TauriGlobal | undefined => (typeof window !== "undefined" ? (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__ : undefined);

export const desktop = tauri;

/** Flip to true once the desktop window is created transparent with macOS vibrancy (tauri.conf.json: transparent, windowEffects, titleBarStyle Overlay). The CSS then lets the material show through. */
export const VIBRANCY = false;   // the native shell uses the same solid warm-paper surfaces as the web app
export type HostOS = "mac" | "windows" | "linux";
export const detectOS = (): HostOS => {
  if (typeof navigator === "undefined") return "mac";
  const p = `${navigator.platform} ${navigator.userAgent}`;
  return /Mac|iPhone|iPad/.test(p) ? "mac" : /Win/.test(p) ? "windows" : "linux";
};
/** Sets html[data-host], [data-os] (and [data-vibrancy]) as early as the module loads, so CSS can drop web-only chrome without a flash. */
export function applyHost() {
  if (typeof document === "undefined") return;
  const d = document.documentElement, host = tauri() ? "desktop" : "web", os = detectOS();
  d.dataset.host = host; d.dataset.os = os;
  if (host === "desktop" && VIBRANCY && os === "mac") d.dataset.vibrancy = "1";
}
applyHost();
export const platform: Platform = {
  get kind() { return tauri() ? "desktop" : "web"; },
  async saveFile(name, mime, bytes) {
    const t = tauri();
    if (t) {
      // Native save dialog; the dialog plugin grants write access only to the path the user picks.
      const path = await t.dialog.save({ defaultPath: name });
      if (path) await t.fs.writeFile(path, bytes);
      return;
    }
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
  async copyText(text) { await navigator.clipboard.writeText(text); },
};

/** Desktop: forward uncaught frontend errors to the host's stderr so a blank window is diagnosable. */
if (typeof window !== "undefined" && tauri()) {
  const send = (m: string) => { void tauri()!.core.invoke("debug_report", { msg: `ERROR ${m}`.slice(0, 600) }); };
  window.addEventListener("error", (e) => send(`${e.message} @ ${e.filename}:${e.lineno}`));
  window.addEventListener("unhandledrejection", (e) => send(`unhandled ${(e.reason as Error)?.stack ?? String(e.reason)}`));
}

/** Tauri rejects with plain strings; browsers reject with Error objects. */
export const errMsg0 = (e: unknown) => (typeof e === "string" ? e : (e as Error)?.message || "Something went wrong.");
