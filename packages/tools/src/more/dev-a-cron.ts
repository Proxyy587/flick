import { ToolError } from "@flick/core";
import { defineTool, needText, optB, optN } from "../util";

export interface CronSpec {
  sec: number[]; min: number[]; hour: number[]; dom: number[]; mon: number[]; dow: number[];
  domStar: boolean; dowStar: boolean; fields: string[]; hasSeconds: boolean;
}
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MACROS: Record<string, string> = {
  "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *", "@monthly": "0 0 1 * *", "@weekly": "0 0 * * 0", "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@hourly": "0 * * * *",
};

function parseField(f: string, lo: number, hi: number, names: string[] | null, label: string): number[] {
  const set = new Set<number>();
  const val = (s: string) => {
    let v: number;
    if (/^\d+$/.test(s)) v = Number(s);
    else if (names && names.indexOf(s.toUpperCase()) >= 0) v = names.indexOf(s.toUpperCase()) + (label === "month" ? 1 : 0);
    else throw new ToolError(`"${s}" is not a valid ${label}.`);
    return v;
  };
  for (const part of f.split(",")) {
    if (!part) throw new ToolError(`The ${label} field has an empty item.`);
    const [range, stepStr, extra] = part.split("/");
    if (extra !== undefined) throw new ToolError(`The ${label} field "${part}" has two steps.`);
    let step = 1;
    if (stepStr !== undefined) { if (!/^\d+$/.test(stepStr) || Number(stepStr) < 1) throw new ToolError(`The step in the ${label} field "${part}" must be a positive number.`); step = Number(stepStr); }
    let a: number, b: number;
    const max = label === "weekday" ? 6 : hi; // 7 is another name for Sunday, not an extra day
    if (range === "*" || range === "?") { a = lo; b = max; }
    else if (range!.includes("-")) { const [x, y] = range!.split("-"); a = val(x!); b = val(y!); }
    else { a = val(range!); b = stepStr !== undefined ? Math.max(a, max) : a; }
    if (label === "weekday" && b === 0 && a > 0) b = 7; // FRI-SUN
    if (a < lo || b > hi || a > b) throw new ToolError(`The ${label} field "${part}" is out of range (${lo}-${hi}).`);
    for (let v = a; v <= b; v += step) set.add(label === "weekday" && v === 7 ? 0 : v);
  }
  return [...set].sort((x, y) => x - y);
}

export function parseCron(expr: string): CronSpec {
  let s = expr.trim().replace(/\s+/g, " ");
  if (s.startsWith("@")) { const m = MACROS[s.toLowerCase()]; if (!m) throw new ToolError(`Unknown shortcut ${s}. Try @daily, @hourly, @weekly, @monthly or @yearly.`); s = m; }
  const f = s.split(" ");
  if (f.length !== 5 && f.length !== 6) throw new ToolError(`A cron expression has 5 parts (minute hour day month weekday), or 6 with seconds first. You gave ${f.length}.`);
  const hasSeconds = f.length === 6;
  const [sf, mf, hf, df, monf, wf] = hasSeconds ? f : ["0", ...f];
  return {
    sec: parseField(sf!, 0, 59, null, "second"), min: parseField(mf!, 0, 59, null, "minute"), hour: parseField(hf!, 0, 23, null, "hour"),
    dom: parseField(df!, 1, 31, null, "day of month"), mon: parseField(monf!, 1, 12, MONTHS, "month"), dow: parseField(wf!, 0, 7, DAYS, "weekday"),
    domStar: /^[*?]/.test(df!), dowStar: /^[*?]/.test(wf!), fields: f, hasSeconds,
  };
}

/** Next `count` run times strictly after `from`. UTC or local clock. */
export function nextRuns(spec: CronSpec, from: Date, count: number, utc: boolean): Date[] {
  const out: Date[] = [];
  const get = (d: Date) => utc ? { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() } : { y: d.getFullYear(), m: d.getMonth(), d: d.getDate() };
  const make = (y: number, mo: number, d: number, h: number, mi: number, s: number) => utc ? new Date(Date.UTC(y, mo, d, h, mi, s)) : new Date(y, mo, d, h, mi, s);
  const start = get(from);
  for (let day = 0; day < 366 * 9 && out.length < count; day++) {
    const dt = make(start.y, start.m, start.d + day, 12, 0, 0);
    const { y, m, d } = get(dt);
    if (!spec.mon.includes(m + 1)) continue;
    const dowMatch = spec.dow.includes(utc ? dt.getUTCDay() : dt.getDay()), domMatch = spec.dom.includes(d);
    // Standard cron: if either day field starts with * both must match, otherwise either one.
    const dayOk = spec.domStar || spec.dowStar ? domMatch && dowMatch : domMatch || dowMatch;
    if (!dayOk) continue;
    for (const h of spec.hour) for (const mi of spec.min) for (const s of spec.sec) {
      const t = make(y, m, d, h, mi, s);
      if (t.getTime() > from.getTime() && (utc ? t.getUTCHours() : t.getHours()) === h) { out.push(t); if (out.length >= count) return out; }
    }
  }
  return out;
}

