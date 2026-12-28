import { ToolError, type ToolInput } from "@flick/core";
import { MAX_TEXT } from "../util";
import { csvCell, parseCsv } from "../developer";

// ---------- input ----------
/** Text from the text box, or from the first added file (UTF-8, BOM removed). */
export function inputText(input: ToolInput, what = "some data"): string {
  let t = input.text ?? "";
  if (!t.trim() && input.files?.length) t = new TextDecoder().decode(input.files[0]!.bytes);
  t = t.replace(/^﻿/, "");
  if (t.length > MAX_TEXT) throw new ToolError("That is more than 5 MB of text. Split it and try again.");
  if (!t.trim()) throw new ToolError(`Add ${what} first.`);
  return t;
}

/** Six decimals, without rounding tiny values to 0 or overflowing huge ones. */
export const fmt = (n: number) => {
  if (!Number.isFinite(n) || Math.abs(n) >= 1e15) return String(n);
  if (n !== 0 && Math.abs(n) < 1e-4) return String(Number(n.toPrecision(6)));
  return String(Math.round(n * 1e6) / 1e6);
};
// Loops, not Math.max(...list): spreading a few hundred thousand values overflows the stack.
export const maxOf = (a: Iterable<number>, start = -Infinity) => { for (const x of a) if (x > start) start = x; return start; };
export const minOf = (a: Iterable<number>, start = Infinity) => { for (const x of a) if (x < start) start = x; return start; };
const NUM_RE = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
export const isNum = (s: string) => NUM_RE.test(s.trim());

// ---------- CSV tables ----------
export interface Table { header: string[]; rows: string[][]; delim: string }

export function detectDelimiter(text: string): string {
  const line = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0, "|": 0 };
  let q = false;
  for (const c of line) { if (c === '"') q = !q; else if (!q && c in counts) counts[c]!++; }
  let best = ",", n = 0;
  for (const [d, c] of Object.entries(counts)) if (c > n) { best = d; n = c; }
  return best;
}

export const DELIM_NAMES: Record<string, string> = { ",": "comma", ";": "semicolon", "\t": "tab", "|": "pipe" };

export function readCsv(text: string, delimiter = "auto", hasHeader = true): Table {
  const delim = delimiter === "auto" ? detectDelimiter(text) : delimiter;
  const all = parseCsv(text, delim);
  if (!all.length) throw new ToolError("No rows found.");
  return normalise(hasHeader ? { header: all[0]!, rows: all.slice(1), delim } : { header: [], rows: all, delim });
}

/** Make every row as wide as the widest, naming any unnamed columns "column N". */
export function normalise(t: Table): Table {
  const w = maxOf(t.rows.map((r) => r.length), t.header.length);
  const header = Array.from({ length: w }, (_, i) => t.header[i] || `column ${i + 1}`);
  return { header, rows: t.rows.map((r) => Array.from({ length: w }, (_, i) => r[i] ?? "")), delim: t.delim };
}

export function writeCsv(header: string[], rows: string[][], delim = ",", eol = "\n", quoteAll = false): string {
  const cell = (v: string) => (quoteAll ? `"${v.replace(/"/g, '""')}"` : csvCell(v, delim));
  return [header, ...rows].map((r) => r.map(cell).join(delim)).join(eol);
}

export function findCol(header: string[], ref: string): number {
  const r = ref.trim();
  if (!r) throw new ToolError("Name a column (or its number, counting from 1).");
  let i = header.findIndex((h) => h === r);
  if (i < 0) i = header.findIndex((h) => h.trim().toLowerCase() === r.toLowerCase());
  if (i < 0 && /^\d+$/.test(r) && Number(r) >= 1 && Number(r) <= header.length) i = Number(r) - 1;
  if (i < 0) throw new ToolError(`There is no column called "${r}". Columns are: ${header.join(", ")}.`);
  return i;
}

export function trimTable(t: Table): Table {
  return { ...t, header: t.header.map((h) => h.trim()), rows: t.rows.map((r) => r.map((c) => c.trim())) };
}

export function dedupeRows(rows: string[][], ignoreCase = false): { rows: string[][]; removed: number; groups: { row: string[]; count: number }[] } {
  const seen = new Map<string, { row: string[]; count: number }>();
  for (const r of rows) {
    const k = JSON.stringify(ignoreCase ? r.map((c) => c.toLowerCase()) : r), e = seen.get(k);
    if (e) e.count++; else seen.set(k, { row: r, count: 1 });
  }
  const groups = [...seen.values()];
  return { rows: groups.map((g) => g.row), removed: rows.length - groups.length, groups: groups.filter((g) => g.count > 1) };
}

