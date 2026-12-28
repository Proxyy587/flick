"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { OutputFile, ResultView, Tone, ToolOutput } from "@flick/core";
import { PixelIcon } from "../pixel";
import { useApp } from "../app";
import { Compare, kindOf, Thumb, useObjectUrl } from "../preview";
import { downloadOutput, downloadZip } from "@/lib/files";
import { platform } from "@/lib/platform";
import { formatBytes } from "@/lib/format";
import type { Session } from "./use-session";
import { TextResult } from "./report";
import { Peek } from "./visual";

/** Copies and says so in the button itself. */
export function CopyButton({ text, label = "Copy", main, small, name, wait }: { text: string; wait?: boolean; label?: string; main?: boolean; small?: boolean; name?: string }) {
  const [said, setSaid] = useState(""), t = useRef<ReturnType<typeof setTimeout>>(undefined); useEffect(() => () => clearTimeout(t.current), []);
  const copy = async () => { try { await platform.copyText(text); setSaid("Copied"); } catch { setSaid("Copy failed"); } clearTimeout(t.current); t.current = setTimeout(() => setSaid(""), 1600); };
  return <button type="button" className={`btn ${main ? "btn-primary" : "btn-secondary"} ${small ? "btn-sm" : ""}`} data-main-action={main || undefined} aria-label={name && !said ? name : undefined} disabled={wait} onClick={copy}><PixelIcon name={said === "Copied" ? "check" : "copy"} size={small ? 16 : 18} /><span aria-live="polite">{said || label}</span></button>;
}
export function useSave() {
  const { toast } = useApp(), fail = (e: unknown) => toast(`Could not save: ${(e as Error).message ?? e}`);
  return { one: (f: OutputFile) => downloadOutput(f).catch(fail), all: (f: OutputFile[]) => downloadZip(f).catch(fail) };
}

const TONE_ICON = { good: "check", ok: "alert", bad: "x" } as const;
export function Mark({ tone }: { tone: Tone }) { return <span className="tk-mark" data-tone={tone} aria-hidden="true"><PixelIcon name={TONE_ICON[tone]} size={16} /></span>; }

/** One large answer, what it is made of, then the details. */
export function Answer({ view, text, wait }: { view: Extract<ResultView, { kind: "answer" }>; text?: string; wait?: boolean }) {
  const total = view.parts?.reduce((s, p) => s + p.value, 0) ?? 0;
  return (
    <div className="tk-answer">
      <div className="tk-big"><span>{view.label}</span><output>{view.value}</output></div>
      {view.parts && total > 0 && <div className="tk-parts"><div className="tk-bar" aria-hidden="true">{view.parts.map((p) => <i key={p.label} style={{ flexGrow: p.value / total }} />)}</div>
        <ul>{view.parts.map((p) => <li key={p.label}><i aria-hidden="true" />{p.label} <b>{Math.round((p.value / total) * 100)}%</b></li>)}</ul></div>}
      {view.rows && <dl className="tk-rows-out">{view.rows.map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl>}
      {text && <div><CopyButton text={text} main wait={wait} label="Copy result" /></div>}
      {view.note && <p className="tk-note">{view.note}</p>}
    </div>
  );
}
export function AnswerTable({ table }: { table: { head: string[]; rows: string[][] } }) {
  const [all, setAll] = useState(false), rows = all ? table.rows : table.rows.slice(0, 24);
  return (
    <section className="tk-tablebox" aria-label="Payment table"><div className="tk-scroll" tabIndex={0}><table><thead><tr>{table.head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
      {rows.length < table.rows.length && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAll(true)}>Show all {table.rows.length} rows</button>}</section>
  );
}

/** Verdict, why, how to fix it. */
export function Verdict({ view, children }: { view: Extract<ResultView, { kind: "verdict" }>; children?: ReactNode }) {
  return (
    <div className="tk-verdict" data-tone={view.tone}>
      <div className="tk-verdict-top"><Mark tone={view.tone} /><div><strong>{view.title}</strong>{view.detail && <p>{view.detail}</p>}</div></div>
      {view.score && <div className="tk-score" role="img" aria-label={`${view.score.value} out of ${view.score.max}`}>{Array.from({ length: view.score.max }, (_, i) => <i key={i} data-on={i < view.score!.value} />)}</div>}
      {!!view.points?.length && <div><h3>Why</h3><ul>{view.points.map((p) => <li key={p.text}><Mark tone={p.tone} />{p.text}</li>)}</ul></div>}
      {!!view.tips?.length && <div><h3>How to fix it</h3><ul className="tk-tips">{view.tips.map((t) => <li key={t}>{t}</li>)}</ul></div>}
      {children}
      {view.note && <p className="tk-note">{view.note}</p>}
    </div>
  );
}

/** What a file tool made: the one fact that matters, one Download, then a look at it. */
export function FileResult({ s }: { s: Session }) {
  const save = useSave(), out = s.out!, files = out.files ?? [], many = files.length > 1, head = out.view?.kind === "headline" ? out.view : null;
  const one = files[0], src = s.files.length === 1 && s.files[0]!.bytes.length ? s.files[0]! : null;
  const before = useObjectUrl(src && one && !many && kindOf(src) === "image" && kindOf(one) === "image" ? src : null), after = useObjectUrl(before && one ? one : null);
  // Sliding between them only makes sense when both have the same shape: not after a turn or a crop.
  const [alike, setAlike] = useState<boolean | null>(null);
  useEffect(() => { setAlike(null); if (!before || !after) return; let on = true; const shape = (u: string) => new Promise<number>((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth / i.naturalHeight); i.onerror = () => ok(0); i.src = u; }); void Promise.all([shape(before), shape(after)]).then(([a, b]) => { if (on) setAlike(a! > 0 && Math.abs(a! / b! - 1) < 0.02); }); return () => { on = false; }; }, [before, after]);
  if (!one) return <TextResult s={s} out={out} />;
  return (
    <div className="tk-done">
      <div className="tk-done-top"><Mark tone="good" /><div><strong>{head?.title ?? (many ? `${files.length} files are ready` : "Your file is ready")}</strong><p>{head?.detail ?? (many ? formatBytes(files.reduce((n, f) => n + f.bytes.length, 0)) : `${one.name} · ${formatBytes(one.bytes.length)}`)}</p></div></div>
      <button type="button" className="btn btn-primary tk-main" data-main-action disabled={s.stale} onClick={() => void (many ? save.all(files) : save.one(one))}><PixelIcon name="download" size={18} />{many ? `Download all ${files.length} as a ZIP` : "Download"}</button>
      {before && after && alike === null ? <span className="skeleton tk-peek" /> : before && after && alike ? <Compare before={before} after={after} beforeLabel="Before" afterLabel="After" /> : !many && one && !many && kindOf(one) !== "other" && kindOf(one) !== "text" ? <div className="tk-stage"><Peek file={one} /></div> : null}
      {out.text && !out.view && <TextResult s={s} out={{ text: out.text }} />}
      {many && <ul className="tk-files">{files.slice(0, 60).map((f, i) => { const was = s.files.length === files.length ? s.files[i]!.size : 0; return <li key={`${f.name}-${i}`}><Thumb file={f} /><span className="tk-name" title={f.name}>{f.name}</span><span className="tk-size">{was > f.bytes.length ? `${formatBytes(was)} → ` : ""}{formatBytes(f.bytes.length)}</span><button type="button" className="icon-btn" aria-label={`Download ${f.name}`} title="Download" onClick={() => void save.one(f)}><PixelIcon name="download" size={18} /></button></li>; })}</ul>}
    </div>
  );
}

