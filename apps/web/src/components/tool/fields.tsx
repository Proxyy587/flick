"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { OptionField, Options, RowColumn } from "@flick/core";
import { PixelIcon } from "../pixel";

type Value = string | number | boolean;
type Set = (k: string, v: Value) => void;
type Num = Extract<OptionField, { kind: "number" }>;
type Pick = Extract<OptionField, { kind: "select" }>;

export const visible = (f: OptionField, o: Options) => !f.ui?.showIf || f.ui.showIf.is.includes(o[f.ui.showIf.key]!);
/** Text options that hold a password are hidden on screen, whatever their entry says. */
const SECRET = /^(password|secret|owner|passphrase)$/;
/** Units drawn inside another control are not drawn again on their own. */
const nested = (all: OptionField[]) => new Set(all.map((f) => f.ui?.unitFrom?.key).filter(Boolean));

/** A set of options: runs of chips share one line, everything else is a labelled control. */
export function Fields({ fields, all, opts, set }: { fields: OptionField[]; all: OptionField[]; opts: Options; set: Set }) {
  const skip = nested(all), shown = fields.filter((f) => !skip.has(f.key) && visible(f, opts)), out: ReactNode[] = [];
  for (let i = 0; i < shown.length; i++) {
    const f = shown[i]!;
    if (f.ui?.control === "chip") {
      const run = [f]; while (shown[i + 1]?.ui?.control === "chip" && shown[i + 1]!.ui!.group === f.ui.group) run.push(shown[++i]!);
      out.push(<div key={f.key} className="tk-field wide"><span className="tk-label" id={`g-${f.key}`}>{f.ui.group}</span><div className="tk-chips" role="group" aria-labelledby={`g-${f.key}`}>{run.map((c) => <button key={c.key} type="button" data-opt={c.key} aria-pressed={opts[c.key] === true} onClick={() => set(c.key, opts[c.key] !== true)}>{opts[c.key] === true && <PixelIcon name="check" size={16} />}{c.label}</button>)}</div></div>);
    } else out.push(<Control key={f.key} f={f} all={all} opts={opts} set={set} />);
  }
  return <div className="tk-fields">{out}</div>;
}

function Control({ f, all, opts, set }: { f: OptionField; all: OptionField[]; opts: Options; set: Set }) {
  const uid = useId(), id = `${uid}${f.key}`, help = f.ui?.help ? `${id}-h` : undefined, v = opts[f.key]!, put = (x: Value) => set(f.key, x);
  if (f.kind === "boolean") return (
    <div className="tk-field tk-switch" data-opt={f.key}><label htmlFor={id}>{f.label}</label><button id={id} type="button" role="switch" className="switch" aria-checked={v === true} aria-describedby={help} onClick={() => put(v !== true)} />{help && <p className="tk-help" id={help}>{f.ui!.help}</p>}</div>
  );
  if (f.ui?.control === "details") return <Details f={f} v={String(v)} set={put} />;
  const seg = f.kind === "select" && f.ui?.control !== "select" && f.options.length <= 4 && f.options.every((o) => o.label.length <= 18);
  const rows = f.ui?.control === "rows", group = seg || rows || f.ui?.control === "colors";
  const body = f.kind === "number" ? <NumberControl f={f} id={id} v={v as number} set={put} help={help} unit={f.ui?.unitFrom ? (all.find((x) => x.key === f.ui!.unitFrom!.key) as Pick | undefined) : undefined} opts={opts} setAny={set} />
    : f.kind === "select" ? (seg ? <Segments f={f} v={String(v)} set={put} labelled={`${id}-l`} /> : <select id={id} className="select" value={String(v)} aria-describedby={help} onChange={(e) => put(e.target.value)}>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>)
    : rows ? <Rows cols={f.ui!.columns!} v={String(v)} set={put} labelled={`${id}-l`} />
    : f.kind === "textarea" ? <textarea id={id} className="textarea tk-area" rows={3} value={String(v)} placeholder={f.ui?.placeholder ?? f.placeholder} aria-describedby={help} onChange={(e) => put(e.target.value)} />
    : f.ui?.control === "color" ? <Color id={id} v={String(v)} set={put} label={f.label} help={help} />
    : f.ui?.control === "colors" ? <Colors v={String(v)} set={put} label={f.label} />
    : f.ui?.control === "secret" || SECRET.test(f.key) ? <Secret id={id} v={String(v)} set={put} placeholder={f.ui?.placeholder ?? f.placeholder} help={help} />
    : <input id={id} className="input" list={f.ui?.suggest ? `${id}-s` : undefined} type={f.ui?.control === "date" || f.ui?.control === "month" || f.ui?.control === "time" ? f.ui.control : "text"} value={String(v)} placeholder={f.ui?.placeholder ?? f.placeholder} aria-describedby={help} autoComplete="off" spellCheck={false} onChange={(e) => put(e.target.value)} />;
  return (
    <div className={`tk-field ${f.kind === "textarea" || rows || seg && f.options.length > 2 || f.ui?.control === "colors" || f.kind === "number" && f.ui?.slider ? "wide" : ""}`} data-opt={f.key}>
      {group ? <span className="tk-label" id={`${id}-l`}>{f.label}</span> : <label className="tk-label" htmlFor={id}>{f.label}</label>}
      {body}
      {f.ui?.suggest && <datalist id={`${id}-s`}>{f.ui.suggest.map((x) => <option key={x} value={x} />)}</datalist>}
      {help && <p className="tk-help" id={help}>{f.ui!.help}</p>}
    </div>
  );
}

