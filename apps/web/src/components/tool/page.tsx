"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { OptionField, Options, ToolDefinition } from "@flick/core";
import { PixelIcon } from "../pixel";
import { DropZone } from "../dropzone";
import { useApp } from "../app";
import { kindOf, PdfPages } from "../preview";
import { CATEGORY_META, toolIcon } from "@/lib/catalog";
import { favoritesStore, toggleFavorite } from "@/lib/store";
import { useToolSession, type Session } from "./use-session";
import { acceptOf, Empty, Example, FileList, MainButton, Note, Settings, Start, TextInput, Working } from "./parts";
import { PagePicker } from "./pickers";
import { TextResult, WebPage } from "./report";
import { Peek, VisualLayout } from "./visual";
import { Fields, visible } from "./fields";
import { AnswerTable, CopyButton, FileResult, TextOut, useSave } from "./results";
import { DidItWork, ErrorNote, NextSteps } from "./after";
import { WheelToggle } from "./wheel-toggle";

/** Every tool page: one heading, the layout its `ui.layout` names, then what to do next. */
export function ToolPage({ tool, preset, heading, blurb }: { tool: ToolDefinition; preset?: Options; heading?: string; blurb?: string }) {
  const s = useToolSession(tool, preset), Body = LAYOUT[tool.ui!.layout], done = !!s.out && !s.err && !s.sampleShown;
  return (
    <div className="page tk" data-layout={tool.ui!.layout} data-done={done}>
      {s.pageOver && <div className="page-drop" role="status"><div><PixelIcon name="upload" size={28} /><strong>{s.max === 1 && s.files.length ? "Drop to use this file instead" : "Drop to add"}</strong></div></div>}
      <Head tool={tool} heading={heading ?? tool.name} blurb={blurb ?? tool.description} />
      <Body s={s} />
      {s.live && <Slow s={s} />}
      <p className="sr-only" role="status">{s.running && !s.live ? tool.ui!.working : done && !s.live && !s.stale ? "Your result is ready" : ""}</p>
      {done && <div className="tk-after">{(!s.live || s.touched || s.files.length > 0) && <DidItWork tool={tool} />}<NextSteps s={s} /></div>}
    </div>
  );
}

function Head({ tool, heading, blurb }: { tool: ToolDefinition; heading: string; blurb: string }) {
  const { toast } = useApp(), fav = favoritesStore.use().includes(tool.id);
  return (
    <header className="tk-head">
      <nav aria-label="Breadcrumb"><Link href={`/c/${tool.category}/`}><PixelIcon name={toolIcon(tool)} size={16} />{CATEGORY_META[tool.category].name}</Link></nav>
      <div className="tk-head-row"><div><h1 className="page-title">{heading}</h1><p>{blurb}</p></div>
        <div className="tk-head-act"><WheelToggle tool={tool} />
          <Link className="icon-btn" href={`/workflows/?add=${tool.id}`} aria-label="Add to workflow" title="Add to workflow: chain this with other tools"><PixelIcon name="flow" size={20} /></Link>
          <button type="button" className="icon-btn" aria-pressed={fav} aria-label={fav ? "Remove from favorites" : "Add to favorites"} title={fav ? "Remove from favorites" : "Add to favorites"} onClick={() => { toggleFavorite(tool.id); toast(fav ? "Removed from favorites" : "Added to favorites"); }}><PixelIcon name="star" size={20} /></button></div></div>
    </header>
  );
}

