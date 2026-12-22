import { ToolError } from "@flick/core";
import { defineTool, needText, optB, optS } from "../util";

export type SqlTok = { t: "word" | "num" | "str" | "qid" | "param" | "op" | "punct" | "lc" | "bc"; v: string };

/** Splits SQL into tokens. Understands '..' ".." `..` [..] quoting, $$..$$ strings, -- and block comments. */
export function tokenizeSql(src: string): SqlTok[] {
  const toks: SqlTok[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (c === "-" && src[i + 1] === "-") {
      let j = i; while (j < n && src[j] !== "\n") j++;
      toks.push({ t: "lc", v: src.slice(i, j).trimEnd() }); i = j; continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      const j = src.indexOf("*/", i + 2);
      if (j < 0) throw new ToolError("A /* comment is never closed.");
      toks.push({ t: "bc", v: src.slice(i, j + 2) }); i = j + 2; continue;
    }
    // MySQL "# comment", but keep SQL Server #temp table names.
    if (c === "#") {
      const prev = toks[toks.length - 1]?.v.toUpperCase() ?? "";
      const temp = /##?[A-Za-z_]\w*/y; temp.lastIndex = i;
      const name = temp.exec(src);
      if (name && /^(FROM|INTO|JOIN|TABLE|UPDATE|EXISTS|,)$/.test(prev)) { toks.push({ t: "word", v: name[0] }); i += name[0].length; continue; }
      if (/^#(\s|$)/.test(src.slice(i, i + 2)) && !/^#\s*['\d@:?(]/.test(src.slice(i, i + 4)) && /(^|\n)[ \t]*$/.test(src.slice(Math.max(0, i - 200), i))) {
        let j = i; while (j < n && src[j] !== "\n") j++;
        toks.push({ t: "lc", v: src.slice(i, j).trimEnd() }); i = j; continue;
      }
    }
    // N'...', E'...', X'...' and B'...' are one literal.
    const prefix = /[NnEeXxBb]/.test(c) && src[i + 1] === "'" ? 1 : 0;
    if (prefix) {
      let j = i + 2;
      for (;;) {
        if (j >= n) throw new ToolError("A ' quote is never closed.");
        if (src[j] === "\\") { j += 2; continue; }
        if (src[j] === "'") { if (src[j + 1] === "'") { j += 2; continue; } break; }
        j++;
      }
      toks.push({ t: "str", v: src.slice(i, j + 1) }); i = j + 1; continue;
    }
    const tag = c === "$" ? /^\$[A-Za-z_]\w{0,62}\$/.exec(src.slice(i, i + 66))?.[0] : undefined;
    if (tag) {
      const j = src.indexOf(tag, i + tag.length);
      if (j < 0) throw new ToolError(`A ${tag} string is never closed.`);
      toks.push({ t: "str", v: src.slice(i, j + tag.length) }); i = j + tag.length; continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      let j = i + 1;
      for (;;) {
        if (j >= n) throw new ToolError(`A ${c} quote is never closed.`);
        if (src[j] === "\\" && c === "'") { j += 2; continue; }
        if (src[j] === c) { if (src[j + 1] === c) { j += 2; continue; } break; }
        j++;
      }
      toks.push({ t: c === "'" ? "str" : "qid", v: src.slice(i, j + 1) }); i = j + 1; continue;
    }
    if (c === "[") {
      const j = src.indexOf("]", i);
      if (j >= 0 && !/[\s\[]/.test(src.slice(i + 1, j)) || (j >= 0 && /^\[[\w\s.]+\]/.test(src.slice(i)))) { toks.push({ t: "qid", v: src.slice(i, j + 1) }); i = j + 1; continue; }
    }
    if (c === "$" && src[i + 1] === "$") {
      const j = src.indexOf("$$", i + 2);
      if (j < 0) throw new ToolError("A $$ string is never closed.");
      toks.push({ t: "str", v: src.slice(i, j + 2) }); i = j + 2; continue;
    }
    let m: RegExpExecArray | null;
    const at = (re: RegExp) => { re.lastIndex = i; return re.exec(src); }; // sticky: no length limit on a token
    if ((m = at(/0x[0-9a-fA-F]+/y)) || (m = at(/\d+(\.\d+)?([eE][+-]?\d+)?/y)) || (m = at(/\.\d+/y))) { toks.push({ t: "num", v: m[0] }); i += m[0].length; continue; }
    if ((m = at(/[A-Za-z_\u0080-￿][\w$\u0080-￿]*/y))) { toks.push({ t: "word", v: m[0] }); i += m[0].length; continue; }
    if ((m = at(/(?:[@:]{1,2}[A-Za-z_]\w*|\$\d+|\?)/y)) && !src.startsWith("::", i)) { toks.push({ t: "param", v: m[0] }); i += m[0].length; continue; }
    if ((m = at(/(?:::|<=>|<>|!=|<=|>=|\|\||->>|->|=>|:=|<<|>>|[-+*\/%=<>!&|^~])/y))) { toks.push({ t: "op", v: m[0] }); i += m[0].length; continue; }
    if ("(),;.".includes(c)) { toks.push({ t: "punct", v: c }); i++; continue; }
    toks.push({ t: "op", v: c }); i++;
  }
  return toks;
}

const KEYWORDS = new Set(("SELECT FROM WHERE GROUP BY ORDER HAVING LIMIT OFFSET UNION ALL INTERSECT EXCEPT INSERT INTO VALUES UPDATE SET DELETE WITH AS ON USING JOIN INNER LEFT RIGHT FULL OUTER CROSS NATURAL AND OR NOT IN IS NULL LIKE ILIKE BETWEEN EXISTS CASE WHEN THEN ELSE END DISTINCT ASC DESC CREATE TABLE ALTER DROP INDEX VIEW PRIMARY KEY FOREIGN REFERENCES DEFAULT RETURNING OVER PARTITION TOP FETCH NEXT ROWS ONLY RECURSIVE TRUE FALSE IF CONFLICT DO NOTHING ESCAPE ANY SOME").split(" "));
const NO_SPACE_BEFORE_PAREN_EXCEPT = new Set("IN AS ON USING VALUES AND OR NOT WHERE FROM JOIN EXISTS SET SELECT UNION ALL INTO BY HAVING WHEN THEN ELSE CASE OVER ANY SOME BETWEEN LIKE IS DISTINCT ON TABLE WITH RETURNING DO".split(" "));
const JOIN_MODS = new Set(["NATURAL", "LEFT", "RIGHT", "FULL", "INNER", "CROSS", "OUTER"]);

export interface SqlFormatOptions { upper?: boolean; indent?: string }

export function formatSql(src: string, opts: SqlFormatOptions = {}): string {
  const upper = opts.upper !== false, ind = opts.indent ?? "  ";
  const toks = tokenizeSql(src);
  if (!toks.length) throw new ToolError("Add some SQL first.");
  const lines: string[] = [];
  let cur = "";
  let lastSig: SqlTok | undefined; // previous token, any kind except comments
  const W = (k: number) => toks[k]?.t === "word" ? toks[k]!.v.toUpperCase() : "";
  type Frame = { sub: boolean; base: number; list: boolean; clause: string; between: boolean };
  const stack: Frame[] = [{ sub: true, base: 0, list: false, clause: "", between: false }];
  const top = () => stack[stack.length - 1]!;
  const nl = (lvl: number) => { if (cur.trim()) lines.push(cur.trimEnd()); cur = ind.repeat(Math.max(0, lvl)); };
  const put = (s: string, space: boolean) => { cur += (space && cur.trim() && !cur.endsWith("(") && !cur.endsWith(" ") ? " " : "") + s; };
  const kw = (s: string) => (upper ? s.toUpperCase() : s);

  for (let k = 0; k < toks.length; k++) {
    const tk = toks[k]!, f = top();
    if (tk.t === "lc") { put(tk.v, true); nl(f.list ? f.base + 1 : f.base); continue; }
    if (tk.t === "bc") { put(tk.v, true); continue; }
    if (tk.t === "word") {
      const u = tk.v.toUpperCase();
      // clause keywords that start a new line (only at statement / subquery level)
      let phrase = "", len = 1, listClause = false, isClause = false;
      if (f.sub) {
        if (u === "GROUP" && W(k + 1) === "BY") { phrase = "GROUP BY"; len = 2; isClause = listClause = true; }
        else if (u === "ORDER" && W(k + 1) === "BY") { phrase = "ORDER BY"; len = 2; isClause = listClause = true; }
        else if (u === "INSERT" && W(k + 1) === "INTO") { phrase = "INSERT INTO"; len = 2; isClause = true; }
        else if (u === "DELETE" && W(k + 1) === "FROM") { phrase = "DELETE FROM"; len = 2; isClause = true; }
        else if (u === "UNION" || u === "INTERSECT" || u === "EXCEPT") { phrase = u; if (u === "UNION" && W(k + 1) === "ALL") { phrase = "UNION ALL"; len = 2; } isClause = true; }
        else if (JOIN_MODS.has(u) || u === "JOIN") {
          let j = k; while (JOIN_MODS.has(W(j))) j++;
          if (W(j) === "JOIN") { phrase = toks.slice(k, j + 1).map((x) => x.v.toUpperCase()).join(" "); len = j + 1 - k; isClause = true; }
        } else if (["SELECT", "FROM", "WHERE", "HAVING", "LIMIT", "OFFSET", "VALUES", "UPDATE", "SET", "WITH", "RETURNING"].includes(u) && !(u === "SET" && f.clause === "") ) {
          phrase = u; isClause = true; listClause = u === "SELECT" || u === "SET";
        } else if (u === "SET") { phrase = u; isClause = true; listClause = true; }
      }
      if (isClause) {
        nl(f.base);
        put(kw(phrase), false);
        f.clause = phrase; f.list = listClause; f.between = false;
        if (listClause) nl(f.base + 1);
        k += len - 1; lastSig = { t: "word", v: phrase }; continue;
      }
      if (f.sub && (u === "AND" || u === "OR") && ["WHERE", "HAVING"].includes(f.clause) || (f.sub && (u === "AND" || u === "OR") && /JOIN$/.test(f.clause))) {
        if (u === "AND" && f.between) { f.between = false; put(kw(u), true); lastSig = tk; continue; }
        nl(f.base + 1); put(kw(u), false); lastSig = tk; continue;
      }
      if (u === "BETWEEN") f.between = true;
      put(KEYWORDS.has(u) ? kw(tk.v) : tk.v, !(lastSig && lastSig.v === "." ) && !(lastSig?.t === "op" && lastSig.v === "::"));
      lastSig = tk; continue;
    }
    if (tk.t === "punct") {
      if (tk.v === "(") {
        const next = W(k + 1);
        const prevWord = lastSig?.t === "word" ? lastSig.v.toUpperCase() : "";
        const call = lastSig && (lastSig.t === "qid" || (lastSig.t === "word" && !NO_SPACE_BEFORE_PAREN_EXCEPT.has(prevWord))) && !(f.clause === "INSERT INTO" && !f.list && !/\($/.test(cur));
        const sub = next === "SELECT" || next === "WITH";
        put("(", !call);
        if (sub) { stack.push({ sub: true, base: f.base + 1, list: false, clause: "", between: false }); nl(f.base + 1); }
        else stack.push({ sub: false, base: f.base, list: false, clause: "", between: false });
        lastSig = tk; continue;
      }
      if (tk.v === ")") {
        if (stack.length === 1) throw new ToolError("There is a ) without a matching (.");
        const was = stack.pop()!;
        if (was.sub) { nl(was.base - 1); put(")", false); } else put(")", false);
        lastSig = tk; continue;
      }
      if (tk.v === ",") {
        put(",", false);
        if (f.sub && f.list) nl(f.base + 1);
        else if (f.sub && f.clause === "VALUES") nl(f.base + 1);
        lastSig = tk; continue;
      }
      if (tk.v === ";") { put(";", false); nl(0); lines.push(""); stack[0]!.clause = ""; stack[0]!.list = false; lastSig = undefined; continue; }
      if (tk.v === ".") { put(".", false); lastSig = tk; continue; }
    }
    if (tk.t === "op") {
      if (tk.v === "::") { put("::", false); lastSig = tk; continue; }
      const unary = (tk.v === "-" || tk.v === "+") && (!lastSig || lastSig.t === "op" || lastSig.v === "(" || lastSig.v === "," || (lastSig.t === "word" && NO_SPACE_BEFORE_PAREN_EXCEPT.has(lastSig.v.toUpperCase())));
      put(tk.v, true); if (unary) cur += "\u0000"; lastSig = tk; continue;
    }
    // number, string, quoted id, param
    const afterDot = lastSig?.v === "." || (lastSig?.t === "op" && (lastSig.v === "::" ));
    const afterUnary = cur.endsWith("\u0000");
    if (afterUnary) cur = cur.slice(0, -1);
    put(tk.v, !afterDot && !afterUnary);
    lastSig = tk;
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  if (stack.length > 1) throw new ToolError("There is a ( without a matching ).");
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines.map((l) => l.replace(/\u0000/g, "")).join("\n");
}

export function minifySql(src: string): string {
  const toks = tokenizeSql(src).filter((t) => t.t !== "lc" && t.t !== "bc");
  if (!toks.length) throw new ToolError("Add some SQL first.");
  const wordy = (t: SqlTok) => t.t === "word" || t.t === "num" || t.t === "param";
  let out = "";
  let prev: SqlTok | undefined;
  for (const t of toks) {
    if (prev) {
      const need = (wordy(prev) && wordy(t)) || (prev.t === "op" && t.t === "op") || ((prev.t === "str" || prev.t === "qid") && (t.t === "str" || t.t === "qid")) ||
        ((prev.t === "str" || prev.t === "qid") && wordy(t)) || (wordy(prev) && (t.t === "str" || t.t === "qid"));
      if (need) out += " ";
    }
    out += t.v; prev = t;
  }
  return out;
}

export const sqlFormatter = defineTool({
  id: "sql-formatter", name: "SQL Formatter", category: "developer", alsoIn: ["data"],
  description: "Pretty-print SQL with clause line breaks; handles MySQL, Postgres, SQL Server and SQLite quoting.",
  keywords: ["sql", "format", "beautify", "query", "mysql", "postgres", "sqlite", "pretty"],
  accepts: { text: true, mime: ["application/sql"] }, processing: "local",
  options: [
    { kind: "boolean", key: "upper", label: "Capitalise keywords (SELECT, FROM...)", default: true },
    { kind: "select", key: "indent", label: "Indent", default: "2", options: [{ value: "2", label: "2 spaces" }, { value: "4", label: "4 spaces" }, { value: "tab", label: "Tab" }] },
  ],
  async run(input, o) {
    const i = optS(o, "indent");
    const text = formatSql(needText(input, "some SQL"), { upper: optB(o, "upper"), indent: i === "tab" ? "\t" : " ".repeat(Number(i) || 2) });
    return { text, meta: { lines: text.split("\n").length } };
  },
});
export const sqlMinifier = defineTool({
  id: "sql-minifier", name: "SQL Minifier", category: "developer", alsoIn: ["data"],
  description: "Squash SQL onto one line and remove comments and extra spaces.",
  keywords: ["sql", "minify", "compress", "one line", "strip comments"],
  accepts: { text: true, mime: ["application/sql"] }, processing: "local", options: [],
  async run(input) {
    const src = needText(input, "some SQL"), text = minifySql(src);
    return { text, meta: { before: src.length, after: text.length } };
  },
});
