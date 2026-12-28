import { ToolError } from "@flick/core";

/* ---------- number helpers ---------- */
export const fmt = (x: number, sig = 10): string => {
  if (!Number.isFinite(x)) return String(x);
  if (Object.is(x, -0)) return "0";
  return String(Number(x.toPrecision(sig)));
};
export const r2 = (x: number): number => {
  const v = Math.round(Number((Math.abs(x) * 100).toPrecision(12))) / 100;
  return x < 0 && v !== 0 ? -v : v;
};
export const money = (x: number): string =>
  r2(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fixed = (x: number, d = 2): string => (Object.is(Number(x.toFixed(d)), -0) ? (0).toFixed(d) : x.toFixed(d));

export const gcdN = (a: number, b: number): number => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
export const gcdBig = (a: bigint, b: bigint): bigint => { if (a < 0n) a = -a; if (b < 0n) b = -b; while (b) [a, b] = [b, a % b]; return a; };

/* ---------- scientific expression evaluator (recursive descent, no eval) ---------- */
type Tok = { t: "n"; v: number } | { t: "i"; v: string } | { t: "o"; v: string };
export type Angle = "deg" | "rad";

function tokenize(src: string): Tok[] {
  const s = src.replace(/×/g, "*").replace(/÷/g, "/").replace(/π/g, "pi").replace(/√/g, "sqrt").replace(/\*\*/g, "^");
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (/\s/.test(c)) { i++; continue; }
    const rest = s.slice(i);
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(rest);
    if (num) {
      if (out[out.length - 1]?.t === "n") throw new ToolError("Two numbers are next to each other. Add an operator, and write big numbers without spaces or commas.");
      out.push({ t: "n", v: Number(num[0]) }); i += num[0].length; continue;
    }
    const id = /^[a-z_][a-z0-9_]*/i.exec(rest);
    if (id) { out.push({ t: "i", v: id[0].toLowerCase() }); i += id[0].length; continue; }
    if ("+-*/^%!(),".includes(c)) { out.push({ t: "o", v: c }); i++; continue; }
    throw new ToolError(`I do not understand "${c}".`);
  }
  return out;
}

const factorial = (n: number): number => {
  if (!Number.isInteger(n) || n < 0) throw new ToolError("Factorial needs a whole number that is 0 or more.");
  if (n > 170) throw new ToolError("That factorial is too large for a normal number (limit 170). Use the Factorial Calculator for exact big results.");
  let r = 1; for (let i = 2; i <= n; i++) r *= i; return r;
};
const wholeArgs = (n: number, k: number) => {
  if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || k < 0 || k > n) throw new ToolError("nCr and nPr need whole numbers with 0 <= r <= n.");
};
export const nCr = (n: number, k: number): number => {
  wholeArgs(n, k); k = Math.min(k, n - k); let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
};
export const nPr = (n: number, k: number): number => { wholeArgs(n, k); let r = 1; for (let i = 0; i < k; i++) r *= n - i; return r; };

const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2 };
const clean = (x: number) => (Math.abs(x) < 1e-14 ? 0 : x);

