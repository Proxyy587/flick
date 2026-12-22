import { ToolError, type OptionField, type ToolDefinition, type ToolOutput } from "@flick/core";
import { defineTool, getText, needText, optB, optN, optS } from "../util";
import { toHsl } from "../utilities";
import { qrAscii, qrEncode, qrSvg, vcardPayload, wifiPayload, type Ecl } from "./utilities-b-qr";
import { barcodeSvg, buildBarcode, type BarcodeKind } from "./utilities-b-barcode";

// ======================= date helpers =======================
const DAY = 86400000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number, w = 2) => String(Math.abs(n)).padStart(w, "0");

/** Strict YYYY-MM-DD (also / or .) to UTC midnight in ms. */
export function parseYmd(s: string): number {
  const m = s.trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (!m) throw new ToolError(`"${s.trim()}" is not a date. Use the form 2026-12-31.`);
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  const c = new Date(t);
  if (c.getUTCFullYear() !== y || c.getUTCMonth() !== mo - 1 || c.getUTCDate() !== d) throw new ToolError(`"${s.trim()}" is not a real calendar date.`);
  return t;
}
export const fmtYmd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekdayOf = (ms: number) => WEEKDAYS[new Date(ms).getUTCDay()]!;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const daysIn = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();

export function addMonths(ms: number, n: number): number {
  const d = new Date(ms), total = d.getUTCFullYear() * 12 + d.getUTCMonth() + n;
  const y = Math.floor(total / 12), m = ((total % 12) + 12) % 12;
  return Date.UTC(y, m, Math.min(d.getUTCDate(), daysIn(y, m)));
}

/** Parses a moment: unix seconds/ms digits, a date, or a date-time. No zone means your local time (date alone means UTC midnight). */
export function parseInstant(s: string): number {
  const t = s.trim();
  if (!t) throw new ToolError("Enter a date or time.");
  if (/^-?\d{9,}(\.\d+)?$/.test(t)) { const n = Number(t); return Math.abs(n) < 1e11 ? Math.round(n * 1000) : Math.round(n); }
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(t)) return parseYmd(t);
  // Date.parse rolls 30 February over into March and guesses a year for text like "room 5", so check both first.
  const ymd = t.match(/^\d{4}-\d{1,2}-\d{1,2}/);
  if (ymd) parseYmd(ymd[0]);
  const v = /\d{4}/.test(t) ? Date.parse(t) : NaN;
  if (Number.isNaN(v)) throw new ToolError(`"${t}" is not a date or time I understand. Try 2026-12-31 or 2026-12-31T18:30:00Z.`);
  return v;
}
/** Like parseInstant, but a date on its own means the start of that day where you are. */
const parseLocal = (s: string) => {
  if (!/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(s.trim())) return parseInstant(s);
  const d = new Date(parseYmd(s));
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime();
};
const nowOf = (o: Record<string, unknown>) => { const s = String(o.now ?? "").trim(); return s ? parseInstant(s) : Date.now(); };
const NOW_OPT: OptionField = { kind: "text", key: "now", label: "Treat this moment as 'now' (leave blank for the real time)", default: "", placeholder: "2026-12-05T10:00:00Z" };

// ---- time zones ----
const CITY_ZONES: Record<string, string> = {
  "new york": "America/New_York", "los angeles": "America/Los_Angeles", chicago: "America/Chicago", denver: "America/Denver", toronto: "America/Toronto",
  vancouver: "America/Vancouver", "mexico city": "America/Mexico_City", "sao paulo": "America/Sao_Paulo", "buenos aires": "America/Argentina/Buenos_Aires",
  london: "Europe/London", dublin: "Europe/Dublin", lisbon: "Europe/Lisbon", paris: "Europe/Paris", berlin: "Europe/Berlin", madrid: "Europe/Madrid", rome: "Europe/Rome",
  amsterdam: "Europe/Amsterdam", stockholm: "Europe/Stockholm", athens: "Europe/Athens", istanbul: "Europe/Istanbul", moscow: "Europe/Moscow", cairo: "Africa/Cairo",
  lagos: "Africa/Lagos", nairobi: "Africa/Nairobi", johannesburg: "Africa/Johannesburg", dubai: "Asia/Dubai", tehran: "Asia/Tehran", karachi: "Asia/Karachi",
  delhi: "Asia/Kolkata", mumbai: "Asia/Kolkata", kolkata: "Asia/Kolkata", dhaka: "Asia/Dhaka", bangkok: "Asia/Bangkok", jakarta: "Asia/Jakarta", singapore: "Asia/Singapore",
  "hong kong": "Asia/Hong_Kong", shanghai: "Asia/Shanghai", beijing: "Asia/Shanghai", taipei: "Asia/Taipei", seoul: "Asia/Seoul", tokyo: "Asia/Tokyo",
  sydney: "Australia/Sydney", melbourne: "Australia/Melbourne", auckland: "Pacific/Auckland", honolulu: "Pacific/Honolulu", anchorage: "America/Anchorage", utc: "UTC", gmt: "UTC",
};
export function resolveZone(name: string): string {
  const n = name.trim();
  if (!n) throw new ToolError("A time zone name is empty.");
  const city = CITY_ZONES[n.toLowerCase()];
  const z = city ?? n;
  try { new Intl.DateTimeFormat("en-US", { timeZone: z }); } catch { throw new ToolError(`"${n}" is not a known city or time zone. Use a name like Tokyo or Europe/Paris.`); }
  return z;
}
interface ZParts { y: number; mo: number; d: number; h: number; mi: number; s: number; wd: number }
const dtfCache = new Map<string, Intl.DateTimeFormat>();
export function zoneParts(ms: number, tz: string): ZParts {
  let f = dtfCache.get(tz);
  if (!f) { f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" }); dtfCache.set(tz, f); }
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday!);
  return { y: Number(p.year), mo: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, mi: Number(p.minute), s: Number(p.second), wd };
}
/** Offset of `tz` from UTC in minutes at this instant. */
export function tzOffsetMinutes(ms: number, tz: string): number {
  const base = ms - (((ms % 1000) + 1000) % 1000), p = zoneParts(base, tz);
  return Math.round((Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - base) / 60000);
}
export const offsetLabel = (min: number) => `${min < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(min) / 60))}:${pad(Math.abs(min) % 60)}`;
/** Converts a wall-clock time in `tz` to a UTC instant. */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const o1 = tzOffsetMinutes(guess, tz);
  let t = guess - o1 * 60000;
  const o2 = tzOffsetMinutes(t, tz);
  if (o2 !== o1) t = guess - o2 * 60000;
  return t;
}
export function fmtZoned(ms: number, tz: string): string {
  const p = zoneParts(ms, tz);
  return `${WEEKDAYS[p.wd]!.slice(0, 3)} ${p.y}-${pad(p.mo)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}:${pad(p.s)} (UTC${offsetLabel(tzOffsetMinutes(ms, tz))})`;
}
/** Reads a moment typed as wall-clock time in `fromTz`, or as an absolute time (with Z/offset or unix). */
export function parseInZone(s: string, fromTz: string): number {
  const t = s.trim();
  const m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    parseYmd(`${y}-${mo}-${d}`);
    const h = Number(m[4] ?? 0), mi = Number(m[5] ?? 0), sec = Number(m[6] ?? 0);
    if (h > 23 || mi > 59 || sec > 59) throw new ToolError("That time of day is not valid.");
    return zonedToUtc(y, mo, d, h, mi, sec, fromTz);
  }
  return parseInstant(t);
}

