import { ToolError, type Category, type OptionField, type Options, type ToolDefinition, type ToolInput, type ResultView, type ToolOutput } from "@flick/core";
import { defineTool, getText, needText, optB, optN, optS } from "../util";
import {
  CURRENCIES, MAX_WORD_DIGITS, ageBetween, amortise, amountInWords, clock, evaluateLines, fixed, fmt, fracDecimal, fracMixed, fracOp, fracStr,
  factorize, fromRoman, gcdBig, gcdN, isPrimeBig, isoDate, money, nextPrime, numberToWords, parseCents, parseClock, parseDate, parseFrac, prevPrime,
  PRIME_EXACT_LIMIT, r2, riegel, scheduleRows, scheduleTable, table, toRoman, type Angle,
} from "./utilities-a-math";

/* ---------- small builders ---------- */
const N = (key: string, label: string, def: number, min?: number, max?: number, step?: number): OptionField => ({ kind: "number", key, label, default: def, min, max, step });
const SEL = (key: string, label: string, def: string, opts: [string, string][]): OptionField => ({ kind: "select", key, label, default: def, options: opts.map(([value, label]) => ({ value, label })) });
const TXT = (key: string, label: string, def: string, placeholder?: string): OptionField => ({ kind: "text", key, label, default: def, placeholder });
const BOOL = (key: string, label: string, def: boolean): OptionField => ({ kind: "boolean", key, label, default: def });

const num = (o: Options, k: string, label: string): number => {
  const raw = o[k];
  const v = typeof raw === "number" ? raw : Number(String(raw ?? "").replace(/,/g, "").trim());
  if (raw === "" || raw === undefined || !Number.isFinite(v)) throw new ToolError(`${label} must be a number.`);
  return v;
};
const pos = (o: Options, k: string, label: string) => { const v = num(o, k, label); if (!(v > 0)) throw new ToolError(`${label} must be above zero.`); return v; };
const nonneg = (o: Options, k: string, label: string) => { const v = num(o, k, label); if (v < 0) throw new ToolError(`${label} cannot be negative.`); return v; };
const whole = (o: Options, k: string, label: string) => { const v = Math.round(num(o, k, label)); if (v < 1) throw new ToolError(`${label} must be at least 1.`); return v; };
const kv = (rows: [string, string][]): string => { const w = Math.max(...rows.map((r) => r[0].length)); return rows.map(([a, b]) => `${a.padEnd(w)}  ${b}`).join("\n"); };

type Run = (o: Options, input: ToolInput) => string | ToolOutput;
function mk(id: string, name: string, description: string, keywords: string[], options: OptionField[], fn: Run, extra: { accepts?: ToolDefinition["accepts"]; alsoIn?: Category[] } = {}): ToolDefinition {
  return defineTool({
    id, name, description, category: "utilities", alsoIn: extra.alsoIn, keywords, accepts: extra.accepts ?? {}, options, processing: "local",
    async run(input, o) { const r = fn(o, input); return typeof r === "string" ? { text: r } : r; },
  });
}

/* ---------- scientific calculators ---------- */
export function calcText(text: string, angle: Angle, precision: number, history: boolean): string {
  const lines = evaluateLines(text, angle);
  if (!lines.length) throw new ToolError("Type a calculation first.");
  const show = (v: number) => (Number.isInteger(v) && Math.abs(v) < 1e21 ? String(v) : fmt(v, precision));
  if (lines.length === 1) {
    const l = lines[0]!;
    if (l.error) throw new ToolError(l.error);
    return history ? `${l.src} = ${show(l.value!)}` : show(l.value!);
  }
  return lines.map((l, i) => (l.error ? `${i + 1}: ${l.src}  ->  error: ${l.error}` : history ? `${i + 1}: ${l.src} = ${show(l.value!)}` : show(l.value!))).join("\n");
}
const SCI_HELP = "sin cos tan asin acos atan sqrt cbrt root ln log log2 exp abs floor ceil round pow mod min max ncr npr fact, n!, ^, pi e";
const sciCalcPro = defineTool({
  id: "scientific-calculator-pro", name: "Scientific Calculator Pro",
  description: "Trig, logs, powers, roots, factorials, nCr/nPr and variables; one calculation per line.",
  category: "utilities", keywords: ["calculator", "scientific", "trigonometry", "logarithm", "factorial", "expression", "math"],
  accepts: { text: true }, processing: "local",
  options: [
    SEL("angle", "Angles are in", "deg", [["deg", "Degrees"], ["rad", "Radians"]]),
    N("precision", "Significant digits", 12, 4, 15, 1),
    BOOL("history", "Show each calculation with its answer", true),
  ],
  async run(input, o) {
    return { text: calcText(needText(input, "a calculation"), optS(o, "angle") as Angle, Math.round(optN(o, "precision")) || 12, optB(o, "history")), meta: { functions: SCI_HELP } };
  },
});
const sciCalc = defineTool({
  id: "scientific-calculator", name: "Scientific Calculator",
  description: "Type a calculation with trig, logs, powers, roots and factorials. Never uses eval.",
  category: "utilities", keywords: ["calculator", "scientific", "calc", "math", "sin", "cos", "sqrt"],
  accepts: { text: true }, processing: "local",
  options: [SEL("angle", "Angles are in", "deg", [["deg", "Degrees"], ["rad", "Radians"]])],
  async run(input, o) { return { text: calcText(needText(input, "a calculation"), optS(o, "angle") as Angle, 12, false) }; },
});

/* ---------- unit converters ---------- */
interface Unit { k: string; s: string; n: string; f: number }
const U = (k: string, s: string, n: string, f: number): Unit => ({ k, s, n, f });
export function convert(v: number, from: Unit, to: Unit): number { return (v * from.f) / to.f; }
const parseValues = (text: string): number[] => {
  const vals = text.split(/[\r\n;]+/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const n = Number(l.replace(/,/g, "").replace(/_/g, ""));
    if (!Number.isFinite(n)) throw new ToolError(`"${l}" is not a number.`);
    return n;
  });
  if (!vals.length) throw new ToolError("Add a number to convert.");
  return vals;
};
function converter(id: string, name: string, description: string, keywords: string[], units: Unit[], from: string, to: string, alsoIn?: Category[]): ToolDefinition {
  const by = new Map(units.map((u) => [u.k, u]));
  const choices: [string, string][] = units.map((u) => [u.k, `${u.n} (${u.s})`]);
  return defineTool({
    id, name, description, category: "utilities", alsoIn, keywords, accepts: { text: true }, processing: "local",
    options: [SEL("from", "Convert from", from, choices), SEL("to", "Convert to", to, [...choices, ["all", "Show every unit"]])],
    async run(input, o) {
      const vals = parseValues(needText(input, "a number"));
      const f = by.get(optS(o, "from")), tk = optS(o, "to");
      if (!f) throw new ToolError("Pick the unit to convert from.");
      const out: string[] = [];
      for (const v of vals) {
        if (tk === "all") {
          out.push(`${fmt(v)} ${f.s}`);
          for (const u of units) if (u !== f) out.push(`  = ${fmt(convert(v, f, u))} ${u.s}`);
        } else {
          const t = by.get(tk);
          if (!t) throw new ToolError("Pick the unit to convert to.");
          out.push(`${fmt(v)} ${f.s} = ${fmt(convert(v, f, t))} ${t.s}`);
        }
      }
      return { text: out.join("\n") };
    },
  });
}
export const LENGTH_UNITS = [U("m", "m", "Metres", 1), U("km", "km", "Kilometres", 1000), U("cm", "cm", "Centimetres", 0.01), U("mm", "mm", "Millimetres", 0.001), U("um", "µm", "Micrometres", 1e-6), U("nm", "nm", "Nanometres", 1e-9), U("mi", "mi", "Miles", 1609.344), U("yd", "yd", "Yards", 0.9144), U("ft", "ft", "Feet", 0.3048), U("in", "in", "Inches", 0.0254), U("nmi", "nmi", "Nautical miles", 1852)];
export const WEIGHT_UNITS = [U("kg", "kg", "Kilograms", 1), U("g", "g", "Grams", 0.001), U("mg", "mg", "Milligrams", 1e-6), U("ug", "µg", "Micrograms", 1e-9), U("t", "t", "Metric tonnes", 1000), U("lb", "lb", "Pounds", 0.45359237), U("oz", "oz", "Ounces", 0.028349523125), U("st", "st", "Stone", 6.35029318), U("ton", "US ton", "US short tons", 907.18474), U("lton", "UK ton", "UK long tons", 1016.0469088), U("ct", "ct", "Carats", 0.0002)];
export const SPEED_UNITS = [U("ms", "m/s", "Metres per second", 1), U("kmh", "km/h", "Kilometres per hour", 1 / 3.6), U("mph", "mph", "Miles per hour", 0.44704), U("kn", "kn", "Knots", 1852 / 3600), U("fts", "ft/s", "Feet per second", 0.3048), U("mach", "Mach", "Mach (at sea level)", 340.29), U("c", "c", "Speed of light", 299792458)];
export const AREA_UNITS = [U("m2", "m²", "Square metres", 1), U("km2", "km²", "Square kilometres", 1e6), U("cm2", "cm²", "Square centimetres", 1e-4), U("mm2", "mm²", "Square millimetres", 1e-6), U("ha", "ha", "Hectares", 1e4), U("acre", "ac", "Acres", 4046.8564224), U("ft2", "ft²", "Square feet", 0.09290304), U("in2", "in²", "Square inches", 0.00064516), U("yd2", "yd²", "Square yards", 0.83612736), U("mi2", "mi²", "Square miles", 2589988.110336)];
export const VOLUME_UNITS = [U("l", "L", "Litres", 1), U("ml", "mL", "Millilitres", 0.001), U("m3", "m³", "Cubic metres", 1000), U("gal", "gal", "US gallons", 3.785411784), U("qt", "qt", "US quarts", 0.946352946), U("pt", "pt", "US pints", 0.473176473), U("cup", "cup", "US cups", 0.2365882365), U("floz", "fl oz", "US fluid ounces", 0.0295735295625), U("tbsp", "tbsp", "US tablespoons", 0.01478676478125), U("tsp", "tsp", "US teaspoons", 0.00492892159375), U("galuk", "UK gal", "UK gallons", 4.54609), U("ptuk", "UK pt", "UK pints", 0.56826125), U("flozuk", "UK fl oz", "UK fluid ounces", 0.0284130625)];
export const BYTE_UNITS = [U("bit", "bit", "Bits", 0.125), U("B", "B", "Bytes", 1), U("KB", "KB", "Kilobytes (1,000)", 1e3), U("MB", "MB", "Megabytes (1,000,000)", 1e6), U("GB", "GB", "Gigabytes", 1e9), U("TB", "TB", "Terabytes", 1e12), U("PB", "PB", "Petabytes", 1e15), U("KiB", "KiB", "Kibibytes (1,024)", 1024), U("MiB", "MiB", "Mebibytes", 1048576), U("GiB", "GiB", "Gibibytes", 2 ** 30), U("TiB", "TiB", "Tebibytes", 2 ** 40), U("PiB", "PiB", "Pebibytes", 2 ** 50)];