export function sortRows(rows: string[][], col: number, desc = false): string[][] {
  const vals = rows.map((r) => r[col] ?? "").filter((v) => v.trim() !== "");
  const numeric = vals.length > 0 && vals.every(isNum);
  const cmp = (a: string, b: string) => (numeric ? compareNumbers(a, b) : a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  return rows.map((r, i) => [r, i] as const).sort(([a, ai], [b, bi]) => {
    const x = a[col] ?? "", y = b[col] ?? "";
    if (x.trim() === "" || y.trim() === "") return x.trim() === y.trim() ? ai - bi : x.trim() === "" ? 1 : -1; // blanks last
    return (desc ? -1 : 1) * cmp(x, y) || ai - bi;
  }).map(([r]) => r);
}

/** Compare two numeric strings; long whole numbers (IDs) are compared exactly. */
export function compareNumbers(a: string, b: string): number {
  const x = a.trim(), y = b.trim(), whole = /^[-+]?\d+$/;
  if ((x.length > 15 || y.length > 15) && whole.test(x) && whole.test(y)) {
    const p = BigInt(x), q = BigInt(y);
    return p < q ? -1 : p > q ? 1 : 0;
  }
  return Number(x) - Number(y);
}

/** One condition per line, e.g. `age > 30`, `"first name" contains ann`, `email notempty`. All must match. */
export function parseFilter(expr: string, header: string[]): (row: string[]) => boolean {
  const preds = expr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => parseCondition(line, header));
  return (row) => preds.every((p) => p(row));
}
function parseCondition(line: string, header: string[]): (row: string[]) => boolean {
  let colRef = "", rest = "";
  const q = line[0];
  if (q === '"' || q === "'") {
    const end = line.indexOf(q, 1);
    if (end < 0) throw new ToolError(`The filter "${line}" has an unclosed quote.`);
    colRef = line.slice(1, end); rest = line.slice(end + 1).trim();
  } else {
    const lower = line.toLowerCase();
    const h = [...header].sort((a, b) => b.length - a.length).find((x) => {
      if (!x || !lower.startsWith(x.toLowerCase())) return false;
      const nx = line[x.length];
      return nx === undefined || /[\s=!<>]/.test(nx);
    });
    if (h) { colRef = h; rest = line.slice(h.length).trim(); }
    else { const m = /^([^\s=!<>]+)\s*(.*)$/.exec(line)!; colRef = m[1]!; rest = m[2]!; }
  }
  const ci = findCol(header, colRef);
  const unq = (s: string) => { const v = s.trim(); return /^(["']).*\1$/.test(v) && v.length >= 2 ? v.slice(1, -1) : v; };
  let m = /^(!=|>=|<=|==|=|>|<)\s*(.*)$/.exec(rest);
  if (m) {
    const op = m[1]!, val = unq(m[2]!);
    return (r) => {
      const c = (r[ci] ?? "").trim();
      const num = isNum(c) && isNum(val);
      const d = num ? compareNumbers(c, val) : c.toLowerCase() === val.toLowerCase() ? 0 : c.toLowerCase() < val.toLowerCase() ? -1 : 1;
      if (op === "=" || op === "==") return d === 0;
      if (op === "!=") return d !== 0;
      // "age > 30" must not match an empty cell or a word just because it sorts after "30".
      if (!c || (isNum(val) && !num)) return false;
      return op === ">" ? d > 0 : op === "<" ? d < 0 : op === ">=" ? d >= 0 : d <= 0;
    };
  }
  m = /^(contains|notcontains|startswith|endswith)\s+(.*)$/i.exec(rest);
  if (m) {
    const op = m[1]!.toLowerCase(), val = unq(m[2]!).toLowerCase();
    return (r) => {
      const c = (r[ci] ?? "").toLowerCase();
      return op === "contains" ? c.includes(val) : op === "notcontains" ? !c.includes(val) : op === "startswith" ? c.startsWith(val) : c.endsWith(val);
    };
  }
  if (/^(empty|isempty)$/i.test(rest)) return (r) => (r[ci] ?? "").trim() === "";
  if (/^(notempty|isnotempty)$/i.test(rest)) return (r) => (r[ci] ?? "").trim() !== "";
  throw new ToolError(`Could not read the filter "${line}". Try something like: age > 30, or name contains ann.`);
}

export function splitColumn(t: Table, col: number, sep: string, maxParts = 0, keep = false): Table {
  if (!sep) throw new ToolError("Enter the character(s) to split on.");
  const parts = t.rows.map((r) => {
    const all = (r[col] ?? "").split(sep);
    if (maxParts > 1 && all.length > maxParts) return [...all.slice(0, maxParts - 1), all.slice(maxParts - 1).join(sep)];
    return all;
  });
  const n = maxOf(parts.map((p) => p.length), 1);
  const names = Array.from({ length: n }, (_, i) => `${t.header[col]} ${i + 1}`);
  const header = [...t.header.slice(0, col), ...(keep ? [t.header[col]!] : []), ...names, ...t.header.slice(col + 1)];
  const rows = t.rows.map((r, ri) => [...r.slice(0, col), ...(keep ? [r[col] ?? ""] : []), ...Array.from({ length: n }, (_, i) => parts[ri]![i] ?? "").map((x) => x.trim()), ...r.slice(col + 1)]);
  return { ...t, header, rows };
}

export function mergeColumns(t: Table, cols: number[], sep: string, name: string, keep = false): Table {
  if (cols.length < 2) throw new ToolError("Pick at least two columns to join.");
  const first = Math.min(...cols), set = new Set(cols);
  const join = (r: string[]) => cols.map((c) => r[c] ?? "").filter((v) => v !== "").join(sep);
  const build = (r: string[], merged: string) => {
    const out: string[] = [];
    r.forEach((v, i) => {
      if (i === first) { if (keep) out.push(v); out.push(merged); }
      else if (!set.has(i) || keep) out.push(v);
    });
    return out;
  };
  const header = build(t.header, name);
  return { ...t, header, rows: t.rows.map((r) => build(r, join(r))) };
}

export function dropEmptyColumns(t: Table): { table: Table; dropped: string[] } {
  const keep = t.header.map((_, i) => t.rows.some((r) => (r[i] ?? "").trim() !== ""));
  return {
    table: { ...t, header: t.header.filter((_, i) => keep[i]), rows: t.rows.map((r) => r.filter((_, i) => keep[i])) },
    dropped: t.header.filter((_, i) => !keep[i]),
  };
}

export function parseRenames(spec: string, header: string[]): string[] {
  const out = [...header];
  for (const line of spec.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const i = line.indexOf("=");
    if (i < 1) throw new ToolError(`Rename lines look like old=new. "${line}" does not.`);
    out[findCol(header, line.slice(0, i))] = line.slice(i + 1).trim();
  }
  return out;
}

// ---------- column typing ----------
export type ValType = "integer" | "number" | "boolean" | "date" | "text";
const DATE_RE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
export function valType(s: string): ValType {
  const v = s.trim();
  if (/^[-+]?\d+$/.test(v) && Number.isFinite(Number(v))) return "integer";
  if (isNum(v) && Number.isFinite(Number(v))) return "number";
  if (/^(true|false)$/i.test(v)) return "boolean";
  if (DATE_RE.test(v) && !Number.isNaN(Date.parse(v.replace(" ", "T")))) return "date";
  return "text";
}
export function columnType(values: string[]): ValType | "empty" | "mixed" {
  const ts = new Set(values.filter((v) => v.trim() !== "").map(valType));
  if (!ts.size) return "empty";
  if (ts.size === 1) return [...ts][0]!;
  if (ts.size === 2 && ts.has("integer") && ts.has("number")) return "number";
  return "mixed";
}

// ---------- statistics ----------
export function parseNumbers(text: string): number[] {
  const toks = text.split(/[\s,;]+/).filter(Boolean);
  if (!toks.length) throw new ToolError("Add some numbers first, separated by spaces, commas or new lines.");
  return toks.map((t) => {
    if (!isNum(t) || !Number.isFinite(Number(t))) throw new ToolError(`"${t}" is not a number. Use only numbers separated by spaces, commas or new lines.`);
    return Number(t);
  });
}
export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const idx = ((sorted.length - 1) * p) / 100, lo = Math.floor(idx), hi = Math.ceil(idx);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (idx - lo);
}
export interface Stats {
  n: number; sum: number; min: number; max: number; mean: number; median: number; mode: number[]; modeCount: number;
  q1: number; q3: number; iqr: number; varianceSample: number; variancePop: number; stdevSample: number; stdevPop: number;
  outliers: number[]; sorted: number[]; lowFence: number; highFence: number;
}
export function describeNumbers(nums: number[]): Stats {
  const sorted = [...nums].sort((a, b) => a - b), n = sorted.length;
  const sum = sorted.reduce((a, b) => a + b, 0), mean = sum / n;
  const ss = sorted.reduce((a, b) => a + (b - mean) ** 2, 0);
  const counts = new Map<number, number>();
  for (const x of sorted) counts.set(x, (counts.get(x) ?? 0) + 1);
  const modeCount = maxOf(counts.values());
  const q1 = percentile(sorted, 25), q3 = percentile(sorted, 75), iqr = q3 - q1;
  const lowFence = q1 - 1.5 * iqr, highFence = q3 + 1.5 * iqr;
  return {
    n, sum, min: sorted[0]!, max: sorted[n - 1]!, mean, median: percentile(sorted, 50),
    mode: modeCount > 1 ? [...counts].filter(([, c]) => c === modeCount).map(([v]) => v) : [], modeCount,
    q1, q3, iqr, varianceSample: n > 1 ? ss / (n - 1) : NaN, variancePop: ss / n,
    stdevSample: n > 1 ? Math.sqrt(ss / (n - 1)) : NaN, stdevPop: Math.sqrt(ss / n),
    outliers: sorted.filter((x) => x < lowFence || x > highFence), sorted, lowFence, highFence,
  };
}
export function histogramBins(nums: number[], bins: number): { lo: number; hi: number; counts: number[] } {
  const lo = minOf(nums), hi = maxOf(nums);
  if (lo === hi) return { lo, hi, counts: [nums.length] };
  const counts = new Array<number>(bins).fill(0), w = (hi - lo) / bins;
  for (const x of nums) counts[Math.min(bins - 1, Math.floor((x - lo) / w))]!++;
  return { lo, hi, counts };
}

// ---------- JSON helpers ----------
/** Finds the first syntax error in a JSON document, or null if there is none. */
export function jsonErrorAt(s: string): { pos: number; msg: string } | null {
  let i = 0;
  const err = (msg: string, p = i): never => { throw { pos: p, msg }; };
  const ws = () => { while (i < s.length && " \t\n\r".includes(s[i]!)) i++; };
  const str = () => {
    const start = i; i++;
    for (;;) {
      const c = s[i];
      if (c === undefined) err("The string is never closed (missing closing \")", start);
      if (c === '"') { i++; return; }
      if (c! < " ") err("A line break or control character inside a string must be escaped");
      if (c === "\\") {
        const e = s[i + 1];
        if (e === "u") { if (!/^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) err("A \\u escape needs four hex digits", i); i += 6; }
        else if (e !== undefined && '"\\/bfnrt'.includes(e)) i += 2;
        else err(`Invalid escape "\\${e ?? ""}" in string`, i);
      } else i++;
    }
  };
  const num = /-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/y;
  const val = (): void => {
    ws();
    const c = s[i];
    if (c === undefined) err("The JSON ends too early");
    if (c === "{") {
      i++; ws();
      if (s[i] === "}") { i++; return; }
      for (;;) {
        ws();
        if (s[i] !== '"') err(s[i] === undefined ? "The JSON ends too early" : s[i] === "," ? "There is an extra comma here" : s[i] === "}" ? "There is an extra comma before this }" : "Expected a property name in double quotes");
        str(); ws();
        if (s[i] !== ":") err("Expected ':' after the property name");
        i++; val(); ws();
        if (s[i] === ",") { i++; continue; }
        if (s[i] === "}") { i++; return; }
        err(s[i] === undefined ? "The JSON ends too early" : "Expected ',' or '}' (is a comma missing?)");
      }
    }
    if (c === "[") {
      i++; ws();
      if (s[i] === "]") { i++; return; }
      for (;;) {
        ws(); if (s[i] === ",") err("There is an extra comma here"); if (s[i] === "]") err("There is an extra comma before this ]");
        val(); ws();
        if (s[i] === ",") { i++; continue; }
        if (s[i] === "]") { i++; return; }
        err(s[i] === undefined ? "The JSON ends too early" : "Expected ',' or ']' (is a comma missing?)");
      }
    }
    if (c === '"') return str();
    for (const lit of ["true", "false", "null"]) if (s.startsWith(lit, i)) { i += lit.length; return; }
    num.lastIndex = i;
    const m = num.exec(s);
    if (m && m[0]) { i += m[0].length; return; }
    err(c === "'" ? "Strings need double quotes, not single quotes" : `Unexpected character '${c}'`);
  };
  try {
    val(); ws();
    if (i < s.length) err("Unexpected extra content after the JSON value");
  } catch (e) {
    if (e && typeof e === "object" && "pos" in e) return e as { pos: number; msg: string };
    throw e;
  }
  return null;
}
export function lineCol(s: string, pos: number): { line: number; col: number } {
  const before = s.slice(0, pos), nl = before.lastIndexOf("\n");
  return { line: before.split("\n").length, col: pos - nl };
}
export function jsonErrorMessage(s: string, e: { pos: number; msg: string }): string {
  const { line, col } = lineCol(s, e.pos);
  const src = s.split("\n")[line - 1] ?? "";
  const shown = src.length > 100 ? src.slice(Math.max(0, col - 40), col + 40) : src;
  const off = src.length > 100 ? Math.min(col - 1, 40) : col - 1;
  return `Line ${line}, column ${col}: ${e.msg}.\n${shown.replace(/\r$/, "")}\n${" ".repeat(Math.max(0, off))}^`;
}
/** Parse JSON, throwing a friendly error with line and column. */
export function parseJson(s: string): unknown {
  try { return JSON.parse(s); } catch (e) {
    const at = jsonErrorAt(s);
    throw new ToolError(`That is not valid JSON. ${at ? jsonErrorMessage(s, at) : (e as Error).message}`);
  }
}
// ---------- long numbers ----------
// JSON.parse rounds numbers past 2^53. Tools that write JSON back out swap such numbers for
// marked strings first, then put the original digits back.
const BIG = "\u0001n:";
const TOKEN = /"[^"\\]*(?:\\.[^"\\]*)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
const unsafe = (t: string) =>
  /^-?\d+$/.test(t) ? !Number.isSafeInteger(Number(t)) : !Number.isFinite(Number(t)) || t.split(/[eE]/)[0]!.replace(/^-?[0.]*|\./g, "").length > 17;
export function parseJsonExact(s: string): unknown {
  const v = parseJson(s);
  if (!/\d{16}|\d[eE]\+?\d{3}|\.\d{15}/.test(s)) return v;
  return JSON.parse(s.replace(TOKEN, (t) => (t[0] !== '"' && unsafe(t) ? JSON.stringify(BIG + t) : t)));
}
export const bigDigits = (v: unknown): string | null => (typeof v === "string" && v.startsWith(BIG) ? v.slice(BIG.length) : null);
export const toJson = (v: unknown, indent?: string | number): string =>
  JSON.stringify(v, null, indent).replace(/"\\u0001n:([-+0-9.eE]+)"/g, "$1");

export const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
export const jsonKind = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
export const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

export function sortKeysDeep(v: unknown, deep: boolean, desc: boolean): unknown {
  if (Array.isArray(v)) return deep ? v.map((x) => sortKeysDeep(x, deep, desc)) : v;
  if (isObj(v)) {
    const keys = Object.keys(v).sort((a, b) => (desc ? -1 : 1) * a.localeCompare(b));
    return Object.fromEntries(keys.map((k) => [k, deep ? sortKeysDeep(v[k], deep, desc) : v[k]]));
  }
  return v;
}

export function flattenJson(v: unknown, delim = ".", bracket = false): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null); // "__proto__" is a normal key here
  const put = (k: string, x: unknown) => {
    if (k in out) throw new ToolError(`Two different values would both get the key "${k}". Try joining keys with a different character.`);
    out[k] = x;
  };
  const walk = (x: unknown, path: string) => {
    if (Array.isArray(x) && x.length) x.forEach((y, i) => walk(y, bracket ? `${path}[${i}]` : path ? `${path}${delim}${i}` : String(i)));
    else if (isObj(x) && Object.keys(x).length) for (const [k, y] of Object.entries(x)) walk(y, path ? `${path}${delim}${k}` : k);
    else put(path, x);
  };
  if (!Array.isArray(v) && !isObj(v)) throw new ToolError("Flatten needs a JSON object or array at the top level.");
  if (Object.keys(v as object).length) walk(v, "");
  return out;
}
export function unflattenJson(flat: Record<string, unknown>, delim = "."): unknown {
  // Containers have no prototype, so keys like "__proto__" or "constructor" are just keys.
  const root: Record<string, unknown> = Object.create(null);
  const toSegs = (key: string): string[] => {
    const segs: string[] = [];
    for (const part of delim ? key.split(delim) : [key]) {
      const m = /^(.*?)((?:\[\d+\])+)$/.exec(part);
      if (m && m[1] !== undefined) { if (m[1]) segs.push(m[1]); for (const b of m[2]!.matchAll(/\[(\d+)\]/g)) segs.push(b[1]!); }
      else segs.push(part);
    }
    return segs;
  };
  for (const [key, value] of Object.entries(flat)) {
    const segs = toSegs(key);
    let cur: any = root;
    segs.forEach((s, i) => {
      if (i === segs.length - 1) {
        if (cur[s] !== undefined) throw new ToolError(`The key "${key}" clashes with other keys that go deeper or name the same place.`);
        cur[s] = value;
      } else {
        if (cur[s] === undefined) cur[s] = Object.create(null);
        else if (typeof cur[s] !== "object" || cur[s] === null || Array.isArray(cur[s])) throw new ToolError(`The key "${key}" clashes with "${segs.slice(0, i + 1).join(delim)}", which already holds a value.`);
        cur = cur[s];
      }
    });
  }
  const fix = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(fix);
    if (isObj(x)) {
      const keys = Object.keys(x);
      if (keys.length && keys.every((k) => /^\d+$/.test(k)) && keys.sort((a, b) => +a - +b).every((k, i) => +k === i)) return keys.map((k) => fix(x[k]));
      return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, fix(y)]));
    }
    return x;
  };
  return fix(root);
}

