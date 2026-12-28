import { PDFDocument } from "pdf-lib";
import { ToolError, throwIfAborted, type FileInput, type OptionField, type Options, type ToolDefinition, type ToolInput, type ToolOutput } from "@flick/core";
import { defineTool, formatBytes, needText, optB, optN, optS } from "../util";
import { loadPdfJs, openPdf } from "../pdfjs";
import { MAX_PDF_BYTES } from "../pdf";
import { readCsv, writeCsv } from "./data-lib";
import {
  ACTIVITY, ageIn, bmr, colourScale, contrastRatio, downloadSeconds, dueDate, duration, idealWeights, isLeapYear, isoDate, nextBirthday, nextLeap, parseIso, formatDecimal, parseSize, passwordStrength, planBySize,
  readXlsx, safeName, splitPointsByWord, writeXlsx, zodiac,
} from "./tranche2-lib";

const SEL = (key: string, label: string, def: string, opts: [string, string][]): OptionField => ({ kind: "select", key, label, default: def, options: opts.map(([value, label]) => ({ value, label })) });
const N = (key: string, label: string, def: number, min?: number, max?: number, step?: number): OptionField => ({ kind: "number", key, label, default: def, min, max, step });
const T = (key: string, label: string, def = "", placeholder?: string): OptionField => ({ kind: "text", key, label, default: def, placeholder });
const BOOL = (key: string, label: string, def: boolean): OptionField => ({ kind: "boolean", key, label, default: def });
const guard = <T,>(fn: () => T): T => { try { return fn(); } catch (e) { if (e instanceof ToolError) throw e; throw new ToolError((e as Error).message); } };
const PDF = { mime: ["application/pdf"] };
const pdfFile = (i: ToolInput): FileInput => {
  const f = i.files?.[0];
  if (!f) throw new ToolError("Add a PDF first.");
  if (f.size > MAX_PDF_BYTES) throw new ToolError(`${f.name} is larger than 200 MB, which is more than this tool handles safely.`);
  return f;
};
const loadLib = async (f: FileInput) => {
  try { return await PDFDocument.load(f.bytes, { updateMetadata: false }); }
  catch (e) { throw new ToolError(/encrypted/i.test((e as Error).message) ? `${f.name} is password-protected. Remove the password first.` : `${f.name} could not be read as a PDF. It may be damaged.`); }
};
const stem = (n: string) => n.replace(/\.[^.]+$/, "");
const pad = (i: number, n: number) => String(i).padStart(String(n).length, "0");
async function extract(src: PDFDocument, idx: number[]): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  for (const p of await d.copyPages(src, idx)) d.addPage(p);
  return d.save();
}
const range = (idx: number[]) => (idx.length === 1 ? `page-${idx[0]! + 1}` : `pages-${idx[0]! + 1}-${idx[idx.length - 1]! + 1}`);
async function pageTexts(f: FileInput, ctx: Parameters<ToolDefinition["run"]>[2]): Promise<string[]> {
  const doc = await openPdf(f.bytes, f.name), out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    throwIfAborted(ctx);
    const tc = await (await doc.getPage(i)).getTextContent();
    out.push((tc.items as { str?: string; hasEOL?: boolean }[]).map((x) => (x.str ?? "") + (x.hasEOL ? "\n" : " ")).join(""));
    ctx.onProgress(i / doc.numPages, `Reading page ${i} of ${doc.numPages}`);
  }
  return out;
}

