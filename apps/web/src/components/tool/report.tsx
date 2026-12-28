"use client";
import type { Tone, ToolOutput } from "@flick/core";
import { leadOf, looksLikeCode, readReport, type Block } from "@flick/tools/src/ui/report";
import { PixelIcon } from "../pixel";
import { CsvTable, Swatches } from "../preview";
import { platform } from "@/lib/platform";
import { Answer, CopyButton, Mark, TextOut, Verdict } from "./results";
import type { Session } from "./use-session";

/** Any text answer, laid out: the answer large, then its details. Copy always gives the tool's full text. */
export function Report({ text, wait, name, mainKey, quiet }: { text: string; wait?: boolean; name: string; mainKey?: string; /** It sits under a finished file, which is the real answer: no large line unless one is asked for. */ quiet?: boolean }) {
  const all = readReport(text), first = leadOf(all, mainKey), plain = quiet && !mainKey, lead = plain ? null : first.lead, rest = plain ? all : first.rest, long = !!lead && (lead.value.length > 34 || !lead.label && lead.value.length > 22);
  return (
    <div className="tk-report">
      {lead && <div className="tk-big" data-long={long} data-said={!!lead && !lead.label && lead.value.length > 60} data-mid={!long && lead.value.length > 11}>{lead.label && <span>{lead.label}</span>}{lead.tone && <Mark tone={lead.tone} />}<output>{lead.value}</output></div>}
      {rest.map((b, i) => <Part key={i} b={b} />)}
      <div className="tk-act"><CopyButton text={text} main wait={wait} label="Copy result" />{text.length > 600 && <button type="button" className="btn btn-secondary" disabled={wait} onClick={() => void platform.saveFile(`${name}.txt`, "text/plain", new TextEncoder().encode(text))}><PixelIcon name="download" size={18} />Download</button>}</div>
    </div>
  );
}
function Part({ b }: { b: Block }) {
  const head = b.title && <h3>{b.title}</h3>;
  if (b.kind === "rows") return <div>{head}<dl className="tk-rows-out">{b.rows.map(([l, v], i) => <div key={i}><dt>{l}</dt><dd>{v}</dd></div>)}</dl></div>;
  if (b.kind === "marks") return <div>{head}<ul className="tk-marks">{b.marks.map((m, i) => <li key={i}><Mark tone={m.tone as Tone} /><span><b>{m.text}</b>{m.detail && <small>{m.detail}</small>}</span><i>{m.word.toLowerCase()}</i></li>)}</ul></div>;
  if (b.kind === "table") return <div>{head}<div className="tk-tablebox"><div className="tk-scroll" tabIndex={0}><table>{b.head && <thead><tr>{b.head.map((h, i) => <th key={i} scope="col">{h || <span className="sr-only">Note</span>}</th>)}</tr></thead>}<tbody>{b.rows.slice(0, 400).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div></div></div>;
  return <div>{head}{b.lines.length === 1 && !head ? <p className="tk-note">{b.lines[0]}</p> : <ul className="tk-lines">{b.lines.slice(0, 1000).map((l, i) => <li key={i} style={{ paddingLeft: `${Math.min(8, /^\s*/.exec(l)![0].length) * 4}px` }}>{l.trim()}</li>)}</ul>}</div>;
}
/** Written before the page's own code, so looking at a preview never fetches a picture or font from someone's server. */
const SEALED = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:">`;
/** A web page a tool wrote, shown as a page. The sandbox gives it no scripts, no forms and no way back into Flick. */
export function WebPage({ html }: { html: string }) { const at = /<head[^>]*>/i.exec(html), page = at ? html.slice(0, at.index + at[0].length) + SEALED + html.slice(at.index + at[0].length) : SEALED + html; return <iframe className="tk-web" title="Preview of the page" sandbox="" srcDoc={page} />; }

/** One thing per line, each with its own Copy. "Name: text" and "Name  text" lines show the name above. */
export function CopyList({ text, wait }: { text: string; wait?: boolean }) {
  const parts = text.split(/\n\n---\n\n/);
  if (parts.length > 1) return <div className="tk-report"><ol className="tk-many tk-posts">{parts.map((p, i) => <li key={i}><span><small>{i + 1} of {parts.length} · {[...p].length} characters</small><p>{p}</p></span><CopyButton small wait={wait} text={p} name={`Copy post ${i + 1}`} /></li>)}</ol><div className="tk-act"><CopyButton text={parts.join("\n\n")} main wait={wait} label="Copy all of it" /></div></div>;
  const lines = text.split("\n").filter((l) => l.trim());
  return (
    <div className="tk-report"><ul className="tk-many tk-named">{lines.slice(0, 300).map((l, i) => { const m = /^([A-Za-z][^:]{0,30}?)(?::\s+|\s{2,})(\S.*)$/.exec(l); return <li key={i}><span>{m && <small>{m[1]}</small>}<code>{m ? m[2] : l}</code></span>{lines.length > 1 && <CopyButton small wait={wait} text={m ? m[2]! : l} name={m ? `Copy ${m[1]}` : `Copy line ${i + 1}`} />}</li>; })}</ul>
      <div className="tk-act"><CopyButton text={lines.length > 1 ? text : lines[0]?.replace(/^[A-Za-z][^:]{0,30}?(?::\s+|\s{2,})(?=\S)/, "") ?? text} main wait={wait} label={lines.length > 1 ? `Copy all ${lines.length}` : "Copy"} /></div></div>
  );
}

/** Whatever text a tool gave, in the shape that suits it. */
export function TextResult({ s, out, wait }: { s: Session; out: ToolOutput; wait?: boolean }) {
  const v = out.view, text = out.text ?? "", l = s.ui.layout, show = s.ui.show ?? (l === "calculator" || l === "check" || l === "file" ? "report" : "text"), ext = s.tool.accepts.mime?.[0] === "application/json" ? "json" : show === "table" ? "csv" : "txt", swatches = typeof out.meta?.swatches === "string" ? out.meta.swatches.split(",") : [];
  if (v?.kind === "answer") return <Answer view={v} text={text} wait={wait} />;
  if (v?.kind === "verdict") return <Verdict view={v} />;
  const line = l === "calculator" && text.length < 90 && !text.trim().includes("\n");
  const page = text || (show === "page" && out.files?.[0] ? new TextDecoder().decode(out.files[0].bytes) : "");
  const body = show === "page" ? <><WebPage html={page} /><div className="tk-act"><CopyButton text={page} main wait={wait} label="Copy the HTML" /><button type="button" className="btn btn-secondary" disabled={wait} onClick={() => void platform.saveFile(`${s.tool.id}.html`, "text/html", new TextEncoder().encode(page))}><PixelIcon name="download" size={18} />Download</button></div></>
    : line ? <Report text={text} wait={wait} name={s.tool.id} /> : show === "list" ? <CopyList text={text} wait={wait} />
    : show === "report" && text && !looksLikeCode(text) ? <Report text={text} wait={wait} name={s.tool.id} mainKey={s.ui.key} quiet={!!s.out?.files?.length} />
    : <>{show === "table" && <CsvTable text={text} />}<TextOut out={out} download={`${s.tool.id}.${ext}`} wait={wait} diff={l === "check"} /></>;
  return swatches.length ? <div className="tk-report"><Swatches colors={swatches} />{body}</div> : body;
}
