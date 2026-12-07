import type { PageCopy } from "./types";

/** Full editors. */
export const TOOL_SEO_S15: Record<string, PageCopy> = {
  "latex-editor": {
    keyword: "latex editor", more: ["online latex editor", "overleaf alternative", "latex to pdf", "write latex online free", "latex compiler", "beamer editor"],
    title: "LaTeX Editor with Live PDF Preview, Free", desc: "Write LaTeX with a live PDF preview: projects with several files, templates, bibliography, errors that jump to the line. Free, no account.",
    h1: "Write LaTeX with a live PDF preview",
    intro: "A LaTeX editor in the style of Overleaf: files on the left, your source in the middle, the PDF on the right. Start from a template or open a ZIP, press Compile, and click an error to jump to its line. In the desktop app it uses the TeX installation on your computer; in the browser it compiles inside a WebAssembly engine on your device. Your documents are never uploaded.",
    steps: ["Pick a template (article, report, presentation, letter, CV, maths homework) or open a ZIP of a project.", "Write your LaTeX. Press Ctrl or Cmd plus Enter to compile, or turn on Auto to compile as you type.", "Add pictures and .bib files by dragging them onto the file list, and set the main file with the star.", "Click an error or warning in the log to jump to that line in the file.", "Download the PDF, or the whole project as a ZIP."],
    faq: [["Does it need an account or upload my document?", "No account. In the desktop app your source never leaves your computer. In the browser the compiler runs on your device; the first time it downloads the TeX engine and the packages your document uses, so it needs a connection then."], ["Which engines can I use?", "pdfLaTeX, XeLaTeX and LuaLaTeX. In the browser, pdfLaTeX and XeLaTeX are available."], ["Does it support BibTeX and several files?", "Yes. Use \\bibliography with a .bib file, \\input and \\include for other .tex files, and folders for pictures."], ["Why does the desktop app say it cannot find TeX?", "It compiles with a TeX distribution on your computer. Install TeX Live, MacTeX, MiKTeX or TinyTeX, then press Compile again."], ["Is it the same as Overleaf?", "It covers writing, compiling and previewing on your own device. It does not do real-time collaboration, version history on a server or comments."]],
    related: ["pdf-editor", "markdown-to-pdf", "pdf-merge", "pdf-to-text"],
  },
};
