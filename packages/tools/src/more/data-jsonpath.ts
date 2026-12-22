import { ToolError } from "@flick/core";
import { has, isObj } from "./data-lib";

type Sel =
  | { t: "name"; name: string }
  | { t: "index"; i: number }
  | { t: "wild" }
  | { t: "slice"; a?: number; b?: number; step: number }
  | { t: "union"; items: (string | number)[] }
  | { t: "filter"; expr: string };
interface Seg { rec: boolean; sel: Sel }
export interface Match { path: string; value: unknown }

const fail = (msg: string): never => { throw new ToolError(`JSONPath problem: ${msg}`); };

export function parsePath(p: string): Seg[] {
  const s = p.trim();
  if (s[0] !== "$") fail('a path must start with "$", for example $.store.book[0].');
  const segs: Seg[] = [];
  let i = 1;
  const bracket = (rec: boolean) => {
    // s[i] === "["
    let j = i + 1, depth = 1, q = "";
    for (; j < s.length; j++) {
      const c = s[j]!;
      if (q) { if (c === "\\") j++; else if (c === q) q = ""; }
      else if (c === "'" || c === '"') q = c;
      else if (c === "[") depth++;
      else if (c === "]" && --depth === 0) break;
    }
    if (depth !== 0) fail("a [ is never closed.");
    const inner = s.slice(i + 1, j).trim();
    i = j + 1;
    if (inner === "*") return segs.push({ rec, sel: { t: "wild" } });
    if (inner.startsWith("?")) {
      const m = /^\?\s*\((.*)\)$/s.exec(inner);
      if (!m) fail("a filter looks like [?(@.price < 10)].");
      return segs.push({ rec, sel: { t: "filter", expr: m![1]! } });
    }
    const items = splitTop(inner).map((x) => {
      const v = x.trim();
      if (/^(['"]).*\1$/s.test(v) && v.length >= 2) return v.slice(1, -1).replace(/\\(.)/g, "$1");
      if (/^-?\d+$/.test(v)) return Number(v);
      return fail(`cannot read "${v}" inside [ ].`);
    });
    if (items.length === 1 && typeof items[0] === "string") segs.push({ rec, sel: { t: "name", name: items[0] } });
    else if (items.length === 1) segs.push({ rec, sel: { t: "index", i: items[0] as number } });
    else segs.push({ rec, sel: { t: "union", items } });
  };
  while (i < s.length) {
    if (s.startsWith("..", i)) {
      i += 2;
      if (s[i] === "[") { bracket(true); continue; }
      if (s[i] === "*") { i++; segs.push({ rec: true, sel: { t: "wild" } }); continue; }
      const m = /^[\w$-]+/.exec(s.slice(i));
      if (!m) fail('expected a name after "..".');
      i += m![0].length; segs.push({ rec: true, sel: { t: "name", name: m![0] } });
    } else if (s[i] === ".") {
      i++;
      if (s[i] === "*") { i++; segs.push({ rec: false, sel: { t: "wild" } }); continue; }
      const m = /^[\w$-]+/.exec(s.slice(i));
      if (!m) fail('expected a name after ".".');
      i += m![0].length; segs.push({ rec: false, sel: { t: "name", name: m![0] } });
    } else if (s[i] === "[") {
      // slice syntax a:b:c is handled here since splitTop leaves it whole
      const close = s.indexOf("]", i);
      const inner = close > 0 ? s.slice(i + 1, close).trim() : "";
      const sm = /^(-?\d*)\s*:\s*(-?\d*)\s*(?::\s*(-?\d*))?$/.exec(inner);
      if (sm) {
        const num = (x?: string) => (x ? Number(x) : undefined);
        const step = num(sm[3]) ?? 1;
        if (step === 0) fail("a slice step cannot be 0.");
        segs.push({ rec: false, sel: { t: "slice", a: num(sm[1]), b: num(sm[2]), step } });
        i = close + 1;
      } else bracket(false);
    } else fail(`unexpected "${s[i]}" at position ${i}.`);
  }
  return segs;
}
function splitTop(s: string): string[] {
  const out: string[] = []; let cur = "", q = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) { cur += c; if (c === "\\") cur += s[++i] ?? ""; else if (c === q) q = ""; }
    else if (c === "'" || c === '"') { q = c; cur += c; }
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const children = (v: unknown): [string | number, unknown][] =>
  Array.isArray(v) ? v.map((x, i) => [i, x]) : isObj(v) ? Object.entries(v) : [];
const pathStr = (base: string, k: string | number) => (typeof k === "number" ? `${base}[${k}]` : `${base}['${k.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}']`);

// Appends one at a time: push(...hugeList) overflows the stack.
function descendants(m: Match, out: Match[] = []): Match[] {
  out.push(m);
  for (const [k, x] of children(m.value)) descendants({ path: pathStr(m.path, k), value: x }, out);
  return out;
}

function applySel(m: Match, sel: Sel, root: unknown): Match[] {
  const v = m.value, out: Match[] = [];
  switch (sel.t) {
    case "name":
      if (isObj(v) && Object.prototype.hasOwnProperty.call(v, sel.name)) out.push({ path: pathStr(m.path, sel.name), value: v[sel.name] });
      break;
    case "index":
      if (Array.isArray(v)) { const i = sel.i < 0 ? v.length + sel.i : sel.i; if (i >= 0 && i < v.length) out.push({ path: pathStr(m.path, i), value: v[i] }); }
      break;
    case "wild":
      for (const [k, x] of children(v)) out.push({ path: pathStr(m.path, k), value: x });
      break;
    case "slice":
      if (Array.isArray(v)) {
        const n = v.length, norm = (x: number) => (x < 0 ? Math.max(0, n + x) : Math.min(x, n));
        if (sel.step > 0) for (let i = sel.a === undefined ? 0 : norm(sel.a); i < (sel.b === undefined ? n : norm(sel.b)); i += sel.step) out.push({ path: pathStr(m.path, i), value: v[i] });
        else for (let i = sel.a === undefined ? n - 1 : Math.min(norm(sel.a), n - 1); i > (sel.b === undefined ? -1 : norm(sel.b)); i += sel.step) out.push({ path: pathStr(m.path, i), value: v[i] });
      }
      break;
    case "union":
      for (const it of sel.items) out.push(...applySel(m, typeof it === "string" ? { t: "name", name: it } : { t: "index", i: it }, root));
      break;
    case "filter":
      for (const [k, x] of children(v)) if (truthy(evalFilter(sel.expr, x, root))) out.push({ path: pathStr(m.path, k), value: x });
      break;
  }
  return out;
}
const truthy = (x: unknown) => x !== undefined && x !== null && x !== false && x !== 0 && x !== "";

export function jsonPathQuery(doc: unknown, path: string): Match[] {
  let cur: Match[] = [{ path: "$", value: doc }];
  for (const seg of parsePath(path)) {
    const next: Match[] = [];
    for (const m of cur) for (const c of seg.rec ? descendants(m) : [m]) for (const hit of applySel(c, seg.sel, doc)) next.push(hit);
    cur = next;
  }
  return cur;
}

// ---- filter expressions: ?(@.price < 10 && @.category == 'fiction') ----
function evalFilter(expr: string, current: unknown, root: unknown): unknown {
  let i = 0;
  const ws = () => { while (/\s/.test(expr[i] ?? "")) i++; };
  const operand = (): unknown => {
    ws();
    const c = expr[i];
    if (c === "(") { i++; const v = or(); ws(); if (expr[i] !== ")") fail("a ( in the filter is never closed."); i++; return v; }
    if (c === "!") { i++; return !truthy(operand()); }
    if (c === "'" || c === '"') {
      let j = i + 1, s = "";
      while (j < expr.length && expr[j] !== c) { if (expr[j] === "\\") j++; s += expr[j] ?? ""; j++; }
      if (j >= expr.length) fail("a string in the filter is never closed.");
      i = j + 1; return s;
    }
    const num = /^-?\d+(\.\d+)?([eE][+-]?\d+)?/.exec(expr.slice(i));
    if (num) { i += num[0].length; return Number(num[0]); }
    for (const [w, v] of [["true", true], ["false", false], ["null", null]] as const) {
      if (expr.startsWith(w, i) && !/\w/.test(expr[i + w.length] ?? "")) { i += w.length; return v; }
    }
    if (c === "@" || c === "$") {
      let v: unknown = c === "@" ? current : root;
      i++;
      for (;;) {
        if (expr[i] === ".") {
          const m = /^[\w$-]+/.exec(expr.slice(i + 1));
          if (!m) fail('expected a name after "." in the filter.');
          i += 1 + m![0].length;
          const k = m![0];
          v = k === "length" && (Array.isArray(v) || typeof v === "string") ? (v as string | unknown[]).length : isObj(v) && has(v, k) ? v[k] : undefined;
        } else if (expr[i] === "[") {
          const close = expr.indexOf("]", i);
          if (close < 0) fail("a [ in the filter is never closed.");
          const inner = expr.slice(i + 1, close).trim();
          i = close + 1;
          if (/^(['"]).*\1$/.test(inner)) v = isObj(v) && has(v, inner.slice(1, -1)) ? v[inner.slice(1, -1)] : undefined;
          else if (/^-?\d+$/.test(inner) && Array.isArray(v)) v = v[Number(inner) < 0 ? v.length + Number(inner) : Number(inner)];
          else fail(`cannot read [${inner}] in the filter.`);
        } else break;
      }
      return v;
    }
    return fail(`cannot read the filter near "${expr.slice(i, i + 12)}".`);
  };
  const cmp = (): unknown => {
    const a = operand();
    ws();
    const m = /^(==|!=|<=|>=|<|>|=~)/.exec(expr.slice(i));
    if (!m) return a;
    i += m[0].length;
    const b = operand();
    switch (m[0]) {
      case "==": return a === b;
      case "!=": return a !== b;
      case "=~": return typeof a === "string" && typeof b === "string" && safeRegex(b).test(a);
      default: {
        if (a === undefined || b === undefined || a === null || b === null || typeof a !== typeof b) return false;
        const x = a as number | string, y = b as number | string;
        return m[0] === "<" ? x < y : m[0] === ">" ? x > y : m[0] === "<=" ? x <= y : x >= y;
      }
    }
  };
  const and = (): unknown => {
    let v = cmp();
    for (;;) { ws(); if (expr.startsWith("&&", i)) { i += 2; const r = cmp(); v = truthy(v) && truthy(r); } else return v; }
  };
  const or = (): unknown => {
    let v = and();
    for (;;) { ws(); if (expr.startsWith("||", i)) { i += 2; const r = and(); v = truthy(v) || truthy(r); } else return v; }
  };
  const r = or();
  ws();
  if (i < expr.length) fail(`cannot read the filter near "${expr.slice(i, i + 12)}".`);
  return r;
}
function safeRegex(src: string): RegExp {
  const m = /^\/(.*)\/([a-z]*)$/s.exec(src);
  try { return m ? new RegExp(m[1]!, m[2]) : new RegExp(src); } catch { return fail(`"${src}" is not a valid pattern.`); }
}
