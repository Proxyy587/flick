import { Flow, PAGE_SIZES, fit, lowContrast, tint, wrap, type FontKey, type Measure, type Page, type PageSize } from "./layout";

export interface Experience { role: string; company: string; location: string; start: string; end: string; current: boolean; bullets: string }
export interface Education { degree: string; school: string; location: string; start: string; end: string; details: string }
export interface SkillGroup { group: string; items: string }
export interface Project { name: string; link: string; description: string; bullets: string }
export interface Certification { name: string; issuer: string; year: string }
export interface CustomSection { title: string; text: string }
export interface Link { label: string; url: string }
export interface Resume {
  name: string; headline: string; email: string; phone: string; location: string; links: Link[];
  summary: string; experience: Experience[]; education: Education[]; skills: SkillGroup[]; projects: Project[]; certifications: Certification[]; languages: string; custom: CustomSection[];
}
export type SectionId = "summary" | "experience" | "education" | "skills" | "projects" | "certifications" | "languages" | "custom";
export interface SectionSetting { id: SectionId; title: string; on: boolean }
export type Template = "classic" | "modern" | "compact" | "bold" | "minimal";
export interface ResumeStyle { template: Template; accent: string; size: "s" | "m" | "l"; spacing: "tight" | "normal" | "relaxed"; margin: "narrow" | "normal" | "wide"; page: PageSize; sections: SectionSetting[] }

export const DEFAULT_SECTIONS: SectionSetting[] = [
  { id: "summary", title: "Summary", on: true }, { id: "experience", title: "Experience", on: true }, { id: "projects", title: "Projects", on: true }, { id: "education", title: "Education", on: true },
  { id: "skills", title: "Skills", on: true }, { id: "certifications", title: "Certifications", on: true }, { id: "languages", title: "Languages", on: true }, { id: "custom", title: "Additional", on: true },
];
export const DEFAULT_STYLE: ResumeStyle = { template: "classic", accent: "#2f54ff", size: "m", spacing: "normal", margin: "normal", page: "a4", sections: DEFAULT_SECTIONS };
export const ACCENTS = ["#2f54ff", "#0f766e", "#b45309", "#be123c", "#6d28d9", "#1c1b19"];

export const emptyResume = (): Resume => ({ name: "", headline: "", email: "", phone: "", location: "", links: [], summary: "", experience: [], education: [], skills: [], projects: [], certifications: [], languages: "", custom: [] });
export const emptyExperience = (): Experience => ({ role: "", company: "", location: "", start: "", end: "", current: false, bullets: "" });
export const emptyEducation = (): Education => ({ degree: "", school: "", location: "", start: "", end: "", details: "" });
export const emptyProject = (): Project => ({ name: "", link: "", description: "", bullets: "" });

/** A realistic resume so the preview is never blank and people see what good entries look like. */
export function sampleResume(): Resume {
  return {
    name: "Aarav Sharma", headline: "Frontend Engineer", email: "aarav.sharma@example.com", phone: "+91 98765 43210", location: "Bengaluru, India",
    links: [{ label: "linkedin.com/in/aaravsharma", url: "https://linkedin.com/in/aaravsharma" }, { label: "github.com/aaravsharma", url: "https://github.com/aaravsharma" }],
    summary: "Frontend engineer with five years of experience building fast, accessible web apps used by millions. I care about clear interfaces, measurable performance and mentoring teammates.",
    experience: [
      { role: "Senior Frontend Engineer", company: "Northwind Labs", location: "Bengaluru", start: "Mar 2022", end: "", current: true, bullets: "Led the rebuild of the checkout flow in React and TypeScript, cutting load time by 38% and raising conversion by 6%.\nIntroduced a shared component library used by 12 teams, with automated accessibility checks.\nMentored four engineers; two were promoted within a year." },
      { role: "Frontend Engineer", company: "Brightpath", location: "Pune", start: "Jul 2019", end: "Feb 2022", current: false, bullets: "Built a real-time dashboard (WebSockets, D3) that replaced three spreadsheets for the operations team.\nReduced bundle size by 45% through code splitting and image optimisation." },
    ],
    education: [{ degree: "B.Tech, Computer Science", school: "Vellore Institute of Technology", location: "Vellore", start: "2015", end: "2019", details: "CGPA 8.7 / 10. Dean's list, three semesters." }],
    skills: [{ group: "Languages", items: "TypeScript, JavaScript, HTML, CSS, Python" }, { group: "Frameworks", items: "React, Next.js, Node.js, Tailwind CSS" }, { group: "Tools", items: "Git, Figma, Playwright, Lighthouse, Docker" }],
    projects: [{ name: "Flickr-style photo gallery", link: "github.com/aaravsharma/gallery", description: "Open-source image gallery with lazy loading and offline support.", bullets: "1,200 GitHub stars; featured in a weekly web-dev newsletter." }],
    certifications: [{ name: "Google Professional Cloud Developer", issuer: "Google Cloud", year: "2023" }],
    languages: "English (fluent), Hindi (native), Kannada (conversational)", custom: [],
  };
}

