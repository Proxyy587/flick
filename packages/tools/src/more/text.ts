import { ToolError, type OptionField, type Options, type ToolDefinition } from "@flick/core";
import { defineTool, getText, needText, optB, optN, optS } from "../util";
import { convertCase } from "../text";
import {
  escapeHtml, extractMarkdownLinks, formatMarkdown, htmlToMarkdown, markdownDocument, markdownOutline, markdownToc,
  parseMarkdown, stripHtml,
} from "./text-md";

type Run = (text: string, o: Options) => { text: string; meta?: Record<string, string | number> };
const enc = new TextEncoder();
const select = (key: string, label: string, def: string, opts: [string, string][]): OptionField =>
  ({ kind: "select", key, label, default: def, options: opts.map(([value, l]) => ({ value, label: l })) });
const bool = (key: string, label: string, def: boolean): OptionField => ({ kind: "boolean", key, label, default: def });
const num = (key: string, label: string, def: number, min?: number, max?: number): OptionField => ({ kind: "number", key, label, default: def, min, max });

const textTool = (spec: {
  id: string; name: string; description: string; keywords: string[]; options?: OptionField[]; alsoIn?: ToolDefinition["alsoIn"];
  what?: string; run: Run;
}) =>
  defineTool({
    id: spec.id, name: spec.name, description: spec.description, category: "text", alsoIn: spec.alsoIn, keywords: spec.keywords,
    accepts: { text: true, mime: ["text/plain"] }, options: spec.options ?? [], processing: "local",
    async run(input, o) { return spec.run(needText(input, spec.what), o); },
  });

const report = (rows: [string, string | number][]) => rows.map(([k, v]) => `${k.padEnd(18)}${v}`).join("\n");
const metaOf = (rows: [string, string | number][]) => Object.fromEntries(rows);

/* ---------- text statistics ---------- */