interface Env { angle: Angle; vars: Record<string, number> }
type Fn = { min: number; max: number; f: (a: number[], env: Env) => number };
const dom = (ok: boolean, msg: string) => { if (!ok) throw new ToolError(msg); };
const toRad = (x: number, env: Env) => (env.angle === "deg" ? (x * Math.PI) / 180 : x);
const fromRad = (x: number, env: Env) => (env.angle === "deg" ? (x * 180) / Math.PI : x);
const FNS: Record<string, Fn> = {
  sin: { min: 1, max: 1, f: ([x], e) => clean(Math.sin(toRad(x!, e))) },
  cos: { min: 1, max: 1, f: ([x], e) => clean(Math.cos(toRad(x!, e))) },
  tan: { min: 1, max: 1, f: ([x], e) => {
    if (e.angle === "deg" && Math.abs(((x! % 180) + 180) % 180 - 90) < 1e-12) throw new ToolError("Tangent is undefined there.");
    return clean(Math.tan(toRad(x!, e)));
  } },
  asin: { min: 1, max: 1, f: ([x], e) => { dom(Math.abs(x!) <= 1, "asin needs a value between -1 and 1."); return fromRad(Math.asin(x!), e); } },
  acos: { min: 1, max: 1, f: ([x], e) => { dom(Math.abs(x!) <= 1, "acos needs a value between -1 and 1."); return fromRad(Math.acos(x!), e); } },
  atan: { min: 1, max: 1, f: ([x], e) => fromRad(Math.atan(x!), e) },
  atan2: { min: 2, max: 2, f: ([y, x], e) => fromRad(Math.atan2(y!, x!), e) },
  sinh: { min: 1, max: 1, f: ([x]) => Math.sinh(x!) },
  cosh: { min: 1, max: 1, f: ([x]) => Math.cosh(x!) },
  tanh: { min: 1, max: 1, f: ([x]) => Math.tanh(x!) },
  sqrt: { min: 1, max: 1, f: ([x]) => { dom(x! >= 0, "The square root of a negative number is not real."); return Math.sqrt(x!); } },
  cbrt: { min: 1, max: 1, f: ([x]) => Math.cbrt(x!) },
  root: { min: 2, max: 2, f: ([x, n]) => {
    dom(n! !== 0, "A zero-th root does not exist.");
    if (x! < 0) { dom(Number.isInteger(n!) && Math.abs(n! % 2) === 1, "That root of a negative number is not real."); return -Math.pow(-x!, 1 / n!); }
    return Math.pow(x!, 1 / n!);
  } },
  ln: { min: 1, max: 1, f: ([x]) => { dom(x! > 0, "Logarithms need a number above zero."); return Math.log(x!); } },
  log: { min: 1, max: 2, f: ([x, b]) => {
    dom(x! > 0, "Logarithms need a number above zero.");
    if (b === undefined) return Math.log10(x!);
    dom(b > 0 && b !== 1, "A logarithm base must be above zero and not 1.");
    return Math.log(x!) / Math.log(b);
  } },
  log10: { min: 1, max: 1, f: ([x]) => { dom(x! > 0, "Logarithms need a number above zero."); return Math.log10(x!); } },
  log2: { min: 1, max: 1, f: ([x]) => { dom(x! > 0, "Logarithms need a number above zero."); return Math.log2(x!); } },
  exp: { min: 1, max: 1, f: ([x]) => Math.exp(x!) },
  abs: { min: 1, max: 1, f: ([x]) => Math.abs(x!) },
  sign: { min: 1, max: 1, f: ([x]) => Math.sign(x!) },
  floor: { min: 1, max: 1, f: ([x]) => Math.floor(x!) },
  ceil: { min: 1, max: 1, f: ([x]) => Math.ceil(x!) },
  trunc: { min: 1, max: 1, f: ([x]) => Math.trunc(x!) },
  round: { min: 1, max: 2, f: ([x, d]) => { const m = 10 ** (d ?? 0); return Math.round(Number((x! * m).toPrecision(15))) / m; } },
  pow: { min: 2, max: 2, f: ([a, b]) => Math.pow(a!, b!) },
  mod: { min: 2, max: 2, f: ([a, b]) => { dom(b! !== 0, "Cannot take a remainder of division by zero."); return ((a! % b!) + b!) % b!; } },
  min: { min: 1, max: 99, f: (a) => Math.min(...a) },
  max: { min: 1, max: 99, f: (a) => Math.max(...a) },
  sum: { min: 1, max: 99, f: (a) => a.reduce((x, y) => x + y, 0) },
  avg: { min: 1, max: 99, f: (a) => a.reduce((x, y) => x + y, 0) / a.length },
  hypot: { min: 1, max: 99, f: (a) => Math.hypot(...a) },
  fact: { min: 1, max: 1, f: ([x]) => factorial(x!) },
  ncr: { min: 2, max: 2, f: ([n, k]) => nCr(n!, k!) },
  npr: { min: 2, max: 2, f: ([n, k]) => nPr(n!, k!) },
  rad: { min: 1, max: 1, f: ([x]) => (x! * Math.PI) / 180 },
  deg: { min: 1, max: 1, f: ([x]) => (x! * 180) / Math.PI },
};