const INK = "#1a1a1a", MUTED = "#555555";
const SIZES = { s: 9.5, m: 10.5, l: 11.5 } as const, LEAD = { tight: 1.26, normal: 1.38, relaxed: 1.5 } as const, MARGINS = { narrow: 36, normal: 48, wide: 60 } as const, GAP = { tight: 9, normal: 13, relaxed: 18 } as const;

export const normUrl = (u: string) => { const t = u.trim(); return !t ? "" : /^(https?:|mailto:|tel:)/i.test(t) ? t : `https://${t}`; };
const bulletsOf = (s: string) => s.split("\n").map((l) => l.replace(/^\s*[-•*–]\s*/, "").trim()).filter(Boolean);
export const dates = (a: string, b: string, current = false) => [a.trim(), current ? "Present" : b.trim()].filter(Boolean).join(" – ");

export interface ResumeLayout { pages: Page[]; sectionsShown: SectionId[] }
export function layoutResume(r: Resume, st: ResumeStyle, measure: Measure): ResumeLayout {
  const [W, H] = PAGE_SIZES[st.page], base = SIZES[st.size], lead = LEAD[st.spacing], M = MARGINS[st.margin], gap = GAP[st.spacing], t = st.template;
  const compact = t === "compact", ac = st.accent, bs = compact ? base - 0.5 : base, ln = bs * lead;
  const f = new Flow(W, H, M, M, M, M);
  const T = (s: string, x: number, size: number, font: FontKey, color = INK, align: "l" | "r" | "c" = "l", link?: string) => f.text(s, x, size, font, color, align, link);
  const line = (h = ln) => { f.space(h); };
  const shown: SectionId[] = [];

  // ----- header -----
  const contact: { s: string; link?: string }[] = [];
  if (r.email.trim()) contact.push({ s: r.email.trim(), link: `mailto:${r.email.trim()}` });
  if (r.phone.trim()) contact.push({ s: r.phone.trim() });
  if (r.location.trim()) contact.push({ s: r.location.trim() });
  for (const l of r.links) { const label = (l.label || l.url).trim(); if (label) contact.push({ s: label, link: normUrl(l.url || l.label) }); }
  const bold = t === "bold", minimal = t === "minimal", tinted = t === "modern" || bold || minimal;
  // White text needs a dark enough band: a pale custom accent falls back to near-black.
  const band = bold ? (lowContrast("#ffffff", ac) ? "#1c1b19" : ac) : ac, onBand = bold ? "#ffffff" : INK, onBandMuted = bold ? "#e6e6ee" : MUTED;
  const nameSize = compact ? 20 : t === "modern" ? 26 : bold ? 28 : 24, center = t === "classic";
  const align: "l" | "c" = center ? "c" : "l", ax = center ? f.left + f.cw / 2 : f.left;
  f.space(nameSize); T(r.name.trim() || "Your Name", ax, nameSize, "b", t === "modern" ? ac : onBand, align);
  if (r.headline.trim()) { f.space(bs + 6); T(r.headline.trim(), ax, bs + 1.5, "r", minimal ? ac : onBandMuted, align); }
  if (contact.length) {
    f.space(bs + 6);
    // contact items are laid left to right with a middle dot between them, and wrap onto more lines when needed
    const sep = "  ·  ", cs = bs - 0.5; let row: typeof contact = [], rowW = 0;
    const flush = () => {
      if (!row.length) return; const total = row.reduce((a, c, i) => a + measure("r", cs, c.s) + (i ? measure("r", cs, sep) : 0), 0);
      let x = center ? f.left + (f.cw - total) / 2 : f.left;
      row.forEach((c, i) => { if (i) { T(sep, x, cs, "r", onBandMuted); x += measure("r", cs, sep); } T(c.s, x, cs, "r", c.link ? (bold ? onBand : tinted ? ac : INK) : onBandMuted, "l", c.link); x += measure("r", cs, c.s); });
      row = []; rowW = 0;
    };
    for (const c of contact) { const w = measure("r", cs, c.s) + (row.length ? measure("r", cs, sep) : 0); if (rowW + w > f.cw && row.length) { flush(); f.space(cs * 1.4); } row.push(c); rowW += w; }
    flush();
  }
  if (bold) { const h = f.y + 16; f.page.cmds.unshift({ k: "rect", x: 0, y: 0, w: W, h, fill: band }); f.space(16 + gap * 0.4); } else f.space(gap * 0.9);

  // ----- helpers -----
  const heading = (title: string) => {
    f.need(gap + bs * 3.2); f.space(gap * 0.6);
    const size = compact ? bs : bs + 0.5, label = compact ? title : title.toUpperCase();
    f.space(size);
    if (t === "modern") { T(label, f.left, size, "b", ac); f.add({ k: "line", x1: f.left, y1: f.y + 4, x2: f.right, y2: f.y + 4, color: tint(ac, 0.6), w: 1 }); }
    else if (bold) { T(label, f.left, size, "b", INK); f.add({ k: "line", x1: f.left, y1: f.y + 5, x2: f.left + 30, y2: f.y + 5, color: ac, w: 2.2 }); }
    else if (minimal) { T(label, f.left, size - 0.5, "b", ac); }
    else if (compact) { f.add({ k: "rect", x: f.left, y: f.y - size + 1, w: 3, h: size - 1, fill: ac }); T(label, f.left + 8, size, "b", INK); }
    else { T(label, f.left, size, "b", INK); f.add({ k: "line", x1: f.left, y1: f.y + 4, x2: f.right, y2: f.y + 4, color: "#9a9a9a", w: 0.7 }); }
    f.space(compact ? 8 : minimal ? 9 : 11);
  };
  const para = (s: string, size = bs, color = INK, x = f.left, w = f.cw, font: FontKey = "r") => { for (const l of wrap(measure, font, size, s, w)) { f.need(ln); f.space(size); if (l) T(l, x, size, font, color); f.space(ln - size); } };
  const bullets = (items: string[], x = f.left + 4) => {
    for (const b of items) {
      const ls = wrap(measure, "r", bs, b, f.cw - (x - f.left) - 10); f.need(Math.min(ls.length, 2) * ln);
      ls.forEach((l, i) => { f.space(bs); if (i === 0) T("•", x, bs, "r", tinted ? ac : INK); T(l, x + 10, bs, "r"); f.space(ln - bs); });
    }
  };
  /** Title on the left, dates on the right, then a quieter second line. */
  const entry = (title: string, right: string, sub: string, subLink?: string) => {
    f.need(ln * 3.2);
    f.space(bs); const rw = right ? measure("r", bs, right) + 10 : 0;
    T(fit(measure, "b", bs + 0.5, title, f.cw - rw), f.left, bs + 0.5, "b", INK); if (right) T(right, f.right, bs, "r", MUTED, "r");
    f.space(ln - bs + 0); if (sub) { f.space(bs); T(fit(measure, "r", bs, sub, f.cw), f.left, bs, "r", subLink ? (tinted ? ac : MUTED) : MUTED, "l", subLink); f.space(ln - bs); }
  };
  const between = () => f.space(ln * 0.35);

  // ----- sections -----
  for (const sec of st.sections) {
    if (!sec.on) continue;
    const name = sec.title.trim() || sec.id;
    if (sec.id === "summary" && r.summary.trim()) { heading(name); para(r.summary.trim()); shown.push("summary"); }
    else if (sec.id === "experience") {
      const xs = r.experience.filter((e) => e.role.trim() || e.company.trim() || e.bullets.trim()); if (!xs.length) continue; heading(name); shown.push("experience");
      xs.forEach((e, i) => { if (i) between(); entry(e.role.trim() || e.company.trim(), dates(e.start, e.end, e.current), e.role.trim() ? [e.company.trim(), e.location.trim()].filter(Boolean).join(" · ") : e.location.trim()); bullets(bulletsOf(e.bullets)); });
    } else if (sec.id === "projects") {
      const xs = r.projects.filter((p) => p.name.trim() || p.description.trim()); if (!xs.length) continue; heading(name); shown.push("projects");
      xs.forEach((p, i) => { if (i) between(); entry(p.name.trim() || "Project", "", p.link.trim(), p.link.trim() ? normUrl(p.link) : undefined); if (p.description.trim()) para(p.description.trim(), bs, INK, f.left + 0); bullets(bulletsOf(p.bullets)); });
    } else if (sec.id === "education") {
      const xs = r.education.filter((e) => e.degree.trim() || e.school.trim()); if (!xs.length) continue; heading(name); shown.push("education");
      xs.forEach((e, i) => { if (i) between(); entry(e.degree.trim() || e.school.trim(), dates(e.start, e.end), e.degree.trim() ? [e.school.trim(), e.location.trim()].filter(Boolean).join(" · ") : e.location.trim()); if (e.details.trim()) { const b = bulletsOf(e.details); if (b.length > 1) bullets(b); else para(b[0] ?? "", bs, INK); } });
    } else if (sec.id === "skills") {
      const xs = r.skills.filter((s) => s.items.trim()); if (!xs.length) continue; heading(name); shown.push("skills");
      for (const s of xs) {
        const label = s.group.trim() ? `${s.group.trim()}:` : "", lw = label ? measure("b", bs, label) + 6 : 0, ls = wrap(measure, "r", bs, s.items.trim().replace(/\s*\n\s*/g, ", "), f.cw - lw);
        f.need(ln); ls.forEach((l, i) => { f.space(bs); if (i === 0 && label) T(label, f.left, bs, "b"); T(l, f.left + lw, bs, "r"); f.space(ln - bs); });
      }
    } else if (sec.id === "certifications") {
      const xs = r.certifications.filter((c) => c.name.trim()); if (!xs.length) continue; heading(name); shown.push("certifications");
      for (const c of xs) { f.need(ln); f.space(bs); const right = c.year.trim(), rw = right ? measure("r", bs, right) + 10 : 0; T(fit(measure, "r", bs, [c.name.trim(), c.issuer.trim()].filter(Boolean).join(" · "), f.cw - rw), f.left, bs, "r"); if (right) T(right, f.right, bs, "r", MUTED, "r"); f.space(ln - bs); }
    } else if (sec.id === "languages" && r.languages.trim()) { heading(name); para(r.languages.trim().replace(/\s*\n\s*/g, ", ")); shown.push("languages"); }
    else if (sec.id === "custom") {
      for (const c of r.custom.filter((c) => c.title.trim() && c.text.trim())) { heading(c.title.trim()); const b = bulletsOf(c.text); if (b.length > 1) bullets(b); else para(b[0] ?? ""); if (!shown.includes("custom")) shown.push("custom"); }
    }
  }
  return { pages: f.pages, sectionsShown: shown };
}