export type Temp = "C" | "F" | "K" | "R";
export function convertTemp(v: number, from: Temp, to: Temp): number {
  const c = from === "C" ? v : from === "F" ? ((v - 32) * 5) / 9 : from === "K" ? v - 273.15 : ((v - 491.67) * 5) / 9;
  const abs = from === "K" ? v : from === "R" ? (v * 5) / 9 : c + 273.15;
  if (abs < -1e-9) throw new ToolError("That is below absolute zero, which cannot exist.");
  return to === "C" ? c : to === "F" ? (c * 9) / 5 + 32 : to === "K" ? c + 273.15 : ((c + 273.15) * 9) / 5;
}
const TEMPS: [string, string][] = [["C", "Celsius (°C)"], ["F", "Fahrenheit (°F)"], ["K", "Kelvin (K)"], ["R", "Rankine (°R)"]];
const SYMS: Record<string, string> = { C: "°C", F: "°F", K: "K", R: "°R" };
const temperature = defineTool({
  id: "temperature-converter", name: "Temperature Converter", description: "Celsius, Fahrenheit, Kelvin and Rankine, one value per line.",
  category: "utilities", keywords: ["temperature", "celsius", "fahrenheit", "kelvin", "degrees"], accepts: { text: true }, processing: "local",
  options: [SEL("from", "Convert from", "C", TEMPS), SEL("to", "Convert to", "F", [...TEMPS, ["all", "Show every scale"]])],
  async run(input, o) {
    const vals = parseValues(needText(input, "a temperature"));
    const f = optS(o, "from") as Temp, t = optS(o, "to");
    const out: string[] = [];
    for (const v of vals) {
      if (t === "all") { out.push(`${fmt(v)} ${SYMS[f]}`); for (const [k] of TEMPS) if (k !== f) out.push(`  = ${fmt(convertTemp(v, f, k as Temp), 8)} ${SYMS[k]}`); }
      else out.push(`${fmt(v)} ${SYMS[f]} = ${fmt(convertTemp(v, f, t as Temp), 8)} ${SYMS[t]}`);
    }
    return { text: out.join("\n") };
  },
});

/* ---------- percentages and ratios ---------- */
export function percentCalc(mode: string, a: number, b: number): string {
  switch (mode) {
    case "of": return `${fmt(a)}% of ${fmt(b)} = ${fmt(a * b / 100)}`;
    case "what": if (b === 0) throw new ToolError("The whole (B) cannot be zero."); return `${fmt(a)} is ${fmt(a / b * 100, 8)}% of ${fmt(b)}`;
    case "increase": return `${fmt(b)} increased by ${fmt(a)}% = ${fmt(b * (1 + a / 100))}`;
    case "decrease": return `${fmt(b)} decreased by ${fmt(a)}% = ${fmt(b * (1 - a / 100))}`;
    case "change": return changeText(a, b);
    case "diff": {
      if (a + b === 0) throw new ToolError("The two values cannot add up to zero for a percentage difference.");
      return `Difference between ${fmt(a)} and ${fmt(b)} = ${fmt(Math.abs(a - b) / ((Math.abs(a) + Math.abs(b)) / 2) * 100, 8)}% (relative to their average)`;
    }
    default: throw new ToolError("Pick what to calculate.");
  }
}
export function changeText(from: number, to: number): string {
  if (from === 0) throw new ToolError("The starting value cannot be zero, because a percentage change from zero is undefined.");
  const pct = ((to - from) / Math.abs(from)) * 100;
  const back = to === 0 ? null : ((from - to) / Math.abs(to)) * 100;
  return `${fmt(from)} to ${fmt(to)} is ${pct >= 0 ? "an increase" : "a decrease"} of ${fmt(Math.abs(pct), 8)}% (${pct >= 0 ? "+" : ""}${fmt(pct, 8)}%)\nChange: ${fmt(to - from)}` + (back === null ? "" : `\nTo get back to ${fmt(from)} you would need ${back >= 0 ? "+" : ""}${fmt(back, 8)}%`);
}
export function simplifyRatio(parts: number[]): number[] {
  const dec = Math.max(...parts.map((p) => (String(p).split(".")[1] ?? "").length));
  if (dec > 6) throw new ToolError("Use at most 6 decimal places in a ratio.");
  const scale = 10 ** dec;
  const ints = parts.map((p) => Math.round(p * scale));
  const g = ints.reduce((a, b) => gcdN(a, b));
  return ints.map((v) => v / g);
}
const ratioTool = mk("ratio-calculator", "Ratio Calculator", "Simplify a ratio like 8:12, or solve a:b = c:x for the missing number.", ["ratio", "simplify", "proportion", "a:b"],
  [SEL("mode", "What to do", "simplify", [["simplify", "Simplify the ratio typed above"], ["solve", "Solve A : B = C : X"]]), N("a", "A (for solving)", 2), N("b", "B (for solving)", 3), N("c", "C (for solving)", 10)],
  (o, input) => {
    if (optS(o, "mode") === "solve") {
      const a = pos(o, "a", "A"), b = num(o, "b", "B"), c = num(o, "c", "C");
      return `${fmt(a)} : ${fmt(b)} = ${fmt(c)} : X\nX = ${fmt(b * c / a)}`;
    }
    const text = needText(input, "a ratio such as 8:12");
    const parts = text.trim().split(/\s*(?::|\/|\bto\b|,)\s*|\s+/i).filter(Boolean).map((p) => Number(p));
    if (parts.length < 2 || parts.some((p) => !Number.isFinite(p) || p <= 0)) throw new ToolError("Enter two or more positive numbers, like 8:12 or 16:9:4.");
    const s = simplifyRatio(parts);
    const lines = [`${parts.join(" : ")}  simplifies to  ${s.join(" : ")}`];
    if (parts.length === 2) lines.push(`As a decimal: ${fmt(parts[0]! / parts[1]!, 8)} : 1`, `Shares: ${fixed(parts[0]! / (parts[0]! + parts[1]!) * 100, 2)}% and ${fixed(parts[1]! / (parts[0]! + parts[1]!) * 100, 2)}%`);
    return lines.join("\n");
  }, { accepts: { text: true } });

export function proportion(a: string, b: string, c: string, d: string): string {
  const raw = [a, b, c, d].map((s) => s.trim());
  const blanks = raw.filter((s) => s === "" || s.toLowerCase() === "x").length;
  if (blanks !== 1) throw new ToolError("Leave exactly one of the four boxes empty (or write x) so I can solve it.");
  const [A, B, C, D] = raw.map((s) => (s === "" || s.toLowerCase() === "x" ? NaN : Number(s)));
  if ([A, B, C, D].some((v, i) => raw[i] !== "" && raw[i]!.toLowerCase() !== "x" && !Number.isFinite(v))) throw new ToolError("Use plain numbers.");
  const need = (v: number | undefined) => { if (!v) throw new ToolError("That number cannot be zero when solving for the missing one."); return v; };
  let x: number;
  if (Number.isNaN(A!)) x = (need(B) * C!) / need(D); // a/b = c/d  => a = b*c/d
  else if (Number.isNaN(B!)) x = (A! * D!) / need(C);
  else if (Number.isNaN(C!)) x = (A! * D!) / need(B);
  else x = (need(B) * C!) / need(A);
  const sh = (v: number | undefined) => (Number.isNaN(v!) ? "x" : fmt(v!));
  return `${sh(A)} / ${sh(B)} = ${sh(C)} / ${sh(D)}\nx = ${fmt(x)}`;
}

