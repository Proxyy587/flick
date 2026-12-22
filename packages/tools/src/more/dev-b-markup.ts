import { ToolError } from "@flick/core";
import { guardDepth } from "../developer";
import { defineTool, needText, optB, optS } from "../util";

/* ================= shared string helper ================= */

const STR = /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/;
/** Apply fn to the parts of s that are not inside quoted strings. */
function outsideStrings(s: string, fn: (part: string) => string): string {
  return s.split(STR).map((p, i) => (i % 2 ? p : fn(p))).join("");
}
const unit = (indent: string) => (indent === "tab" ? "\t" : " ".repeat(Number(indent) || 2));

/* ================= CSS ================= */

type CssEv = { k: "open" | "decl" | "close" | "comment"; s: string };

export function cssEvents(src: string): CssEv[] {
  const ev: CssEv[] = [];
  let buf = "", depth = 0, paren = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) { if (src[j] === "\\") j++; j++; }
      buf += src.slice(i, j + 1); i = j; continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end < 0 ? src.length : end + 2;
      if (!buf.trim()) { ev.push({ k: "comment", s: src.slice(i, stop) }); buf = ""; } else buf += " ";
      i = stop - 1; continue;
    }
    if (c === "(") paren++;
    else if (c === ")") paren = Math.max(0, paren - 1);
    if (paren === 0) {
      if (c === "{") { ev.push({ k: "open", s: buf.trim() }); buf = ""; depth++; continue; }
      if (c === "}") {
        if (buf.trim()) ev.push({ k: "decl", s: buf.trim() });
        buf = ""; depth--;
        if (depth < 0) throw new ToolError("There is a closing } with no matching {.");
        ev.push({ k: "close", s: "" }); continue;
      }
      if (c === ";") { if (buf.trim()) ev.push({ k: "decl", s: buf.trim() }); buf = ""; continue; }
    }
    buf += c;
  }
  if (depth > 0) throw new ToolError("A { is never closed. Check for a missing }.");
  if (buf.trim()) ev.push({ k: "decl", s: buf.trim() });
  return ev;
}

const collapse = (s: string) => outsideStrings(s, (p) => p.replace(/\s+/g, " "));

function splitTop(sel: string): string[] {
  const parts: string[] = [];
  let cur = "", p = 0, b = 0, q = "";
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i]!;
    if (q) { cur += c; if (c === "\\") cur += sel[++i] ?? ""; else if (c === q) q = ""; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === "(") p++;
    else if (c === ")") p--;
    else if (c === "[") b++;
    else if (c === "]") b--;
    if (c === "," && p === 0 && b === 0) { parts.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  parts.push(cur.trim());
  return parts;
}
/** Put single spaces around > + ~ combinators outside parens and brackets. */
function spaceCombinators(sel: string): string {
  let out = "", p = 0, b = 0, q = "";
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i]!;
    if (q) { out += c; if (c === "\\") out += sel[++i] ?? ""; else if (c === q) q = ""; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === "(") p++;
    else if (c === ")") p--;
    else if (c === "[") b++;
    else if (c === "]") b--;
    if (p === 0 && b === 0 && (c === ">" || c === "+" || c === "~")) { out = out.replace(/\s+$/, "") + ` ${c} `; while (sel[i + 1] === " ") i++; continue; }
    out += c;
  }
  return out;
}

function fmtPrelude(s: string, perLine: boolean, pad: string): string {
  const t = collapse(s).trim();
  if (t.startsWith("@")) return outsideStrings(t, (p) => p.replace(/\(\s*([\w-]+)\s*:\s*/g, "($1: ").replace(/\s*,\s*/g, ", "));
  const sels = splitTop(t).map((x) => spaceCombinators(collapse(x)).trim());
  return sels.join(perLine ? `,\n${pad}` : ", ");
}
function colonAt(s: string): number {
  let p = 0, q = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) { if (c === "\\") i++; else if (c === q) q = ""; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === "(") p++;
    else if (c === ")") p--;
    else if (c === ":" && p === 0) return i;
  }
  return -1;
}
function fmtDecl(s: string): string {
  const t = collapse(s).trim();
  if (t.startsWith("@")) return t;
  const i = colonAt(t);
  if (i < 0) return t;
  const prop = t.slice(0, i).trim();
  const value = outsideStrings(t.slice(i + 1).trim(), (p) => p.replace(/\s*!\s*important/i, " !important"));
  return value ? `${prop}: ${value}` : `${prop}:`;
}