// ======================= time maths =======================
export function addToTime(time: string, deltaSeconds: number): { time24: string; time12: string; dayOffset: number } {
  const m = time.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) throw new ToolError("Enter a time like 14:30, 14:30:15 or 2:30 PM.");
  let h = Number(m[1]);
  const mi = Number(m[2]), s = Number(m[3] ?? 0), ap = m[4]?.toLowerCase();
  if (ap) { if (h < 1 || h > 12) throw new ToolError("With AM/PM the hour must be 1 to 12."); h = (h % 12) + (ap === "pm" ? 12 : 0); }
  if (h > 23 || mi > 59 || s > 59) throw new ToolError("That is not a valid time of day.");
  const total = h * 3600 + mi * 60 + s + deltaSeconds;
  const dayOffset = Math.floor(total / 86400), secs = ((total % 86400) + 86400) % 86400;
  const hh = Math.floor(secs / 3600), mm = Math.floor((secs % 3600) / 60), ss = secs % 60;
  return { time24: `${pad(hh)}:${pad(mm)}:${pad(ss)}`, time12: `${hh % 12 || 12}:${pad(mm)}:${pad(ss)} ${hh < 12 ? "AM" : "PM"}`, dayOffset };
}

export function dateDiff(aMs: number, bMs: number) {
  let a = aMs, b = bMs;
  const negative = b < a;
  if (negative) [a, b] = [b, a];
  const days = Math.round((b - a) / DAY);
  const da = new Date(a), db = new Date(b);
  let months = (db.getUTCFullYear() - da.getUTCFullYear()) * 12 + (db.getUTCMonth() - da.getUTCMonth());
  if (addMonths(a, months) > b) months--;
  const rest = Math.round((b - addMonths(a, months)) / DAY);
  return { days, weeks: Math.floor(days / 7), remDays: days % 7, years: Math.floor(months / 12), months: months % 12, restDays: rest, negative };
}

export type WeekendKind = "sat-sun" | "fri-sat" | "sun" | "none";
const WEEKEND_DAYS: Record<WeekendKind, number[]> = { "sat-sun": [0, 6], "fri-sat": [5, 6], sun: [0], none: [] };
export function parseHolidays(text: string): Set<number> {
  const set = new Set<number>();
  for (const part of text.split(/[\s,;]+/).filter(Boolean)) set.add(parseYmd(part));
  return set;
}
/** Counts working days from a to b. `inclusiveEnd` also counts b. */
export function countWorkingDays(a: number, b: number, inclusiveEnd: boolean, weekend: WeekendKind = "sat-sun", holidays: Set<number> = new Set()): number {
  const [lo, hi] = a <= b ? [a, b] : [b, a], we = WEEKEND_DAYS[weekend];
  let n = 0;
  for (let t = lo; inclusiveEnd ? t <= hi : t < hi; t += DAY) if (!we.includes(new Date(t).getUTCDay()) && !holidays.has(t)) n++;
  return n;
}
export function addWorkingDays(start: number, count: number, weekend: WeekendKind = "sat-sun", holidays: Set<number> = new Set()): number {
  const we = WEEKEND_DAYS[weekend], step = count < 0 ? -DAY : DAY;
  let left = Math.abs(count), t = start;
  while (left > 0) {
    t += step;
    if (!we.includes(new Date(t).getUTCDay()) && !holidays.has(t)) left--;
  }
  return t;
}

export function isoWeek(ms: number) {
  const dow = (new Date(ms).getUTCDay() + 6) % 7; // Monday = 0
  const thursday = ms - dow * DAY + 3 * DAY;
  const isoYear = new Date(thursday).getUTCFullYear();
  const week = Math.floor((thursday - Date.UTC(isoYear, 0, 1)) / DAY / 7) + 1;
  const monday = ms - dow * DAY;
  const year = new Date(ms).getUTCFullYear();
  return { isoYear, week, monday, sunday: monday + 6 * DAY, dayOfYear: Math.round((ms - Date.UTC(year, 0, 1)) / DAY) + 1, daysInYear: daysIn(year, 1) === 29 ? 366 : 365, isoWeekday: dow + 1 };
}