export const splitBySize = defineTool({
  id: "pdf-split-by-size", name: "Split PDF by Size", category: "pdf", alsoIn: ["business"],
  description: "Cut a PDF into parts that each fit under a size limit, such as a portal's 5 MB cap. A megabyte here is a million bytes.",
  keywords: ["split pdf by size", "pdf under 5mb", "portal upload limit", "email attachment limit", "split large pdf", "max file size"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [N("size", "Largest size of each part", 5, 0.01, 10000, 0.1), SEL("unit", "Unit", "mb", [["mb", "MB"], ["kb", "KB"]])],
  example: { file: "pdf", options: { size: 100, unit: "kb" } },
  async run(input, o, ctx): Promise<ToolOutput> {
    const f = pdfFile(input), src = await loadLib(f), n = src.getPageCount(), limit = parseSize(optN(o, "size"), optS(o, "unit"));
    if (!(limit > 0)) throw new ToolError("Enter a size above zero.");
    if (n > 3000) throw new ToolError("This PDF has more than 3,000 pages. Split it by page count first.");
    if (f.size <= limit) return { text: `This PDF is already ${formatDecimal(f.size)}, under your ${formatDecimal(limit)} limit. Nothing to split: upload it as it is.`, meta: { size: formatDecimal(f.size), parts: 0 } };
    const { parts, oversize } = await planBySize(n, limit, async (idx) => { throwIfAborted(ctx); return (await extract(src, idx)).length; }, (d) => ctx.onProgress(d / n, `Page ${d} of ${n}`));
    const out = [];
    for (const [k, idx] of parts.entries()) out.push({ name: `${stem(f.name)}-part-${pad(k + 1, parts.length)}-${range(idx)}.pdf`, mime: "application/pdf", bytes: await extract(src, idx) });
    return { files: out, meta: { "source pages": n, parts: out.length, largest: formatDecimal(Math.max(...out.map((x) => x.bytes.length))), ...(oversize.length ? { "pages over the limit": oversize.map((i) => i + 1).join(", ") } : {}) } };
  },
});

export const splitAtWord = defineTool({
  id: "pdf-split-at-word", name: "Split PDF at a Word", category: "pdf", alsoIn: ["business"],
  description: "A stack of invoices in one PDF, cut into one file each: a new file starts wherever your word appears.",
  keywords: ["split pdf by text", "split invoices", "split pdf at keyword", "separator page", "burst pdf", "split by word"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [T("word", "Start a new file on every page containing", "Invoice", "Invoice No"), BOOL("caseSensitive", "Match capitals exactly", false), BOOL("wholeWord", "Whole word only", false), BOOL("keepLeading", "Keep pages before the first match with the first file", true)],
  example: { file: "pdf", options: { word: "Page" } },
  async run(input, o, ctx) {
    const f = pdfFile(input), word = optS(o, "word").trim();
    if (!word) throw new ToolError("Type the word that starts each new file.");
    const texts = await pageTexts(f, ctx);
    if (!texts.some((t) => t.trim())) throw new ToolError("This PDF has no text layer, so a word cannot be found. It is probably a scan; run OCR first.");
    const parts = splitPointsByWord(texts, word, optB(o, "caseSensitive"), optB(o, "wholeWord"), optB(o, "keepLeading"));
    if (!parts.length) throw new ToolError(`"${word}" does not appear on any page. Check the spelling, or switch off whole-word matching.`);
    const src = await loadLib(f), out = [];
    for (const [k, idx] of parts.entries()) out.push({ name: `${safeName(stem(f.name), "split")}-${pad(k + 1, parts.length)}-${range(idx)}.pdf`, mime: "application/pdf", bytes: await extract(src, idx) });
    return { files: out, meta: { "source pages": texts.length, files: out.length, "pages per file": [...new Set(parts.map((p) => p.length))].slice(0, 6).join(", ") } };
  },
});

const PAINT = ["paintImageXObject", "paintInlineImageXObject", "paintImageMaskXObject", "paintJpegXObject", "paintSolidColorImageMask", "paintImageXObjectRepeat", "paintImageMaskXObjectGroup", "paintImageMaskXObjectRepeat", "showText", "showSpacedText", "stroke", "closeStroke", "fill", "eoFill", "fillStroke", "eoFillStroke", "closeFillStroke", "closeEOFillStroke", "shadingFill"];
export const removeBlankPages: ToolDefinition = defineTool({
  id: "pdf-remove-blank-pages", name: "Remove Blank Pages from PDF", category: "pdf",
  description: "Find the empty pages in a PDF and take them out. A page counts as blank only if it draws nothing at all.",
  keywords: ["remove blank pages", "delete empty pages", "blank page remover", "clean scan", "duplex blank sides"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local",
  options: [BOOL("report", "Only list the blank pages, do not make a new file", false)],
  example: { file: "pdf" },
  async run(input, o, ctx): Promise<ToolOutput> {
    const f = pdfFile(input), pdfjs = await loadPdfJs(), doc = await openPdf(f.bytes, f.name);
    const ops = pdfjs.OPS as Record<string, number>, paint = new Set(PAINT.map((k) => ops[k]).filter((x) => x !== undefined)), blank: number[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      throwIfAborted(ctx);
      const page = await doc.getPage(i), list = await page.getOperatorList();
      // pdf.js folds every vector path into constructPath, with the real paint operator as its first argument.
      const drawn = list.fnArray.some((fn: number, k: number) => paint.has(fn) || (fn === ops.constructPath && (list.argsArray[k] as unknown[] | null)?.[0] !== ops.endPath));
      const text = (await page.getTextContent()).items.some((x) => ((x as { str?: string }).str ?? "").trim());
      if (!drawn && !text) blank.push(i - 1);
      ctx.onProgress(i / doc.numPages, `Page ${i} of ${doc.numPages}`);
    }
    const n = doc.numPages, list = blank.map((i) => i + 1).join(", ") || "none";
    if (!blank.length) return { text: `No blank pages found in ${n} pages.\n\nA scan with specks or a faint background is a picture, so it is never counted as blank here.`, meta: { pages: n, blank: 0 } };
    if (blank.length === n) throw new ToolError("Every page is blank, so there would be nothing left.");
    if (optB(o, "report")) return { text: `Blank pages: ${list}`, meta: { pages: n, blank: blank.length } };
    const src = await loadLib(f), keep = Array.from({ length: n }, (_, i) => i).filter((i) => !blank.includes(i));
    return { text: `Removed pages: ${list}`, files: [{ name: `${stem(f.name)}-no-blanks.pdf`, mime: "application/pdf", bytes: await extract(src, keep) }], meta: { pages: n, removed: blank.length, kept: keep.length } };
  },
});

export const passwordChecker = defineTool({
  id: "password-strength-checker", name: "Password Strength Checker", category: "security",
  description: "Length, character mix, common patterns and a time-to-crack estimate. The password never leaves this device.",
  keywords: ["password strength", "check password", "how strong is my password", "password entropy", "crack time", "weak password"],
  accepts: { text: true }, processing: "local", options: [],
  example: { text: "Summer2024!" },
  async run(input) {
    const pw = (input.text ?? "").replace(/\r?\n.*$/s, "");
    return guard(() => {
      const s = passwordStrength(pw);
      const text = [`${s.label} (${s.score + 1} of 5)`, `About ${s.bits} bits of strength. An attacker with a fast offline rig would need ${s.crackTime}.`, "", ...(s.issues.length ? ["Problems", ...s.issues.map((x) => `  - ${x}`), ""] : []), "What to do", ...s.tips.map((x) => `  - ${x}`), "", "This is an estimate. It cannot know if the password leaked in a breach."].join("\n");
      return { text, meta: { strength: s.label, bits: s.bits, "crack time": s.crackTime }, view: {
        kind: "verdict", tone: s.score < 2 ? "bad" : s.score === 2 ? "ok" : "good", title: s.label, score: { value: s.score + 1, max: 5 },
        detail: s.crackTime === "instantly" ? "A fast computer could guess it instantly." : `A fast computer would need ${s.crackTime} to guess it.`, points: s.issues.map((text) => ({ tone: "bad" as const, text })), tips: s.tips,
        note: "This is an estimate. It can't know whether the password has already leaked.",
      } };
    });
  },
});

export const tintsShades = defineTool({
  id: "tints-and-shades", name: "Tints and Shades Generator", category: "design",
  description: "Lighter and darker steps of one colour, 50 to 950, as hex, CSS variables and a Tailwind config.",
  keywords: ["tints and shades", "color scale", "tailwind colors", "lighter darker", "css variables", "color shades"],
  accepts: { text: true }, processing: "local",
  options: [T("name", "Colour name", "brand"), SEL("format", "Output", "css", [["css", "CSS variables"], ["tailwind", "Tailwind config"], ["list", "Plain list with contrast"]])],
  example: { text: "#3b82f6" },
  async run(input, o) {
    const hex = needText(input, "a hex colour").trim().split(/\s+/)[0]!, name = optS(o, "name").trim().replace(/[^\w-]/g, "-") || "brand";
    return guard(() => {
      const s = colourScale(hex), f = optS(o, "format");
      const text = f === "css" ? `:root {\n${s.map((x) => `  --${name}-${x.step}: ${x.hex};`).join("\n")}\n}\n`
        : f === "tailwind" ? `colors: {\n  ${JSON.stringify(name)}: {\n${s.map((x) => `    ${x.step}: "${x.hex}",`).join("\n")}\n  },\n},\n`
        : s.map((x) => `${String(x.step).padStart(3)}  ${x.hex}   text on it: ${Math.max(contrastRatio(x.hex, "#ffffff"), contrastRatio(x.hex, "#000000")).toFixed(1)}:1 (${contrastRatio(x.hex, "#ffffff") >= contrastRatio(x.hex, "#000000") ? "white" : "black"})`).join("\n");
      return { text, meta: { base: s[5]!.hex, steps: s.length } };
    });
  },
});

const today = (o: Options) => { const a = optS(o, "asOf").trim(); if (a) return parseIso(a); const n = new Date(); return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())); }; // the local date, not the UTC one
const AS_OF = T("asOf", "Count from (blank = today)", "", "2026-12-21");
const dateLines = (input: ToolInput) => needText(input, "a date").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 200);
const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", weekday: "long", timeZone: "UTC" });

