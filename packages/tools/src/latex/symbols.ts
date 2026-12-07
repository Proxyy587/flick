/** Things the editor offers while you type and in its outline: labels, bibliography keys, included files, headings. */
export interface Heading { level: number; title: string; line: number; kind: string }

const LEVELS: Record<string, number> = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5 };
export function outline(text: string): Heading[] {
  const out: Heading[] = [];
  text.split("\n").forEach((l, i) => {
    if (/^\s*%/.test(l)) return;
    const m = /\\(part|chapter|section|subsection|subsubsection|paragraph)\*?(?:\[[^\]]*\])?\{/.exec(l);
    if (!m) return;
    let depth = 1, k = m.index + m[0].length, title = "";
    for (; k < l.length && depth > 0; k++) { const c = l[k]!; if (c === "{") depth++; else if (c === "}") { depth--; if (depth === 0) break; } title += c; }
    title = title.replace(/\\[a-zA-Z]+\*?/g, "").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
    out.push({ level: LEVELS[m[1]!]!, title: title || m[1]!, line: i + 1, kind: m[1]! });
  });
  return out;
}
export function labelsIn(text: string): string[] { return [...new Set([...text.matchAll(/\\label\{([^}\s]+)\}/g)].map((m) => m[1]!))]; }
export function bibKeys(bib: string): { key: string; title?: string; author?: string }[] {
  const out: { key: string; title?: string; author?: string }[] = [];
  for (const m of bib.matchAll(/@(?!comment|string|preamble)(\w+)\s*\{\s*([^,\s]+)\s*,([\s\S]*?)(?=\n@|\s*$)/gi)) {
    const body = m[3]!, field = (n: string) => new RegExp(`\\b${n}\\s*=\\s*[{"]([^}"]*)[}"]`, "i").exec(body)?.[1]?.replace(/\s+/g, " ").trim();
    out.push({ key: m[2]!, title: field("title"), author: field("author") });
  }
  return out;
}
/** Files named by \input, \include, \includegraphics, \bibliography and \addbibresource, as written. */
export function referencedFiles(text: string): { kind: "tex" | "image" | "bib"; name: string }[] {
  const out: { kind: "tex" | "image" | "bib"; name: string }[] = [];
  const body = text.split("\n").filter((l) => !/^\s*%/.test(l)).join("\n");
  for (const m of body.matchAll(/\\(?:input|include|subfile)\{([^}]+)\}/g)) out.push({ kind: "tex", name: m[1]!.trim() });
  for (const m of body.matchAll(/\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/g)) out.push({ kind: "image", name: m[1]!.trim() });
  for (const m of body.matchAll(/\\bibliography\{([^}]+)\}/g)) for (const b of m[1]!.split(",")) out.push({ kind: "bib", name: b.trim() });
  for (const m of body.matchAll(/\\addbibresource(?:\[[^\]]*\])?\{([^}]+)\}/g)) out.push({ kind: "bib", name: m[1]!.trim() });
  return out;
}
/** Does the project name a file that is not in it? (A missing picture is the commonest LaTeX failure.) */
export function missingFiles(files: Record<string, unknown>, sources: Record<string, string>): { from: string; name: string; kind: string }[] {
  const have = Object.keys(files), out: { from: string; name: string; kind: string }[] = [];
  const exts = { tex: [".tex", ""], image: ["", ".png", ".jpg", ".jpeg", ".pdf", ".svg", ".eps", ".gif"], bib: [".bib", ""] } as const;
  for (const [from, text] of Object.entries(sources)) for (const r of referencedFiles(text)) {
    const dir = from.includes("/") ? from.slice(0, from.lastIndexOf("/") + 1) : "";
    if (!exts[r.kind].some((e) => have.includes(r.name + e) || have.includes(dir + r.name + e))) out.push({ from, name: r.name, kind: r.kind });
  }
  return out;
}
export function wordCount(tex: string): number {
  const body = tex.replace(/(?<!\\)%.*$/gm, "").replace(/\\begin\{(equation|align|gather|multline|verbatim|lstlisting|tikzpicture)\*?\}[\s\S]*?\\end\{\1\*?\}/g, " ").replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$/g, " ").replace(/\\[a-zA-Z]+\*?(\[[^\]]*\])?/g, " ").replace(/[{}\\&_^~#]/g, " ");
  return (body.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
}