export interface Review { level: "warn" | "tip"; text: string }
/** Plain, specific advice about the resume as written. Nothing here is a score; it points at things recruiters and applicant-tracking systems notice. */
export function reviewResume(r: Resume, pageCount: number): Review[] {
  const out: Review[] = [], w = (text: string) => out.push({ level: "warn", text }), tip = (text: string) => out.push({ level: "tip", text });
  if (!r.name.trim()) w("Add your name: it is the first thing on the page.");
  if (!r.email.trim()) w("Add an email address so employers can reach you."); else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email.trim())) w("The email address does not look right.");
  if (!r.phone.trim()) tip("A phone number helps recruiters who prefer to call.");
  const summary = r.summary.trim(); if (!summary) tip("A two or three line summary tells a recruiter who you are before they read on."); else if (summary.length > 600) tip("Your summary is long. Aim for three or four lines.");
  const jobs = r.experience.filter((e) => e.role.trim() || e.company.trim());
  if (!jobs.length && !r.education.some((e) => e.degree.trim() || e.school.trim())) tip("Add your experience or education: most employers look there first.");
  let plain = 0, long = 0, total = 0;
  for (const e of jobs) { const b = bulletsOf(e.bullets); total += b.length; plain += b.filter((x) => !/\d/.test(x)).length; long += b.filter((x) => x.length > 240).length; if (b.length > 7) tip(`“${e.role.trim() || e.company.trim()}” has ${b.length} bullets. Keep the strongest five or six.`); if (!b.length && (e.role.trim() || e.company.trim())) tip(`Add a few bullets under “${e.role.trim() || e.company.trim()}” saying what you achieved.`); }
  if (total >= 3 && plain / total > 0.6) tip(`${plain} of ${total} bullets have no numbers. Results (“cut load time by 38%”) are more convincing than duties.`);
  if (long) tip(`${long} bullet${long === 1 ? " is" : "s are"} very long. One or two lines each reads best.`);
  if (!r.skills.some((s) => s.items.trim())) tip("A skills section helps applicant-tracking systems match you to the job.");
  if (pageCount > 2) w(`Your resume runs to ${pageCount} pages. Most recruiters expect one or two.`);
  return out;
}

