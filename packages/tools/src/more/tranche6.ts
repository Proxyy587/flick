import { ToolError, throwIfAborted, type FileInput, type OptionField, type ToolDefinition, type ToolOutput } from "@flick/core";
import { defineTool, formatBytes, optB, optN, optS } from "../util";
import { fmtMoney, prettyDate } from "../docs/invoice";
import { getFonts, layoutCards, layoutLetter, renderPdf } from "../docs/forms";
import { inputText } from "./data-lib";
import {
  CSP_DIRECTIVES, CSP_PRESETS, buildCsp, experienceBody, lateInterest, offerBody, orderParts, partName, splitPlan, summarize, svgToJsx, tidyEnv,
} from "./tranche6-lib";

const SEL = (key: string, label: string, def: string, opts: [string, string][]): OptionField => ({ kind: "select", key, label, default: def, options: opts.map(([value, label]) => ({ value, label })) });
const N = (key: string, label: string, def: number, min?: number, max?: number, step?: number): OptionField => ({ kind: "number", key, label, default: def, min, max, step });
const T = (key: string, label: string, def = "", placeholder?: string): OptionField => ({ kind: "text", key, label, default: def, placeholder });
const TA = (key: string, label: string, def = "", placeholder?: string): OptionField => ({ kind: "textarea", key, label, default: def, placeholder });
const BOOL = (key: string, label: string, def: boolean): OptionField => ({ kind: "boolean", key, label, default: def });
const guard = async <R,>(fn: () => Promise<R> | R): Promise<R> => { try { return await fn(); } catch (e) { if (e instanceof ToolError || (e as Error).name === "AbortError") throw e; throw new ToolError((e as Error).message); } };
const today = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; };
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s); // rejects 31 February
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const TEXTISH = { text: true, mime: ["text/plain", "image/svg+xml"], min: 0, max: 1 };
const need = (v: string, what: string) => { if (!v.trim()) throw new ToolError(`Add ${what}.`); };
const dateOpt = (o: Record<string, unknown>, key: string, label: string, allowEmpty = false) => { const v = optS(o as never, key).trim(); if (!v && allowEmpty) return v; if (!isDate(v)) throw new ToolError(`${label} must look like 2026-12-31.`); return v; };

// ---------- split / join ----------
export const splitFile = defineTool({
  id: "file-splitter", name: "File Splitter", category: "files",
  description: "Cut any big file into numbered parts (.001, .002 …) that fit an email limit or a USB drive, and join them back later.",
  keywords: ["split file", "split large file", "file splitter", "cut file into parts", "email size limit", "split zip", "hjsplit", "break file"],
  accepts: { mime: ["*/*"], min: 1, max: 1 }, processing: "local",
  options: [N("size", "Part size", 20, 0.001, 100000, 1), SEL("unit", "Unit", "mb", [["kb", "KB"], ["mb", "MB"], ["gb", "GB"]])],
  example: { file: "zip", options: { size: 0.1, unit: "kb" } },
  async run(input, o, ctx): Promise<ToolOutput> {
    return guard<ToolOutput>(async () => {
      const f = input.files?.[0]; if (!f) throw new ToolError("Add the file to split.");
      const unit = optS(o, "unit"), part = Math.floor(optN(o, "size") * (unit === "gb" ? 1e9 : unit === "kb" ? 1e3 : 1e6)), plan = splitPlan(f.size, part);
      if (plan.length === 1) return { text: `${f.name} is ${formatBytes(f.size)}, already smaller than one part. Nothing to split.`, meta: { parts: 1, "part size": formatBytes(part) } };
      const files = plan.map((p, i) => ({ name: partName(f.name, i + 1, plan.length), mime: "application/octet-stream", bytes: f.bytes.slice(p.start, p.end) }));
      throwIfAborted(ctx);
      return { text: `${f.name} (${formatBytes(f.size)}) cut into ${plan.length} parts of up to ${formatBytes(part)}.\n\nKeep every part. To rebuild the file, add all the parts to File Joiner. The parts are plain slices of the file, so they also join with "cat" or "copy /b".`, files, meta: { parts: plan.length, "part size": formatBytes(part) } };
    });
  },
});
export const joinFile = defineTool({
  id: "file-joiner", name: "File Joiner", category: "files",
  description: "Put the parts of a split file (.001, .002 …) back together, in the right order, and tell you if one is missing.",
  keywords: ["join files", "combine split file", "join 001 002", "merge file parts", "file joiner", "rejoin split zip"],
  accepts: { mime: ["*/*"], min: 2, max: 999 }, processing: "local", options: [], example: undefined,
  async run(input): Promise<ToolOutput> {
    return guard(async () => {
      const fs = input.files ?? [], order = orderParts(fs.map((f) => f.name)), byName = new Map(fs.map((f) => [f.name, f] as [string, FileInput])), total = order.reduce((a, r) => a + byName.get(r.name)!.size, 0);
      const out = new Uint8Array(total); let at = 0; for (const r of order) { const b = byName.get(r.name)!.bytes; out.set(b, at); at += b.length; }
      return { text: `Joined ${order.length} parts into ${order[0]!.base} (${formatBytes(total)}).`, files: [{ name: order[0]!.base, mime: "application/octet-stream", bytes: out }], meta: { parts: order.length, size: formatBytes(total) } };
    });
  },
});