export function jsonRows(v: unknown): Record<string, unknown>[] {
  const arr = Array.isArray(v) ? v : [v];
  if (!arr.length) throw new ToolError("The array is empty, so there is nothing to convert.");
  if (arr.some((r) => !isObj(r))) throw new ToolError('Expected an array of objects, like [{"a":1}].');
  return arr as Record<string, unknown>[];
}
export const jsonColumns = (rows: Record<string, unknown>[]) => [...new Set(rows.flatMap((r) => Object.keys(r)))];
export const cellString = (v: unknown) => (v == null ? "" : typeof v === "object" ? toJson(v) : bigDigits(v) ?? String(v));
/** A row's own value for a column; never something inherited such as "constructor". */
export const field = (r: Record<string, unknown>, k: string) => (has(r, k) ? r[k] : undefined);

export interface DiffEntry { kind: "added" | "removed" | "changed"; path: string; a?: unknown; b?: unknown }
export function diffJson(a: unknown, b: unknown, path = "$"): DiffEntry[] {
  if (isObj(a) && isObj(b)) {
    const out: DiffEntry[] = [];
    for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      const p = `${path}.${k}`;
      if (!has(b, k)) out.push({ kind: "removed", path: p, a: a[k] });
      else if (!has(a, k)) out.push({ kind: "added", path: p, b: b[k] });
      else out.push(...diffJson(a[k], b[k], p));
    }
    return out;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const out: DiffEntry[] = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (i >= b.length) out.push({ kind: "removed", path: `${path}[${i}]`, a: a[i] });
      else if (i >= a.length) out.push({ kind: "added", path: `${path}[${i}]`, b: b[i] });
      else out.push(...diffJson(a[i], b[i], `${path}[${i}]`));
    }
    return out;
  }
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [{ kind: "changed", path, a, b }];
}