export function Segments({ f, v, set, labelled }: { f: Pick; v: string; set: (v: string) => void; labelled: string }) {
  return <div className="tk-seg" data-square={f.options.length === 4 && f.options.reduce((n, o) => n + o.label.length, 0) > 24} role="radiogroup" aria-labelledby={labelled} onKeyDown={(e) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0; if (!d) return; e.preventDefault();
    const n = (f.options.findIndex((o) => o.value === v) + d + f.options.length) % f.options.length; set(f.options[n]!.value); (e.currentTarget.children[n] as HTMLElement).focus();
  }}>{f.options.map((o) => <button key={o.value} type="button" role="radio" data-value={o.value} aria-checked={v === o.value} tabIndex={v === o.value ? 0 : -1} onClick={() => set(o.value)}>{o.label}</button>)}</div>;
}

const group = (n: number) => (Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: 10 }) : "");
/** Slider, stepper, money, percent or a plain number: always one box that can be typed in. */
function NumberControl({ f, id, v, set, help, unit, opts, setAny }: { f: Num; id: string; v: number; set: (v: number) => void; help?: string; unit?: Pick; opts: Options; setAny: Set }) {
  const u = f.ui ?? {}, sl = u.slider, blank = u.blank !== undefined && v === u.blank, [draft, setDraft] = useState<string | null>(null);
  const per = u.unitFrom?.per, cur = unit ? String(opts[unit.key]) : "", factor = per?.[cur] ?? 1, biggest = per ? Math.max(...Object.values(per)) : 1;
  // A slider written for months has to end at years when years are chosen.
  const lo = sl ? (per ? Math.max(f.min ?? 1, Math.ceil((sl.min * factor) / biggest)) : sl.min) : 0, hi = sl ? (per ? Math.round((sl.max * factor) / biggest) : sl.max) : 0;
  const text = draft ?? (blank || !Number.isFinite(v) ? "" : u.control === "money" ? group(v) : String(v));
  const clamp = (n: number) => Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, n)), step = f.step && f.step >= 1 ? f.step : 1;
  const type = (s: string) => { setDraft(s); const n = Number(s.replace(/[,\s]/g, "")); set(s.trim() === "" ? (u.blank ?? NaN) : Number.isFinite(n) ? n : NaN); };
  const sign = u.unit ?? (u.control === "percent" ? "%" : undefined), low = Number.isFinite(v) ? v : f.default;
  const box = (
    <span className="tk-num" data-control={u.control}>
      {u.control === "stepper" && <button type="button" aria-label={`Less: ${f.label}`} disabled={low <= (f.min ?? -Infinity)} onClick={() => { setDraft(null); set(clamp(low - step)); }}>−</button>}
      <input id={id} className="input num" type="text" inputMode="decimal" value={text} placeholder={u.placeholder} aria-describedby={help} autoComplete="off" onChange={(e) => type(e.target.value)}
        onBlur={() => { setDraft(null); if (Number.isFinite(v) && !blank && clamp(v) !== v) set(clamp(v)); }}
        onKeyDown={(e) => { const d = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0; if (d) { e.preventDefault(); setDraft(null); set(clamp(Number((low + d * (sl?.step ?? f.step ?? 1)).toFixed(6)))); } }} />
      {u.control === "stepper" && <button type="button" aria-label={`More: ${f.label}`} disabled={low >= (f.max ?? Infinity)} onClick={() => { setDraft(null); set(clamp(low + step)); }}>+</button>}
      {sign && <i aria-hidden="true">{sign}</i>}
      {unit && <select className="tk-unit" data-opt={unit.key} aria-label={unit.label} value={cur} onChange={(e) => { setDraft(null); const to = per?.[e.target.value]; if (per && to && Number.isFinite(v)) set(Math.max(f.min ?? 0, Number(((v / factor) * to).toFixed(2)))); setAny(unit.key, e.target.value); }}>{unit.options.map((o) => <option key={o.value} value={o.value}>{/^[A-Z][a-z]/.test(o.label) ? o.label.toLowerCase() : o.label}</option>)}</select>}
    </span>
  );
  if (!sl) return box;
  const at = Math.min(hi, Math.max(lo, low)), fill = hi > lo ? ((at - lo) / (hi - lo)) * 100 : 0;
  return (
    <div className="tk-slide">
      {box}
      <input type="range" className="tk-range" min={lo} max={hi} step={sl.step ?? 1} value={at} aria-label={`${f.label}, slider`} style={{ ["--fill" as string]: `${fill}%` }} onChange={(e) => { setDraft(null); set(Number(e.target.value)); }} />
      {sl.ends && <span className="tk-ends" aria-hidden="true"><i>{sl.ends[0]}</i><i>{sl.ends[1]}</i></span>}
    </div>
  );
}

