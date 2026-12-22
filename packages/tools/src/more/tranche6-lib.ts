/** Pure logic for tranche 6: file split and join, .env tidying, SVG to JSX, CSP, letters, interest, summaries. */
import { parseXml, escapeXml, type XNode } from "./tranche5-lib";
import { amountInWords, fmtMoney, prettyDate, toMinor } from "../docs/invoice";

// ============================================================ split / join
export const partName = (base: string, i: number, total: number) => `${base}.${String(i).padStart(Math.max(3, String(total).length), "0")}`;
export function splitPlan(size: number, partSize: number): { start: number; end: number }[] {
  if (!(partSize >= 1)) throw new Error("A part must be at least 1 byte.");
  if (size === 0) throw new Error("The file is empty, so there is nothing to split.");
  const out: { start: number; end: number }[] = [];
  for (let s = 0; s < size; s += partSize) out.push({ start: s, end: Math.min(size, s + partSize) });
  if (out.length > 999) throw new Error(`That would make ${out.length} parts. Choose a bigger part size (at most 999 parts).`);
  return out;
}
export interface PartRef { name: string; index: number; base: string }
/** Reads "movie.mkv.003" as part 3 of "movie.mkv" and makes sure the parts are one complete, gap-free set. */
export function orderParts(names: string[]): PartRef[] {
  const refs = names.map((n) => { const m = /^(.*)\.(\d{2,4})$/.exec(n); return m ? { name: n, index: Number(m[2]), base: m[1]! } : null; });
  const bad = names.filter((_, i) => !refs[i]);
  if (bad.length) throw new Error(`These files do not end in .001, .002 and so on, so they are not parts: ${bad.slice(0, 3).join(", ")}${bad.length > 3 ? "…" : ""}`);
  const ok = refs as PartRef[], bases = [...new Set(ok.map((r) => r.base))];
  if (bases.length > 1) throw new Error(`These parts belong to different files (${bases.slice(0, 3).join(", ")}). Add the parts of one file at a time.`);
  ok.sort((a, b) => a.index - b.index);
  for (let i = 0; i < ok.length; i++) { if (ok[i]!.index === i + 1) continue; if (ok[i]!.index === 0) throw new Error("Parts are numbered from .001, so a .000 file does not belong to this set."); throw new Error(ok[i]!.index === (ok[i - 1]?.index ?? 0) ? `Part ${ok[i]!.index} is added twice.` : `Part ${i + 1} is missing. The parts must run from .001 with no gaps.`); }
  return ok;
}