class Parser {
  private p = 0;
  constructor(private toks: Tok[], private env: Env) {}
  private peek() { return this.toks[this.p]; }
  private isOp(v: string) { const t = this.peek(); return t?.t === "o" && t.v === v; }
  parse(): number {
    if (!this.toks.length) throw new ToolError("Type a calculation first.");
    const v = this.expr();
    if (this.p < this.toks.length) throw new ToolError(`Unexpected "${(this.peek() as { v: string | number }).v}". Check your brackets and operators.`);
    return v;
  }
  private expr(): number {
    let v = this.term();
    for (;;) {
      if (this.isOp("+")) { this.p++; v += this.term(); }
      else if (this.isOp("-")) { this.p++; v -= this.term(); }
      else return v;
    }
  }
  private term(): number {
    let v = this.unary();
    for (;;) {
      const t = this.peek();
      if (this.isOp("*")) { this.p++; v *= this.unary(); }
      else if (this.isOp("/")) { this.p++; const d = this.unary(); if (d === 0) throw new ToolError("You cannot divide by zero."); v /= d; }
      else if (this.isOp("%")) { this.p++; const d = this.unary(); if (d === 0) throw new ToolError("You cannot take a remainder of division by zero."); v %= d; }
      else if (t && (t.t === "n" || t.t === "i" || (t.t === "o" && t.v === "("))) v *= this.unary();
      else return v;
    }
  }
  private unary(): number {
    if (this.isOp("-")) { this.p++; return -this.unary(); }
    if (this.isOp("+")) { this.p++; return this.unary(); }
    return this.power();
  }
  private power(): number {
    const base = this.postfix();
    if (this.isOp("^")) {
      this.p++;
      const e = this.unary();
      if (base < 0 && !Number.isInteger(e)) throw new ToolError("A negative number to a fractional power is not real.");
      if (base === 0 && e < 0) throw new ToolError("You cannot divide by zero.");
      return Math.pow(base, e);
    }
    return base;
  }
  private postfix(): number {
    let v = this.primary();
    while (this.isOp("!")) { this.p++; v = factorial(v); }
    return v;
  }
  private primary(): number {
    const t = this.toks[this.p++];
    if (!t) throw new ToolError("The calculation ends too soon.");
    if (t.t === "n") return t.v;
    if (t.t === "o" && t.v === "(") {
      const v = this.expr();
      if (!this.isOp(")")) throw new ToolError("A bracket is not closed.");
      this.p++; return v;
    }
    if (t.t === "i") {
      if (this.isOp("(")) {
        const fn = FNS[t.v];
        if (!fn) throw new ToolError(`I do not know the function "${t.v}".`);
        this.p++;
        const args: number[] = [];
        if (!this.isOp(")")) { args.push(this.expr()); while (this.isOp(",")) { this.p++; args.push(this.expr()); } }
        if (!this.isOp(")")) throw new ToolError("A bracket is not closed.");
        this.p++;
        if (args.length < fn.min || args.length > fn.max) throw new ToolError(`${t.v}() takes ${fn.min === fn.max ? fn.min : `${fn.min} to ${fn.max}`} value(s).`);
        const r = fn.f(args, this.env);
        if (!Number.isFinite(r)) throw new ToolError("That result is not a real, finite number.");
        return r;
      }
      if (t.v in this.env.vars) return this.env.vars[t.v]!;
      if (t.v in CONSTS) return CONSTS[t.v]!;
      if (t.v in FNS) throw new ToolError(`Write ${t.v} with brackets, like ${t.v}(30).`);
      throw new ToolError(`I do not know "${t.v}". Use pi, e, tau, phi, ans or a name you set with name = value.`);
    }
    throw new ToolError(`Unexpected "${t.v}".`);
  }
}

export function evaluate(expression: string, angle: Angle = "deg", vars: Record<string, number> = {}): number {
  const r = new Parser(tokenize(expression), { angle, vars }).parse();
  if (!Number.isFinite(r)) throw new ToolError("That result is too large to show.");
  return r;
}

export interface CalcLine { src: string; value?: number; error?: string; name?: string }
export function evaluateLines(text: string, angle: Angle = "deg"): CalcLine[] {
  const vars: Record<string, number> = {};
  const out: CalcLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const src = raw.trim();
    if (!src || src.startsWith("#")) continue;
    try {
      const asg = /^([a-z_][a-z0-9_]*)\s*=\s*(.+)$/i.exec(src);
      let name: string | undefined; let body = src;
      if (asg) {
        name = asg[1]!.toLowerCase(); body = asg[2]!;
        if (name in CONSTS || name in FNS || name === "ans") throw new ToolError(`"${name}" is reserved. Pick another name.`);
      }
      const value = evaluate(body, angle, vars);
      vars.ans = value; if (name) vars[name] = value;
      out.push({ src, value, name });
    } catch (e) {
      if (!(e instanceof ToolError)) throw e;
      out.push({ src, error: e.message });
    }
  }
  return out;
}