/** Text out, with Copy always in the same place. */
/** What a tool counted or warns about, which is not part of the text you copy. */
export function Facts({ meta }: { meta?: ToolOutput["meta"] }) {
  const all = Object.entries(meta ?? {}).filter(([k, v]) => k !== "swatches" && typeof v !== "boolean" && String(v).trim()), say = all.filter(([k]) => /^(warnings?|notes?|skipped)$/.test(k) && Number.isNaN(Number(all.find(([x]) => x === k)![1]))), rest = all.filter((x) => !say.includes(x) && !/^(warnings|functions)$/.test(x[0]) && String(x[1]).length < 60);
  return <>{say.map(([k, v]) => <p key={k} className="tk-tone" data-tone={k.startsWith("warn") ? "warn" : undefined}><i aria-hidden="true" />{String(v)}</p>)}{rest.length > 0 && <p className="tk-facts">{rest.slice(0, 5).map(([k, v]) => <span key={k}>{k.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()} <b>{typeof v === "number" ? v.toLocaleString("en-US") : String(v)}</b></span>)}</p>}</>;
}

export function TextOut({ out, download, wait, diff, plain, label }: { out: ToolOutput; download: string; wait?: boolean; /** Lines that start with + or - are coloured. */ diff?: boolean; /** No heading: it sits under a picture of the same thing. */ plain?: boolean; label?: string }) {
  const text = out.text ?? "", cut = text.length > 200_000, size = text.length.toLocaleString("en-US"), lines = text.split("\n").length;
  return (
    <>
      {!plain && <div className="tk-pane-top"><h2>Result</h2><span className="tk-size">{lines} {lines === 1 ? "line" : "lines"} · {size} characters</span></div>}
      <pre className="tk-out" data-prose={!/^\s{2,}\S/m.test(text.slice(0, 20_000)) || lines < 4} tabIndex={0} aria-label="Result text">{diff && /^[+~-] /m.test(text) ? text.slice(0, 200_000).split("\n").map((l, i) => <span key={i} className="pv-dl" data-k={l.startsWith("+ ") ? "add" : l.startsWith("- ") ? "del" : ""}>{l}{"\n"}</span>) : cut ? text.slice(0, 200_000) : text}</pre>
      {cut && <p className="tk-note">Only the first part is shown here. Copy and Download give you all of it.</p>}
      <Facts meta={out.meta} />
      <div className="tk-pane-act"><CopyButton text={text} main wait={wait} label={label} /><button type="button" className="btn btn-secondary" disabled={wait} onClick={() => void platform.saveFile(download, "text/plain", new TextEncoder().encode(text))}><PixelIcon name="download" size={18} />Download</button></div>
    </>
  );
}