// ---------- .env ----------
export const envTidy = defineTool({
  id: "env-file-formatter", name: ".env File Formatter", category: "developer",
  description: "Sort, de-duplicate and check a .env file, or turn it into a safe .env.example or a masked copy you can paste into a chat or ticket.",
  keywords: ["env file", ".env formatter", "dotenv", ".env.example generator", "mask secrets", "sort env", "env duplicates", "environment variables file"],
  accepts: TEXTISH, processing: "local",
  options: [SEL("mode", "Output", "keep", [["keep", "Tidied .env (values kept)"], ["example", ".env.example (values removed)"], ["mask", "Masked copy (safe to share)"]]), BOOL("sort", "Sort by name", true), BOOL("dedupe", "Remove duplicates (the last value wins)", true)],
  example: { text: "# database\nDB_URL=postgres://u:p@host/db\nAPI_KEY=sk_live_123456789\nDB_URL=postgres://u:p@host/db2\nGREETING=hello world\nEMPTY=\n" },
  async run(input, o): Promise<ToolOutput> {
    return guard(() => {
      const r = tidyEnv(inputText(input, "your .env text"), { sort: optB(o, "sort"), dedupe: optB(o, "dedupe"), mode: optS(o, "mode") as "keep" });
      const notes = [...(r.duplicates.length ? [`Repeated: ${r.duplicates.join(", ")}${optB(o, "dedupe") ? " (the last value was kept)" : ""}.`] : []), ...(r.empty.length ? [`Empty: ${r.empty.join(", ")}.`] : []), ...r.problems];
      return { text: r.text + (notes.length ? `\n# --- notes (not part of the file) ---\n${notes.map((n) => "# " + n).join("\n")}\n` : ""), meta: { variables: r.keys, repeated: r.duplicates.length, problems: r.problems.length } };
    });
  },
});

