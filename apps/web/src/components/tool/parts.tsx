"use client";
import { standIn } from "@/lib/example-art";
import { useState, type ReactNode } from "react";
import { PixelIcon, Progress, Sprite } from "../pixel";
import { DropZone } from "../dropzone";
import { Thumb } from "../preview";
import { toolIcon } from "@/lib/catalog";
import { formatBytes } from "@/lib/format";
import { typeList, type Session } from "./use-session";
import { Fields, Rows, Secret } from "./fields";

export const Example = ({ s, children = "Try an example" }: { s: Session; children?: ReactNode }) => (s.tool.example || standIn(s.tool) ? <button type="button" className="btn btn-ghost btn-sm tk-example" onClick={() => void s.tryExample()}><PixelIcon name="bolt" size={16} />{children}</button> : null);
export const Note = ({ s }: { s: Session }) => (s.note ? <div className="tk-warn" role="alert"><PixelIcon name="alert" size={18} /><span>{s.note}</span><button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => s.setNote(null)}><PixelIcon name="x" size={16} /></button></div> : null);
export const Empty = ({ s }: { s: Session }) => <div className="tk-empty"><PixelIcon name={toolIcon(s.tool)} size={28} /><h2>What you’ll get</h2><p>{s.ui.empty}</p></div>;

/** The one to three choices that matter, then the rest behind a button that names them. */
export function Settings({ s, title, children }: { s: Session; title?: string; children?: ReactNode }) {
  const all = s.tool.options, swap = s.ui.swap, main = all.filter((f) => !f.ui?.more), more = all.filter((f) => f.ui?.more); if (!all.length && !children) return null;
  const set = (k: string, v: string | number | boolean) => s.setOpt(k, v);
  return (
    <section className="tk-set" aria-label={title ?? "Settings"}>
      {children}
      {main.length > 0 && <Fields fields={main} all={all} opts={s.opts} set={set} />}
      {swap && <button type="button" className="btn btn-secondary btn-sm tk-swap" onClick={() => { const [a, b] = swap, x = s.opts[a]!; s.setOpt(a, s.opts[b]!); s.setOpt(b, x); }}><PixelIcon name="flow" size={16} />Swap them</button>}
      {more.length > 0 && <MoreSettings names={more.map((f) => f.label)}><Fields fields={more} all={all} opts={s.opts} set={set} /></MoreSettings>}
    </section>
  );
}
function MoreSettings({ names, children }: { names: string[]; children: ReactNode }) {
  return <details className="tk-more"><summary><PixelIcon name="chevron" size={16} /><span>More settings<small>{names.join(", ")}</small></span></summary>{children}</details>;
}

export function MainButton({ s, need }: { s: Session; need?: string }) {
  if (s.running) return <button type="button" className="btn btn-secondary tk-main" onClick={(e) => { if (e.detail < 2) s.cancel(); /* a double click must not start and cancel */ }}><PixelIcon name="x" size={18} />Cancel</button>;
  return <button type="button" className="btn btn-primary tk-main" data-main-action aria-describedby={need ? "tk-need" : undefined} disabled={!s.canRun} onClick={s.go}>{s.stale ? "Update the result" : s.ui.action}</button>;
}
export function Working({ s }: { s: Session }) {
  return <div className="tk-working"><Sprite state="working" size={64} /><strong>{s.ui.working}{s.prog > 0 && <span> · {Math.round(s.prog * 100)}%</span>}</strong><Progress value={s.prog} /><p>{s.progMsg || "This happens on your device."}</p></div>;
}

export const acceptOf = (s: Session) => s.tool.accepts.mime?.map((m) => (m.endsWith("/") ? `${m}*` : m)).join(",");
/** The first screen of a tool that starts from a file. */
export function Start({ s, onTyping }: { s: Session; onTyping?: (on: boolean) => void }) {
  const many = s.max > 1, few = s.min > 1 && s.max === s.min;
  return (
    <div className="tk-start"><Note s={s} />
      <DropZone multiple={many} accept={acceptOf(s)} title={s.ui.input?.label} hint={`${typeList(s.tool).join(", ")}${few ? `, ${s.min} at once` : many ? `, up to ${s.max} at once` : ""}`} onFiles={(f) => void s.addFiles(f)} />
      <p className="tk-safe"><span>{s.ui.empty}</span><span>Files stay on this device.</span><Example s={s} /></p>
      {s.takesText && <details className="tk-more tk-paste"><summary><PixelIcon name="chevron" size={16} /><span>{s.ui.input?.more ?? "Paste it as text instead"}</span></summary><textarea className="textarea" aria-label={s.ui.input?.more ?? "Paste it as text"} value={s.text} placeholder={s.ui.input?.placeholder} spellCheck={false} onChange={(e) => { onTyping?.(true); s.setText(e.target.value); }} />{s.text && onTyping && <button type="button" className="btn btn-primary tk-main" onClick={() => onTyping(false)}>Use this text</button>}</details>}</div>
  );
}

