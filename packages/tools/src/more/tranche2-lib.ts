// Pure logic for tranche 2. No DOM, no network.
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

// ---------- PDF splitting ----------
/** Greedy: grow each part page by page while `measure` says it still fits. A page that alone is too big is emitted alone and reported. */
export async function planBySize(n: number, limit: number, measure: (idx: number[]) => Promise<number>, tick?: (done: number) => void): Promise<{ parts: number[][]; oversize: number[] }> {
  const parts: number[][] = [], oversize: number[] = [];
  let cur: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!cur.length) { cur = [i]; if ((await measure(cur)) > limit) { oversize.push(i); parts.push(cur); cur = []; } tick?.(i + 1); continue; }
    const next = [...cur, i];
    if ((await measure(next)) <= limit) cur = next;
    else { parts.push(cur); cur = [i]; if ((await measure(cur)) > limit) { oversize.push(i); parts.push(cur); cur = []; } }
    tick?.(i + 1);
  }
  if (cur.length) parts.push(cur);
  return { parts, oversize };
}
/** Size the way upload portals count it: 1 KB = 1,000 bytes, 1 MB = 1,000,000 bytes. */
export const formatDecimal = (n: number) => (n < 1000 ? `${n} B` : n < 1e6 ? `${(n / 1000).toFixed(1)} KB` : `${(n / 1e6).toFixed(2)} MB`);
export function parseSize(value: number, unit: string): number {
  const mult = unit === "kb" ? 1000 : unit === "mb" ? 1_000_000 : 1;
  return Math.floor(value * mult);
}
/** A new part starts on every page whose text contains `word`. Pages before the first match stay with the first part (or are dropped when `keepLeading` is false). */
export function splitPointsByWord(pages: string[], word: string, caseSensitive: boolean, wholeWord: boolean, keepLeading: boolean): number[][] {
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(wholeWord ? `(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])` : esc, caseSensitive ? "u" : "iu");
  const starts = pages.map((t, i) => (re.test(t) ? i : -1)).filter((i) => i >= 0);
  if (!starts.length) return [];
  const parts: number[][] = [];
  starts.forEach((s, k) => {
    const from = k === 0 && keepLeading ? 0 : s, to = k + 1 < starts.length ? starts[k + 1]! : pages.length;
    parts.push(Array.from({ length: to - from }, (_, j) => from + j));
  });
  return parts;
}
export const safeName = (s: string, fallback: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || fallback;

// ---------- Password strength ----------
const COMMON = new Set(["password", "123456", "12345678", "123456789", "qwerty", "abc123", "letmein", "welcome", "admin", "iloveyou", "monkey", "dragon", "football", "baseball", "master", "login", "princess", "sunshine", "shadow", "superman", "passw0rd", "p@ssw0rd", "qwertyuiop", "111111", "000000", "123123", "1q2w3e4r", "zaq12wsx", "trustno1", "changeme", "india123", "welcome1", "hello123"]);
const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890", "abcdefghijklmnopqrstuvwxyz"];
export interface Strength { score: 0 | 1 | 2 | 3 | 4; label: string; bits: number; crackTime: string; issues: string[]; tips: string[] }
function hasRun(s: string, minLen: number): boolean {
  const l = s.toLowerCase();
  for (const row of ROWS) for (const r of [row, [...row].reverse().join("")]) for (let i = 0; i + minLen <= r.length; i++) if (l.includes(r.slice(i, i + minLen))) return true;
  return false;
}
export function humanTime(seconds: number): string {
  if (seconds < 1) return "instantly";
  if (seconds > 3.1558e11) return "longer than recorded history";
  const units: [number, string][] = [[3155760000, "century"], [31557600, "year"], [86400, "day"], [3600, "hour"], [60, "minute"], [1, "second"]];
  const [size, name] = units.find(([sz]) => seconds >= sz)!;
  const n = Math.round(seconds / size);
  return `about ${n.toLocaleString("en")} ${name === "century" && n !== 1 ? "centuries" : name + (n === 1 ? "" : "s")}`;
}
export function passwordStrength(pw: string): Strength {
  if (!pw) throw new Error("Type a password to check.");
  const issues: string[] = [], tips: string[] = [], lower = pw.toLowerCase();
  const pool = (/[a-z]/.test(pw) ? 26 : 0) + (/[A-Z]/.test(pw) ? 26 : 0) + (/\d/.test(pw) ? 10 : 0) + (/[^A-Za-z0-9]/.test(pw) ? 33 : 0);
  const unique = new Set(pw).size;
  let bits = Math.min(pw.length, unique * 2) * Math.log2(Math.max(pool, 2));
  const stripped = lower.replace(/[^a-z0-9@$]/g, "").replace(/0/g, "o").replace(/[1!|]/g, "i").replace(/3/g, "e").replace(/4|@/g, "a").replace(/5|\$/g, "s");
  if (COMMON.has(lower) || COMMON.has(stripped)) { issues.push("This is one of the most common passwords. It is tried first."); bits = Math.min(bits, 10); }
  if (/^(.)\1+$/.test(pw)) { issues.push("It is one character repeated."); bits = Math.min(bits, 8); }
  if (/(.)\1{2,}/.test(pw)) { issues.push("It repeats the same character three or more times."); bits -= 6; }
  if (hasRun(pw, 4)) { issues.push("It contains a keyboard or alphabet run such as qwer, 1234 or abcd."); bits -= 12; }
  if (/(19|20)\d{2}\b/.test(pw)) { issues.push("It contains a year, which is easy to guess."); tips.push("Take out the year."); bits -= 6; }
  if (/^[A-Za-z][a-z]+\d{1,4}[!@#$%^&*.]?$/.test(pw)) { issues.push("One word, a few digits and maybe a symbol: the shape attackers try first."); tips.push("Use four or more unrelated words, or a random password, instead of one word with extras."); bits -= 10; }
  if (pw.length < 12) tips.push("Use 12 or more characters. Length matters more than symbols.");
  if (pw.length >= 12 && pool <= 36 && !issues.length) tips.push("Mixing in capitals or symbols helps, but a longer passphrase helps more.");
  tips.push("Use a different password for every account, kept in a password manager.");
  bits = Math.max(1, Math.round(bits));
  // In time at the rate below: seconds, then hours, then years. "Fair" must not be said of something that falls the same day.
  const score = (bits < 36 ? 0 : bits < 50 ? 1 : bits < 62 ? 2 : bits < 80 ? 3 : 4) as Strength["score"];
  // Offline attack on a fast hash at 10 billion guesses a second; on average half the space is searched.
  return { score, label: ["Very weak", "Weak", "Fair", "Strong", "Very strong"][score]!, bits, crackTime: humanTime(2 ** (bits - 1) / 1e10), issues, tips };
}

// ---------- Colour steps ----------
export function parseHex(s: string): [number, number, number] {
  const h = s.trim().replace(/^#/, "");
  const f = /^[0-9a-f]{3}$/i.test(h) ? [...h].map((c) => c + c).join("") : h;
  if (!/^[0-9a-f]{6}$/i.test(f)) throw new Error(`"${s.trim()}" is not a hex colour. Use something like #3b82f6.`);
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)) as [number, number, number];
}
export const toHexColour = (c: number[]) => "#" + c.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("");
const mix = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i]! - x) * t);
export const SCALE: [number, number][] = [[50, 0.95], [100, 0.88], [200, 0.74], [300, 0.56], [400, 0.28], [500, 0], [600, -0.14], [700, -0.3], [800, -0.46], [900, -0.62], [950, -0.78]];
/** Positive t mixes toward white, negative toward black. 500 is always the colour you gave. */
export function colourScale(hex: string): { step: number; hex: string }[] {
  const base = parseHex(hex);
  return SCALE.map(([step, t]) => ({ step, hex: toHexColour(t >= 0 ? mix(base, [255, 255, 255], t) : mix(base, [0, 0, 0], -t)) }));
}
const lum = (c: number[]) => { const f = c.map((x) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0]! + 0.7152 * f[1]! + 0.0722 * f[2]!; };
export const contrastRatio = (a: string, b: string) => { const [x, y] = [lum(parseHex(a)), lum(parseHex(b))]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// ---------- Dates and body ----------
export function parseIso(raw: string): Date {
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error(`"${raw.trim()}" is not a date. Use year-month-day, such as 1994-07-21.`);
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  if (d.getUTCFullYear() !== +m[1]! || d.getUTCMonth() !== +m[2]! - 1 || d.getUTCDate() !== +m[3]!) throw new Error(`${raw.trim()} is not a real calendar date.`);
  return d;
}
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const DAY = 86400000;
export const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY);
export function ageIn(birth: Date, today: Date) {
  let months = (today.getUTCFullYear() - birth.getUTCFullYear()) * 12 + today.getUTCMonth() - birth.getUTCMonth();
  if (today.getUTCDate() < birth.getUTCDate()) months--;
  // Anchor = birth date moved forward by whole months, clamped to the month's length (31 Jan + 1 month = 28/29 Feb).
  const ty = birth.getUTCFullYear() + Math.floor((birth.getUTCMonth() + months) / 12), tm = (birth.getUTCMonth() + months) % 12;
  const anchor = new Date(Date.UTC(ty, tm, Math.min(birth.getUTCDate(), new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate())));
  return { years: Math.floor(months / 12), months: months % 12, days: daysBetween(anchor, today), totalDays: daysBetween(birth, today) };
}
/** Next birthday on or after `today`. A 29 February birthday falls on 1 March in common years. */
export function nextBirthday(birth: Date, today: Date): { date: Date; turns: number; daysLeft: number } {
  const at = (y: number) => { const d = new Date(Date.UTC(y, birth.getUTCMonth(), birth.getUTCDate())); return d.getUTCMonth() !== birth.getUTCMonth() ? new Date(Date.UTC(y, 2, 1)) : d; };
  let y = today.getUTCFullYear(), d = at(y);
  if (d < today) { y++; d = at(y); }
  return { date: d, turns: y - birth.getUTCFullYear(), daysLeft: daysBetween(today, d) };
}
export const isLeapYear = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const nextLeap = (y: number) => { let n = y + 1; while (!isLeapYear(n)) n++; return n; };
/** Western (tropical) sign by the usual cut-off dates. */
export function zodiac(d: Date): { sign: string; element: string } {
  const md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
  const table: [number, string, string][] = [[120, "Capricorn", "Earth"], [219, "Aquarius", "Air"], [321, "Pisces", "Water"], [420, "Aries", "Fire"], [521, "Taurus", "Earth"], [621, "Gemini", "Air"], [723, "Cancer", "Water"], [823, "Leo", "Fire"], [923, "Virgo", "Earth"], [1023, "Libra", "Air"], [1122, "Scorpio", "Water"], [1222, "Sagittarius", "Fire"]];
  const hit = table.find(([end]) => md < end);
  return hit ? { sign: hit[1], element: hit[2] } : { sign: "Capricorn", element: "Earth" };
}
export function bmr(sex: "female" | "male", kg: number, cm: number, age: number) {
  const ms = 10 * kg + 6.25 * cm - 5 * age + (sex === "male" ? 5 : -161);
  const hb = sex === "male" ? 88.362 + 13.397 * kg + 4.799 * cm - 5.677 * age : 447.593 + 9.247 * kg + 3.098 * cm - 4.33 * age;
  return { mifflin: ms, harris: hb };
}
export const ACTIVITY: [string, number][] = [["Sedentary (desk job, little exercise)", 1.2], ["Light (exercise 1 to 3 days a week)", 1.375], ["Moderate (3 to 5 days a week)", 1.55], ["Very active (6 to 7 days a week)", 1.725], ["Extra active (physical job plus training)", 1.9]];
export function idealWeights(sex: "female" | "male", cm: number) {
  const inch = Math.max(0, cm / 2.54 - 60), base = sex === "male" ? 50 : 45.5;
  const m = cm / 100;
  return { devine: base + 2.3 * inch, robinson: (sex === "male" ? 52 : 49) + (sex === "male" ? 1.9 : 1.7) * inch, miller: (sex === "male" ? 56.2 : 53.1) + (sex === "male" ? 1.41 : 1.36) * inch, hamwi: (sex === "male" ? 48 : 45.4) + (sex === "male" ? 2.7 : 2.3) * inch, bmiLow: 18.5 * m * m, bmiHigh: 24.9 * m * m };
}
export function dueDate(lmp: Date, cycle: number) { return new Date(lmp.getTime() + (280 + (cycle - 28)) * DAY); }
export function downloadSeconds(sizeBytes: number, bitsPerSecond: number) { return sizeBytes * 8 / bitsPerSecond; }
export function duration(seconds: number): string {
  if (seconds < 1) return "under a second";
  const s = Math.round(seconds), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return [d && `${d} d`, h && `${h} h`, m && `${m} min`, !d && x && `${x} s`].filter(Boolean).join(" ") || "under a second";
}

