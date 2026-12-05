/** Parsers that turn Markdown, HTML, DOCX and PPTX text into layout blocks. All regex based, no DOM. */
import { unzipSync, strFromU8 } from "fflate";
import { ToolError } from "@gizmobit/core";
import type { Block, Run, Style } from "./pdf-b-layout";

const H_SCALE = [2, 1.6, 1.3, 1.15, 1.05, 1];

export function headingBlock(level: number, runs: Run[], base: number): Block {
  const l = Math.min(6, Math.max(1, level));
  return { runs: runs.map((r) => ({ ...r, bold: true })), size: base * H_SCALE[l - 1]!, before: base * (l <= 2 ? 1.1 : 0.7), after: base * 0.35, keepWithNext: true };
}

/* ---------------- Markdown ---------------- */

const INLINE = /(\*\*\*|___)(?=\S)([\s\S]+?)(?<=\S)\1|(\*\*|__)(?=\S)([\s\S]+?)(?<=\S)\3|\*(?=\S)([^*]+?)(?<=\S)\*|(?<![\w])_(?=\S)([^_]+?)(?<=\S)_(?![\w])|`([^`]+)`|!\[([^\]]*)\]\([^)]*\)|\[([^\]]+)\]\(([^)\s]*)[^)]*\)/g;

export function inlineRuns(src: string, base: Style = {}): Run[] {
  const out: Run[] = [];
  let last = 0;
  const push = (text: string, extra: Style = {}) => { if (text) out.push({ ...base, ...extra, text }); };
  for (const m of src.matchAll(INLINE)) {
    push(src.slice(last, m.index));
    last = m.index! + m[0].length;
    if (m[2] !== undefined) out.push(...inlineRuns(m[2], { ...base, bold: true, italic: true }));
    else if (m[4] !== undefined) out.push(...inlineRuns(m[4], { ...base, bold: true }));
    else if (m[5] !== undefined) out.push(...inlineRuns(m[5], { ...base, italic: true }));
    else if (m[6] !== undefined) out.push(...inlineRuns(m[6], { ...base, italic: true }));
    else if (m[7] !== undefined) push(m[7], { mono: true });
    else if (m[8] !== undefined) push(`[image: ${m[8] || "picture"}]`, { italic: true });
    else if (m[9] !== undefined) { out.push(...inlineRuns(m[9], base)); if (m[10] && !/^#/.test(m[10]) && m[10] !== m[9]) push(` (${m[10]})`); }
  }
  push(src.slice(last));
  return out;
}

export function markdownToBlocks(md: string, base = 11): Block[] {
  const lines = md.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ runs: inlineRuns(para.join(" ")), size: base, after: base * 0.6 });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i]!;
    const fence = ln.match(/^\s*(```+|~~~+)/);
    if (fence) {
      flush();
      const close = fence[1]!;
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i]!.trimStart().startsWith(close); i++) code.push(lines[i]!);
      code.forEach((c, k) => blocks.push({ runs: [{ text: c, mono: true }], size: base * 0.88, pre: true, shade: true, before: k === 0 ? base * 0.3 : 0, after: k === code.length - 1 ? base * 0.7 : 0 }));
      continue;
    }
    if (!ln.trim()) { flush(); continue; }
    const h = ln.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) { flush(); blocks.push(headingBlock(h[1]!.length, inlineRuns(h[2]!), base)); continue; }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(ln)) { flush(); blocks.push({ runs: [], size: base, rule: true, before: base * 0.4, after: base * 0.4 }); continue; }
    const bq = ln.match(/^\s*>\s?(.*)$/);
    if (bq) { flush(); blocks.push({ runs: inlineRuns(bq[1]!, { italic: true }), size: base, indent: 16, quote: true, after: base * 0.3 }); continue; }
    const li = ln.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (li) {
      flush();
      const depth = Math.floor(li[1]!.length / 2), ordered = /\d/.test(li[2]!);
      blocks.push({ runs: inlineRuns(li[3]!), size: base, indent: 18 + depth * 16, bullet: ordered ? li[2]! : depth % 2 ? "-" : "•", after: base * 0.25 });
      continue;
    }
    // continuation line of a list item
    const prev = blocks.at(-1);
    if (!para.length && prev?.bullet && /^\s{2,}\S/.test(ln)) { prev.runs.push(...inlineRuns(" " + ln.trim())); continue; }
    para.push(ln.trim());
  }
  flush();
  return blocks;
}