/* ---------- finance ---------- */
export function compound(p: number, ratePct: number, years: number, perYear: number, contrib: number, atStart: boolean) {
  const r = ratePct / 100 / perYear, n = Math.round(years * perYear);
  if (n < 1) throw new ToolError("That is shorter than one interest period. Use more years, or add interest more often.");
  let bal = p, deposits = p;
  const rows: { year: number; deposits: number; interest: number; balance: number }[] = [];
  for (let k = 1; k <= n; k++) {
    if (atStart) { bal += contrib; deposits += contrib; }
    bal *= 1 + r;
    if (!atStart) { bal += contrib; deposits += contrib; }
    if (k % perYear === 0 || k === n) rows.push({ year: k / perYear, deposits, interest: bal - deposits, balance: bal });
  }
  return { balance: bal, deposits, interest: bal - deposits, rows };
}
const loanOpts = (d: { amount: number; rate: number; term: number; unit: string; sched: string }): OptionField[] => [
  N("amount", "Loan amount", d.amount, 0, undefined, 100), N("rate", "Yearly interest rate (%)", d.rate, 0, 100, 0.01),
  N("term", "Loan length", d.term, 1), SEL("unit", "Length is in", d.unit, [["years", "Years"], ["months", "Months"]]),
  SEL("sched", "Payment table", d.sched, [["none", "No table"], ["yearly", "Yearly totals"], ["monthly", "Every month"]]),
];
function loanText(o: Options, label: string): { text: string; payment: number; view: ResultView } {
  const amount = pos(o, "amount", "Loan amount"), rate = nonneg(o, "rate", "Interest rate"), term = pos(o, "term", "Loan length");
  const months = Math.round(term * (optS(o, "unit") === "months" ? 1 : 12));
  if (months < 1 || months > 1200) throw new ToolError("Choose a length between 1 month and 100 years.");
  const a = amortise(amount, rate, months);
  const rows: [string, string][] = [[label, money(a.payment)], ["Total interest", money(a.totalInterest)], ["Total paid", money(a.totalPaid)], ["Number of payments", String(months)]];
  let text = kv(rows) + "\n\nPayments are rounded to the cent, interest is rounded each month and the last payment clears the balance.";
  const s = optS(o, "sched");
  if (s !== "none") text += "\n\n" + scheduleTable(a.rows, s as "monthly" | "yearly");
  const table = s === "none" ? undefined : scheduleRows(a.rows, s as "monthly" | "yearly");
  return { text, payment: a.payment, view: {
    kind: "answer", label, value: money(a.payment),
    rows: [{ label: "You borrow", value: money(amount) }, { label: "Total interest", value: money(a.totalInterest) }, { label: "Total you pay", value: money(a.totalPaid) }, { label: "Number of payments", value: String(months) }],
    parts: [{ label: "Loan", value: amount }, { label: "Interest", value: a.totalInterest }],
    ...(table ? { table } : {}), note: "Assumes a fixed rate and equal payments. Your bank may round differently or add fees.",
  } };
}

export function discountSteps(price: number, pcts: number[]) {
  let cur = price; const steps: { pct: number; price: number }[] = [];
  for (const p of pcts) { cur = cur * (1 - p / 100); steps.push({ pct: p, price: cur }); }
  return { sale: cur, steps, savings: price - cur, effective: price === 0 ? 0 : (1 - cur / price) * 100 };
}
export function splitCents(totalCents: number, people: number): number[] {
  const base = Math.floor(totalCents / people), extra = totalCents - base * people;
  return Array.from({ length: people }, (_, i) => base + (i < extra ? 1 : 0));
}
export interface QtyInfo { value: number; family: "mass" | "volume" | "count" }
export function parseQty(s: string): QtyInfo {
  const m = /^\s*([\d.,]+)\s*([a-zA-Z. ]*)\s*$/.exec(s);
  if (!m) throw new ToolError(`I cannot read the quantity "${s.trim()}". Try 500g, 1.5 l or 12.`);
  const v = Number(m[1]!.replace(/,/g, ""));
  if (!(v > 0)) throw new ToolError(`The quantity "${s.trim()}" must be above zero.`);
  const u = m[2]!.toLowerCase().replace(/[.\s]/g, "");
  const mass: Record<string, number> = { g: 1, kg: 1000, mg: 0.001, oz: 28.349523125, lb: 453.59237, lbs: 453.59237 };
  const vol: Record<string, number> = { ml: 1, l: 1000, cl: 10, dl: 100, floz: 29.5735295625 };
  if (u in mass) return { value: v * mass[u]!, family: "mass" };
  if (u in vol) return { value: v * vol[u]!, family: "volume" };
  if (["", "pc", "pcs", "piece", "pieces", "ct", "count", "ea", "each", "pack", "x"].includes(u)) return { value: v, family: "count" };
  throw new ToolError(`I do not know the unit "${m[2]!.trim()}". Use g, kg, oz, lb, ml, l, fl oz or no unit for pieces.`);
}
export function compareUnitPrices(text: string) {
  const items = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l, i) => {
    const parts = l.split(",").map((p) => p.trim());
    if (parts.length < 2) throw new ToolError(`Line ${i + 1}: write "name, price, quantity", for example "Brand A, 3.50, 500g".`);
    const qtyS = parts.pop()!, priceS = parts.pop()!;
    const price = Number(priceS.replace(/^[^\d.-]+/, "").replace(/,/g, ""));
    if (!(price >= 0) || !Number.isFinite(price)) throw new ToolError(`Line ${i + 1}: "${priceS}" is not a price.`);
    return { name: parts.join(", ") || `Item ${i + 1}`, price, q: parseQty(qtyS), qtyS };
  });
  if (items.length < 2) throw new ToolError("Add at least two items to compare, one per line.");
  const fam = items[0]!.q.family;
  if (items.some((x) => x.q.family !== fam)) throw new ToolError("Those items use different kinds of units (weight, volume, pieces). Compare like with like.");
  const scale = fam === "count" ? 1 : 100;
  const ranked = items.map((x) => ({ ...x, per: (x.price / x.q.value) * scale })).sort((a, b) => a.per - b.per);
  return { ranked, label: fam === "mass" ? "per 100 g" : fam === "volume" ? "per 100 ml" : "per piece" };
}

/* ---------- statistics ---------- */
export function parseNumberList(text: string): number[] {
  const toks = text.split(/[\s,;]+/).filter(Boolean);
  const vals = toks.map((t) => { const n = Number(t.replace(/_/g, "")); if (!Number.isFinite(n)) throw new ToolError(`"${t}" is not a number.`); return n; });
  if (!vals.length) throw new ToolError("Add some numbers first.");
  return vals;
}
export function stats(v: number[]) {
  const n = v.length, sum = v.reduce((a, b) => a + b, 0), mean = sum / n, s = [...v].sort((a, b) => a - b);
  const median = n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
  const counts = new Map<number, number>(); for (const x of v) counts.set(x, (counts.get(x) ?? 0) + 1);
  let top = 0; for (const c of counts.values()) if (c > top) top = c;
  const modes = top > 1 ? [...counts].filter(([, c]) => c === top).map(([x]) => x).sort((a, b) => a - b) : [];
  const ss = v.reduce((a, x) => a + (x - mean) ** 2, 0);
  return { n, sum, mean, median, modes, min: s[0]!, max: s[n - 1]!, popSd: Math.sqrt(ss / n), sampleSd: n > 1 ? Math.sqrt(ss / (n - 1)) : null };
}

/* ---------- integers ---------- */
const parseBig = (text: string, what = "a whole number"): bigint => {
  const t = text.trim().replace(/[,_\s]/g, "");
  if (!/^-?\d+$/.test(t)) throw new ToolError(`Enter ${what} using digits only.`);
  if (t.length > 300) throw new ToolError("That number is longer than 300 digits.");
  return BigInt(t);
};
export function factorialBig(n: number, double = false): bigint {
  let r = 1n; for (let i = BigInt(n); i > 1n; i -= double ? 2n : 1n) r *= i; return r;
}
const lcmBig = (a: bigint, b: bigint) => (a === 0n || b === 0n ? 0n : (a / gcdBig(a, b)) * b);
export function powBig(base: bigint, exp: number): bigint { return base ** BigInt(exp); }
export function quadratic(a: number, b: number, c: number) {
  if (a === 0) throw new ToolError("A cannot be zero, or it is not a quadratic equation. Try the equation as b x + c = 0.");
  const disc = b * b - 4 * a * c;
  const vertex = { x: -b / (2 * a), y: c - (b * b) / (4 * a) };
  if (disc >= 0) {
    const q = -(b + Math.sign(b || 1) * Math.sqrt(disc)) / 2;
    const r1 = q / a, r2_ = q === 0 ? r1 : c / q;
    const [lo, hi] = [Math.min(r1, r2_), Math.max(r1, r2_)];
    return { disc, kind: disc === 0 ? "one repeated real root" : "two real roots", roots: disc === 0 ? [fmt(lo)] : [fmt(hi), fmt(lo)], vertex };
  }
  const re = -b / (2 * a), im = Math.sqrt(-disc) / (2 * Math.abs(a));
  const part = (s: number) => `${re === 0 ? "" : fmt(re)}${s < 0 ? " - " : re === 0 ? "" : " + "}${fmt(im)}i`.replace(/^ - /, "-");
  return { disc, kind: "two complex roots", roots: [part(1), part(-1)], vertex };
}

