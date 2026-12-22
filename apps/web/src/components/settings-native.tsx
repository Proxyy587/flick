"use client";
import { useCallback, useEffect, useState } from "react";
import { ACCENTS, DEFAULT_WHEEL_LOOK, WHEEL_ACCENTS, WHEEL_MATERIALS, WHEEL_STYLES, accentStore, applyTheme, themeStore, wheelLookStore, wheelSize, wheelPrefsStore, type WheelStyle } from "@/lib/store";
import { arrange, withAdded, kindIcon, wheelFor, type Kind } from "@/lib/actions";
import { findMoves, MAX_MOVES, TOOL_MOVE } from "@/lib/wheel-moves";
import { WHEEL_ICONS } from "@/lib/wheel-icons";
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

/** Wheel look and moves: pick a theme, choose which moves each file type shows and in what order, choose the trigger keys. Live preview. Works in the browser too. */
interface Triggers { dragWheel: boolean; dragKey: string; chord: string; hasFn: boolean }
const DRAG_KEYS = ["shift", "fn", "option", "control", "command"];
const CHORDS = ["fn+shift", "fn+control", "fn+option", "control+option", "shift+option", "control+shift"];
/** Key names as printed on this computer's keyboard. */
const keyName = (k: string, mac: boolean) => (mac
  ? { shift: "⇧ Shift", fn: "fn (globe)", option: "⌥ Option", control: "⌃ Control", command: "⌘ Command" }
  : { shift: "Shift", fn: "Fn", option: "Alt", control: "Ctrl", command: "Windows key" })[k] ?? k;

/** Desktop only: the two ways to summon the wheel from the keyboard. */
function WheelTriggers() {
  const t = desktop();
  const [v, setV] = useState<Triggers | null>(null), [err, setErr] = useState<string | null>(null);
  useEffect(() => { void t?.core.invoke<Triggers>("get_wheel_triggers").then(setV).catch(() => {}); }, [t]);
  if (!t || !v) return null;
  const save = async (p: { dragKey?: string; chord?: string }) => { try { setV(await t.core.invoke<Triggers>("set_wheel_triggers", p)); setErr(null); } catch (e) { setErr(String(e)); } };
  const mac = v.hasFn, name = (k: string) => keyName(k, mac), combo = (c: string) => c.split("+").map(name).join(" + ");
  const sub = { fontSize: "var(--t-sm)" } as const;
  return (
    <div className="stack gap-4">
      <div className="row-flex between gap-4 wrap">
        <div style={{ maxWidth: 440 }}><div style={{ fontWeight: 500 }}>Drag a file, hold a key</div><div className="faint" style={sub}>While dragging, hold the key and the wheel opens under the pointer. Drop on a move, on the centre to see the file first, or away from the wheel to cancel.{mac ? "" : " Linux needs X11."}</div></div>
        <div className="row-flex gap-3">
          {v.dragWheel && <select className="select" style={{ width: 160 }} aria-label="Key to hold while dragging" value={v.dragKey} onChange={(e) => void save({ dragKey: e.target.value })}>{DRAG_KEYS.filter((k) => mac || k !== "fn").map((k) => <option key={k} value={k}>{name(k)}</option>)}</select>}
          <Switch on={v.dragWheel} label="Drag wheel" set={(on) => { setV({ ...v, dragWheel: on }); void t.core.invoke("set_drag_wheel", { enabled: on }); }} />
        </div>
      </div>
      <div className="row-flex between gap-4 wrap">
        <div style={{ maxWidth: 440 }}><div style={{ fontWeight: 500 }}>Tap keys to open the wheel</div><div className="faint" style={sub}>Press them together and let go. It opens on the files you have selected, or empty so you can drop or choose one. Tap again to close.</div></div>
        <select className="select" style={{ width: 240 }} aria-label="Keys to tap" value={v.chord} onChange={(e) => void save({ chord: e.target.value })}>
          <option value="off">Off</option>
          {CHORDS.filter((c) => mac || !c.startsWith("fn")).map((c) => <option key={c} value={c}>{combo(c)}</option>)}
        </select>
      </div>
      {err && <div className="notice err" role="alert"><span>{err}</span></div>}
    </div>
  );
}