export function formatCss(src: string, indent = "2", perLine = true, blank = true): string {
  const u = unit(indent);
  const out: string[] = [];
  let depth = 0;
  for (const e of cssEvents(src)) {
    const pad = u.repeat(depth);
    if (e.k === "open") { out.push(pad + fmtPrelude(e.s, perLine, pad) + " {"); depth++; }
    else if (e.k === "decl") out.push(pad + fmtDecl(e.s) + ";");
    else if (e.k === "comment") out.push(pad + e.s);
    else {
      depth--;
      out.push(u.repeat(depth) + "}");
      if (depth === 0 && blank) out.push("");
    }
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

export function minifyCss(src: string, keepBang = true): string {
  let out = "";
  for (const e of cssEvents(src)) {
    if (e.k === "open") {
      const t = collapse(e.s).trim();
      out += t.startsWith("@")
        ? outsideStrings(t, (p) => p.replace(/\s*,\s*/g, ",").replace(/\(\s*/g, "(").replace(/\s*\)/g, ")").replace(/\s*:\s*/g, ":")) + "{"
        : splitTop(t).map((x) => outsideStrings(collapse(x), (p) => p.replace(/\s*([>+~])\s*/g, "$1").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")")).trim()).join(",") + "{";
    } else if (e.k === "decl") {
      const t = collapse(e.s).trim();
      const i = t.startsWith("@") ? -1 : colonAt(t);
      if (i < 0) out += outsideStrings(t, (p) => p.replace(/\s*,\s*/g, ",")) + ";";
      else {
        const prop = t.slice(0, i).trim();
        const v = outsideStrings(t.slice(i + 1).trim(), (p) => p.replace(/\s*,\s*/g, ",").replace(/\s*!\s*important/i, "!important").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")"));
        out += `${prop}:${v};`;
      }
    } else if (e.k === "close") out = out.replace(/;$/, "") + "}";
    else if (keepBang && e.s.startsWith("/*!")) out += e.s;
  }
  return out;
}

export const cssFormatter = defineTool({
  id: "css-formatter", name: "CSS Formatter", category: "developer", alsoIn: ["design"],
  description: "Beautify CSS with one declaration per line, including media queries.",
  keywords: ["css", "format", "beautify", "pretty", "indent", "media query", "stylesheet"],
  accepts: { text: true, mime: ["text/css"] }, processing: "local",
  options: [
    { kind: "select", key: "indent", label: "Indent", default: "2", options: [{ value: "2", label: "2 spaces" }, { value: "4", label: "4 spaces" }, { value: "tab", label: "Tab" }] },
    { kind: "boolean", key: "perLine", label: "Put each selector on its own line", default: true },
    { kind: "boolean", key: "blank", label: "Blank line between rules", default: true },
  ],
  async run(input, o) {
    const text = formatCss(needText(input, "some CSS"), optS(o, "indent"), optB(o, "perLine"), optB(o, "blank"));
    return { text, meta: { lines: text.split("\n").length } };
  },
});

export const cssMinifier = defineTool({
  id: "css-minifier", name: "CSS Minifier", category: "developer", alsoIn: ["design"],
  description: "Shrink CSS by removing comments and whitespace, leaving strings alone.",
  keywords: ["css", "minify", "compress", "shrink", "minifier", "optimize"],
  accepts: { text: true, mime: ["text/css"] }, processing: "local",
  options: [{ kind: "boolean", key: "keepBang", label: "Keep /*! license */ comments", default: true }],
  async run(input, o) {
    const src = needText(input, "some CSS");
    const text = minifyCss(src, optB(o, "keepBang"));
    return { text, meta: { before: `${src.length} chars`, after: `${text.length} chars`, saved: `${Math.max(0, Math.round((1 - text.length / src.length) * 100))}%` } };
  },
});

/* ================= HTML ================= */