/* ---------- primes ---------- */
const SMALL_PRIMES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
const modPow = (b: bigint, e: bigint, m: bigint) => { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; } return r; };
/** Exact for n below 3.3e24 (first 13 primes as witnesses); beyond that a very strong probable-prime test. */
export function isPrimeBig(n: bigint): boolean {
  if (n < 2n) return false;
  for (const p of SMALL_PRIMES) { if (n === p) return true; if (n % p === 0n) return false; }
  let d = n - 1n, s = 0;
  while ((d & 1n) === 0n) { d >>= 1n; s++; }
  for (const a of SMALL_PRIMES) {
    let x = modPow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    let composite = true;
    for (let r = 1; r < s; r++) { x = (x * x) % n; if (x === n - 1n) { composite = false; break; } }
    if (composite) return false;
  }
  return true;
}
export const PRIME_EXACT_LIMIT = 3317044064679887385961981n;
export function nextPrime(n: bigint): bigint {
  let c = n < 2n ? 2n : n + 1n;
  if (c === 2n) return 2n;
  if (c % 2n === 0n) c++;
  for (let i = 0; i < 200000; i++, c += 2n) if (isPrimeBig(c)) return c;
  throw new ToolError("No prime found nearby within the search limit.");
}
export function prevPrime(n: bigint): bigint | null {
  if (n <= 2n) return null;
  let c = n - 1n;
  if (c === 2n) return 2n;
  if (c % 2n === 0n) c--;
  for (let i = 0; i < 200000 && c >= 2n; i++, c -= 2n) if (isPrimeBig(c)) return c;
  return null;
}
export function factorize(n: bigint): { factors: Map<bigint, number>; unsplit?: bigint } {
  // Each step costs more on longer numbers, so allow fewer of them or a hard one freezes the page.
  const bits = n.toString(2).length;
  const factors = new Map<bigint, number>();
  const add = (p: bigint) => factors.set(p, (factors.get(p) ?? 0) + 1);
  let m = n;
  for (let d = 2n; d < 10000n && d * d <= m; d += d === 2n ? 1n : 2n) while (m % d === 0n) { add(d); m /= d; }
  let budget = bits <= 128 ? 3_000_000 : bits <= 320 ? 300_000 : 30_000;
  let unsplit: bigint | undefined;
  const rho = (v: bigint): bigint | null => {
    for (let c = 1n; c < 20n; c++) {
      let x = 2n, y = 2n, g = 1n;
      const f = (z: bigint) => (z * z + c) % v;
      while (g === 1n) {
        if (budget-- <= 0) return null;
        x = f(x); y = f(f(y));
        g = gcdBig(x > y ? x - y : y - x, v);
      }
      if (g !== v) return g;
    }
    return null;
  };
  const split = (v: bigint) => {
    if (v === 1n) return;
    if (isPrimeBig(v)) { add(v); return; }
    const g = rho(v);
    if (g === null) { unsplit = unsplit === undefined ? v : unsplit * v; return; }
    split(g); split(v / g);
  };
  if (m > 1n) split(m);
  return { factors, unsplit };
}