/** A tiny drawing of each wheel style for the picker. */
function StyleThumb({ id }: { id: WheelStyle }) {
  const dots = [0, 1, 2, 3, 4, 5].map((i) => { const a = ((-90 + i * 60) * Math.PI) / 180; return [22 + 14 * Math.cos(a), 22 + 14 * Math.sin(a)] as const; });
  return (
    <svg viewBox="0 0 44 44" aria-hidden>
      {id === "orbit" ? <>{dots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={4.6} fill="currentColor" opacity={i === 1 ? 1 : 0.45} />)}<circle cx="22" cy="22" r="8" fill="currentColor" opacity="0.7" /></>
        : <><circle cx="22" cy="22" r="20" fill="currentColor" opacity={id === "halo" ? 0.08 : 0.22} />
          {id === "ring" && dots.map((_, i) => { const a = ((-60 + i * 60) * Math.PI) / 180; return <line key={i} x1={22 + 9 * Math.cos(a)} y1={22 + 9 * Math.sin(a)} x2={22 + 20 * Math.cos(a)} y2={22 + 20 * Math.sin(a)} stroke="currentColor" opacity="0.35" />; })}
          {id === "petals" && dots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={5.5} fill="currentColor" opacity="0.28" />)}
          {id === "halo" && <path d="M12 6A20 20 0 0 1 32 6" stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none" />}
          <circle cx="22" cy="22" r="8" fill="currentColor" opacity="0.35" /></>}
    </svg>
  );
}

