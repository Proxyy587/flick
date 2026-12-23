"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { FileInput } from "@flick/core";
import { Frame } from "./sheets";
import { SYSTEM_MOVES } from "@/lib/system-wheel";
import { clipboardFile, runNative } from "@/lib/native";
import { desktop, platform } from "@/lib/platform";
import { errMsg, saveNextTo } from "@/lib/desktop";
import { diskBytes as formatBytes } from "@/lib/format";
import { runTool } from "@/lib/runner";

/* ---------- small cards: a question, a result line ---------- */
export function AskCard({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: (text: string | null) => void }) {
  const ask = SYSTEM_MOVES[id]!.ask!, [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const go = async () => { setBusy(true); setErr(null); try { onDone(await runNative(id)); } catch (e) { setErr(errMsg(e)); setBusy(false); } };
  useEsc(onClose);
  return (
    <div className="sys-card" role="alertdialog" aria-modal="true" aria-labelledby="ask-t" aria-describedby="ask-b">
      <h2 id="ask-t">{ask.title}</h2><p id="ask-b">{ask.body}</p>
      {err && <p className="sys-bad" role="alert">{err}</p>}
      <div className="row-flex gap-2" style={{ justifyContent: "flex-end" }}><button className="btn btn-secondary" onClick={onClose} autoFocus>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={() => void go()}>{busy ? "Working…" : ask.ok}</button></div>
    </div>
  );
}
/** Good news passes by on its own; a problem stays until it is read. */
export function NoteCard({ text, bad, onClose }: { text: string; bad?: boolean; onClose: () => void }) {
  useEffect(() => { if (bad) return; const t = setTimeout(onClose, 1700); return () => clearTimeout(t); }, [bad, onClose]);
  useEsc(onClose);
  const access = /Privacy & Security/.test(text), kind = /Screen/.test(text) ? "screen" : /Speech/.test(text) ? "speech" : "accessibility";
  if (!bad) return <div className="sys-note" role="status">{text}</div>;
  return (
    <div className="sys-card" role="alertdialog" aria-modal="true" aria-label="That didn’t work">
      <h2>{access ? "Flick needs your permission" : "That didn’t work"}</h2><p>{text}</p>
      <div className="row-flex gap-2" style={{ justifyContent: "flex-end" }}>{access && <button className="btn btn-primary" onClick={() => { void desktop()?.core.invoke("open_permission_settings", { kind }); onClose(); }}>Open Settings</button>}<button className="btn btn-secondary" onClick={onClose} autoFocus={!access}>Close</button></div>
    </div>
  );
}
function useEsc(fn: () => void) { const f = useRef(fn); f.current = fn; useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); f.current(); } }; window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true); }, []); }

/* ---------- shared bits ---------- */
/** Loads something from the computer, and can load it again. */
function useNative<T>(id: string, arg?: unknown) {
  const [data, setData] = useState<T | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(true), seq = useRef(0), key = JSON.stringify(arg ?? null);
  const load = useCallback(async () => { const mine = ++seq.current; setBusy(true); setErr(null); try { const d = await runNative<T>(id, JSON.parse(key)); if (mine === seq.current) setData(d); } catch (e) { if (mine === seq.current) setErr(errMsg(e)); } if (mine === seq.current) setBusy(false); }, [id, key]);
  useEffect(() => { void load(); return () => { seq.current++; }; }, [load]);
  return { data, err, busy, load };
}
const Bad = ({ children }: { children: ReactNode }) => <div className="notice err" role="alert"><span>{children}</span></div>;
const Wait = ({ children }: { children: ReactNode }) => <p className="sys-wait" role="status">{children}</p>;
const Bar = ({ v }: { v: number }) => <span className="sys-bar" aria-hidden><i style={{ width: `${Math.max(1, Math.min(100, v * 100))}%` }} /></span>;
const Facts = ({ rows }: { rows: [string, string][] }) => <dl className="sys-facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

