// Pure logic for tranche 1: subtitles, JSON-to-code, site files, privacy scan. No DOM, no network.
import { parseJson } from "./data-lib";
import { checkGstin, checkPan, luhnValid } from "./longtail-math";
import { verhoeffValid } from "./daily-math";

// ---------- Subtitles ----------
export interface Cue { start: number; end: number; text: string }

const TS = /(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/;
function tsToMs(m: RegExpMatchArray): number {
  return ((Number(m[1] ?? 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]!.padEnd(3, "0"));
}
/** Reads SRT or WebVTT. Returns cues in file order; throws on a file with no cues. */
export function parseSubtitles(raw: string): Cue[] {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const cues: Cue[] = [];
  for (const block of text.split(/\n{2,}/)) {
    const lines = block.split("\n");
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const [a, b] = lines[i]!.split("-->");
    const ma = a!.trim().match(TS), mb = b!.trim().match(TS);
    if (!ma || !mb) continue;
    cues.push({ start: tsToMs(ma), end: tsToMs(mb), text: lines.slice(i + 1).join("\n").trim() });
  }
  if (!cues.length) throw new Error("No captions found. Paste an SRT or WebVTT file.");
  return cues;
}
const p = (n: number, w = 2) => String(n).padStart(w, "0");
export function fmtTime(ms: number, sep: "," | "."): string {
  const t = Math.max(0, Math.round(ms));
  return `${p(Math.floor(t / 3600000))}:${p(Math.floor(t / 60000) % 60)}:${p(Math.floor(t / 1000) % 60)}${sep}${p(t % 1000, 3)}`;
}
export const toSrt = (cues: Cue[]) => cues.map((c, i) => `${i + 1}\n${fmtTime(c.start, ",")} --> ${fmtTime(c.end, ",")}\n${c.text}`).join("\n\n") + "\n";
export const toVtt = (cues: Cue[]) => "WEBVTT\n\n" + cues.map((c) => `${fmtTime(c.start, ".")} --> ${fmtTime(c.end, ".")}\n${c.text}`).join("\n\n") + "\n";
export const isVtt = (raw: string) => /^\uFEFF?WEBVTT/.test(raw.trimStart());
/** Shift every caption by `seconds` (negative = earlier) and optionally stretch the timeline by `factor` (for 23.976 to 25 fps drift). Captions pushed before 0 are clipped or dropped. */
export function shiftCues(cues: Cue[], seconds: number, factor = 1): Cue[] {
  const out: Cue[] = [];
  for (const c of cues) {
    const s = c.start * factor + seconds * 1000, e = c.end * factor + seconds * 1000;
    if (e <= 0) continue;
    out.push({ ...c, start: Math.max(0, s), end: e });
  }
  return out;
}

// ---------- JSON to code ----------
export type T =
  | { k: "str" | "int" | "float" | "bool" | "any" | "null" }
  | { k: "arr"; of: T }
  | { k: "obj"; fields: Field[] };
export interface Field { key: string; type: T; optional: boolean; nullable: boolean }

export function inferType(v: unknown): T {
  if (v === null) return { k: "null" }; // "null" is shown as "any" unless another record gives it a type
  if (typeof v === "string") return { k: "str" };
  if (typeof v === "boolean") return { k: "bool" };
  if (typeof v === "number") return { k: Number.isInteger(v) ? "int" : "float" };
  if (Array.isArray(v)) return { k: "arr", of: v.length ? v.map(inferType).reduce(mergeT) : { k: "null" } };
  if (typeof v === "object") return { k: "obj", fields: Object.entries(v as object).map(([key, x]) => { const t = inferType(x); return { key, type: t, optional: false, nullable: t.k === "null" }; }) };
  return { k: "any" };
}
export function mergeT(a: T, b: T): T {
  if (a.k === "null") return b; if (b.k === "null") return a;
  if (a.k === b.k) {
    if (a.k === "arr" && b.k === "arr") return { k: "arr", of: mergeT(a.of, b.of) };
    if (a.k === "obj" && b.k === "obj") {
      const keys = [...new Set([...a.fields.map((f) => f.key), ...b.fields.map((f) => f.key)])];
      return { k: "obj", fields: keys.map((key) => {
        const fa = a.fields.find((f) => f.key === key), fb = b.fields.find((f) => f.key === key);
        if (fa && fb) return { key, type: mergeT(fa.type, fb.type), optional: fa.optional || fb.optional, nullable: fa.nullable || fb.nullable };
        const f = (fa ?? fb)!; return { ...f, optional: true };
      }) };
    }
    return a;
  }
  if ((a.k === "int" && b.k === "float") || (a.k === "float" && b.k === "int")) return { k: "float" };
  return { k: "any" };
}

const words = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean);
export const pascal = (s: string) => words(s).map((w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase()).join("") || "Field";
export const camel = (s: string) => { const w = words(s); return w.length ? w[0]!.toLowerCase() + w.slice(1).map((x) => x[0]!.toUpperCase() + x.slice(1).toLowerCase()).join("") : "field"; };
export const snake = (s: string) => words(s).map((w) => w.toLowerCase()).join("_") || "field";
const singular = (s: string) => s.replace(/ies$/i, "y").replace(/(ss|us)$/i, "$1").replace(/s$/i, "") || s;
const ident = (s: string) => /^[A-Za-z_]/.test(s) ? s : "_" + s;
const RESERVED: Record<Lang, Set<string>> = {
  go: new Set(),
  python: new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" ")),
  swift: new Set("associatedtype class deinit enum extension fileprivate func import init inout internal let open operator private protocol public rethrows static struct subscript typealias var break case continue default defer do else fallthrough for guard if in repeat return switch where while as Any catch false is nil super self Self throw throws true try".split(" ")),
  kotlin: new Set("as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while".split(" ")),
};
/** Two JSON keys can clean up to the same name ("user_id", "userId"), which would not compile. */
function uniqueIn(used: Set<string>, n: string): string { let u = n, i = 2; while (used.has(u)) u = n + i++; used.add(u); return u; }
/** A key written inside a quoted string literal. */
const lit = (s: string) => JSON.stringify(s).slice(1, -1);

