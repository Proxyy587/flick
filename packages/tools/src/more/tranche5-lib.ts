/** Pure logic for tranche 5: XML and JSON, group-by and joins on tables, accents, HMAC, colour harmony, image box maths and hidden-text detection. */
import { isNum } from "./data-lib";

// ============================================================ XML <-> JSON
export interface XNode { name: string; attrs: [string, string][]; children: (XNode | string)[] }
const ENT: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
export const unescapeXml = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === "#") { const cp = e[1]!.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(cp); } catch { return m; } }
  return Object.hasOwn(ENT, e) ? ENT[e]! : m;
});
export const escapeXml = (s: string, attr = false) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(attr ? /"/g : /(?!)/g, "&quot;");
const NAME = /^[A-Za-z_][\w.\-]*(:[A-Za-z_][\w.\-]*)?$/;
export const isXmlName = (s: string) => NAME.test(s) && !/^xml/i.test(s);

export function parseXml(src: string): XNode {
  const s = src.replace(/^\uFEFF/, ""), lineAt = (i: number) => s.slice(0, i).split("\n").length;
  let i = 0, root: XNode | null = null; const stack: XNode[] = [];
  const text = (t: string, at: number) => { if (!t.trim()) return; const top = stack[stack.length - 1]; if (!top) throw new Error(`Text outside the root element on line ${lineAt(at)}.`); top.children.push(unescapeXml(t)); };
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    if (lt < 0) { text(s.slice(i), i); break; }
    if (lt > i) text(s.slice(i, lt), i);
    i = lt;
    if (s.startsWith("<!--", i)) { const e = s.indexOf("-->", i + 4); if (e < 0) throw new Error(`A comment starting on line ${lineAt(i)} is never closed.`); i = e + 3; continue; }
    if (s.startsWith("<![CDATA[", i)) { const e = s.indexOf("]]>", i); if (e < 0) throw new Error(`A CDATA section starting on line ${lineAt(i)} is never closed.`); const top = stack[stack.length - 1]; if (!top) throw new Error(`Text outside the root element on line ${lineAt(i)}.`); top.children.push(s.slice(i + 9, e)); i = e + 3; continue; }
    if (s.startsWith("<?", i)) { const e = s.indexOf("?>", i); if (e < 0) throw new Error(`A declaration on line ${lineAt(i)} is never closed.`); i = e + 2; continue; }
    if (s.startsWith("<!", i)) { let depth = 0, j = i; for (; j < s.length; j++) { if (s[j] === "<") depth++; else if (s[j] === ">" && --depth === 0) break; } i = j + 1; continue; }
    if (s[i + 1] === "/") {
      const e = s.indexOf(">", i); if (e < 0) throw new Error(`A closing tag on line ${lineAt(i)} is never finished.`);
      const name = s.slice(i + 2, e).trim(), top = stack.pop();
      if (!top) throw new Error(`</${name}> on line ${lineAt(i)} closes something that was never opened.`);
      if (top.name !== name) throw new Error(`Line ${lineAt(i)}: expected </${top.name}> but found </${name}>.`);
      i = e + 1; continue;
    }
    // start tag
    // Sticky on the whole string: icon paths and inline images can make one tag far longer than any fixed window.
    const tag = /<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y; tag.lastIndex = i;
    const m = tag.exec(s);
    if (!m) throw new Error(`The tag on line ${lineAt(i)} is not valid XML: ${s.slice(i, i + 40).split("\n")[0]}`);
    const node: XNode = { name: m[1]!, attrs: [], children: [] };
    if (!NAME.test(node.name)) throw new Error(`"${node.name}" on line ${lineAt(i)} is not a valid element name.`);
    for (const a of m[2]!.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) { if (node.attrs.some(([k]) => k === a[1])) throw new Error(`Line ${lineAt(i)}: the attribute "${a[1]}" appears twice on <${node.name}>.`); node.attrs.push([a[1]!, unescapeXml(a[2] ?? a[3] ?? "")]); }
    const top = stack[stack.length - 1];
    if (top) top.children.push(node); else if (root) throw new Error(`Line ${lineAt(i)}: there is more than one root element. XML allows only one.`); else root = node;
    if (!m[3]) stack.push(node);
    i += m[0].length;
  }
  if (stack.length) throw new Error(`<${stack[stack.length - 1]!.name}> is never closed.`);
  if (!root) throw new Error("No XML element found.");
  return root;
}
const typed = (v: string, on: boolean): unknown => {
  if (!on) return v;
  if (v === "true") return true; if (v === "false") return false; if (v === "null") return null;
  return isNum(v) && String(Number(v)) === v ? Number(v) : v;
};
export interface ToJsonOpts { attrPrefix: string; typed: boolean }
export function xmlToValue(n: XNode, o: ToJsonOpts): unknown {
  const kids = n.children.filter((c): c is XNode => typeof c !== "string"), txt = n.children.filter((c): c is string => typeof c === "string").join("").trim();
  if (!n.attrs.length && !kids.length) return txt === "" ? null : typed(txt, o.typed);
  const out: Record<string, unknown> = {};
  for (const [k, v] of n.attrs) out[o.attrPrefix + k] = typed(v, o.typed);
  const many = new Set<string>();
  for (const c of kids) {
    const v = xmlToValue(c, o);
    if (many.has(c.name)) (out[c.name] as unknown[]).push(v);
    else if (Object.hasOwn(out, c.name)) { out[c.name] = [out[c.name], v]; many.add(c.name); }
    else Object.defineProperty(out, c.name, { value: v, enumerable: true, writable: true, configurable: true }); // "constructor" and "__proto__" are ordinary tag names
  }
  if (txt) out["#text"] = typed(txt, o.typed);
  return out;
}
export const xmlToJson = (src: string, o: ToJsonOpts) => { const r = parseXml(src); return { [r.name]: xmlToValue(r, o) }; };