export const ageInDays = defineTool({
  id: "age-in-days", name: "Age in Days Calculator", category: "utilities",
  description: "How many days, weeks, hours and minutes you have been alive, from a date of birth (year-month-day).",
  keywords: ["age in days", "how many days old", "days alive", "age in hours", "days since birth"], accepts: { text: true }, processing: "local", options: [AS_OF],
  example: { text: "1994-07-21", options: { asOf: "2026-12-21" } },
  async run(input, o) {
    return guard(() => {
      const t = today(o), rows = dateLines(input).map((l) => {
        const b = parseIso(l); if (b > t) throw new Error(`${l} is in the future.`);
        const a = ageIn(b, t), d = a.totalDays;
        return `${l}\n  ${d.toLocaleString("en")} days  ·  ${Math.floor(d / 7).toLocaleString("en")} weeks  ·  ${(d * 24).toLocaleString("en")} hours  ·  ${(d * 1440).toLocaleString("en")} minutes\n  ${a.years} years, ${a.months} months, ${a.days} days`;
      });
      return { text: rows.join("\n\n"), meta: { people: rows.length } };
    });
  },
});

export const birthdayCountdown = defineTool({
  id: "birthday-countdown", name: "Birthday Countdown", category: "utilities",
  description: "How many days until the next birthday, the age it brings, and the weekday it falls on.",
  keywords: ["birthday countdown", "days until birthday", "next birthday", "birthday weekday"], accepts: { text: true }, processing: "local", options: [AS_OF],
  example: { text: "1994-07-21", options: { asOf: "2026-12-21" } },
  async run(input, o) {
    return guard(() => {
      const t = today(o), rows = dateLines(input).map((l) => {
        const b = parseIso(l); if (b > t) throw new Error(`${l} is in the future.`);
        const n = nextBirthday(b, t);
        return `${l}\n  ${n.daysLeft === 0 ? "Today is the birthday!" : `${n.daysLeft} days to go`} · turns ${n.turns} on ${fmtDate(n.date)}`;
      });
      return { text: rows.join("\n\n"), meta: { people: rows.length } };
    });
  },
});

