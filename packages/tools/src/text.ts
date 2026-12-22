import { ToolError, type ToolDefinition } from "@flick/core";
import { defineTool, getText, needText, optB, optS } from "./util";

// Apostrophes join ("don't" -> "dont"); all other punctuation separates words.
const words = (s: string) => s.replace(/['’]/g, "").replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2").replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, "$1 $2").split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
export const convertCase = (s: string, style: string): string => {
  const w = words(s);
  switch (style) {
    case "camel": return w.map((x, i) => (i ? cap(x) : x.toLowerCase())).join("");
    case "pascal": return w.map(cap).join("");
    case "snake": return w.map((x) => x.toLowerCase()).join("_");
    case "kebab": return w.map((x) => x.toLowerCase()).join("-");
    case "constant": return w.map((x) => x.toUpperCase()).join("_");
    case "title": return s.toLowerCase().replace(/(^|[\s(\-"])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
    case "sentence": return s.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
    case "upper": return s.toUpperCase();
    default: return s.toLowerCase();
  }
};
export const caseConverter = defineTool({
  id: "case-converter", name: "Case Converter", category: "text", alsoIn: ["developer"],
  description: "camelCase, snake_case, kebab-case, Title Case and more.", keywords: ["camel", "snake", "kebab", "pascal", "uppercase", "lowercase", "title"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "select", key: "style", label: "Style", default: "camel", options: [["camel", "camelCase"], ["pascal", "PascalCase"], ["snake", "snake_case"], ["kebab", "kebab-case"], ["constant", "CONSTANT_CASE"], ["title", "Title Case"], ["sentence", "Sentence case"], ["upper", "UPPERCASE"], ["lower", "lowercase"]].map(([value, label]) => ({ value: value!, label: label! })) }],
  async run(input, o) {
    const t = getText(input);
    if (!t.trim()) throw new ToolError("Add some text first.");
    return { text: t.split(/\r?\n/).map((l) => convertCase(l, optS(o, "style"))).join("\n") };
  },
});

const LATIN: Record<string, string> = { "ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "đ": "d", "ð": "d", "þ": "th", "ł": "l", "ħ": "h", "ı": "i" };
export const slug = (s: string, sep = "-") =>
  s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase()
    .replace(/[ßæœøđðþłħı]/g, (c) => LATIN[c]!).replace(/['’]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, sep).replace(new RegExp(`^${sep}+|${sep}+$`, "g"), "");
export const slugGenerator = defineTool({
  id: "slug-generator", name: "Slug Generator", category: "text", alsoIn: ["developer"],
  description: "Turn titles into clean URL slugs. One slug per line.", keywords: ["slug", "url", "permalink", "seo"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "select", key: "sep", label: "Separator", default: "-", options: [{ value: "-", label: "Hyphen" }, { value: "_", label: "Underscore" }] }],
  async run(input, o) { return { text: needText(input).split(/\r?\n/).map((l) => slug(l, optS(o, "sep"))).join("\n") }; },
});

export const wordCounter = defineTool({
  id: "word-counter", name: "Word Counter", category: "text",
  description: "Count words, characters, sentences, lines and reading time.", keywords: ["count", "characters", "length", "reading time", "words"],
  accepts: { text: true, mime: ["text/plain"] }, processing: "local", options: [],
  async run(input) {
    const t = getText(input);
    // A token needs a letter, digit or emoji to count, so a lone dash is not a word.
    const w = t.split(/\s+/).filter((x) => /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(x)).length;
    const meta = {
      words: w, characters: [...t].length, "no spaces": [...t.replace(/\s/g, "")].length,
      // Split instead of match: linear on huge unpunctuated text, and "3.14" stays one sentence.
      sentences: t.split(/[.!?…]+(?=["'”’)\]]*(?:\s|$))|[。！？]+|\n\s*\n/).filter((x) => /[\p{L}\p{N}]/u.test(x)).length,
      lines: t ? t.replace(/\r?\n$/, "").split(/\r?\n/).length : 0,
      "reading time": w ? `${Math.max(1, Math.round(w / 238))} min` : "0 min",
    };
    return { text: Object.entries(meta).map(([k, v]) => `${k.padEnd(13)}${v}`).join("\n"), meta };
  },
});

const lineTool = (id: string, name: string, description: string, keywords: string[], fn: (l: string[], o: Record<string, string | number | boolean>) => string[], options: ToolDefinition["options"] = []) =>
  defineTool({
    id, name, description, keywords, category: "text", accepts: { text: true, mime: ["text/plain"] }, processing: "local", options,
    async run(input, o) {
      const src = getText(input).replace(/^\uFEFF/, "");
      if (!src) throw new ToolError("Add some text first.");
      // A final newline ends the last line; it is not an extra blank line to sort or reverse.
      const end = /\r?\n$/.test(src);
      const lines = (end ? src.replace(/\r?\n$/, "") : src).split(/\r?\n/);
      const out = fn(lines, o);
      return { text: out.join("\n") + (end && out.length ? "\n" : ""), meta: { before: lines.length, after: out.length } };
    },
  });
export const sortLines = lineTool("sort-lines", "Sort Lines", "Sort lines A–Z, Z–A or by length.", ["sort", "alphabetical", "order", "lines"],
  (l, o) => {
    const s = [...l].sort((a, b) => (o.numeric ? a.localeCompare(b, undefined, { numeric: true }) : a.localeCompare(b)));
    if (optS(o, "by") === "length") s.sort((a, b) => [...a].length - [...b].length);
    return optS(o, "dir") === "desc" ? s.reverse() : s;
  },
  [{ kind: "select", key: "by", label: "Sort by", default: "alpha", options: [{ value: "alpha", label: "Alphabet" }, { value: "length", label: "Length" }] },
   { kind: "select", key: "dir", label: "Order", default: "asc", options: [{ value: "asc", label: "Ascending" }, { value: "desc", label: "Descending" }] },
   { kind: "boolean", key: "numeric", label: "Natural number order", default: true }]);
export const dedupeLines = lineTool("remove-duplicate-lines", "Remove Duplicate Lines", "Keep the first copy of every line.", ["duplicate", "unique", "dedupe", "lines"],
  (l, o) => { const seen = new Set<string>(); return l.filter((x) => { const k = optB(o, "ci") ? x.toLowerCase() : x; if (seen.has(k)) return false; seen.add(k); return true; }); },
  [{ kind: "boolean", key: "ci", label: "Ignore case", default: false }]);
export const removeEmptyLines = lineTool("remove-empty-lines", "Remove Empty Lines", "Delete blank lines and optionally trim each line.", ["blank", "empty", "whitespace", "clean"],
  (l, o) => l.map((x) => (optB(o, "trim") ? x.trim() : x)).filter((x) => x.trim() !== ""),
  [{ kind: "boolean", key: "trim", label: "Trim each line", default: true }]);
export const reverseLines = lineTool("reverse-lines", "Reverse Lines", "Flip the order of lines.", ["reverse", "flip", "lines"], (l) => [...l].reverse());

/** Regex-mode replacement: $1…$99, $& (whole match), $<name>, $$, plus \n and \t. */
function expand(rep: string, args: unknown[]): string {
  const named = typeof args[args.length - 1] === "object" ? (args.pop() as Record<string, string | undefined>) : undefined;
  const groups = args.length - 3; // args = match, ...groups, offset, input
  return rep.replace(/\\([nt\\])|\$(\$|&|\d{1,2}|<([^>]*)>)/g, (m, esc?: string, ref?: string, name?: string) => {
    if (esc) return esc === "n" ? "\n" : esc === "t" ? "\t" : "\\";
    if (ref === "$") return "$";
    if (ref === "&") return String(args[0]);
    if (name !== undefined) return named && Object.prototype.hasOwnProperty.call(named, name) ? named[name] ?? "" : m;
    const i = Number(ref);
    if (i >= 1 && i <= groups) return String(args[i] ?? "");
    const first = Number(ref![0]); // "$12" with one group is group 1 followed by "2"
    return ref!.length === 2 && first >= 1 && first <= groups ? String(args[first] ?? "") + ref![1] : m;
  });
}
export const findReplace = defineTool({
  id: "find-replace", name: "Find and Replace", category: "text", alsoIn: ["developer"],
  description: "Replace text, with optional regular expressions.", keywords: ["replace", "search", "substitute", "regex"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "text", key: "find", label: "Find", default: "" },
    { kind: "text", key: "replace", label: "Replace with", default: "" },
    { kind: "boolean", key: "regex", label: "Use regular expression", default: false },
    { kind: "boolean", key: "ci", label: "Ignore case", default: false },
  ],
  async run(input, o) {
    const t = getText(input), f = optS(o, "find");
    if (!f) throw new ToolError("Enter text to find.");
    let re: RegExp;
    try { re = new RegExp(optB(o, "regex") ? f : f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), optB(o, "regex") ? (optB(o, "ci") ? "gim" : "gm") : optB(o, "ci") ? "gi" : "g"); }
    catch (e) { throw new ToolError(`Invalid pattern: ${(e as Error).message}`); }
    let n = 0;
    const rep = optS(o, "replace");
    const text = t.replace(re, (...a) => { n++; return optB(o, "regex") ? expand(rep, a) : rep; });
    return { text, meta: { replaced: n } };
  },
});

const extractor = (id: string, name: string, re: RegExp, kw: string[], post: (m: string) => string = (m) => m) =>
  defineTool({
    id, name, description: `Pull every ${name.replace("Extract ", "").toLowerCase()} out of messy text.`, keywords: kw, category: "text", accepts: { text: true }, processing: "local",
    options: [{ kind: "boolean", key: "unique", label: "Unique only", default: true }],
    async run(input, o) {
      const m = (needText(input).match(re) ?? []).map(post);
      const out = optB(o, "unique") ? [...new Set(m)] : m;
      return { text: out.length ? out.join("\n") : "Nothing found.", meta: { found: out.length } };
    },
  });
// The lookbehind stops the engine retrying from every character of a long word (quadratic).
export const extractEmails = extractor("extract-emails", "Extract Emails", /(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, ["email", "addresses", "scrape"]);
/** Drop sentence punctuation and unmatched ")" from the end of a URL; keep "Foo_(bar)". */
const trimUrl = (u: string) => {
  let extra = u.split(")").length - u.split("(").length, end = u.length;
  for (;;) {
    const c = u[end - 1]!;
    if (".,;:!?]}*".includes(c)) end--;
    else if (c === ")" && extra > 0) { end--; extra--; }
    else return u.slice(0, end);
  }
};
export const extractUrls = extractor("extract-urls", "Extract URLs", /https?:\/\/[^\s<>"'`]+/g, ["links", "urls", "scrape", "http"], trimUrl);

export const textTools = [caseConverter, slugGenerator, wordCounter, sortLines, dedupeLines, removeEmptyLines, reverseLines, findReplace, extractEmails, extractUrls];
