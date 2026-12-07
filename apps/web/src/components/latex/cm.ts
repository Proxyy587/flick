"use client";
/** CodeMirror 6 setup for LaTeX: highlighting, completion (commands, environments, labels, citations, files), bracket pairs, \begin auto-close, search, diagnostics. */
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { EditorView, drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, rectangularSelection, type ViewUpdate } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab, toggleComment } from "@codemirror/commands";
import { HighlightStyle, StreamLanguage, bracketMatching, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { stex } from "@codemirror/legacy-modes/mode/stex";
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import { lintGutter, setDiagnostics, type Diagnostic as CmDiagnostic } from "@codemirror/lint";
import { tags as t } from "@lezer/highlight";
import type { Diagnostic } from "@gizmobit/tools/src/latex/log";
import { BIB_STYLES, COMMANDS, ENVIRONMENTS, PACKAGES } from "./snippets";

export interface Symbols { labels: string[]; cites: { key: string; title?: string; author?: string }[]; files: { path: string; kind: "tex" | "image" | "bib" | "other" }[] }

const latex = StreamLanguage.define({ ...stex, languageData: { commentTokens: { line: "%" }, closeBrackets: { brackets: ["(", "[", "{", "$"] } } });

const highlight = HighlightStyle.define([
  { tag: t.comment, color: "var(--tok-comment)", fontStyle: "italic" },
  { tag: [t.keyword, t.tagName], color: "var(--tok-command)", fontWeight: "500" },
  { tag: t.atom, color: "var(--tok-env)" },
  { tag: [t.number, t.bool], color: "var(--tok-number)" },
  { tag: [t.string, t.special(t.string)], color: "var(--tok-string)" },
  { tag: [t.bracket, t.punctuation], color: "var(--tok-bracket)" },
  { tag: [t.variableName, t.name], color: "var(--tok-var)" },
  { tag: t.invalid, color: "var(--danger)" },
]);

const theme = EditorView.theme({
  "&": { height: "100%", color: "var(--ink)", backgroundColor: "var(--card)", fontSize: "13.5px" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.6", overflow: "auto" },
  ".cm-content": { padding: "10px 0", caretColor: "var(--ink)" },
  ".cm-line": { padding: "0 14px 0 6px" },
  ".cm-gutters": { backgroundColor: "var(--panel)", color: "var(--ink-3)", border: "none", borderRight: "1px solid var(--edge)" },
  ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--accent) 5%, transparent)" },
  ".cm-activeLineGutter": { backgroundColor: "color-mix(in srgb, var(--accent) 9%, transparent)", color: "var(--ink)" },
  "&.cm-focused": { outline: "none" },
  "&.cm-focused .cm-cursor": { borderLeftColor: "var(--ink)" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": { backgroundColor: "color-mix(in srgb, var(--accent) 24%, transparent) !important" },
  ".cm-matchingBracket": { backgroundColor: "color-mix(in srgb, var(--accent) 22%, transparent)", outline: "none" },
  ".cm-selectionMatch": { backgroundColor: "color-mix(in srgb, var(--warn) 22%, transparent)" },
  ".cm-tooltip": { backgroundColor: "var(--raised)", color: "var(--ink)", border: "1px solid var(--edge)", borderRadius: "8px", boxShadow: "var(--shadow-pop)" },
  ".cm-tooltip-autocomplete > ul": { fontFamily: "var(--font-mono)", fontSize: "12.5px" },
  ".cm-tooltip-autocomplete ul li[aria-selected]": { backgroundColor: "var(--accent)", color: "var(--on-accent)" },
  ".cm-completionDetail": { color: "var(--ink-3)", fontStyle: "normal", marginLeft: "8px" },
  ".cm-tooltip-autocomplete ul li[aria-selected] .cm-completionDetail": { color: "inherit", opacity: 0.8 },
  ".cm-diagnostic": { padding: "4px 8px", fontFamily: "var(--font-ui)", fontSize: "12.5px" },
  ".cm-panels": { backgroundColor: "var(--panel)", color: "var(--ink)", borderColor: "var(--edge)" },
  ".cm-panel.cm-search input, .cm-panel.cm-search button": { fontFamily: "var(--font-ui)", fontSize: "12px" },
  ".cm-lintRange-error": { backgroundImage: "none", textDecoration: "underline wavy var(--danger)", textUnderlineOffset: "3px" },
  ".cm-lintRange-warning": { backgroundImage: "none", textDecoration: "underline wavy var(--warn)", textUnderlineOffset: "3px" },
});

const slice = (ctx: CompletionContext, re: RegExp) => { const m = ctx.matchBefore(re); return m && (m.from !== m.to || ctx.explicit) ? m : null; };
const opt = (label: string, detail?: string, type = "text"): Completion => ({ label, detail, type });

function makeCompletion(getSymbols: () => Symbols) {
  const commandOptions: Completion[] = COMMANDS.map((c) => (c.tpl ? snippetCompletion(c.tpl, { label: c.label, detail: c.detail, type: "keyword" }) : { label: c.label, detail: c.detail, type: "keyword" }));
  return (ctx: CompletionContext): CompletionResult | null => {
    const line = ctx.state.doc.lineAt(ctx.pos), before = line.text.slice(0, ctx.pos - line.from);
    if (/(?<!\\)%/.test(before)) return null;                                                // inside a comment
    const arg = /\\([A-Za-z]+)\*?(?:\[[^\]]*\])?\{([^{}]*)$/.exec(before);
    if (arg) {
      const name = arg[1]!, typed = arg[2]!, from = ctx.pos - (typed.length - (typed.lastIndexOf(",") + 1));
      const s = getSymbols();
      if (name === "begin" || name === "end") return { from: ctx.pos - typed.length, options: ENVIRONMENTS.map((e) => opt(e, "environment", "class")), validFor: /^[\w*]*$/ };
      if (/^(ref|eqref|pageref|autoref|cref|Cref|nameref|vref)$/.test(name)) return { from: ctx.pos - typed.length, options: s.labels.map((l) => opt(l, "label", "variable")), validFor: /^[^}]*$/ };
      if (/^(cite|citep|citet|citeauthor|citeyear|parencite|textcite|autocite|footcite|nocite)$/.test(name)) return { from, options: s.cites.map((c) => ({ label: c.key, detail: [c.author?.split(" and ")[0], c.title].filter(Boolean).join(" · ").slice(0, 60), type: "text" })), validFor: /^[^,}]*$/ };
      if (name === "usepackage") return { from, options: PACKAGES.map((p) => opt(p, "package", "namespace")), validFor: /^[^,}]*$/ };
      if (name === "bibliographystyle") return { from: ctx.pos - typed.length, options: BIB_STYLES.map((p) => opt(p, "style")), validFor: /^\w*$/ };
      if (/^(input|include|subfile|import)$/.test(name)) return { from: ctx.pos - typed.length, options: s.files.filter((f) => f.kind === "tex").map((f) => opt(f.path.replace(/\.tex$/, ""), "file", "text")), validFor: /^[^}]*$/ };
      if (name === "includegraphics") return { from: ctx.pos - typed.length, options: s.files.filter((f) => f.kind === "image").map((f) => opt(f.path, "image", "text")), validFor: /^[^}]*$/ };
      if (/^(bibliography|addbibresource)$/.test(name)) return { from, options: s.files.filter((f) => f.kind === "bib").map((f) => opt(name === "bibliography" ? f.path.replace(/\.bib$/, "") : f.path, "bibliography", "text")), validFor: /^[^,}]*$/ };
      return null;
    }
    const m = slice(ctx, /\\[A-Za-z]*$/);
    if (m) return { from: m.from, options: commandOptions, validFor: /^\\[A-Za-z]*$/ };
    return null;
  };
}