/* ---------- files in, files out ---------- */
function FileLayout({ s }: { s: Session }) {
  const many = s.max > 1, side = useRef<HTMLDivElement>(null), left = s.min - s.files.length;
  // On one column the answer is below the fold: bring it into view once.
  // Bring a finished result into view: always when a button was pressed for it, but only once where it follows every change, or a slider would pull the page away.
  const shownOnce = useRef(false);
  useEffect(() => {
    if (!s.out) { shownOnce.current = false; return; }
    if (s.stale || !side.current || (s.live && shownOnce.current)) return;
    shownOnce.current = true;
    const small = window.matchMedia("(max-width: 1023px)").matches, top = side.current.getBoundingClientRect().top;
    if (small || top < 0) side.current.scrollIntoView({ block: "start", behavior: document.documentElement.dataset.reducedMotion === "true" || matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [s.out, s.stale, s.live]);
  // Someone writing in the start page's own text box must not lose it under their fingers.
  const [typing, setTyping] = useState(false);
  if (!s.files.length && (typing || !(s.takesText && s.text))) return <Start s={s} onTyping={setTyping} />;
  return (
    <div className="tk-two">
      <div className="tk-in">
        <Note s={s} />
        {s.files.length ? <FileList s={s} /> : <TextInput s={s} example={false} />}
        <PagePicker s={s} />
        {s.files.length < s.max && many && <DropZone compact multiple accept={acceptOf(s)} title={left > 0 ? `Add ${left === 1 ? "one more" : `${left} more`} to start` : (s.ui.input?.more ?? "Add more files")} onFiles={(f) => void s.addFiles(f)} />}
        <Settings s={s} />
        {!s.live && (!s.out || s.stale || s.running) && <div className="tk-act"><MainButton s={s} />{left > 0 && <span id="tk-need">Add at least {s.min} files</span>}</div>}
        <ErrorNote s={s} />
      </div>
      <div className="tk-side" ref={side}>{s.running ? <Working s={s} /> : s.out ? <section className="tk-result" aria-label="Result" data-stale={s.stale} data-busy={s.behind}>{s.stale && <p className="tk-old">You changed something, so this result is out of date.</p>}<FileResult s={s} /><button type="button" className="btn btn-ghost btn-sm tk-again" onClick={s.again}>Start again</button></section> : <Empty s={s} />}</div>
    </div>
  );
}

/* ---------- text in, text out ---------- */
function TextLayout({ s }: { s: Session }) {
  const pick = useRef<HTMLInputElement>(null), small = s.ui.input?.control && s.ui.input.control !== "secret";
  return (
    <div className="tk-text">
      <Settings s={s} />
      <Note s={s} />
      <div className="tk-panes">
        <section className="tk-pane">
          <div className="tk-pane-top"><label htmlFor="tk-in">{s.ui.input?.label}</label>{s.text ? <button type="button" className="btn btn-ghost btn-sm" onClick={s.again}>Clear</button> : <Example s={s} />}</div>
          <textarea id="tk-in" className="textarea" value={s.text} placeholder={s.ui.input?.placeholder} spellCheck={false} onChange={(e) => s.setText(e.target.value)} />
          <div className="tk-pane-act"><button type="button" className="btn btn-secondary" onClick={() => pick.current?.click()}><PixelIcon name="file" size={18} />Open a file</button><input ref={pick} type="file" hidden multiple={s.max > 1 || /\n(---|===)\n/.test(s.ui.input?.placeholder ?? "")} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void s.addFiles(f); }} />{!s.live && <MainButton s={s} />}</div>
        </section>
        <section className="tk-pane" aria-label="Result" data-busy={s.behind} data-again={!!s.reroll}>{s.reroll && s.out && !s.err && <button type="button" className="btn btn-ghost btn-sm tk-reroll" onClick={s.reroll}>Try another</button>}{s.err ? <ErrorNote s={s} /> : !s.out ? <Empty s={s} /> : s.out.files?.length && s.ui.show !== "page" ? <FileResult s={s} /> : <TextResult s={s} out={s.out} wait={s.behind} />}</section>
      </div>
    </div>
  );
}

/* ---------- a few numbers in, one answer out ---------- */
function CalculatorLayout({ s }: { s: Session }) {
  const v = s.out?.view;
  return (
    <>
      <div className="tk-two tk-calc">
        <div className="tk-in"><Note s={s} /><Settings s={s} title="Your numbers">{s.takesText && <TextInput s={s} />}</Settings>{!s.live && <div className="tk-act"><MainButton s={s} /></div>}</div>
        <section className="tk-side tk-result" aria-label="Result" data-busy={s.behind} aria-live="polite" aria-atomic="true">{s.err ? <ErrorNote s={s} /> : s.out ? <TextResult s={s} out={s.out} wait={s.behind} /> : <Empty s={s} />}</section>
      </div>
      {!s.err && v?.kind === "answer" && v.table && <AnswerTable table={v.table} />}
    </>
  );
}

/* ---------- something new each time ---------- */
function GeneratorLayout({ s }: { s: Session }) {
  const save = useSave(), v = s.out?.view, files = s.out?.files ?? [], text = s.out?.text ?? "", items = v?.kind === "list" ? v.items : text && s.ui.show === "list" ? text.split("\n").filter(Boolean) : text ? [text] : [], one = items.length === 1, block = one && !files.length && v?.kind !== "list" && text.includes("\n");
  // Asking again only makes sense where chance is involved; everything else follows the settings by itself.
  const again = s.ui.show === "list" || v?.kind === "list" || !s.live;
  return (
    <div className="tk-gen" data-files={files.length > 0}>
      <section className="tk-result" aria-label="Result" data-busy={s.behind}>
        {s.err ? <ErrorNote s={s} /> : files.length ? <><div className="tk-stage"><Peek file={files[0]!} /></div>{!/^\s*</.test(text) && text && (text.length < 300 ? <p className="tk-note">{text}</p> : <TextOut out={{ text }} download={`${s.tool.id}.txt`} wait={s.behind} plain />)}</>
          : !items.length ? s.running && !s.live ? <Working s={s} /> : <Empty s={s} />
          : s.ui.show === "report" && text ? <TextResult s={s} out={s.out!} wait={s.behind} />
          : block ? <TextOut out={s.out!} download={`${s.tool.id}.txt`} wait={s.behind} plain />
          : one ? <output className="tk-made" data-long={items[0]!.length > 32}>{items[0]}</output> : <ul className="tk-many">{items.slice(0, 200).map((x, i) => <li key={i}><code>{x}</code><CopyButton small wait={s.behind} text={x} name={`Copy number ${i + 1}`} /></li>)}</ul>}
        {v?.kind === "list" && v.note && !s.err && <p className="tk-tone" data-tone={v.tone}><i aria-hidden="true" />{v.note}</p>}
        <div className="tk-act">{files.length > 0 && !s.err ? <button type="button" className="btn btn-primary tk-main" data-main-action disabled={s.behind} onClick={() => void (files.length > 1 ? save.all(files) : save.one(files[0]!))}><PixelIcon name="download" size={18} />{s.live ? s.ui.action : "Download"}</button> : items.length > 0 && !s.err && !block && s.ui.show !== "report" && <CopyButton main wait={s.behind} text={items.join("\n")} label={one ? "Copy" : `Copy all ${items.length}`} />}
          {s.reroll && !again && s.out && !s.err && <button type="button" className="btn btn-secondary tk-main" onClick={s.reroll}>Make another</button>}
          {again && (s.canRun || s.out) && <button type="button" className={`btn tk-main ${items.length || files.length ? "btn-secondary" : "btn-primary"}`} data-main-action={items.length || files.length ? undefined : true} disabled={!s.canRun} onClick={s.go}>{one || files.length || !items.length ? s.ui.action : "Make new ones"}</button>}</div>
      </section>
      <Settings s={s}>{s.takesText && <TextInput s={s} />}</Settings>
    </div>
  );
}

/* ---------- a document you fill in ---------- */
function DocumentLayout({ s }: { s: Session }) {
  const save = useSave(), all = s.tool.options, file = s.out?.files?.[0], head = s.out?.view?.kind === "headline" ? s.out.view : null, text = !file && s.out?.text ? s.out.text : "", ready = !s.behind && !s.sampleShown && !s.missing.length && (!!file || !!text) && !s.err;
  const filled = (f: OptionField) => s.opts[f.key] !== (s.ui.start?.[f.key] ?? f.default);
  return (
    <div className="tk-two tk-doc">
      <div className="tk-in"><Note s={s} />{s.takesText && <section className="tk-set"><TextInput s={s} example={false} /></section>}
        {s.takesFiles && (s.files.length ? <FileList s={s} /> : <DropZone compact accept={acceptOf(s)} title={s.ui.input?.label} onFiles={(f) => void s.addFiles(f)} />)}{(s.ui.groups ?? []).map((g) => {
        const fields = all.filter((f) => f.ui?.group === g.name && (visible(f, s.opts) || f.ui?.showIf)); if (!fields.length) return null; const body = <Fields fields={fields} all={all} opts={s.opts} set={s.setOpt} />;
        return g.open ? <section key={g.name} className="tk-set">{fields.length === 1 && fields[0]!.label === g.name ? null : <h2>{g.name}</h2>}{body}</section>
          : <details key={g.name} className="tk-more tk-set"><summary><PixelIcon name="chevron" size={16} /><span>{g.name}<small>{fields.some(filled) ? "Changed" : "Optional"} · {fields.map((f) => f.label).join(", ")}</small></span></summary>{body}</details>;
      })}</div>
      <section className="tk-side tk-result" aria-label="Preview" data-sample={s.sampleShown && !!(file || text)} data-busy={s.behind}>
        <div className="tk-doc-top"><div><strong>{ready || (s.behind && !s.missing.length && head) ? (head?.title ?? "Ready") : s.sampleShown ? "This is a sample" : "Almost there"}</strong><p>{s.missing.length ? `${s.sampleShown ? "To make yours, fill in" : "Still needed"}: ${s.missing.map((m) => m.toLowerCase()).join(" and ")}` : (head?.detail ?? "")}</p></div>
          {text ? <CopyButton main text={text} wait={!ready} label={s.ui.action} /> : <button type="button" className="btn btn-primary tk-main" data-main-action disabled={!ready} onClick={() => { if (file) void save.one(file); }}><PixelIcon name="download" size={18} />{s.ui.action}</button>}</div>
        {s.err ? <ErrorNote s={s} /> : text ? <><pre className="tk-out" tabIndex={0} aria-label="Result text">{text}</pre></> : file ? <div className="tk-paper" data-page={s.ui.show === "page"}>{s.ui.show === "page" ? <WebPage html={new TextDecoder().decode(file.bytes)} /> : kindOf(file) === "pdf" ? <PdfPages file={file} pages={2} /> : <pre className="tk-out" tabIndex={0} aria-label="Result text">{new TextDecoder().decode(file.bytes)}</pre>}{s.sampleShown && <span className="tk-stamp">Sample</span>}</div> : s.touched ? <Empty s={s} /> : <Working s={s} />}
        {file && !head && !s.err && !s.sampleShown && s.out?.text && <p className="tk-help tk-said" role="status">{s.out.text}</p>}
        {s.sampleShown && (file || text) && <Example s={s}>Fill the form with this sample</Example>}
      </section>
    </div>
  );
}

/* ---------- a verdict on something ---------- */
function CheckLayout({ s }: { s: Session }) {
  const pick = useRef<HTMLInputElement>(null);
  if (s.takesFiles && !s.takesText) return <FileLayout s={s} />;
  const wide = s.ui.input?.control !== "secret" && s.ui.input?.control !== "line", first = s.takesText && s.tool.options.some((o) => o.ui?.required);   // without a pattern there is nothing to test, so it comes before the text
  return (
    <div className="tk-check" data-wide={wide}>
      <section className="tk-in"><Note s={s} />
        {first && <Settings s={s} />}
        {s.takesText ? <TextInput s={s} /> : null}
        {s.files.length > 0 && <FileList s={s} />}
        {s.takesText && (wide || s.takesFiles) && <div className="tk-pane-act">{(s.takesFiles || wide) && <button type="button" className="btn btn-secondary btn-sm" onClick={() => pick.current?.click()}><PixelIcon name="file" size={16} />Open a file</button>}{s.text && <button type="button" className="btn btn-ghost btn-sm" onClick={s.again}>Clear</button>}<input ref={pick} type="file" hidden multiple={s.max > 1 || /\n(---|===)\n/.test(s.ui.input?.placeholder ?? "")} accept={acceptOf(s)} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void s.addFiles(f); }} /></div>}
        {!first && <Settings s={s} />}
        {!s.live && <div className="tk-act"><MainButton s={s} /></div>}
      </section>
      <section className="tk-result" aria-label="Result" data-busy={s.behind} aria-live="polite">{s.err ? <ErrorNote s={s} /> : s.out ? <TextResult s={s} out={s.out} wait={s.behind} /> : <Empty s={s} />}</section>
    </div>
  );
}