export const leapYearChecker = defineTool({
  id: "leap-year-checker", name: "Leap Year Checker", category: "utilities",
  description: "Is it a leap year? And when is the next one. One year per line.",
  keywords: ["leap year", "is it a leap year", "next leap year", "29 february"], accepts: { text: true }, processing: "local", options: [],
  example: { text: "1900\n2000\n2026\n2028" },
  async run(input) {
    return guard(() => {
      const rows = needText(input, "a year").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 500).map((l) => {
        const y = Number(l); if (!/^\d{1,4}$/.test(l) || y < 1) throw new Error(`"${l}" is not a year between 1 and 9999.`);
        return `${l}: ${isLeapYear(y) ? "leap year, 366 days" : "not a leap year, 365 days"}${isLeapYear(y) ? "" : `. Next leap year: ${nextLeap(y)}`}${y % 100 === 0 ? (y % 400 === 0 ? ". Divisible by 400, so it counts." : ". Divisible by 100 but not 400, so it does not count.") : ""}`;
      });
      return { text: rows.join("\n") };
    });
  },
});

export const zodiacSign = defineTool({
  id: "zodiac-sign-calculator", name: "Zodiac Sign Calculator", category: "utilities",
  description: "Your Western star sign and its element from a birthday (year-month-day). One date per line.",
  keywords: ["zodiac sign", "star sign", "horoscope sign", "sun sign", "what is my zodiac"], accepts: { text: true }, processing: "local", options: [],
  example: { text: "1994-07-21\n2000-01-20" },
  async run(input) {
    return guard(() => ({ text: dateLines(input).map((l) => { const z = zodiac(parseIso(l)); return `${l}: ${z.sign} (${z.element})`; }).join("\n") + "\n\nSigns use the usual tropical cut-off dates. Years on the cusp can differ by a day between sources." }));
  },
});

