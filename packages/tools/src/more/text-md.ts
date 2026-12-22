// Small, dependency-free Markdown toolkit shared by the text batch (and usable by others).
// Output HTML is built only from an allow-list of tags; every piece of user text is escaped;
// links are limited to http, https and mailto (images to http and https).

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Latin-1 entities in code point order, starting at U+00A1.
const LATIN1 = ("iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest " +
  "Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig " +
  "agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml").split(" ");
const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…", copy: "©", reg: "®",
  trade: "™", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»", middot: "·", bull: "•",
  euro: "€", pound: "£", yen: "¥", deg: "°", times: "×", divide: "÷",
};
export const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e: string) => {
    if (e.startsWith("#")) {
      const cp = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    const lower = e.toLowerCase(), at = LATIN1.indexOf(e); // case matters here: Eacute vs eacute
    if (at >= 0) return String.fromCodePoint(0xa1 + at);
    return Object.prototype.hasOwnProperty.call(NAMED, lower) ? NAMED[lower]! : m;
  });

/* ---------- inline ---------- */

export function renderInline(src: string): string {
  const stash: string[] = [];
  const put = (h: string) => `\u0000${stash.push(h) - 1}\u0000`;
  let s = src.replace(/\u0000/g, "");
  s = s.replace(/ {2,}\n/g, () => put("<br>\n")).replace(/\\\n/g, () => put("<br>\n"));
  s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_m, _t, c: string) => put(`<code>${escapeHtml(c.trim())}</code>`));
  s = s.replace(/\\([\\`*_{}[\]()#+\-.!|>~<])/g, (_m, c: string) => put(escapeHtml(c)));
  s = escapeHtml(s);
  s = s.replace(/!\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+&quot;[^)]*?&quot;)?\)/g, (_m, alt: string, url: string) =>
    /^https?:\/\//i.test(url) ? put(`<img src="${url}" alt="${alt}" loading="lazy">`) : alt);
  s = s.replace(/\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+&quot;([^)]*?)&quot;)?\)/g, (_m, text: string, url: string, title?: string) =>
    /^(https?:\/\/|mailto:)/i.test(url)
      ? put(`<a href="${url}"${title ? ` title="${title}"` : ""} rel="noopener noreferrer">`) + text + put("</a>")
      : text);
  s = s.replace(/&lt;((?:https?:\/\/|mailto:)\S+?)&gt;/gi, (_m, url: string) => put(`<a href="${url}" rel="noopener noreferrer">${url}</a>`));
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<\u0000]*[^\s<\u0000.,;:!?)'"&])/g, (_m, pre: string, url: string) =>
    pre + put(`<a href="${url}" rel="noopener noreferrer">${url}</a>`));
  s = s.replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, "<strong><em>$1</em></strong>")
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, "$1<strong>$2</strong>")
    .replace(/\*(?=[^\s*])([^*\n]*?[^\s*])\*/g, "<em>$1</em>")
    .replace(/(^|[^\w])_(?=[^\s_])([^_\n]*?[^\s_])_(?!\w)/g, "$1<em>$2</em>")
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>");
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => stash[Number(i)] ?? "");
}

/* ---------- blocks ---------- */

export interface MdHeading { level: number; text: string; id: string }
export interface MdResult { html: string; headings: MdHeading[] }

export const githubSlug = (t: string) =>
  t.toLowerCase().trim().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
const plainHeading = (raw: string) =>
  raw.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<[^>]+>/g, "").replace(/[`*~]/g, "").trim();

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const HR = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const BQ = /^ {0,3}>/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const DELIM = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const isStart = (l: string) => FENCE.test(l) || HEADING.test(l) || HR.test(l) || BQ.test(l) || ITEM.test(l);
const indentOf = (l: string) => /^\s*/.exec(l)?.[0].length ?? 0;

const splitCells = (line: string) =>
  line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));

