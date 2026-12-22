/** Pure helpers for the everyday tools in daily.ts. */

// ---- Aadhaar (Verhoeff) ----
const D = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
const P = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
const INV = [0,4,3,2,1,5,6,7,8,9];
export const verhoeffValid = (digits: string) => { let c = 0; [...digits].reverse().forEach((ch, i) => { c = D[c]![P[i % 8]![Number(ch)]!]!; }); return c === 0; };
export const verhoeffCheckDigit = (digits: string) => { let c = 0; [...digits].reverse().forEach((ch, i) => { c = D[c]![P[(i + 1) % 8]![Number(ch)]!]!; }); return INV[c]!; };
export function checkAadhaar(raw: string): { valid: true } | { valid: false; reason: string } {
  const s = raw.replace(/[\s-]/g, "");
  if (!/^\d+$/.test(s)) return { valid: false, reason: "Use digits only." };
  if (s.length !== 12) return { valid: false, reason: `An Aadhaar number has 12 digits; this has ${s.length}.` };
  if (/^[01]/.test(s)) return { valid: false, reason: "An Aadhaar number never starts with 0 or 1." };
  return verhoeffValid(s) ? { valid: true } : { valid: false, reason: "The last digit (check digit) does not match." };
}

// ---- IBAN ----
const IBAN_LEN: Record<string, number> = Object.fromEntries("AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BR29 BY28 CH21 CR22 CY28 CZ24 DE22 DK18 DO28 EE20 EG29 ES24 FI18 FO18 FR27 GB22 GE22 GI23 GL18 GR27 GT28 HR21 HU28 IE22 IL23 IQ23 IS26 IT27 JO30 KW30 KZ20 LB28 LC32 LI21 LT20 LU20 LV21 MC27 MD24 ME22 MK19 MR27 MT31 MU30 NL18 NO15 PK24 PL28 PS29 PT25 QA29 RO24 RS22 SA24 SC31 SE24 SI19 SK24 SM27 TN24 TR26 UA29 VA22 VG24 XK20".split(" ").map((x) => [x.slice(0, 2), Number(x.slice(2))]));
export function checkIban(raw: string): { valid: true; country: string; pretty: string } | { valid: false; reason: string } {
  const s = raw.replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(s)) return { valid: false, reason: "An IBAN starts with 2 letters and 2 digits, then letters and digits." };
  const want = IBAN_LEN[s.slice(0, 2)];
  if (!want) return { valid: false, reason: `${s.slice(0, 2)} is not an IBAN country code we know.` };
  if (s.length !== want) return { valid: false, reason: `${s.slice(0, 2)} IBANs have ${want} characters; this has ${s.length}.` };
  const moved = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of moved) { const v = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55); for (const d of v) rem = (rem * 10 + Number(d)) % 97; }
  return rem === 1 ? { valid: true, country: s.slice(0, 2), pretty: s.replace(/(.{4})/g, "$1 ").trim() } : { valid: false, reason: "The check digits (3rd and 4th characters) do not match." };
}

// ---- ISBN ----
export function checkIsbn(raw: string): { valid: true; kind: 10 | 13; isbn10?: string; isbn13: string } | { valid: false; reason: string } {
  const s = raw.replace(/[\s-]/g, "").toUpperCase();
  const d13 = (first12: string) => { let t = 0; [...first12].forEach((c, i) => { t += Number(c) * (i % 2 ? 3 : 1); }); return (10 - (t % 10)) % 10; };
  const d10 = (first9: string) => { let t = 0; [...first9].forEach((c, i) => { t += Number(c) * (10 - i); }); const r = (11 - (t % 11)) % 11; return r === 10 ? "X" : String(r); };
  if (/^\d{9}[\dX]$/.test(s)) {
    if (d10(s.slice(0, 9)) !== s[9]) return { valid: false, reason: "The last character (check digit) does not match." };
    const f = "978" + s.slice(0, 9);
    return { valid: true, kind: 10, isbn10: s, isbn13: f + d13(f) };
  }
  if (/^\d{13}$/.test(s)) {
    if (String(d13(s.slice(0, 12))) !== s[12]) return { valid: false, reason: "The last digit (check digit) does not match." };
    const out: { valid: true; kind: 13; isbn10?: string; isbn13: string } = { valid: true, kind: 13, isbn13: s };
    if (s.startsWith("978")) out.isbn10 = s.slice(3, 12) + d10(s.slice(3, 12));
    return out;
  }
  return { valid: false, reason: "An ISBN has 10 or 13 characters (digits, and X at the end of an ISBN-10)." };
}