/* ---------------- XML helpers ---------------- */

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", mdash: "—", ndash: "–", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", euro: "€", trade: "™", laquo: "«", raquo: "»", middot: "·" };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const cp = e[1]!.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/* ---------------- HTML ---------------- */

const BLOCK_TAGS = new Set(["p", "div", "section", "article", "header", "footer", "main", "aside", "nav", "figure", "figcaption", "table", "tr", "ul", "ol", "form", "fieldset", "dl", "dt", "dd", "details", "summary", "address"]);

export function htmlToBlocks(html: string, base = 11): Block[] {
  const src = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|head|template|svg|noscript|iframe|object)\b[\s\S]*?<\/\1\s*>/gi, "");
  const blocks: Block[] = [];
  let runs: Run[] = [];
  let bold = 0, italic = 0, mono = 0, pre = 0, quote = 0, head = 0, href = "";
  const lists: { ordered: boolean; n: number }[] = [];
  let pendingBullet: string | undefined;
  let cur: { kind: "p" | "h" | "li" | "pre"; level: number } = { kind: "p", level: 0 };
  const flush = () => {
    const rs = runs;
    runs = [];
    if (cur.kind === "pre") {
      const text = rs.map((r) => r.text).join("").replace(/\n+$/, "");
      text.split("\n").forEach((t, k, a) => blocks.push({ runs: [{ text: t, mono: true }], size: base * 0.88, pre: true, shade: true, before: k === 0 ? base * 0.3 : 0, after: k === a.length - 1 ? base * 0.7 : 0 }));
    } else {
      while (rs.length && !rs[0]!.text.trim()) rs.shift();
      while (rs.length && !rs.at(-1)!.text.trim()) rs.pop();
      if (rs.length) {
        rs[0] = { ...rs[0]!, text: rs[0]!.text.trimStart() };
        rs[rs.length - 1] = { ...rs.at(-1)!, text: rs.at(-1)!.text.trimEnd() };
        if (cur.kind === "h") blocks.push(headingBlock(cur.level, rs, base));
        else if (cur.kind === "li") blocks.push({ runs: rs, size: base, indent: 18 + Math.max(0, lists.length - 1) * 16, bullet: pendingBullet ?? "•", after: base * 0.25 });
        else blocks.push({ runs: rs, size: base, indent: quote ? 16 : 0, quote: quote > 0, after: base * 0.6 });
      }
    }
    pendingBullet = undefined;
    cur = { kind: "p", level: 0 };
  };
  const addText = (t: string) => {
    if (!t) return;
    const r: Run = { text: t };
    if (bold || head) r.bold = true;
    if (italic) r.italic = true;
    if (mono) r.mono = true;
    runs.push(r);
  };
  for (const m of src.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)|(<)/g)) {
    if (m[4] !== undefined || m[5] !== undefined) {
      const t = decodeEntities(m[4] ?? "<");
      addText(pre ? t : t.replace(/\s+/g, " "));
      continue;
    }
    const close = m[1] === "/", tag = m[2]!.toLowerCase(), attrs = m[3] ?? "";
    if (/^h[1-6]$/.test(tag)) {
      flush();
      if (!close) { cur = { kind: "h", level: Number(tag[1]) }; head++; } else head = Math.max(0, head - 1);
    } else if (tag === "b" || tag === "strong") bold = Math.max(0, bold + (close ? -1 : 1));
    else if (tag === "i" || tag === "em" || tag === "cite") italic = Math.max(0, italic + (close ? -1 : 1));
    else if (tag === "code" || tag === "kbd" || tag === "tt" || tag === "samp") mono = Math.max(0, mono + (close ? -1 : 1));
    else if (tag === "pre") { flush(); if (!close) { pre++; cur = { kind: "pre", level: 0 }; } else pre = Math.max(0, pre - 1); }
    else if (tag === "br") { if (pre) addText("\n"); else { flush(); } }
    else if (tag === "hr") { flush(); blocks.push({ runs: [], size: base, rule: true, before: base * 0.4, after: base * 0.4 }); }
    else if (tag === "blockquote") { flush(); quote = Math.max(0, quote + (close ? -1 : 1)); }
    else if (tag === "ul" || tag === "ol") { flush(); if (close) lists.pop(); else lists.push({ ordered: tag === "ol", n: 0 }); }
    else if (tag === "li") {
      flush();
      if (!close) { const l = lists.at(-1); if (l) l.n++; pendingBullet = l?.ordered ? `${l.n}.` : "•"; cur = { kind: "li", level: 0 }; }
    }
    else if (tag === "td" || tag === "th") { if (!close && runs.length) addText(" | "); }
    else if (tag === "a") { if (close && href && runs.length && !/^(#|javascript:)/i.test(href)) { addText(` (${href})`); } href = close ? "" : (attrs.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)?.slice(1).find(Boolean) ?? ""); href = decodeEntities(href); }
    else if (tag === "img") { const alt = attrs.match(/alt\s*=\s*(?:"([^"]*)"|'([^']*)')/i); addText(`[image${alt?.[1] || alt?.[2] ? ": " + decodeEntities(alt[1] || alt[2] || "") : ""}]`); }
    else if (BLOCK_TAGS.has(tag)) flush();
  }
  flush();
  return blocks;
}

/* ---------------- DOCX ---------------- */

function zipText(bytes: Uint8Array, names: (n: string) => boolean, what: string): Record<string, string> {
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes, { filter: (f) => names(f.name) && f.originalSize < 80_000_000 }); }
  catch { throw new ToolError(`That file is not a valid ${what} document. It may be damaged or in an older format.`); }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(files)) out[k] = strFromU8(v);
  return out;
}
const attr = (s: string, name: string) => s.match(new RegExp(`${name}="([^"]*)"`))?.[1];