export function parseMarkdown(md: string, opts: { ids?: boolean } = {}): MdResult {
  const headings: MdHeading[] = [];
  const seen = new Map<string, number>();
  const withIds = opts.ids !== false;
  const lines0 = md.replace(/\r\n?/g, "\n").replace(/^\t+/gm, (m) => "    ".repeat(m.length)).split("\n");

  const blocks = (lines: string[]): string => {
    const out: string[] = [];
    const n = lines.length;
    let i = 0;
    const heading = (level: number, raw: string) => {
      const text = plainHeading(raw);
      let id = githubSlug(text);
      const c = seen.get(id) ?? 0;
      seen.set(id, c + 1);
      if (c) id = `${id}-${c}`;
      headings.push({ level, text, id });
      out.push(`<h${level}${withIds ? ` id="${escapeHtml(id)}"` : ""}>${renderInline(raw)}</h${level}>`);
    };
    while (i < n) {
      const line = lines[i] ?? "";
      if (!line.trim()) { i++; continue; }
      let m = FENCE.exec(line);
      if (m) {
        const fence = m[1] ?? "```", lang = (m[2] ?? "").replace(/[^\w+-]/g, "");
        const body: string[] = [];
        i++;
        while (i < n) {
          const l = lines[i] ?? "";
          const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(l);
          if (close && close[1]?.[0] === fence[0] && (close[1]?.length ?? 0) >= fence.length) { i++; break; }
          body.push(l); i++;
        }
        out.push(`<pre><code${lang ? ` class="language-${lang}"` : ""}>${escapeHtml(body.join("\n"))}</code></pre>`);
        continue;
      }
      m = HEADING.exec(line);
      if (m) { heading((m[1] ?? "#").length, m[2] ?? ""); i++; continue; }
      if (HR.test(line)) { out.push("<hr>"); i++; continue; }
      if (BQ.test(line)) {
        const inner: string[] = [];
        while (i < n && BQ.test(lines[i] ?? "")) { inner.push((lines[i] ?? "").replace(/^ {0,3}> ?/, "")); i++; }
        out.push(`<blockquote>\n${blocks(inner)}\n</blockquote>`);
        continue;
      }
      if (line.includes("|") && i + 1 < n && DELIM.test(lines[i + 1] ?? "") && splitCells(line).length === splitCells(lines[i + 1] ?? "").length) {
        const head = splitCells(line);
        const align = splitCells(lines[i + 1] ?? "").map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : ""));
        const cell = (tag: string, c: string, k: number) => `<${tag}${align[k] ? ` style="text-align:${align[k]}"` : ""}>${renderInline(c)}</${tag}>`;
        const rows: string[] = [];
        i += 2;
        while (i < n && (lines[i] ?? "").trim() && (lines[i] ?? "").includes("|")) {
          const cs = splitCells(lines[i] ?? "");
          rows.push(`<tr>${head.map((_h, k) => cell("td", cs[k] ?? "", k)).join("")}</tr>`);
          i++;
        }
        out.push(`<table>\n<thead><tr>${head.map((h, k) => cell("th", h, k)).join("")}</tr></thead>\n<tbody>\n${rows.join("\n")}\n</tbody>\n</table>`);
        continue;
      }
      const im = ITEM.exec(line);
      if (im) {
        const base = im[1]?.length ?? 0, ordered = /\d/.test(im[2] ?? "");
        const start = ordered ? parseInt(im[2] ?? "1", 10) : 1;
        const items: string[] = [];
        while (i < n) {
          const cur = ITEM.exec(lines[i] ?? "");
          if (!cur || (cur[1]?.length ?? 0) !== base || /\d/.test(cur[2] ?? "") !== ordered) break;
          const width = (cur[2]?.length ?? 1) + 1;
          const body: string[] = [cur[3] ?? ""];
          i++;
          while (i < n) {
            const l = lines[i] ?? "";
            if (!l.trim()) {
              let j = i; while (j < n && !(lines[j] ?? "").trim()) j++;
              const nx = lines[j] ?? "";
              const same = ITEM.exec(nx);
              if (j < n && indentOf(nx) > base) { for (; i < j; i++) body.push(""); continue; }
              if (j < n && same && (same[1]?.length ?? 0) === base && /\d/.test(same[2] ?? "") === ordered) i = j;
              break;
            }
            if (indentOf(l) > base) { body.push(l.slice(Math.min(indentOf(l), base + width))); i++; continue; }
            if (ITEM.test(l) || isStart(l)) break;
            body.push(l.trim()); i++;
          }
          let first = body[0] ?? "";
          const task = /^\[([ xX])\]\s+/.exec(first);
          if (task) first = (task[1] === " " ? "☐ " : "☑ ") + first.slice(task[0].length);
          let inner = blocks([first, ...body.slice(1)]);
          if ((inner.match(/<p>/g) ?? []).length <= 1) inner = inner.replace(/^<p>([\s\S]*?)<\/p>(\n|$)/, "$1$2");
          items.push(`<li>${inner}</li>`);
        }
        const tag = ordered ? "ol" : "ul";
        out.push(`<${tag}${ordered && start !== 1 ? ` start="${start}"` : ""}>\n${items.join("\n")}\n</${tag}>`);
        continue;
      }
      const para = [line];
      i++;
      let done = false;
      while (i < n && (lines[i] ?? "").trim()) {
        const su = /^ {0,3}(=+|-{2,})\s*$/.exec(lines[i] ?? "");
        if (su) { heading(su[1]?.startsWith("=") ? 1 : 2, para.map((p) => p.trim()).join(" ")); i++; done = true; break; }
        if (isStart(lines[i] ?? "")) break;
        para.push(lines[i] ?? ""); i++;
      }
      if (!done) out.push(`<p>${renderInline(para.map((p) => p.trim()).join("\n"))}</p>`);
    }
    return out.join("\n");
  };
  const html = blocks(lines0);
  return { html, headings };
}