export const wordList = (t: string) => t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
// A full stop only ends a sentence before a space, so "3.14" and "example.com" do not.
export const sentenceList = (t: string) => t.split(/(?<=[.!?…]["'”’)\]]?)\s+|(?<=[。！？])|\r?\n\s*\r?\n/).filter((s) => /[\p{L}\p{N}]/u.test(s));
export const paragraphList = (t: string) => t.split(/\r?\n\s*\r?\n/).filter((p) => p.trim());
export const countSyllables = (word: string) => {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 1;
  if (w.length <= 3) return 1;
  const stripped = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  return Math.max(1, (stripped.match(/[aeiouy]{1,2}/g) ?? []).length);
};
export function readability(text: string) {
  const words = wordList(text), sentences = Math.max(1, sentenceList(text).length);
  if (!words.length) return { flesch: 0, grade: 0, label: "n/a", syllables: 0 };
  const syl = words.reduce((a, w) => a + countSyllables(w), 0);
  const wps = words.length / sentences, spw = syl / words.length;
  const flesch = Math.round((206.835 - 1.015 * wps - 84.6 * spw) * 10) / 10;
  const grade = Math.max(0, Math.round((0.39 * wps + 11.8 * spw - 15.59) * 10) / 10);
  const label = flesch >= 90 ? "very easy" : flesch >= 80 ? "easy" : flesch >= 70 ? "fairly easy" : flesch >= 60 ? "plain English" : flesch >= 50 ? "fairly difficult" : flesch >= 30 ? "difficult" : "very difficult";
  return { flesch, grade, label, syllables: syl };
}
export const formatDuration = (minutes: number) => {
  const sec = Math.round(minutes * 60);
  if (sec < 60) return `${sec} sec`;
  const m = Math.floor(sec / 60), s = sec % 60;
  return s ? `${m} min ${s} sec` : `${m} min`;
};

export const textAnalyzer = textTool({
  id: "text-analyzer", name: "Text Analyzer", description: "Words, sentences, paragraphs, reading time and a readability score.",
  keywords: ["analyze", "readability", "flesch", "statistics", "words"],
  run(t) {
    const w = wordList(t), r = readability(t);
    const rows: [string, string | number][] = [
      ["Words", w.length], ["Characters", [...t].length], ["Sentences", sentenceList(t).length], ["Paragraphs", paragraphList(t).length],
      ["Avg word length", w.length ? Math.round((w.join("").length / w.length) * 10) / 10 : 0],
      ["Reading time", formatDuration(w.length / 238)], ["Speaking time", formatDuration(w.length / 150)],
      ["Flesch ease", `${r.flesch} (${r.label})`], ["Grade level", r.grade],
    ];
    return { text: report(rows), meta: metaOf(rows) };
  },
});

export const characterCounter = textTool({
  id: "character-counter", name: "Character Counter", description: "Count characters with and without spaces, plus UTF-8 bytes.",
  keywords: ["characters", "count", "bytes", "length", "letters"],
  run(t) {
    const rows: [string, string | number][] = [
      ["With spaces", [...t].length], ["Without spaces", [...t.replace(/\s/g, "")].length],
      ["Letters", (t.match(/\p{L}/gu) ?? []).length], ["Digits", (t.match(/\p{N}/gu) ?? []).length],
      ["Bytes (UTF-8)", enc.encode(t).length], ["Lines", t.replace(/\r?\n$/, "").split(/\r?\n/).length],
    ];
    return { text: report(rows), meta: metaOf(rows) };
  },
});

export const readingTime = textTool({
  id: "reading-time-calculator", name: "Reading Time", description: "Estimate how long text takes to read silently and to speak aloud.",
  keywords: ["reading time", "speaking time", "minutes", "wpm"],
  options: [num("readWpm", "Reading speed (words per minute)", 238, 50, 1000), num("speakWpm", "Speaking speed (words per minute)", 150, 50, 400)],
  run(t, o) {
    const n = wordList(t).length;
    const rows: [string, string | number][] = [["Words", n], ["Reading time", formatDuration(n / Math.max(1, optN(o, "readWpm")))], ["Speaking time", formatDuration(n / Math.max(1, optN(o, "speakWpm")))]];
    return { text: report(rows), meta: metaOf(rows) };
  },
});

export const sentenceCounter = textTool({
  id: "sentence-counter", name: "Sentence Counter", description: "Count sentences and see average length with a readability score.",
  keywords: ["sentences", "count", "readability", "flesch"],
  run(t) {
    const s = sentenceList(t).length, w = wordList(t).length, r = readability(t);
    const rows: [string, string | number][] = [["Sentences", s], ["Words", w], ["Words per sentence", s ? Math.round((w / s) * 10) / 10 : 0], ["Flesch ease", `${r.flesch} (${r.label})`], ["Grade level", r.grade]];
    return { text: report(rows), meta: metaOf(rows) };
  },
});

export const paragraphCounter = textTool({
  id: "paragraph-counter", name: "Paragraph Counter", description: "Count paragraphs (blocks separated by blank lines).",
  keywords: ["paragraphs", "count", "blocks"],
  run(t) {
    const p = paragraphList(t), w = wordList(t).length;
    const rows: [string, string | number][] = [["Paragraphs", p.length], ["Words per paragraph", p.length ? Math.round((w / p.length) * 10) / 10 : 0]];
    return { text: report(rows), meta: metaOf(rows) };
  },
});

export const lineCounter = textTool({
  id: "line-counter", name: "Line Counter", description: "Count lines, blank lines and find the longest line.",
  keywords: ["lines", "count", "blank", "longest"],
  run(t) {
    const lines = t.replace(/\r?\n$/, "").split(/\r?\n/);
    let longest = 0, at = 1;
    lines.forEach((l, i) => { if ([...l].length > longest) { longest = [...l].length; at = i + 1; } });
    const blank = lines.filter((l) => !l.trim()).length;
    const rows: [string, string | number][] = [["Lines", lines.length], ["Blank lines", blank], ["Non-blank lines", lines.length - blank], ["Longest line", `${longest} chars (line ${at})`]];
    return { text: report(rows), meta: metaOf(rows) };
  },
});

/* ---------- cleaning ---------- */

export interface CleanOptions { trim: boolean; collapseSpaces: boolean; blanks: "keep" | "collapse" | "remove"; dedupe: boolean; ignoreCase: boolean; sort: "none" | "az" | "za" }
export function cleanText(text: string, c: CleanOptions): string {
  let lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (c.trim) lines = lines.map((l) => l.trim());
  if (c.collapseSpaces) lines = lines.map((l) => l.replace(/([^\s]|^)[ \t]{2,}/g, "$1 "));
  if (c.blanks === "remove") lines = lines.filter((l) => l.trim());
  else if (c.blanks === "collapse") lines = lines.filter((l, i) => l.trim() || (i > 0 && (lines[i - 1] ?? "").trim()));
  if (c.dedupe) {
    const seen = new Set<string>();
    lines = lines.filter((l) => { if (!l.trim()) return true; const k = c.ignoreCase ? l.toLowerCase() : l; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  if (c.sort !== "none") {
    lines = [...lines].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
    if (c.sort === "za") lines.reverse();
  }
  return lines.join("\n").replace(/^\n+|\n+$/g, "");
}
export const textCleaner = textTool({
  id: "text-cleaner", name: "Text Cleaner", description: "Trim, dedupe, sort and tidy blank lines in one pass.",
  alsoIn: ["data"], keywords: ["clean", "trim", "dedupe", "sort", "blank lines", "tidy"],
  options: [
    bool("trim", "Trim spaces around each line", true), bool("collapseSpaces", "Squeeze repeated spaces inside lines", false),
    select("blanks", "Blank lines", "collapse", [["keep", "Keep as is"], ["collapse", "Collapse runs into one"], ["remove", "Remove all"]]),
    bool("dedupe", "Remove duplicate lines (keep first)", false), bool("ignoreCase", "Ignore case when comparing", false),
    select("sort", "Sort lines", "none", [["none", "Do not sort"], ["az", "A to Z"], ["za", "Z to A"]]),
  ],
  run(t, o) {
    const out = cleanText(t, { trim: optB(o, "trim"), collapseSpaces: optB(o, "collapseSpaces"), blanks: optS(o, "blanks") as CleanOptions["blanks"], dedupe: optB(o, "dedupe"), ignoreCase: optB(o, "ignoreCase"), sort: optS(o, "sort") as CleanOptions["sort"] });
    return { text: out, meta: { "lines before": t.split(/\r?\n/).length, "lines after": out ? out.split("\n").length : 0 } };
  },
});

export const trimWhitespace = textTool({
  id: "trim-whitespace", name: "Trim Whitespace", description: "Remove spaces and tabs from the start and end of every line.",
  keywords: ["trim", "whitespace", "strip", "spaces", "lines"],
  options: [select("mode", "Trim", "both", [["both", "Both ends"], ["start", "Start of line"], ["end", "End of line"]])],
  run(t, o) {
    const m = optS(o, "mode");
    return { text: t.split(/\r?\n/).map((l) => (m === "start" ? l.trimStart() : m === "end" ? l.trimEnd() : l.trim())).join("\n") };
  },
});

export const removeExtraSpaces = textTool({
  id: "remove-extra-spaces", name: "Remove Extra Spaces", description: "Collapse runs of spaces and tabs into a single space.",
  keywords: ["spaces", "collapse", "whitespace", "double space"],
  options: [bool("trim", "Also trim line ends", true), bool("keepIndent", "Keep indentation at line start", false)],
  run(t, o) {
    const out = t.split(/\r?\n/).map((l) => {
      const indent = optB(o, "keepIndent") ? /^[ \t]*/.exec(l)?.[0] ?? "" : "";
      let rest = l.slice(indent.length).replace(/[ \t ]{2,}/g, " ");
      if (optB(o, "trim")) rest = rest.trim();
      return indent + rest;
    });
    return { text: out.join("\n") };
  },
});

export const stripHtmlTags = textTool({
  id: "strip-html-tags", name: "Strip HTML Tags", description: "Remove HTML tags, scripts and styles and keep the readable text.",
  keywords: ["html", "strip", "tags", "remove", "plain text"],
  options: [bool("breaks", "Keep line breaks for paragraphs and lists", true)],
  what: "some HTML",
  run: (t, o) => ({ text: stripHtml(t, optB(o, "breaks")) }),
});

export const smartQuotesToStraight = textTool({
  id: "smart-quotes-to-straight", name: "Smart Quotes to Straight", description: "Turn curly quotes into plain straight quotes.",
  keywords: ["smart quotes", "curly", "straight", "quotes", "apostrophe"],
  options: [bool("dashes", "Also convert dashes and ellipsis (-, --, ...)", false)],
  run(t, o) {
    // Backticks are left alone: they are code markers, not curly quotes.
    let changed = 0;
    let s = t.replace(/[‘’‚‛′´]/g, () => { changed++; return "'"; }).replace(/[“”„‟″]/g, () => { changed++; return '"'; });
    if (optB(o, "dashes")) s = s.replace(/[…—–]/g, (c) => { changed++; return c === "…" ? "..." : c === "—" ? "--" : "-"; });
    return { text: s, meta: { changed } };
  },
});

/* ---------- extractors ---------- */

const extract = (id: string, name: string, what: string, re: RegExp, kw: string[], alsoIn?: ToolDefinition["alsoIn"], post?: (m: string) => string | null) =>
  textTool({
    id, name, description: `Pull every ${what} out of messy text.`, keywords: kw, alsoIn,
    options: [bool("unique", "Unique only", true), bool("sort", "Sort the results", false)],
    run(t, o) {
      let m = (t.match(re) ?? []).map((x) => (post ? post(x) : x)).filter((x): x is string => !!x);
      if (optB(o, "unique")) m = [...new Set(m)];
      if (optB(o, "sort")) {
        const value = (x: string) => Number(x.replace(/,/g, ""));
        m = [...m].sort(id === "extract-numbers" ? (a, b) => value(a) - value(b) : (a, b) => a.localeCompare(b, undefined, { numeric: true }));
      }
      return { text: m.length ? m.join("\n") : "Nothing found.", meta: { found: m.length } };
    },
  });
export const extractHashtags = extract("extract-hashtags", "Extract Hashtags", "hashtag", /(?<![\p{L}\p{N}_&#])#[\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*/gu, ["hashtag", "tags", "social", "twitter"], ["social"]);
export const extractMentions = extract("extract-mentions", "Extract Mentions", "@mention", /(?<![\p{L}\p{N}_@.])@[A-Za-z0-9_]{1,30}(?![A-Za-z0-9_]*@)/gu, ["mention", "handle", "username", "social"], ["social"]);
export const extractNumbers = extract("extract-numbers", "Extract Numbers", "number", /(?:(?<![\p{L}\p{N}])-)?(?:(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?|(?<!\d)\.\d+)/gu, ["numbers", "digits", "extract", "figures"]);
export const extractPhoneNumbers = extract("extract-phone-numbers", "Extract Phone Numbers", "phone number",
  /(?<![\w.])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-])\d{3,4}[\s.-]\d{3,4}(?![\d-])|(?<![\w.])\+?\d{10,14}(?!\d)/g,
  ["phone", "telephone", "mobile", "numbers"], undefined, (m) => { const d = m.replace(/\D/g, "").length; return d >= 7 && d <= 15 ? m.trim() : null; });

/* ---------- case tools ---------- */

const splitWords = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").replace(/[_\-./\\]+/g, " ").trim().split(/\s+/).filter(Boolean);
export const convertCaseEx = (line: string, style: string): string => {
  if (style === "dot") return splitWords(line).map((w) => w.toLowerCase()).join(".");
  if (style === "path") return splitWords(line).map((w) => w.toLowerCase()).join("/");
  if (style === "camel" || style === "pascal" || style === "snake" || style === "kebab" || style === "constant") {
    const w = splitWords(line), cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase();
    if (style === "camel") return w.map((x, i) => (i ? cap(x) : x.toLowerCase())).join("");
    if (style === "pascal") return w.map(cap).join("");
    if (style === "snake") return w.map((x) => x.toLowerCase()).join("_");
    if (style === "kebab") return w.map((x) => x.toLowerCase()).join("-");
    return w.map((x) => x.toUpperCase()).join("_");
  }
  const out = convertCase(line, style);
  if (style !== "title" && style !== "sentence") return out;
  // Keep acronyms (NASA, API) the way they were typed instead of turning them into "Nasa" and "api".
  // In an ALL CAPS line every short word looks like an acronym, so only trust mixed-case lines.
  const acr = new Set(/\p{Ll}/u.test(line) ? line.match(/\b[A-Z]{2,4}\b/g) ?? [] : []);
  return acr.size ? out.replace(/\b[A-Za-z]{2,}\b/g, (w) => (acr.has(w.toUpperCase()) ? w.toUpperCase() : w)) : out;
};
const caseTool = (id: string, name: string, style: string, desc: string, kw: string[], dev = true) =>
  textTool({ id, name, description: desc, keywords: kw, alsoIn: dev ? ["developer"] : undefined, run: (t) => ({ text: t.split(/\r?\n/).map((l) => convertCaseEx(l, style)).join("\n") }) });
export const caseTools = [
  caseTool("camelcase-converter", "camelCase", "camel", "Convert text to camelCase, one result per line.", ["camelcase", "camel case", "variable", "identifier"]),
  caseTool("pascalcase-converter", "PascalCase", "pascal", "Convert text to PascalCase, one result per line.", ["pascalcase", "pascal case", "class name", "identifier"]),
  caseTool("snakecase-converter", "snake_case", "snake", "Convert text to snake_case, one result per line.", ["snake_case", "snake case", "underscore", "identifier"]),
  caseTool("kebabcase-converter", "kebab-case", "kebab", "Convert text to kebab-case, one result per line.", ["kebab-case", "kebab case", "hyphen", "dash"]),
  caseTool("constant-case-converter", "CONSTANT_CASE", "constant", "Convert text to CONSTANT_CASE, one result per line.", ["constant case", "screaming snake", "env var", "uppercase underscore"]),
  caseTool("dotcase-converter", "dot.case", "dot", "Convert text to dot.case, one result per line.", ["dot case", "dot.case", "config key", "namespace"]),
  caseTool("pathcase-converter", "path/case", "path", "Convert text to path/case, one result per line.", ["path case", "path/case", "slash", "route"]),
  caseTool("lowercase-converter", "lowercase", "lower", "Turn all text into lowercase.", ["lowercase", "lower case", "small letters", "convert"]),
  caseTool("uppercase-converter", "UPPERCASE", "upper", "Turn all text into UPPERCASE.", ["uppercase", "upper case", "capital letters", "caps"]),
  caseTool("title-case-converter", "Title Case", "title", "Capitalise the first letter of every word.", ["title case", "capitalize", "headline", "words"], true),
  caseTool("sentence-case-converter", "Sentence case", "sentence", "Capitalise only the start of each sentence.", ["sentence case", "capitalize", "sentences", "lowercase"], true),
];

/* ---------- seeded randomness ---------- */

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hashSeed = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0) ?? 0; h = Math.imul(h, 16777619); } return h >>> 0; };
const rngFor = (seed: string) => (seed.trim() ? mulberry32(hashSeed(seed.trim())) : Math.random);

const LOREM = ("lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum").split(" ");
const LOREM_START = "Lorem ipsum dolor sit amet, consectetur adipiscing elit";
export function loremIpsum(unit: string, count: number, seed: string, classic: boolean): string {
  const rnd = rngFor(seed);
  const pick = () => LOREM[Math.floor(rnd() * LOREM.length)] as string;
  const sentence = (first: boolean) => {
    if (first && classic) return `${LOREM_START}${rnd() < 0.5 ? "" : `, ${pick()} ${pick()} ${pick()}`}.`;
    const n = 6 + Math.floor(rnd() * 9), w: string[] = [];
    for (let i = 0; i < n; i++) w.push(pick());
    if (n > 9) w[Math.floor(n / 2)] += ",";
    const s = w.join(" ");
    return s.charAt(0).toUpperCase() + s.slice(1) + ".";
  };
  if (unit === "words") {
    const w = classic ? LOREM.slice(0, count) : [];
    while (w.length < count) w.push(pick());
    const joined = w.slice(0, count).join(" ");
    return classic ? joined.charAt(0).toUpperCase() + joined.slice(1) : joined;
  }
  if (unit === "sentences") return Array.from({ length: count }, (_x, i) => sentence(i === 0)).join(" ");
  return Array.from({ length: count }, (_p, p) => Array.from({ length: 3 + Math.floor(rnd() * 4) }, (_s, i) => sentence(p === 0 && i === 0)).join(" ")).join("\n\n");
}
export const loremIpsumTool = defineTool({
  id: "lorem-ipsum-generator", name: "Lorem Ipsum", description: "Generate placeholder paragraphs, sentences or words.", category: "text", alsoIn: ["design"],
  keywords: ["lorem", "ipsum", "placeholder", "dummy text", "filler"], accepts: { text: false }, processing: "local",
  options: [
    select("unit", "Generate", "paragraphs", [["paragraphs", "Paragraphs"], ["sentences", "Sentences"], ["words", "Words"]]),
    num("count", "How many", 3, 1, 1000), bool("classic", 'Start with "Lorem ipsum dolor sit amet"', true),
    { kind: "text", key: "seed", label: "Seed (same seed gives the same text; leave empty for random)", default: "" },
  ],
  async run(_i, o) {
    const count = Math.floor(optN(o, "count"));
    if (!(count >= 1)) throw new ToolError("Choose how many to generate (at least 1).");
    if (count > 1000) throw new ToolError("Please ask for 1000 or fewer.");
    return { text: loremIpsum(optS(o, "unit"), count, optS(o, "seed"), optB(o, "classic")) };
  },
});

export function shuffleLines(lines: string[], seed: string): string[] {
  const rnd = rngFor(seed), a = [...lines];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j] as string, a[i] as string]; }
  return a;
}
export const shuffleLinesTool = textTool({
  id: "shuffle-lines", name: "Shuffle Lines", description: "Put the lines in a random order, repeatable with a seed.",
  keywords: ["shuffle", "randomize", "random order", "lines"],
  options: [{ kind: "text", key: "seed", label: "Seed (same seed gives the same order; leave empty for random)", default: "" }, bool("skipBlank", "Ignore blank lines", true)],
  run(t, o) {
    let lines = t.split(/\r?\n/);
    if (optB(o, "skipBlank")) lines = lines.filter((l) => l.trim());
    return { text: shuffleLines(lines, optS(o, "seed")).join("\n"), meta: { lines: lines.length } };
  },
});

/* ---------- line numbers & whitespace ---------- */

export function addLineNumbers(t: string, start: number, sep: string, pad: boolean): string {
  const end = /\r?\n$/.test(t);
  const lines = (end ? t.replace(/\r?\n$/, "") : t).split(/\r?\n/), width = String(start + lines.length - 1).length;
  return lines.map((l, i) => `${pad ? String(start + i).padStart(width, " ") : start + i}${sep}${l}`).join("\n") + (end ? "\n" : "");
}
export const removeLineNumbers = (t: string) => t.split(/\r?\n/).map((l) => l.replace(/^[ \t]*\d+(?:[.:)](?:[ \t]|$)|[ \t]*\|[ \t]?)/, "")).join("\n");
export const lineNumbers = textTool({
  id: "line-numbers", name: "Line Numbers", description: "Add line numbers to text, or strip them off again.",
  keywords: ["line numbers", "number lines", "add", "remove"],
  options: [
    select("mode", "Action", "add", [["add", "Add numbers"], ["remove", "Remove numbers"]]), num("start", "Start at", 1, 0, 1000000),
    select("sep", "Style", ". ", [[". ", "1. text"], [": ", "1: text"], [") ", "1) text"], [" | ", "1 | text"]]), bool("pad", "Align the numbers", true),
  ],
  run(t, o) { return { text: optS(o, "mode") === "remove" ? removeLineNumbers(t) : addLineNumbers(t, Math.floor(optN(o, "start")), optS(o, "sep"), optB(o, "pad")) }; },
});

const INVISIBLE: Record<string, string> = {
  " ": "⍽", "​": "[ZWSP]", "‌": "[ZWNJ]", "‍": "[ZWJ]", "﻿": "[BOM]", "⁠": "[WJ]", "­": "[SHY]",
  " ": "[EN SP]", " ": "[EM SP]", " ": "[THIN SP]", " ": "[NNBSP]", "　": "[IDEO SP]", "‎": "[LRM]", "‏": "[RLM]",
  " ": "[LS]", " ": "[PS]", "‪": "[LRE]", "‫": "[RLE]", "‬": "[PDF]", "‭": "[LRO]", "‮": "[RLO]", "\r": "␍",
};
export function visualizeWhitespace(t: string) {
  const counts = { spaces: 0, tabs: 0, newlines: 0, nbsp: 0, "zero-width": 0, other: 0 };
  let out = "";
  for (const c of t) {
    if (c === " ") { counts.spaces++; out += "·"; }
    else if (c === "\t") { counts.tabs++; out += "→\t"; }
    else if (c === "\n") { counts.newlines++; out += "¶\n"; }
    else if (INVISIBLE[c]) { if (c === " ") counts.nbsp++; else if (/[​-‍﻿⁠]/.test(c)) counts["zero-width"]++; else counts.other++; out += INVISIBLE[c]; }
    else out += c;
  }
  return { text: out, counts };
}
export const whitespaceVisualizer = textTool({
  id: "whitespace-visualizer", name: "Whitespace Visualizer", description: "Reveal tabs, non-breaking spaces and zero-width characters.",
  alsoIn: ["developer"], keywords: ["whitespace", "invisible", "tabs", "nbsp", "zero width", "hidden characters"],
  run(t) { const r = visualizeWhitespace(t); return { text: r.text, meta: r.counts }; },
});

/* ---------- repeats ---------- */

const STOP = new Set("the a an and or but of to in on at for with is are was were be been it its this that these those as by from not no so if then than i you he she we they me my your our their his her them us do does did have has had will would can could should may might just also very".split(" "));
export function findRepeatedWords(t: string, min: number, skipCommon: boolean) {
  const words = wordList(t).map((w) => w.toLowerCase().replace(/^['’-]+|['’-]+$/g, "")).filter(Boolean);
  const doubles = new Map<string, number>();
  // Only words separated by spaces or line breaks are a double: "the end. End of" is not.
  for (const m of t.toLowerCase().matchAll(/(?<![\p{L}\p{N}'’-])([\p{L}\p{N}][\p{L}\p{N}'’-]*)(?=\s+\1(?![\p{L}\p{N}'’-]))/gu)) doubles.set(m[1]!, (doubles.get(m[1]!) ?? 0) + 1);
  const freq = new Map<string, number>();
  for (const w of words) if (w.length > 2 && !(skipCommon && STOP.has(w))) freq.set(w, (freq.get(w) ?? 0) + 1);
  const top = [...freq].filter(([, c]) => c >= min).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return { doubles: [...doubles], top };
}
export const duplicateWordFinder = textTool({
  id: "duplicate-word-finder", name: "Duplicate Word Finder", description: "Find overused words and accidental doubles like \"the the\".",
  keywords: ["duplicate words", "repeated words", "overused", "proofread", "the the"],
  options: [num("min", "Report words used at least", 3, 2, 100), bool("skipCommon", "Ignore common words (the, and, of)", true)],
  run(t, o) {
    const r = findRepeatedWords(t, Math.max(2, optN(o, "min")), optB(o, "skipCommon"));
    const parts: string[] = [];
    parts.push(r.doubles.length ? "Doubled words:\n" + r.doubles.map(([w, c]) => `  ${w} ${w}  (x${c})`).join("\n") : "Doubled words: none");
    parts.push(r.top.length ? "Overused words:\n" + r.top.map(([w, c]) => `  ${w}  ${c}`).join("\n") : "Overused words: none");
    return { text: parts.join("\n\n"), meta: { doubles: r.doubles.length, overused: r.top.length } };
  },
});

export function findRepeatedPhrases(t: string, size: number, min: number) {
  const words = wordList(t).map((w) => w.toLowerCase());
  const counts = new Map<string, number>();
  for (let i = 0; i + size <= words.length; i++) {
    const g = words.slice(i, i + size);
    if (g.every((w) => STOP.has(w))) continue;
    const k = g.join(" ");
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].filter(([, c]) => c >= min).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
export const repeatedPhraseFinder = textTool({
  id: "repeated-phrase-finder", name: "Repeated Phrase Finder", description: "List phrases of several words that appear more than once.",
  keywords: ["repeated phrases", "n-gram", "repetition", "phrases", "duplicate"],
  options: [num("size", "Words per phrase", 3, 2, 10), num("min", "Appears at least", 2, 2, 100)],
  run(t, o) {
    const r = findRepeatedPhrases(t, Math.floor(optN(o, "size")), Math.floor(optN(o, "min"))).slice(0, 200);
    return { text: r.length ? r.map(([p, c]) => `${p}  (x${c})`).join("\n") : "No repeated phrases found.", meta: { phrases: r.length } };
  },
});

/* ---------- markdown tools ---------- */

const mdTool = (spec: Omit<Parameters<typeof textTool>[0], "what">) => textTool({ ...spec, what: "some Markdown" });
const safeComment = (s: string) => s.replace(/--/g, "- -");

export const markdownEditor = mdTool({
  id: "markdown-editor", name: "Markdown Editor", description: "Convert Markdown to sanitized HTML with a plain-text outline.",
  alsoIn: ["developer"], keywords: ["markdown", "editor", "html", "outline", "headings", "convert"],
  options: [bool("outline", "Put the heading outline in a comment at the top", true)],
  run(t, o) {
    const r = parseMarkdown(t);
    const head = optB(o, "outline") && r.headings.length ? `<!-- Outline\n${safeComment(markdownOutline(r.headings))}\n-->\n` : "";
    return { text: head + r.html, meta: { headings: r.headings.length, words: wordList(t).length } };
  },
});

export const markdownToHtmlTool = mdTool({
  id: "markdown-to-html", name: "Markdown to HTML", description: "Convert Markdown into clean, sanitized HTML.",
  alsoIn: ["developer"], keywords: ["markdown", "html", "convert", "md", "sanitize"],
  options: [bool("ids", "Add id attributes to headings", true)],
  run(t, o) { return { text: parseMarkdown(t, { ids: optB(o, "ids") }).html }; },
});

export const markdownPreview = defineTool({
  id: "markdown-preview", name: "Markdown Preview", description: "Turn Markdown into a styled, safe .html page you can download.",
  category: "text", keywords: ["markdown", "preview", "html", "page", "export"], accepts: { text: true, mime: ["text/markdown", "text/plain"] }, options: [], processing: "local",
  async run(input) {
    const t = needText(input, "some Markdown");
    return { files: [{ name: "preview.html", mime: "text/html", bytes: enc.encode(markdownDocument(t)) }], meta: { size: enc.encode(t).length } };
  },
});

export const htmlToMarkdownTool = textTool({
  id: "html-to-markdown", name: "HTML to Markdown", description: "Convert HTML into Markdown; scripts and unsafe links are dropped.",
  alsoIn: ["developer"], keywords: ["html", "markdown", "convert", "turndown", "md"], what: "some HTML",
  run: (t) => ({ text: htmlToMarkdown(t) }),
});

export const markdownTocGenerator = mdTool({
  id: "markdown-toc-generator", name: "Markdown TOC Generator", description: "Build a table of contents with GitHub-style heading anchors.",
  keywords: ["toc", "table of contents", "markdown", "anchors", "headings", "github"],
  options: [num("min", "Shallowest heading level", 1, 1, 6), num("max", "Deepest heading level", 3, 1, 6), select("bullet", "Bullet", "-", [["-", "Dash"], ["*", "Asterisk"], ["1.", "Numbers"]])],
  run(t, o) {
    const toc = markdownToc(t, optN(o, "min"), optN(o, "max"), optS(o, "bullet"));
    if (!toc) throw new ToolError("No headings found in that range. Headings start with # in Markdown.");
    return { text: toc, meta: { entries: toc.split("\n").length } };
  },
});

export const markdownLinkExtractor = mdTool({
  id: "markdown-link-extractor", name: "Markdown Link Extractor", description: "List the links, images and reference definitions in Markdown.",
  keywords: ["markdown", "links", "images", "urls", "references", "extract"],
  options: [bool("urlsOnly", "Only list the URLs", false), bool("images", "Include images", true), bool("refs", "Include reference definitions", true)],
  run(t, o) {
    const items = extractMarkdownLinks(t).filter((l) => (l.kind !== "image" || optB(o, "images")) && (l.kind !== "reference" || optB(o, "refs")));
    if (!items.length) return { text: "No links found.", meta: { found: 0 } };
    const text = optB(o, "urlsOnly") ? [...new Set(items.map((l) => l.url))].join("\n") : items.map((l) => `[${l.kind}] ${l.text ? l.text + " -> " : ""}${l.url}`).join("\n");
    return { text, meta: { found: items.length } };
  },
});

export const markdownFormatter = mdTool({
  id: "markdown-formatter", name: "Markdown Formatter", description: "Tidy headings, bullets and blank lines for consistent Markdown.",
  keywords: ["markdown", "format", "prettify", "lint", "headings", "bullets"],
  run: (t) => ({ text: formatMarkdown(t) }),
});

export function diffLines(a: string[], b: string[]): { op: " " | "-" | "+"; line: string }[] {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length, eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const x = a.slice(s, ea), y = b.slice(s, eb);
  if (x.length * y.length > 4_000_000) throw new ToolError("Those documents are too different and too long to compare line by line here.");
  const w = y.length + 1, L = new Uint32Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--)
    L[i * w + j] = x[i] === y[j] ? (L[(i + 1) * w + j + 1] as number) + 1 : Math.max(L[(i + 1) * w + j] as number, L[i * w + j + 1] as number);
  const out: { op: " " | "-" | "+"; line: string }[] = a.slice(0, s).map((line) => ({ op: " " as const, line }));
  let i = 0, j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { out.push({ op: " ", line: x[i] as string }); i++; j++; }
    else if (j < y.length && (i === x.length || (L[i * w + j + 1] as number) > (L[(i + 1) * w + j] as number))) { out.push({ op: "+", line: y[j] as string }); j++; }
    else { out.push({ op: "-", line: x[i] as string }); i++; }
  }
  for (const line of a.slice(ea)) out.push({ op: " ", line });
  return out;
}
export const markdownDiff = defineTool({
  id: "markdown-diff", name: "Markdown Diff", description: "Compare two Markdown documents line by line.",
  category: "text", keywords: ["markdown", "diff", "compare", "changes", "versions"], accepts: { text: true }, processing: "local",
  options: [bool("changesOnly", "Show only changes with 2 lines of context", false)],
  async run(input, o) {
    const t = getText(input);
    const lines = t.replace(/\r\n?/g, "\n").split("\n");
    let cut = lines.findIndex((l) => /^---\s*$/.test(l));
    if (cut === 0) {
      // Leading "---" is front matter, not the separator: skip past its closing line.
      const close = lines.findIndex((l, i) => i > 0 && /^---\s*$/.test(l));
      const next = lines.findIndex((l, i) => i > close && /^---\s*$/.test(l));
      if (close > 0 && next > close) cut = next;
    }
    if (cut < 0) throw new ToolError('Put the old document first, then a line containing only "---", then the new document.');
    const d = diffLines(lines.slice(0, cut), lines.slice(cut + 1));
    const added = d.filter((x) => x.op === "+").length, removed = d.filter((x) => x.op === "-").length;
    if (!added && !removed) return { text: "No differences.", meta: { added, removed, unchanged: d.length } };
    let shown = d;
    if (optB(o, "changesOnly")) {
      const near = d.map((_x, i) => [-2, -1, 0, 1, 2].some((k) => (d[i + k]?.op ?? " ") !== " "));
      shown = []; let gap = false;
      d.forEach((x, i) => { if (near[i]) { if (gap) shown.push({ op: " ", line: "..." }); shown.push(x); gap = false; } else gap = true; });
    }
    return { text: shown.map((x) => `${x.op} ${x.line}`).join("\n"), meta: { added, removed, unchanged: d.length - added - removed } };
  },
});

/* ---------- Unicode text styles ---------- */

const UP = "ABCDEFGHIJKLMNOPQRSTUVWXYZ", LO = "abcdefghijklmnopqrstuvwxyz", DG = "0123456789";
interface TextStyle { id: string; name: string; map?: Map<string, string>; mark?: string; wide?: boolean; flip?: boolean }
const fill = (m: Map<string, string>, chars: string, start: number, ex: Record<string, number> = {}) => {
  [...chars].forEach((c, i) => m.set(c, String.fromCodePoint(ex[c] ?? start + i)));
  return m;
};
const math = (U: number, L: number, D?: number, ex: Record<string, number> = {}) => {
  const m = new Map<string, string>();
  fill(m, UP, U, ex); fill(m, LO, L, ex);
  if (D) fill(m, DG, D);
  return m;
};
const fromPairs = (upper: string, lower: string, digits = "") => {
  const m = new Map<string, string>();
  [...UP].forEach((c, i) => { const g = [...upper][i]; if (g) m.set(c, g); });
  [...LO].forEach((c, i) => { const g = [...lower][i]; if (g) m.set(c, g); });
  [...DG].forEach((c, i) => { const g = [...digits][i]; if (g) m.set(c, g); });
  return m;
};
const both = (U: number, digits?: Map<string, string>) => {
  const m = new Map<string, string>();
  fill(m, UP, U); [...LO].forEach((c, i) => m.set(c, String.fromCodePoint(U + i)));
  digits?.forEach((v, k) => m.set(k, v));
  return m;
};
const digitsFrom = (zero: string, one: number) => { const m = new Map<string, string>(); m.set("0", zero); for (let i = 1; i <= 9; i++) m.set(String(i), String.fromCodePoint(one + i - 1)); return m; };
const fullwidth = new Map<string, string>([[" ", "　"]]);
for (let c = 0x21; c <= 0x7e; c++) fullwidth.set(String.fromCharCode(c), String.fromCharCode(c + 0xfee0));

const FLIP_FROM = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,'!?()[]{}<>_&";
const FLIP_TO = ["ɐ", "q", "ɔ", "p", "ǝ", "ɟ", "ƃ", "ɥ", "ᴉ", "ɾ", "ʞ", "l", "ɯ", "u", "o", "d", "b", "ɹ", "s", "ʇ", "n", "ʌ", "ʍ", "x", "ʎ", "z",
  "∀", "ᗺ", "Ɔ", "ᗡ", "Ǝ", "Ⅎ", "⅁", "H", "I", "ſ", "⋊", "⅂", "W", "N", "O", "Ԁ", "Ό", "ᴚ", "S", "⊥", "∩", "Λ", "M", "X", "⅄", "Z",
  "0", "Ɩ", "ᄅ", "Ɛ", "ㄣ", "ϛ", "9", "ㄥ", "8", "6", "˙", "'", ",", "¡", "¿", ")", "(", "]", "[", "}", "{", ">", "<", "‾", "⅋"];
const flipMap = new Map<string, string>([...FLIP_FROM].map((c, i) => [c, FLIP_TO[i] as string]));

const SMALL_CAPS = fromPairs("", "ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ");
const SUPER = fromPairs("", "ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖqʳˢᵗᵘᵛʷˣʸᶻ", "⁰¹²³⁴⁵⁶⁷⁸⁹");
for (const c of UP) if (!SUPER.has(c)) SUPER.set(c, SUPER.get(c.toLowerCase()) ?? c);

export const STYLES: TextStyle[] = [
  { id: "bold", name: "Bold", map: math(0x1d400, 0x1d41a, 0x1d7ce) },
  { id: "italic", name: "Italic", map: math(0x1d434, 0x1d44e, undefined, { h: 0x210e }) },
  { id: "bold-italic", name: "Bold Italic", map: math(0x1d468, 0x1d482) },
  { id: "script", name: "Script", map: math(0x1d49c, 0x1d4b6, undefined, { B: 0x212c, E: 0x2130, F: 0x2131, H: 0x210b, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211b, e: 0x212f, g: 0x210a, o: 0x2134 }) },
  { id: "bold-script", name: "Bold Script", map: math(0x1d4d0, 0x1d4ea) },
  { id: "fraktur", name: "Fraktur", map: math(0x1d504, 0x1d51e, undefined, { C: 0x212d, H: 0x210c, I: 0x2111, R: 0x211c, Z: 0x2128 }) },
  { id: "bold-fraktur", name: "Bold Fraktur", map: math(0x1d56c, 0x1d586) },
  { id: "double-struck", name: "Double-Struck", map: math(0x1d538, 0x1d552, 0x1d7d8, { C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124 }) },
  { id: "sans", name: "Sans", map: math(0x1d5a0, 0x1d5ba, 0x1d7e2) },
  { id: "sans-bold", name: "Sans Bold", map: math(0x1d5d4, 0x1d5ee, 0x1d7ec) },
  { id: "sans-italic", name: "Sans Italic", map: math(0x1d608, 0x1d622) },
  { id: "sans-bold-italic", name: "Sans Bold Italic", map: math(0x1d63c, 0x1d656) },
  { id: "monospace", name: "Monospace", map: math(0x1d670, 0x1d68a, 0x1d7f6) },
  { id: "circled", name: "Circled", map: (() => { const m = math(0x24b6, 0x24d0); digitsFrom("⓪", 0x2460).forEach((v, k) => m.set(k, v)); return m; })() },
  { id: "circled-filled", name: "Circled Filled", map: both(0x1f150, digitsFrom("⓿", 0x2776)) },
  { id: "squared", name: "Squared", map: both(0x1f130) },
  { id: "squared-filled", name: "Squared Filled", map: both(0x1f170) },
  { id: "parenthesized", name: "Parenthesized", map: (() => { const m = math(0x1f110, 0x249c); digitsFrom("0", 0x2474).forEach((v, k) => { if (k !== "0") m.set(k, v); }); return m; })() },
  { id: "regional", name: "Regional Indicators", map: both(0x1f1e6) },
  { id: "fullwidth", name: "Fullwidth", map: fullwidth },
  { id: "small-caps", name: "Small Caps", map: SMALL_CAPS },
  { id: "upside-down", name: "Upside Down", map: flipMap, flip: true },
  { id: "superscript", name: "Superscript", map: SUPER },
  { id: "wide", name: "Wide Spaced", wide: true },
  { id: "strikethrough", name: "Strikethrough", mark: "̶" },
  { id: "underline", name: "Underline", mark: "̲" },
  { id: "slash", name: "Slashed", mark: "̸" },
  { id: "double-underline", name: "Double Underline", mark: "̳" },
  { id: "overline", name: "Overline", mark: "̅" },
  { id: "dotted", name: "Dotted Above", mark: "̇" },
  { id: "tilde", name: "Tilde Below", mark: "̰" },
];
export const styleById = (id: string) => {
  const s = STYLES.find((x) => x.id === id);
  if (!s) throw new ToolError("Unknown text style.");
  return s;
};

export function applyStyle(text: string, st: TextStyle): string {
  const one = (line: string) => {
    const chars = [...line];
    if (st.wide) return chars.join(" ");
    if (st.mark) return chars.map((c) => (/\s/.test(c) ? c : c + st.mark)).join("");
    const m = st.map as Map<string, string>;
    // Accented letters have no styled form, so style the base letter and keep its accent.
    const out = chars.map((c) => {
      const direct = m.get(c) ?? (st.id === "small-caps" ? m.get(c.toLowerCase()) : undefined);
      if (direct !== undefined) return direct;
      const [base, ...marks] = c.normalize("NFD");
      const styled = marks.length ? m.get(base!) : undefined;
      return styled === undefined ? c : styled + marks.join("");
    });
    return (st.flip ? out.reverse() : out).join("");
  };
  return text.split(/\r?\n/).map(one).join("\n");
}

const PLAIN = new Map<string, string>();
for (const st of STYLES) st.map?.forEach((fancy, plain) => {
  if (fancy === plain || fancy.charCodeAt(0) < 128 || st.flip) return;
  if (!PLAIN.has(fancy)) PLAIN.set(fancy, plain);
});
const UNFLIP = new Map<string, string>();
flipMap.forEach((f, p) => { if (!UNFLIP.has(f)) UNFLIP.set(f, p); });
export function toPlainText(text: string, wasUpsideDown = false): string {
  // Remove only the marks our styles add; real accents ("café") must survive.
  const stripped = text.replace(/[\u0305\u0307\u0330\u0332\u0333\u0336\u0338]/g, "").normalize("NFC");
  return stripped.split(/\r?\n/).map((line) => {
    let chars = [...line];
    if (wasUpsideDown) chars = chars.reverse().map((c) => UNFLIP.get(c) ?? PLAIN.get(c) ?? c);
    else chars = chars.map((c) => PLAIN.get(c) ?? c);
    return chars.join("").normalize("NFC");
  }).join("\n");
}

export const fancyTextGenerator = textTool({
  id: "fancy-text-generator", name: "Fancy Text Generator", description: "Turn text into 31 Unicode styles you can paste anywhere.",
  keywords: ["fancy text", "unicode", "fonts", "cool text", "stylish", "generator"],
  run(t) {
    if (t.length > 5000) throw new ToolError("That is a lot of text for 31 styles. Use 5,000 characters or fewer.");
    const body = t.trim(), many = body.includes("\n");
    const text = STYLES.map((s) => `${s.name}:${many ? "\n" : " "}${applyStyle(body, s)}`).join(many ? "\n\n" : "\n");
    return { text, meta: { styles: STYLES.length } };
  },
});
const styleTool = (id: string, name: string, description: string, styleId: string, kw: string[]) =>
  textTool({ id, name, description, keywords: kw, run: (t) => ({ text: applyStyle(t, styleById(styleId)) }) });
export const boldTextGenerator = styleTool("bold-text-generator", "Bold Text Generator", "Make Unicode bold text that works in bios and posts.", "bold", ["bold text", "unicode bold", "fancy", "bio"]);
export const italicTextGenerator = styleTool("italic-text-generator", "Italic Text Generator", "Make Unicode italic text that works in bios and posts.", "italic", ["italic text", "unicode italic", "slanted", "fancy"]);
export const cursiveTextGenerator = styleTool("cursive-text-generator", "Cursive Text Generator", "Make Unicode script (cursive) lettering.", "script", ["cursive text", "script", "handwriting", "fancy"]);
export const strikethroughText = styleTool("strikethrough-text", "Strikethrough Text", "Cross out text using Unicode combining marks.", "strikethrough", ["strikethrough", "cross out", "strike", "line through"]);
export const upsideDownText = styleTool("upside-down-text", "Upside Down Text", "Flip text upside down with look-alike Unicode letters.", "upside-down", ["upside down", "flip text", "reverse", "inverted"]);
export const smallCapsText = styleTool("small-caps-text", "Small Caps Text", "Turn letters into Unicode small capitals.", "small-caps", ["small caps", "smallcaps", "tiny capitals", "fancy"]);
export const bubbleText = textTool({
  id: "bubble-text", name: "Bubble Text", description: "Put letters in circles or squares, filled or outlined.",
  keywords: ["bubble text", "circled letters", "squared letters", "enclosed", "fancy"],
  options: [select("style", "Shape", "circled", [["circled", "Circled"], ["circled-filled", "Circled, filled"], ["squared", "Squared"], ["squared-filled", "Squared, filled"]])],
  run: (t, o) => ({ text: applyStyle(t, styleById(optS(o, "style"))) }),
});
export const fancyToPlain = textTool({
  id: "fancy-text-to-plain-text", name: "Fancy Text to Plain Text", description: "Turn Unicode fancy lettering back into ordinary text.",
  keywords: ["plain text", "normalize", "unicode", "remove fancy", "reverse"],
  options: [bool("upsideDown", "The text is upside down", false)],
  run: (t, o) => ({ text: toPlainText(t, optB(o, "upsideDown")) }),
});

export const textMoreTools: ToolDefinition[] = [
  markdownEditor, markdownPreview, textCleaner, textAnalyzer, characterCounter, readingTime,
  extractHashtags, extractMentions, ...caseTools, loremIpsumTool, lineNumbers, whitespaceVisualizer,
  markdownToHtmlTool, htmlToMarkdownTool, markdownTocGenerator, markdownLinkExtractor, markdownFormatter,
  duplicateWordFinder, repeatedPhraseFinder, shuffleLinesTool, trimWhitespace, removeExtraSpaces, stripHtmlTags,
  smartQuotesToStraight, extractNumbers, extractPhoneNumbers, sentenceCounter, paragraphCounter, lineCounter,
  markdownDiff, fancyTextGenerator, boldTextGenerator, italicTextGenerator, cursiveTextGenerator, strikethroughText,
  upsideDownText, smallCapsText, bubbleText, fancyToPlain,
];
// escapeHtml re-exported for convenience of other batches that use text-md.
export { escapeHtml };