export function docxToBlocks(bytes: Uint8Array, base = 11): Block[] {
  const z = zipText(bytes, (n) => n === "word/document.xml" || n === "word/numbering.xml", "Word (.docx)");
  const body = z["word/document.xml"];
  if (!body) throw new ToolError("That file is not a Word (.docx) document. The older .doc format is not supported.");
  // numbering: numId -> abstract -> level formats
  const fmt = new Map<string, string>();
  const numbering = z["word/numbering.xml"] ?? "";
  const abstracts = new Map<string, Map<string, string>>();
  for (const a of numbering.matchAll(/<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g)) {
    const lv = new Map<string, string>();
    for (const l of a[2]!.matchAll(/<w:lvl\b[^>]*w:ilvl="(\d+)"[^>]*>([\s\S]*?)<\/w:lvl>/g)) lv.set(l[1]!, attr(l[2]!.match(/<w:numFmt\b[^>]*>/)?.[0] ?? "", "w:val") ?? "bullet");
    abstracts.set(a[1]!, lv);
  }
  for (const n of numbering.matchAll(/<w:num\b[^>]*w:numId="(\d+)"[^>]*>([\s\S]*?)<\/w:num>/g)) {
    const abs = attr(n[2]!.match(/<w:abstractNumId\b[^>]*>/)?.[0] ?? "", "w:val");
    for (const [lvl, f] of abstracts.get(abs ?? "") ?? []) fmt.set(`${n[1]}:${lvl}`, f);
  }
  const counters = new Map<string, number>();
  const flagOn = (rpr: string, tag: string) => {
    const m = rpr.match(new RegExp(`<w:${tag}(?:\\s[^>]*)?/?>`));
    if (!m) return false;
    const v = attr(m[0], "w:val");
    return !(v === "0" || v === "false" || v === "off");
  };
  const paraRuns = (p: string): Run[] => {
    const rs: Run[] = [];
    for (const r of p.matchAll(/<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g)) {
      const rpr = r[1]!.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/)?.[1] ?? "";
      let text = "";
      for (const t of r[1]!.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\b[^>]*\/>|<w:noBreakHyphen\s*\/>/g)) text += t[1] !== undefined ? decodeEntities(t[1]) : t[0].startsWith("<w:tab") ? "    " : t[0].startsWith("<w:noBreak") ? "-" : " ";
      if (text) rs.push({ text, bold: flagOn(rpr, "b") || undefined, italic: flagOn(rpr, "i") || undefined, mono: /w:ascii="(Courier|Consolas|Menlo|Monaco)/i.test(rpr) || undefined });
    }
    return rs;
  };
  const blocks: Block[] = [];
  for (const m of body.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p(?:\s[^>]*)?(?<!\/)>[\s\S]*?<\/w:p>/g)) {
    const chunk = m[0];
    if (chunk.startsWith("<w:tbl>")) {
      for (const row of chunk.matchAll(/<w:tr(?:\s[^>]*)?>([\s\S]*?)<\/w:tr>/g)) {
        const cells = [...row[1]!.matchAll(/<w:tc>([\s\S]*?)<\/w:tc>/g)].map((c) => [...c[1]!.matchAll(/<w:p(?:\s[^>]*)?(?<!\/)>[\s\S]*?<\/w:p>/g)].map((p) => paraRuns(p[0]).map((r) => r.text).join("")).join(" ").trim());
        if (cells.some(Boolean)) blocks.push({ runs: [{ text: cells.join("  |  ") }], size: base, after: base * 0.3, pre: false });
      }
      blocks.push({ runs: [], size: base * 0.4, pre: true });
      continue;
    }
    const ppr = chunk.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/)?.[1] ?? "";
    const style = attr(ppr.match(/<w:pStyle\b[^>]*>/)?.[0] ?? "", "w:val") ?? "";
    const runs = paraRuns(chunk);
    const empty = !runs.some((r) => r.text.trim());
    const hm = style.match(/^Heading\s*(\d)$/i);
    if (empty) { if (blocks.length && !blocks.at(-1)!.pre) blocks.push({ runs: [], size: base * 0.6, pre: true }); continue; }
    if (hm) { blocks.push(headingBlock(Number(hm[1]), runs, base)); continue; }
    if (/^Title$/i.test(style)) { blocks.push({ ...headingBlock(1, runs, base), size: base * 2.2 }); continue; }
    if (/^Subtitle$/i.test(style)) { blocks.push({ runs: runs.map((r) => ({ ...r, italic: true })), size: base * 1.3, after: base * 0.6 }); continue; }
    const numPr = ppr.match(/<w:numPr>([\s\S]*?)<\/w:numPr>/)?.[1];
    if (numPr) {
      const lvl = attr(numPr.match(/<w:ilvl\b[^>]*>/)?.[0] ?? "", "w:val") ?? "0", id = attr(numPr.match(/<w:numId\b[^>]*>/)?.[0] ?? "", "w:val") ?? "0";
      const f = fmt.get(`${id}:${lvl}`) ?? "bullet", key = `${id}:${lvl}`;
      let bullet = Number(lvl) % 2 ? "-" : "•";
      if (f !== "bullet" && f !== "none") { const n = (counters.get(key) ?? 0) + 1; counters.set(key, n); bullet = f === "lowerLetter" ? `${String.fromCharCode(96 + ((n - 1) % 26) + 1)}.` : f === "upperLetter" ? `${String.fromCharCode(64 + ((n - 1) % 26) + 1)}.` : `${n}.`; }
      blocks.push({ runs, size: base, indent: 18 + Number(lvl) * 16, bullet, after: base * 0.25 });
      continue;
    }
    blocks.push({ runs, size: base, after: base * 0.6 });
  }
  while (blocks.length && blocks.at(-1)!.pre && !blocks.at(-1)!.runs.length) blocks.pop();
  if (!blocks.some((b) => b.runs.some((r) => r.text.trim()))) throw new ToolError("No text was found in this document. It may contain only pictures.");
  return blocks;
}