/* ---------- clipboard ---------- */
interface Clip { id: number; text: string; at: number }
function ClipHistory() {
  const h = useNative<{ on: boolean; items: Clip[] }>("clip-history"), [done, setDone] = useState<number | null>(null);
  const act = async (id: string, arg: unknown) => { await runNative(id, arg); await h.load(); };
  if (h.err) return <Bad>{h.err}</Bad>;
  if (!h.data) return <Wait>Opening…</Wait>;
  if (!h.data.on) return (
    <div className="stack gap-4"><p>Flick can remember the last 50 pieces of text you copy, so you can get one back. It is off until you turn it on.</p>
      <p className="faint" style={{ fontSize: 13 }}>It is kept in memory on this computer only and is gone when Flick quits. Passwords that apps mark as private are never kept.</p>
      <div><button className="btn btn-primary" onClick={() => void act("clip-history-set", { on: true })}>Turn on history</button></div></div>
  );
  return (
    <div className="stack gap-3">
      {!h.data.items.length && <p className="faint">Nothing yet. Text you copy from now on appears here.</p>}
      <ul className="sys-list">{h.data.items.map((c) => <li key={c.id}><button type="button" className="sys-row" onClick={() => void act("clip-copy", { id: c.id }).then(() => setDone(c.id))}><span className="sys-clip">{c.text}</span><small>{done === c.id ? "Copied" : "Copy"}</small></button></li>)}</ul>
      <div className="row-flex between"><button className="btn btn-ghost" onClick={() => void act("clip-history-set", { on: false })}>Turn off and forget</button></div>
    </div>
  );
}