/** What a recruiter looks for first. `done` counts the basics that are filled in; nothing here is a score of quality. */
export function completeness(r: Resume): { done: number; total: number; missing: string[] } {
  const has = (s: string) => s.trim().length > 0;
  const checks: [string, boolean][] = [
    ["your name", has(r.name)], ["an email", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email.trim())], ["a summary", has(r.summary)],
    ["a job or project", r.experience.some((e) => has(e.role) || has(e.company)) || r.projects.some((p) => has(p.name))],
    ["education", r.education.some((e) => has(e.degree) || has(e.school))], ["skills", r.skills.some((x) => has(x.items))],
  ];
  return { done: checks.filter(([, ok]) => ok).length, total: checks.length, missing: checks.filter(([, ok]) => !ok).map(([n]) => n) };
}

/** Tries slightly tighter spacing, then narrower margins, then smaller text, and returns the first style that fits on one page (or null). Content is never cut. */
export function fitOnePage(r: Resume, st: ResumeStyle, measure: Measure): { style: ResumeStyle; changed: string[] } | null {
  const spacing = ["relaxed", "normal", "tight"] as const, margin = ["wide", "normal", "narrow"] as const, size = ["l", "m", "s"] as const;
  const steps: { patch: Partial<ResumeStyle>; label: string }[] = [];
  let cur = { ...st };
  for (const [key, order, label] of [["spacing", spacing, "tighter spacing"], ["margin", margin, "narrower margins"], ["size", size, "smaller text"]] as const) {
    for (let i = order.indexOf(cur[key] as never) + 1; i < order.length; i++) { cur = { ...cur, [key]: order[i] }; steps.push({ patch: { ...cur }, label }); }
  }
  if (layoutResume(r, st, measure).pages.length <= 1) return { style: st, changed: [] };
  const changed: string[] = [];
  for (const s of steps) { if (!changed.includes(s.label)) changed.push(s.label); if (layoutResume(r, s.patch as ResumeStyle, measure).pages.length <= 1) return { style: s.patch as ResumeStyle, changed }; }
  return null;
}