type Tok = { t: "text" | "comment" | "doctype" | "open" | "close" | "raw"; s: string; name?: string; self?: boolean };
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "textarea", "pre"]);
const INLINE = new Set(["a", "abbr", "b", "bdi", "bdo", "br", "button", "cite", "code", "data", "del", "dfn", "em", "font", "i", "img", "input", "ins", "kbd", "label", "mark", "q", "s", "samp", "select", "small", "span", "strong", "sub", "sup", "time", "u", "var", "wbr", "svg"]);
const TAG = /<(\/?)([a-zA-Z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/y;

export function tokenizeHtml(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0, text = "";
  const flush = () => { if (text) toks.push({ t: "text", s: text }); text = ""; };
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    if (lt < 0) { text += src.slice(i); break; }
    text += src.slice(i, lt);
    i = lt;
    if (src.startsWith("<!--", i)) {
      const end = src.indexOf("-->", i + 4);
      const stop = end < 0 ? src.length : end + 3;
      flush(); toks.push({ t: "comment", s: src.slice(i, stop) }); i = stop; continue;
    }
    if (src[i + 1] === "!" || src[i + 1] === "?") {
      const end = src.indexOf(">", i);
      const stop = end < 0 ? src.length : end + 1;
      flush(); toks.push({ t: "doctype", s: src.slice(i, stop) }); i = stop; continue;
    }
    TAG.lastIndex = i;
    const m = TAG.exec(src);
    if (!m) { text += "<"; i++; continue; }
    flush();
    const name = m[2]!.toLowerCase();
    const closing = m[1] === "/";
    const self = !closing && /\/\s*$/.test(m[3]!);
    toks.push({ t: closing ? "close" : "open", s: cleanTag(m[1]!, m[2]!, m[3]!), name, self });
    i += m[0].length;
    if (!closing && !self && RAW.has(name)) {
      const re = new RegExp(`</${name}[\\s>]`, "i");
      const rest = src.slice(i);
      const k = rest.search(re);
      const body = k < 0 ? rest : rest.slice(0, k);
      if (body) toks.push({ t: "raw", s: body });
      i += body.length;
    }
  }
  flush();
  return toks;
}
function cleanTag(slash: string, name: string, attrs: string): string {
  const self = /\/\s*$/.test(attrs);
  const a = outsideStrings(self ? attrs.replace(/\/\s*$/, "") : attrs, (p) => p.replace(/\s+/g, " ")).trim();
  return `<${slash}${name}${a ? " " + a : ""}${self ? " /" : ""}>`;
}

type Node = { k: "el"; name: string; open: string; close: string; kids: Node[]; raw?: string; void: boolean } | { k: "text" | "comment" | "doctype" | "stray"; s: string };
const P_CLOSERS = new Set(["address", "article", "aside", "blockquote", "div", "dl", "fieldset", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "main", "nav", "ol", "p", "pre", "section", "table", "ul"]);
const AUTO: Record<string, string[]> = { li: ["li"], dt: ["dt", "dd"], dd: ["dt", "dd"], tr: ["tr", "td", "th"], td: ["td", "th"], th: ["td", "th"], option: ["option"], tbody: ["thead", "tbody"], tfoot: ["tbody", "thead"] };

function buildTree(toks: Tok[]): Node[] {
  const root: Node[] = [];
  const stack: Extract<Node, { k: "el" }>[] = [];
  const add = (n: Node) => (stack.length ? stack[stack.length - 1]!.kids : root).push(n);
  for (const t of toks) {
    if (t.t === "text" || t.t === "comment" || t.t === "doctype") add({ k: t.t, s: t.s });
    else if (t.t === "raw") { const top = stack[stack.length - 1]; if (top) top.raw = t.s; }
    else if (t.t === "open") {
      const n = t.name!;
      const top = stack[stack.length - 1];
      if (top && ((Object.prototype.hasOwnProperty.call(AUTO, n) && AUTO[n]!.includes(top.name)) || (top.name === "p" && P_CLOSERS.has(n)))) stack.pop();
      const el: Extract<Node, { k: "el" }> = { k: "el", name: n, open: t.s, close: `</${n}>`, kids: [], void: VOID.has(n) || !!t.self };
      add(el);
      if (!el.void) stack.push(el);
    } else {
      const at = stack.map((e) => e.name).lastIndexOf(t.name!);
      if (at < 0) add({ k: "stray", s: t.s });
      else { stack.length = at; }
    }
  }
  return root;
}

const isRawEl = (n: Node) => n.k === "el" && RAW.has(n.name);
const canFlat = (n: Node): boolean =>
  n.k === "text" || (n.k === "el" && !RAW.has(n.name) && n.kids.every((c) => c.k === "text" || (c.k === "el" && INLINE.has(c.name) && canFlat(c))));
const flatOf = (n: Node): string =>
  n.k === "text" ? n.s.replace(/\s+/g, " ") : n.k === "el" ? n.open + (n.void ? "" : n.kids.map(flatOf).join("") + n.close) : n.s;

export function formatHtml(src: string, indent = "2"): string {
  const u = unit(indent);
  const out: string[] = [];
  const render = (nodes: Node[], depth: number) => {
    const pad = u.repeat(depth);
    let run = "";
    const flush = () => { const t = run.replace(/\s+/g, " ").trim(); if (t) out.push(pad + t); run = ""; };
    for (const n of nodes) {
      if (n.k === "text" || (n.k === "el" && INLINE.has(n.name) && canFlat(n))) { run += flatOf(n); continue; }
      flush();
      block(n, depth);
    }
    flush();
  };
  const block = (n: Node, depth: number) => {
    const pad = u.repeat(depth);
    if (n.k !== "el") { out.push(pad + n.s.trim()); return; }
    if (n.void) { out.push(pad + n.open); return; }
    if (n.name === "pre" || n.name === "textarea") { out.push(pad + n.open + (n.raw ?? "") + n.close); return; }
    if (n.name === "script" || n.name === "style") {
      const body = (n.raw ?? "").replace(/\r\n?/g, "\n").replace(/^\s*\n|\s+$/g, "");
      if (!body.trim()) { out.push(pad + n.open + n.close); return; }
      const lines = body.split("\n");
      const min = Math.min(...lines.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length));
      out.push(pad + n.open);
      for (const l of lines) out.push(l.trim() ? u.repeat(depth + 1) + l.slice(min).replace(/\s+$/, "") : "");
      out.push(pad + n.close);
      return;
    }
    if (canFlat(n)) {
      const f = flatOf(n).replace(/>\s+/g, (m) => (m.length ? "> " : m)).replace(/^(<[^>]*>)\s+/, "$1").replace(/\s+(<\/[^>]*>)$/, "$1");
      if (pad.length + f.length <= 100) { out.push(pad + f); return; }
    }
    if (!n.kids.length) { out.push(pad + n.open + n.close); return; }
    out.push(pad + n.open);
    render(n.kids, depth + 1);
    out.push(pad + n.close);
  };
  render(buildTree(tokenizeHtml(src)), 0);
  return out.join("\n");
}