const UNIT_SECONDS: [string, number][] = [["year", 365 * 86400], ["month", 30 * 86400], ["week", 7 * 86400], ["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]];
export function relativeTime(targetMs: number, nowMs: number): string {
  const diff = Math.round((targetMs - nowMs) / 1000), abs = Math.abs(diff);
  if (abs < 1) return "just now";
  for (const [name, sec] of UNIT_SECONDS) {
    if (abs >= sec) { const n = Math.floor(abs / sec); return diff < 0 ? `${plural(n, name)} ago` : `in ${plural(n, name)}`; }
  }
  return "just now";
}
export function breakdown(totalSeconds: number) {
  const s = Math.floor(Math.abs(totalSeconds));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

// ---- durations ----
const UNIT_ALIASES: Record<string, number> = {
  w: 604800, wk: 604800, wks: 604800, week: 604800, weeks: 604800, d: 86400, day: 86400, days: 86400,
  h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, m: 60, min: 60, mins: 60, minute: 60, minutes: 60,
  s: 1, sec: 1, secs: 1, second: 1, seconds: 1, ms: 0.001,
};
export function parseDuration(token: string): number {
  const t = token.trim();
  if (!t) throw new ToolError("There is an empty duration in the sum.");
  if (/^P/i.test(t)) {
    const m = t.toUpperCase().match(/^P(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
    if (!m || t.length < 3 || /T$/i.test(t)) {
      if (/^P.*[YM]/i.test(t) && !/T/i.test(t)) throw new ToolError(`"${t}": years and months vary in length, so use days, hours, minutes or seconds instead.`);
      throw new ToolError(`"${t}" is not a valid ISO 8601 duration (example: PT1H30M).`);
    }
    return Number(m[1] ?? 0) * 604800 + Number(m[2] ?? 0) * 86400 + Number(m[3] ?? 0) * 3600 + Number(m[4] ?? 0) * 60 + Number(m[5] ?? 0);
  }
  const clock = t.match(/^(\d+):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/);
  if (clock) {
    if (Number(clock[2]) > 59 || Number(clock[3] ?? 0) >= 60) throw new ToolError(`"${t}": minutes and seconds must be under 60.`);
    return Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3] ?? 0);
  }
  const re = /(\d+(?:\.\d+)?)\s*([a-z]+)/gi;
  let total = 0, used = 0, m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const mult = UNIT_ALIASES[m[2]!.toLowerCase()];
    if (mult === undefined) throw new ToolError(`"${m[2]}" is not a time unit I know. Use d, h, m or s.`);
    total += Number(m[1]) * mult; used += m[0].length;
  }
  if (!used || t.replace(/\s+/g, "").length !== [...t.matchAll(re)].reduce((n, x) => n + x[0].replace(/\s+/g, "").length, 0)) throw new ToolError(`"${t}" is not a duration. Try 1h 30m, 2:20:00 or PT45M.`);
  return total;
}
export function evalDurations(expr: string): number {
  const parts = expr.trim().split(/\s*([+-])\s*(?=[\dP])/i);
  let total = 0, sign = 1, i = 0;
  if (parts[0] === "") i = 1;
  for (; i < parts.length; i++) {
    const p = parts[i]!;
    if (p === "+" || p === "-") { sign = p === "-" ? -1 : 1; continue; }
    total += sign * parseDuration(p); sign = 1;
  }
  return total;
}
export function fmtClock(sec: number): string {
  const neg = sec < 0, s = Math.round(Math.abs(sec) * 1000) / 1000, h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return `${neg ? "-" : ""}${h}:${pad(m)}:${r < 10 ? "0" : ""}${Number(r.toFixed(3))}`;
}
export function fmtIsoDuration(sec: number): string {
  const neg = sec < 0 ? "-" : "", s = Math.round(Math.abs(sec) * 1000) / 1000;
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), r = Number((s % 60).toFixed(3));
  const date = d ? `${d}D` : "", time = `${h ? `${h}H` : ""}${m ? `${m}M` : ""}${r ? `${r}S` : ""}`;
  if (!date && !time) return "PT0S";
  return `${neg}P${date}${time ? "T" + time : ""}`;
}
export function fmtHuman(sec: number): string {
  const s = Math.abs(sec), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), r = Number((s % 60).toFixed(3));
  const parts = [d && plural(d, "day"), h && plural(h, "hour"), m && plural(m, "minute"), r && plural(r, "second")].filter(Boolean) as string[];
  return (sec < 0 ? "-" : "") + (parts.join(" ") || "0 seconds");
}

// ---- formats ----
export function rfc2822(ms: number, tz: string): string {
  const p = zoneParts(ms, tz), off = tzOffsetMinutes(ms, tz);
  return `${WEEKDAYS[p.wd]!.slice(0, 3)}, ${pad(p.d)} ${MONTHS[p.mo - 1]} ${p.y} ${pad(p.h)}:${pad(p.mi)}:${pad(p.s)} ${off < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(off) / 60))}${pad(Math.abs(off) % 60)}`;
}
export function isoInZone(ms: number, tz: string): string {
  const p = zoneParts(ms, tz), off = tzOffsetMinutes(ms, tz);
  return `${pad(p.y, 4)}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}${off === 0 ? "Z" : offsetLabel(off)}`;
}

// ======================= randomness =======================
export type Rand32 = () => number;
export const cryptoRand32: Rand32 = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0]!;
/** Unbiased integer in [0, n). n up to 2^53. */
export function randomBelow(n: number, rand: Rand32 = cryptoRand32): number {
  if (!Number.isInteger(n) || n < 1 || n > 2 ** 53) throw new ToolError("That range is too large or empty.");
  if (n <= 2 ** 32) {
    const limit = Math.floor(2 ** 32 / n) * n;
    let v: number;
    do v = rand(); while (v >= limit);
    return v % n;
  }
  const limit = Math.floor(2 ** 53 / n) * n;
  let v: number;
  do v = (rand() >>> 11) * 2 ** 32 + rand(); while (v >= limit);
  return v % n;
}
export function shuffle<T>(items: T[], rand: Rand32 = cryptoRand32): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = randomBelow(i + 1, rand); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}
export function randomNumbers(opts: { min: number; max: number; count: number; unique: boolean; sorted: boolean; decimals: number }, rand: Rand32 = cryptoRand32): number[] {
  const { min, max, count, unique, sorted, decimals } = opts;
  if (!Number.isFinite(min) || !Number.isFinite(max)) throw new ToolError("Enter a smallest and a largest number.");
  if (min > max) throw new ToolError("The smallest number is bigger than the largest.");
  if (!Number.isInteger(count) || count < 1 || count > 10000) throw new ToolError("Ask for between 1 and 10,000 numbers.");
  let out: number[] = [];
  if (decimals === 0) {
    const lo = Math.ceil(min), hi = Math.floor(max);
    if (lo > hi) throw new ToolError("There is no whole number between those limits.");
    const range = hi - lo + 1;
    if (!Number.isSafeInteger(range) || !Number.isSafeInteger(lo) || !Number.isSafeInteger(hi)) throw new ToolError("Those numbers are too large.");
    if (unique) {
      if (count > range) throw new ToolError(`You cannot get ${count} different numbers from only ${range} possible values.`);
      if (range <= 1_000_000) {
        const pool = new Map<number, number>();
        for (let i = 0; i < count; i++) {
          const j = i + randomBelow(range - i, rand);
          const vj = pool.get(j) ?? j, vi = pool.get(i) ?? i;
          pool.set(j, vi); out.push(lo + vj);
        }
      } else {
        const seen = new Set<number>();
        while (out.length < count) { const v = lo + randomBelow(range, rand); if (!seen.has(v)) { seen.add(v); out.push(v); } }
      }
    } else for (let i = 0; i < count; i++) out.push(lo + randomBelow(range, rand));
  } else {
    const f = 10 ** decimals, seen = new Set<number>();
    let attempts = 0;
    while (out.length < count) {
      if (++attempts > count * 50 + 1000) throw new ToolError("Not enough different values in that range. Widen it or allow repeats.");
      const v = Math.round((min + (max - min) * (randomBelow(2 ** 53, rand) / 2 ** 53)) * f) / f;
      if (unique) { if (seen.has(v)) continue; seen.add(v); }
      out.push(Math.min(max, Math.max(min, v)));
    }
  }
  if (sorted) out = out.sort((a, b) => a - b);
  return out;
}
export function randomColors(count: number, format: "hex" | "rgb" | "hsl", rand: Rand32 = cryptoRand32): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const c = [randomBelow(256, rand), randomBelow(256, rand), randomBelow(256, rand)] as [number, number, number];
    if (format === "rgb") out.push(`rgb(${c.join(", ")})`);
    else if (format === "hsl") { const [h, s, l] = toHsl(c); out.push(`hsl(${h}, ${s}%, ${l}%)`); }
    else out.push("#" + c.map((x) => x.toString(16).padStart(2, "0")).join(""));
  }
  return out;
}