/* ---------- amortisation (all money in whole cents) ---------- */
export interface AmortRow { n: number; payment: number; interest: number; principal: number; balance: number }
export function amortise(principal: number, annualRatePct: number, months: number) {
  const P = Math.round(principal * 100);
  const i = annualRatePct / 100 / 12;
  const exact = i === 0 ? P / months : (P * i) / (1 - Math.pow(1 + i, -months));
  const pay = Math.round(exact);
  const rows: AmortRow[] = [];
  let bal = P, totalInterest = 0;
  for (let n = 1; n <= months; n++) {
    const interest = Math.round(bal * i);
    let payment = pay;
    if (n === months || payment > bal + interest) payment = bal + interest;
    const principalPart = payment - interest;
    bal -= principalPart; totalInterest += interest;
    rows.push({ n, payment: payment / 100, interest: interest / 100, principal: principalPart / 100, balance: bal / 100 });
  }
  return { payment: pay / 100, rows, totalInterest: totalInterest / 100, totalPaid: rows.reduce((s, r) => s + r.payment * 100, 0) / 100 };
}
export function scheduleRows(rows: AmortRow[], mode: "monthly" | "yearly"): { head: string[]; rows: string[][] } {
  const head = ["Period", "Payment", "Interest", "Principal", "Balance"];
  let body: string[][];
  if (mode === "monthly") body = rows.map((r) => [String(r.n), money(r.payment), money(r.interest), money(r.principal), money(r.balance)]);
  else {
    body = [];
    for (let y = 0; y * 12 < rows.length; y++) {
      const chunk = rows.slice(y * 12, y * 12 + 12);
      const sum = (k: "payment" | "interest" | "principal") => chunk.reduce((s, r) => s + r[k], 0);
      body.push([`Year ${y + 1}`, money(sum("payment")), money(sum("interest")), money(sum("principal")), money(chunk[chunk.length - 1]!.balance)]);
    }
  }
  return { head, rows: body };
}
export function scheduleTable(rows: AmortRow[], mode: "monthly" | "yearly"): string { const t = scheduleRows(rows, mode); return table(t.head, t.rows); }
export function table(head: string[], body: string[][]): string {
  const w = head.map((h, c) => Math.max(h.length, ...body.map((r) => r[c]!.length)));
  const line = (r: string[]) => r.map((v, c) => (c === 0 ? v.padEnd(w[c]!) : v.padStart(w[c]!))).join("  ");
  return [line(head), ...body.map(line)].join("\n");
}

/* ---------- words ---------- */
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES = ["", "thousand", "million", "billion", "trillion", "quadrillion", "quintillion", "sextillion", "septillion", "octillion", "nonillion", "decillion", "undecillion", "duodecillion", "tredecillion", "quattuordecillion", "quindecillion", "sexdecillion", "septendecillion", "octodecillion", "novemdecillion", "vigintillion"];
export const MAX_WORD_DIGITS = SCALES.length * 3;
const below100 = (n: number) => (n < 20 ? ONES[n]! : TENS[Math.floor(n / 10)]! + (n % 10 ? "-" + ONES[n % 10] : ""));
const below1000 = (n: number, british: boolean) => {
  const h = Math.floor(n / 100), r = n % 100;
  if (!h) return below100(r);
  return `${ONES[h]} hundred` + (r ? (british ? " and " : " ") + below100(r) : "");
};
export function numberToWords(n: bigint, british = false): string {
  if (n < 0n) return "minus " + numberToWords(-n, british);
  if (n === 0n) return "zero";
  const s = n.toString();
  if (s.length > MAX_WORD_DIGITS) throw new ToolError(`That number is too long. I can say up to ${MAX_WORD_DIGITS} digits.`);
  const groups: number[] = [];
  for (let i = s.length; i > 0; i -= 3) groups.push(Number(s.slice(Math.max(0, i - 3), i)));
  const parts: string[] = [];
  for (let g = groups.length - 1; g >= 0; g--) {
    const v = groups[g]!;
    if (!v) continue;
    let w = below1000(v, british);
    if (g === 0 && british && v < 100 && parts.length) w = "and " + w;
    parts.push(g ? `${w} ${SCALES[g]}` : w);
  }
  return parts.join(" ");
}
export function numberToWordsIndian(n: bigint): string {
  if (n === 0n) return "zero";
  const go = (v: bigint): string => {
    if (v < 1000n) return below1000(Number(v), false);
    const parts: string[] = [];
    const crore = v / 10000000n; let rest = v % 10000000n;
    if (crore > 0n) parts.push(go(crore) + " crore");
    const lakh = rest / 100000n; rest %= 100000n;
    if (lakh > 0n) parts.push(below1000(Number(lakh), false) + " lakh");
    const th = rest / 1000n; rest %= 1000n;
    if (th > 0n) parts.push(below1000(Number(th), false) + " thousand");
    if (rest > 0n) parts.push(below1000(Number(rest), false));
    return parts.join(" ");
  };
  return go(n);
}
export const titleCase = (s: string) => s.replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());

