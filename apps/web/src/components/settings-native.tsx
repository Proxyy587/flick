"use client";
import { useCallback, useEffect, useState } from "react";
import { ACCENTS, WHEEL_THEMES, accentStore, applyTheme, themeStore, wheelPrefsStore, wheelThemeStore } from "@/lib/store";
import { arrange, kindIcon, wheelFor, type Kind } from "@/lib/actions";
import { Wheel } from "./wheel";
import { PixelIcon } from "./pixel";
import { desktop, detectOS } from "@/lib/platform";
import { prettyKeys, toAccelerator } from "@/lib/accelerator";

const mac = () => detectOS() === "mac";
const pretty = (acc: string) => prettyKeys(acc, mac());
const DEFAULT = () => (mac() ? "Super+Shift+Space" : "Control+Shift+Space");
/** Desktop only: shows the global shortcut and lets the user record a new one. */
export function ShortcutCard() {
  const [acc, setAcc] = useState(""), [rec, setRec] = useState(false), [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { void desktop()?.core.invoke<string>("get_shortcut").then(setAcc).catch(() => setAcc(DEFAULT())); }, []);
  const save = useCallback(async (next: string) => {
    try { setAcc(await desktop()!.core.invoke<string>("set_shortcut", { shortcut: next })); setMsg(null); }
    catch (e) { setMsg(String((e as { message?: string })?.message ?? e)); }
  }, []);
  useEffect(() => {
    if (!rec) return;
    const h = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === "Escape") { setRec(false); return; }
      const a = toAccelerator(e); if (!a) { if (!["Control", "Alt", "Shift", "Meta"].includes(e.key)) setMsg("Hold at least one of ⌘ ⌃ ⌥ ⇧ (Win, Ctrl, Alt, Shift) with the key."); return; }
      setRec(false); void save(a);
    };
    window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true);
  }, [rec, save]);
  return (
    <section className="card stack gap-3">
      <div className="row-flex between gap-4 wrap">
        <div style={{ maxWidth: 440 }}><div style={{ fontWeight: 500 }}>Wheel shortcut</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>Works from any app, even when Flick’s window is closed. Select a file and press it, or press it with nothing selected to choose one.</div></div>
        <span className="row-flex gap-2">
          {rec ? <span className="faint" role="status" style={{ fontSize: "var(--t-sm)" }}>Press the new shortcut… (Esc cancels)</span> : pretty(acc || DEFAULT()).map((k) => <kbd key={k} className="kbd">{k}</kbd>)}
          <button className="btn btn-secondary" onClick={() => { setMsg(null); setRec(!rec); }}>{rec ? "Cancel" : "Change"}</button>
          {!rec && acc !== DEFAULT() && acc !== "" && <button className="btn btn-ghost" onClick={() => void save(DEFAULT())}>Reset</button>}
        </span>
      </div>
      {msg && <div className="notice" role="alert"><span>{msg}</span></div>}
    </section>
  );
}

