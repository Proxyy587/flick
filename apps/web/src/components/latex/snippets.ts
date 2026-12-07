/** Completion data for the LaTeX editor: commands with a template (`${}` marks where the cursor goes next), environments and common packages. */
export interface Cmd { label: string; detail?: string; tpl?: string }

export const COMMANDS: Cmd[] = [
  { label: "\\section", tpl: "\\section{${title}}" }, { label: "\\subsection", tpl: "\\subsection{${title}}" }, { label: "\\subsubsection", tpl: "\\subsubsection{${title}}" },
  { label: "\\chapter", tpl: "\\chapter{${title}}" }, { label: "\\paragraph", tpl: "\\paragraph{${title}}" }, { label: "\\part", tpl: "\\part{${title}}" },
  { label: "\\textbf", detail: "bold", tpl: "\\textbf{${text}}" }, { label: "\\textit", detail: "italic", tpl: "\\textit{${text}}" }, { label: "\\emph", detail: "emphasis", tpl: "\\emph{${text}}" },
  { label: "\\underline", tpl: "\\underline{${text}}" }, { label: "\\texttt", detail: "monospace", tpl: "\\texttt{${text}}" }, { label: "\\textsc", detail: "small caps", tpl: "\\textsc{${text}}" },
  { label: "\\textsf", tpl: "\\textsf{${text}}" }, { label: "\\textrm", tpl: "\\textrm{${text}}" }, { label: "\\footnote", tpl: "\\footnote{${text}}" },
  { label: "\\label", tpl: "\\label{${key}}" }, { label: "\\ref", tpl: "\\ref{${key}}" }, { label: "\\eqref", tpl: "\\eqref{${key}}" }, { label: "\\pageref", tpl: "\\pageref{${key}}" }, { label: "\\autoref", tpl: "\\autoref{${key}}" }, { label: "\\cref", tpl: "\\cref{${key}}" },
  { label: "\\cite", tpl: "\\cite{${key}}" }, { label: "\\citep", tpl: "\\citep{${key}}" }, { label: "\\citet", tpl: "\\citet{${key}}" }, { label: "\\parencite", tpl: "\\parencite{${key}}" }, { label: "\\textcite", tpl: "\\textcite{${key}}" },
  { label: "\\bibliography", tpl: "\\bibliography{${refs}}" }, { label: "\\bibliographystyle", tpl: "\\bibliographystyle{${plain}}" }, { label: "\\addbibresource", tpl: "\\addbibresource{${refs.bib}}" }, { label: "\\printbibliography" },
  { label: "\\usepackage", tpl: "\\usepackage{${package}}" }, { label: "\\documentclass", tpl: "\\documentclass{${article}}" }, { label: "\\input", tpl: "\\input{${file}}" }, { label: "\\include", tpl: "\\include{${file}}" },
  { label: "\\includegraphics", tpl: "\\includegraphics[width=${0.8}\\linewidth]{${file}}" }, { label: "\\caption", tpl: "\\caption{${text}}" }, { label: "\\centering" },
  { label: "\\frac", tpl: "\\frac{${a}}{${b}}" }, { label: "\\sqrt", tpl: "\\sqrt{${x}}" }, { label: "\\sum", tpl: "\\sum_{${i=1}}^{${n}}" }, { label: "\\prod", tpl: "\\prod_{${i=1}}^{${n}}" }, { label: "\\int", tpl: "\\int_{${a}}^{${b}}" }, { label: "\\lim", tpl: "\\lim_{${x \\to \\infty}}" },
  { label: "\\mathbb", tpl: "\\mathbb{${R}}" }, { label: "\\mathcal", tpl: "\\mathcal{${L}}" }, { label: "\\mathbf", tpl: "\\mathbf{${x}}" }, { label: "\\mathrm", tpl: "\\mathrm{${d}}" }, { label: "\\text", tpl: "\\text{${words}}" },
  { label: "\\left", tpl: "\\left(${}\\right)" }, { label: "\\right" }, { label: "\\cdot" }, { label: "\\cdots" }, { label: "\\ldots" }, { label: "\\times" }, { label: "\\leq" }, { label: "\\geq" }, { label: "\\neq" }, { label: "\\approx" }, { label: "\\infty" }, { label: "\\partial" }, { label: "\\nabla" },
  { label: "\\alpha" }, { label: "\\beta" }, { label: "\\gamma" }, { label: "\\delta" }, { label: "\\epsilon" }, { label: "\\varepsilon" }, { label: "\\theta" }, { label: "\\lambda" }, { label: "\\mu" }, { label: "\\pi" }, { label: "\\sigma" }, { label: "\\phi" }, { label: "\\omega" }, { label: "\\Gamma" }, { label: "\\Delta" }, { label: "\\Sigma" }, { label: "\\Omega" },
  { label: "\\begin", tpl: "\\begin{${env}}\n\t${}\n\\end{${env}}" }, { label: "\\end", tpl: "\\end{${env}}" }, { label: "\\item" }, { label: "\\hline" }, { label: "\\newline" }, { label: "\\newpage" }, { label: "\\clearpage" }, { label: "\\maketitle" }, { label: "\\tableofcontents" },
  { label: "\\title", tpl: "\\title{${title}}" }, { label: "\\author", tpl: "\\author{${name}}" }, { label: "\\date", tpl: "\\date{${\\today}}" }, { label: "\\today" }, { label: "\\url", tpl: "\\url{${https://}}" }, { label: "\\href", tpl: "\\href{${url}}{${text}}" },
  { label: "\\newcommand", tpl: "\\newcommand{\\${name}}[${1}]{${definition}}" }, { label: "\\renewcommand", tpl: "\\renewcommand{\\${name}}{${definition}}" }, { label: "\\newtheorem", tpl: "\\newtheorem{${theorem}}{${Theorem}}" },
  { label: "\\vspace", tpl: "\\vspace{${1em}}" }, { label: "\\hspace", tpl: "\\hspace{${1em}}" }, { label: "\\noindent" }, { label: "\\textwidth" }, { label: "\\linewidth" }, { label: "\\columnwidth" },
  { label: "\\multicolumn", tpl: "\\multicolumn{${2}}{${c}}{${text}}" }, { label: "\\multirow", tpl: "\\multirow{${2}}{*}{${text}}" }, { label: "\\color", tpl: "\\color{${red}}" }, { label: "\\textcolor", tpl: "\\textcolor{${red}}{${text}}" },
  { label: "\\pause" }, { label: "\\frametitle", tpl: "\\frametitle{${title}}" }, { label: "\\only", tpl: "\\only<${2}>{${text}}" }, { label: "\\includepdf", tpl: "\\includepdf[pages=${-}]{${file.pdf}}" },
];