export interface CurrencyNames { major: [string, string]; minor: [string, string]; code: string }
export const CURRENCIES: Record<string, CurrencyNames> = {
  USD: { code: "USD", major: ["dollar", "dollars"], minor: ["cent", "cents"] },
  EUR: { code: "EUR", major: ["euro", "euros"], minor: ["cent", "cents"] },
  GBP: { code: "GBP", major: ["pound", "pounds"], minor: ["penny", "pence"] },
  INR: { code: "INR", major: ["rupee", "rupees"], minor: ["paisa", "paise"] },
  CAD: { code: "CAD", major: ["dollar", "dollars"], minor: ["cent", "cents"] },
  AUD: { code: "AUD", major: ["dollar", "dollars"], minor: ["cent", "cents"] },
};
/** Parses "1,234.567" to whole cents, rounding half up, without float error. */
export function parseCents(raw: string): bigint {
  const s = raw.trim().replace(/[,\s]/g, "").replace(/^[$€£₹]/, "");
  const m = /^(-?)(\d+)(?:\.(\d*))?$/.exec(s);
  if (!m) throw new ToolError("Enter an amount like 1234.56.");
  const frac = (m[3] ?? "").padEnd(3, "0");
  let cents = BigInt(m[2]!) * 100n + BigInt(frac.slice(0, 2));
  if (frac.charCodeAt(2) >= 53) cents += 1n;
  return m[1] ? -cents : cents;
}
export function amountInWords(cents: bigint, o: { currency: string; style: "words" | "cheque"; indian: boolean; only: boolean; title: boolean }): string {
  if (cents < 0n) throw new ToolError("Cheques are written for positive amounts. Remove the minus sign.");
  const cur = CURRENCIES[o.currency] ?? CURRENCIES.USD!;
  const whole = cents / 100n, c = Number(cents % 100n);
  const say = (v: bigint) => (o.indian ? numberToWordsIndian(v) : numberToWords(v));
  const maj = (v: bigint) => cur.major[v === 1n ? 0 : 1];
  const min = (v: number) => cur.minor[v === 1 ? 0 : 1];
  let text: string;
  if (o.style === "cheque") {
    text = `${say(whole)} and ${String(c).padStart(2, "0")}/100 ${cur.major[1]}`;
  } else if (whole === 0n && c > 0) text = `${say(BigInt(c))} ${min(c)}`;
  else {
    text = `${say(whole)} ${maj(whole)}`;
    if (c > 0) text += ` and ${say(BigInt(c))} ${min(c)}`;
  }
  if (o.only) text += " only";
  text = text.charAt(0).toUpperCase() + text.slice(1);
  return o.title ? titleCase(text.toLowerCase()) : text;
}

/* ---------- roman numerals ---------- */
const ROMAN: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
export function toRoman(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 3999) throw new ToolError("Roman numerals here run from 1 to 3999.");
  let s = ""; for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; } return s;
}
export function fromRoman(s: string): number {
  const t = s.trim().toUpperCase();
  if (!/^[IVXLCDM]+$/.test(t)) throw new ToolError(`"${s.trim()}" is not a Roman numeral.`);
  const val: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let n = 0;
  for (let i = 0; i < t.length; i++) { const a = val[t[i]!]!, b = val[t[i + 1] ?? ""] ?? 0; n += a < b ? -a : a; }
  if (n < 1 || n > 3999 || toRoman(n) !== t) throw new ToolError(`"${t}" is not written the standard way. Did you mean ${n >= 1 && n <= 3999 ? toRoman(n) : "a number from 1 to 3999"}?`);
  return n;
}