const Switch = ({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) => <button role="switch" aria-checked={on} className="switch" aria-label={label} onClick={() => set(!on)} />;

/** Desktop only: how Flick lives in the background. */
export function BackgroundCard() {
  const [login, setLogin] = useState(false), [hidden, setHidden] = useState(false), [dock, setDock] = useState(false), [canDock, setCanDock] = useState(false);
  useEffect(() => {
    const t = desktop(); if (!t) return;
    void t.core.invoke<boolean>("plugin:autostart|is_enabled").then(setLogin).catch(() => {});
    void t.core.invoke<{ hideDock: boolean; startHidden: boolean; supportsDock: boolean }>("get_background").then((b) => { setHidden(b.startHidden); setDock(b.hideDock); setCanDock(b.supportsDock); }).catch(() => {});
  }, []);
  const t = desktop();
  const Row = ({ title, sub, on, set, label }: { title: string; sub: string; on: boolean; set: (v: boolean) => void; label: string }) => <div className="row-flex between gap-4 wrap"><div style={{ maxWidth: 440 }}><div style={{ fontWeight: 500 }}>{title}</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>{sub}</div></div><Switch on={on} set={set} label={label} /></div>;
  return (
    <section className="card stack gap-4">
      <div><div style={{ fontWeight: 500 }}>Background</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>Closing the window keeps Flick running in the {canDock ? "menu bar" : "tray"}, so the shortcut and the wheel are always ready.</div></div>
      <Row title="Open at login" sub="Starts quietly when you sign in." on={login} label="Open at login" set={(v) => { setLogin(v); void t?.core.invoke(`plugin:autostart|${v ? "enable" : "disable"}`).catch(() => setLogin(!v)); }} />
      <Row title="Start in the background" sub="Don’t open the window on launch. Use the tray icon or the shortcut." on={hidden} label="Start in the background" set={(v) => { setHidden(v); void t?.core.invoke("set_start_hidden", { hidden: v }); }} />
      {canDock && <Row title="Hide the Dock icon" sub="Flick lives only in the menu bar." on={dock} label="Hide the Dock icon" set={(v) => { setDock(v); void t?.core.invoke("set_hide_dock", { hidden: v }); }} />}
    </section>
  );
}

/** Mode and accent colour. Works in the browser and the native app. */
export function ThemeCard() {
  const theme = themeStore.use(), accent = accentStore.use();
  return (
    <section className="card stack gap-5">
      <div className="row-flex between gap-4 wrap"><div><div style={{ fontWeight: 500 }}>Theme</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>System follows your device.</div></div>
        <div className="seg" role="group" aria-label="Theme">{(["system", "light", "dark"] as const).map((v) => <button key={v} aria-pressed={theme === v} onClick={() => { themeStore.set(v); applyTheme(); }}>{v[0]!.toUpperCase() + v.slice(1)}</button>)}</div></div>
      <div className="row-flex between gap-4 wrap"><div><div style={{ fontWeight: 500 }}>Accent colour</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>Used for focus, selection and progress.</div></div>
        <div className="swatches" role="group" aria-label="Accent colour">{ACCENTS.map((a) => <button key={a.id} className="swatch" aria-label={a.name} aria-pressed={accent === a.id} title={a.name} style={{ ["--sw" as string]: a.swatch }} onClick={() => { accentStore.set(a.id); applyTheme(); }} />)}</div></div>
    </section>
  );
}

const KINDS: { id: Kind; label: string }[] = [{ id: "image", label: "Images" }, { id: "pdf", label: "PDFs" }, { id: "json", label: "JSON" }, { id: "csv", label: "CSV" }, { id: "text", label: "Text" }, { id: "other", label: "Other files" }];

/** Wheel look and moves: pick a theme, choose which moves each file type shows and in what order, switch the Shift-drag trigger. Live preview. Works in the browser too. */
export function WheelCard() {
  const theme = wheelThemeStore.use(), prefs = wheelPrefsStore.use();
  const [kind, setKind] = useState<Kind>("image"), [active, setActive] = useState(-1), [drag, setDrag] = useState(true);
  const t = desktop();
  useEffect(() => { void t?.core.invoke<boolean>("get_drag_wheel").then(setDrag).catch(() => {}); }, [t]);
  const full = wheelFor(kind, 1), shown = arrange(full, prefs);
  const key = (id: string) => `${kind}.${id}`;
  const ids = [...shown.actions.map((a) => a.id), ...full.actions.filter((a) => !shown.actions.includes(a)).map((a) => a.id)];
  const move = (id: string, d: -1 | 1) => {
    const order = shown.actions.map((a) => a.id), i = order.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j]!, order[i]!]; wheelPrefsStore.set({ ...prefs, order: { ...prefs.order, [kind]: order } });
  };
  const toggle = (id: string) => {
    const off = prefs.hidden.includes(key(id)); if (!off && shown.actions.length <= 1) return;   // keep at least one move
    wheelPrefsStore.set({ ...prefs, hidden: off ? prefs.hidden.filter((h) => h !== key(id)) : [...prefs.hidden, key(id)] });
  };
  return (
    <section className="card stack gap-5">
      <div><div style={{ fontWeight: 500 }}>Wheel</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>Choose how the wheel looks and which moves it shows.</div></div>
      <div className="wheel-theme-grid" role="group" aria-label="Wheel theme">
        {WHEEL_THEMES.map((w) => <button key={w.id} className="wheel-theme" aria-pressed={theme === w.id} onClick={() => { wheelThemeStore.set(w.id); applyTheme(); }}><i style={{ ["--sw" as string]: w.swatch, ["--sw2" as string]: w.ring }} />{w.name}</button>)}
      </div>
      <div className="seg" role="group" aria-label="File type">{KINDS.map((k) => <button key={k.id} aria-pressed={kind === k.id} onClick={() => { setKind(k.id); setActive(-1); }}>{k.label}</button>)}</div>
      <div className="wheel-prefs">
        <div className="wheel-prefs-list">
          {ids.map((id) => { const a = full.actions.find((x) => x.id === id)!, on = !prefs.hidden.includes(key(id)), pos = shown.actions.findIndex((x) => x.id === id); return (
            <div key={id} className="wheel-prefs-row" data-off={!on}>
              <PixelIcon name={a.icon} size={16} /><span>{a.label}</span>
              <button className="icon-btn" aria-label={`Move ${a.label} earlier`} disabled={!on || pos <= 0} onClick={() => move(id, -1)}>↑</button>
              <button className="icon-btn" aria-label={`Move ${a.label} later`} disabled={!on || pos < 0 || pos >= shown.actions.length - 1} onClick={() => move(id, 1)}>↓</button>
              <Switch on={on} label={`Show ${a.label}`} set={() => toggle(id)} />
            </div>); })}
          <div><button className="btn btn-ghost" onClick={() => wheelPrefsStore.set({ hidden: prefs.hidden.filter((h) => !h.startsWith(`${kind}.`)), order: { ...prefs.order, [kind]: [] } })}>Reset {KINDS.find((k) => k.id === kind)!.label.toLowerCase()}</button></div>
        </div>
        <div className="wheel-prefs-prev"><Wheel key={kind + shown.actions.length} items={shown.actions} center={shown.center} active={active} onActive={setActive} onPick={() => {}} size={280} preview={{ icon: kindIcon(kind) }} /></div>
      </div>
      {t && <div className="row-flex between gap-4 wrap"><div style={{ maxWidth: 440 }}><div style={{ fontWeight: 500 }}>Hold Shift while dragging a file</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>The wheel opens under the cursor; drop the file on a move. Works on macOS, Windows and Linux (X11).</div></div>
        <Switch on={drag} label="Shift-drag wheel" set={(v) => { setDrag(v); void t.core.invoke("set_drag_wheel", { enabled: v }); }} /></div>}
    </section>
  );
}
