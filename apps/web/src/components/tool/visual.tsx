"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { OutputFile } from "@flick/core";
import { PixelIcon } from "../pixel";
import { DropZone } from "../dropzone";
import { kindOf, PdfPages, Swatches, Thumb, useObjectUrl, type PFile } from "../preview";
import { formatBytes } from "@/lib/format";
import type { Session } from "./use-session";
import { acceptOf, Empty, Example, MainButton, Note, Settings, Start, TextInput, Working, FileList } from "./parts";
import { CopyButton, TextOut, useSave } from "./results";
import { TextResult } from "./report";
import { ErrorNote } from "./after";
import { PagePicker, StagePicker, TrimPicker } from "./pickers";

type Size = { w: number; h: number };
/** One file, shown for what it is: a picture on a see-through board, a player, pages, or its icon. */
export function Peek({ file, onSize, onPlayer }: { file: PFile; onSize?: (s: Size | null) => void; onPlayer?: (e: HTMLMediaElement) => void }) {
  const kind = kindOf(file), url = useObjectUrl(kind === "image" || kind === "audio" || kind === "video" ? file : null);
  if (kind === "pdf") return <PdfPages file={file} pages={3} />;
  if (/\.zip$/i.test(file.name)) return <InZip file={file} />;
  if (kind !== "image" && kind !== "audio" && kind !== "video") return <div className="tk-badge"><Thumb file={file} size={72} /><span>{file.name}</span></div>;
  if (!url) return <span className="skeleton tk-peek" />;
  if (kind === "image") return <Seen key={url} file={file} url={url} onSize={onSize} />;
  return kind === "video" ? <video className="tk-peek" src={url} controls playsInline aria-label={file.name} onLoadedMetadata={(e) => { onSize?.({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight }); onPlayer?.(e.currentTarget); }} />
    : <audio src={url} controls aria-label={file.name} onLoadedMetadata={(e) => onPlayer?.(e.currentTarget)} />;
}