/** Typing Enter after \begin{env} adds the matching \end{env} (unless one is already there). */
const beginEnd = keymap.of([{ key: "Enter", run: (view) => {
  const { state } = view, sel = state.selection.main; if (!sel.empty) return false;
  const line = state.doc.lineAt(sel.head), m = /^(\s*)\\begin\{([^}]+)\}(\[[^\]]*\])?(\{[^}]*\})?\s*$/.exec(line.text);
  if (!m || sel.head !== line.to || /^(document)$/.test(m[2]!) && false) return false;
  const rest = state.doc.sliceString(line.to, Math.min(state.doc.length, line.to + 400));
  const depth = (state.doc.sliceString(line.to).match(new RegExp(`\\\\begin\\{${m[2]!.replace(/[*]/g, "\\*")}\\}`, "g")) ?? []).length, ends = (rest.match(new RegExp(`\\\\end\\{${m[2]!.replace(/[*]/g, "\\*")}\\}`, "g")) ?? []).length;
  if (ends > depth) return false;
  const indent = m[1]!, body = `\n${indent}\t`, tail = `\n${indent}\\end{${m[2]}}`;
  view.dispatch({ changes: { from: sel.head, insert: body + tail }, selection: { anchor: sel.head + body.length }, scrollIntoView: true, userEvent: "input" });
  return true;
} }]);