export function valueToXml(name: string, v: unknown, prefix: string, depth = 0, indent = "  "): string {
  if (!isXmlName(name)) throw new Error(`"${name}" cannot be an XML element name. Names start with a letter and use letters, digits, - _ . only.`);
  const pad = indent.repeat(depth);
  if (Array.isArray(v)) return v.map((x) => valueToXml(name, x, prefix, depth, indent)).join("\n");
  if (v === null || v === undefined) return `${pad}<${name}/>`;
  if (typeof v !== "object") return `${pad}<${name}>${escapeXml(String(v))}</${name}>`;
  const attrs: string[] = [], kids: string[] = []; let text = "";
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (prefix && k.startsWith(prefix) && k.length > prefix.length && !Array.isArray(x) && (x === null || typeof x !== "object")) {
      const an = k.slice(prefix.length); if (!isXmlName(an) && !/^(xmlns(:[\w.\-]+)?|xml:(lang|space|id|base))$/.test(an)) throw new Error(`"${an}" cannot be an attribute name.`); attrs.push(` ${an}="${escapeXml(String(x ?? ""), true)}"`);
    } else if (k === "#text") text = escapeXml(String(x ?? ""));
    else kids.push(valueToXml(k, x, prefix, depth + 1, indent));
  }
  const open = `${pad}<${name}${attrs.join("")}`;
  if (!kids.length) return text ? `${open}>${text}</${name}>` : `${open}/>`;
  return `${open}>${text ? "\n" + pad + indent + text : ""}\n${kids.join("\n")}\n${pad}</${name}>`;
}
export function jsonToXml(src: string, rootName: string, prefix: string, declaration: boolean): string {
  let v: unknown; try { v = JSON.parse(src); } catch (e) { throw new Error(`That is not valid JSON: ${(e as Error).message}`); }
  const keys = v && typeof v === "object" && !Array.isArray(v) ? Object.keys(v) : [];
  const only = keys.length === 1 ? (v as Record<string, unknown>)[keys[0]!] : undefined;
  // A list under the only key would give several root elements, which is not XML.
  const single = keys.length === 1 && !(prefix && keys[0]!.startsWith(prefix)) && keys[0] !== "#text" && !(Array.isArray(only) && only.length !== 1);
  const body = single ? valueToXml(keys[0]!, (v as Record<string, unknown>)[keys[0]!], prefix) : valueToXml(rootName || "root", Array.isArray(v) ? { item: v } : v, prefix);
  return (declaration ? '<?xml version="1.0" encoding="UTF-8"?>\n' : "") + body + "\n";
}