export const markdownToHtml = (md: string, opts: { ids?: boolean } = {}) => parseMarkdown(md, opts).html;
export const markdownOutline = (headings: MdHeading[]) => headings.map((h) => `${"  ".repeat(h.level - 1)}${h.text}`).join("\n");

const PREVIEW_CSS = "body{margin:0;background:#fff;color:#1d1d1f;font:16px/1.65 system-ui,-apple-system,Segoe UI,sans-serif}" +
  "main{max-width:46rem;margin:0 auto;padding:2rem 1.25rem}h1,h2,h3,h4{line-height:1.25;margin:1.6em 0 .5em}" +
  "pre,code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em}pre{background:#f4f4f6;padding:.9rem 1rem;border-radius:8px;overflow:auto}" +
  "code{background:#f4f4f6;padding:.1em .3em;border-radius:4px}pre code{padding:0;background:none}" +
  "blockquote{margin:1em 0;padding:.1em 1em;border-left:3px solid #c9c9d0;color:#55555c}img{max-width:100%}" +
  "table{border-collapse:collapse}th,td{border:1px solid #d6d6dc;padding:.35em .7em}a{color:#0a58ca}hr{border:0;border-top:1px solid #d6d6dc}" +
  "@media(prefers-color-scheme:dark){body{background:#18181b;color:#e8e8ec}pre,code{background:#26262b}a{color:#7ab4ff}th,td,hr{border-color:#3a3a42}blockquote{color:#a9a9b3}}";

export function markdownDocument(md: string): string {
  const { html, headings } = parseMarkdown(md);
  const title = headings[0]?.text || "Markdown preview";
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n` +
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http:; style-src 'unsafe-inline'">\n` +
    `<title>${escapeHtml(title)}</title>\n<style>${PREVIEW_CSS}</style>\n</head>\n<body>\n<main>\n${html}\n</main>\n</body>\n</html>\n`;
}

/* ---------- table of contents ---------- */