const p2 = (n: number) => String(n).padStart(2, "0");
function listWords(vals: number[], fmt: (n: number) => string): string {
  const items = vals.map(fmt);
  if (items.length <= 2) return items.join(" and ");
  return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}
function describeField(raw: string, vals: number[], lo: number, hi: number, unit: string, fmt: (n: number) => string): string | null {
  if (raw === "*" || raw === "?") return null;
  const step = /^(\*|\d+-\d+)\/(\d+)$/.exec(raw);
  if (step) return step[1] === "*" ? `every ${step[2] === "1" ? "" : step[2] + " "}${unit}${step[2] === "1" ? "" : "s"}` : `every ${step[2]} ${unit}s from ${fmt(vals[0]!)} through ${fmt(vals[vals.length - 1]!)}`;
  const contiguous = vals.length > 2 && vals.every((v, i) => i === 0 || v === vals[i - 1]! + 1);
  if (contiguous) return `${fmt(vals[0]!)} through ${fmt(vals[vals.length - 1]!)}`;
  void lo; void hi;
  return listWords(vals, fmt);
}

export function explainCron(spec: CronSpec): string {
  const [sf, mf, hf, df, monf, wf] = spec.hasSeconds ? spec.fields : ["0", ...spec.fields];
  const parts: string[] = [];
  let time: string;
  const timesList = spec.hour.length * spec.min.length <= 6 && !/[/]/.test(`${mf}${hf}`) && hf !== "*" && mf !== "*";
  if (timesList) time = "At " + spec.hour.flatMap((h) => spec.min.map((m) => `${p2(h)}:${p2(m)}`)).join(", ").replace(/, ([^,]*)$/, spec.hour.length * spec.min.length > 1 ? " and $1" : ", $1");
  else {
    const mm = describeField(mf!, spec.min, 0, 59, "minute", String);
    const hh = describeField(hf!, spec.hour, 0, 23, "hour", (h) => `${p2(h)}:00`);
    if (mf === "*") time = "Every minute";
    else if (mm && mm.startsWith("every")) time = mm[0]!.toUpperCase() + mm.slice(1);
    else time = `At minute ${mm}`;
    if (hh) time += hf!.includes("/") || hf!.includes("-") || hf!.includes(",") ? `, ${hf!.includes("/") ? hh : "during hours " + hh}` : `, during hour ${p2(spec.hour[0]!)}:00`;
    else if (mf !== "*" && !mm?.startsWith("every")) time += " of every hour";
  }
  if (spec.hasSeconds && sf !== "0") {
    const ss = describeField(sf!, spec.sec, 0, 59, "second", String) ?? "every second";
    time = (ss.startsWith("every") ? "E" + ss.slice(1) : `At second ${ss}`) + ", " + time.charAt(0).toLowerCase() + time.slice(1);
  }
  parts.push(time);
  const dom = describeField(df!, spec.dom, 1, 31, "day", String);
  const dow = describeField(wf!, spec.dow, 0, 6, "day", (n) => ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][n]!);
  const mon = describeField(monf!, spec.mon, 1, 12, "month", (n) => ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][n - 1]!);
  const domText = dom ? (dom.startsWith("every") ? dom : `on day${spec.dom.length > 1 ? "s" : ""} ${dom} of the month`) : "";
  const dowText = dow ? (dow.startsWith("every") ? dow : `on ${dow}`) : "";
  if (domText && dowText) parts.push(spec.domStar || spec.dowStar ? `${domText}, but only if that is also ${dowText.replace(/^on /, "a ")}` : `${domText} or ${dowText}`); else if (domText || dowText) parts.push(domText || dowText);
  if (mon) parts.push(`in ${mon}`);
  return parts.join(", ").replace(", and", " and");
}

export const cronHelper = defineTool({
  id: "cron-expression-helper", name: "Cron Expression Helper", category: "developer",
  description: "Explain a cron schedule in plain English and list its next run times.",
  keywords: ["cron", "crontab", "schedule", "explain", "next run", "cron expression"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "number", key: "count", label: "How many upcoming runs to list", default: 5, min: 1, max: 50 },
    { kind: "boolean", key: "utc", label: "Show times in UTC (otherwise your local time)", default: false },
  ],
  async run(input, o) {
    const expr = needText(input, "a cron expression like */15 9-17 * * 1-5");
    const spec = parseCron(expr), utc = optB(o, "utc");
    const count = Math.max(1, Math.min(50, Math.floor(optN(o, "count")) || 5));
    const runs = nextRuns(spec, new Date(), count, utc);
    const fmt = (d: Date) => (utc ? d.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC") : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}${spec.hasSeconds ? ":" + p2(d.getSeconds()) : ""}`);
    const text = `${explainCron(spec)}\n\nNext ${runs.length} run${runs.length === 1 ? "" : "s"}:\n${runs.map(fmt).join("\n") || "(none within the next 9 years)"}`;
    return { text, meta: { fields: spec.fields.length } };
  },
});