/** Live answers normally take no time. When one does, say so and let people stop it. */
function Slow({ s }: { s: Session }) {
  const [late, setLate] = useState(false);
  useEffect(() => { setLate(false); if (!s.running) return; const h = setTimeout(() => setLate(true), 1200); return () => clearTimeout(h); }, [s.running]);
  return late && s.running ? <div className="tk-slow" role="status"><span>{s.ui.working}…</span><button type="button" className="btn btn-secondary btn-sm" onClick={s.cancel}>Cancel</button></div> : null;
}

/* ---------- a reference to look things up in ---------- */
function LookupLayout({ s }: { s: Session }) {
  const v = s.out?.view, items = v?.kind === "entries" ? v.items : [];
  return (
    <div className="tk-lookup">
      <div className="tk-find"><PixelIcon name="search" size={20} /><input id="tk-in" type="search" className="input" aria-label={s.ui.input?.label} placeholder={s.ui.input?.placeholder} value={s.text} autoComplete="off" spellCheck={false} onChange={(e) => s.setText(e.target.value)} /></div>
      <Settings s={s} />
      <section aria-label="Result" data-busy={s.behind}>{s.err ? <ErrorNote s={s} /> : v?.kind === "entries" ? <><p className="tk-size" role="status">{items.length} {items.length === 1 ? "entry" : "entries"}</p><ul className="tk-entries">{items.slice(0, 300).map((x, i) => <li key={i}><div><b>{x.title}</b>{x.detail && <p>{x.detail}</p>}{x.code && <code>{x.code}</code>}</div><CopyButton small text={x.code ?? x.title} name={`Copy ${x.code ?? x.title}`} /></li>)}</ul></> : s.out ? <TextResult s={s} out={s.out} /> : <Empty s={s} />}</section>
    </div>
  );
}

const LAYOUT: Record<NonNullable<ToolDefinition["ui"]>["layout"], (p: { s: Session }) => ReactNode> = {
  file: FileLayout, visual: VisualLayout, text: TextLayout, calculator: CalculatorLayout, generator: GeneratorLayout, document: DocumentLayout, check: CheckLayout, lookup: LookupLayout,
};