const sexOpt = SEL("sex", "Sex", "female", [["female", "Female"], ["male", "Male"]]);
export const bmrCalculator = defineTool({
  id: "bmr-calculator", name: "BMR Calculator", category: "utilities", alsoIn: ["business"],
  description: "The calories your body burns at rest each day, and what that means for each activity level.",
  keywords: ["bmr", "basal metabolic rate", "resting calories", "mifflin st jeor", "harris benedict", "daily calories"], accepts: {}, processing: "local",
  options: [sexOpt, N("age", "Age in years", 30, 15, 100, 1), N("cm", "Height in cm", 170, 100, 250, 1), N("kg", "Weight in kg", 70, 25, 300, 0.1)],
  example: { options: {} },
  async run(_i, o) {
    return guard(() => {
      const a = optN(o, "age"), cm = optN(o, "cm"), kg = optN(o, "kg");
      if (!(a >= 15 && a <= 100 && cm >= 100 && cm <= 250 && kg >= 25 && kg <= 300)) throw new Error("Check the numbers: age 15 to 100, height 100 to 250 cm, weight 25 to 300 kg.");
      const r = bmr(optS(o, "sex") as "female", kg, cm, a);
      return { text: [`BMR (Mifflin-St Jeor): ${Math.round(r.mifflin)} kcal a day`, `BMR (revised Harris-Benedict): ${Math.round(r.harris)} kcal a day`, "", "Daily needs by activity (Mifflin-St Jeor)", ...ACTIVITY.map(([l, m]) => `  ${Math.round(r.mifflin * m)} kcal   ${l}`), "", "Estimates for healthy adults. Not medical advice."].join("\n"), meta: { bmr: Math.round(r.mifflin) } };
    });
  },
});