// ---------- SVG to JSX ----------
export const svgJsx = defineTool({
  id: "svg-to-jsx", name: "SVG to React Component", category: "developer", alsoIn: ["design"],
  description: "Turn an SVG into a React component: class becomes className, stroke-width becomes strokeWidth, style strings become objects.",
  keywords: ["svg to jsx", "svg to react", "svg component", "react icon component", "svgr", "convert svg to react", "tsx icon"],
  accepts: TEXTISH, processing: "local",
  options: [T("name", "Component name", "Icon"), BOOL("typescript", "TypeScript", true), BOOL("rootProps", "Pass props to the <svg> (size, className, colour)", true), BOOL("size1em", "Size it with the text (width and height 1em)", false)],
  example: { text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="icon" style="fill:none;stroke-linecap:round"><path stroke-width="2" stroke="currentColor" d="M5 12h14"/><g fill-rule="evenodd"><circle cx="12" cy="12" r="3"/></g></svg>', options: { name: "MinusIcon" } },
  async run(input, o): Promise<ToolOutput> {
    return guard(() => ({ text: svgToJsx(inputText(input, "an SVG"), { name: optS(o, "name").trim() || "Icon", typescript: optB(o, "typescript"), rootProps: optB(o, "rootProps"), size1em: optB(o, "size1em") }) }));
  },
});

// ---------- CSP ----------
export const cspBuilder = defineTool({
  id: "csp-builder", name: "Content Security Policy Builder", category: "developer", alsoIn: ["security"],
  description: "Build a Content-Security-Policy header or meta tag from plain source lists, with warnings for the settings that weaken it.",
  keywords: ["csp", "content security policy", "csp generator", "csp header", "script-src", "xss protection", "security headers"],
  accepts: {}, processing: "local",
  options: [SEL("preset", "Start from", "custom", [["custom", "The boxes below"], ["strict", "Strict (everything from your own site)"], ["site", "Typical website (own scripts, https images, Google Fonts)"]]),
    ...CSP_DIRECTIVES.map((d) => T(d, d, "", d === "script-src" ? "self https://cdn.example.com" : "")), BOOL("upgrade", "Upgrade http requests to https", true)],
  example: { options: { preset: "strict", upgrade: true } },
  async run(_i, o): Promise<ToolOutput> {
    return guard(() => {
      const base = CSP_PRESETS[optS(o, "preset")] ?? {}, vals: Record<string, string> = { ...base };
      for (const d of CSP_DIRECTIVES) { const v = optS(o, d).trim(); if (v) vals[d] = v; }
      const r = buildCsp(vals, optB(o, "upgrade"));
      return { text: [`Content-Security-Policy: ${r.header}`, "", r.meta, ...(r.metaNote ? [`(${r.metaNote})`] : []), ...(r.warnings.length ? ["", "Check these:", ...r.warnings.map((w) => `- ${w}`)] : ["", "No warnings."]), "", "Test with Content-Security-Policy-Report-Only first: it logs problems without breaking the page."].join("\n"), meta: { directives: r.header.split(";").length, warnings: r.warnings.length } };
    });
  },
});

// ---------- late payment interest ----------
export const lateInterestTool = defineTool({
  id: "late-payment-interest-calculator", name: "Late Payment Interest Calculator", category: "business", alsoIn: ["utilities"],
  description: "Interest and a late fee on an overdue invoice, with a grace period, simple or monthly-compounded.",
  keywords: ["late fee", "overdue invoice interest", "late payment interest", "interest on delayed payment", "overdue calculator", "penalty interest"],
  accepts: {}, processing: "local",
  options: [N("amount", "Amount overdue", 100000, 0.01, 1e12, 100), T("due", "Due date (year-month-day)", "", "2026-11-30"), T("asOf", "Calculate up to (blank = today)", ""), N("rate", "Interest rate (%)", 18, 0, 1000, 0.1), SEL("per", "Rate is per", "year", [["year", "Year"], ["month", "Month"]]), N("grace", "Grace days (no interest)", 0, 0, 365, 1), N("flat", "Flat late fee (once)", 0, 0, 1e9, 1), SEL("method", "Method", "simple", [["simple", "Simple interest"], ["compound", "Compounded monthly"]]), SEL("currency", "Currency", "INR", [["INR", "₹ INR"], ["USD", "$ USD"], ["EUR", "€ EUR"], ["GBP", "£ GBP"]]), SEL("days", "Days in a year", "365", [["365", "365"], ["360", "360 (banking)"]])],
  example: { options: { amount: 100000, due: "2026-01-31", asOf: "2026-04-30", rate: 18, per: "year", grace: 0, flat: 0, method: "simple", currency: "INR", days: "365" } },
  async run(_i, o): Promise<ToolOutput> {
    return guard(() => {
      const due = dateOpt(o, "due", "The due date"), asOf = dateOpt(o, "asOf", "The calculation date", true) || today(), cur = optS(o, "currency") || "INR";
      const r = lateInterest({ principal: optN(o, "amount"), due, asOf, ratePct: optN(o, "rate"), per: optS(o, "per") as "year", grace: optN(o, "grace"), flatFee: optN(o, "flat"), yearDays: Number(optS(o, "days")) || 365, compound: optS(o, "method") === "compound" });
      const m = (n: number) => fmtMoney(Math.round(n * 100), cur);
      const text = r.days === 0 ? `Not overdue yet: ${prettyDate(due)} is on or after ${prettyDate(asOf)}.` : [`Overdue by ${r.days} day${r.days === 1 ? "" : "s"} (${prettyDate(due)} to ${prettyDate(asOf)})${r.chargeable !== r.days ? `, ${r.chargeable} chargeable after the grace period` : ""}.`, "", `Amount due        ${m(optN(o, "amount"))}`, `Interest          ${m(r.interest)}`, ...(r.fee ? [`Late fee          ${m(r.fee)}`] : []), `Total to collect  ${m(r.total)}`, "", `${optS(o, "method") === "compound" ? "Compounded monthly" : "Simple interest"} at ${optN(o, "rate")}% per ${optS(o, "per")}. Check your contract or local law for the rate you may charge.`].join("\n");
      return { text, meta: { days: r.days, interest: m(r.interest), total: m(r.total) } };
    });
  },
});

// ---------- summary ----------
export const summarizer = defineTool({
  id: "text-summarizer", name: "Text Summarizer", category: "text",
  description: "Pick the sentences that carry an article, in their original order, plus the main keywords. Runs on your device; no AI service involved.",
  keywords: ["summarize text", "text summarizer", "tldr", "summary generator", "shorten article", "key sentences", "extractive summary"],
  accepts: { text: true, mime: ["text/plain"], min: 0, max: 1 }, processing: "local",
  options: [N("sentences", "Sentences to keep", 3, 1, 30, 1), SEL("format", "Show as", "paragraph", [["paragraph", "A paragraph"], ["bullets", "Bullet points"]])],
  example: { text: "Solar power is growing faster than any other source of electricity. Prices for solar panels have fallen by about ninety percent over the last decade. Because of this, many countries now build solar farms instead of new coal plants. Batteries are also getting cheaper, which helps store solar energy for the evening. Some critics point out that panels need land and that manufacturing them uses energy. However, studies show that a panel repays its manufacturing energy within two years. Solar power could supply a third of the world's electricity by 2040." },
  async run(input, o): Promise<ToolOutput> {
    return guard(() => {
      const raw = inputText(input, "the text to summarize"), r = summarize(raw, optN(o, "sentences")), body = optS(o, "format") === "bullets" ? r.picked.map((s) => `• ${s}`).join("\n") : r.picked.join(" ");
      return { text: `${body}\n\nKey words: ${r.keywords.join(", ") || "none repeated enough to list"}.\n(Kept ${r.picked.length} of ${r.total} sentences. It picks existing sentences and works best on English articles; it does not rewrite anything.)`, meta: { kept: r.picked.length, of: r.total } };
    });
  },
});

// ---------- letters ----------
const pdf = async (pages: Parameters<typeof renderPdf>[0], title: string) => renderPdf(pages, await getFonts(), { title, subject: title });
const missingNote = (m: string[]) => (m.length ? [`Some characters are not in the font and show as "?": ${m.join(" ")}`] : []);
export const offerLetter = defineTool({
  id: "offer-letter-generator", name: "Offer Letter Generator", category: "business", alsoIn: ["utilities"],
  description: "A clean one-page offer letter PDF with role, joining date, pay in words, probation and notice, and an acceptance box.",
  keywords: ["offer letter", "job offer letter", "appointment letter", "offer letter format", "employment offer", "hr letter template"],
  accepts: {}, processing: "local", needsBrowser: true,
  options: [T("candidate", "Candidate's name", "", "Asha Verma"), T("position", "Position", "", "Senior Designer"), T("startDate", "Joining date (year-month-day)", "", "2027-01-04"), N("ctc", "Annual pay (CTC)", 1200000, 1, 1e10, 10000), T("company", "Company name", "", "Acme Pvt Ltd"), T("signer", "Signed by", ""), TA("address", "Company address", ""),
    T("signerTitle", "Their title", "HR Manager"), T("department", "Team or department", ""), T("reportsTo", "Reports to", ""), T("location", "Place of work", ""), N("probation", "Probation (months, 0 for none)", 3, 0, 24, 1), N("notice", "Notice period (days)", 60, 0, 365, 1), N("valid", "Offer valid for (days)", 7, 1, 90, 1), T("date", "Letter date (blank = today)", ""), SEL("currency", "Currency", "INR", [["INR", "₹ INR"], ["USD", "$ USD"], ["EUR", "€ EUR"], ["GBP", "£ GBP"]])],
  example: { options: { candidate: "Asha Verma", position: "Senior Designer", startDate: "2027-01-04", ctc: 1200000, company: "Acme Pvt Ltd", address: "5 Business Park, Mumbai 400051", signer: "R. Kumar", signerTitle: "HR Manager", date: "2026-12-21", currency: "INR", probation: 3, notice: 60, valid: 7 } },
  async run(_i, o): Promise<ToolOutput> {
    return guard(async () => {
      for (const [k, w] of [["candidate", "the candidate's name"], ["position", "the position"], ["company", "the company name"], ["signer", "who signs the letter"]] as const) need(optS(o, k), w);
      const start = dateOpt(o, "startDate", "The joining date"), date = dateOpt(o, "date", "The letter date", true) || today();
      if (!(optN(o, "ctc") > 0)) throw new ToolError("Annual pay must be above zero.");
      const b = offerBody({ company: optS(o, "company").trim(), address: optS(o, "address"), candidate: optS(o, "candidate").trim(), position: optS(o, "position").trim(), department: optS(o, "department").trim(), startDate: start, ctc: optN(o, "ctc"), probationMonths: optN(o, "probation"), noticeDays: optN(o, "notice"), reportsTo: optS(o, "reportsTo").trim(), location: optS(o, "location").trim(), date, signer: optS(o, "signer"), signerTitle: optS(o, "signerTitle"), currency: optS(o, "currency") || "INR", validDays: optN(o, "valid") });
      const fonts = await getFonts(), pages = layoutLetter({ company: optS(o, "company"), address: optS(o, "address"), date, to: optS(o, "candidate"), subject: b.subject, paras: b.paras, signer: optS(o, "signer"), signerTitle: optS(o, "signerTitle"), accept: true }, fonts.measure);
      const r = await pdf(pages, b.subject);
      return { text: ["Offer letter ready. Read it once before you send it: it is a plain template, not legal advice, and your contract, local law and company policy decide the terms.", ...missingNote(r.missing)].join("\n"), files: [{ name: `offer-letter-${slug(optS(o, "candidate")) || "candidate"}.pdf`, mime: "application/pdf", bytes: r.bytes }], meta: { pages: pages.length } };
    });
  },
});
export const experienceLetter = defineTool({
  id: "experience-letter-generator", name: "Experience Letter Generator", category: "business", alsoIn: ["utilities"],
  description: "An experience certificate PDF with the exact length of service worked out from the dates.",
  keywords: ["experience letter", "experience certificate", "service certificate", "relieving letter", "employment certificate", "work experience letter"],
  accepts: {}, processing: "local", needsBrowser: true,
  options: [T("employee", "Employee's name", "", "Asha Verma"), T("designation", "Designation", "", "Senior Designer"), T("from", "Joined on (year-month-day)", "", "2022-03-01"), T("to", "Last working day (year-month-day)", "", "2026-11-30"), T("company", "Company name", "", "Acme Pvt Ltd"), T("signer", "Signed by", ""), TA("address", "Company address", ""), T("department", "Department", ""), SEL("pronoun", "Refer to the employee as", "they", [["they", "They"], ["he", "He"], ["she", "She"]]), TA("conduct", "Your own line about work and conduct (blank = standard line)", ""), T("date", "Letter date (blank = today)", ""), T("signerTitle", "Their title", "HR Manager")],
  example: { options: { employee: "Asha Verma", designation: "Senior Designer", from: "2022-03-01", to: "2026-11-30", company: "Acme Pvt Ltd", address: "5 Business Park, Mumbai 400051", pronoun: "she", date: "2026-12-21", signer: "R. Kumar", signerTitle: "HR Manager", conduct: "" } },
  async run(_i, o): Promise<ToolOutput> {
    return guard(async () => {
      for (const [k, w] of [["employee", "the employee's name"], ["designation", "the designation"], ["company", "the company name"], ["signer", "who signs the letter"]] as const) need(optS(o, k), w);
      const from = dateOpt(o, "from", "The joining date"), to = dateOpt(o, "to", "The last working day"), date = dateOpt(o, "date", "The letter date", true) || today();
      const b = experienceBody({ company: optS(o, "company").trim(), address: optS(o, "address"), employee: optS(o, "employee").trim(), designation: optS(o, "designation").trim(), department: optS(o, "department").trim(), from, to, conduct: optS(o, "conduct"), signer: optS(o, "signer"), signerTitle: optS(o, "signerTitle"), date, pronoun: optS(o, "pronoun") as "they" });
      const fonts = await getFonts(), pages = layoutLetter({ company: optS(o, "company"), address: optS(o, "address"), date, to: "", subject: b.subject, paras: b.paras, signer: optS(o, "signer"), signerTitle: optS(o, "signerTitle"), accept: false }, fonts.measure), r = await pdf(pages, b.subject);
      return { text: [b.paras[1]!, "", "Print it on your letterhead and have it signed. It is a template: check it with your HR or legal team if the wording matters.", ...missingNote(r.missing)].join("\n"), files: [{ name: `experience-letter-${slug(optS(o, "employee")) || "employee"}.pdf`, mime: "application/pdf", bytes: r.bytes }], meta: { pages: pages.length } };
    });
  },
});

// ---------- business card ----------
export const businessCard = defineTool({
  id: "business-card-maker", name: "Business Card Maker", category: "business", alsoIn: ["design"],
  description: "A print-ready business card: one card, or an A4 sheet of ten with crop marks, with an optional QR code that saves your contact.",
  keywords: ["business card", "business card maker", "visiting card", "print business cards", "vcard qr", "name card", "card design"],
  accepts: {}, processing: "local", needsBrowser: true,
  options: [T("name", "Name", "", "Asha Verma"), T("title", "Job title", "", "Product Designer"), T("company", "Company", ""), T("phone", "Phone", ""), T("email", "Email", ""), T("website", "Website", ""), T("address", "Address (one line)", ""), T("accent", "Accent colour", "#2f54ff"), BOOL("qr", "QR code that adds you to contacts", true), SEL("layout", "Output", "sheet", [["sheet", "A4 sheet of 10 with crop marks"], ["single", "One card (89 × 51 mm)"]])],
  example: { options: { name: "Asha Verma", title: "Product Designer", company: "Acme Pvt Ltd", phone: "+91 98765 43210", email: "asha@acme.example", website: "acme.example", accent: "#2f54ff", qr: true, layout: "sheet" } },
  async run(_i, o): Promise<ToolOutput> {
    return guard(async () => {
      const fonts = await getFonts(), sheet = optS(o, "layout") !== "single", pages = layoutCards({ name: optS(o, "name"), title: optS(o, "title"), company: optS(o, "company"), phone: optS(o, "phone"), email: optS(o, "email"), website: optS(o, "website"), address: optS(o, "address"), accent: optS(o, "accent") || "#2f54ff", qr: optB(o, "qr"), sheet }, fonts.measure), r = await pdf(pages, `Business card ${optS(o, "name")}`);
      return { text: [sheet ? "Ten cards on one A4 page, 89 × 51 mm each. Print at 100% (Actual size), on thick paper, and cut along the crop marks." : "One 89 × 51 mm card. Send it to a print shop, who will add the bleed they need.", ...(optB(o, "qr") ? ["The QR code holds your name, company, phone, email and website. Test it with a phone before you print."] : []), ...missingNote(r.missing)].join("\n"), files: [{ name: `business-card-${slug(optS(o, "name")) || "card"}.pdf`, mime: "application/pdf", bytes: r.bytes }], meta: { layout: sheet ? "10-up sheet" : "single card" } };
    });
  },
});

export const tranche6Tools: ToolDefinition[] = [splitFile, joinFile, envTidy, svgJsx, cspBuilder, lateInterestTool, summarizer, offerLetter, experienceLetter, businessCard];
