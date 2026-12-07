import type { Files } from "./project";

export interface Template { id: string; name: string; blurb: string; engine: "pdflatex" | "xelatex"; files: Files; main: string }
const T = (text: string) => ({ text: text.replace(/^\n/, "") });

export const TEMPLATES: Template[] = [
  { id: "article", name: "Article", blurb: "Title, abstract, sections, a formula, a table and a bibliography.", engine: "pdflatex", main: "main.tex", files: {
    "main.tex": T(String.raw`
\documentclass[11pt]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{amsmath, amssymb}
\usepackage{graphicx}
\usepackage[a4paper, margin=2.5cm]{geometry}
\usepackage{hyperref}

\title{A Short Article}
\author{Your Name}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
One paragraph that says what this document is about and what it finds.
\end{abstract}

\section{Introduction}
Write your text here. Inline maths looks like $e^{i\pi} + 1 = 0$, and displayed maths looks like this:
\begin{equation}
  \int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}.
  \label{eq:gauss}
\end{equation}
Equation~\ref{eq:gauss} is the Gaussian integral. A citation looks like this~\cite{knuth1984}.

\section{Results}
\begin{table}[h]
  \centering
  \begin{tabular}{lrr}
    \hline
    Method & Time (s) & Error (\%) \\
    \hline
    Baseline & 12.4 & 3.1 \\
    Ours & 4.8 & 1.7 \\
    \hline
  \end{tabular}
  \caption{A small table.}
\end{table}

\begin{itemize}
  \item A bullet point.
  \item Another one.
\end{itemize}

\bibliographystyle{plain}
\bibliography{refs}
\end{document}
`), "refs.bib": T(`
@book{knuth1984,
  author    = {Donald E. Knuth},
  title     = {The {TeX}book},
  publisher = {Addison-Wesley},
  year      = {1984}
}
`) } },
  { id: "report", name: "Report", blurb: "Chapters, a table of contents, and page headers.", engine: "pdflatex", main: "main.tex", files: {
    "main.tex": T(String.raw`
\documentclass[11pt,a4paper]{report}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{graphicx}
\usepackage{fancyhdr}
\pagestyle{fancy}

\title{Project Report}
\author{Your Name}
\date{\today}

\begin{document}
\maketitle
\tableofcontents

\input{chapters/introduction}
\input{chapters/method}

\end{document}
`), "chapters/introduction.tex": T(String.raw`
\chapter{Introduction}
Say why the work matters. This chapter lives in its own file, pulled in with \verb|\input|.
`), "chapters/method.tex": T(String.raw`
\chapter{Method}
\section{Setup}
Describe what you did.
\section{Analysis}
Describe how you checked it.
`) } },
  { id: "beamer", name: "Presentation", blurb: "A slide deck with a title slide, bullets, and a two-column slide.", engine: "pdflatex", main: "main.tex", files: {
    "main.tex": T(String.raw`
\documentclass{beamer}
\usetheme{Madrid}
\title{Talk Title}
\author{Your Name}
\institute{Your Institute}
\date{\today}

\begin{document}
\frame{\titlepage}

\begin{frame}{Outline}
  \tableofcontents
\end{frame}

\section{Motivation}
\begin{frame}{Why this matters}
  \begin{itemize}
    \item<1-> One idea per slide.
    \item<2-> Reveal points step by step.
    \item<3-> Keep slides short.
  \end{itemize}
\end{frame}

\section{Results}
\begin{frame}{Two columns}
  \begin{columns}
    \column{0.5\textwidth} Text on the left.
    \column{0.5\textwidth} $\displaystyle \sum_{k=1}^{n} k = \frac{n(n+1)}{2}$
  \end{columns}
\end{frame}
\end{document}
`) } },
  { id: "letter", name: "Letter", blurb: "A formal letter with sender, recipient and a signature.", engine: "pdflatex", main: "main.tex", files: {
    "main.tex": T(String.raw`
\documentclass[11pt]{letter}
\usepackage[utf8]{inputenc}
\usepackage[a4paper, margin=2.5cm]{geometry}
\signature{Your Name}
\address{Your Street 1 \\ 12345 Your City}

\begin{document}
\begin{letter}{Recipient Name \\ Their Street 2 \\ 54321 Their City}
\opening{Dear Sir or Madam,}

Write the body of your letter here. Keep paragraphs short and say what you want in the first two sentences.

\closing{Yours faithfully,}
\end{letter}
\end{document}
`) } },
  { id: "cv", name: "CV / Résumé", blurb: "One clean page with sections for experience and education.", engine: "pdflatex", main: "main.tex", files: {
    "main.tex": T(String.raw`
\documentclass[10pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[margin=1.8cm]{geometry}
\usepackage{enumitem}
\usepackage[hidelinks]{hyperref}
\pagestyle{empty}
\setlength{\parindent}{0pt}
\newcommand{\entry}[3]{\textbf{#1} \hfill #2\\ \textit{#3}\vspace{2pt}}

\begin{document}
{\LARGE \textbf{Your Name}}\\[2pt]
you@example.com \quad \textbar \quad +00 000 000 000 \quad \textbar \quad City, Country
\hrule\vspace{6pt}

\section*{Experience}
\entry{Job title, Company}{2022 -- now}{City}
\begin{itemize}[leftmargin=*, nosep]
  \item What you built or achieved, with a number if you can.
  \item Another result.
\end{itemize}

\section*{Education}
\entry{Degree, University}{2018 -- 2022}{City}

\section*{Skills}
Python, TypeScript, \LaTeX{}, public speaking.
\end{document}
`) } },
  { id: "homework", name: "Maths homework", blurb: "Theorems, proofs and aligned equations with amsthm.", engine: "pdflatex", main: "main.tex", files: {
    "main.tex": T(String.raw`
\documentclass[11pt]{article}
\usepackage[utf8]{inputenc}
\usepackage{amsmath, amssymb, amsthm}
\usepackage[a4paper, margin=2.5cm]{geometry}
\newtheorem{theorem}{Theorem}
\newtheorem{lemma}[theorem]{Lemma}
\theoremstyle{definition}
\newtheorem{definition}{Definition}

\title{Homework 1}
\author{Your Name}
\date{\today}

\begin{document}
\maketitle

\section*{Problem 1}
\begin{theorem}
  For every $n \ge 1$, $\displaystyle \sum_{k=1}^{n} (2k-1) = n^2$.
\end{theorem}
\begin{proof}
  By induction. For $n=1$ both sides are $1$. If it holds for $n$, then
  \begin{align*}
    \sum_{k=1}^{n+1} (2k-1) &= n^2 + (2n+1) \\
                            &= (n+1)^2. \qedhere
  \end{align*}
\end{proof}
\end{document}
`) } },
  { id: "blank", name: "Blank", blurb: "Just \\documentclass and an empty page.", engine: "pdflatex", main: "main.tex", files: {
    "main.tex": T(String.raw`
\documentclass{article}
\begin{document}
Hello, \LaTeX!
\end{document}
`) } },
];
export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);