/* ---------- translate and transcribe: done by macOS on this Mac ---------- */
async function textOf(files: FileInput[]): Promise<string> {
  if (!files.length) { const c = await clipboardFile(); if (!c) throw new Error("Copy some text first, then try again."); return new TextDecoder().decode(c.bytes); }
  const out = await runTool("document-to-text", { files: [files[0]!] }, {}).promise; return out.text ?? "";
}
function TextResult({ text, name, src }: { text: string; name: string; src?: string }) {
  const [said, setSaid] = useState("");
  const save = async () => { try { const bytes = new TextEncoder().encode(text); if (src) { const p = await saveNextTo(src, name, bytes); setSaid(`Saved ${p.split(/[\\/]/).pop()}`); } else await platform.saveFile(name, "text/plain", bytes); } catch (e) { setSaid(errMsg(e)); } };
  return (<div className="stack gap-3"><textarea className="textarea sys-text" readOnly value={text} aria-label="Result" />
    <div className="row-flex gap-2 wrap"><button className="btn btn-primary" onClick={() => void platform.copyText(text).then(() => setSaid("Copied")).catch((e) => setSaid(errMsg(e)))}>Copy</button><button className="btn btn-secondary" onClick={() => void save()}>{src ? "Save next to original" : "Save…"}</button><span className="faint" role="status" style={{ fontSize: 13 }}>{said}</span></div></div>);
}
const stem = (n: string) => n.replace(/\.[^.]+$/, "");
const langName = (() => { let d: Intl.DisplayNames | undefined; return (c: string) => { try { d ??= new Intl.DisplayNames(undefined, { type: "language" }); return d.of(c) ?? c; } catch { return c; } }; })();
function Translate({ files }: { files: FileInput[] }) {
  const [src, setSrc] = useState<string | null>(null), [to, setTo] = useState(() => localStorage.getItem("gb:translate-to") ?? (typeof navigator !== "undefined" && !navigator.language.startsWith("en") ? navigator.language.split("-")[0]! : "es")), [out, setOut] = useState<{ text: string; from: string } | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const langs = useNative<string[]>("translate-languages");
  // The remembered or guessed language may not be one this Mac offers: fall back to one that is.
  useEffect(() => { const l = langs.data; if (l?.length && !l.includes(to)) setTo(l.find((x) => x.split("-")[0] === to) ?? l.find((x) => !x.startsWith("en")) ?? l[0]!); }, [langs.data, to]);
  useEffect(() => { void textOf(files).then(setSrc).catch((e) => setErr(errMsg(e))); }, [files]);
  const go = async () => { setBusy(true); setErr(null); setOut(null); localStorage.setItem("gb:translate-to", to); try { setOut(await runNative("translate", { text: src, to })); } catch (e) { setErr(errMsg(e)); } setBusy(false); };
  return (
    <div className="stack gap-4">
      {src && <p className="sys-quote">{src.slice(0, 280)}{src.length > 280 ? "…" : ""}</p>}
      <div className="row-flex gap-3 wrap"><label className="row-flex gap-2"><span className="label">Into</span><select className="select" value={to} onChange={(e) => setTo(e.target.value)}>{[...new Set([to, ...(langs.data ?? [])])].map((l) => <option key={l} value={l}>{langName(l)}</option>)}</select></label><button className="btn btn-primary" disabled={!src || busy} onClick={() => void go()}>{busy ? "Translating…" : "Translate"}</button></div>
      <p className="faint" style={{ fontSize: 13 }}>Translated by macOS on this Mac. A language you have not used before must be downloaded once in System Settings.</p>
      {(err || langs.err) && <Bad>{err ?? langs.err}</Bad>}
      {out && <TextResult text={out.text} name={`${files[0] ? stem(files[0].name) : "Translation"}-${to}.txt`} src={files[0]?.path} />}
    </div>
  );
}
/** A path the computer can open: the original, or a private temporary copy for files that arrived without one. */
async function pathOf(f: FileInput): Promise<string> {
  if (f.path) return f.path;
  return (desktop()!.core.invoke as unknown as (c: string, b: unknown, o: unknown) => Promise<string>)("temp_file", f.bytes, { headers: { name: encodeURIComponent(f.name) } });
}
function Transcribe({ files }: { files: FileInput[] }) {
  const f = files[0]!, langs = useNative<string[]>("transcribe-languages"), [lang, setLang] = useState(""), [out, setOut] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { if (!langs.data || lang) return; const me = navigator.language; setLang(langs.data.find((l) => l === me) ?? langs.data.find((l) => l.startsWith(me.split("-")[0]!)) ?? langs.data[0] ?? ""); }, [langs.data, lang]);
  const go = async () => { setBusy(true); setErr(null); setOut(null); try { setOut(await runNative<string>("transcribe", { path: await pathOf(f), lang })); } catch (e) { setErr(errMsg(e)); } setBusy(false); };
  return (
    <div className="stack gap-4">
      <div className="row-flex gap-3 wrap"><label className="row-flex gap-2"><span className="label">Spoken language</span><select className="select" value={lang} onChange={(e) => setLang(e.target.value)}>{(langs.data ?? []).map((l) => <option key={l} value={l}>{langName(l)}</option>)}</select></label><button className="btn btn-primary" disabled={!lang || busy} onClick={() => void go()}>{busy ? "Listening…" : "Transcribe"}</button></div>
      <p className="faint" style={{ fontSize: 13 }}>macOS turns the speech into text on this Mac; nothing is uploaded. The first time, it asks to allow speech recognition.</p>
      {langs.data && !langs.data.length && <Bad>No on-device speech language is installed. Turn on Dictation in System Settings &gt; Keyboard to download one.</Bad>}
      {busy && <Wait>This can take about as long as the recording.</Wait>}
      {(err || langs.err) && <Bad>{err ?? langs.err}</Bad>}
      {out !== null && <TextResult text={out} name={`${stem(f.name)}-transcript.txt`} src={f.path} />}
    </div>
  );
}
function Ringtone({ files }: { files: FileInput[] }) {
  const f = files[0]!, [start, setStart] = useState(0), [len, setLen] = useState(30), [said, setSaid] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const url = useMemo(() => URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: f.type || "audio/mpeg" })), [f]), au = useRef<HTMLAudioElement>(null);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const go = async () => { setBusy(true); setErr(null); try { 
    const cut = (await runTool("audio-trimmer", { files: [f] }, { start: String(start), end: String(start + len) }).promise).files?.[0]; if (!cut) throw new Error("That part of the recording could not be cut out.");
    setSaid(await runNative<string>("ringtone", { wav: await pathOf({ name: cut.name, type: "audio/wav", size: cut.bytes.length, bytes: cut.bytes }), src: f.path ?? null, name: stem(f.name) })); } catch (e) { setErr(errMsg(e)); } setBusy(false); };
  return (
    <div className="stack gap-4">
      <audio ref={au} src={url} controls style={{ width: "100%" }} />
      <div className="row-flex gap-3 wrap"><label className="row-flex gap-2"><span className="label">Starts at</span><input className="input num" style={{ width: 90 }} type="number" min={0} step={0.5} value={start} onChange={(e) => setStart(Math.max(0, Number(e.target.value) || 0))} /><span className="faint">s</span></label><button className="btn btn-ghost" onClick={() => setStart(Math.round((au.current?.currentTime ?? 0) * 10) / 10)}>Use where it is playing</button><label className="row-flex gap-2"><span className="label">Length</span><input className="input num" style={{ width: 80 }} type="number" min={1} max={30} value={len} onChange={(e) => setLen(Math.min(30, Math.max(1, Number(e.target.value) || 30)))} /><span className="faint">s</span></label></div>
      <p className="faint" style={{ fontSize: 13 }}>Makes an .m4r file. Connect your iPhone and drag it onto the phone in Finder, then choose it in Settings &gt; Sounds.</p>
      {err && <Bad>{err}</Bad>}{said && <p role="status">Saved {said}</p>}
      <div><button className="btn btn-primary" disabled={busy} onClick={() => void go()}>{busy ? "Making it…" : "Make ringtone"}</button></div>
    </div>
  );
}