// ---------- JSON viewer ----------
export function viewJson(v: unknown, maxDepth = 0, maxStr = 60): string[] {
  const short = (s: string) => (s.length > maxStr ? s.slice(0, maxStr) + "…" : s);
  const label = (k: string, x: unknown): string => {
    const pre = k ? `${k}` : "$";
    if (Array.isArray(x)) return `${pre} [array, ${x.length} item${x.length === 1 ? "" : "s"}]`;
    if (isObj(x)) { const n = Object.keys(x).length; return `${pre} {object, ${n} key${n === 1 ? "" : "s"}}`; }
    const big = bigDigits(x);
    if (big !== null) return `${pre}: ${big}`;
    return `${pre}: ${typeof x === "string" ? JSON.stringify(short(x)) : JSON.stringify(x)}`;
  };
  const lines = [label("", v)];
  const walk = (x: unknown, prefix: string, depth: number) => {
    const entries: [string, unknown][] = Array.isArray(x) ? x.map((y, i) => [`[${i}]`, y]) : Object.entries(x as object);
    entries.forEach(([k, y], i) => {
      const last = i === entries.length - 1;
      let line = prefix + (last ? "└─ " : "├─ ") + label(k, y);
      const container = y !== null && typeof y === "object";
      if (container && (maxDepth === 0 || depth < maxDepth)) { lines.push(line); walk(y, prefix + (last ? "   " : "│  "), depth + 1); }
      else { if (container && Object.keys(y as object).length) line += " …"; lines.push(line); }
    });
  };
  if (v !== null && typeof v === "object" && (maxDepth === 0 || maxDepth >= 1)) walk(v, "", 1);
  return lines;
}