export type Lang = "go" | "python" | "swift" | "kotlin";
export interface GenOptions { root: string; kotlin?: "kotlinx" | "gson" | "plain" }

interface Decl { name: string; fields: Field[] }
/** Walks the type, names each nested object, de-duplicates identical names, returns declarations leaves-first. */
function collect(root: T, rootName: string): { decls: Decl[]; nameOf: Map<object, string> } {
  const decls: Decl[] = [], nameOf = new Map<object, string>(), used = new Set(["String", "Int", "Long", "Double", "Bool", "Boolean", "List", "Any", "Optional", "JsonElement"]);
  const unique = (n: string) => uniqueIn(used, /^[A-Z]/.test(n) ? n : "T" + n);
  const walk = (t: T, hint: string) => {
    if (t.k === "arr") return walk(t.of, singular(hint));
    if (t.k !== "obj") return;
    const name = unique(pascal(hint));
    nameOf.set(t, name);
    for (const f of t.fields) walk(f.type, f.key);
    decls.push({ name, fields: t.fields });
  };
  walk(root, rootName);
  return { decls, nameOf };
}
const nameFor = (t: T, m: Map<object, string>): string => (t.k === "arr" ? nameFor(t.of, m) : m.get(t) ?? "");

function typeStr(t: T, lang: Lang, nm: Map<object, string>): string {
  const base = (): string => {
    switch (t.k) {
      case "str": return { go: "string", python: "str", swift: "String", kotlin: "String" }[lang];
      case "int": return { go: "int64", python: "int", swift: "Int", kotlin: "Long" }[lang];
      case "float": return { go: "float64", python: "float", swift: "Double", kotlin: "Double" }[lang];
      case "bool": return { go: "bool", python: "bool", swift: "Bool", kotlin: "Boolean" }[lang];
      case "obj": return nm.get(t)!;
      case "arr": { const e = typeStr(t.of, lang, nm); return { go: `[]${e}`, python: `list[${e}]`, swift: `[${e}]`, kotlin: `List<${e}>` }[lang]; }
      default: return { go: "any", python: "Any", swift: "AnyCodable", kotlin: "JsonElement" }[lang];
    }
  };
  return base();
}