/** A small table for "name | quantity | price" lists. The option keeps its text form; unfinished rows stay on screen and are left out of it. */
export function Rows({ cols, sep = "|", v, set, labelled }: { cols: RowColumn[]; sep?: string; v: string; set: (v: string) => void; labelled: string }) {
  const glue = sep === "|" ? " | " : `${sep} `, empty = () => cols.map((c) => c.start ?? "");
  const parse = (s: string) => { const r = s.split(/\r?\n/).filter((l) => l.trim()).map((l) => { const c = l.split(sep).map((x) => x.trim()); return cols.map((_, i) => c[i] ?? ""); }); return r.length ? r : [empty()]; };
  const [rows, setRows] = useState(() => parse(v)), sent = useRef(v), body = useRef<HTMLDivElement>(null);
  useEffect(() => { if (v !== sent.current) { sent.current = v; setRows(parse(v)); } });   // the example or a link replaced it
  const used = (r: string[]) => r.some((c, i) => c.trim() !== "" && c !== cols[i]!.start), whole = (r: string[]) => r.every((c, i) => c.trim() !== "" || cols[i]!.optional);
  const save = (next: string[][]) => { setRows(next); const s = next.filter(whole).map((r) => r.map((c) => c.split(sep).join(sep === "|" ? "/" : " ").trim()).join(glue).replace(/[|,\s]+$/, "")).join("\n"); if (s !== sent.current) { sent.current = s; set(s); } };
  const add = () => { save([...rows, empty()]); requestAnimationFrame(() => body.current?.querySelector<HTMLInputElement>(".tk-row:last-child input")?.focus()); };
  return (
    <div className="tk-rows" role="group" aria-labelledby={labelled} style={{ ["--cols" as string]: cols.map((c) => (c.numeric ? "minmax(64px, 1fr)" : "minmax(0, 3fr)")).join(" ") }}>
      <div className="tk-row tk-row-head" aria-hidden="true">{cols.map((c) => <span key={c.label}>{c.label}</span>)}<span /></div>
      <div ref={body}>{rows.map((r, i) => (
        <div className="tk-row" key={i}>
          {cols.map((c, j) => <input key={c.label} className={`input ${c.numeric ? "num" : ""}`} aria-label={`${c.label}, line ${i + 1}`} inputMode={c.numeric ? "decimal" : undefined} placeholder={i === 0 ? c.placeholder : undefined} value={r[j]} autoComplete="off" data-need={used(r) && !r[j]!.trim() && !c.optional ? "" : undefined}
            onChange={(e) => save(rows.map((x, k) => (k === i ? x.map((y, m) => (m === j ? e.target.value : y)) : x)))} onKeyDown={(e) => { if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) { e.preventDefault(); add(); } }} />)}
          <button type="button" className="icon-btn" aria-label={`Remove line ${i + 1}`} disabled={rows.length === 1 && !used(r)} onClick={() => save(rows.length === 1 ? [empty()] : rows.filter((_, k) => k !== i))}><PixelIcon name="x" size={16} /></button>
        </div>))}</div>
      <button type="button" className="btn btn-secondary btn-sm" onClick={add}><PixelIcon name="plus" size={16} />Add a line</button>
      {rows.some((r) => used(r) && !whole(r)) && <p className="tk-help">A line counts once every box in it is filled in.</p>}
    </div>
  );
}