/** A picture, or a plain sentence when the browser cannot open it. */
function Seen({ file, url, onSize }: { file: PFile; url: string; onSize?: (s: Size | null) => void }) {
  const [bad, setBad] = useState(false);
  if (bad) return <div className="tk-badge" role="status"><PixelIcon name="alert" size={32} /><span>{file.name} can’t be shown. It may be damaged, or not really a picture.</span></div>;
  return <img className="tk-peek" src={url} alt={file.name} draggable={false} onError={() => setBad(true)} onLoad={(e) => onSize?.({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />;
}

/** A ZIP of pictures, shown as its pictures. */
function InZip({ file }: { file: PFile }) {
  const [inside, setInside] = useState<PFile[] | null>(null);
  useEffect(() => { let on = true; void import("@flick/tools/src/ui/unzip").then((m) => { if (on) setInside(m.picturesInZip(file.bytes!)); }).catch(() => { if (on) setInside([]); }); return () => { on = false; }; }, [file]);
  if (!inside) return <span className="skeleton tk-peek" />;
  if (!inside.length) return <div className="tk-badge"><Thumb file={file} size={72} /><span>{file.name}</span></div>;
  return <ul className="tk-inzip" aria-label={`Pictures in ${file.name}`}>{inside.map((f) => <li key={f.name}><Pic file={f} /><small>{f.name.split("/").pop()}</small></li>)}</ul>;
}
function Pic({ file }: { file: PFile }) { const url = useObjectUrl(file); return url ? <img src={url} alt="" /> : <span className="skeleton" />; }

/** The CSS a tool wrote, worn by a real element. It lives in a shadow root, so it can reach nothing else on the page. */
function Worn({ css, on }: { css: string; on: NonNullable<Session["ui"]["preview"]> }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current; if (!el) return; const root = el.shadowRoot ?? el.attachShadow({ mode: "open" }), sheet = new CSSStyleSheet(), rules = /[{]/.test(css), cls = /\.([\w-]+)[^{]*\{/.exec(css)?.[1] ?? "x";
    sheet.replaceSync(`:host{display:grid;place-items:center;width:100%;min-height:inherit}.base{box-sizing:border-box;${on === "text" ? "font:700 clamp(32px,7vw,72px)/1.1 system-ui;text-align:center" : on === "background" ? "width:100%;align-self:stretch;min-height:360px" : on === "box" ? "width:min(260px,70%);aspect-ratio:4/3;background:#fff;display:grid;place-items:center;font:500 16px system-ui;color:#222" : ""}}\n${rules ? css : `.base{${css}}`}`);
    root.adoptedStyleSheets = [sheet]; const x = document.createElement(on === "button" ? "button" : "div"); x.className = `base ${cls}`; x.textContent = on === "text" ? "Your text" : on === "button" ? "Press me" : ""; root.replaceChildren(x);
  }, [css, on]);
  return <div ref={host} className="tk-worn" data-on={on} data-glass={/backdrop-filter/.test(css)} role="img" aria-label="Preview of this style" />;
}
const COLOURS = /#(?:[0-9a-f]{8}|[0-9a-f]{6})\b/gi;

/** A large picture of the result beside the settings that change it. */
export function VisualLayout({ s }: { s: Session }) {
  const save = useSave(), pick = s.ui.picker, [size, setSize] = useState<Size | null>(null), [player, setPlayer] = useState<HTMLMediaElement | null>(null), [length, setLength] = useState(0), [before, setBefore] = useState(false), [saving, setSaving] = useState(false), [nth, setNth] = useState(0);
  const src = s.files[s.cur], made = s.out?.files ?? [], shown = made[Math.min(nth, made.length - 1)], css = s.ui.preview, boxOn = pick?.kind === "box" && (!pick.when || pick.when.is.includes(s.opts[pick.when.key]!));
  useEffect(() => { setSize(null); setLength(0); setNth(0); setBefore(false); }, [src]);
  // Where you point at the original, the original stays in view; the finished one is a press away.
  const edits = boxOn || pick?.kind === "trim", [tab, setTab] = useState<"edit" | "done">("edit"); useEffect(() => { if (s.out && !s.live) setTab("done"); }, [s.out, s.live]);
  const colours = useMemo(() => (css === "colors" && s.out?.text ? [...new Set(s.out.text.match(COLOURS) ?? [])].slice(0, 40) : []), [css, s.out]);
  if (s.takesFiles && !s.files.length && s.min > 0 && !s.takesText) return <Start s={s} />;

  const onPlayer = (e: HTMLMediaElement) => { setPlayer(e); const d = e.duration; if (Number.isFinite(d)) setLength(d); else { e.addEventListener("durationchange", () => { if (Number.isFinite(e.duration)) { setLength(e.duration); e.currentTime = 0; } }); e.currentTime = 1e7; } };
  const editing = edits && src && (tab === "edit" || !shown), canFlip = !editing && !!src && !!shown && made.length === 1 && kindOf(src) === kindOf(shown) && kindOf(shown) !== "pdf";
  const stage = s.err ? <ErrorNote s={s} />
    : s.running && !s.out && !s.live ? <Working s={s} />
    : editing ? <><StagePicker s={s} size={size}><Peek key={src.name} file={src} onSize={setSize} onPlayer={onPlayer} /></StagePicker><TrimPicker s={s} player={player} length={length} /></>
    : pick?.kind === "order" && src ? <PagePicker s={s} />
    : css && s.out?.text && css !== "colors" ? <Worn css={s.out.text} on={css} />
    : colours.length ? <Swatches colors={colours} />
    : shown ? (pick?.kind === "boxes" && size && !before ? <StagePicker s={s} size={size}><Peek file={shown} /></StagePicker> : <Peek file={before && src ? src : shown} onSize={setSize} />)
    : s.out?.text ? <TextResult s={s} out={s.out} wait={s.behind} />
    : src ? <Peek file={src} onSize={setSize} />
    : <Empty s={s} />;
  const all = s.eachOne || made.length > 1, download = async () => {
    if (!s.eachOne) { void (made.length > 1 ? save.all(made) : save.one(shown!)); return; }
    setSaving(true); const o = await s.runAll(); setSaving(false); const f = o?.files ?? []; if (f.length) void (f.length > 1 ? save.all(f) : save.one(f[0]!));
  };
  const textOnly = !!s.out?.text && !made.length;
  return (
    <div className="tk-two tk-visual">
      <div className="tk-stagebox">
        <div className="tk-stage" data-busy={s.behind && !editing} data-kind={shown ? kindOf(shown) : css ?? "none"}>{stage}</div>
        <div className="tk-under">
          {editing && shown && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab("done")}>See the result</button>}
          {edits && !editing && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab("edit")}>Change the selection</button>}
          {!s.err && shown && !css && s.out?.text && !/^\s*</.test(s.out.text) && (s.out.text.length < 320 ? <p className="tk-help tk-said">{s.out.text}</p> : <details className="tk-more tk-said"><summary><PixelIcon name="chevron" size={16} /><span>Details</span></summary><TextResult s={s} out={{ text: s.out.text }} wait={s.behind} /></details>)}
          {canFlip && <button type="button" className="btn btn-secondary btn-sm" aria-pressed={before} onClick={() => setBefore(!before)}>{before ? "Show the result" : "Show the original"}</button>}
          {shown && !s.err && <span className="tk-size">{fact(shown, size, before, !!editing)}</span>}
          {made.length > 1 && <div className="tk-strip" role="group" aria-label="Results">{made.slice(0, 60).map((f, i) => <button key={`${f.name}-${i}`} type="button" aria-pressed={i === nth} aria-label={f.name} title={f.name} onClick={() => { setNth(i); setBefore(false); }}><Thumb file={f} size={52} /></button>)}</div>}
          {s.files.length > 1 && s.ui.each && <div className="tk-strip" role="group" aria-label="Your pictures">{s.files.map((f, i) => <button key={`${f.name}-${i}`} type="button" aria-pressed={i === s.cur} aria-label={f.name} title={f.name} onClick={() => s.setCur(i)}><Thumb file={f} size={52} /></button>)}</div>}
        </div>
      </div>
      <div className="tk-in">
        <Note s={s} />
        <Settings s={s}>
          {s.takesText && <TextInput s={s} />}
          {pick?.kind === "pages" && <PagePicker s={s} />}
        </Settings>
        {textOnly && css && <TextOut out={s.out!} download={`${s.tool.id}.css`} wait={s.behind} plain label={s.ui.action} />}
        {!textOnly && <div className="tk-act">{!s.live && (!s.out || s.stale || s.running) ? <MainButton s={s} />
          : <button type="button" className="btn btn-primary tk-main" data-main-action disabled={!shown || s.behind || saving || !!s.err} onClick={() => void download()}><PixelIcon name="download" size={18} />{saving ? "Working on all of them" : all ? `Download all ${s.eachOne ? s.files.length : made.length}` : s.live ? s.ui.action : "Download"}</button>}
          {!s.files.length && !s.takesText && !s.live && <Example s={s} />}</div>}
        {s.takesFiles && <Source s={s} />}
      </div>
    </div>
  );
}
const fact = (f: OutputFile, size: Size | null, before: boolean, editing: boolean) => [size && !before && !editing && kindOf(f) === "image" ? `${size.w} × ${size.h}` : "", formatBytes(f.bytes.length)].filter(Boolean).join(" · ");

/** The files behind the picture: which, one more, or another instead. */
function Source({ s }: { s: Session }) {
  const many = s.max > 1, n = s.files.length, left = s.min - n;
  return (
    <div className="tk-source">
      {n > 1 && !s.ui.each && s.ui.layout === "visual" ? <FileList s={s} /> : n > 0 && <p><span>{n === 1 ? s.files[0]!.name : `${n} files`}</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => { const t = s.text; s.again(); if (t) s.setText(t); }}>{n > 1 ? "Remove all" : "Remove"}</button></p>}
      {(!n || many && n < s.max || s.max === 1) && <DropZone compact multiple={many} accept={acceptOf(s)} title={!n ? (s.takesText || !s.min ? (s.ui.input?.more ?? "Add a picture") : s.ui.input!.label) : left > 0 ? `Add ${left} more to start` : many ? (s.ui.input?.more ?? "Add more") : "Use another file"} onFiles={(f) => void s.addFiles(f)} />}
    </div>
  );
}