const ONSETS = ["b", "d", "f", "g", "h", "j", "k", "l", "m", "n", "p", "r", "s", "t", "v", "w", "z", "br", "ch", "cl", "dr", "fl", "gr", "pr", "sh", "st", "th", "tr"];
const VOWELS = ["a", "e", "i", "o", "u", "a", "e", "i", "o", "ai", "ea", "ia", "ou"];
const CODAS = ["", "", "", "n", "r", "l", "s", "m", "th", "nd", "rk", "x"];
const SUFFIXES = ["son", "ley", "man", "ford", "well", "ton", "wick", "field"];
const pickOf = <T>(a: T[], rand: Rand32) => a[randomBelow(a.length, rand)]!;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function syllables(n: number, rand: Rand32) {
  let s = "";
  for (let i = 0; i < n; i++) s += pickOf(ONSETS, rand) + pickOf(VOWELS, rand) + (i === n - 1 ? pickOf(CODAS, rand) : "");
  return s;
}
export type NameKind = "full" | "first" | "last" | "username";
export function randomName(kind: NameKind, rand: Rand32 = cryptoRand32): string {
  const first = () => cap(syllables(2 + randomBelow(2, rand), rand));
  const last = () => cap(syllables(1 + randomBelow(2, rand), rand) + (randomBelow(2, rand) ? pickOf(SUFFIXES, rand) : ""));
  if (kind === "first") return first();
  if (kind === "last") return last();
  if (kind === "full") return `${first()} ${last()}`;
  const base = syllables(2 + randomBelow(2, rand), rand), sep = pickOf(["", "_", "."], rand);
  return base + (randomBelow(2, rand) ? sep + syllables(1, rand) : "") + (randomBelow(3, rand) ? String(randomBelow(100, rand)) : "");
}

export interface DiceRoll { label: string; rolls: number[]; modifier: number; total: number }
export function rollDice(expr: string, rand: Rand32 = cryptoRand32): DiceRoll {
  const e = expr.trim().toLowerCase().replace(/\s+/g, "");
  const coin = e.match(/^(\d*)(?:coin|flip)s?$/);
  if (coin) {
    const n = Number(coin[1] || 1);
    if (n < 1 || n > 1000) throw new ToolError("Flip between 1 and 1000 coins.");
    const rolls = Array.from({ length: n }, () => randomBelow(2, rand));
    return { label: `${n === 1 ? "coin" : n + " coins"}`, rolls, modifier: 0, total: rolls.filter((r) => r === 1).length };
  }
  const m = e.match(/^(\d*)d(\d+)([+-]\d+)?$/);
  if (!m) throw new ToolError(`"${expr.trim()}" is not a dice roll. Try d20, 2d6+3 or coin.`);
  const n = Number(m[1] || 1), sides = Number(m[2]), mod = Number(m[3] ?? 0);
  if (n < 1 || n > 100) throw new ToolError("Roll between 1 and 100 dice at a time.");
  if (sides < 2 || sides > 1000) throw new ToolError("Dice need 2 to 1000 sides.");
  const rolls = Array.from({ length: n }, () => 1 + randomBelow(sides, rand));
  return { label: e, rolls, modifier: mod, total: rolls.reduce((a, b) => a + b, 0) + mod };
}
export function formatRoll(r: DiceRoll): string {
  if (r.label.includes("coin")) return `${r.label}: ${r.rolls.map((x) => (x ? "Heads" : "Tails")).join(", ")}${r.rolls.length > 1 ? `  (${r.total} heads, ${r.rolls.length - r.total} tails)` : ""}`;
  return `${r.label}: [${r.rolls.join(", ")}]${r.modifier ? ` ${r.modifier > 0 ? "+" : "-"} ${Math.abs(r.modifier)}` : ""} = ${r.total}`;
}

// ======================= tools =======================
const lines = (s: string) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const num = (o: Record<string, unknown>, k: string) => Number(o[k] ?? 0);
void num;