// ============================================================ group by / pivot
export type Agg = "count" | "sum" | "avg" | "min" | "max" | "distinct";
export interface AggSpec { col: string; fn: Agg }
export const num = (s: string): number => Number(s.replace(/[,\s$₹€£]/g, "").replace(/^\((.*)\)$/, "-$1"));
export function colIndex(header: string[], ref: string, what: string): number {
  const r = ref.trim(); if (!r) throw new Error(`Name the ${what}.`);
  let k = header.findIndex((h) => h.trim().toLowerCase() === r.toLowerCase());
  if (k < 0 && /^\d+$/.test(r) && Number(r) >= 1 && Number(r) <= header.length) k = Number(r) - 1;
  if (k < 0) throw new Error(`There is no column "${r}" for the ${what}. The columns are: ${header.map((h) => h || "(blank)").join(", ")}.`);
  return k;
}
export function parseAggs(text: string): AggSpec[] {
  const out: AggSpec[] = [];
  for (const part of text.split(/[,\n;]/).map((p) => p.trim()).filter(Boolean)) {
    const m = /^(.+?)\s*[:=]\s*(count|sum|avg|average|mean|min|max|distinct)$/i.exec(part) ?? (/^(count|rows)$/i.test(part) ? [part, "*", "count"] as unknown as RegExpExecArray : null);
    if (!m) throw new Error(`"${part}" is not a calculation. Write it as column:function, like Sales:sum. Functions: count, sum, avg, min, max, distinct.`);
    const fn = m[2]!.toLowerCase(); out.push({ col: m[1]!, fn: (fn === "average" || fn === "mean" ? "avg" : fn) as Agg });
  }
  return out;
}
const fmtN = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 1e6) / 1e6) : "");
function aggregate(rows: string[][], idx: number, fn: Agg): string {
  if (fn === "count") return String(rows.length);
  const cells = rows.map((r) => (r[idx] ?? "").trim());
  if (fn === "distinct") return String(new Set(cells.filter(Boolean)).size);
  const nums = cells.filter((c) => c !== "" && isNum(c.replace(/[,\s$₹€£]/g, ""))).map(num);
  if (!nums.length) return "";
  if (fn === "sum") return fmtN(nums.reduce((a, b) => a + b, 0));
  if (fn === "avg") return fmtN(nums.reduce((a, b) => a + b, 0) / nums.length);
  return fmtN(nums.reduce((a, b) => (fn === "min" ? Math.min(a, b) : Math.max(a, b)))); // no spread: it overflows on large columns
}
export interface GroupResult { header: string[]; rows: string[][]; groups: number; skippedNonNumeric: number }
export function groupBy(header: string[], rows: string[][], by: string[], aggs: AggSpec[], pivot = ""): GroupResult {
  if (!by.length) throw new Error("Name at least one column to group by.");
  const bi = by.map((b) => colIndex(header, b, "group column"));
  const specs = (aggs.length ? aggs : [{ col: "*", fn: "count" as Agg }]).map((a) => ({ ...a, idx: a.fn === "count" && a.col === "*" ? -1 : colIndex(header, a.col, "calculation column") }));
  const label = (a: (typeof specs)[number]) => (a.idx < 0 ? "Count" : `${header[a.idx]} (${a.fn})`);
  const key = (r: string[], ix: number[]) => ix.map((i) => (r[i] ?? "").trim()).join("\u0001");
  const pi = pivot.trim() ? colIndex(header, pivot, "pivot column") : -1;
  const groups = new Map<string, string[][]>();
  for (const r of rows) { const k = key(r, bi); (groups.get(k) ?? groups.set(k, []).get(k)!).push(r); }
  const sorted = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" }));
  let skipped = 0; for (const a of specs) if (a.idx >= 0 && a.fn !== "count" && a.fn !== "distinct") for (const r of rows) { const c = (r[a.idx] ?? "").trim(); if (c !== "" && !isNum(c.replace(/[,\s$₹€£]/g, ""))) skipped++; }
  if (pi < 0) return { header: [...bi.map((i) => header[i]!), ...specs.map(label)], rows: sorted.map(([, g]) => [...bi.map((i) => (g[0]![i] ?? "").trim()), ...specs.map((a) => aggregate(g, a.idx, a.fn))]), groups: sorted.length, skippedNonNumeric: skipped };
  const pvals = [...new Set(rows.map((r) => (r[pi] ?? "").trim()))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  if (pvals.length > 200) throw new Error(`The pivot column has ${pvals.length} different values, which would make a very wide table. Pick a column with fewer.`);
  const head = [...bi.map((i) => header[i]!)]; for (const p of pvals) for (const a of specs) head.push(specs.length > 1 ? `${p || "(blank)"} · ${label(a)}` : p || "(blank)");
  return { header: head, rows: sorted.map(([, g]) => { const row = bi.map((i) => (g[0]![i] ?? "").trim()); for (const p of pvals) { const sub = g.filter((r) => (r[pi] ?? "").trim() === p); for (const a of specs) row.push(sub.length ? aggregate(sub, a.idx, a.fn) : a.fn === "count" || a.fn === "distinct" ? "0" : ""); } return row; }), groups: sorted.length, skippedNonNumeric: skipped };
}

// ============================================================ join (VLOOKUP)
export type JoinKind = "left" | "inner" | "unmatched";
export interface JoinResult { header: string[]; rows: string[][]; matched: number; unmatched: number; duplicateKeys: number; added: string[] }
const norm = (s: string, loose: boolean) => (loose ? s.trim().toLowerCase().replace(/\s+/g, " ") : s);
export function joinTables(main: { header: string[]; rows: string[][] }, look: { header: string[]; rows: string[][] }, mainKey: string, lookKey: string, kind: JoinKind, loose: boolean, bring: string[]): JoinResult {
  const mk = colIndex(main.header, mainKey, "key in the first file"), lk = colIndex(look.header, lookKey || mainKey, "key in the second file");
  const want = bring.length ? bring.map((b) => colIndex(look.header, b, "column to bring in")) : look.header.map((_, i) => i).filter((i) => i !== lk);
  if (!want.length) throw new Error("The second file has no other columns to bring in.");
  const map = new Map<string, string[]>(); let dups = 0;
  for (const r of look.rows) { const k = norm(r[lk] ?? "", loose); if (k === "") continue; if (map.has(k)) dups++; else map.set(k, r); }
  const used = new Set(main.header.map((h) => h.toLowerCase())), added = want.map((i) => { let n = look.header[i] || `Column ${i + 1}`; if (used.has(n.toLowerCase())) n += " (2)"; used.add(n.toLowerCase()); return n; });
  const out: string[][] = []; let matched = 0, unmatched = 0;
  for (const r of main.rows) {
    const hit = map.get(norm(r[mk] ?? "", loose));
    if (hit) { matched++; if (kind !== "unmatched") out.push([...r, ...want.map((i) => hit[i] ?? "")]); }
    else { unmatched++; if (kind === "left") out.push([...r, ...want.map(() => "")]); else if (kind === "unmatched") out.push([...r]); }
  }
  return { header: kind === "unmatched" ? main.header : [...main.header, ...added], rows: out, matched, unmatched, duplicateKeys: dups, added };
}

// ============================================================ accents
const SPECIAL: [RegExp, string][] = [[/ß/g, "ss"], [/ẞ/g, "SS"], [/æ/g, "ae"], [/Æ/g, "AE"], [/œ/g, "oe"], [/Œ/g, "OE"], [/ø/g, "o"], [/Ø/g, "O"], [/đ/g, "d"], [/Đ/g, "D"], [/ð/g, "d"], [/Ð/g, "D"], [/þ/g, "th"], [/Þ/g, "Th"], [/ł/g, "l"], [/Ł/g, "L"], [/ı/g, "i"]];
/** Strips accents from Latin letters only; Devanagari, Arabic and other scripts keep their marks, which are part of the letters. */
export function removeAccents(s: string, specials = true): string {
  let t = s.normalize("NFD").replace(/([A-Za-z])[\u0300-\u036f]+/g, "$1").normalize("NFC");
  if (specials) for (const [re, to] of SPECIAL) t = t.replace(re, to);
  return t;
}
export const slugify = (s: string) => removeAccents(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// ============================================================ HMAC
export const toHex = (b: ArrayBuffer | Uint8Array) => [...(b instanceof Uint8Array ? b : new Uint8Array(b))].map((x) => x.toString(16).padStart(2, "0")).join("");
export const toBase64 = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
export function keyBytes(key: string, enc: "text" | "hex" | "base64"): Uint8Array {
  if (enc === "text") return new TextEncoder().encode(key);
  if (enc === "hex") { const h = key.replace(/\s|^0x/gi, ""); if (!/^([0-9a-f]{2})*$/i.test(h)) throw new Error("A hex key uses digits 0-9 and letters a-f, in pairs."); return Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16)); }
  try { return Uint8Array.from(atob(key.replace(/\s/g, "")), (c) => c.charCodeAt(0)); } catch { throw new Error("That is not valid Base64."); }
}
export const sameBytes = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