export function markdownToc(md: string, min = 1, max = 6, bullet = "-"): string {
  const hs = parseMarkdown(md).headings.filter((h) => h.level >= min && h.level <= max);
  if (!hs.length) return "";
  const lowest = Math.min(...hs.map((h) => h.level));
  return hs.map((h) => `${"  ".repeat(h.level - lowest)}${bullet === "1." ? "1." : bullet} [${h.text}](#${h.id})`).join("\n");
}

/* ---------- link extractor ---------- */

export interface MdLink { kind: "link" | "image" | "reference"; text: string; url: string }
export function extractMarkdownLinks(md: string): MdLink[] {
  const src = md.replace(/\r\n?/g, "\n").replace(/^ {0,3}(`{3,}|~{3,})[\s\S]*?^ {0,3}\1[`~]*\s*$/gm, "").replace(/`[^`\n]*`/g, "");
  const out: MdLink[] = [];
  const defs = new Map<string, string>();
  for (const m of src.matchAll(/^ {0,3}\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s+["'(].*)?$/gm)) {
    defs.set((m[1] ?? "").toLowerCase(), m[2] ?? "");
    out.push({ kind: "reference", text: m[1] ?? "", url: m[2] ?? "" });
  }
  const body = src.replace(/^ {0,3}\[[^\]]+\]:.*$/gm, "");
  for (const m of body.matchAll(/!\[([^\]]*)\]\(\s*<?((?:[^()\s>]|\([^()\s>]*\))+)>?(?:\s+"[^"]*")?\s*\)/g)) out.push({ kind: "image", text: m[1] ?? "", url: m[2] ?? "" });
  const noImg = body.replace(/!\[([^\]]*)\]\(\s*<?((?:[^()\s>]|\([^()\s>]*\))+)>?(?:\s+"[^"]*")?\s*\)/g, "");
  for (const m of noImg.matchAll(/\[([^\]]*)\]\(\s*<?((?:[^()\s>]|\([^()\s>]*\))+)>?(?:\s+"[^"]*")?\s*\)/g)) out.push({ kind: "link", text: m[1] ?? "", url: m[2] ?? "" });
  for (const m of noImg.matchAll(/\[([^\]]+)\]\[([^\]]*)\]/g)) {
    const url = defs.get((m[2] || m[1] || "").toLowerCase());
    if (url) out.push({ kind: "link", text: m[1] ?? "", url });
  }
  for (const m of noImg.matchAll(/<((?:https?:\/\/|mailto:)[^\s>]+)>/gi)) out.push({ kind: "link", text: m[1] ?? "", url: m[1] ?? "" });
  return out;
}

/* ---------- formatter ---------- */

export function formatMarkdown(md: string): string {
  const src = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  const isHead: boolean[] = [];
  let fence: string | null = null;
  const push = (l: string, h = false) => { out.push(l); isHead.push(h); };
  for (let i = 0; i < src.length; i++) {
    const raw = src[i] ?? "";
    const fm = /^ {0,3}(`{3,}|~{3,})/.exec(raw);
    if (fence) {
      push(raw);
      if (fm && fm[1]?.[0] === fence[0] && (fm[1]?.length ?? 0) >= fence.length && !raw.replace(fm[1] ?? "", "").trim()) fence = null;
      continue;
    }
    if (fm) { fence = fm[1] ?? "```"; push(raw.trimEnd()); continue; }
    const hard = /\S {2,}$/.test(raw) && (src[i + 1] ?? "").trim() !== "";
    let l = raw.trimEnd();
    if (!l) { if (out.length && out[out.length - 1] !== "") push(""); continue; }
    const hm = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?$/.exec(l);
    if (hm) { push(`${hm[1]} ${(hm[2] ?? "").replace(/\s+/g, " ").trim()}`, true); continue; }
    const next = src[i + 1] ?? "";
    const prevBlank = !out.length || out[out.length - 1] === "";
    if (prevBlank && !/^\s*([#>|*+-]|\d+[.)])/.test(l) && /^ {0,3}(=+|-+)\s*$/.test(next)) {
      push(`${/^ {0,3}=/.test(next) ? "#" : "##"} ${l.trim()}`, true);
      i++;
      continue;
    }
    if (!HR.test(l)) l = l.replace(/^(\s*)[*+]\s+/, "$1- ");
    push(hard ? `${l}  ` : l);
  }
  const res: string[] = [];
  out.forEach((l, k) => {
    if (isHead[k] && res.length && res[res.length - 1] !== "") res.push("");
    res.push(l);
    if (isHead[k] && (out[k + 1] ?? "") !== "" && k + 1 < out.length) res.push("");
  });
  while (res[0] === "") res.shift();
  while (res.length && res[res.length - 1] === "") res.pop();
  return res.length ? res.join("\n") + "\n" : "";
}