const timeCalculator = defineTool({
  id: "time-calculator", name: "Time Calculator", category: "utilities",
  description: "Add or subtract hours, minutes and seconds from a time of day.", keywords: ["time", "add", "subtract", "hours", "minutes", "clock"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "op", label: "Operation", default: "add", options: [{ value: "add", label: "Add" }, { value: "subtract", label: "Subtract" }] },
    { kind: "number", key: "hours", label: "Hours", default: 1, min: 0, step: 1 },
    { kind: "number", key: "minutes", label: "Minutes", default: 30, min: 0, step: 1 },
    { kind: "number", key: "seconds", label: "Seconds", default: 0, min: 0, step: 1 },
  ],
  async run(input, o) {
    const delta = (optN(o, "hours") * 3600 + optN(o, "minutes") * 60 + optN(o, "seconds")) * (optS(o, "op") === "subtract" ? -1 : 1);
    const r = addToTime(needText(input, "a start time like 14:30"), delta);
    const day = r.dayOffset === 0 ? "same day" : r.dayOffset > 0 ? `${plural(r.dayOffset, "day")} later` : `${plural(-r.dayOffset, "day")} earlier`;
    return { text: `${r.time24}  (${r.time12}), ${day}`, meta: { "Day change": r.dayOffset } };
  },
});

const dateDifference = defineTool({
  id: "date-difference", name: "Date Difference", category: "utilities",
  description: "Days, weeks, months and business days between two dates.", keywords: ["date", "difference", "days between", "weeks", "business days"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "boolean", key: "inclusive", label: "Count the last day too", default: false }],
  async run(input, o) {
    const ds = (needText(input, "two dates, one per line").match(/\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/g) ?? []);
    if (ds.length !== 2) throw new ToolError("Enter exactly two dates, for example 2026-01-01 and 2026-12-31.");
    const a = parseYmd(ds[0]!), b = parseYmd(ds[1]!), inc = optB(o, "inclusive");
    // "Count the last day too" must apply to every line, not only the headline number.
    const r = dateDiff(Math.min(a, b), Math.max(a, b) + (inc ? DAY : 0)), bd = countWorkingDays(a, b, inc), days = r.days;
    const ymd = [r.years && plural(r.years, "year"), r.months && plural(r.months, "month"), plural(r.restDays, "day")].filter(Boolean).join(", ");
    return { text: [`${plural(days, "day")}${b < a ? " (the second date is earlier)" : ""}`, `${plural(r.weeks, "week")} and ${plural(r.remDays, "day")}`, ymd, `${plural(bd, "business day")} (Monday to Friday)`].join("\n"), meta: { Days: days, "Business days": bd } };
  },
});

const timeZoneConverter = defineTool({
  id: "time-zone-converter", name: "Time Zone Converter", category: "utilities",
  description: "Show one moment in several time zones, using your system's zone data.", keywords: ["time zone", "timezone", "convert", "utc", "meeting", "world"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "text", key: "from", label: "The time you typed is in", default: "UTC", placeholder: "New York or America/New_York" },
    { kind: "textarea", key: "to", label: "Convert to (cities or zone names, comma or line separated)", default: "New York, London, Tokyo, Kolkata" },
  ],
  async run(input, o) {
    const from = resolveZone(optS(o, "from") || "UTC");
    const t = getText(input).trim();
    const ms = t ? parseInZone(t, from) : Date.now();
    const targets = optS(o, "to").split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    if (!targets.length) throw new ToolError("List at least one place to convert to.");
    const rows = [`${from}: ${fmtZoned(ms, from)}`, ...targets.map((z) => { const tz = resolveZone(z); return `${z.trim()} (${tz}): ${fmtZoned(ms, tz)}`; })];
    return { text: rows.join("\n"), meta: { "UTC": new Date(ms).toISOString() } };
  },
});

const worldClock = defineTool({
  id: "world-clock", name: "World Clock", category: "utilities",
  description: "The current time in the cities or time zones you list.", keywords: ["world clock", "time now", "cities", "time zone", "current time"],
  accepts: { text: true }, processing: "local",
  options: [NOW_OPT],
  async run(input, o) {
    const ms = nowOf(o);
    const places = getText(input).split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    const list = places.length ? places : ["New York", "London", "Paris", "Dubai", "Kolkata", "Tokyo", "Sydney"];
    return { text: list.map((p) => { const tz = resolveZone(p); return `${p.padEnd(18)} ${fmtZoned(ms, tz)}`; }).join("\n") };
  },
});

// ---- QR / barcode tools ----
const EC_OPTIONS = [{ value: "M", label: "Medium (15%)" }, { value: "L", label: "Low (7%)" }, { value: "Q", label: "Quartile (25%)" }, { value: "H", label: "High (30%)" }];
const qrOptions: OptionField[] = [
  { kind: "select", key: "ecl", label: "Error correction", default: "M", options: EC_OPTIONS },
  { kind: "select", key: "format", label: "Output", default: "svg", options: [{ value: "svg", label: "SVG image" }, { value: "text", label: "Text drawing" }] },
  { kind: "number", key: "border", label: "Blank border (modules)", default: 4, min: 0, max: 20, step: 1 },
  { kind: "number", key: "size", label: "Image size in pixels (0 = scalable)", default: 512, min: 0, max: 4000, step: 1 },
  { kind: "text", key: "fg", label: "Dark colour", default: "#000000" },
  { kind: "text", key: "bg", label: "Light colour", default: "#ffffff" },
];
function qrOutput(payload: string, o: Record<string, string | number | boolean>, name: string) {
  const bytes = new TextEncoder().encode(payload);
  if (optS(o, "fg").trim().toLowerCase() === optS(o, "bg").trim().toLowerCase()) throw new ToolError("The dark and light colours are the same, so nothing could scan it.");
  const border = Math.min(20, Math.max(0, Math.round(optN(o, "border")) || 0));
  const qr = qrEncode(bytes, optS(o, "ecl") as Ecl);
  const meta = { Version: qr.version, "Error correction": qr.ecl, Mask: qr.mask, Modules: `${qr.size} x ${qr.size}` };
  if (optS(o, "format") === "text") return { text: qrAscii(qr.modules, Math.min(border, 4)), meta };
  const svg = qrSvg(qr.modules, border, optS(o, "fg"), optS(o, "bg"), optN(o, "size"));
  return { text: svg, files: [{ name, mime: "image/svg+xml", bytes: new TextEncoder().encode(svg) }], meta };
}