// ============================================================ .env
export interface EnvResult { text: string; keys: number; duplicates: string[]; problems: string[]; empty: string[] }
const KEY = /^[A-Za-z_][A-Za-z0-9_.]*$/;
export function tidyEnv(src: string, o: { sort: boolean; dedupe: boolean; mode: "keep" | "example" | "mask" }): EnvResult {
  interface Item { key: string; value: string; exp: string; comment: string[] }
  const lines = src.replace(/^\uFEFF/, "").split(/\r?\n/), seen = new Map<string, number>(), problems: string[] = [], duplicates: string[] = [], empty: string[] = [];
  const items: Item[] = []; let pending: string[] = [];
  const share = o.mode === "keep"; // the other two outputs are meant to be pasted to someone, so nothing secret may be echoed
  for (let n = 0; n < lines.length; n++) {
    const t = lines[n]!.trim(), at = n + 1;
    if (!t) continue;
    if (t.startsWith("#")) { pending.push(share ? t : t.replace(/^(#+\s*(?:export\s+)?[A-Za-z_][\w.]*\s*=).*$/, "$1")); continue; }
    const m = /^(export\s+)?([^=\s]+)\s*=\s*(.*)$/.exec(t);
    if (!m) { problems.push(`Line ${at} has no "="${share ? `: ${t.slice(0, 40)}` : "."}`); continue; }
    const exp = m[1] ? "export " : "", key = m[2]!; let value = m[3]!, closed = true;
    const q = value[0];
    if (q === '"' || q === "'") {
      // A quoted value may run over several lines (private keys, certificates).
      const ends = (v: string) => new RegExp(`^${q}(?:\\\\[\\s\\S]|[^${q}\\\\])*${q}(?:\\s+#.*)?\\s*$`).test(v);
      if (!ends(value)) {
        let j = n, joined = value;
        while (!ends(joined) && j + 1 < lines.length) joined += "\n" + lines[++j]!;
        if (ends(joined)) { value = joined; n = j; }
        else { closed = false; if (!share) n = lines.length; }
      }
    }
    if (!KEY.test(key)) problems.push(`Line ${at}: "${share ? key : key.slice(0, 20)}" is not a usual variable name (letters, digits and _, not starting with a digit).`);
    if (/^[^"'].*\s#/.test(value)) problems.push(`Line ${at}: "${key}" has " #" in an unquoted value; many parsers treat the rest as a comment. Quote the value.`);
    if (/^[^"'].*\s/.test(value) && !/\s#/.test(value)) problems.push(`Line ${at}: "${key}" has spaces and no quotes. Quote it: ${key}="${share ? value : "…"}".`);
    if (!closed) problems.push(`Line ${at}: the quote in "${key}" is never closed.`);
    if (value === "" || value === '""' || value === "''") empty.push(key);
    const item: Item = { key, value, exp, comment: pending }; pending = [];
    const first = seen.get(key);
    if (first !== undefined) { duplicates.push(key); if (o.dedupe) { items[first] = { ...item, comment: [...items[first]!.comment, ...item.comment] }; continue; } }
    else seen.set(key, items.length);
    items.push(item);
  }
  const list = o.sort ? [...items].sort((a, b) => a.key.localeCompare(b.key)) : items;
  const val = (v: string) => (o.mode === "example" ? "" : o.mode === "mask" ? (v.replace(/^["']|["']$/g, "").length > 6 ? v.replace(/^["']|["']$/g, "").slice(0, 2) + "••••••" : "••••••") : v);
  const body = [...list.flatMap((it) => [...it.comment, `${it.exp}${it.key}=${val(it.value)}`]), ...pending];
  return { text: (body.length ? body.join("\n") : "") + (body.length ? "\n" : ""), keys: items.length, duplicates: [...new Set(duplicates)], problems, empty };
}

// ============================================================ SVG to JSX
const ATTR_SPECIAL: Record<string, string> = { class: "className", for: "htmlFor", "xlink:href": "xlinkHref", "xlink:title": "xlinkTitle", "xml:space": "xmlSpace", "xml:lang": "xmlLang", "xmlns:xlink": "xmlnsXlink", tabindex: "tabIndex", viewbox: "viewBox", clippath: "clipPath", maskunits: "maskUnits" };
export const camelAttr = (name: string): string => {
  if (name in ATTR_SPECIAL) return ATTR_SPECIAL[name]!;
  if (/^(data|aria)-/.test(name)) return name;
  return name.replace(/[-:]([a-z])/g, (_, c: string) => c.toUpperCase());
};
const camelCss = (p: string) => (p.startsWith("--") ? p : p.replace(/^-ms-/, "ms-").replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()));
const jsStr = (s: string) => JSON.stringify(s);
function styleObj(css: string): string {
  const parts = css.split(";").map((d) => d.trim()).filter(Boolean).map((d) => { const k = d.indexOf(":"); return [d.slice(0, k).trim(), d.slice(k + 1).trim()] as const; }).filter(([k]) => k);
  return `{{ ${parts.map(([k, v]) => `${/^[A-Za-z_$][\w$]*$/.test(camelCss(k)) ? camelCss(k) : jsStr(camelCss(k))}: ${/^-?\d+(\.\d+)?$/.test(v) ? v : jsStr(v)}`).join(", ")} }}`;
}
function jsxNode(n: XNode, depth: number, o: { rootProps: boolean }, isRoot: boolean): string {
  const pad = "  ".repeat(depth), attrs: string[] = [];
  for (const [k, v] of n.attrs) {
    // Event handlers and editor-only namespaces do not compile or do not belong in a component.
    if (/^on/i.test(k) || (k.includes(":") && !/^(xlink|xml|xmlns:xlink)(:|$)/.test(k))) continue;
    if (k === "style") { attrs.push(`style=${styleObj(v)}`); continue; }
    const name = camelAttr(k);
    attrs.push(/["{}\n<>&]/.test(v) ? `${name}={${jsStr(v)}}` : `${name}="${v}"`);
  }
  if (isRoot && o.rootProps) attrs.push("{...props}");
  const open = `${pad}<${n.name}${attrs.length ? " " + attrs.join(" ") : ""}`;
  if (!n.children.length) return `${open} />`;
  if (n.name === "style") return `${open}>{${"`"}${n.children.filter((c): c is string => typeof c === "string").join("").replace(/[`\\]|\$\{/g, "\\$&")}${"`"}}</style>`;
  const kids = n.children.filter((c) => typeof c === "string" || !(c.name.includes(":") || /^(script|metadata)$/i.test(c.name))).map((c) => (typeof c === "string" ? `${pad}  ${/^[^{}<>&\s][^{}<>]*$/.test(c.trim()) ? escapeXml(c.trim()) : `{${jsStr(c.trim())}}`}` : jsxNode(c, depth + 1, o, false)));
  return `${open}>\n${kids.join("\n")}\n${pad}</${n.name}>`;
}
export function svgToJsx(svg: string, o: { name: string; typescript: boolean; rootProps: boolean; size1em: boolean }): string {
  const clean = svg.replace(/<\?xml[\s\S]*?\?>/g, "").replace(/<!DOCTYPE[\s\S]*?>/gi, "").replace(/<!--[\s\S]*?-->/g, "").trim();
  if (!/<svg[\s>]/i.test(clean)) throw new Error("That does not look like an SVG. It should start with <svg ...>.");
  const root = parseXml(clean);
  if (root.name !== "svg") throw new Error("The outer element must be <svg>.");
  if (o.size1em) root.attrs = [...root.attrs.filter(([k]) => k !== "width" && k !== "height"), ["width", "1em"], ["height", "1em"]];
  const name = /^[A-Z][A-Za-z0-9]*$/.test(o.name) ? o.name : o.name.replace(/[^A-Za-z0-9]+(.)?/g, (_, c: string) => (c ?? "").toUpperCase()).replace(/^./, (c) => c.toUpperCase()) || "Icon";
  const body = jsxNode(root, 2, o, true);
  const sig = o.typescript ? `(props: React.SVGProps<SVGSVGElement>)` : o.rootProps ? "(props)" : "()";
  return `${o.typescript ? 'import * as React from "react";\n\n' : ""}const ${name} = ${sig} => (\n${body}\n);\n\nexport default ${name};\n`;
}

// ============================================================ CSP
export const CSP_DIRECTIVES = ["default-src", "script-src", "style-src", "img-src", "font-src", "connect-src", "media-src", "frame-src", "worker-src", "object-src", "base-uri", "form-action", "frame-ancestors"] as const;
const KEYWORDS = new Set(["self", "none", "unsafe-inline", "unsafe-eval", "strict-dynamic", "unsafe-hashes", "wasm-unsafe-eval", "report-sample"]);
export const normSource = (s: string) => { const t = s.trim().replace(/^'|'$/g, ""); return KEYWORDS.has(t) || /^(nonce|sha256|sha384|sha512)-/.test(t) ? `'${t}'` : s.trim(); };
export function buildCsp(values: Record<string, string>, upgrade: boolean): { header: string; meta: string; metaNote: string; warnings: string[] } {
  const parts: string[] = [], warnings: string[] = [];
  for (const d of CSP_DIRECTIVES) {
    const srcs = (values[d] ?? "").split(/[\s,;]+/).filter(Boolean).map(normSource);
    if (!srcs.length) continue;
    if (srcs.includes("'none'") && srcs.length > 1) warnings.push(`${d}: 'none' cannot be combined with other sources, so the others are ignored by browsers.`);
    parts.push(`${d} ${[...new Set(srcs)].join(" ")}`);
    for (const s of srcs) {
      if (s === "'unsafe-inline'" && (d === "script-src" || d === "default-src")) warnings.push(`${d} 'unsafe-inline' lets injected scripts run, which defeats most of what a CSP is for. Use a nonce or hash instead.`);
      else if (s === "'unsafe-eval'") warnings.push(`${d} 'unsafe-eval' allows eval(). Remove it if you can.`);
      else if (s === "*" && /script|default|object/.test(d)) warnings.push(`${d} * allows scripts from anywhere.`);
      else if (/^http:/.test(s)) warnings.push(`${d}: ${s} is plain http, which can be tampered with on the way. Use https.`);
      else if (s === "data:" && /script|default/.test(d)) warnings.push(`${d} data: lets attackers run script from a data: URL.`);
    }
  }
  if (!parts.length) throw new Error("Fill in at least one directive, or pick a starting point.");
  if (upgrade) parts.push("upgrade-insecure-requests");
  const has = (d: string) => parts.some((p) => p.startsWith(d + " "));
  if (!has("object-src") && !has("default-src")) warnings.push("No object-src or default-src: plugins are not restricted. Add object-src 'none'.");
  if (!has("base-uri")) warnings.push("No base-uri: an injected <base> tag could redirect relative links. Add base-uri 'self'.");
  const header = parts.join("; ");
  const metaNote = has("frame-ancestors") ? "The <meta> form ignores frame-ancestors; send that one as an HTTP header." : "";
  return { header, metaNote, meta: `<meta http-equiv="Content-Security-Policy" content="${header.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}">`, warnings };
}
export const CSP_PRESETS: Record<string, Record<string, string>> = {
  strict: { "default-src": "'self'", "script-src": "'self'", "style-src": "'self'", "img-src": "'self' data:", "font-src": "'self'", "connect-src": "'self'", "object-src": "'none'", "base-uri": "'self'", "form-action": "'self'", "frame-ancestors": "'none'" },
  site: { "default-src": "'self'", "script-src": "'self'", "style-src": "'self' 'unsafe-inline'", "img-src": "'self' data: https:", "font-src": "'self' https://fonts.gstatic.com", "connect-src": "'self'", "object-src": "'none'", "base-uri": "'self'", "form-action": "'self'", "frame-ancestors": "'self'" },
};

// ============================================================ letters
export interface OfferInput { company: string; address: string; candidate: string; position: string; department: string; startDate: string; ctc: number; probationMonths: number; noticeDays: number; reportsTo: string; location: string; date: string; signer: string; signerTitle: string; currency: string; validDays: number }
export function offerBody(i: OfferInput): { subject: string; paras: string[] } {
  const ctc = fmtMoney(toMinor(i.ctc, i.currency), i.currency), words = amountInWords(toMinor(i.ctc, i.currency), i.currency);
  return {
    subject: `Offer of employment: ${i.position}`,
    paras: [
      `Dear ${i.candidate},`,
      `We are pleased to offer you the position of ${i.position}${i.department ? ` in the ${i.department} team` : ""} at ${i.company}${i.reportsTo ? `, reporting to ${i.reportsTo}` : ""}. Your place of work will be ${i.location || "our office"}, and we would like you to join us on ${prettyDate(i.startDate)}.`,
      `Your annual compensation will be ${ctc} (${words}), paid in monthly instalments less applicable taxes and statutory deductions. A breakup of this amount will be shared with you separately.`,
      `${i.probationMonths > 0 ? `You will be on probation for ${i.probationMonths} month${i.probationMonths === 1 ? "" : "s"} from your joining date. After that, either` : "Either"} party may end the employment ${i.noticeDays > 0 ? `by giving ${i.noticeDays} day${i.noticeDays === 1 ? "" : "s"}' written notice` : "by giving written notice"}.`,
      `This offer is subject to satisfactory verification of your documents and references. Please sign and return a copy of this letter within ${i.validDays} day${i.validDays === 1 ? "" : "s"} to confirm your acceptance; after that the offer lapses.`,
      `We look forward to working with you.`,
    ],
  };
}
export interface ExperienceInput { company: string; address: string; employee: string; designation: string; department: string; from: string; to: string; conduct: string; signer: string; signerTitle: string; date: string; pronoun: "he" | "she" | "they" }
export function tenure(from: string, to: string): { years: number; months: number; days: number } {
  const a = new Date(from + "T00:00:00Z"), b = new Date(to + "T00:00:00Z");
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) throw new Error("Both dates must look like 2024-03-31.");
  if (b < a) throw new Error("The last working day is before the joining date.");
  // The same day `m` months later, held to the end of a shorter month (31 January + 1 month = 29 February).
  const after = (m: number) => Math.min(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + m, a.getUTCDate()), Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + m + 1, 0));
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  if (after(months) > b.getTime()) months--;
  return { years: Math.floor(months / 12), months: months % 12, days: Math.round((b.getTime() - after(months)) / 86400000) };
}
const PRON = { he: ["he", "his", "him"], she: ["she", "her", "her"], they: ["they", "their", "them"] } as const;
export function experienceBody(i: ExperienceInput): { subject: string; paras: string[] } {
  // Both the first and the last working day count, so measure up to the day after the last one.
  const t = tenure(i.from, new Date(Date.parse(`${i.to}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)), [sub, pos, obj] = PRON[i.pronoun], was = i.pronoun === "they" ? "were" : "was";
  const dur = [t.years && `${t.years} year${t.years === 1 ? "" : "s"}`, t.months && `${t.months} month${t.months === 1 ? "" : "s"}`, !t.years && !t.months && `${t.days} day${t.days === 1 ? "" : "s"}`].filter(Boolean).join(" and ");
  return {
    subject: "Experience certificate",
    paras: [
      "To whom it may concern,",
      `This is to certify that ${i.employee} worked with ${i.company} as ${i.designation}${i.department ? ` in the ${i.department} department` : ""} from ${prettyDate(i.from)} to ${prettyDate(i.to)}, a period of ${dur}.`,
      i.conduct.trim() || `During this time ${sub} ${was} found to be sincere and hardworking, and ${pos} conduct was good.`,
      `We thank ${obj} for ${pos} contribution and wish ${obj} success in the future.`,
    ],
  };
}

// ============================================================ late payment interest
export interface LateResult { days: number; chargeable: number; interest: number; fee: number; total: number }
export function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso + "T00:00:00Z"), b = Date.parse(toIso + "T00:00:00Z");
  if (Number.isNaN(a) || Number.isNaN(b)) throw new Error("Both dates must look like 2026-12-31.");
  return Math.round((b - a) / 86400000);
}
export function lateInterest(o: { principal: number; due: string; asOf: string; ratePct: number; per: "year" | "month"; grace: number; flatFee: number; yearDays: number; compound: boolean }): LateResult {
  if (!(o.principal > 0)) throw new Error("The amount due must be above zero.");
  if (!(o.ratePct >= 0)) throw new Error("The rate cannot be negative.");
  const days = Math.max(0, daysBetween(o.due, o.asOf)), chargeable = Math.max(0, days - Math.max(0, o.grace));
  let interest: number;
  if (!o.compound) interest = o.per === "year" ? (o.principal * o.ratePct * chargeable) / (100 * o.yearDays) : (o.principal * o.ratePct * chargeable) / (100 * 30);
  else { const mr = (o.per === "year" ? o.ratePct / 12 : o.ratePct) / 100, m = chargeable / 30; interest = o.principal * (Math.pow(1 + mr, m) - 1); }
  const cents = Math.round(interest * 100) / 100;
  return { days, chargeable, interest: cents, fee: chargeable > 0 ? o.flatFee : 0, total: Math.round((o.principal + cents + (chargeable > 0 ? o.flatFee : 0)) * 100) / 100 };
}

// ============================================================ summary
const STOP = new Set("a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours".split(" "));
export function sentences(text: string): string[] {
  const t = text.replace(/\r/g, "").replace(/\s*\n\s*/g, "\n").replace(/\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|No|Fig|Inc|Ltd|Co)\./g, "$1\u0000");
  return t.split(/(?<=[.!?]["')\]]?)\s+(?=[A-Z0-9"'(\[])|\n{1,}/).map((s) => s.replace(/\u0000/g, ".").trim()).filter((s) => s.length > 1);
}
export const words = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w));
export function summarize(text: string, count: number): { picked: string[]; keywords: string[]; total: number } {
  const sents = sentences(text), total = sents.length;
  if (total < 3) throw new Error("Add a few paragraphs. A summary needs at least three sentences to choose from.");
  const tf = new Map<string, number>(); for (const s of sents) for (const w of words(s)) tf.set(w, (tf.get(w) ?? 0) + 1);
  const max = Math.max(...tf.values(), 1), scored = sents.map((s, i) => {
    const w = words(s); if (w.length < 4) return { i, s, score: 0 };
    const base = w.reduce((a, x) => a + (tf.get(x)! / max), 0) / Math.sqrt(w.length);
    return { i, s, score: base * (i === 0 ? 1.4 : i < 3 ? 1.15 : 1) * (s.length > 400 ? 0.7 : 1) };
  });
  const k = Math.min(Math.max(1, Math.round(count)), total - 1 || 1), top = [...scored].sort((a, b) => b.score - a.score).slice(0, k).sort((a, b) => a.i - b.i);
  return { picked: top.map((t) => t.s), keywords: [...tf.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8).map(([w]) => w), total };
}
