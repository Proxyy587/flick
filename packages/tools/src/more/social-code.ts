import { ToolError } from "@gizmobit/core";

export type Kind = "plain" | "keyword" | "string" | "comment" | "number" | "fn" | "type" | "prop" | "tag" | "attr" | "punct";
export interface Token { text: string; kind: Kind }
export const LANGS = ["auto", "js", "ts", "python", "json", "css", "html", "shell"] as const;
export type Lang = (typeof LANGS)[number];

type Rule = [Kind | ((m: string, rest: string) => Kind), RegExp];
const words = (s: string) => new Set(s.split(" "));
const JS_KW = words("break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof interface let new null of return super switch this throw true try type typeof undefined var void while with yield async await static get set readonly implements private public protected abstract declare namespace as from keyof satisfies");
const PY_KW = words("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case self print");
const SH_KW = words("if then else elif fi for while until do done case esac in function select time echo cd export source alias unset local return exit set read test sudo");
const JSON_KW = words("true false null");

const ident = (kw: Set<string>): Rule => [(m, rest) => kw.has(m) ? "keyword" : /^\s*\(/.test(rest) ? "fn" : /^[A-Z]/.test(m) ? "type" : "plain", /[A-Za-z_$][\w$]*/y];
const q = (c: string) => new RegExp(`${c}(?:\\\\[\\s\\S]|[^${c}\\\\\\n])*${c}?`, "y");

const RULES: Record<Exclude<Lang, "auto" | "ts">, Rule[]> = {
  js: [
    ["comment", /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/y],
    ["string", q('"')], ["string", q("'")], ["string", /`(?:\\[\s\S]|[^`\\])*`?/y],
    ["number", /0[xX][\da-fA-F_]+n?|\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?n?|\.\d+/y],
    ident(JS_KW), ["punct", /[{}()[\];,.<>=+\-*/%!&|^~?:@]+/y],
  ],
  python: [
    ["comment", /#[^\n]*/y],
    ["string", /(?:[rRbBfFuU]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$))/y],
    ["string", /(?:[rRbBfFuU]{1,2})?"(?:\\.|[^"\\\n])*"?/y], ["string", /(?:[rRbBfFuU]{1,2})?'(?:\\.|[^'\\\n])*'?/y],
    ["number", /\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?|\.\d+/y],
    ["keyword", /@[A-Za-z_][\w.]*/y],
    ident(PY_KW), ["punct", /[{}()[\];,.<>=+\-*/%!&|^~:]+/y],
  ],
  json: [
    ["prop", /"(?:\\.|[^"\\\n])*"(?=\s*:)/y], ["string", q('"')],
    ["number", /-?\d+\.?\d*(?:[eE][+-]?\d+)?/y],
    [(m) => JSON_KW.has(m) ? "keyword" : "plain", /[A-Za-z_]+/y], ["punct", /[{}[\],:]+/y],
  ],
  css: [
    ["comment", /\/\*[\s\S]*?(?:\*\/|$)/y], ["string", q('"')], ["string", q("'")],
    ["keyword", /@[\w-]+|!important/y],
    ["number", /#[\da-fA-F]{3,8}\b|-?(?:\d+\.?\d*|\.\d+)(?:px|em|rem|%|vh|vw|vmin|vmax|ch|s|ms|deg|fr|pt)?/y],
    ["prop", /-{0,2}[A-Za-z][\w-]*(?=\s*:\s*[^;{}]*[;}])/y],
    ["type", /[.#][A-Za-z_][\w-]*/y], ["plain", /[A-Za-z_][\w-]*/y], ["punct", /[{}()[\];,:>+~*=]+/y],
  ],
  html: [
    ["comment", /<!--[\s\S]*?(?:-->|$)/y], ["keyword", /<!DOCTYPE[^>]*>?/iy],
    ["tag", /<\/?[A-Za-z][\w:-]*/y], ["tag", /\/?>/y],
    ["string", q('"')], ["string", q("'")],
    ["attr", /[A-Za-z_:@][\w:.-]*(?=\s*=)/y], ["punct", /=/y], ["plain", /[^<>"'=\s]+|\s+/y],
  ],
  shell: [
    ["comment", /(?<![^\s])#[^\n]*/y], ["string", q('"')], ["string", q("'")],
    ["type", /\$\{[^}\n]*\}?|\$[A-Za-z_]\w*|\$[\d@#?!*$-]/y],
    ["attr", /(?<![^\s])--?[A-Za-z][\w-]*/y],
    ["number", /\b\d+\b/y],
    [(m) => SH_KW.has(m) ? "keyword" : "plain", /[A-Za-z_][\w.-]*/y], ["punct", /[|&;<>(){}[\]=\\]+/y],
  ],
};

export function detectLang(code: string): Exclude<Lang, "auto" | "ts"> {
  const t = code.trim();
  if (/^[[{]/.test(t)) { try { JSON.parse(t); return "json"; } catch { /* fall through */ } }
  if (/^<(!doctype|html|head|body|div|span|p|a|ul|section|main|script|style|\w+[^>]*>)/i.test(t) && /<\/?\w+/.test(t)) return "html";
  if (/^#!.*\b(ba|z)?sh\b/.test(t) || /^\s*(\$ |sudo |npm |pnpm |yarn |git |cd |ls |curl |brew |apt |echo |export |docker )/m.test(t)) return "shell";
  if (/^\s*(def |class \w+.*:|from \w+ import |import \w+$|elif |print\()/m.test(t) && !/[;{]\s*$/m.test(t)) return "python";
  if (/^\s*[^\s{}][^{}]*\{[^{}]*:[^{}]*;?[^{}]*\}/m.test(t) && !/\b(function|const|let|var|=>)\b/.test(t)) return "css";
  return "js";
}

export function tokenize(code: string, lang: Lang): Token[][] {
  const l = lang === "auto" ? detectLang(code) : lang === "ts" ? "js" : lang;
  const rules = RULES[l];
  const src = code.replace(/\r\n?/g, "\n").replace(/\t/g, "  ");
  const flat: Token[] = [];
  const push = (text: string, kind: Kind) => {
    const last = flat[flat.length - 1];
    if (last && last.kind === kind) last.text += text; else flat.push({ text, kind });
  };
  let pos = 0;
  while (pos < src.length) {
    let hit = false;
    for (const [k, re] of rules) {
      re.lastIndex = pos;
      const m = re.exec(src);
      if (m && m[0].length > 0) {
        const rest = src.slice(pos + m[0].length, pos + m[0].length + 40);
        push(m[0], typeof k === "function" ? k(m[0], rest) : k);
        pos += m[0].length; hit = true; break;
      }
    }
    if (!hit) { push(src[pos]!, "plain"); pos++; }
  }
  // split into lines (multi-line tokens such as block comments span lines)
  const lines: Token[][] = [[]];
  for (const t of flat) {
    t.text.split("\n").forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines[lines.length - 1]!.push({ text: part, kind: t.kind });
    });
  }
  return lines;
}

export interface Theme { bg: string; chrome: string; text: string; gutter: string; colors: Record<Kind, string> }
export const THEMES: Record<string, Theme> = {
  dark: { bg: "#1e1e2e", chrome: "#181825", text: "#cdd6f4", gutter: "#6c7086", colors: { plain: "#cdd6f4", keyword: "#cba6f7", string: "#a6e3a1", comment: "#6c7086", number: "#fab387", fn: "#89b4fa", type: "#f9e2af", prop: "#89dceb", tag: "#f38ba8", attr: "#fab387", punct: "#9399b2" } },
  light: { bg: "#fafafa", chrome: "#e8e8ec", text: "#24292f", gutter: "#9a9aa5", colors: { plain: "#24292f", keyword: "#8250df", string: "#0a7a3d", comment: "#6e7781", number: "#b35900", fn: "#0550ae", type: "#8a6100", prop: "#0b6a8a", tag: "#c2255c", attr: "#b35900", punct: "#57606a" } },
};

export const MAX_CODE_LINES = 300, MAX_CODE_COLS = 200;
export function checkCode(code: string) {
  const lines = code.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length > MAX_CODE_LINES) throw new ToolError(`That is ${lines.length} lines. Keep it under ${MAX_CODE_LINES} so the picture stays readable.`);
  if (lines.some((l) => l.length > MAX_CODE_COLS)) throw new ToolError(`A line is longer than ${MAX_CODE_COLS} characters. Shorten it or add line breaks.`);
}

export interface CodeImageOpts { lang: Lang; theme: string; fontSize: number; padding: number; lineNumbers: boolean; chrome: boolean; background: string }
export function renderCode(code: string, o: CodeImageOpts): OffscreenCanvas {
  checkCode(code);
  const theme = THEMES[o.theme] ?? THEMES.dark!;
  const lines = tokenize(code.replace(/\s+$/, ""), o.lang);
  const fs = o.fontSize, lh = Math.round(fs * 1.6), family = `ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
  const probe = new OffscreenCanvas(10, 10).getContext("2d")!;
  probe.font = `${fs}px ${family}`;
  const cw = probe.measureText("M").width;
  const cols = Math.max(20, ...lines.map((l) => l.reduce((n, t) => n + t.text.length, 0)));
  const gut = o.lineNumbers ? Math.ceil(String(lines.length).length * cw + cw * 2) : 0;
  const bar = o.chrome ? Math.round(fs * 2.6) : 0, inner = Math.round(fs * 1.4);
  const winW = Math.ceil(gut + cols * cw + inner * 2), winH = bar + lines.length * lh + inner * 2;
  const pad = o.padding, W = winW + pad * 2, H = winH + pad * 2;
  if (W * H > 60_000_000) throw new ToolError("The picture would be too large. Use a smaller font or less code.");
  const c = new OffscreenCanvas(W, H), g = c.getContext("2d")!;
  g.fillStyle = o.background || "#6d5dfc"; g.fillRect(0, 0, W, H);
  g.save();
  g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = pad * 0.5; g.shadowOffsetY = pad * 0.18;
  g.fillStyle = theme.bg; g.beginPath(); g.roundRect(pad, pad, winW, winH, 14); g.fill();
  g.restore();
  if (o.chrome) {
    g.save(); g.beginPath(); g.roundRect(pad, pad, winW, winH, 14); g.clip();
    g.fillStyle = theme.chrome; g.fillRect(pad, pad, winW, bar); g.restore();
    ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(pad + bar * 0.6 + i * bar * 0.42, pad + bar / 2, bar * 0.14, 0, Math.PI * 2); g.fill(); });
  }
  g.font = `${fs}px ${family}`; g.textBaseline = "middle";
  lines.forEach((ln, i) => {
    const y = pad + bar + inner + i * lh + lh / 2;
    if (o.lineNumbers) { g.fillStyle = theme.gutter; g.textAlign = "right"; g.fillText(String(i + 1), pad + inner + gut - cw, y); }
    g.textAlign = "left";
    let x = pad + inner + gut;
    for (const t of ln) { g.fillStyle = theme.colors[t.kind]; g.fillText(t.text, x, y); x += t.text.length * cw; }
  });
  return c;
}