export function minifyHtml(src: string, removeComments = true, minifyInline = true): string {
  const toks = tokenizeHtml(src);
  const sig = (t: Tok | undefined) => !!t && (t.t === "open" || t.t === "close") && INLINE.has(t.name!) && t.name !== "br";
  const isTag = (t: Tok | undefined) => !!t && (t.t === "open" || t.t === "close");
  let out = "";
  let stack: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]!;
    if (t.t === "comment") {
      if (!removeComments || /^<!--\[if|^<!--!/.test(t.s)) out += t.s;
    } else if (t.t === "doctype") out += t.s;
    else if (t.t === "open") { out += t.s; if (RAW.has(t.name!) && !t.self) stack.push(t.name!); }
    else if (t.t === "close") { out += t.s; stack = stack.filter((x) => x !== t.name); }
    else if (t.t === "raw") {
      const name = stack[stack.length - 1];
      out += name === "style" && minifyInline ? minifyCss(t.s) : name === "script" ? t.s.trim() : t.s;
    } else {
      let s = t.s.replace(/[ \t\n\r\f]+/g, " "); // not \s: a non-breaking space is content
      const prev = toks[i - 1], next = toks[i + 1];
      const before = prev && prev.t !== "text" ? prev : toks[i - 2];
      const after = next && next.t !== "text" ? next : toks[i + 2];
      if (!before || (isTag(before) && !sig(before)) || prev?.t === "doctype") s = s.replace(/^ /, "");
      if (!after || (isTag(after) && !sig(after)) || next?.t === "doctype") s = s.replace(/ $/, "");
      out += s;
    }
  }
  return out.trim();
}

export const htmlFormatter = defineTool({
  id: "html-formatter", name: "HTML Formatter", category: "developer",
  description: "Beautify HTML with tidy indentation, keeping script, style and pre content intact.",
  keywords: ["html", "format", "beautify", "pretty", "indent", "prettify", "markup"],
  accepts: { text: true, mime: ["text/html"] }, processing: "local",
  options: [{ kind: "select", key: "indent", label: "Indent", default: "2", options: [{ value: "2", label: "2 spaces" }, { value: "4", label: "4 spaces" }, { value: "tab", label: "Tab" }] }],
  async run(input, o) {
    const src = needText(input, "some HTML");
    const text = guardDepth(() => formatHtml(src, optS(o, "indent")));
    return { text, meta: { lines: text.split("\n").length } };
  },
});

export const htmlMinifier = defineTool({
  id: "html-minifier", name: "HTML Minifier", category: "developer",
  description: "Shrink HTML by removing comments and extra whitespace safely.",
  keywords: ["html", "minify", "compress", "shrink", "minifier", "optimize", "whitespace"],
  accepts: { text: true, mime: ["text/html"] }, processing: "local",
  options: [
    { kind: "boolean", key: "comments", label: "Remove comments", default: true },
    { kind: "boolean", key: "css", label: "Minify CSS inside <style>", default: true },
  ],
  async run(input, o) {
    const src = needText(input, "some HTML");
    const text = minifyHtml(src, optB(o, "comments"), optB(o, "css"));
    return { text, meta: { before: `${src.length} chars`, after: `${text.length} chars`, saved: `${Math.max(0, Math.round((1 - text.length / src.length) * 100))}%` } };
  },
});

export const devBMarkupTools = [htmlFormatter, htmlMinifier, cssFormatter, cssMinifier];