const qrGenerator = defineTool({
  id: "qr-code-generator", name: "QR Code Generator", category: "utilities", alsoIn: ["business", "social"],
  description: "Make a QR code from a link or short text (up to about 270 characters), as an SVG image.", keywords: ["qr", "qr code", "barcode", "link", "url", "generate"],
  accepts: { text: true }, processing: "local", options: [...qrOptions],
  async run(input, o) { return qrOutput(needText(input, "the text or link to encode"), o, "qr-code.svg"); },
});
const wifiQr = defineTool({
  id: "wifi-qr-code", name: "Wi-Fi QR Code", category: "utilities", alsoIn: ["business"],
  description: "A QR code that lets phones join your Wi-Fi when scanned.", keywords: ["wifi", "wi-fi", "qr", "network", "password", "guest"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "text", key: "password", label: "Wi-Fi password", default: "" },
    { kind: "select", key: "security", label: "Security", default: "WPA", options: [{ value: "WPA", label: "WPA / WPA2 / WPA3" }, { value: "WEP", label: "WEP" }, { value: "nopass", label: "No password" }] },
    { kind: "boolean", key: "hidden", label: "Hidden network", default: false },
    ...qrOptions,
  ],
  async run(input, o) {
    const payload = wifiPayload(getText(input).trim(), optS(o, "password"), optS(o, "security") as "WPA" | "WEP" | "nopass", optB(o, "hidden"));
    return qrOutput(payload, o, "wifi-qr-code.svg");
  },
});
const contactQr = defineTool({
  id: "contact-qr-code", name: "Contact QR Code (vCard)", category: "utilities", alsoIn: ["business"],
  description: "A QR code that saves a contact card to a phone when scanned.", keywords: ["vcard", "contact", "qr", "business card", "address book"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "text", key: "phone", label: "Phone", default: "" },
    { kind: "text", key: "email", label: "Email", default: "" },
    { kind: "text", key: "org", label: "Company", default: "" },
    { kind: "text", key: "title", label: "Job title", default: "" },
    { kind: "text", key: "url", label: "Website", default: "" },
    { kind: "text", key: "address", label: "Address", default: "" },
    ...qrOptions.map((f) => (f.key === "ecl" ? { ...f, default: "L" } : f) as OptionField),
  ],
  async run(input, o) {
    const payload = vcardPayload({ name: getText(input), org: optS(o, "org"), title: optS(o, "title"), phone: optS(o, "phone"), email: optS(o, "email"), url: optS(o, "url"), address: optS(o, "address") });
    return qrOutput(payload, o, "contact-qr-code.svg");
  },
});

const barcodeOpts: OptionField[] = [
  { kind: "boolean", key: "text", label: "Show the number under the bars", default: true },
  { kind: "number", key: "height", label: "Bar height", default: 80, min: 20, max: 400, step: 1 },
  { kind: "number", key: "width", label: "Bar thickness (1 to 6)", default: 2, min: 1, max: 6, step: 1 },
];
function barcodeOut(kind: BarcodeKind, text: string, o: Record<string, string | number | boolean>, name: string) {
  const { bits, label } = buildBarcode(kind, text);
  const svg = barcodeSvg(bits, label, { height: Math.min(400, Math.max(20, optN(o, "height") || 80)), moduleWidth: Math.min(6, Math.max(1, optN(o, "width") || 2)), showText: optB(o, "text") });
  return { text: svg, files: [{ name, mime: "image/svg+xml", bytes: new TextEncoder().encode(svg) }], meta: { Encoded: label, Modules: bits.length } };
}
const barcodeGenerator = defineTool({
  id: "barcode-generator", name: "Barcode Generator", category: "utilities", alsoIn: ["business"],
  description: "Make Code 128, Code 39, EAN-13, EAN-8 or UPC-A barcodes as SVG.", keywords: ["barcode", "code 128", "code 39", "ean", "upc", "label", "product"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "select", key: "kind", label: "Barcode type", default: "code128", options: [{ value: "code128", label: "Code 128 (any text)" }, { value: "code39", label: "Code 39" }, { value: "ean13", label: "EAN-13" }, { value: "ean8", label: "EAN-8" }, { value: "upca", label: "UPC-A" }] }, ...barcodeOpts],
  async run(input, o) { const k = optS(o, "kind") as BarcodeKind; return barcodeOut(k, needText(input, "the text or number to encode"), o, `barcode-${k}.svg`); },
});
const ean13Tool = defineTool({
  id: "ean-13-barcode", name: "EAN-13 Barcode", category: "utilities", alsoIn: ["business"],
  description: "EAN-13 product barcode from 12 digits; the check digit is added for you.", keywords: ["ean", "ean-13", "ean13", "barcode", "check digit", "gtin"],
  accepts: { text: true }, processing: "local", options: [...barcodeOpts],
  async run(input, o) { return barcodeOut("ean13", needText(input, "12 digits"), o, "ean-13.svg"); },
});
const upcaTool = defineTool({
  id: "upc-a-barcode", name: "UPC-A Barcode", category: "utilities", alsoIn: ["business"],
  description: "UPC-A retail barcode from 11 digits; the check digit is added for you.", keywords: ["upc", "upc-a", "barcode", "retail", "check digit", "gtin"],
  accepts: { text: true }, processing: "local", options: [...barcodeOpts],
  async run(input, o) { return barcodeOut("upca", needText(input, "11 digits"), o, "upc-a.svg"); },
});