// ---- Indian number format ----
export function indianGroup(intPart: string): string {
  if (intPart.length <= 3) return intPart;
  const last3 = intPart.slice(-3), rest = intPart.slice(0, -3);
  return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3;
}
export function indianFormat(raw: string): { grouped: string; short: string } | null {
  const t = raw.trim().replace(/[,\s₹]/g, "");
  const m = /^(-?)(\d+)(\.\d+)?$/.exec(t);
  if (!m) return null;
  const [, sign, int, frac = ""] = m;
  const grouped = `${sign}${indianGroup(int!.replace(/^0+(?=\d)/, ""))}${frac}`;
  const n = Number(int! + frac);
  const unit = (v: number, name: string) => `${sign}${(Math.round(v * 100) / 100).toString()} ${name}`;
  // Round first, so 99,99,999 reads as 1 crore and not "100 lakh".
  const short = n >= 99_99_500 ? unit(n / 1e7, "crore") : n >= 99_995 ? unit(n / 1e5, "lakh") : n >= 1e3 ? unit(n / 1e3, "thousand") : `${sign}${n}`;
  return { grouped, short };
}

// ---- Words ----
const STOP = new Set("a an and are as at be but by for from has have he her his i if in into is it its me my no not of on or our she so that the their them they this to us was we were what when which who will with you your".split(" "));
export function wordFrequency(text: string, opts: { top: number; minLength: number; skipCommon: boolean; ignoreCase: boolean }) {
  const words = (text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu) ?? []).map((w) => w.replace(/['’-]+$/, ""));
  const counts = new Map<string, number>();
  let total = 0;
  for (const w0 of words) {
    const w = opts.ignoreCase ? w0.toLowerCase() : w0;
    if (w.length < opts.minLength || (opts.skipCommon && STOP.has(w.toLowerCase()))) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1); total++;
  }
  const rows = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, opts.top);
  return { rows: rows.map(([word, count]) => ({ word, count, pct: total ? (count / total) * 100 : 0 })), total, unique: counts.size };
}
export function isPalindrome(s: string, ignoreCase: boolean, alnumOnly: boolean): boolean {
  let c: string[];
  // Compare whole written letters, so accents and vowel signs stay with their letter.
  c = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s.normalize("NFC"))].map((x) => x.segment);
  if (alnumOnly) c = c.filter((ch) => /[\p{L}\p{N}]/u.test(ch));
  if (ignoreCase) c = c.map((ch) => ch.toLowerCase());
  return c.length > 0 && c.join("") === [...c].reverse().join("");
}

