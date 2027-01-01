"use client";
import { useDeferredValue, useMemo, useRef, useState } from "react";
import { renderPdf } from "@flick/tools/src/docs/pdf";
import { PAGE_SIZES, type PageSize } from "@flick/tools/src/docs/layout";
import { ACCENTS, DEFAULT_SECTIONS, DEFAULT_STYLE, emptyEducation, emptyExperience, emptyProject, emptyResume, completeness, fitOnePage, layoutResume, reviewResume, sampleResume, type Resume, type ResumeStyle, type SectionSetting, type Template } from "@flick/tools/src/docs/resume";
import { useApp } from "../app";
import { Area, Card, DocPreview, Field, Section, Seg, Swatches, Text, download, move, safeName, setAt, useFonts, useSaved } from "./shared";

interface Saved { r: Resume; st: ResumeStyle }
const isSaved = (v: unknown): v is Saved => !!v && typeof v === "object" && "r" in v && "st" in v && Array.isArray((v as Saved).r.experience) && Array.isArray((v as Saved).st.sections);
const KEY = "gb:resume:v1";
/** Old saves may lack sections added later; adds them at the end so nothing is lost or hidden by surprise. */
const heal = (s: Saved): Saved => ({ r: { ...emptyResume(), ...s.r }, st: { ...DEFAULT_STYLE, ...s.st, sections: [...s.st.sections, ...DEFAULT_SECTIONS.filter((d) => !s.st.sections.some((x) => x.id === d.id))] } });

