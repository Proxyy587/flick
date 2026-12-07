/** Reads a TeX log (from `pdflatex`, `xelatex`, `lualatex`, latexmk or the in-browser engine) into a list of errors and warnings with file and line. */
export interface Diagnostic { severity: "error" | "warning"; file: string | null; line: number | null; message: string; context?: string }

const FILE_EXT = /\.(?:tex|sty|cls|ltx|bib|def|cfg|clo|fd|aux|bbl|out|toc|lof|lot|ldf|dfu|lbx|cbx|bbx|code\.tex|md|dtx|txt|csv|pgf|tikz)$/i;
const MESSAGE_START = /^(?:!|l\.\d+|\.{0,2}\/?[^\s:]+:\d+:|LaTeX (?:Font )?(?:Warning|Info|Error)|Package \S+ (?:Warning|Info|Error)|Class \S+ (?:Warning|Info|Error)|Overfull|Underfull|Missing|Runaway|Emergency)/;

/** TeX wraps log lines at 79 characters; glue them back so file names and messages are whole. */
export function unwrapLog(log: string): string[] {
  const raw = log.replace(/\r\n?/g, "\n").split("\n"), out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    let line = raw[i]!;
    while (line.length === 79 && i + 1 < raw.length && raw[i + 1] !== "" && !/^(?:!|l\.\d)/.test(raw[i + 1]!)) { line += raw[++i]!; }
    out.push(line);
  }
  return out;
}

export function parseLatexLog(log: string, mainFile = "main.tex"): Diagnostic[] {
  const lines = unwrapLog(log), out: Diagnostic[] = [], stack: string[] = [];
  const clean = (f: string) => f.replace(/^\.\//, "").replace(/^"|"$/g, "");
  const top = () => { for (let i = stack.length - 1; i >= 0; i--) if (stack[i]) return clean(stack[i]!); return mainFile; };
  const seen = new Set<string>();
  const push = (d: Diagnostic) => { const k = `${d.severity}|${d.file}|${d.line}|${d.message}`; if (!seen.has(k)) { seen.add(k); out.push(d); } };
  const trackParens = (line: string) => {
    for (const m of line.matchAll(/\(([^\s()]*)|\)/g)) {
      if (m[0] === ")") { stack.pop(); continue; }
      const name = m[1] ?? ""; stack.push(FILE_EXT.test(name) || /^\.{0,2}\//.test(name) && /\.[a-z0-9]+$/i.test(name) ? name : "");
    }
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    // file:line:message (-file-line-error)
    let m = /^((?:\.{0,2}\/)?[^\s:()][^\s:]*\.(?:tex|sty|cls|ltx|bib|def|cfg)):(\d+): (.*)$/.exec(line);
    if (m) {
      const ctx: string[] = []; for (let k = i + 1; k < lines.length && lines[k] !== "" && ctx.length < 3; k++) ctx.push(lines[k]!);
      push({ severity: "error", file: clean(m[1]!), line: Number(m[2]), message: m[3]!.trim(), context: ctx.find((c) => /^l\.\d+/.test(c))?.replace(/^l\.\d+ /, "") });
      continue;
    }
    // ! message  ...  l.N context
    m = /^! (.*)$/.exec(line);
    if (m) {
      let message = m[1]!.trim(), ln: number | null = null, context: string | undefined;
      for (let k = i + 1; k < Math.min(lines.length, i + 14); k++) {
        const l = /^l\.(\d+) ?(.*)$/.exec(lines[k]!);
        if (l) { ln = Number(l[1]); context = l[2]; break; }
        if (/^! /.test(lines[k]!)) break;
      }
      if (/^(Emergency stop|Fatal error occurred|==> Fatal)/i.test(message) && ln === null) continue;
      if (/^LaTeX Error: File `(.+?)' not found\.?/.test(message)) message = message.replace(/\.$/, "");
      push({ severity: "error", file: top(), line: ln, message, context });
      continue;
    }
    // warnings
    m = /^(LaTeX|Package \S+|Class \S+|LaTeX Font) Warning: (.*)$/.exec(line);
    if (m) {
      let text = m[2]!;
      for (let k = i + 1; k < lines.length && lines[k] !== "" && !MESSAGE_START.test(lines[k]!); k++) text += " " + lines[k]!.replace(/^\(\S+\)\s*/, "").trim();
      const on = /\s*on input line (\d+)\.?$/.exec(text);
      text = text.replace(/\s*on input line \d+\.?$/, "").replace(/\s+/g, " ").trim();
      push({ severity: "warning", file: top(), line: on ? Number(on[1]) : null, message: `${m[1] === "LaTeX" ? "" : m[1] + ": "}${text}` });
      continue;
    }
    m = /^(Overfull|Underfull) (\\[hv]box) \((.*?)\) (?:in paragraph|in alignment|detected|has occurred while).*?(?:at lines? (\d+)(?:--\d+)?)?/.exec(line);
    if (m && /^(Overfull|Underfull)/.test(line)) {
      const at = /lines? (\d+)(?:--\d+)?/.exec(line);
      push({ severity: "warning", file: top(), line: at ? Number(at[1]) : null, message: `${m[1]} ${m[2]} (${m[3]})` });
      continue;
    }
    if (MESSAGE_START.test(line) || /^\s*\*+\s*$/.test(line)) continue;
    if (!/^(LaTeX|Package|Class|This is|entering|restricted|\*\*|No file|Output written|Transcript|Latexmk|Run number|\s)/.test(line) || /^\(|^\)|\)$/.test(line)) trackParens(line);
  }
  return out;
}

export const errorsOf = (d: Diagnostic[]) => d.filter((x) => x.severity === "error");