// ---- Dates ----
export type DateOrder = "dmy" | "mdy" | "ymd";
export function parseDate(raw: string, order: DateOrder): Date | null {
  const m = /^(\d{1,4})[-/.\s](\d{1,2})[-/.\s](\d{1,4})$/.exec(raw.trim());
  if (!m) return null;
  let y: number, mo: number, d: number;
  const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (m[1]!.length === 4) [y, mo, d] = [a, b, c]; else if (order === "mdy") [mo, d, y] = [a, b, c]; else if (order === "ymd") [y, mo, d] = [a, b, c]; else [d, mo, y] = [a, b, c];
  // A two-digit year more than ten years ahead means last century (birth years).
  if (y < 100 && m[1]!.length !== 4 && (order === "ymd" ? m[1]! : m[3]!).length <= 2) y += y <= (new Date().getUTCFullYear() % 100) + 10 ? 2000 : 1900;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? dt : null;
}
export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export function dateFacts(dt: Date) {
  const y = dt.getUTCFullYear(), start = Date.UTC(y, 0, 1), doy = Math.floor((dt.getTime() - start) / 864e5) + 1;
  const t = new Date(Date.UTC(y, dt.getUTCMonth(), dt.getUTCDate())), dow = (t.getUTCDay() + 6) % 7;   // Monday = 0
  t.setUTCDate(t.getUTCDate() - dow + 3);                                                       // the Thursday of this ISO week
  const jan4 = Date.UTC(t.getUTCFullYear(), 0, 4), week = 1 + Math.round(((t.getTime() - jan4) / 864e5 - 3 + ((new Date(jan4).getUTCDay() + 6) % 7)) / 7);
  return { weekday: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dt.getUTCDay()]!, dayOfYear: doy, daysInYear: isLeap(y) ? 366 : 365, isoWeek: week, leap: isLeap(y) };
}

// ---- Tables and lists ----
export function toMarkdownTable(header: string[], rows: string[][], align: "left" | "center" | "right", pretty: boolean): string {
  const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
  const h = header.map(esc), r = rows.map((x) => x.map(esc));
  const w = h.map((c, i) => Math.max(3, c.length, ...r.map((x) => (x[i] ?? "").length)));
  const pad = (s: string, i: number) => (pretty ? (align === "right" ? s.padStart(w[i]!) : align === "center" ? s.padStart(Math.floor((w[i]! + s.length) / 2)).padEnd(w[i]!) : s.padEnd(w[i]!)) : s);
  const sep = h.map((_, i) => { const n = pretty ? w[i]! : 3; return align === "right" ? "-".repeat(n - 1) + ":" : align === "center" ? ":" + "-".repeat(n - 2) + ":" : "-".repeat(n); });
  const line = (cells: string[]) => `| ${cells.map(pad).join(" | ")} |`;
  return [line(h), `| ${sep.join(" | ")} |`, ...r.map(line)].join("\n");
}
export function affixLines(text: string, prefix: string, suffix: string, skipEmpty: boolean, start: number): string {
  let n = start;
  return text.split(/\r?\n/).map((l) => { if (skipEmpty && !l.trim()) return l; const f = (s: string) => s.replace(/\{n\}/g, String(n)); const o = f(prefix) + l + f(suffix); n++; return o; }).join("\n");
}
export type Quote = "none" | "double" | "single" | "backtick";
export function linesToList(text: string, delim: string, quote: Quote, trim: boolean, dedupe: boolean, wrap: "none" | "[]" | "()" | "{}"): string {
  const q = quote === "double" ? '"' : quote === "single" ? "'" : quote === "backtick" ? "`" : "";
  let ls = text.split(/\r?\n/).map((l) => (trim ? l.trim() : l)).filter((l) => l !== "");
  if (dedupe) ls = [...new Set(ls)];
  // A ( ) list is for SQL, which doubles a single quote ('O''Brien'). Code escapes with a backslash.
  const sep = delim === "\\t" ? "\t" : delim === "\\n" ? "\n" : delim;
  const body = ls.map((l) => q + (q ? l.split(q).join(q === "'" && wrap === "()" ? "''" : "\\" + q) : l) + q).join(sep);
  return wrap === "none" ? body : wrap[0] + body + wrap[1];
}
export function listToLines(text: string, delim: string, trim: boolean): string {
  const d = delim === "\\t" ? "\t" : trim && delim.trim() ? delim.trim() : delim;
  const strip = (s: string) => s.replace(/^[\[({]\s*|\s*[\])}]$/g, "");
  return strip(text.trim()).split(d || ",").map((s) => { let x = trim ? s.trim() : s; x = x.replace(/^(["'`])(.*)\1$/s, (_, q: string, body: string) => (q === "'" ? body.replace(/''/g, "'") : body)); return x; }).filter((s) => s !== "").join("\n");
}