// ---------- Excel ----------
const unxml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, "&");
const attr = (tag: string, name: string) => unxml(tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? "");
const colIndex = (ref: string) => { let n = 0; for (const c of ref.replace(/\d+/g, "")) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
const cellText = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1]!)).join("");
export interface Sheet { name: string; rows: string[][] }
const BUILTIN_DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
export function serialToIso(serial: number): string {
  const ms = Math.round((serial - 25569) * 86400) * 1000, d = new Date(ms);
  if (Number.isNaN(d.getTime())) return String(serial);
  const t = d.toISOString();
  if (serial >= 0 && serial < 1) return t.slice(11, 19); // a time of day with no date
  return Number.isInteger(serial) ? t.slice(0, 10) : t.slice(0, 19).replace("T", " ");
}
/** Reads every worksheet of an .xlsx as text. Dates are written as ISO; formulas give their last saved value. */
export function readXlsx(bytes: Uint8Array): Sheet[] {
  let z: Record<string, Uint8Array>;
  try { z = unzipSync(bytes); } catch { throw new Error("That is not an Excel (.xlsx) file. Older .xls files must be re-saved as .xlsx first."); }
  const get = (p: string) => (z[p] ? strFromU8(z[p]!) : "");
  const wb = get("xl/workbook.xml");
  if (!wb) throw new Error("That is not an Excel (.xlsx) file. Older .xls files must be re-saved as .xlsx first.");
  const rels = new Map<string, string>();
  for (const m of get("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)) rels.set(attr(m[0], "Id"), attr(m[0], "Target"));
  const shared = [...get("xl/sharedStrings.xml").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => cellText(m[1]!));
  const styles = get("xl/styles.xml"), custom = new Map<number, string>();
  for (const m of styles.matchAll(/<numFmt\b[^>]*>/g)) custom.set(+attr(m[0], "numFmtId"), attr(m[0], "formatCode"));
  const xfs = (styles.match(/<cellXfs\b[\s\S]*?<\/cellXfs>/)?.[0].match(/<xf\b[^>]*>/g) ?? []).map((x) => +attr(x, "numFmtId"));
  const isDateXf = xfs.map((id) => BUILTIN_DATE.has(id) || (custom.has(id) && /[ymdhs]/i.test(custom.get(id)!.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""))));
  // Some Mac workbooks count days from 1904, not 1900.
  const shift1904 = /<workbookPr\b[^>]*\bdate1904="(1|true)"/.test(wb) ? 1462 : 0;
  const out: Sheet[] = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = attr(m[0], "name"), target = rels.get(attr(m[0], "r:id")) ?? "", path = target.startsWith("/") ? target.slice(1) : "xl/" + target;
    const xml = get(path);
    const rows: string[][] = [];
    for (const r of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const rn = +attr(r[0].match(/<row\b[^>]*>/)![0], "r") - 1, row: string[] = [];
      let next = 0;
      for (const c of (r[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const tag = c[1]!, body = c[2] ?? "", ref = attr(tag, "r"), idx = ref ? colIndex(ref) : next, t = attr(tag, "t"), s = +attr(tag, "s");
        const v = unxml(body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "");
        let val = "";
        if (t === "s") val = shared[+v] ?? ""; else if (t === "inlineStr") val = cellText(body); else if (t === "b") val = v === "1" ? "TRUE" : "FALSE"; else if (t === "str" || t === "e") val = v;
        else if (v !== "" && isDateXf[s] && Number.isFinite(+v)) val = serialToIso(+v >= 1 ? +v + shift1904 : +v);
        else val = v;
        if (!(idx >= 0 && idx < 16384)) throw new Error("This workbook has a cell outside Excel's limits, so the file looks damaged.");
        row[idx] = val; next = idx + 1;
      }
      const at = Number.isFinite(rn) && rn >= 0 ? rn : rows.length;
      if (at >= 1_048_576) throw new Error("This workbook has a row outside Excel's limits, so the file looks damaged.");
      while (rows.length < at) rows.push([]);
      rows[at] = Array.from(row, (x) => x ?? "");
    }
    const width = Math.max(0, ...rows.map((r) => r.length));
    out.push({ name, rows: rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? "")) });
  }
  if (!out.length) throw new Error("This workbook has no sheets.");
  return out;
}
const colName = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const xesc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const NUMERIC = /^-?(0|[1-9]\d{0,14})(\.\d{1,10})?$/;
/** Builds a minimal, valid .xlsx. Numbers stay numbers; anything with a leading zero (zip codes, phone numbers) stays text. */
export function writeXlsx(rows: string[][], sheetName = "Sheet1", boldHeader = true): Uint8Array {
  const sheetRows = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    if (v === "") return "";
    const ref = colName(ci) + (ri + 1);
    if (NUMERIC.test(v)) return `<c r="${ref}"><v>${v}</v></c>`;
    return `<c r="${ref}"${boldHeader && ri === 0 ? ' s="1"' : ""} t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
  }).join("")}</row>`).join("");
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const widths = Array.from({ length: cols }, (_, i) => Math.min(60, Math.max(8, ...rows.slice(0, 200).map((r) => (r[i] ?? "").length + 2))));
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${boldHeader ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ""}</sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${sheetRows}</sheetData></worksheet>`;
  const name = xesc(sheetName.replace(/[\\/?*[\]:]/g, " ").slice(0, 31).replace(/^'+|'+$/g, "") || "Sheet1").replace(/"/g, "&quot;");
  return zipSync({
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    "xl/styles.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`),
    "xl/worksheets/sheet1.xml": strToU8(sheet),
  });
}