/* ---------- health, dates, travel ---------- */
export function bmi(weightKg: number, heightM: number) { return weightKg / (heightM * heightM); }
export const bmiCategory = (b: number) => (b < 18.5 ? "Underweight" : b < 25 ? "Healthy weight" : b < 30 ? "Overweight" : b < 35 ? "Obesity (class I)" : b < 40 ? "Obesity (class II)" : "Obesity (class III)");
export const ACTIVITY: [string, string, number][] = [["1.2", "Sedentary (little or no exercise)", 1.2], ["1.375", "Light (1-3 days a week)", 1.375], ["1.55", "Moderate (3-5 days a week)", 1.55], ["1.725", "Very active (6-7 days a week)", 1.725], ["1.9", "Extra active (hard training or physical job)", 1.9]];
export function mifflin(sex: string, kg: number, cm: number, age: number): number { return 10 * kg + 6.25 * cm - 5 * age + (sex === "male" ? 5 : -161); }
const FUEL: Record<string, { dist: string; vol: string; label: string }> = {
  l100: { dist: "km", vol: "L", label: "Litres per 100 km" }, kml: { dist: "km", vol: "L", label: "Kilometres per litre" },
  mpgus: { dist: "mi", vol: "US gal", label: "Miles per US gallon" }, mpguk: { dist: "mi", vol: "UK gal", label: "Miles per UK gallon" },
};
export function fuelNeeded(mode: string, distance: number, eff: number): number { return mode === "l100" ? (distance * eff) / 100 : distance / eff; }
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = (d: Date) => `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/* ---------- the tool list ---------- */
const CUR_OPTS: [string, string][] = Object.keys(CURRENCIES).map((c) => [c, c]);

const compoundTool = mk("compound-interest-calculator", "Compound Interest", "Growth with optional regular deposits and a year-by-year table. Shown to the cent.", ["compound", "interest", "investment", "savings", "growth"],
  [N("principal", "Starting amount", 10000, 0), N("rate", "Yearly interest rate (%)", 5, 0, 100, 0.01), N("years", "Years", 10, 0.1, 100), SEL("freq", "Interest is added", "1", [["1", "Yearly"], ["2", "Twice a year"], ["4", "Quarterly"], ["12", "Monthly"], ["365", "Daily"]]), N("contrib", "Deposit added each period", 0, 0), BOOL("atStart", "Deposit at the start of each period", false)],
  (o) => {
    const c = compound(nonneg(o, "principal", "Starting amount"), nonneg(o, "rate", "Interest rate"), pos(o, "years", "Years"), Number(optS(o, "freq")), nonneg(o, "contrib", "Deposit"), optB(o, "atStart"));
    const t = table(["Year", "Deposits", "Interest", "Balance"], c.rows.map((r) => [fmt(r.year, 6), money(r.deposits), money(r.interest), money(r.balance)]));
    return `${kv([["Final balance", money(c.balance)], ["Total deposited", money(c.deposits)], ["Interest earned", money(c.interest)]])}\n\n${t}`;
  });
const cagr = mk("cagr-calculator", "CAGR Calculator", "Compound annual growth rate from a start value, an end value and the years between.", ["cagr", "growth rate", "annual", "investment return"],
  [N("start", "Start value", 1000, 0), N("end", "End value", 2000, 0), N("years", "Years", 5, 0.01)],
  (o) => {
    const s = pos(o, "start", "Start value"), e = nonneg(o, "end", "End value"), y = pos(o, "years", "Years");
    const g = (Math.pow(e / s, 1 / y) - 1) * 100;
    return `CAGR = ${fixed(g, 2)}% per year\nTotal growth = ${fixed((e / s - 1) * 100, 2)}% over ${fmt(y)} years`;
  });
const loan = mk("loan-calculator", "Loan Calculator", "Monthly payment, total interest and a payment table. Rounded to the cent.", ["loan", "payment", "amortisation", "amortization", "interest"], loanOpts({ amount: 20000, rate: 7, term: 5, unit: "years", sched: "yearly" }), (o) => loanText(o, "Monthly payment").text);
const emi = mk("emi-calculator", "EMI Calculator", "What you pay each month on a loan (its EMI), with the total interest. Rounded to the cent.", ["emi", "instalment", "installment", "loan", "monthly payment"], loanOpts({ amount: 100000, rate: 12, term: 12, unit: "months", sched: "none" }), (o) => { const r = loanText(o, "Monthly EMI"); return { text: r.text, view: r.view }; });
const mortgage = mk("mortgage-calculator", "Mortgage Calculator", "Monthly mortgage payment with tax, insurance and fees. Rounded to the cent.", ["mortgage", "home loan", "house", "down payment", "property tax"],
  [N("price", "Home price", 300000, 0), N("down", "Down payment", 60000, 0), N("rate", "Yearly interest rate (%)", 6, 0, 100, 0.01), N("years", "Loan length (years)", 30, 1, 50), N("tax", "Property tax per year", 0, 0), N("insurance", "Home insurance per year", 0, 0), N("hoa", "Association fees per month", 0, 0), SEL("sched", "Payment table", "none", [["none", "No table"], ["yearly", "Yearly totals"], ["monthly", "Every month"]])],
  (o) => {
    const price = pos(o, "price", "Home price"), down = nonneg(o, "down", "Down payment"), years = pos(o, "years", "Loan length");
    if (down >= price) throw new ToolError("The down payment must be less than the home price.");
    const loanAmt = price - down, months = Math.round(years * 12);
    if (months < 1 || months > 1200) throw new ToolError("Choose a length between 1 month and 100 years.");
    const a = amortise(loanAmt, nonneg(o, "rate", "Interest rate"), months);
    const tax = nonneg(o, "tax", "Property tax") / 12, ins = nonneg(o, "insurance", "Insurance") / 12, hoa = nonneg(o, "hoa", "Fees");
    let text = kv([["Loan amount", money(loanAmt)], ["Down payment", `${money(down)} (${fixed(down / price * 100, 1)}%)`], ["Principal and interest", money(a.payment)], ["Property tax", money(tax)], ["Insurance", money(ins)], ["Association fees", money(hoa)], ["Total per month", money(a.payment + tax + ins + hoa)], ["Total interest over the loan", money(a.totalInterest)]]);
    const s = optS(o, "sched");
    if (s !== "none") text += "\n\n" + scheduleTable(a.rows, s as "yearly" | "monthly");
    return text;
  }, { alsoIn: ["business"] });
const discount = mk("discount-calculator", "Discount Calculator", "Sale price and savings, with stacked discounts like 20 and 10. Rounded to the cent.", ["discount", "sale", "percent off", "price", "savings"],
  [N("price", "Original price", 100, 0), TXT("discounts", "Discount % (use commas to stack)", "20", "20, 10")],
  (o) => {
    const price = nonneg(o, "price", "Price");
    const pcts = optS(o, "discounts").split(/[,+\s]+/).filter(Boolean).map((p) => Number(p.replace("%", "")));
    if (!pcts.length || pcts.some((p) => !Number.isFinite(p) || p < 0 || p > 100)) throw new ToolError("Enter discounts between 0 and 100, like 20 or 20, 10.");
    const d = discountSteps(price, pcts);
    const steps = d.steps.map((s, i) => `After discount ${i + 1} (${fmt(s.pct)}%)  ${money(s.price)}`).join("\n");
    return `${kv([["Sale price", money(d.sale)], ["You save", money(price - r2(d.sale))], ["Effective discount", `${fixed(d.effective, 2)}%`]])}\n\n${steps}`;
  });
const tip = mk("tip-calculator", "Tip Calculator", "Tip, total and each person's share. Rounded to the cent.", ["tip", "gratuity", "restaurant", "bill", "split"],
  [N("bill", "Bill amount", 80, 0), N("pct", "Tip (%)", 15, 0, 100, 0.5), N("people", "People sharing", 1, 1, 100, 1), BOOL("roundUp", "Round each share up to a whole number", false)],
  (o) => {
    const bill = nonneg(o, "bill", "Bill"), pct = nonneg(o, "pct", "Tip"), people = whole(o, "people", "People");
    let total = r2(bill + r2(bill * pct / 100)), per = total / people;
    if (optB(o, "roundUp")) { per = Math.ceil(r2(per)); total = per * people; }
    const t = total - bill;
    return kv([["Tip", money(t)], ["Total", money(total)], ["Each person pays", money(per)], ["Tip as % of bill", bill ? `${fixed(t / bill * 100, 2)}%` : "n/a"]]);
  });
const splitBill = mk("split-bill-calculator", "Split Bill Calculator", "Share a bill with tax and tip so the shares add up to the cent.", ["split bill", "share", "dinner", "friends", "tax", "tip"],
  [N("subtotal", "Bill before tax and tip", 100, 0), N("tax", "Tax (%)", 0, 0, 100, 0.01), N("tip", "Tip (%)", 18, 0, 100, 0.5), BOOL("tipBeforeTax", "Work out the tip before tax", true), N("people", "People", 3, 1, 100, 1)],
  (o) => {
    const sub = nonneg(o, "subtotal", "Bill"), people = whole(o, "people", "People");
    const taxAmt = r2(sub * nonneg(o, "tax", "Tax") / 100), tipBase = optB(o, "tipBeforeTax") ? sub : sub + taxAmt;
    const tipAmt = r2(tipBase * nonneg(o, "tip", "Tip") / 100);
    const totalC = Math.round((sub + taxAmt + tipAmt) * 100);
    const shares = splitCents(totalC, people);
    const lines = shares.slice(0, 20).map((s, i) => `Person ${i + 1}  ${money(s / 100)}`);
    if (shares.length > 20) lines.push(`... and ${shares.length - 20} more`);
    return `${kv([["Tax", money(taxAmt)], ["Tip", money(tipAmt)], ["Total", money(totalC / 100)]])}\n\n${lines.join("\n")}`;
  });
const simpleInterest = mk("simple-interest-calculator", "Simple Interest", "Interest = principal x rate x time. Rounded to the cent.", ["simple interest", "interest", "principal", "rate", "loan"],
  [N("principal", "Amount", 5000, 0), N("rate", "Yearly interest rate (%)", 6, 0, 100, 0.01), N("years", "Years", 3, 0)],
  (o) => { const p = nonneg(o, "principal", "Amount"), i = p * nonneg(o, "rate", "Rate") / 100 * nonneg(o, "years", "Years"); return kv([["Interest", money(i)], ["Total", money(p + i)]]); });
const sip = mk("sip-calculator", "SIP Calculator", "Value of a monthly investment plan, with each deposit made at the start of the month.", ["sip", "mutual fund", "monthly investment", "returns", "systematic investment"],
  [N("monthly", "Monthly investment", 5000, 0), N("rate", "Expected yearly return (%)", 12, 0, 100, 0.1), N("years", "Years", 10, 1, 60)],
  (o) => {
    const p = pos(o, "monthly", "Monthly investment"), rate = nonneg(o, "rate", "Return"), y = pos(o, "years", "Years"), n = Math.round(y * 12), i = rate / 1200;
    const fv = i === 0 ? p * n : p * ((Math.pow(1 + i, n) - 1) / i) * (1 + i);
    return kv([["Invested", money(p * n)], ["Estimated returns", money(fv - p * n)], ["Future value", money(fv)]]);
  });
const inflation = mk("inflation-calculator", "Inflation Calculator", "Future price, or what money will be worth, at a steady yearly inflation rate.", ["inflation", "purchasing power", "cost of living", "future value"],
  [N("amount", "Amount today", 100, 0), N("rate", "Inflation per year (%)", 3, -50, 100, 0.1), N("years", "Years", 10, 0, 100), SEL("mode", "Show", "cost", [["cost", "What it will cost then"], ["power", "What it will be worth in today's money"]])],
  (o) => {
    const a = nonneg(o, "amount", "Amount");
    if (num(o, "rate", "Inflation") <= -100) throw new ToolError("Inflation cannot be -100% or lower.");
    const f = Math.pow(1 + num(o, "rate", "Inflation") / 100, nonneg(o, "years", "Years"));
    return optS(o, "mode") === "power" ? `${money(a)} in ${fmt(num(o, "years", ""))} years buys what ${money(a / f)} buys today.` : `What costs ${money(a)} today would cost about ${money(a * f)} in ${fmt(num(o, "years", ""))} years.`;
  });
const savingsGoal = mk("savings-goal-calculator", "Savings Goal Calculator", "Monthly deposit needed to reach a goal, deposits made at month end.", ["savings goal", "save", "monthly deposit", "target", "goal"],
  [N("goal", "Savings goal", 100000, 0), N("current", "Already saved", 0, 0), N("rate", "Yearly interest rate (%)", 5, 0, 100, 0.1), N("years", "Years to reach it", 10, 0.1, 60)],
  (o) => {
    const goal = pos(o, "goal", "Goal"), cur = nonneg(o, "current", "Savings"), y = pos(o, "years", "Years"), n = Math.round(y * 12), i = nonneg(o, "rate", "Rate") / 1200;
    if (n < 1) throw new ToolError("Give at least one month.");
    const grown = cur * Math.pow(1 + i, n);
    if (grown >= goal) return `You already reach ${money(goal)} with the savings you have. No deposits needed.`;
    const pmt = i === 0 ? (goal - cur) / n : ((goal - grown) * i) / (Math.pow(1 + i, n) - 1);
    return kv([["Deposit each month", money(pmt)], ["Total deposited", money(pmt * n)], ["Interest earned", money(goal - cur - pmt * n)]]);
  });
const rule72 = mk("rule-of-72-calculator", "Rule of 72", "Years to double your money at a rate, or the rate you need to double in some years.", ["rule of 72", "doubling time", "investment", "compound"],
  [SEL("mode", "Find", "years", [["years", "Years to double"], ["rate", "Rate needed"]]), N("value", "Rate (%) or years", 8, 0.01)],
  (o) => {
    const v = pos(o, "value", "The value");
    if (optS(o, "mode") === "rate") return `To double in ${fmt(v)} years you need about ${fixed(72 / v, 2)}% per year (Rule of 72).\nExact: ${fixed((Math.pow(2, 1 / v) - 1) * 100, 3)}%`;
    if (v <= 0) throw new ToolError("The rate must be above zero.");
    return `At ${fmt(v)}% per year money doubles in about ${fixed(72 / v, 2)} years (Rule of 72).\nExact: ${fixed(Math.log(2) / Math.log(1 + v / 100), 3)} years`;
  });
const unitPrice = mk("unit-price-comparison", "Unit Price Comparison", "Which pack is better value? One item per line: name, price, size (500g, 1 l, 6).", ["unit price", "best value", "compare prices", "per gram", "grocery"], [],
  (_o, input) => {
    const { ranked, label } = compareUnitPrices(needText(input, "your items"));
    const worst = ranked[ranked.length - 1]!.per;
    return `Best value: ${ranked[0]!.name}\n\n` + table(["Item", "Price", "Size", label, "vs best"], ranked.map((r, i) => [r.name, money(r.price), r.qtyS, fmt(r.per, 4), i === 0 ? "best" : ranked[0]!.per === 0 ? (r.per === 0 ? "+0.0%" : "costs more") : `+${fixed((r.per / ranked[0]!.per - 1) * 100, 1)}%`])) + (worst === ranked[0]!.per ? "\n\nAll items cost the same per unit." : "");
  }, { accepts: { text: true } });
const vat = mk("vat-gst-sales-tax-calculator", "VAT / GST / Sales Tax", "Add tax to a price or take it out of one. Tax is rounded to the cent.", ["vat", "gst", "sales tax", "tax", "net", "gross"],
  [N("amount", "Amount", 100, 0), N("rate", "Tax rate (%)", 20, 0, 100, 0.01), SEL("mode", "What is the amount?", "add", [["add", "Price without tax (add tax)"], ["remove", "Price with tax (take tax out)"]])],
  (o) => {
    const a = nonneg(o, "amount", "Amount"), rate = nonneg(o, "rate", "Rate");
    let net: number, gross: number;
    if (optS(o, "mode") === "remove") { gross = r2(a); net = r2(gross / (1 + rate / 100)); }
    else { net = r2(a); gross = r2(net + r2(net * rate / 100)); }
    return kv([["Price without tax", money(net)], [`Tax (${fmt(rate)}%)`, money(gross - net)], ["Price with tax", money(gross)]]);
  }, { alsoIn: ["business"] });
const resolution = mk("resolution-calculator", "Resolution Calculator", "Megapixels, aspect ratio and pixel density (PPI) from a width, height and optional screen size.", ["resolution", "megapixels", "ppi", "aspect ratio", "pixel density", "screen"],
  [N("w", "Width (pixels)", 1920, 1, 100000, 1), N("h", "Height (pixels)", 1080, 1, 100000, 1), N("diag", "Screen diagonal (inches, 0 to skip)", 24, 0, 500, 0.1)],
  (o) => {
    const w = Math.round(pos(o, "w", "Width")), h = Math.round(pos(o, "h", "Height")), g = gcdN(w, h), diag = nonneg(o, "diag", "Diagonal");
    const COMMON: [number, number][] = [[16, 9], [4, 3], [3, 2], [16, 10], [21, 9], [1, 1], [5, 4], [9, 16]];
    const near = COMMON.find(([a, b]) => Math.abs(w / h - a / b) / (a / b) < 0.01);
    const rows: [string, string][] = [["Pixels", `${(w * h).toLocaleString("en-US")}`], ["Megapixels", fixed(w * h / 1e6, 2)], ["Aspect ratio", `${w / g}:${h / g}` + (near && (near[0] !== w / g) ? ` (about ${near[0]}:${near[1]})` : "")]];
    if (diag > 0) { const ppi = Math.hypot(w, h) / diag; rows.push(["Pixel density", `${fixed(ppi, 2)} PPI`], ["Screen size", `${fixed(diag * w / Math.hypot(w, h), 2)} x ${fixed(diag * h / Math.hypot(w, h), 2)} in`]); }
    return kv(rows);
  });
const average = mk("average-calculator", "Average Calculator", "Mean, median, mode, range and standard deviation of a list of numbers.", ["average", "mean", "median", "mode", "standard deviation", "statistics"], [],
  (_o, input) => {
    const s = stats(parseNumberList(needText(input, "some numbers")));
    return kv([["Count", String(s.n)], ["Sum", fmt(s.sum)], ["Mean", fmt(s.mean)], ["Median", fmt(s.median)], ["Mode", s.modes.length ? s.modes.map((x) => fmt(x)).join(", ") : "none (every value is different)"], ["Smallest", fmt(s.min)], ["Largest", fmt(s.max)], ["Range", fmt(s.max - s.min)], ["Std deviation (population)", fmt(s.popSd, 8)], ["Std deviation (sample)", s.sampleSd === null ? "needs 2 or more numbers" : fmt(s.sampleSd, 8)]]);
  }, { accepts: { text: true } });
export function weightedAverage(text: string) {
  const rows = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l, i) => {
    const p = l.split(/[\s,;:]+/).filter(Boolean);
    const [v, w] = [Number(p[0]), Number(p[1])];
    if (p.length !== 2 || !Number.isFinite(v) || !Number.isFinite(w)) throw new ToolError(`Line ${i + 1}: write "value, weight", for example 85, 30.`);
    if (w < 0) throw new ToolError(`Line ${i + 1}: weights cannot be negative.`);
    return { v, w };
  });
  if (!rows.length) throw new ToolError("Add lines like 85, 30 (value, weight).");
  const tw = rows.reduce((a, r) => a + r.w, 0);
  if (tw === 0) throw new ToolError("The weights add up to zero.");
  return { mean: rows.reduce((a, r) => a + r.v * r.w, 0) / tw, totalWeight: tw, n: rows.length };
}
const weighted = mk("weighted-average-calculator", "Weighted Average", "Weighted mean from lines of value, weight (grades, scores, prices).", ["weighted average", "grade", "gpa", "weights", "mean"], [],
  (_o, input) => { const r = weightedAverage(needText(input, "lines of value, weight")); return kv([["Weighted average", fmt(r.mean, 10)], ["Total weight", fmt(r.totalWeight)], ["Items", String(r.n)]]); }, { accepts: { text: true } });

const prime = mk("prime-number-checker", "Prime Number Checker", "Test any size whole number, factorise it, and find the next and previous prime.", ["prime", "factor", "factorisation", "next prime", "composite"], [],
  (_o, input) => {
    const n = parseBig(needText(input, "a whole number"));
    if (n < 2n) throw new ToolError("Enter a whole number that is 2 or more.");
    const isP = isPrimeBig(n), exact = n < PRIME_EXACT_LIMIT;
    const lines = [`${n} is ${isP ? (exact ? "a prime number." : "almost certainly prime (passed a strong probable-prime test).") : "not prime (composite)."}`];
    if (!isP) {
      const f = factorize(n);
      const parts = [...f.factors].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([p, e]) => (e > 1 ? `${p}^${e}` : String(p)));
      if (f.unsplit) parts.push(`${f.unsplit} (too hard to split further)`);
      lines.push(`Factors: ${parts.join(" x ")}`);
    }
    const pv = prevPrime(n);
    lines.push(`Next prime: ${nextPrime(n)}`, `Previous prime: ${pv ?? "none"}`);
    return lines.join("\n");
  }, { accepts: { text: true } });
const gcdLcm = mk("gcd-lcm-calculator", "GCD & LCM Calculator", "Greatest common divisor and least common multiple of two or more whole numbers.", ["gcd", "lcm", "hcf", "greatest common divisor", "least common multiple"], [],
  (_o, input) => {
    const nums = needText(input, "two or more whole numbers").split(/[\s,;]+/).filter(Boolean).map((t) => parseBig(t));
    if (nums.length < 2) throw new ToolError("Enter at least two whole numbers.");
    if (nums.some((n) => n <= 0n)) throw new ToolError("Use whole numbers above zero.");
    return kv([["GCD (HCF)", String(nums.reduce(gcdBig))], ["LCM", String(nums.reduce(lcmBig))]]);
  }, { accepts: { text: true } });
const factorialTool = mk("factorial-calculator", "Factorial Calculator", "Exact n! (or n!!) for any n up to 5,000, using big integers.", ["factorial", "n!", "permutations", "big number"],
  [SEL("kind", "Kind", "single", [["single", "n!  (all numbers down to 1)"], ["double", "n!!  (every other number)"]])],
  (o, input) => {
    const t = needText(input, "a whole number").trim();
    if (!/^\d+$/.test(t)) throw new ToolError("Enter a whole number that is 0 or more.");
    const n = Number(t);
    if (n > 5000) throw new ToolError("The limit is 5,000, so the answer stays readable.");
    const r = factorialBig(n, optS(o, "kind") === "double"), s = r.toString();
    return { text: s, meta: { digits: s.length, trailingZeros: s.length - s.replace(/0+$/, "").length } };
  }, { accepts: { text: true } });
const expRoot = mk("exponent-root-calculator", "Exponent & Root Calculator", "Raise a number to a power or take its nth root (exact for whole-number powers).", ["exponent", "power", "root", "square root", "cube root", "nth root"],
  [SEL("mode", "Calculate", "power", [["power", "A to the power of B"], ["root", "B-th root of A"]]), TXT("a", "A", "2"), TXT("b", "B", "10")],
  (o) => {
    const sa = optS(o, "a").trim().replace(/,/g, ""), sb = optS(o, "b").trim().replace(/,/g, "");
    const a = Number(sa), b = Number(sb);
    if (!sa || !Number.isFinite(a)) throw new ToolError("A must be a number.");
    if (!sb || !Number.isFinite(b)) throw new ToolError("B must be a number.");
    if (optS(o, "mode") === "root") {
      if (b === 0) throw new ToolError("A zero-th root does not exist.");
      if (a < 0 && !(Number.isInteger(b) && Math.abs(b % 2) === 1)) throw new ToolError("That root of a negative number is not a real number.");
      if (a === 0 && b < 0) throw new ToolError("A negative root of zero is undefined.");
      const r = a < 0 ? -Math.pow(-a, 1 / b) : Math.pow(a, 1 / b);
      if (!Number.isFinite(r)) throw new ToolError("That result is too large to show.");
      return `The ${fmt(b)}-th root of ${fmt(a)} = ${fmt(r)}`;
    }
    if (a === 0 && b < 0) throw new ToolError("Zero to a negative power is undefined.");
    if (a < 0 && !Number.isInteger(b)) throw new ToolError("A negative number to a fractional power is not a real number.");
    if (/^-?\d+$/.test(sa) && Number.isInteger(b) && b >= 0 && b <= 2000) {
      const exact = BigInt(sa) ** BigInt(b);
      return `${sa} ^ ${b} = ${exact}`;
    }
    const p = Math.pow(a, b);
    if (!Number.isFinite(p)) throw new ToolError("That result is too large to show.");
    return `${fmt(a)} ^ ${fmt(b)} = ${fmt(p)}`;
  });
const logTool = mk("logarithm-calculator", "Logarithm Calculator", "Logarithm of a number in any base, plus ln, log10 and log2.", ["logarithm", "log", "ln", "natural log", "log base"],
  [N("x", "Number", 8, undefined, undefined, undefined), TXT("base", "Base (a number, or e)", "2")],
  (o) => {
    const x = num(o, "x", "The number");
    if (x <= 0) throw new ToolError("Logarithms need a number above zero.");
    const bs = optS(o, "base").trim().toLowerCase(), b = bs === "e" ? Math.E : Number(bs);
    if (!bs || !(b > 0) || b === 1 || !Number.isFinite(b)) throw new ToolError("The base must be above zero and not 1 (or write e).");
    return `log base ${bs}(${fmt(x)}) = ${fmt(Math.log(x) / Math.log(b), 12)}\n\nln = ${fmt(Math.log(x), 12)}\nlog10 = ${fmt(Math.log10(x), 12)}\nlog2 = ${fmt(Math.log2(x), 12)}`;
  });
export function modulo(sa: string, sn: string): string {
  const intRe = /^-?\d+$/;
  if (intRe.test(sa) && intRe.test(sn)) {
    const a = BigInt(sa), n = BigInt(sn);
    if (n === 0n) throw new ToolError("You cannot divide by zero.");
    const trunc = a % n, floored = ((trunc % n) + n) % n;
    const q = (a - floored) / n;
    return `${a} mod ${n} = ${floored}\nTruncated remainder (like % in code): ${trunc}\nQuotient (rounded down): ${q}`;
  }
  const a = Number(sa), n = Number(sn);
  if (!Number.isFinite(a) || !Number.isFinite(n)) throw new ToolError("Enter two numbers.");
  if (n === 0) throw new ToolError("You cannot divide by zero.");
  const trunc = a % n, floored = ((trunc % n) + n) % n;
  return `${fmt(a)} mod ${fmt(n)} = ${fmt(floored, 12)}\nTruncated remainder (like % in code): ${fmt(trunc, 12)}\nQuotient (rounded down): ${Math.floor(a / n)}`;
}
const moduloTool = mk("modulo-calculator", "Modulo Calculator", "Remainder of a division, for whole numbers of any size or decimals.", ["modulo", "mod", "remainder", "division", "%"],
  [TXT("a", "Dividend (a)", "17"), TXT("n", "Divisor (n)", "5")], (o) => modulo(optS(o, "a").trim().replace(/,/g, ""), optS(o, "n").trim().replace(/,/g, "")));
const quad = mk("quadratic-equation-solver", "Quadratic Equation Solver", "Solve a x² + b x + c = 0 with real or complex roots, discriminant and vertex.", ["quadratic", "equation", "roots", "discriminant", "algebra", "parabola"],
  [N("a", "a", 1), N("b", "b", -3), N("c", "c", 2)],
  (o) => {
    const q = quadratic(num(o, "a", "a"), num(o, "b", "b"), num(o, "c", "c"));
    return `${kv([["Discriminant", fmt(q.disc)], ["Result", q.kind], ...q.roots.map((r, i) => [`x${q.roots.length > 1 ? i + 1 : ""}`, r] as [string, string]), ["Vertex", `(${fmt(q.vertex.x)}, ${fmt(q.vertex.y)})`]])}`;
  });
const fractionTool = mk("fraction-calculator", "Fraction Calculator", "Add, subtract, multiply or divide fractions and mixed numbers, simplified exactly.", ["fraction", "mixed number", "simplify", "numerator", "denominator"],
  [TXT("a", "First fraction", "1/2", "3/4 or 1 1/2 or 0.75"), SEL("op", "Operation", "+", [["+", "Add (+)"], ["-", "Subtract (-)"], ["*", "Multiply (x)"], ["/", "Divide (÷)"]]), TXT("b", "Second fraction", "3/4")],
  (o) => {
    const a = parseFrac(optS(o, "a")), b = parseFrac(optS(o, "b")), op = optS(o, "op"), r = fracOp(a, op, b);
    const sym = op === "*" ? "x" : op === "/" ? "÷" : op;
    return `${fracStr(a)} ${sym} ${fracStr(b)} = ${fracStr(r)}\nMixed number: ${fracMixed(r)}\nDecimal: ${fracDecimal(r)}`;
  });
const proportionTool = mk("proportion-calculator", "Proportion Calculator", "Solve A / B = C / D for the one box you leave empty (or write x).", ["proportion", "cross multiply", "rule of three", "solve for x"],
  [TXT("a", "A", "2"), TXT("b", "B", "3"), TXT("c", "C", "10"), TXT("d", "D", "x")], (o) => proportion(optS(o, "a"), optS(o, "b"), optS(o, "c"), optS(o, "d")));
const romanTool = defineTool({
  id: "roman-numeral-converter", name: "Roman Numeral Converter", description: "Convert numbers 1 to 3999 to Roman numerals and back, one per line.",
  category: "utilities", keywords: ["roman", "numerals", "convert", "mcmxciv", "number"], accepts: { text: true }, processing: "local",
  options: [SEL("dir", "Direction", "auto", [["auto", "Detect automatically"], ["to", "Number to Roman"], ["from", "Roman to number"]])],
  async run(input, o) {
    const lines = needText(input, "a number or Roman numeral").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const dir = optS(o, "dir");
    return { text: lines.map((l) => { const toR = dir === "to" || (dir === "auto" && /^\d+$/.test(l)); return toR ? (/^\d+$/.test(l) ? toRoman(Number(l)) : (() => { throw new ToolError(`"${l}" is not a whole number.`); })()) : String(fromRoman(l)); }).join("\n") };
  },
});
export function parseDecimalString(raw: string) {
  const t = raw.trim().replace(/[,\s]/g, "");
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(t);
  if (!m) throw new ToolError("Enter a number using digits, like 1234 or -56.78.");
  return { neg: m[1] === "-", whole: BigInt(m[2]!), dec: m[3] ?? "" };
}
const wordsTool = mk("number-to-words-converter", "Number to Words", `Spell out numbers in English, up to ${MAX_WORD_DIGITS} digits, with decimals and negatives.`, ["number to words", "spell number", "numbers in words", "english", "write number"],
  [BOOL("british", "Use British \"and\" (one hundred and one)", false), BOOL("title", "Capitalise the first letter", false)],
  (o, input) => {
    const lines = needText(input, "a number").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return lines.map((l) => {
      const p = parseDecimalString(l);
      if (p.whole.toString().length > MAX_WORD_DIGITS) throw new ToolError(`That number is too long. I can say up to ${MAX_WORD_DIGITS} digits.`);
      let w = numberToWords(p.whole, optB(o, "british"));
      if (p.dec) w += " point " + [...p.dec].map((d) => numberToWords(BigInt(d))).join(" ");
      if (p.neg && (p.whole !== 0n || /[1-9]/.test(p.dec))) w = "minus " + w;
      return optB(o, "title") ? w.charAt(0).toUpperCase() + w.slice(1) : w;
    }).join("\n");
  }, { accepts: { text: true } });
const chequeTool = mk("amount-in-words-cheque-writer", "Amount in Words (Cheque Writer)", "Write a money amount in words for cheques. Rounds half up to the cent.", ["cheque", "check writer", "amount in words", "money in words", "rupees", "dollars"],
  [SEL("currency", "Currency", "USD", CUR_OPTS), SEL("style", "Style", "words", [["words", "Full words (… Dollars and Fifty-Six Cents)"], ["cheque", "Cheque style (… and 56/100)"]]), BOOL("indian", "Use lakh and crore", false), BOOL("only", "Add \"only\" at the end", true), BOOL("title", "Capitalise every word", true)],
  (o, input) => {
    const cents = parseCents(needText(input, "an amount"));
    return amountInWords(cents, { currency: optS(o, "currency"), style: optS(o, "style") as "words" | "cheque", indian: optB(o, "indian"), only: optB(o, "only"), title: optB(o, "title") });
  }, { accepts: { text: true }, alsoIn: ["business"] });
const bmiTool = mk("bmi-calculator", "BMI Calculator", "Body mass index with the WHO category and a healthy weight range for your height.", ["bmi", "body mass index", "weight", "health", "height"],
  [SEL("units", "Units", "metric", [["metric", "Metric (kg, cm)"], ["imperial", "Imperial (lb, inches)"]]), N("weight", "Weight (kg or lb)", 70, 0), N("height", "Height (cm or inches)", 175, 0)],
  (o) => {
    const imp = optS(o, "units") === "imperial";
    const kg = pos(o, "weight", "Weight") * (imp ? 0.45359237 : 1), m = pos(o, "height", "Height") * (imp ? 0.0254 : 0.01);
    if (m < 0.5 || m > 2.8) throw new ToolError("That height looks wrong. Use centimetres (or inches for imperial).");
    const b = bmi(kg, m), lo = 18.5 * m * m, hi = 24.9 * m * m;
    const wu = (v: number) => (imp ? `${fixed(v / 0.45359237, 1)} lb` : `${fixed(v, 1)} kg`);
    return `BMI ${fixed(b, 1)}: ${bmiCategory(b)}\nHealthy range for your height: ${wu(lo)} to ${wu(hi)} (BMI 18.5 to 24.9)\nBMI is a rough screening number. It ignores muscle, age and build.`;
  });
const tdee = mk("calorie-calculator-tdee", "Calorie Calculator (TDEE)", "Daily calories from the Mifflin-St Jeor formula and your activity level.", ["calories", "tdee", "bmr", "mifflin", "maintenance", "diet"],
  [SEL("sex", "Sex (the formula uses it)", "male", [["male", "Male"], ["female", "Female"]]), N("age", "Age (years)", 30, 10, 120, 1), SEL("units", "Units", "metric", [["metric", "Metric (kg, cm)"], ["imperial", "Imperial (lb, inches)"]]), N("weight", "Weight (kg or lb)", 80, 0), N("height", "Height (cm or inches)", 180, 0), SEL("activity", "Activity", "1.375", ACTIVITY.map(([v, l]) => [v, l] as [string, string]))],
  (o) => {
    const imp = optS(o, "units") === "imperial";
    const kg = pos(o, "weight", "Weight") * (imp ? 0.45359237 : 1), cm = pos(o, "height", "Height") * (imp ? 2.54 : 1), age = pos(o, "age", "Age");
    const bmr = mifflin(optS(o, "sex"), kg, cm, age), t = bmr * Number(optS(o, "activity"));
    return kv([["Resting burn (BMR)", `${Math.round(bmr)} kcal/day`], ["Maintenance (TDEE)", `${Math.round(t)} kcal/day`], ["Lose about 0.5 kg (1 lb) a week", `${Math.round(t - 500)} kcal/day`], ["Gain about 0.5 kg (1 lb) a week", `${Math.round(t + 500)} kcal/day`]]) + "\nThis is an estimate. It is not medical advice.";
  });
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const ageTool = mk("age-calculator", "Age Calculator", "Exact age in years, months and days, plus days to the next birthday.", ["age", "birthday", "date of birth", "years months days", "how old"],
  [TXT("birth", "Date of birth (YYYY-MM-DD)", "1990-01-01", "1990-05-15"), TXT("asOf", "Age on this date (blank = today)", "", "2025-01-31")],
  (o) => {
    const b = parseDate(optS(o, "birth"), "The date of birth"), asOf = parseDate(optS(o, "asOf").trim() || todayIso(), "The \"age on\" date");
    const a = ageBetween(b, asOf);
    return kv([["Age", `${plural(a.years, "year")}, ${plural(a.months, "month")}, ${plural(a.days, "day")}`], ["Total days lived", a.totalDays.toLocaleString("en-US")], ["Born on a", WEEKDAYS[b.getUTCDay()]!], ["Next birthday", a.daysUntil === 0 ? `Today (turning ${a.turning})` : `${longDate(a.nextBirthday)}, in ${plural(a.daysUntil, "day")} (turning ${a.turning})`], ["Age on", isoDate(asOf)]]) + (b.getUTCMonth() === 1 && b.getUTCDate() === 29 ? "\nLeap-day birthdays count on 28 February in other years." : "");
  });
const fuelCost = mk("fuel-cost-calculator", "Fuel Cost Calculator", "Fuel needed and trip cost from distance, fuel economy and price per unit.", ["fuel cost", "gas", "petrol", "mpg", "trip cost", "mileage"],
  [SEL("mode", "Fuel economy is given as", "l100", Object.entries(FUEL).map(([k, v]) => [k, v.label] as [string, string])), N("distance", "Distance (km, or miles for mpg)", 500, 0), N("eff", "Fuel economy", 8, 0, undefined, 0.1), N("price", "Price per litre or gallon", 1.5, 0, undefined, 0.01), BOOL("round", "Return trip (double it)", false)],
  (o) => {
    const mode = optS(o, "mode"), f = FUEL[mode]!, dist = pos(o, "distance", "Distance") * (optB(o, "round") ? 2 : 1), eff = pos(o, "eff", "Fuel economy"), price = nonneg(o, "price", "Price");
    const fuel = fuelNeeded(mode, dist, eff);
    return kv([["Distance", `${fmt(dist)} ${f.dist}`], ["Fuel needed", `${fixed(fuel, 2)} ${f.vol}`], ["Trip cost", money(fuel * price)], ["Cost per " + f.dist, money(fuel * price / dist)]]);
  });
const electricity = mk("electricity-cost-calculator", "Electricity Cost Calculator", "Running cost of an appliance per day, month and year from its watts and your tariff.", ["electricity", "power cost", "kwh", "appliance", "energy bill", "watts"],
  [N("watts", "Power use (watts)", 100, 0), N("hours", "Hours used per day", 10, 0, 24, 0.1), N("rate", "Price per kWh", 0.15, 0, undefined, 0.001), N("count", "Number of devices", 1, 1, 1000, 1)],
  (o) => {
    if (num(o, "hours", "Hours") > 24) throw new ToolError("A day only has 24 hours.");
    const kwh = pos(o, "watts", "Power") * nonneg(o, "hours", "Hours") * whole(o, "count", "Devices") / 1000, rate = nonneg(o, "rate", "Price");
    return table(["Period", "Energy (kWh)", "Cost"], [["Day", fmt(kwh, 8), money(kwh * rate)], ["30 days", fmt(kwh * 30, 8), money(kwh * 30 * rate)], ["365 days", fmt(kwh * 365, 8), money(kwh * 365 * rate)]]);
  });
const pace = mk("running-pace-calculator", "Running Pace Calculator", "Pace per km and mile, speed and race time predictions (Riegel formula).", ["running", "pace", "marathon", "5k", "race predictor", "speed"],
  [N("distance", "Distance", 10, 0.01, undefined, 0.01), SEL("unit", "Distance unit", "km", [["km", "Kilometres"], ["mi", "Miles"]]), TXT("time", "Time (h:mm:ss or mm:ss)", "50:00", "1:45:30")],
  (o) => {
    const km = pos(o, "distance", "Distance") * (optS(o, "unit") === "mi" ? 1.609344 : 1), secs = parseClock(optS(o, "time"));
    const rows: [string, string][] = [["Pace per km", clock(secs / km)], ["Pace per mile", clock(secs / (km / 1.609344))], ["Speed", `${fixed(km / (secs / 3600), 2)} km/h (${fixed(km / 1.609344 / (secs / 3600), 2)} mph)`]];
    const races: [string, number][] = [["5K", 5], ["10K", 10], ["Half marathon", 21.0975], ["Marathon", 42.195]];
    const preds = table(["Race", "Predicted time", "Pace per km"], races.map(([n, d]) => { const t = riegel(secs, km, d); return [n, clock(t), clock(t / d)]; }));
    return `${kv(rows)}\n\nPredictions from your time (Riegel formula, best for runs of 3 to 42 km; real results vary):\n${preds}`;
  });
const percentTool = mk("percentage-calculator", "Percentage Calculator", "Percent of, what percent, increase, decrease, change and difference.", ["percentage", "percent", "percent of", "increase", "decrease", "difference"],
  [SEL("mode", "Calculate", "of", [["of", "A% of B"], ["what", "A is what % of B"], ["increase", "B increased by A%"], ["decrease", "B decreased by A%"], ["change", "% change from A to B"], ["diff", "% difference between A and B"]]), N("a", "A", 15), N("b", "B", 200)],
  (o) => percentCalc(optS(o, "mode"), num(o, "a", "A"), num(o, "b", "B")));
const percentChange = mk("percentage-change-calculator", "Percentage Change", "Percent increase or decrease from an old value to a new one, and the way back.", ["percentage change", "percent increase", "percent decrease", "growth", "change"],
  [N("from", "Old value", 50), N("to", "New value", 75)], (o) => changeText(num(o, "from", "Old value"), num(o, "to", "New value")));

export const utilitiesATools: ToolDefinition[] = [
  sciCalcPro, sciCalc,
  converter("length-converter", "Length Converter", "Metres, kilometres, miles, feet, inches and more, one value per line.", ["length", "distance", "metres", "miles", "feet", "inches"], LENGTH_UNITS, "km", "mi"),
  converter("weight-converter", "Weight Converter", "Kilograms, pounds, ounces, stone, tonnes and more, one value per line.", ["weight", "mass", "kilograms", "pounds", "ounces", "stone"], WEIGHT_UNITS, "kg", "lb"),
  temperature,
  converter("speed-converter", "Speed Converter", "km/h, mph, m/s, knots, Mach and more, one value per line.", ["speed", "velocity", "mph", "km/h", "knots"], SPEED_UNITS, "kmh", "mph"),
  converter("area-converter", "Area Converter", "Square metres, feet, acres, hectares and more, one value per line.", ["area", "acres", "hectares", "square feet", "square metres"], AREA_UNITS, "m2", "ft2"),
  converter("volume-converter", "Volume Converter", "Litres, gallons (US and UK), cups, spoons and more, one value per line.", ["volume", "litres", "gallons", "cups", "ml", "capacity"], VOLUME_UNITS, "l", "gal"),
  converter("bytes-converter", "Bytes Converter", "Bits, bytes, KB/MB/GB (1,000s) and KiB/MiB/GiB (1,024s), one value per line.", ["bytes", "kilobytes", "megabytes", "gigabytes", "kibibytes", "storage"], BYTE_UNITS, "GB", "GiB", ["developer"]),
  percentTool, percentChange, ratioTool, compoundTool, cagr, loan, emi, discount, tip, resolution, simpleInterest, sip, inflation, savingsGoal, rule72, unitPrice, vat,
  average, weighted, prime, gcdLcm, factorialTool, expRoot, logTool, moduloTool, quad, fractionTool, splitBill, proportionTool, mortgage, romanTool, wordsTool, chequeTool,
  bmiTool, tdee, ageTool, fuelCost, electricity, pace,
];
void getText;