// ---- date tools ----
const weekNumber = defineTool({
  id: "week-number", name: "Week Number", category: "utilities",
  description: "ISO week number, day of year and the Monday-to-Sunday range for a date.", keywords: ["week number", "iso week", "day of year", "calendar", "week"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const ms = parseYmd(needText(input, "a date like 2026-12-05"));
    const w = isoWeek(ms);
    return { text: [`ISO week ${w.week} of ${w.isoYear}  (${w.isoYear}-W${pad(w.week)}-${w.isoWeekday})`, `Day ${w.dayOfYear} of ${w.daysInYear}`, `${weekdayOf(ms)}`, `Week runs ${fmtYmd(w.monday)} (Monday) to ${fmtYmd(w.sunday)} (Sunday)`].join("\n"), meta: { Week: w.week, "ISO year": w.isoYear } };
  },
});
const isoFormatter = defineTool({
  id: "iso-8601-formatter", name: "ISO 8601 Formatter", category: "utilities", alsoIn: ["developer"],
  description: "Write a date in ISO 8601, RFC 2822 and Unix time.", keywords: ["iso 8601", "rfc 2822", "unix", "timestamp", "date format", "rfc 3339"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "text", key: "tz", label: "Time zone for the output", default: "UTC", placeholder: "UTC or Europe/Paris" }],
  async run(input, o) {
    const ms = parseInstant(needText(input, "a date, time or Unix timestamp"));
    if (!Number.isFinite(new Date(ms).getTime())) throw new ToolError("That date is out of range.");
    const tz = resolveZone(optS(o, "tz") || "UTC");
    return { text: [`ISO 8601   ${isoInZone(ms, tz)}`, `UTC        ${new Date(ms).toISOString()}`, `RFC 2822   ${rfc2822(ms, tz)}`, `Unix (s)   ${Math.floor(ms / 1000)}`, `Unix (ms)  ${ms}`].join("\n") };
  },
});
const relativeTimeTool = defineTool({
  id: "relative-time", name: "Relative Time", category: "utilities",
  description: "Say how long ago or from now a date is, like '3 days ago'.", keywords: ["relative time", "ago", "time ago", "from now", "fuzzy"],
  accepts: { text: true }, processing: "local", options: [NOW_OPT],
  async run(input, o) {
    const ls = lines(needText(input, "a date or time, one per line")), now = nowOf(o);
    const out = ls.map((l) => { const r = relativeTime(parseLocal(l), now); return ls.length === 1 ? r : `${l}: ${r}`; });
    return { text: out.join("\n") };
  },
});
const countdown = defineTool({
  id: "countdown", name: "Countdown", category: "utilities",
  description: "How much time is left until a date (a snapshot, not a live timer).", keywords: ["countdown", "days until", "time left", "deadline", "remaining"],
  accepts: { text: true }, processing: "local", options: [NOW_OPT],
  async run(input, o) {
    const target = parseLocal(needText(input, "a target date like 2026-12-31 or 2026-12-31T18:00:00Z")), now = nowOf(o);
    const diff = Math.round((target - now) / 1000), b = breakdown(diff);
    const parts = `${plural(b.d, "day")} ${plural(b.h, "hour")} ${plural(b.m, "minute")} ${plural(b.s, "second")}`;
    return { text: diff >= 0 ? `${parts} remaining\n${diff.toLocaleString("en-US")} seconds in total` : `That moment passed ${parts} ago`, meta: { "Total seconds": diff } };
  },
});
const durationCalculator = defineTool({
  id: "duration-calculator", name: "Duration Calculator", category: "utilities",
  description: "Add and subtract durations like 1h 30m, 2:20:00 or PT45M.", keywords: ["duration", "add durations", "hours minutes", "iso 8601 duration", "sum time"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const exprs = lines(needText(input, "a sum like 1h 30m + 2:20:00"));
    const out = exprs.map((e) => {
      const s = evalDurations(e);
      return [exprs.length > 1 ? `${e}` : "", `Total      ${fmtClock(s)}`, `Readable   ${fmtHuman(s)}`, `ISO 8601   ${fmtIsoDuration(s)}`, `Seconds    ${Number(s.toFixed(3))}`, `Hours      ${Number((s / 3600).toFixed(4))}`].filter(Boolean).join("\n");
    });
    return { text: out.join("\n\n") };
  },
});
const weekendOpt: OptionField = { kind: "select", key: "weekend", label: "Days off each week", default: "sat-sun", options: [{ value: "sat-sun", label: "Saturday and Sunday" }, { value: "fri-sat", label: "Friday and Saturday" }, { value: "sun", label: "Sunday only" }, { value: "none", label: "None" }] };
const workingDays = defineTool({
  id: "working-days-calculator", name: "Working Days Calculator", category: "utilities", alsoIn: ["business"],
  description: "Count working days between dates, or add them, skipping weekends and holidays.", keywords: ["working days", "business days", "workdays", "holidays", "deadline"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "mode", label: "What to do", default: "count", options: [{ value: "count", label: "Count between two dates" }, { value: "add", label: "Add working days to a date" }] },
    { kind: "number", key: "days", label: "Working days to add (negative goes back)", default: 10, step: 1 },
    weekendOpt,
    { kind: "textarea", key: "holidays", label: "Holidays to skip (dates like 2026-12-25, any separator)", default: "" },
    { kind: "boolean", key: "inclusive", label: "Count the last day too", default: true },
  ],
  async run(input, o): Promise<ToolOutput> {
    const hol = parseHolidays(optS(o, "holidays")), we = optS(o, "weekend") as WeekendKind;
    const ds = needText(input, "a date").match(/\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/g) ?? [];
    if (optS(o, "mode") === "add") {
      if (ds.length !== 1) throw new ToolError("Enter one start date.");
      const n = Math.trunc(optN(o, "days"));
      if (Math.abs(n) > 100000) throw new ToolError("That is too many days.");
      const end = addWorkingDays(parseYmd(ds[0]!), n, we, hol);
      return { text: `${fmtYmd(end)} (${weekdayOf(end)})`, meta: { Date: fmtYmd(end) } };
    }
    if (ds.length !== 2) throw new ToolError("Enter two dates, for example 2026-12-01 and 2026-12-31.");
    const a = parseYmd(ds[0]!), b = parseYmd(ds[1]!), n = countWorkingDays(a, b, optB(o, "inclusive"), we, hol);
    return { text: `${plural(n, "working day")}`, meta: { "Working days": n, "Calendar days": Math.abs(Math.round((b - a) / DAY)) + (optB(o, "inclusive") ? 1 : 0) } };
  },
});
const addSubtractDays = defineTool({
  id: "add-subtract-days", name: "Add / Subtract Days", category: "utilities",
  description: "Add or subtract days, weeks, months or years from a date.", keywords: ["add days", "subtract days", "date calculator", "days from now", "date math"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "op", label: "Operation", default: "add", options: [{ value: "add", label: "Add" }, { value: "subtract", label: "Subtract" }] },
    { kind: "number", key: "amount", label: "Amount", default: 30, min: 0, step: 1 },
    { kind: "select", key: "unit", label: "Unit", default: "days", options: [{ value: "days", label: "Days" }, { value: "weeks", label: "Weeks" }, { value: "months", label: "Months" }, { value: "years", label: "Years" }] },
  ],
  async run(input, o) {
    const start = parseYmd(needText(input, "a start date like 2026-12-05"));
    const amt = Math.trunc(optN(o, "amount")) * (optS(o, "op") === "subtract" ? -1 : 1), unit = optS(o, "unit");
    const end = unit === "days" ? start + amt * DAY : unit === "weeks" ? start + amt * 7 * DAY : addMonths(start, unit === "years" ? amt * 12 : amt);
    const endYear = new Date(end).getUTCFullYear();
    if (Number.isNaN(endYear) || endYear < 0 || endYear > 9999) throw new ToolError("That lands outside the supported years.");
    return { text: `${fmtYmd(end)} (${weekdayOf(end)})`, meta: { Date: fmtYmd(end) } };
  },
});