export function WheelCard() {
  const look = wheelLookStore.use(), prefs = wheelPrefsStore.use(), setLook = (p: Partial<typeof look>) => wheelLookStore.set({ ...look, ...p });
  const [kind, setKind] = useState<Kind>("image"), [active, setActive] = useState(-1);
  const full = withAdded(wheelFor(kind, 1), prefs), shown = arrange(wheelFor(kind, 1), prefs);
  const [find, setFind] = useState(""), added = prefs.added?.[kind] ?? [];
  const onWheel = new Set([...added, ...full.actions.flatMap((a) => [a, ...(a.menu ?? [])]).map((a) => a.tool ?? "")]);
  const matches = findMoves(find, kind, onWheel), isFull = shown.actions.length >= MAX_MOVES;
  const addTool = (id: string) => { wheelPrefsStore.set({ ...prefs, added: { ...prefs.added, [kind]: [...added, id] } }); setFind(""); };
  const removeTool = (moveId: string) => wheelPrefsStore.set({ ...prefs, hidden: prefs.hidden.filter((h) => h !== key(moveId)), added: { ...prefs.added, [kind]: added.filter((x) => TOOL_MOVE + x !== moveId) } });
  const key = (id: string) => `${kind}.${id}`;
  const ids = [...shown.actions.map((a) => a.id), ...full.actions.filter((a) => !shown.actions.includes(a)).map((a) => a.id)];
  const [dragId, setDragId] = useState<string | null>(null);
  const order = shown.actions.map((a) => a.id), hiddenIds = ids.filter((id) => !order.includes(id));
  const commit = (next: string[]) => wheelPrefsStore.set({ ...prefs, order: { ...prefs.order, [kind]: next } });
  const reorder = (id: string, over: string) => { if (id === over) return; const next = order.filter((x) => x !== id); next.splice(next.indexOf(over) + (order.indexOf(id) < order.indexOf(over) ? 1 : 0), 0, id); commit(next); };
  const nudge = (id: string, d: -1 | 1) => { const i = order.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= order.length) return; const next = [...order]; [next[i], next[j]] = [next[j]!, next[i]!]; commit(next); };
  const toggle = (id: string) => {
    const off = prefs.hidden.includes(key(id)); if (!off && shown.actions.length <= 1) return;   // keep at least one move
    wheelPrefsStore.set({ ...prefs, hidden: off ? prefs.hidden.filter((h) => h !== key(id)) : [...prefs.hidden, key(id)] });
  };
  const row = (id: string) => {
    const a = full.actions.find((x) => x.id === id)!, on = !prefs.hidden.includes(key(id));
    return (
      <div key={id} className="move-row" data-off={!on} data-dragging={dragId === id} draggable={on} tabIndex={0}
        onDragStart={(e) => { setDragId(id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", id); }}
        onDragOver={(e) => { if (dragId && on) { e.preventDefault(); reorder(dragId, id); } }} onDragEnd={() => setDragId(null)} onDrop={(e) => { e.preventDefault(); setDragId(null); }}
        onKeyDown={(e) => { if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); nudge(id, e.key === "ArrowUp" ? -1 : 1); } }}
        aria-label={`${a.label}. Drag to reorder, or press Alt and the arrow keys.`}>
        <span className="grip" aria-hidden><i /><i /><i /><i /><i /><i /></span>
        <span className="move-ico">{WHEEL_ICONS[a.icon] ? <svg viewBox="0 0 24 24" width="18" height="18"><path d={WHEEL_ICONS[a.icon]} /></svg> : <PixelIcon name={a.icon} size={16} />}</span>
        <span className="move-name">{a.label}</span>
        {id.startsWith(TOOL_MOVE) && <button type="button" className="icon-btn move-remove" aria-label={`Remove ${a.label} from the wheel`} title="Remove from the wheel" onClick={() => removeTool(id)}><PixelIcon name="x" size={14} /></button>}
        <Switch on={on} label={`Show ${a.label}`} set={() => toggle(id)} />
      </div>
    );
  };
  return (
    <section className="card wheel-card">
      <div className="wheel-card-head"><div style={{ fontWeight: 500 }}>Wheel</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>Choose how to open it, how it looks, and which moves it shows.</div></div>
      <WheelTriggers />
      <div className="wheel-studio">
        <div className="wheel-stage" data-tone={look.tone}>
          <Wheel key={kind + shown.actions.length} items={shown.actions} center={shown.center} active={active} onActive={setActive} onPick={() => {}} size={260} subs={(i) => shown.actions[i]?.menu} activeSub={-1} preview={{ icon: kindIcon(kind) }} />
          <span className="stage-hint">Move your pointer over it</span>
        </div>
        <div className="wheel-controls">
          <div className="look-field"><span>Style</span>
            <div className="look-grid" role="group" aria-label="Wheel style">
              {WHEEL_STYLES.map((w) => <button key={w.id} className="look-style" aria-pressed={look.style === w.id} title={w.blurb} onClick={() => setLook({ style: w.id })}><StyleThumb id={w.id} />{w.name}</button>)}
            </div></div>
          <div className="look-row"><span>Material</span><div className="seg" role="group" aria-label="Material">{WHEEL_MATERIALS.map((m) => <button key={m.id} aria-pressed={look.material === m.id} onClick={() => setLook({ material: m.id })}>{m.name}</button>)}</div></div>
          <div className="look-row"><span>Tone</span><div className="seg" role="group" aria-label="Tone">{(["dark", "light", "auto"] as const).map((m) => <button key={m} aria-pressed={look.tone === m} onClick={() => setLook({ tone: m })}>{m === "auto" ? "Match system" : m[0]!.toUpperCase() + m.slice(1)}</button>)}</div></div>
          <div className="look-row"><span>Size</span><label className="look-range"><input type="range" min={240} max={360} step={10} value={wheelSize(look)} aria-label="Wheel size" onChange={(e) => setLook({ size: Number(e.target.value) })} /><output>{wheelSize(look)}px</output></label></div>
          <div className="look-row"><span>Highlight</span>
            <div className="look-swatches" role="group" aria-label="Highlight colour">
              {WHEEL_ACCENTS.map((a) => <button key={a.id} className="look-sw" aria-label={a.name} title={a.name} aria-pressed={look.accent.toLowerCase() === a.hex} style={{ background: a.hex }} onClick={() => setLook({ accent: a.hex })} />)}
              <label className="look-sw look-pick" title="Any colour" style={{ background: !WHEEL_ACCENTS.some((a) => a.hex === look.accent.toLowerCase()) ? look.accent : undefined }}><input type="color" aria-label="Any colour" value={/^#[0-9a-f]{6}$/i.test(look.accent) ? look.accent : "#4f7cff"} onChange={(e) => setLook({ accent: e.target.value })} /></label>
            </div></div>
          <div><button className="btn btn-ghost" style={{ paddingLeft: 0 }} onClick={() => wheelLookStore.set(DEFAULT_WHEEL_LOOK)}>Reset look</button></div>
        </div>
      </div>
      <div className="moves">
        <div className="row-flex between gap-3 wrap"><div><div style={{ fontWeight: 500 }}>Moves</div><div className="faint" style={{ fontSize: "var(--t-sm)" }}>Drag to reorder. Switch off what you never use.</div></div>
          <div className="seg" role="group" aria-label="File type">{KINDS.map((k) => <button key={k.id} aria-pressed={kind === k.id} onClick={() => { setKind(k.id); setActive(-1); }}>{k.label}</button>)}</div></div>
        <div className="move-list">{order.map(row)}</div>
        <div className="move-add">
          <input className="input" type="search" value={find} onChange={(e) => setFind(e.target.value)} disabled={isFull} aria-label={`Add any tool to the ${KINDS.find((k) => k.id === kind)!.label} wheel`} placeholder={isFull ? `The wheel is full (${MAX_MOVES}). Switch one off to add another.` : "Add any tool: type watermark, blur, merge…"} autoComplete="off" />
          {find.trim() && <div className="move-found" role="listbox" aria-label="Matching tools">
            {matches.map((t) => <button key={t.id} type="button" role="option" aria-selected={false} onClick={() => addTool(t.id)}><b>{t.name}</b><span>{t.description}</span></button>)}
            {!matches.length && <p className="faint">No tool for {KINDS.find((k) => k.id === kind)!.label.toLowerCase()} matches that.</p>}
          </div>}
        </div>
        {hiddenIds.length > 0 && <><div className="faint move-sub">Hidden</div><div className="move-list">{hiddenIds.map(row)}</div></>}
        <div><button className="btn btn-ghost" onClick={() => wheelPrefsStore.set({ hidden: prefs.hidden.filter((h) => !h.startsWith(`${kind}.`)), order: { ...prefs.order, [kind]: [] }, added: { ...prefs.added, [kind]: [] } })}>Reset {KINDS.find((k) => k.id === kind)!.label.toLowerCase()}</button></div>
      </div>
    </section>
  );
}