// ---------- shape inference (schema + TypeScript) ----------
export interface Shape { types: Set<string>; props?: Map<string, Shape>; seen?: Map<string, number>; objs: number; items?: Shape }
export function shapeOf(v: unknown): Shape {
  if (v === null) return { types: new Set(["null"]), objs: 0 };
  if (Array.isArray(v)) {
    let items: Shape | undefined;
    for (const x of v) items = items ? mergeShape(items, shapeOf(x)) : shapeOf(x);
    return { types: new Set(["array"]), objs: 0, items };
  }
  if (typeof v === "object") {
    const props = new Map<string, Shape>(), seen = new Map<string, number>();
    for (const [k, x] of Object.entries(v as object)) { props.set(k, shapeOf(x)); seen.set(k, 1); }
    return { types: new Set(["object"]), props, seen, objs: 1 };
  }
  if (typeof v === "number") return { types: new Set([Number.isInteger(v) ? "integer" : "number"]), objs: 0 };
  return { types: new Set([typeof v]), objs: 0 };
}
export function mergeShape(a: Shape, b: Shape): Shape {
  const types = new Set([...a.types, ...b.types]);
  if (types.has("number")) types.delete("integer");
  const out: Shape = { types, objs: a.objs + b.objs };
  if (a.props || b.props) {
    out.props = new Map(); out.seen = new Map();
    for (const k of new Set([...(a.props?.keys() ?? []), ...(b.props?.keys() ?? [])])) {
      const x = a.props?.get(k), y = b.props?.get(k);
      out.props.set(k, x && y ? mergeShape(x, y) : (x ?? y)!);
      out.seen.set(k, (a.seen?.get(k) ?? 0) + (b.seen?.get(k) ?? 0));
    }
  }
  if (a.items || b.items) out.items = a.items && b.items ? mergeShape(a.items, b.items) : (a.items ?? b.items);
  return out;
}
export function schemaOf(s: Shape): Record<string, unknown> {
  const types = [...s.types].sort(), out: Record<string, unknown> = { type: types.length === 1 ? types[0] : types };
  if (s.props) {
    out.properties = Object.fromEntries([...s.props].map(([k, x]) => [k, schemaOf(x)]));
    const req = [...s.props.keys()].filter((k) => s.seen!.get(k) === s.objs);
    if (req.length) out.required = req;
  }
  if (s.types.has("array")) out.items = s.items ? schemaOf(s.items) : {};
  return out;
}
const pascal = (s: string) => s.replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ").filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join("") || "Item";
const singular = (s: string) => (/ies$/i.test(s) ? s.slice(0, -3) + "y" : /(ss|us)$/i.test(s) ? s : /s$/i.test(s) && s.length > 1 ? s.slice(0, -1) : s);
const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
/** TypeScript declarations for a sample's shape. A root object becomes `interface <rootName>`. */
export function tsFromShape(root: Shape, rootName = "Root"): string {
  const names = new Set<string>(), decls: string[] = [];
  const claim = (hint: string) => {
    let base = pascal(hint), n = base, i = 2;
    if (/^\d/.test(n)) n = base = "T" + n;
    while (names.has(n)) n = base + i++;
    names.add(n); return n;
  };
  const ty = (s: Shape, hint: string, rootObj = false): string => {
    const parts: string[] = [];
    for (const t of s.types) {
      if (t === "integer" || t === "number") parts.push("number");
      else if (t === "string" || t === "boolean" || t === "null") parts.push(t);
      else if (t === "object") {
        const name = rootObj ? claim(hint) : claim(hint);
        const lines = [...s.props!].map(([k, p]) => `  ${IDENT.test(k) ? k : JSON.stringify(k)}${s.seen!.get(k)! < s.objs ? "?" : ""}: ${ty(p, k)};`);
        decls.push(`export interface ${name} {\n${lines.join("\n")}\n}`);
        parts.push(name);
      } else if (t === "array") {
        if (!s.items) parts.push("unknown[]");
        else {
          let h = singular(hint); if (h === hint) h = hint + "Item";
          const inner = ty(s.items, h);
          parts.push(inner.includes("|") ? `(${inner})[]` : `${inner}[]`);
        }
      } else parts.push("unknown");
    }
    return [...new Set(parts)].join(" | ") || "unknown";
  };
  const name = pascal(rootName);
  if (root.types.size === 1 && root.types.has("object")) { ty(root, name, true); return decls.reverse().join("\n\n"); }
  names.add(name);
  const t = ty(root, name);
  return [...decls.reverse(), `export type ${name} = ${t};`].join("\n\n");
}