// ---- random tools ----
const randomNumberTool = defineTool({
  id: "random-number-generator", name: "Random Number Generator", category: "utilities",
  description: "Secure random numbers in a range: unique, sorted, whole or decimal.", keywords: ["random", "number", "lottery", "draw", "crypto", "rng"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "number", key: "min", label: "Smallest", default: 1 },
    { kind: "number", key: "max", label: "Largest", default: 100 },
    { kind: "number", key: "count", label: "How many", default: 1, min: 1, max: 10000, step: 1 },
    { kind: "number", key: "decimals", label: "Decimal places (0 for whole numbers)", default: 0, min: 0, max: 10, step: 1 },
    { kind: "boolean", key: "unique", label: "No repeats", default: false },
    { kind: "boolean", key: "sorted", label: "Sort smallest to largest", default: false },
  ],
  async run(_input, o) {
    const nums = randomNumbers({ min: optN(o, "min"), max: optN(o, "max"), count: optN(o, "count"), unique: optB(o, "unique"), sorted: optB(o, "sorted"), decimals: Math.min(10, Math.max(0, Math.trunc(optN(o, "decimals")) || 0)) });
    return { text: nums.join("\n"), meta: { Count: nums.length } };
  },
});
const randomColorTool = defineTool({
  id: "random-color-generator", name: "Random Color Generator", category: "utilities", alsoIn: ["design"],
  description: "Random colours as HEX, RGB or HSL.", keywords: ["random color", "random colour", "hex", "rgb", "hsl", "palette"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "number", key: "count", label: "How many", default: 5, min: 1, max: 500, step: 1 },
    { kind: "select", key: "format", label: "Format", default: "hex", options: [{ value: "hex", label: "HEX" }, { value: "rgb", label: "RGB" }, { value: "hsl", label: "HSL" }] },
  ],
  async run(_input, o) {
    const n = Math.trunc(optN(o, "count"));
    if (n < 1 || n > 500) throw new ToolError("Ask for between 1 and 500 colours.");
    return { text: randomColors(n, optS(o, "format") as "hex" | "rgb" | "hsl").join("\n") };
  },
});
const randomNameTool = defineTool({
  id: "random-name-generator", name: "Random Name Generator", category: "utilities", alsoIn: ["text"],
  description: "Made-up names and usernames for characters, tests or placeholders.", keywords: ["random name", "username", "character name", "fake name", "placeholder"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "kind", label: "Kind", default: "full", options: [{ value: "full", label: "Full name" }, { value: "first", label: "First name" }, { value: "last", label: "Surname" }, { value: "username", label: "Username" }] },
    { kind: "number", key: "count", label: "How many", default: 10, min: 1, max: 200, step: 1 },
  ],
  async run(_input, o) {
    const n = Math.trunc(optN(o, "count"));
    if (n < 1 || n > 200) throw new ToolError("Ask for between 1 and 200 names.");
    return { text: Array.from({ length: n }, () => randomName(optS(o, "kind") as NameKind)).join("\n") };
  },
});
const randomPicker = defineTool({
  id: "random-picker", name: "Random Picker", category: "utilities",
  description: "Pick random winners from a list, or shuffle it into a random order.", keywords: ["random picker", "raffle", "giveaway", "shuffle", "winner", "draw"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "mode", label: "What to do", default: "pick", options: [{ value: "pick", label: "Pick winners" }, { value: "shuffle", label: "Shuffle the whole list" }] },
    { kind: "number", key: "count", label: "Number of winners", default: 1, min: 1, max: 10000, step: 1 },
  ],
  async run(input, o) {
    const items = lines(needText(input, "your list, one entry per line"));
    const mixed = shuffle(items);
    if (optS(o, "mode") === "shuffle") return { text: mixed.map((x, i) => `${i + 1}. ${x}`).join("\n"), meta: { Entries: items.length } };
    const n = Math.trunc(optN(o, "count"));
    if (n < 1) throw new ToolError("Pick at least one winner.");
    if (n > items.length) throw new ToolError(`You asked for ${n} winners but the list has only ${items.length} entries.`);
    return { text: mixed.slice(0, n).map((x, i) => (n > 1 ? `${i + 1}. ${x}` : x)).join("\n"), meta: { Entries: items.length } };
  },
});
const diceRoller = defineTool({
  id: "dice-roller-coin-flip", name: "Dice Roller & Coin Flip", category: "utilities",
  description: "Roll d4 to d100 dice with modifiers, or flip coins, with secure randomness.", keywords: ["dice", "roll", "d20", "coin flip", "d6", "tabletop", "rpg"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "text", key: "dice", label: "What to roll (used if the box above is empty)", default: "2d6", placeholder: "d20, 3d8+2, coin" }],
  async run(input, o) {
    const src = getText(input).trim() || optS(o, "dice");
    const parts = src.split(/[,\n;]+/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) throw new ToolError("Say what to roll, like d20 or 2d6+3.");
    if (parts.length > 50) throw new ToolError("Roll at most 50 different things at once.");
    const rolls = parts.map((p) => rollDice(p));
    return { text: rolls.map(formatRoll).join("\n"), meta: parts.length === 1 ? { Total: rolls[0]!.total } : undefined };
  },
});

export const utilitiesBTools: ToolDefinition[] = [
  timeCalculator, dateDifference, timeZoneConverter, worldClock, qrGenerator, wifiQr, contactQr, barcodeGenerator, ean13Tool, upcaTool,
  weekNumber, isoFormatter, relativeTimeTool, countdown, durationCalculator, workingDays, addSubtractDays,
  randomNumberTool, randomColorTool, randomNameTool, randomPicker, diceRoller,
];