/* ---------------- PPTX ---------------- */

export interface SlideParagraph { text: string; bullet: boolean; bold: boolean }
export interface SlideShape { title: boolean; paragraphs: SlideParagraph[] }
export interface Slide { shapes: SlideShape[] }

export function parseSlideXml(xml: string): Slide {
  const shapes: SlideShape[] = [];
  const paras = (x: string): SlideParagraph[] => {
    const out: SlideParagraph[] = [];
    for (const p of x.matchAll(/<a:p(?:\s[^>]*)?(?<!\/)>([\s\S]*?)<\/a:p>/g)) {
      let text = "", bold = false;
      for (const t of p[1]!.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/>|<a:rPr\b([^>]*)>/g)) {
        if (t[2] !== undefined) { if (/\bb="1"/.test(t[2])) bold = true; }
        else text += t[1] !== undefined ? decodeEntities(t[1]) : " ";
      }
      const ppr = p[1]!.match(/<a:pPr\b[\s\S]*?(?:\/>|<\/a:pPr>)/)?.[0] ?? "";
      if (text.trim()) out.push({ text: text.trim(), bullet: /<a:buChar\b|<a:buAutoNum\b/.test(ppr), bold });
    }
    return out;
  };
  for (const m of xml.matchAll(/<p:sp\b(?:\s[^>]*)?>[\s\S]*?<\/p:sp>|<a:tbl>[\s\S]*?<\/a:tbl>/g)) {
    const s = m[0];
    if (s.startsWith("<a:tbl>")) {
      const rows = [...s.matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g)].map((r) => [...r[1]!.matchAll(/<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/g)].map((c) => paras(c[1]!).map((p) => p.text).join(" ")).join("  |  ")).filter((r) => r.replace(/[|\s]/g, ""));
      if (rows.length) shapes.push({ title: false, paragraphs: rows.map((text) => ({ text, bullet: false, bold: false })) });
      continue;
    }
    const ph = attr(s.match(/<p:ph\b[^>]*>/)?.[0] ?? "", "type");
    if (ph && ["sldNum", "ftr", "dt", "hdr"].includes(ph)) continue;
    const ps = paras(s);
    if (ps.length) shapes.push({ title: ph === "title" || ph === "ctrTitle", paragraphs: ps });
  }
  return { shapes };
}