const wrap = (before: string, after: string) => (view: EditorView) => {
  const tr = view.state.changeByRange((r) => r.empty
    ? { changes: { from: r.from, insert: before + after }, range: { anchor: r.from + before.length, head: r.from + before.length } as never }
    : { changes: [{ from: r.from, insert: before }, { from: r.to, insert: after }], range: { anchor: r.from + before.length, head: r.to + before.length } as never });
  view.dispatch(tr, { scrollIntoView: true, userEvent: "input" }); return true;
};
export const formatKeys = keymap.of([
  { key: "Mod-b", run: wrap("\\textbf{", "}") }, { key: "Mod-i", run: wrap("\\textit{", "}") }, { key: "Mod-u", run: wrap("\\underline{", "}") },
  { key: "Mod-/", run: toggleComment }, { key: "Mod-Shift-m", run: wrap("$", "$") },
]);
export { wrap as wrapSelection };

export interface CmOptions { getSymbols: () => Symbols; onChange: (doc: string) => void; onCompile: () => void; onSave?: () => void; spellcheck?: boolean }
export const spellCompartment = new Compartment(), wrapCompartment = new Compartment();

export function extensions(o: CmOptions): Extension[] {
  return [
    lineNumbers(), highlightActiveLineGutter(), history(), drawSelection(), dropCursor(), indentOnInput(), bracketMatching(), closeBrackets(), rectangularSelection(), highlightActiveLine(), highlightSelectionMatches(),
    latex, syntaxHighlighting(highlight), theme, lintGutter(),
    autocompletion({ override: [makeCompletion(o.getSymbols)], activateOnTyping: true, icons: false, maxRenderedOptions: 60 }),
    spellCompartment.of(EditorView.contentAttributes.of({ spellcheck: o.spellcheck ? "true" : "false", autocorrect: "off", autocapitalize: "off" })),
    wrapCompartment.of(EditorView.lineWrapping),
    EditorView.contentAttributes.of({ "aria-label": "LaTeX source", role: "textbox", "aria-multiline": "true" }),
    keymap.of([{ key: "Mod-Enter", run: () => { o.onCompile(); return true; }, preventDefault: true }, ...(o.onSave ? [{ key: "Mod-s", run: () => { o.onSave!(); return true; }, preventDefault: true }] : [])]),
    beginEnd, formatKeys,
    keymap.of([...closeBracketsKeymap, ...completionKeymap, ...searchKeymap, ...historyKeymap, indentWithTab, ...defaultKeymap]),
    EditorView.updateListener.of((u: ViewUpdate) => { if (u.docChanged) o.onChange(u.state.doc.toString()); }),
    EditorState.tabSize.of(2),
  ];
}

/** Shows compile errors and warnings for this file as underlines and gutter marks. */
export function applyDiagnostics(view: EditorView, list: Diagnostic[]) {
  const doc = view.state.doc, out: CmDiagnostic[] = [];
  for (const d of list) {
    if (!d.line || d.line < 1 || d.line > doc.lines) continue;
    const line = doc.line(d.line), text = line.text, lead = text.length - text.trimStart().length;
    out.push({ from: line.from + lead, to: Math.max(line.from + lead + 1, line.to), severity: d.severity === "error" ? "error" : "warning", message: d.message });
  }
  view.dispatch(setDiagnostics(view.state, out));
}
export function gotoLine(view: EditorView, line: number) {
  const ln = view.state.doc.line(Math.min(Math.max(1, line), view.state.doc.lines));
  view.dispatch({ selection: { anchor: ln.from, head: ln.to }, effects: EditorView.scrollIntoView(ln.from, { y: "center" }) }); view.focus();
}