// ============================================================ colour harmony
export const hexToHsl = (hex: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim()); if (!m) throw new Error(`"${hex.trim()}" is not a colour. Use a hex code like #2f54ff.`);
  const h = m[1]!.length === 3 ? m[1]!.replace(/./g, "$&$&") : m[1]!, r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4), 16) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l * 100];
  const s = d / (1 - Math.abs(2 * l - 1)), hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(hh * 60 + 360) % 360, s * 100, l * 100];
};
export const hslToHex = (h: number, s: number, l: number): string => {
  const S = s / 100, L = l / 100, k = (n: number) => (n + h / 30) % 12, a = S * Math.min(L, 1 - L), f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return "#" + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
};
export const HARMONIES: Record<string, { name: string; hues: number[]; note: string }> = {
  complementary: { name: "Complementary", hues: [0, 180], note: "Opposites. Maximum contrast: use one as the accent." },
  split: { name: "Split complementary", hues: [0, 150, 210], note: "Contrast with less tension than a straight opposite." },
  triadic: { name: "Triadic", hues: [0, 120, 240], note: "Three evenly spaced colours. Lively: let one lead." },
  tetradic: { name: "Tetradic", hues: [0, 60, 180, 240], note: "Two complementary pairs. Rich, but needs a dominant colour." },
  square: { name: "Square", hues: [0, 90, 180, 270], note: "Four evenly spaced colours." },
  analogous: { name: "Analogous", hues: [-30, 0, 30], note: "Neighbours. Calm and cohesive." },
};
export const harmony = (hex: string, kind: string): string[] => { const [h, s, l] = hexToHsl(hex), d = HARMONIES[kind]; if (!d) throw new Error("Unknown scheme."); return d.hues.map((x) => hslToHex((h + x + 360) % 360, s, l)); };