export function generateCode(json: string, lang: Lang, opt: GenOptions): string {
  const v = parseJson(json);
  let root = inferType(v);
  if (root.k === "arr" && root.of.k !== "obj") throw new Error("The top level is a list of plain values. Wrap it in an object, or give a list of objects.");
  if (root.k !== "obj" && root.k !== "arr") throw new Error("The top level must be an object or a list of objects.");
  const rootName = opt.root.trim() || "Root";
  const { decls, nameOf } = collect(root, rootName);
  const out: string[] = [];
  const topIsList = root.k === "arr";
  const hasAny = /"k":"(any|null)"/.test(JSON.stringify(root));
  if (lang === "go") {
    for (const d of decls) {
      const used = new Set<string>();
      const rows = d.fields.map((f) => {
        const ty = typeStr(f.type, "go", nameOf), ptr = (f.optional || f.nullable) && !["arr", "any", "null"].includes(f.type.k) ? "*" : "";
        const n = pascal(f.key), tag = `json:"${lit(f.key)}${f.optional ? ",omitempty" : ""}"`;
        return [uniqueIn(used, /^[A-Z]/.test(n) ? n : "X" + n), ptr + ty, tag.includes("`") ? JSON.stringify(tag) : `\`${tag}\``];
      });
      const w0 = Math.max(...rows.map((r) => r[0]!.length)), w1 = Math.max(...rows.map((r) => r[1]!.length));
      out.push(`type ${d.name} struct {\n${rows.map((r) => `\t${r[0]!.padEnd(w0)} ${r[1]!.padEnd(w1)} ${r[2]}`).join("\n")}\n}`);
    }
    if (topIsList) out.push(`// The JSON is a list: decode it into []${nameFor(root, nameOf)}.`);
  } else if (lang === "python") {
    out.push(`from __future__ import annotations\nfrom dataclasses import dataclass\nfrom typing import Any, Optional`);
    for (const d of decls) {
      const req = d.fields.filter((f) => !f.optional && !f.nullable), opt2 = d.fields.filter((f) => f.optional || f.nullable);
      const used = new Set<string>();
      const line = (f: Field) => { let n = ident(snake(f.key)); if (RESERVED.python.has(n)) n += "_"; n = uniqueIn(used, n); const ty = typeStr(f.type, "python", nameOf), o = f.optional || f.nullable; return `    ${n}: ${o ? `Optional[${ty}] = None` : ty}${n !== f.key ? `  # JSON key "${lit(f.key)}"` : ""}`; };
      out.push(`@dataclass\nclass ${d.name}:\n${[...req, ...opt2].map(line).join("\n") || "    pass"}`);
    }
    if (topIsList) out.push(`# The JSON is a list: build a list of ${nameFor(root, nameOf)}.`);
    out[0] = out[0] + "\n";
  } else if (lang === "swift") {
    if (hasAny) out.push(`// AnyCodable is not in the standard library: swap it for your own type or a package.`);
    for (const d of decls) {
      const used = new Set<string>();
      const props = d.fields.map((f) => { const ty = typeStr(f.type, "swift", nameOf), o = f.optional || f.nullable; return { n: uniqueIn(used, ident(camel(f.key))), key: f.key, ty: ty + (o ? "?" : "") }; });
      const diff = props.some((q) => q.n !== q.key), esc = (n: string) => (RESERVED.swift.has(n) ? `\`${n}\`` : n);
      const keys = diff ? `\n\n    enum CodingKeys: String, CodingKey {\n${props.map((q) => q.n === q.key ? `        case ${esc(q.n)}` : `        case ${esc(q.n)} = "${lit(q.key)}"`).join("\n")}\n    }` : "";
      out.push(`struct ${d.name}: Codable {\n${props.map((q) => `    let ${esc(q.n)}: ${q.ty}`).join("\n")}${keys}\n}`);
    }
    if (topIsList) out.push(`// The JSON is a list: decode [${nameFor(root, nameOf)}].self.`);
  } else {
    const mode = opt.kotlin ?? "kotlinx";
    const at = out.length;
    for (const d of decls) {
      const used = new Set<string>();
      const rows = d.fields.map((f) => {
        const n = uniqueIn(used, ident(camel(f.key))), o = f.optional || f.nullable, ty = typeStr(f.type, "kotlin", nameOf) + (o ? "?" : "") + (o ? " = null" : "");
        const ann = n === f.key || mode === "plain" ? "" : mode === "kotlinx" ? `@SerialName("${lit(f.key).replace(/\$/g, "\\$")}") ` : `@SerializedName("${lit(f.key).replace(/\$/g, "\\$")}") `;
        return `    ${ann}val ${RESERVED.kotlin.has(n) ? `\`${n}\`` : n}: ${ty}`;
      });
      out.push(`${mode === "kotlinx" ? "@Serializable\n" : ""}${rows.length ? `data class ${d.name}(\n${rows.join(",\n")}\n)` : `class ${d.name}`}`);
    }
    const hasAny = out.some((x) => x.includes(": JsonElement") || x.includes("<JsonElement"));
    const imp = mode === "kotlinx" ? `import kotlinx.serialization.SerialName\nimport kotlinx.serialization.Serializable${hasAny ? "\nimport kotlinx.serialization.json.JsonElement" : ""}` : mode === "gson" ? `${hasAny ? "import com.google.gson.JsonElement\n" : ""}import com.google.gson.annotations.SerializedName` : "";
    if (imp) out.splice(at, 0, imp + "\n");
    if (topIsList) out.push(`// The JSON is a list: decode List<${nameFor(root, nameOf)}>.`);
  }
  return out.join("\n\n") + "\n";
}

// ---------- Site files ----------
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export interface Warn { level: "warn" | "ok"; msg: string }

export interface OgInput { title: string; description: string; url: string; image: string; siteName: string; type: string; locale: string; card: string; handle: string; imageAlt: string }
export function openGraphTags(i: OgInput): { html: string; warnings: string[] } {
  const w: string[] = [];
  if (!i.title.trim()) throw new Error("Give the page a title.");
  if (i.title.length > 60) w.push(`The title is ${i.title.length} characters; most previews cut it near 60.`);
  if (i.description.length > 160) w.push(`The description is ${i.description.length} characters; most previews cut it near 160.`);
  if (i.url && !/^https?:\/\//i.test(i.url)) throw new Error("The page address must start with https:// (or http://).");
  if (i.image && !/^https?:\/\//i.test(i.image)) throw new Error("The image address must be a full URL starting with https://. Relative paths do not work in previews.");
  if (!i.image) w.push("No image: links will share as plain text cards. Use 1200 x 630 pixels.");
  if (i.handle && !/^@?\w{1,15}$/.test(i.handle)) throw new Error("A Twitter/X handle is up to 15 letters, digits or underscores, such as @flickapp.");
  const m = (a: string, k: string, v: string) => (v.trim() ? `<meta ${a}="${k}" content="${esc(v.trim())}">` : "");
  const handle = i.handle ? "@" + i.handle.replace(/^@/, "") : "";
  const lines = [
    m("property", "og:title", i.title), m("property", "og:description", i.description), m("property", "og:type", i.type), m("property", "og:url", i.url),
    m("property", "og:image", i.image), i.image ? m("property", "og:image:alt", i.imageAlt) : "", m("property", "og:site_name", i.siteName), m("property", "og:locale", i.locale),
    m("name", "twitter:card", i.card), m("name", "twitter:title", i.title), m("name", "twitter:description", i.description), m("name", "twitter:image", i.image), m("name", "twitter:site", handle),
  ].filter(Boolean);
  return { html: lines.join("\n") + "\n", warnings: w };
}

export interface MetaInput { title: string; description: string; canonical: string; index: boolean; follow: boolean; author: string; keywords: string; themeColor: string; lang: string }
export function metaTags(i: MetaInput): { html: string; warnings: string[] } {
  const w: string[] = [];
  if (!i.title.trim()) throw new Error("Give the page a title.");
  if (i.title.length > 60) w.push(`The title is ${i.title.length} characters; search results cut it near 60.`);
  if (i.description && i.description.length > 160) w.push(`The description is ${i.description.length} characters; search results cut it near 160.`);
  if (!i.description.trim()) w.push("No description: search engines will pick a snippet themselves.");
  if (i.canonical && !/^https?:\/\//i.test(i.canonical)) throw new Error("The canonical address must be a full URL starting with https://.");
  if (i.themeColor && !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(i.themeColor.trim())) throw new Error("Theme colour must be a hex colour such as #0a0a0a.");
  const m = (n: string, v: string) => (v.trim() ? `<meta name="${n}" content="${esc(v.trim())}">` : "");
  const robots = `${i.index ? "index" : "noindex"}, ${i.follow ? "follow" : "nofollow"}`;
  const lines = [
    `<meta charset="utf-8">`, `<meta name="viewport" content="width=device-width, initial-scale=1">`, `<title>${esc(i.title.trim())}</title>`,
    m("description", i.description), i.index && i.follow ? "" : m("robots", robots), m("author", i.author), m("keywords", i.keywords), m("theme-color", i.themeColor),
    i.canonical ? `<link rel="canonical" href="${esc(i.canonical.trim())}">` : "",
  ].filter(Boolean);
  if (!i.index) w.push("This page is set to noindex: it will not appear in search results.");
  return { html: lines.join("\n") + "\n", warnings: w };
}

export const AI_CRAWLERS = ["GPTBot", "ChatGPT-User", "OAI-SearchBot", "ClaudeBot", "anthropic-ai", "Google-Extended", "CCBot", "PerplexityBot", "Bytespider", "Applebot-Extended", "cohere-ai", "Meta-ExternalAgent"];
export interface RobotsInput { blockAll: boolean; disallow: string[]; allow: string[]; sitemaps: string[]; crawlDelay: number; blockAi: boolean }
export function robotsTxt(i: RobotsInput): string {
  const path = (s: string) => { if (!/^(\/|\*)/.test(s)) throw new Error(`"${s}" must start with / (for example /admin/).`); return s; };
  for (const s of i.sitemaps) if (!/^https?:\/\//i.test(s)) throw new Error(`The sitemap "${s}" must be a full URL starting with https://.`);
  if (i.crawlDelay < 0 || i.crawlDelay > 600) throw new Error("Crawl delay is 0 to 600 seconds.");
  const out: string[] = [];
  if (i.blockAi) out.push(AI_CRAWLERS.map((b) => `User-agent: ${b}`).join("\n") + "\nDisallow: /");
  const g = ["User-agent: *"];
  if (i.blockAll) g.push("Disallow: /");
  else {
    for (const a of i.allow) g.push(`Allow: ${path(a)}`);
    if (i.disallow.length) for (const d of i.disallow) g.push(`Disallow: ${path(d)}`); else g.push("Disallow:");
  }
  if (i.crawlDelay > 0) g.push(`Crawl-delay: ${i.crawlDelay}`);
  out.push(g.join("\n"));
  if (i.sitemaps.length) out.push(i.sitemaps.map((s) => `Sitemap: ${s}`).join("\n"));
  return out.join("\n\n") + "\n";
}

// ---------- Privacy scan ----------
export type PiiKind = "Aadhaar" | "PAN" | "Card number" | "GSTIN" | "IFSC" | "Email" | "Phone";
export interface PiiHit { kind: PiiKind; masked: string; page?: number }
const mask = (s: string) => { const k = s.replace(/\s|-/g, ""); return k.length <= 4 ? "••••" : "•".repeat(Math.max(0, k.length - 4)) + k.slice(-4); };
const maskEmail = (e: string) => { const [u, d] = e.split("@"); return `${u![0]}${"•".repeat(Math.max(1, u!.length - 1))}@${d}`; };
export interface PiiSpan { kind: PiiKind; start: number; end: number; key: string; masked: string }
/** Every identifier in `text` that passes its own checksum or format rule, with where it sits. Longer, stricter kinds claim their characters first, so one number is never reported twice. */
export function scanPiiSpans(text: string, only?: ReadonlySet<PiiKind>): PiiSpan[] {
  const out: PiiSpan[] = [], claimed: [number, number][] = [];
  const free = (a: number, b: number) => !claimed.some(([x, y]) => a < y && b > x);
  const add = (kind: PiiKind, start: number, end: number, key: string, masked: string, claim = false) => {
    if (only && !only.has(kind)) return;
    out.push({ kind, start, end, key: kind + key, masked }); if (claim) claimed.push([start, end]);
  };
  for (const m of text.matchAll(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g)) if (checkGstin(m[0]).valid) add("GSTIN", m.index!, m.index! + 15, m[0], mask(m[0]), true);
  // The grouped shapes come first: a greedy digit run would swallow the expiry date after a card and then fail the checksum.
  const cards = [/\b(?:\d{4}([ -])\d{4}\1\d{4}\1\d{1,7}|\d{4}([ -])\d{6}\2\d{4,5})\b/g, /\b(?:\d[ -]?){13,19}\b/g];
  for (const m of cards.flatMap((re) => [...text.matchAll(re)])) { const d = m[0].replace(/\D/g, ""), a = m.index!, b = a + m[0].length; if (d.length >= 13 && d.length <= 19 && luhnValid(d) && !/^(\d)\1+$/.test(d) && free(a, b)) add("Card number", a, b, d, mask(d), true); }
  for (const m of text.matchAll(/(?<![\d-])[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?![\d-])/g)) { const d = m[0].replace(/\D/g, ""), a = m.index!, b = a + m[0].length; if (verhoeffValid(d) && free(a, b)) add("Aadhaar", a, b, d, mask(d), true); }
  for (const m of text.matchAll(/\b[A-Z]{5}\d{4}[A-Z]\b/g)) if (checkPan(m[0]).valid) add("PAN", m.index!, m.index! + 10, m[0], mask(m[0]));
  for (const m of text.matchAll(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g)) add("IFSC", m.index!, m.index! + 11, m[0], m[0].slice(0, 4) + "•••••" + m[0].slice(-2));
  for (const m of text.matchAll(/(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g)) add("Email", m.index!, m.index! + m[0].length, m[0].toLowerCase(), maskEmail(m[0]));
  for (const m of text.matchAll(/(?<![\d])(?:\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?![\d])/g)) { const d = m[0].replace(/\D/g, ""), a = m.index!, b = a + m[0].length; if ((d.length === 10 || d.length === 12) && free(a, b)) add("Phone", a, b, d.slice(-10), mask(d.slice(-10))); }
  return out.sort((x, y) => x.start - y.start);
}
/** Finds identifiers that pass their own checksum or format, so ordinary long numbers are not flagged. One hit per distinct value. */
export function scanPii(text: string, page?: number): PiiHit[] {
  const seen = new Set<string>(), hits: PiiHit[] = [];
  for (const s of scanPiiSpans(text)) if (!seen.has(s.key)) { seen.add(s.key); hits.push({ kind: s.kind, masked: s.masked, page }); }
  return hits;
}
export function piiReport(hits: PiiHit[], scope: string): string {
  if (!hits.length) return `No Aadhaar, PAN, card, GSTIN, IFSC, email or phone numbers found in ${scope}.\n\nThis finds identifiers that pass their own checksum or format. Names, addresses and handwriting are not detected.`;
  const by = new Map<PiiKind, PiiHit[]>();
  for (const h of hits) by.set(h.kind, [...(by.get(h.kind) ?? []), h]);
  const body = [...by].map(([k, hs]) => `${k} (${hs.length})\n${hs.map((h) => `  ${h.masked}${h.page ? `   page ${h.page}` : ""}`).join("\n")}`).join("\n\n");
  return `${hits.length} identifier${hits.length === 1 ? "" : "s"} found in ${scope}. Values are masked here.\n\n${body}\n\nThis finds identifiers that pass their own checksum or format. Names, addresses and handwriting are not detected.`;
}