/* ---------- fractions ---------- */
export interface Frac { n: bigint; d: bigint }
export function frac(n: bigint, d: bigint): Frac {
  if (d === 0n) throw new ToolError("The bottom of a fraction cannot be zero.");
  if (d < 0n) { n = -n; d = -d; }
  const g = gcdBig(n, d) || 1n;
  return { n: n / g, d: d / g };
}
export function parseFrac(raw: string): Frac {
  const s = raw.trim().replace(/\s+/g, " ");
  let m = /^(-?)(?:(\d+) )?(\d+)\/(\d+)$/.exec(s);
  if (m) {
    const whole = BigInt(m[2] ?? "0"), top = BigInt(m[3]!), bot = BigInt(m[4]!);
    const f = frac(whole * bot + top, bot);
    return m[1] ? { n: -f.n, d: f.d } : f;
  }
  m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (m) {
    const dec = m[3] ?? "";
    const f = frac(BigInt(m[2]! + dec), 10n ** BigInt(dec.length));
    return m[1] ? { n: -f.n, d: f.d } : f;
  }
  throw new ToolError(`"${raw.trim()}" is not a fraction. Try 3/4, 1 1/2 or 0.75.`);
}
export function fracOp(a: Frac, op: string, b: Frac): Frac {
  switch (op) {
    case "+": return frac(a.n * b.d + b.n * a.d, a.d * b.d);
    case "-": return frac(a.n * b.d - b.n * a.d, a.d * b.d);
    case "*": return frac(a.n * b.n, a.d * b.d);
    case "/": if (b.n === 0n) throw new ToolError("You cannot divide by zero."); return frac(a.n * b.d, a.d * b.n);
    default: throw new ToolError("Pick an operation.");
  }
}
export const fracStr = (f: Frac) => (f.d === 1n ? String(f.n) : `${f.n}/${f.d}`);
export function fracMixed(f: Frac): string {
  const neg = f.n < 0n, n = neg ? -f.n : f.n;
  const w = n / f.d, r = n % f.d;
  if (r === 0n) return `${neg ? "-" : ""}${w}`;
  return `${neg ? "-" : ""}${w > 0n ? w + " " : ""}${r}/${f.d}`;
}
export function fracDecimal(f: Frac, places = 10): string {
  const neg = f.n < 0n, n = neg ? -f.n : f.n;
  let out = String(n / f.d), r = n % f.d;
  if (r === 0n) return (neg ? "-" : "") + out;
  out += ".";
  let i = 0;
  for (; i < places && r !== 0n; i++) { r *= 10n; out += String(r / f.d); r %= f.d; }
  return (neg ? "-" : "") + out + (r !== 0n ? "…" : "");
}

/* ---------- dates ---------- */
export function parseDate(s: string, what: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) throw new ToolError(`${what} must look like 1990-05-15 (year-month-day).`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) throw new ToolError(`${what} is not a real date.`);
  return dt;
}
const dim = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export function ageBetween(birth: Date, asOf: Date) {
  if (asOf < birth) throw new ToolError("The birth date is after the \"as of\" date.");
  // Count whole months from the birth date (clamped to short months), then the days left over.
  const after = (n: number) => { const t = birth.getUTCMonth() + n, yr = birth.getUTCFullYear() + Math.floor(t / 12), mo = t % 12; return Date.UTC(yr, mo, Math.min(birth.getUTCDate(), dim(yr, mo))); };
  let months = (asOf.getUTCFullYear() - birth.getUTCFullYear()) * 12 + asOf.getUTCMonth() - birth.getUTCMonth();
  if (after(months) > asOf.getTime()) months--;
  const y = Math.floor(months / 12), m = months % 12, d = Math.round((asOf.getTime() - after(months)) / 86400000);
  const totalDays = Math.round((asOf.getTime() - birth.getTime()) / 86400000);
  let ny = asOf.getUTCFullYear();
  const nb = (yr: number) => new Date(Date.UTC(yr, birth.getUTCMonth(), Math.min(birth.getUTCDate(), dim(yr, birth.getUTCMonth()))));
  let next = nb(ny);
  if (next < asOf) { ny++; next = nb(ny); }
  return { years: y, months: m, days: d, totalDays, nextBirthday: next, daysUntil: Math.round((next.getTime() - asOf.getTime()) / 86400000), turning: ny - birth.getUTCFullYear() };
}

/* ---------- running ---------- */
export function parseClock(s: string): number {
  const parts = s.trim().split(":");
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) throw new ToolError("Enter the time as h:mm:ss or mm:ss, for example 50:00.");
  const nums = parts.map(Number);
  const secs = nums.length === 3 ? nums[0]! * 3600 + nums[1]! * 60 + nums[2]! : nums[0]! * 60 + nums[1]!;
  if (!(secs > 0)) throw new ToolError("The time must be above zero.");
  return secs;
}
export function clock(secs: number): string {
  const t = Math.round(secs), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
export const riegel = (t1: number, d1: number, d2: number) => t1 * Math.pow(d2 / d1, 1.06);