export const idealWeight = defineTool({
  id: "ideal-weight-calculator", name: "Ideal Weight Calculator", category: "utilities",
  description: "A healthy weight range for your height by BMI, and the four classic formulas (Devine, Robinson, Miller, Hamwi).",
  keywords: ["ideal weight", "healthy weight", "devine formula", "weight for height", "target weight"], accepts: {}, processing: "local",
  options: [sexOpt, N("cm", "Height in cm", 170, 120, 230, 1)],
  example: { options: {} },
  async run(_i, o) {
    return guard(() => {
      const cm = optN(o, "cm"); if (!(cm >= 120 && cm <= 230)) throw new Error("Height must be between 120 and 230 cm.");
      const w = idealWeights(optS(o, "sex") as "female", cm), k = (x: number) => `${x.toFixed(1)} kg (${(x * 2.20462).toFixed(1)} lb)`;
      return { text: [`Healthy range by BMI 18.5 to 24.9: ${w.bmiLow.toFixed(1)} to ${w.bmiHigh.toFixed(1)} kg`, "", "Classic formulas", `  Devine    ${k(w.devine)}`, `  Robinson  ${k(w.robinson)}`, `  Miller    ${k(w.miller)}`, `  Hamwi     ${k(w.hamwi)}`, "", "These formulas ignore muscle, frame and age. Treat them as a rough guide, not a target."].join("\n"), meta: { low: Math.round(w.bmiLow * 10) / 10, high: Math.round(w.bmiHigh * 10) / 10 } };
    });
  },
});

export const dueDateCalc = defineTool({
  id: "due-date-calculator", name: "Due Date Calculator", category: "utilities",
  description: "An estimated due date from the first day of the last period, with weeks pregnant today.",
  keywords: ["due date", "pregnancy due date", "lmp", "naegele rule", "weeks pregnant", "expected delivery"], accepts: { text: true }, processing: "local",
  options: [N("cycle", "Cycle length in days", 28, 21, 45, 1), AS_OF],
  example: { text: "2026-10-01", options: { asOf: "2026-12-21", cycle: 28 } },
  async run(input, o) {
    return guard(() => {
      const lmp = parseIso(needText(input, "the first day of the last period").trim()), t = today(o), cycle = optN(o, "cycle");
      if (!(cycle >= 21 && cycle <= 45)) throw new Error("Cycle length must be 21 to 45 days.");
      const due = dueDate(lmp, cycle), gd = Math.round((t.getTime() - lmp.getTime()) / 86400000);
      if (gd < 0) throw new Error("That date is in the future.");
      if (gd > 300) throw new Error("That date is more than 42 weeks ago. Check the year.");
      const tri = gd < 91 ? "first" : gd < 189 ? "second" : "third";
      return { text: [`Estimated due date: ${fmtDate(due)}`, `Today you are ${Math.floor(gd / 7)} weeks and ${gd % 7} days (${tri} trimester).`, `${Math.max(0, Math.round((due.getTime() - t.getTime()) / 86400000))} days to go.`, "", "Only about 4 in 100 babies arrive on the due date. A scan gives a better estimate. This is not medical advice."].join("\n"), meta: { due: isoDate(due), weeks: Math.floor(gd / 7) } };
    });
  },
});

const UNITS: Record<string, number> = { kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12 };
const RATES: Record<string, number> = { kbps: 1e3, mbps: 1e6, gbps: 1e9, MBps: 8e6 };
export const downloadTime = defineTool({
  id: "download-time-calculator", name: "Download Time Calculator", category: "utilities",
  description: "How long a file takes to download or upload at a given internet speed. Megabits and megabytes are not the same thing.",
  keywords: ["download time", "how long to download", "upload time", "mbps to mb/s", "file transfer time"], accepts: {}, processing: "local",
  options: [N("size", "File size", 4.7, 0.000001, 1e9, 0.1), SEL("sizeUnit", "Size unit", "gb", [["kb", "KB"], ["mb", "MB"], ["gb", "GB"], ["tb", "TB"]]), N("speed", "Speed", 100, 0.000001, 1e9, 1), SEL("speedUnit", "Speed unit", "mbps", [["kbps", "Kbps (kilobits)"], ["mbps", "Mbps (megabits)"], ["gbps", "Gbps (gigabits)"], ["MBps", "MB/s (megabytes)"]]), N("efficiency", "Real-world efficiency (%)", 90, 10, 100, 1)],
  example: { options: {} },
  async run(_i, o) {
    return guard(() => {
      const size = optN(o, "size") * UNITS[optS(o, "sizeUnit")]!, bps = optN(o, "speed") * RATES[optS(o, "speedUnit")]! * (optN(o, "efficiency") / 100);
      if (!(size > 0 && bps > 0)) throw new Error("Size and speed must be above zero.");
      const s = downloadSeconds(size, bps);
      return { text: [`About ${duration(s)}`, `At ${(bps / 8e6).toFixed(2)} MB/s real throughput (${(bps / 1e6).toFixed(1)} Mbps).`, "", "Wi-Fi, the server and other traffic usually make it slower than the line speed."].join("\n"), meta: { seconds: Math.round(s) } };
    });
  },
});

