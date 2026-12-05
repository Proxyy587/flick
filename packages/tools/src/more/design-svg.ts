import { ToolError } from "@gizmobit/core";

/** Tiny SVG tokenizer, sanitizer, optimizer and inspector. String-based, so it runs anywhere. */
export type Tok =
  | { t: "comment" | "pi" | "doctype" | "cdata" | "text"; raw: string }
  | { t: "open"; name: string; attrs: [string, string][] }
  | { t: "self"; name: string; attrs: [string, string][] }
  | { t: "close"; name: string };

const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^>[]|\[[\s\S]*?\])*>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^\s=>/"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>|[^<]+|</gi;
const ATTR = /([^\s=>/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  for (const m of src.matchAll(TOKEN)) {
    const s = m[0];
    if (s.startsWith("<!--")) out.push({ t: "comment", raw: s });
    else if (s.startsWith("<![CDATA[")) out.push({ t: "cdata", raw: s });
    else if (s.startsWith("<?")) out.push({ t: "pi", raw: s });
    else if (/^<!doctype/i.test(s)) out.push({ t: "doctype", raw: s });
    else if (m[2] !== undefined) {
      if (m[1]) out.push({ t: "close", name: m[2] });
      else {
        const attrs: [string, string][] = [];
        for (const a of (m[3] ?? "").matchAll(ATTR)) attrs.push([a[1]!, a[2] ?? a[3] ?? a[4] ?? ""]);
        out.push(m[4] ? { t: "self", name: m[2], attrs } : { t: "open", name: m[2], attrs });
      }
    } else if (s === "<") out.push({ t: "text", raw: "&lt;" });
    else out.push({ t: "text", raw: s });
  }
  return out;
}

const escAttr = (v: string) => v.replace(/"/g, "&quot;");
const serAttrs = (a: [string, string][]) => a.map(([k, v]) => ` ${k}="${escAttr(v)}"`).join("");
function ser(toks: Tok[]): string {
  return toks.map((k) => (k.t === "open" || k.t === "self" ? `<${k.name}${serAttrs(k.attrs)}${k.t === "self" ? "/" : ""}>` : k.t === "close" ? `</${k.name}>` : k.raw)).join("");
}

/** Decode entities and drop whitespace/control characters so "java&#9;script:" is caught. */
function normalizeForCheck(v: string): string {
  return v
    .replace(/&#x([0-9a-f]+);?/gi, (_, h: string) => String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff)))
    .replace(/&#(\d+);?/g, (_, d: string) => String.fromCodePoint(Math.min(Number(d), 0x10ffff)))
    .replace(/&colon;/gi, ":").replace(/&(tab|newline);/gi, "")
    .replace(/[\u0000- \u007f-\u009f]/g, "").toLowerCase();
}
const SAFE_DATA = /^data:image\/(png|jpe?g|gif|webp);base64,/;
const DANGEROUS = new Set(["script", "foreignobject", "iframe", "object", "embed", "applet", "audio", "video", "canvas", "link", "meta", "base", "handler", "listener"]);
const ANIM = new Set(["animate", "set", "animatetransform", "animatemotion"]);

function cleanCss(css: string, removed: string[]): string {
  let out = css.replace(/@import[^;]*;?/gi, () => { removed.push("CSS @import"); return ""; });
  out = out.replace(/url\(\s*(['"]?)(?!#|data:image\/(?:png|jpe?g|gif|webp);base64,)[^)]*\)/gi, () => { removed.push("external CSS url()"); return "none"; });
  out = out.replace(/expression\s*\(|javascript:|-moz-binding|behavior\s*:/gi, () => { removed.push("script-like CSS"); return "blocked"; });
  return out;
}

export interface SanitizeResult { svg: string; removed: string[]; ok: boolean }

export function sanitizeSvg(src: string): SanitizeResult {
  const toks = tokenize(src);
  if (!toks.some((k) => (k.t === "open" || k.t === "self") && k.name.toLowerCase() === "svg")) throw new ToolError("That does not look like an SVG. It needs an <svg> element.");
  const removed: string[] = [];
  const out: Tok[] = [];
  let skip: string | null = null, depth = 0, inStyle = 0;
  for (const k of toks) {
    if (skip) {
      if ((k.t === "open") && k.name.toLowerCase() === skip) depth++;
      else if (k.t === "close" && k.name.toLowerCase() === skip && --depth === 0) skip = null;
      continue;
    }
    if (k.t === "comment") continue;
    if (k.t === "pi") { removed.push("processing instruction"); continue; }
    if (k.t === "doctype") { removed.push("DOCTYPE/entity declaration"); continue; }
    if (k.t === "open" || k.t === "self") {
      const ln = k.name.toLowerCase().replace(/^svg:/, "");
      const badAnim = ANIM.has(ln) && k.attrs.some(([n, v]) => n.toLowerCase() === "attributename" && /^(xlink:)?href$|^on/i.test(v.trim()));
      if (DANGEROUS.has(ln) || badAnim) {
        removed.push(`<${k.name}> element`);
        if (k.t === "open") { skip = k.name.toLowerCase(); depth = 1; }
        continue;
      }
      const attrs: [string, string][] = [];
      for (const [n, v] of k.attrs) {
        const ln2 = n.toLowerCase(), nv = normalizeForCheck(v);
        if (ln2.startsWith("on")) { removed.push(`${n} handler`); continue; }
        if (ln2 === "href" || ln2 === "xlink:href") {
          if (!(v.trim().startsWith("#") || SAFE_DATA.test(nv))) { removed.push(`external ${n}`); continue; }
        } else if (/javascript:|vbscript:|data:text\/html/.test(nv)) { removed.push(`script URL in ${n}`); continue; }
        if (ln2 === "style") attrs.push([n, cleanCss(v, removed)]);
        else attrs.push([n, v]);
      }
      if (ln === "style" && k.t === "open") inStyle++;
      out.push({ ...k, attrs });
      continue;
    }
    if (k.t === "close") { if (k.name.toLowerCase() === "style") inStyle = Math.max(0, inStyle - 1); out.push(k); continue; }
    if ((k.t === "text" || k.t === "cdata") && inStyle) { out.push({ t: k.t, raw: cleanCss(k.raw, removed) }); continue; }
    out.push(k);
  }
  const uniq = [...new Set(removed)];
  return { svg: ser(out).trim(), removed: uniq, ok: uniq.length === 0 };
}

export interface SvgFacts {
  bytes: number; width: string; height: string; viewBox: string; xmlns: boolean;
  pixelSize: string; counts: Record<string, number>; total: number; ids: number; refs: string[];
}
export function inspectSvg(src: string): SvgFacts {
  const toks = tokenize(src);
  const counts: Record<string, number> = {};
  let root: [string, string][] | null = null, total = 0, ids = 0;
  const refs = new Set<string>();
  for (const k of toks) {
    if (k.t !== "open" && k.t !== "self") continue;
    const n = k.name.replace(/^svg:/, "");
    counts[n] = (counts[n] ?? 0) + 1; total++;
    if (!root && n.toLowerCase() === "svg") root = k.attrs;
    for (const [an, av] of k.attrs) {
      if (an === "id") ids++;
      if ((an === "href" || an === "xlink:href") && /^(https?:)?\/\//i.test(av.trim())) refs.add(av.trim());
    }
  }
  if (!root) throw new ToolError("That does not look like an SVG. It needs an <svg> element.");
  const get = (n: string) => root!.find(([k]) => k.toLowerCase() === n.toLowerCase())?.[1] ?? "";
  const vb = get("viewBox").trim().split(/[\s,]+/).map(Number);
  const dim = (v: string, i: number) => { const m = v.trim().match(/^([\d.]+)(px)?$/); return m ? Number(m[1]) : vb.length === 4 && Number.isFinite(vb[i]) ? vb[i]! : NaN; };
  const w = dim(get("width"), 2), h = dim(get("height"), 3);
  return {
    bytes: new TextEncoder().encode(src).length, width: get("width"), height: get("height"), viewBox: get("viewBox"),
    xmlns: get("xmlns") === "http://www.w3.org/2000/svg",
    pixelSize: Number.isFinite(w) && Number.isFinite(h) ? `${w} x ${h}` : "unknown", counts, total, ids, refs: [...refs],
  };
}

export function roundPathNumbers(s: string, p: number): string {
  return s
    .replace(/-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi, (m) => {
      let t = String(Number(Number(m).toFixed(p)));
      if (t.startsWith("0.")) t = t.slice(1); else if (t.startsWith("-0.")) t = "-" + t.slice(2);
      return t;
    })
    .replace(/\s+/g, " ").replace(/\s*([A-Za-z])\s*/g, "$1").replace(/(\d)\s+-/g, "$1-").trim();
}

const EDITOR_NS = /^xmlns:(inkscape|sodipodi|dc|cc|rdf|ai|i|x|xlink-unused|sketch|serif|illustrator|adobe)$/i;
export function optimizeSvg(src: string, opts: { precision: number; keepTitle: boolean; removeIds: boolean }): string {
  const toks = tokenize(src);
  if (!toks.some((k) => k.t === "open" && k.name.toLowerCase() === "svg") && !toks.some((k) => k.t === "self" && k.name.toLowerCase() === "svg")) throw new ToolError("That does not look like an SVG. It needs an <svg> element.");
  const used = new Set<string>();
  const scan = (v: string) => { for (const m of v.matchAll(/url\(\s*['"]?#([^)'"\s]+)/g)) used.add(m[1]!); };
  for (const k of toks) {
    if (k.t === "open" || k.t === "self") for (const [n, v] of k.attrs) { if ((n === "href" || n === "xlink:href") && v.startsWith("#")) used.add(v.slice(1)); else scan(v); if (/^(begin|end)$/.test(n)) for (const m of v.matchAll(/([\w-]+)\./g)) used.add(m[1]!); }
    else if (k.t === "text" || k.t === "cdata") scan(k.raw);
  }
  const out: Tok[] = [];
  const stack: string[] = [];
  let skip: string | null = null, depth = 0, lastOpen = -1;
  const inText = () => stack.some((n) => /^(text|tspan|textPath)$/.test(n));
  for (const k of toks) {
    if (skip) {
      if (k.t === "open" && k.name === skip) depth++;
      else if (k.t === "close" && k.name === skip && --depth === 0) skip = null;
      continue;
    }
    if (k.t === "comment" || k.t === "pi" || k.t === "doctype") continue;
    if (k.t === "open" || k.t === "self") {
      const drop = /^(metadata|sodipodi:namedview|inkscape:[\w-]+|rdf:rdf)$/i.test(k.name) || (!opts.keepTitle && /^(title|desc)$/i.test(k.name));
      if (drop) { if (k.t === "open") { skip = k.name; depth = 1; } continue; }
      const attrs: [string, string][] = [];
      for (const [n, v0] of k.attrs) {
        if (/^(inkscape|sodipodi|serif|sketch|i|ai|data-name):?/i.test(n) && (n.includes(":") || n === "data-name")) continue;
        if (EDITOR_NS.test(n) || n === "enable-background" || n === "xml:space" || n === "version" || n === "baseProfile") continue;
        if (n === "id" && opts.removeIds && !used.has(v0)) continue;
        let v = v0;
        if (n === "d" || n === "points") v = roundPathNumbers(v, opts.precision);
        else if (n === "style") v = v.replace(/\s*([:;])\s*/g, "$1").replace(/;$/, "").trim();
        else if (n === "class" || n === "viewBox") v = v.trim().replace(/\s+/g, " ");
        attrs.push([n, v]);
      }
      if (k.t === "open") { stack.push(k.name); lastOpen = out.length; }
      else lastOpen = -1;
      out.push({ ...k, attrs });
      continue;
    }
    if (k.t === "close") {
      stack.pop();
      const prev = out[lastOpen];
      if (lastOpen === out.length - 1 && prev && prev.t === "open" && prev.name === k.name) out[lastOpen] = { t: "self", name: prev.name, attrs: prev.attrs };
      else out.push(k);
      lastOpen = -1;
      continue;
    }
    if (k.t === "text") {
      const inCss = stack.includes("style");
      let r = k.raw;
      if (inCss) r = r.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([{}:;,])\s*/g, "$1").trim();
      else if (inText()) r = r.replace(/\s+/g, " ");
      else r = r.trim();
      if (r) { out.push({ t: "text", raw: r }); lastOpen = -1; }
      continue;
    }
    out.push(k); lastOpen = -1;
  }
  return ser(out).trim();
}