/* ---------- HTML to Markdown ---------- */

interface HNode { tag: string; attrs: Record<string, string>; kids: (HNode | string)[] }
const VOID = new Set(["br", "hr", "img", "input", "meta", "link", "source", "wbr"]);
const DROP = /<(script|style|head|template|iframe|object|embed|svg|noscript|title)\b[\s\S]*?<\/\1\s*>/gi;

function parseHtml(html: string): HNode {
  const root: HNode = { tag: "#root", attrs: {}, kids: [] };
  const stack: HNode[] = [root];
  const src = html.replace(/<!--[\s\S]*?-->/g, "").replace(DROP, "");
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+|<)/g;
  for (const m of src.matchAll(re)) {
    const top = stack[stack.length - 1] as HNode;
    if (m[4] !== undefined) { top.kids.push(m[4]); continue; }
    const tag = (m[2] ?? "").toLowerCase();
    if (m[1]) {
      for (let k = stack.length - 1; k > 0; k--) if (stack[k]?.tag === tag) { stack.length = k; break; }
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of (m[3] ?? "").matchAll(/([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g))
      attrs[(a[1] ?? "").toLowerCase()] = decodeEntities(a[2] ?? a[3] ?? a[4] ?? "");
    const node: HNode = { tag, attrs, kids: [] };
    top.kids.push(node);
    if (!VOID.has(tag) && !/\/\s*$/.test(m[3] ?? "")) stack.push(node);
  }
  return root;
}

const rawText = (kids: (HNode | string)[]): string =>
  kids.map((k) => (typeof k === "string" ? decodeEntities(k) : k.tag === "br" ? "\n" : rawText(k.kids))).join("");
const BLOCK = new Set(["p", "div", "section", "article", "header", "footer", "main", "figure", "figcaption", "aside", "nav", "address", "details", "summary", "dl", "dt", "dd"]);
const safeUrl = (u: string, mailto: boolean) => (mailto ? /^(https?:|mailto:)/i : /^https?:/i).test(u.trim());
const wrapInline = (inner: string, mark: string) => {
  if (!inner.trim()) return inner;
  const lead = /^\s*/.exec(inner)?.[0] ?? "", trail = /\s*$/.exec(inner)?.[0] ?? "";
  return `${lead}${mark}${inner.trim()}${mark}${trail}`;
};
const findAll = (n: HNode, tag: string, acc: HNode[] = []): HNode[] => {
  for (const k of n.kids) if (typeof k !== "string") { if (k.tag === tag) acc.push(k); else if (k.tag !== "table") findAll(k, tag, acc); }
  return acc;
};

function mdOf(kids: (HNode | string)[]): string {
  let s = "";
  for (const k of kids) {
    if (typeof k === "string") { s += decodeEntities(k).replace(/\s+/g, " ").replace(/([\\`*[\]])/g, "\\$1"); continue; }
    const inner = () => mdOf(k.kids);
    const t = k.tag;
    if (/^h[1-6]$/.test(t)) s += `\n\n${"#".repeat(Number(t[1]))} ${inner().replace(/\s+/g, " ").trim()}\n\n`;
    else if (BLOCK.has(t)) s += `\n\n${inner().trim()}\n\n`;
    else if (t === "br") s += "  \n";
    else if (t === "hr") s += "\n\n---\n\n";
    else if (t === "strong" || t === "b") s += wrapInline(inner(), "**");
    else if (t === "em" || t === "i") s += wrapInline(inner(), "*");
    else if (t === "del" || t === "s" || t === "strike") s += wrapInline(inner(), "~~");
    else if (t === "code") { const c = rawText(k.kids); s += c ? `\`${c.replace(/`/g, "'")}\`` : ""; }
    else if (t === "pre") {
      const code = k.kids.find((x): x is HNode => typeof x !== "string" && x.tag === "code");
      const lang = /language-([\w+-]+)/.exec(code?.attrs.class ?? k.attrs.class ?? "")?.[1] ?? "";
      const body = rawText(code ? code.kids : k.kids).replace(/\n$/, "");
      const run = Math.max(2, ...(body.match(/`+/g) ?? []).map((r) => r.length)) + 1;
      const f = "`".repeat(run);
      s += `\n\n${f}${lang}\n${body}\n${f}\n\n`;
    } else if (t === "a") {
      const text = inner().trim(), href = k.attrs.href ?? "";
      s += safeUrl(href, true) && text ? `[${text}](${href.trim().replace(/[()\s]/g, encodeURIComponent)})` : inner();
    } else if (t === "img") {
      const src = k.attrs.src ?? "", alt = (k.attrs.alt ?? "").replace(/[[\]]/g, "");
      s += safeUrl(src, false) ? `![${alt}](${src.trim().replace(/[()\s]/g, encodeURIComponent)})` : alt;
    } else if (t === "ul" || t === "ol") {
      const lis = k.kids.filter((x): x is HNode => typeof x !== "string" && x.tag === "li");
      const start = t === "ol" ? parseInt(k.attrs.start ?? "1", 10) || 1 : 0;
      const items = lis.map((li, idx) => {
        const mark = t === "ol" ? `${start + idx}. ` : "- ";
        const body = mdOf(li.kids).trim().replace(/\n{2,}/g, "\n").split("\n");
        return mark + body.map((l, j) => (j ? " ".repeat(mark.length) + l : l)).join("\n");
      });
      s += `\n\n${items.join("\n")}\n\n`;
    } else if (t === "blockquote") {
      s += `\n\n${inner().trim().split("\n").map((l) => (l.trim() ? `> ${l}` : ">")).join("\n")}\n\n`;
    } else if (t === "table") {
      const rows = findAll(k, "tr").map((tr) =>
        tr.kids.filter((c): c is HNode => typeof c !== "string" && (c.tag === "td" || c.tag === "th"))
          .map((c) => mdOf(c.kids).replace(/\s+/g, " ").replace(/\|/g, "\\|").trim()));
      const width = Math.max(0, ...rows.map((r) => r.length));
      if (width) {
        const pad = (r: string[]) => `| ${Array.from({ length: width }, (_x, j) => r[j] ?? "").join(" | ")} |`;
        const [head, ...rest] = rows as [string[], ...string[][]];
        s += `\n\n${[pad(head), pad(Array(width).fill("---")), ...rest.map(pad)].join("\n")}\n\n`;
      }
    } else if (t === "input") s += k.attrs.type === "checkbox" ? (k.attrs.checked !== undefined ? "☑ " : "☐ ") : "";
    else s += inner();
  }
  return s;
}

export function htmlToMarkdown(html: string): string {
  return mdOf(parseHtml(html).kids).replace(/\n[ \t]+(?=\n)/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function stripHtml(html: string, keepBreaks = true): string {
  let s = html.replace(/<!--[\s\S]*?-->/g, "").replace(DROP, "");
  if (keepBreaks) s = s.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h[1-6]|tr|blockquote|pre|section|article|ul|ol|table)\s*>/gi, "\n");
  s = decodeEntities(s.replace(/<\/?[a-zA-Z!][^>]*>/g, keepBreaks ? "" : " "));
  return keepBreaks ? s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() : s.replace(/\s+/g, " ").trim();
}