export const csvToExcel = defineTool({
  id: "csv-to-excel", name: "CSV to Excel", category: "data", alsoIn: ["business"],
  description: "Turn a CSV into a real .xlsx with a bold, frozen header and sensible column widths. Zip codes and phone numbers keep their leading zeros.",
  keywords: ["csv to xlsx", "csv to excel", "convert csv", "open csv in excel", "spreadsheet"],
  accepts: { text: true, mime: ["text/csv", "text/plain", "application/csv", "text/tab-separated-values"], min: 1, max: 1 }, processing: "local",
  options: [SEL("delimiter", "Separator", "auto", [["auto", "Detect"], [",", "Comma"], [";", "Semicolon"], ["\t", "Tab"], ["|", "Pipe"]]), BOOL("header", "First row is a header (bold, frozen)", true)],
  example: { file: "csv" },
  async run(input, o) {
    const f = input.files?.[0], raw = f ? new TextDecoder().decode(f.bytes) : needText(input, "some CSV");
    return guard(() => {
      const rows = readCsv(raw, optS(o, "delimiter") || "auto", false).rows; // as typed: no invented "column 1" names
      if (!rows.length) throw new Error("The CSV is empty.");
      if (rows.length > 1_000_000) throw new Error("Excel holds at most 1,048,576 rows. Split the CSV first.");
      const bytes = writeXlsx(rows, stem(f?.name ?? "Sheet1"), optB(o, "header"));
      return { files: [{ name: `${stem(f?.name ?? "data")}.xlsx`, mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", bytes }], meta: { rows: rows.length, columns: Math.max(...rows.map((r) => r.length)), size: formatBytes(bytes.length) } };
    });
  },
});

export const excelToCsv = defineTool({
  id: "excel-to-csv", name: "Excel to CSV", category: "data", alsoIn: ["business"],
  description: "Read an .xlsx and save each sheet as CSV. Dates come out as dates, formulas as their saved result.",
  keywords: ["xlsx to csv", "excel to csv", "convert excel", "export sheet", "spreadsheet to csv"],
  accepts: { mime: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream"], min: 1, max: 1 }, processing: "local",
  options: [SEL("sheets", "Sheets", "all", [["all", "Every sheet (one CSV each)"], ["first", "First sheet only"]]), SEL("delimiter", "Separator", ",", [[",", "Comma"], [";", "Semicolon"], ["\t", "Tab"]])],
  async run(input, o) {
    const f = input.files?.[0]; if (!f) throw new ToolError("Add an .xlsx file first.");
    return guard(() => {
      const all = readXlsx(f.bytes), sheets = optS(o, "sheets") === "first" ? all.slice(0, 1) : all;
      const files = sheets.map((s, i) => ({ name: `${stem(f.name)}${sheets.length > 1 ? `-${safeName(s.name, `sheet-${i + 1}`)}` : ""}.csv`, mime: "text/csv", bytes: new TextEncoder().encode(writeCsv(s.rows[0] ?? [], s.rows.slice(1), optS(o, "delimiter"))) }));
      return { text: sheets[0]!.rows.slice(0, 20).map((r) => r.join(" | ")).join("\n"), files, meta: { sheets: sheets.length, rows: sheets.reduce((a, s) => a + s.rows.length, 0) } };
    });
  },
});

export const tranche2Tools: ToolDefinition[] = [splitBySize, splitAtWord, removeBlankPages, passwordChecker, tintsShades, ageInDays, birthdayCountdown, leapYearChecker, zodiacSign, bmrCalculator, idealWeight, dueDateCalc, downloadTime, csvToExcel, excelToCsv];