// ---------- SQL ----------
export type Dialect = "postgres" | "mysql" | "sqlite" | "ansi";
export type SqlType = "integer" | "number" | "boolean" | "text";
const INT64 = 9223372036854775807n;
const fitsInt64 = (s: string) => { const n = BigInt(s); return n <= INT64 && n >= -INT64 - 1n; };
export interface SqlCol { name: string; type: SqlType }
const SQL_TYPES: Record<Dialect, Record<SqlType, string>> = {
  postgres: { integer: "BIGINT", number: "DOUBLE PRECISION", boolean: "BOOLEAN", text: "TEXT" },
  mysql: { integer: "BIGINT", number: "DOUBLE", boolean: "BOOLEAN", text: "TEXT" },
  sqlite: { integer: "INTEGER", number: "REAL", boolean: "INTEGER", text: "TEXT" },
  ansi: { integer: "BIGINT", number: "DOUBLE PRECISION", boolean: "BOOLEAN", text: "VARCHAR" },
};
export const quoteIdent = (d: Dialect, n: string) => (d === "mysql" ? "`" + n.replace(/`/g, "``") + "`" : '"' + n.replace(/"/g, '""') + '"');
export function sqlColumnType(values: (string | null)[]): SqlType {
  const v = values.filter((x): x is string => x !== null && x.trim() !== "").map((x) => x.trim());
  if (!v.length) return "text";
  // Whole numbers too big for BIGINT stay text: a float column would change their digits.
  if (v.every((x) => /^-?(0|[1-9]\d*)$/.test(x))) return v.every(fitsInt64) ? "integer" : "text";
  if (v.every((x) => isNum(x) && !/^[-+]?0\d/.test(x) && Number.isFinite(Number(x)))) return "number";
  if (v.every((x) => /^(true|false)$/i.test(x))) return "boolean";
  return "text";
}
export function buildSql(table: string, cols: SqlCol[], rows: (string | null)[][], o: { dialect: Dialect; create: boolean; batch: number; emptyNull: boolean }): string {
  const t = table.trim();
  if (!t) throw new ToolError("Enter a table name.");
  if (!cols.length) throw new ToolError("There are no columns to write.");
  const q = (n: string) => quoteIdent(o.dialect, n);
  const lit = (v: string | null, type: SqlType): string => {
    if (v === null) return "NULL";
    if (type === "text") {
      if (v === "" && o.emptyNull) return "NULL";
      return "'" + (o.dialect === "mysql" ? v.replace(/\\/g, "\\\\") : v).replace(/'/g, "''") + "'";
    }
    const s = v.trim();
    if (s === "") return "NULL";
    if (type === "boolean") { const b = /^true$/i.test(s); return o.dialect === "sqlite" ? (b ? "1" : "0") : b ? "TRUE" : "FALSE"; }
    return s.replace(/^\+/, "");
  };
  const out: string[] = [];
  if (o.create) out.push(`CREATE TABLE ${q(t)} (\n${cols.map((c) => `  ${q(c.name)} ${SQL_TYPES[o.dialect][c.type]}`).join(",\n")}\n);`);
  const head = `INSERT INTO ${q(t)} (${cols.map((c) => q(c.name)).join(", ")}) VALUES`;
  const size = Math.max(1, Math.floor(o.batch) || 1);
  for (let i = 0; i < rows.length; i += size) {
    const vals = rows.slice(i, i + size).map((r) => `  (${cols.map((c, j) => lit(r[j] ?? null, c.type)).join(", ")})`);
    out.push(`${head}\n${vals.join(",\n")};`);
  }
  return out.join("\n\n");
}
export function uniqueColumnNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((n, i) => {
    let base = n.trim() || `column_${i + 1}`, x = base, k = 2;
    while (used.has(x.toLowerCase())) x = `${base}_${k++}`;
    used.add(x.toLowerCase()); return x;
  });
}