/** What a person types or pastes, in the box that suits it. Always labelled, always the same id. */
export function TextInput({ s, example = true }: { s: Session; example?: boolean }) {
  const i = s.ui.input!, set = s.setText, secret = i.control === "secret", kind = i.control === "date" || i.control === "time" ? i.control : null;
  const lines = s.text.split("\n"), help = i.help ? "tk-in-h" : undefined;
  if (i.control === "pair") return (
    <div className="tk-pair">{i.pair!.labels.map((l, n) => <div className="tk-field" key={l}><label className="tk-label" htmlFor={n ? `tk-in-${n}` : "tk-in"}>{l}</label><input id={n ? `tk-in-${n}` : "tk-in"} className="input" type={i.pair!.date ? "date" : "text"} value={lines[n] ?? ""} autoComplete="off" onChange={(e) => { const v = [lines[0] ?? "", lines[1] ?? ""]; v[n] = e.target.value; set(v.join("\n")); }} /></div>)}{i.help && <p className="tk-help">{i.help}</p>}</div>
  );
  if (i.control === "rows") return <div className="tk-field wide"><span className="tk-label" id="tk-in-l">{i.label}</span><Rows cols={i.columns!} sep={i.sep} v={s.text} set={set} labelled="tk-in-l" />{i.help && <p className="tk-help">{i.help}</p>}</div>;
  return (
    <div className="tk-field wide tk-give">
      <div className="tk-pane-top"><label htmlFor="tk-in">{i.label}</label>{example && (s.text ? null : <Example s={s} />)}</div>
      {secret ? <Secret id="tk-in" v={s.text} set={set} placeholder={i.placeholder} help={help} />
        : kind ? <input id="tk-in" className="input" type={kind} value={lines[0]} onChange={(e) => set(e.target.value)} aria-describedby={help} />
        : <textarea id="tk-in" className={`textarea ${i.control === "line" ? "tk-line" : ""}`} rows={i.control === "line" ? 1 : undefined} value={s.text} placeholder={i.placeholder} spellCheck={false} aria-describedby={help} onChange={(e) => set(e.target.value)} />}
      {secret && <p className="tk-help">Checked on this device. It is never sent or saved.</p>}
      {i.help && <p className="tk-help" id="tk-in-h">{i.help}</p>}
    </div>
  );
}

export function FileList({ s }: { s: Session }) {
  const order = s.ui.order ?? (s.ui.layout === "file" ? s.min > 1 : s.ui.layout === "visual" && s.max > 1 && !s.ui.each), [drag, setDrag] = useState<number | null>(null), [over, setOver] = useState<number | null>(null), [said, setSaid] = useState("");
  const move = (from: number, to: number) => { if (to < 0 || to >= s.files.length) return; setSaid(`${s.files[from]!.name} is now number ${to + 1}`); s.moveFile(from, to); };
  return (
    <section className="tk-list" aria-label="Your files">
      <div className="tk-pane-top"><h2>{s.files.length === 1 ? "Your file" : `${s.files.length} files`}</h2>{order && s.files.length > 1 && <span className="tk-size">Used from top to bottom</span>}{s.files.length > 1 && <button type="button" className="btn btn-ghost btn-sm" onClick={s.again}>Remove all</button>}</div>
      <ol>{s.files.map((f, i) => (
        <li key={`${f.name}-${f.size}-${s.files.slice(0, i).filter((x) => x.name === f.name && x.size === f.size).length}`} data-drag={drag === i} data-over={over === i && drag !== null && drag !== i} draggable={order}
          onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/x-flick-row", String(i)); }}
          onDragOver={(e) => { if (drag === null) return; e.preventDefault(); e.stopPropagation(); setOver(i); }}
          onDrop={(e) => { if (drag === null) return; e.preventDefault(); e.stopPropagation(); move(drag, i); setDrag(null); setOver(null); }}
          onDragEnd={() => { setDrag(null); setOver(null); }}>
          {order && <span className="tk-n" aria-hidden="true">{i + 1}</span>}
          <Thumb file={f} /><span className="tk-name" title={f.name}>{f.name}<small>{formatBytes(f.size)}</small></span>
          {order && s.files.length > 1 && <><button type="button" className="icon-btn tk-up" aria-label={`Move ${f.name} up`} disabled={i === 0} onClick={() => move(i, i - 1)}><PixelIcon name="chevron" size={16} /></button><button type="button" className="icon-btn tk-down" aria-label={`Move ${f.name} down`} disabled={i === s.files.length - 1} onClick={() => move(i, i + 1)}><PixelIcon name="chevron" size={16} /></button></>}
          <button type="button" className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => s.removeFile(i)}><PixelIcon name="x" size={16} /></button>
        </li>))}</ol>
      <p className="sr-only" role="status">{said}</p>
    </section>
  );
}