/* ---------- this computer ---------- */
interface Entry { name: string; path: string; size: number; dir: boolean }
function Storage() {
  const [path, setPath] = useState<string | null>(null), s = useNative<{ path: string; parent: string | null; total: number; free: number; items: Entry[]; partial: boolean }>("mac-storage", { path }), d = s.data, top = d?.items[0]?.size ?? 1;
  return (
    <div className="stack gap-4">
      {d && <div className="stack gap-2"><div className="row-flex between"><span>{formatBytes(d.total - d.free)} used</span><span className="faint">{formatBytes(d.free)} free of {formatBytes(d.total)}</span></div><Bar v={(d.total - d.free) / d.total} /></div>}
      <div className="row-flex gap-2">{d?.parent && <button className="btn btn-secondary btn-sm" onClick={() => setPath(d.parent)}>Up</button>}<span className="mono sys-path">{d?.path ?? ""}</span></div>
      {s.err && <Bad>{s.err}</Bad>}
      {s.busy ? <Wait>Adding up sizes…</Wait> : <ul className="sys-list">{d?.items.map((e) => <li key={e.path}><button type="button" className="sys-row" onClick={() => (e.dir ? setPath(e.path) : void runNative("reveal", { path: e.path }))}><span className="stack gap-1 grow"><span>{e.name}{e.dir ? "/" : ""}</span><Bar v={e.size / top} /></span><small className="num">{formatBytes(e.size)}</small></button></li>)}</ul>}
      {d?.partial && !s.busy && <p className="faint" style={{ fontSize: 13 }}>Some folders are private or very large, so their sizes may be low.</p>}
    </div>
  );
}
interface Junk { id: string; label: string; detail: string; size: number; count: number }
function Cleaner() {
  const s = useNative<Junk[]>("mac-clean"), [on, setOn] = useState<Set<string>>(new Set()), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [said, setSaid] = useState<string | null>(null), [err, setErr] = useState<string | null>(null);
  const total = (s.data ?? []).filter((j) => on.has(j.id)).reduce((n, j) => n + j.size, 0), flip = (id: string) => { const n = new Set(on); if (!n.delete(id)) n.add(id); setOn(n); setSure(false); };
  const go = async () => { setBusy(true); setErr(null); try { setSaid(await runNative<string>("mac-clean-run", { ids: [...on] })); setOn(new Set()); await s.load(); } catch (e) { setErr(errMsg(e)); } setBusy(false); setSure(false); };
  if (s.busy && !s.data) return <Wait>Looking for files that are safe to remove…</Wait>;
  return (
    <div className="stack gap-4"><p className="muted" style={{ fontSize: 14 }}>Choose what to move to the Trash. Nothing is deleted for good until you empty it.</p>
      <ul className="sys-list">{s.data?.map((j) => <li key={j.id}><label className="sys-row"><input type="checkbox" checked={on.has(j.id)} disabled={!j.count} onChange={() => flip(j.id)} /><span className="stack grow"><span>{j.label}</span><small>{j.detail}</small></span><small className="num">{j.count ? formatBytes(j.size) : "Nothing"}</small></label></li>)}</ul>
      {(err || s.err) && <Bad>{err ?? s.err}</Bad>}{said && <p role="status">{said}</p>}
      {on.size > 0 && <div className="row-flex gap-2" style={{ justifyContent: "flex-end" }}>{sure && <button className="btn btn-secondary" onClick={() => setSure(false)}>Cancel</button>}<button className="btn btn-primary" disabled={busy} onClick={() => (sure ? void go() : setSure(true))}>{busy ? "Moving…" : sure ? `Yes, move ${formatBytes(total)} to the Trash` : `Move ${formatBytes(total)} to the Trash`}</button></div>}
    </div>
  );
}
interface App { name: string; path: string; quarantined: boolean }
function AppPicker({ fix, onPick }: { fix?: boolean; onPick: (a: App) => void }) {
  const s = useNative<App[]>("apps"), [q, setQ] = useState(""), list = (s.data ?? []).filter((a) => (!fix || a.quarantined) && a.name.toLowerCase().includes(q.trim().toLowerCase()));
  if (s.err) return <Bad>{s.err}</Bad>;
  if (!s.data) return <Wait>Finding your apps…</Wait>;
  return (<div className="stack gap-3"><input className="input" type="search" placeholder="Search apps" aria-label="Search apps" value={q} onChange={(e) => setQ(e.target.value)} />
    {!list.length && <p className="faint">{fix ? "No app in your Applications folder is held by the download check." : "No app matches that."}</p>}
    <ul className="sys-list">{list.map((a) => <li key={a.path}><button type="button" className="sys-row" onClick={() => onPick(a)}><span>{a.name}</span></button></li>)}</ul></div>);
}
function Uninstall() {
  const [app, setApp] = useState<App | null>(null), [said, setSaid] = useState<string | null>(null);
  if (said) return <p role="status">{said}</p>;
  if (!app) return <AppPicker onPick={setApp} />;
  return <UninstallOne app={app} back={() => setApp(null)} done={setSaid} />;
}
function UninstallOne({ app, back, done }: { app: App; back: () => void; done: (s: string) => void }) {
  const s = useNative<{ size: number; running: boolean; leftovers: Entry[] }>("app-details", { path: app.path }), [keep, setKeep] = useState<Set<string>>(new Set()), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const flip = (p: string) => { const n = new Set(keep); if (!n.delete(p)) n.add(p); setKeep(n); };
  const go = async () => { setBusy(true); setErr(null); try { done(await runNative<string>("app-uninstall", { path: app.path, leftovers: s.data!.leftovers.filter((l) => !keep.has(l.path)).map((l) => l.path) })); } catch (e) { setErr(errMsg(e)); setBusy(false); } };
  if (!s.data) return s.err ? <Bad>{s.err}</Bad> : <Wait>Finding what {app.name} left on this Mac…</Wait>;
  return (
    <div className="stack gap-4"><p>Move {app.name} and the files below to the Trash? You can put them back from there.</p>
      <ul className="sys-list"><li><div className="sys-row"><span className="grow">{app.path}</span><small className="num">{formatBytes(s.data.size)}</small></div></li>{s.data.leftovers.map((l) => <li key={l.path}><label className="sys-row"><input type="checkbox" checked={!keep.has(l.path)} onChange={() => flip(l.path)} /><span className="grow mono sys-path">{l.path}</span><small className="num">{formatBytes(l.size)}</small></label></li>)}</ul>
      {s.data.running && <Bad>{app.name} is open. Quit it first.</Bad>}{err && <Bad>{err}</Bad>}
      <div className="row-flex gap-2" style={{ justifyContent: "flex-end" }}><button className="btn btn-secondary" onClick={back}>Back</button><button className="btn btn-primary" disabled={busy || s.data.running} onClick={() => void go()}>{busy ? "Moving…" : "Move to the Trash"}</button></div>
    </div>
  );
}
function FixApp() {
  const [app, setApp] = useState<App | null>(null), [said, setSaid] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  if (said) return <p role="status">{said}</p>;
  if (!app) return <div className="stack gap-3"><p className="muted" style={{ fontSize: 14 }}>macOS marks downloaded apps, and sometimes calls one “damaged” when its maker has not registered with Apple. Pick the app that will not open.</p><AppPicker fix onPick={setApp} /></div>;
  return (
    <div className="stack gap-4"><p>Remove the download mark from {app.name}?</p><p className="muted" style={{ fontSize: 14 }}>This takes off the quarantine flag macOS adds to downloads, so its safety check no longer stops this one app. Only do this if you trust where {app.name} came from. If the app really is damaged, this will not repair it.</p>
      {err && <Bad>{err}</Bad>}<div className="row-flex gap-2" style={{ justifyContent: "flex-end" }}><button className="btn btn-secondary" onClick={() => setApp(null)}>Back</button><button className="btn btn-primary" disabled={busy} onClick={() => { setBusy(true); runNative<string>("app-fix", { path: app.path }).then(setSaid).catch((e) => { setErr(errMsg(e)); setBusy(false); }); }}>I trust it, remove the mark</button></div></div>
  );
}
function Battery() {
  const s = useNative<[string, string][]>("mac-battery");
  return s.err ? <Bad>{s.err}</Bad> : s.data ? <Facts rows={s.data} /> : <Wait>Reading the battery…</Wait>;
}
function Wifi() {
  const s = useNative<string[]>("mac-wifi"), [net, setNet] = useState<string | null>(null), [pw, setPw] = useState<string | null>(null), [qr, setQr] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [show, setShow] = useState(false);
  const pick = async (n: string) => {
    setNet(n); setPw(null); setQr(null); setErr(null); setShow(false); setBusy(true);
    try {
      const p = await runNative<string>("wifi-password", { name: n }); setPw(p);
      const out = await runTool("wifi-qr-code", { text: n }, { password: p, security: p ? "WPA" : "nopass", hidden: false, ecl: "M", format: "svg", border: 2, size: 220, fg: "#000000", bg: "#ffffff" }).promise, f = out.files?.[0];
      if (f) setQr(`data:image/svg+xml;utf8,${encodeURIComponent(new TextDecoder().decode(f.bytes))}`);
    } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  };
  if (s.err) return <Bad>{s.err}</Bad>;
  if (!s.data) return <Wait>Reading your saved networks…</Wait>;
  if (net) return (
    <div className="stack gap-4"><div className="row-flex between"><b style={{ fontWeight: 500 }}>{net}</b><button className="btn btn-ghost btn-sm" onClick={() => setNet(null)}>Other networks</button></div>
      {busy && !pw && <Wait>Your computer may ask you to allow this.</Wait>}{err && <Bad>{err}</Bad>}
      {qr && /* eslint-disable-next-line @next/next/no-img-element */ <img src={qr} alt={`QR code that joins ${net}`} width={220} height={220} className="sys-qr" />}
      {pw !== null && <div className="row-flex gap-2 wrap"><span className="mono">{pw ? (show ? pw : "••••••••••") : "No password"}</span>{pw && <><button className="btn btn-secondary btn-sm" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button><button className="btn btn-secondary btn-sm" onClick={() => void platform.copyText(pw)}>Copy</button></>}</div>}
      {qr && <p className="faint" style={{ fontSize: 13 }}>Point a phone’s camera at the code to join. Made on this computer.</p>}</div>
  );
  return <div className="stack gap-3"><p className="muted" style={{ fontSize: 14 }}>Pick a network to see its password and a code that joins it.</p><ul className="sys-list">{s.data.map((n) => <li key={n}><button type="button" className="sys-row" onClick={() => void pick(n)}><span>{n}</span></button></li>)}</ul></div>;
}
function SpeedTest({ id, about, label }: { id: string; about: string; label: string }) {
  const [rows, setRows] = useState<[string, string][] | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); setErr(null); setRows(null); try { setRows(await runNative<[string, string][]>(id)); } catch (e) { setErr(errMsg(e)); } setBusy(false); };
  return <div className="stack gap-4"><p className="muted" style={{ fontSize: 14 }}>{about}</p>{rows && <Facts rows={rows} />}{err && <Bad>{err}</Bad>}{busy && <Wait>Measuring…</Wait>}<div><button className="btn btn-primary" disabled={busy} onClick={() => void go()}>{rows ? "Test again" : label}</button></div></div>;
}