/** A password: hidden, with a button to see it. */
export function Secret({ id, v, set, placeholder, help }: { id: string; v: string; set: (v: string) => void; placeholder?: string; help?: string }) {
  const [show, setShow] = useState(false);
  return <span className="tk-secret"><input id={id} className="input" type={show ? "text" : "password"} value={v} placeholder={placeholder} aria-describedby={help} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => set(e.target.value)} /><button type="button" className="btn btn-secondary" aria-pressed={show} aria-controls={id} onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button></span>;
}

/** What the browser's colour box can show: #rrggbb. Anything else is typed. */
const six = (c: string) => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})\b/i.exec(c.trim()); return m ? `#${(m[1]!.length === 3 ? [...m[1]!].map((x) => x + x).join("") : m[1]!).toLowerCase()}` : null; };
function Color({ id, v, set, label, help }: { id: string; v: string; set: (v: string) => void; label: string; help?: string }) {
  return <span className="tk-color"><span className="tk-swatch" data-none={!v.trim()} style={{ background: v || undefined }}><input type="color" value={six(v) ?? "#000000"} aria-label={`${label}, pick`} onChange={(e) => set(e.target.value)} /></span><input id={id} className="input" value={v} spellCheck={false} autoComplete="off" aria-describedby={help} placeholder="Automatic" onChange={(e) => set(e.target.value)} /></span>;
}
/** A list of colours kept as "#ff6a00, #ee0979 60%". A position after a colour stays with it. */
function Colors({ v, set, label }: { v: string; set: (v: string) => void; label: string }) {
  const list = v.split(/,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean), save = (n: string[]) => set(n.join(", "));
  return <div className="tk-colors">{list.map((c, i) => <span key={i}><span className="tk-swatch" style={{ background: c.replace(/\s+[\d.]+%.*$/, "") }}><input type="color" value={six(c) ?? "#000000"} aria-label={`${label}, number ${i + 1}`} onChange={(e) => save(list.map((x, j) => (j === i ? e.target.value + (/\s+[\d.]+%.*$/.exec(x)?.[0] ?? "") : x)))} /></span><button type="button" className="tk-x" aria-label={`Remove colour ${i + 1}`} onClick={() => save(list.filter((_, j) => j !== i))}><PixelIcon name="x" size={16} /></button></span>)}
    <button type="button" className="btn btn-secondary btn-sm" onClick={() => save([...list, list.at(-1)?.replace(/\s+[\d.]+%.*$/, "") ?? "#2f54ff"])}><PixelIcon name="plus" size={16} />Add a colour</button></div>;
}

/** A form over "key: value" lines and an item table. Lines the form does not know are kept, so nothing pasted or saved is lost. */
function Details({ f, v, set }: { f: OptionField; v: string; set: (v: string) => void }) {
  const uid = useId(), form = f.ui!.form!, lines = v.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#")), isItem = (l: string) => l.includes("|"), get = (k: string) => { const l = lines.find((x) => !isItem(x) && x.toLowerCase().startsWith(`${k}:`)); return l ? l.slice(k.length + 1).replace(/^ /, "") : ""; };
  const known = new Set(form.fields.map((x) => x.key)), other = lines.filter((l) => !isItem(l) && !known.has(l.split(":")[0]!.trim().toLowerCase())), items = lines.filter(isItem).join("\n");
  const write = (k: string | null, val: string) => set([...form.fields.map((x) => [x.key, k === x.key ? val : get(x.key)] as const).filter(([, y]) => y.trim()).map(([a, y]) => `${a}: ${y}`), ...other, ...(k === null ? val : items).split("\n").filter(Boolean)].join("\n"));
  return (
    <div className="tk-field wide tk-fields">
      <div className="tk-field wide"><span className="tk-label" id={`${uid}i`}>{form.items}</span><Rows cols={form.columns} v={items} set={(x) => write(null, x)} labelled={`${uid}i`} /></div>
      {form.fields.map((x) => <div key={x.key} className={`tk-field ${x.type === "area" ? "wide" : ""}`}><label className="tk-label" htmlFor={uid + x.key}>{x.label}</label>
        {x.type === "area" ? <textarea id={uid + x.key} className="textarea tk-area" rows={2} value={get(x.key).replace(/; ?/g, "\n")} placeholder={x.placeholder} onChange={(e) => write(x.key, e.target.value.replace(/\n/g, "; "))} />
          : <input id={uid + x.key} className="input" type={x.type ?? "text"} value={get(x.key)} placeholder={x.placeholder} autoComplete="off" onChange={(e) => write(x.key, e.target.value)} />}</div>)}
    </div>
  );
}