export function ResumeBuilder({ heading, blurb }: { heading?: string; blurb?: string }) {
  const { toast } = useApp(), { fonts, failed } = useFonts();
  const [saved, setSaved, ready] = useSaved<Saved>(KEY, { r: emptyResume(), st: DEFAULT_STYLE }, isSaved);
  const { r, st } = useMemo(() => heal(saved), [saved]), [tab, setTab] = useState<"edit" | "preview">("edit"), [busy, setBusy] = useState(false), [missing, setMissing] = useState<string[]>([]), file = useRef<HTMLInputElement>(null);
  const setR = (p: Partial<Resume>) => setSaved((s) => ({ ...s, r: { ...s.r, ...p } })), setSt = (p: Partial<ResumeStyle>) => setSaved((s) => ({ ...s, st: { ...s.st, ...p } }));
  const dr = useDeferredValue(r), dst = useDeferredValue(st);
  /** Nothing typed yet: the preview shows an example, clearly marked, and there is nothing to criticise or download. */
  const blank = useMemo(() => JSON.stringify(dr) === JSON.stringify(emptyResume()), [dr]);
  const layout = useMemo(() => (fonts ? layoutResume(blank ? sampleResume() : dr, dst, fonts.measure) : null), [fonts, dr, dst, blank]);
  const review = useMemo(() => (layout && !blank ? reviewResume(dr, layout.pages.length) : []), [layout, dr, blank]);
  const [step, setStep] = useState("details");
  const at = (id: string) => ({ open: step === id, onOpen: (o: boolean) => setStep(o ? id : "") });
  const next = (id: string, label: string) => <button type="button" className="btn btn-primary btn-sm doc-next" onClick={() => { setStep(id); requestAnimationFrame(() => document.getElementById(`rs-${id}`)?.scrollIntoView({ block: "start", behavior: "instant" })); }}>Next: {label}</button>;

  const pdf = async () => {
    if (!fonts || !layout) return; setBusy(true);
    try {
      const out = await renderPdf(layout.pages, fonts, { title: `${r.name.trim() || "Resume"} – Resume`, author: r.name.trim() || undefined, subject: r.headline.trim() || "Resume" });
      setMissing(out.missing); await download(`${safeName(r.name, "resume")}-resume.pdf`, "application/pdf", out.bytes);
      if (out.missing.length) toast(`Some characters (${out.missing.slice(0, 5).join(" ")}) are not in the PDF fonts and show as “?”.`);
    } catch { toast("Could not make the PDF"); } finally { setBusy(false); }
  };
  const exportJson = () => void download(`${safeName(r.name, "resume")}-resume.json`, "application/json", JSON.stringify({ app: "flick-resume", version: 1, resume: r, style: st }, null, 2));
  const importJson = async (f?: File) => {
    if (!f) return; try { const j = JSON.parse(await f.text()); if (j?.app !== "flick-resume" || !j.resume) throw new Error("not ours"); setSaved(heal({ r: j.resume, st: { ...DEFAULT_STYLE, ...j.style } })); toast("Resume loaded"); } catch { toast("That file is not a Flick resume"); }
  };
  const reset = (to: Resume) => { if (JSON.stringify(r) !== JSON.stringify(emptyResume()) && !confirm("Replace what you have written? Download a backup first if you want to keep it.")) return; setR(to); };
  const basics = useMemo(() => completeness(r), [r]);
  const fitPage = () => {
    if (!fonts) return; const f = fitOnePage(r, st, fonts.measure);
    if (!f) toast("It will not fit on one page even with tight settings. Shorten a few bullets, or keep two pages.");
    else if (f.changed.length) { setSt(f.style); toast(`Fitted to one page with ${f.changed.join(" and ")}.`); }
  };
  const sec = (i: number, p: Partial<SectionSetting>) => setSt({ sections: setAt(st.sections, i, p) });

  if (!ready || (!fonts && !failed)) return <div className="st st-empty" aria-busy="true"><div className="st-hero"><div className="skeleton" style={{ height: 28, width: "60%" }} /><div className="skeleton" style={{ height: 160 }} /></div></div>;
  if (failed || !fonts) return <div className="st st-empty"><div className="st-hero"><h1 className="page-title">{heading ?? "Resume Builder"}</h1><div className="notice err"><div><div style={{ fontWeight: 500 }}>The fonts could not load</div><p className="muted">Check your connection and reload the page.</p></div></div></div></div>;

  return (
    <div className="st doc">
      <div className="st-bar doc-bar">
        <Seg<Template> label="Template" value={st.template} onChange={(v) => setSt({ template: v })} options={[["classic", "Classic"], ["modern", "Modern"], ["compact", "Compact"], ["bold", "Bold"], ["minimal", "Minimal"]]} />
        <Swatches value={st.accent} onChange={(c) => setSt({ accent: c })} colors={ACCENTS} label="Accent colour" />
        <span className="ocr-sp" />
        <div className="doc-tabs" role="tablist" aria-label="View"><button role="tab" aria-selected={tab === "edit"} onClick={() => setTab("edit")}>Edit</button><button role="tab" aria-selected={tab === "preview"} onClick={() => setTab("preview")}>Preview</button></div>
        <button className="btn btn-primary btn-sm" disabled={busy || !layout || blank} title={blank ? "Type your name to start" : undefined} onClick={() => void pdf()}>{busy ? "Making PDF…" : "Download PDF"}</button>
      </div>
      <div className="doc-body" data-tab={tab}>
        <div className="doc-form">
          {(heading || blurb) && <div className="doc-intro"><h1 className="page-title">{heading}</h1>{blurb && <p className="muted">{blurb}</p>}</div>}
          <div className="doc-top">
            <div className="doc-meter" role="group" aria-label="Basics filled in">
              <div className="doc-meter-bar" role="progressbar" aria-valuemin={0} aria-valuemax={basics.total} aria-valuenow={basics.done} aria-label="Basics filled in"><i style={{ width: `${(basics.done / basics.total) * 100}%` }} /></div>
              <span className="doc-hint">{basics.missing.length ? `${basics.done} of ${basics.total} done. Saved on this device as you type.` : "All the basics are in. Saved on this device."}</span>
            </div>
            <details className="doc-more"><summary className="btn btn-ghost btn-sm">More</summary>
              <div onClick={(e) => { (e.currentTarget.parentElement as HTMLDetailsElement).open = false; }}>
                <button type="button" onClick={() => reset(sampleResume())}>Load example</button>
                <button type="button" onClick={() => reset(emptyResume())}>Start blank</button>
                <button type="button" onClick={exportJson}>Save backup</button>
                <button type="button" onClick={() => file.current?.click()}>Open backup</button>
              </div></details>
            <input ref={file} type="file" hidden accept="application/json,.json" onChange={(e) => { void importJson(e.target.files?.[0]); e.target.value = ""; }} />
          </div>

          <div id="rs-details" className="doc-anchor"><Section title="Your details" {...at("details")}>
            <div className="doc-grid">
              <Field label="Full name"><Text value={r.name} onChange={(v) => setR({ name: v })} autoComplete="name" /></Field>
              <Field label="Job title or headline"><Text value={r.headline} onChange={(v) => setR({ headline: v })} placeholder="e.g. Store manager" /></Field>
              <Field label="Email"><Text value={r.email} onChange={(v) => setR({ email: v })} type="email" autoComplete="email" /></Field>
              <Field label="Phone"><Text value={r.phone} onChange={(v) => setR({ phone: v })} type="tel" autoComplete="tel" /></Field>
              <Field label="Location" wide><Text value={r.location} onChange={(v) => setR({ location: v })} placeholder="e.g. Pune, India" /></Field>
            </div>
            {r.links.map((l, i) => <div key={i} className="doc-row"><Field label="Link text"><Text value={l.label} onChange={(v) => setR({ links: setAt(r.links, i, { label: v }) })} placeholder="linkedin.com/in/you" /></Field><Field label="Web address"><Text value={l.url} onChange={(v) => setR({ links: setAt(r.links, i, { url: v }) })} placeholder="https://" /></Field><button className="icon-btn danger" aria-label="Remove link" onClick={() => setR({ links: r.links.filter((_, k) => k !== i) })}>×</button></div>)}
            <button className="btn btn-ghost btn-sm" onClick={() => setR({ links: [...r.links, { label: "", url: "" }] })}>+ Add a link (LinkedIn, GitHub, portfolio)</button>
            {next("experience", "Experience")}
          </Section></div>
          <div id="rs-experience" className="doc-anchor"><Section title="Experience" {...at("experience")} hint="Most recent first. One achievement per line; start with a verb and add numbers where you can.">
            {r.experience.map((e, i) => (
              <Card key={i} title={[e.role, e.company].filter(Boolean).join(" · ")} onUp={i ? () => setR({ experience: move(r.experience, i, -1) }) : undefined} onDown={i < r.experience.length - 1 ? () => setR({ experience: move(r.experience, i, 1) }) : undefined} onRemove={() => setR({ experience: r.experience.filter((_, k) => k !== i) })}>
                <Field label="Job title"><Text value={e.role} onChange={(v) => setR({ experience: setAt(r.experience, i, { role: v }) })} /></Field>
                <Field label="Company"><Text value={e.company} onChange={(v) => setR({ experience: setAt(r.experience, i, { company: v }) })} /></Field>
                <Field label="Location"><Text value={e.location} onChange={(v) => setR({ experience: setAt(r.experience, i, { location: v }) })} /></Field>
                <Field label="Start"><Text value={e.start} onChange={(v) => setR({ experience: setAt(r.experience, i, { start: v }) })} placeholder="e.g. Jan 2022" /></Field>
                <Field label="End"><Text value={e.current ? "Present" : e.end} disabled={e.current} onChange={(v) => setR({ experience: setAt(r.experience, i, { end: v }) })} placeholder="e.g. Mar 2024" /></Field>
                <label className="checkrow doc-check"><input type="checkbox" checked={e.current} onChange={(ev) => setR({ experience: setAt(r.experience, i, { current: ev.target.checked }) })} />I work here now</label>
                <Field label="What you did (one per line)" wide><Area value={e.bullets} rows={5} onChange={(v) => setR({ experience: setAt(r.experience, i, { bullets: v }) })} /></Field>
              </Card>))}
            <button className="btn btn-secondary btn-sm" onClick={() => setR({ experience: [...r.experience, emptyExperience()] })}>+ Add a job</button>
            {next("education", "Education")}
          </Section></div>
          <div id="rs-education" className="doc-anchor"><Section title="Education" {...at("education")}>
            {r.education.map((e, i) => (
              <Card key={i} title={[e.degree, e.school].filter(Boolean).join(" · ")} onUp={i ? () => setR({ education: move(r.education, i, -1) }) : undefined} onDown={i < r.education.length - 1 ? () => setR({ education: move(r.education, i, 1) }) : undefined} onRemove={() => setR({ education: r.education.filter((_, k) => k !== i) })}>
                <Field label="Degree or course"><Text value={e.degree} onChange={(v) => setR({ education: setAt(r.education, i, { degree: v }) })} /></Field>
                <Field label="School"><Text value={e.school} onChange={(v) => setR({ education: setAt(r.education, i, { school: v }) })} /></Field>
                <Field label="Location"><Text value={e.location} onChange={(v) => setR({ education: setAt(r.education, i, { location: v }) })} /></Field>
                <Field label="Start"><Text value={e.start} onChange={(v) => setR({ education: setAt(r.education, i, { start: v }) })} /></Field>
                <Field label="End (or expected)"><Text value={e.end} onChange={(v) => setR({ education: setAt(r.education, i, { end: v }) })} /></Field>
                <Field label="Details, grades, honours" wide><Area value={e.details} rows={2} onChange={(v) => setR({ education: setAt(r.education, i, { details: v }) })} /></Field>
              </Card>))}
            <button className="btn btn-secondary btn-sm" onClick={() => setR({ education: [...r.education, emptyEducation()] })}>+ Add education</button>
            {next("skills", "Skills")}
          </Section></div>
          <div id="rs-skills" className="doc-anchor"><Section title="Skills" {...at("skills")} hint="Group them: Languages, Tools, and so on. Separate skills with commas.">
            {r.skills.map((s, i) => <div key={i} className="doc-row"><Field label="Group"><Text value={s.group} onChange={(v) => setR({ skills: setAt(r.skills, i, { group: v }) })} placeholder="e.g. Languages" /></Field><Field label="Skills"><Text value={s.items} onChange={(v) => setR({ skills: setAt(r.skills, i, { items: v }) })} /></Field><button className="icon-btn danger" aria-label="Remove skill group" onClick={() => setR({ skills: r.skills.filter((_, k) => k !== i) })}>×</button></div>)}
            <button className="btn btn-secondary btn-sm" onClick={() => setR({ skills: [...r.skills, { group: "", items: "" }] })}>+ Add skills</button>
            {next("summary", "Summary")}
          </Section></div>
          <div id="rs-summary" className="doc-anchor"><Section title="Summary" {...at("summary")} hint="Two or three lines: who you are and what you are good at."><Area value={r.summary} onChange={(v) => setR({ summary: v })} rows={4} aria-label="Summary" />
            <small className="muted">{r.summary.trim().length} characters</small></Section></div>
          <p className="doc-part">Optional</p>
          <div id="rs-projects" className="doc-anchor"><Section title="Projects" {...at("projects")} hint="Optional. Good for students and career changers.">
            {r.projects.map((p, i) => (
              <Card key={i} title={p.name} onUp={i ? () => setR({ projects: move(r.projects, i, -1) }) : undefined} onDown={i < r.projects.length - 1 ? () => setR({ projects: move(r.projects, i, 1) }) : undefined} onRemove={() => setR({ projects: r.projects.filter((_, k) => k !== i) })}>
                <Field label="Name"><Text value={p.name} onChange={(v) => setR({ projects: setAt(r.projects, i, { name: v }) })} /></Field>
                <Field label="Link"><Text value={p.link} onChange={(v) => setR({ projects: setAt(r.projects, i, { link: v }) })} placeholder="github.com/you/project" /></Field>
                <Field label="Description" wide><Area value={p.description} rows={2} onChange={(v) => setR({ projects: setAt(r.projects, i, { description: v }) })} /></Field>
                <Field label="Highlights (one per line)" wide><Area value={p.bullets} rows={3} onChange={(v) => setR({ projects: setAt(r.projects, i, { bullets: v }) })} /></Field>
              </Card>))}
            <button className="btn btn-secondary btn-sm" onClick={() => setR({ projects: [...r.projects, emptyProject()] })}>+ Add a project</button>
          </Section></div>
          <div id="rs-certifications" className="doc-anchor"><Section title="Certifications" {...at("certifications")}>
            {r.certifications.map((c, i) => <div key={i} className="doc-row doc-row3"><Field label="Name"><Text value={c.name} onChange={(v) => setR({ certifications: setAt(r.certifications, i, { name: v }) })} /></Field><Field label="Issuer"><Text value={c.issuer} onChange={(v) => setR({ certifications: setAt(r.certifications, i, { issuer: v }) })} /></Field><Field label="Year"><Text value={c.year} onChange={(v) => setR({ certifications: setAt(r.certifications, i, { year: v }) })} /></Field><button className="icon-btn danger" aria-label="Remove certification" onClick={() => setR({ certifications: r.certifications.filter((_, k) => k !== i) })}>×</button></div>)}
            <button className="btn btn-secondary btn-sm" onClick={() => setR({ certifications: [...r.certifications, { name: "", issuer: "", year: "" }] })}>+ Add a certification</button>
          </Section></div>
          <div id="rs-languages" className="doc-anchor"><Section title="Languages" {...at("languages")}><Field label="Languages you speak"><Text value={r.languages} onChange={(v) => setR({ languages: v })} placeholder="e.g. English (fluent), Hindi (native)" /></Field></Section></div>
          <div id="rs-extra" className="doc-anchor"><Section title="Extra sections" {...at("extra")} hint="Awards, volunteering, publications, interests: anything with its own heading.">
            {r.custom.map((c, i) => <Card key={i} title={c.title} onRemove={() => setR({ custom: r.custom.filter((_, k) => k !== i) })}><Field label="Heading"><Text value={c.title} onChange={(v) => setR({ custom: setAt(r.custom, i, { title: v }) })} /></Field><Field label="Lines (one per line)" wide><Area value={c.text} rows={3} onChange={(v) => setR({ custom: setAt(r.custom, i, { text: v }) })} /></Field></Card>)}
            <button className="btn btn-secondary btn-sm" onClick={() => setR({ custom: [...r.custom, { title: "", text: "" }] })}>+ Add a section</button>
          </Section></div>
          <div id="rs-layout" className="doc-anchor"><Section title="Layout" {...at("layout")} hint="Rename, hide and reorder sections, and tune the look.">
            <div className="doc-secs">{st.sections.map((s, i) => (
              <div key={s.id} className="doc-secrow"><label className="checkrow"><input type="checkbox" checked={s.on} onChange={(e) => sec(i, { on: e.target.checked })} aria-label={`Show ${s.title}`} /></label>
                <input className="input" value={s.title} onChange={(e) => sec(i, { title: e.target.value })} aria-label={`Heading for ${s.id}`} />
                <button className="icon-btn" aria-label="Move up" disabled={!i} onClick={() => setSt({ sections: move(st.sections, i, -1) })}>↑</button><button className="icon-btn" aria-label="Move down" disabled={i === st.sections.length - 1} onClick={() => setSt({ sections: move(st.sections, i, 1) })}>↓</button></div>))}</div>
            <div className="doc-grid">
              <Field label="Text size" group><Seg label="Text size" value={st.size} onChange={(v) => setSt({ size: v })} options={[["s", "Small"], ["m", "Medium"], ["l", "Large"]]} /></Field>
              <Field label="Spacing" group><Seg label="Spacing" value={st.spacing} onChange={(v) => setSt({ spacing: v })} options={[["tight", "Tight"], ["normal", "Normal"], ["relaxed", "Relaxed"]]} /></Field>
              <Field label="Margins" group><Seg label="Margins" value={st.margin} onChange={(v) => setSt({ margin: v })} options={[["narrow", "Narrow"], ["normal", "Normal"], ["wide", "Wide"]]} /></Field>
              <Field label="Paper" group><Seg<PageSize> label="Paper" value={st.page} onChange={(v) => setSt({ page: v })} options={(Object.keys(PAGE_SIZES) as PageSize[]).map((k) => [k, k === "a4" ? "A4" : "Letter"])} /></Field>
            </div>
          </Section></div>
        </div>

        <aside className="doc-view" aria-label="Preview" tabIndex={0}>
          {missing.length > 0 && <div className="notice err"><div><b>These characters are not in the PDF fonts:</b> {missing.join(" ")}. They appear as “?”.</div></div>}
          {review.length > 0 && <details className="doc-review" open={review.some((x) => x.level === "warn")}><summary>{review.filter((x) => x.level === "warn").length ? "Fix before you send" : "Ideas to improve"} ({review.length})</summary><ul>{review.map((x, i) => <li key={i} data-level={x.level}>{x.text}</li>)}</ul></details>}
          {layout && !blank && layout.pages.length > 1 && <div className="doc-fit"><span>Runs to {layout.pages.length} pages. Most recruiters prefer one.</span><button className="btn btn-secondary btn-sm" onClick={fitPage}>Fit to one page</button></div>}
          {blank && <p className="doc-example"><b>Example.</b> Yours appears here as you type.</p>}
          {layout && <div data-example={blank || undefined}><DocPreview pages={layout.pages} label={blank ? "An example resume" : `Preview of ${r.name || "your resume"}`} /></div>}
          <p className="muted doc-hint doc-foot">{layout?.pages.length ?? 0} page{layout?.pages.length === 1 ? "" : "s"} · single column, real text: applicant-tracking systems can read this PDF.</p>
        </aside>
      </div>
    </div>
  );
}
