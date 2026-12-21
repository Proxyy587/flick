"use client";
import { useCallback, useEffect, useState } from "react";
import { desktop, errMsg0 } from "@/lib/platform";
import { updateCopy, type UpdateInfo } from "@/lib/update-copy";
import { BRAND } from "@/lib/brand";

/** Shared by the popup and the Settings card. */
type Phase = "idle" | "installing" | "error";

/** A real progress bar for the update download. `pct` null means the size is unknown: the bar slides instead of filling. */
export function DownloadBar({ pct, label = "Downloading the update" }: { pct: number | null; label?: string }) {
  return (
    <div className="dlbar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined} data-indeterminate={pct == null ? "" : undefined}>
      <div className="dlbar-track"><i style={pct == null ? undefined : { transform: `scaleX(${Math.max(0.02, pct / 100)})` }} /></div>
      <span>{pct == null ? "Starting…" : `${pct}%`}</span>
    </div>
  );
}

/** Shared by the popup and the Settings card. */
export function useUpdates() {
  const [info, setInfo] = useState<UpdateInfo | null>(null), [phase, setPhase] = useState<Phase>("idle"), [err, setErr] = useState<string | null>(null), [pct, setPct] = useState<number | null>(null);
  useEffect(() => {
    const t = desktop(); if (!t) return;
    let off: Array<() => void> = [], dead = false;
    void t.core.invoke<UpdateInfo | null>("update_status").then((u) => { if (u && !dead) setInfo(u); }).catch(() => {});
    void t.event.listen<UpdateInfo>("update-available", (e) => setInfo(e.payload)).then((f) => off.push(f));
    void t.event.listen<{ done: number; total?: number | null }>("update-progress", (e) => setPct(e.payload.total ? Math.min(100, Math.round((e.payload.done / e.payload.total) * 100)) : null)).then((f) => off.push(f));
    return () => { dead = true; off.forEach((f) => f()); };
  }, []);
  const install = useCallback(async () => {
    setPhase("installing"); setErr(null);
    try { await desktop()!.core.invoke("update_install"); } catch (e) { setPhase("error"); setErr(errMsg0(e)); }
  }, []);
  const check = useCallback(async (): Promise<UpdateInfo | null> => {
    setErr(null);
    try { const u = await desktop()!.core.invoke<UpdateInfo | null>("update_check"); setInfo(u); return u; } catch (e) { setErr(errMsg0(e)); return null; }
  }, []);
  return { info, phase, err, pct, install, check, dismiss: () => setInfo(null) };
}

/** Mounted once in the shell. Big update: dialog. Small update: alert banner. Desktop only. */
export function UpdateWatcher() {
  const { info, phase, err, pct, install, dismiss } = useUpdates();
  const [later, setLater] = useState<string | null>(null);
  if (!info || later === info.version) return null;
  const c = updateCopy(info), busy = phase === "installing";
  const progress = busy ? "Downloading…" : null;
  if (info.big) {
    return (
      <div className="scrim" style={{ alignItems: "center", paddingTop: 0 }}>
        <div className="dialog stack gap-4" role="dialog" aria-modal="true" aria-label="Update available">
          <h2 className="section-title">{c.title}</h2>
          <p className="muted">{c.body}</p>
          {info.notes && <pre className="update-notes">{info.notes}</pre>}
          {err && <div className="notice err" role="alert"><span>{err}</span></div>}
          {busy && <DownloadBar pct={pct} />}
          <div className="row-flex gap-2" style={{ justifyContent: "flex-end" }}>
            <button className="btn btn-ghost" disabled={busy} onClick={() => setLater(info.version)}>Later</button>
            <button className="btn btn-primary" disabled={busy} onClick={() => void install()}>{progress ?? c.cta}</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="update-banner" role="alert">
      <div><b>{c.title}</b>{busy && !err ? <DownloadBar pct={pct} /> : <span>{err ?? c.body}</span>}</div>
      <button className="btn btn-primary" disabled={busy} onClick={() => void install()}>{progress ? "Working…" : c.cta}</button>
      {!busy && <button className="icon-btn" aria-label="Dismiss" onClick={() => { setLater(info.version); dismiss(); }}>×</button>}
    </div>
  );
}

/** Settings: shows the version and a button that actually checks. Desktop only. */
export function UpdateCard() {
  const { info, err, check, install, phase, pct } = useUpdates();
  const [ver, setVer] = useState(""), [state, setState] = useState<"" | "checking" | "latest">("");
  useEffect(() => { void desktop()?.core.invoke<string>("plugin:app|version").then(setVer).catch(() => {}); }, []);
  const run = async () => { setState("checking"); const u = await check(); setState(u ? "" : "latest"); };
  return (
    <section className="card stack gap-3">
      <div className="row-flex between gap-4 wrap">
        <div style={{ maxWidth: 440 }}>
          <div style={{ fontWeight: 500 }}>Updates{ver && <span className="faint"> · version {ver}</span>}</div>
          <div className="faint" style={{ fontSize: "var(--t-sm)" }} role="status">
            {phase === "installing" ? <DownloadBar pct={pct} /> : info ? `${info.version} is available.` : state === "latest" ? "You have the latest version." : state === "checking" ? "Checking…" : `${BRAND.name} checks for updates by itself. You can also check now.`}
          </div>
        </div>
        {info ? <button className="btn btn-primary" disabled={phase === "installing"} onClick={() => void install()}>{phase === "installing" ? "Downloading…" : "Update and restart"}</button>
          : <button className="btn btn-secondary" disabled={state === "checking"} onClick={() => void run()}>Check for updates</button>}
      </div>
      {err && <div className="notice err" role="alert"><span>{err}</span></div>}
    </section>
  );
}