export const ENVIRONMENTS = ["document", "abstract", "itemize", "enumerate", "description", "equation", "equation*", "align", "align*", "gather", "gather*", "multline", "split", "cases", "matrix", "pmatrix", "bmatrix", "vmatrix",
  "figure", "table", "tabular", "tabularx", "center", "flushleft", "flushright", "quote", "quotation", "verbatim", "lstlisting", "minted", "tikzpicture", "theorem", "lemma", "proof", "definition", "corollary", "remark", "example",
  "frame", "columns", "block", "alertblock", "minipage", "thebibliography", "appendix", "subequations", "subfigure", "wrapfigure", "array", "tcolorbox", "algorithm", "algorithmic"];

export const PACKAGES = ["amsmath", "amssymb", "amsthm", "mathtools", "graphicx", "hyperref", "geometry", "xcolor", "booktabs", "tabularx", "longtable", "multirow", "array", "enumitem", "fancyhdr", "titlesec", "setspace", "microtype", "babel", "inputenc", "fontenc", "lmodern",
  "tikz", "pgfplots", "listings", "minted", "algorithm", "algorithmic", "algpseudocode", "caption", "subcaption", "float", "wrapfig", "natbib", "biblatex", "cleveref", "siunitx", "physics", "bm", "csquotes", "url", "fontspec", "unicode-math", "lipsum", "tcolorbox", "pdfpages", "appendix", "authblk", "ulem", "soul", "todonotes", "braket", "cancel", "mhchem", "chemfig", "circuitikz", "xspace", "etoolbox", "parskip", "ragged2e", "multicol", "makeidx", "glossaries"];

export const BIB_STYLES = ["plain", "unsrt", "alpha", "abbrv", "ieeetr", "acm", "siam", "apalike", "plainnat", "abbrvnat", "unsrtnat"];