// ============================================================ image boxes
export const squareBox = (w: number, h: number, marginPct: number) => { const side = Math.max(w, h), m = Math.round((side * Math.max(0, marginPct)) / 100), full = side + 2 * m; return { side: full, x: Math.round((full - w) / 2), y: Math.round((full - h) / 2) }; };
export interface Slice { x: number; y: number; w: number; h: number }
/** Cuts the part of a w×h picture that fits `n` slides of rw:rh side by side, centred, and returns the n slices in source pixels. */
export function carouselSlices(w: number, h: number, n: number, rw: number, rh: number): { slices: Slice[]; cropped: boolean } {
  const A = (n * rw) / rh; let cw = w, ch = h;
  if (w / h > A) cw = Math.round(h * A); else ch = Math.round(w / A);
  const x0 = Math.floor((w - cw) / 2), y0 = Math.floor((h - ch) / 2), slices: Slice[] = [];
  for (let i = 0; i < n; i++) { const a = x0 + Math.round((cw * i) / n), b = x0 + Math.round((cw * (i + 1)) / n); slices.push({ x: a, y: y0, w: b - a, h: ch }); }
  return { slices, cropped: cw < w || ch < h };
}

// ============================================================ hidden text under boxes
/** True when (almost) every pixel in the box is near black: text that exists in the file but is covered by a filled box. Real white-on-black text has bright glyph pixels and does not qualify. */
export function coveredByDark(rgba: Uint8ClampedArray, imgW: number, imgH: number, box: { x: number; y: number; w: number; h: number }, lumMax = 50, frac = 0.97): boolean {
  const x0 = Math.max(0, Math.floor(box.x)), y0 = Math.max(0, Math.floor(box.y)), x1 = Math.min(imgW, Math.ceil(box.x + box.w)), y1 = Math.min(imgH, Math.ceil(box.y + box.h));
  let total = 0, dark = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * imgW + x) * 4; total++; if (0.2126 * rgba[i]! + 0.7152 * rgba[i + 1]! + 0.0722 * rgba[i + 2]! <= lumMax && rgba[i + 3]! > 200) dark++; }
  return total >= 12 && dark / total >= frac;
}