export interface Deck { slides: Slide[]; width: number; height: number }

export function readPptx(bytes: Uint8Array): Deck {
  const z = zipText(bytes, (n) => /^ppt\/(slides\/slide\d+\.xml|presentation\.xml|_rels\/presentation\.xml\.rels)$/.test(n), "PowerPoint (.pptx)");
  const names = Object.keys(z).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  if (!names.length) throw new ToolError("That file is not a PowerPoint (.pptx) presentation. The older .ppt format is not supported.");
  let ordered = names.sort((a, b) => Number(a.match(/(\d+)\.xml$/)![1]) - Number(b.match(/(\d+)\.xml$/)![1]));
  // follow the real slide order from presentation.xml when we can
  const pres = z["ppt/presentation.xml"], rels = z["ppt/_rels/presentation.xml.rels"];
  if (pres && rels) {
    const target = new Map<string, string>();
    for (const r of rels.matchAll(/<Relationship\b[^>]*>/g)) { const id = attr(r[0], "Id"), t = attr(r[0], "Target"); if (id && t) target.set(id, "ppt/" + t.replace(/^\/?(ppt\/)?/, "")); }
    const seq = [...pres.matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"/g)].map((m) => target.get(m[1]!)).filter((n): n is string => !!n && n in z);
    if (seq.length) ordered = seq;
  }
  const sz = pres?.match(/<p:sldSz\b[^>]*>/)?.[0] ?? "";
  const cx = Number(attr(sz, "cx")) / 12700, cy = Number(attr(sz, "cy")) / 12700;
  const clamp = (v: number, d: number) => (v >= 144 && v <= 3000 ? v : d);
  return { slides: ordered.map((n) => parseSlideXml(z[n]!)), width: clamp(cx, 720), height: clamp(cy, 540) };
}