const PANELS: Record<string, { title: string; body: (files: FileInput[]) => ReactNode }> = {
  "clip-history": { title: "Clipboard history", body: () => <ClipHistory /> },
  "clip-translate": { title: "Translate", body: (f) => <Translate files={f} /> }, translate: { title: "Translate", body: (f) => <Translate files={f} /> },
  transcribe: { title: "Transcribe", body: (f) => <Transcribe files={f} /> }, ringtone: { title: "iPhone ringtone", body: (f) => <Ringtone files={f} /> },
  "mac-storage": { title: "Storage", body: () => <Storage /> }, "mac-clean": { title: "Cleaner", body: () => <Cleaner /> }, "mac-uninstall": { title: "Uninstall an app", body: () => <Uninstall /> },
  "mac-battery": { title: "Battery", body: () => <Battery /> }, "mac-wifi": { title: "Wi-Fi", body: () => <Wifi /> }, "mac-fix": { title: "Fix a damaged app", body: () => <FixApp /> },
  "mac-net": { title: "Network speed", body: () => <SpeedTest id="mac-net" label="Start test" about="Measures your connection with macOS’s own test. It uses the internet: it sends and receives test data with Apple’s servers, which can be over 100 MB. None of your files are involved." /> },
  "mac-disk": { title: "Disk speed", body: () => <SpeedTest id="mac-disk" label="Start test" about="Writes a temporary 512 MB file, reads it back, then removes it." /> },
};
export function SystemPanel({ id, files, onClose }: { id: string; files: FileInput[]; onClose: () => void }) {
  const p = PANELS[id]; if (!p) return null;
  return <Frame title={p.title} onClose={onClose}>{p.body(files)}</Frame>;
}
