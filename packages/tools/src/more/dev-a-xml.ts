import { ToolError } from "@flick/core";
import YAML from "yaml";
import { guardDepth } from "../developer";
import { defineTool, needText, optB, optS } from "../util";

export type XNode =
  | { k: "el"; name: string; attrs: { n: string; v: string; q: string }[]; kids: XNode[] }
  | { k: "text" | "comment" | "cdata" | "pi" | "doctype"; v: string };

export class XmlError extends ToolError {
  constructor(msg: string, src: string, pos: number) {
    const before = src.slice(0, pos), line = before.split("\n").length, col = pos - before.lastIndexOf("\n");
    super(`${msg} (line ${line}, column ${col})`);
  }
}

const NAME = /^[A-Za-z_:À-￿][\w:.\-·À-￿]*/;
const KNOWN_ENT = new Set(["amp", "lt", "gt", "quot", "apos"]);

/** Strict well-formedness parser. Returns the document's nodes, or throws XmlError with line and column. */
export function parseXml(src: string): XNode[] {
  let i = 0;
  const n = src.length;
  const doc: XNode[] = [];
  const stack: Extract<XNode, { k: "el" }>[] = [];
  let hasDoctype = false, roots = 0;
  const target = () => (stack.length ? stack[stack.length - 1]!.kids : doc);
  const checkEntities = (s: string, at: number) => {
    const re = /&([^;\s&<]*)(;?)/g; let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      const name = m[1]!;
      const ok = m[2] === ";" && (KNOWN_ENT.has(name) || /^#\d+$/.test(name) || /^#x[0-9a-fA-F]+$/.test(name) || (hasDoctype && /^[A-Za-z_][\w.-]*$/.test(name)));
      if (!ok) throw new XmlError(`Bad entity "&${name}${m[2]}". Write a literal & as &amp;`, src, at + m.index);
    }
  };
  if (src.charCodeAt(0) === 0xfeff) i = 1;
  while (i < n) {
    if (src[i] !== "<") {
      let j = src.indexOf("<", i); if (j < 0) j = n;
      const txt = src.slice(i, j);
      if (!stack.length) { if (txt.trim()) throw new XmlError("Text is not allowed outside the root element", src, i + txt.search(/\S/)); }
      else { checkEntities(txt, i); if (txt.includes("]]>")) throw new XmlError("The sequence ]]> is not allowed in text", src, i + txt.indexOf("]]>")); target().push({ k: "text", v: txt }); }
      i = j; continue;
    }
    if (src.startsWith("<!--", i)) {
      const j = src.indexOf("-->", i + 4);
      if (j < 0) throw new XmlError("Comment is never closed (missing -->)", src, i);
      const body = src.slice(i + 4, j);
      if (body.includes("--")) throw new XmlError("A comment cannot contain --", src, i + 4 + body.indexOf("--"));
      target().push({ k: "comment", v: body }); i = j + 3; continue;
    }
    if (src.startsWith("<![CDATA[", i)) {
      if (!stack.length) throw new XmlError("CDATA is not allowed outside the root element", src, i);
      const j = src.indexOf("]]>", i);
      if (j < 0) throw new XmlError("CDATA section is never closed (missing ]]>)", src, i);
      target().push({ k: "cdata", v: src.slice(i + 9, j) }); i = j + 3; continue;
    }
    if (src.startsWith("<?", i)) {
      const j = src.indexOf("?>", i);
      if (j < 0) throw new XmlError("Processing instruction is never closed (missing ?>)", src, i);
      const body = src.slice(i + 2, j);
      if (!NAME.test(body)) throw new XmlError("Processing instruction needs a name", src, i);
      if (/^xml\s/i.test(body) && (doc.length || i > (src.charCodeAt(0) === 0xfeff ? 1 : 0))) throw new XmlError("The <?xml ?> declaration must be the very first thing in the file", src, i);
      target().push({ k: "pi", v: body }); i = j + 2; continue;
    }
    if (src.startsWith("<!DOCTYPE", i)) {
      if (stack.length || hasDoctype || roots) throw new XmlError("Unexpected <!DOCTYPE>", src, i);
      let j = i + 9, depth = 0;
      for (; j < n; j++) { const ch = src[j]; if (ch === "[") depth++; else if (ch === "]") depth--; else if (ch === ">" && depth <= 0) break; else if (ch === '"' || ch === "'") { const e = src.indexOf(ch, j + 1); if (e < 0) break; j = e; } }
      if (j >= n) throw new XmlError("<!DOCTYPE> is never closed", src, i);
      hasDoctype = true; doc.push({ k: "doctype", v: src.slice(i + 2, j) }); i = j + 1; continue;
    }
    if (src[i + 1] === "/") {
      const m = NAME.exec(src.slice(i + 2));
      if (!m) throw new XmlError("Closing tag has no name", src, i);
      let j = i + 2 + m[0].length; while (/\s/.test(src[j] ?? "")) j++;
      if (src[j] !== ">") throw new XmlError(`Closing tag </${m[0]}> is missing its >`, src, i);
      const open = stack.pop();
      if (!open) throw new XmlError(`Closing tag </${m[0]}> has no matching opening tag`, src, i);
      if (open.name !== m[0]) throw new XmlError(`Expected </${open.name}> but found </${m[0]}>`, src, i);
      i = j + 1; continue;
    }
    // opening tag
    const nm = NAME.exec(src.slice(i + 1));
    if (!nm) throw new XmlError("A < must start a tag. Write a literal < as &lt;", src, i);
    if (!stack.length && roots) throw new XmlError("There can only be one root element", src, i);
    const el: Extract<XNode, { k: "el" }> = { k: "el", name: nm[0], attrs: [], kids: [] };
    let j = i + 1 + nm[0].length;
    for (;;) {
      const ws = j; while (/\s/.test(src[j] ?? "")) j++;
      if (j >= n) throw new XmlError(`Tag <${el.name}> is never closed`, src, i);
      if (src[j] === ">" || src.startsWith("/>", j)) break;
      if (j === ws) throw new XmlError("Attributes must be separated by a space", src, j);
      const an = NAME.exec(src.slice(j));
      if (!an) throw new XmlError(`Unexpected character "${src[j]}" inside <${el.name}>`, src, j);
      j += an[0].length; while (/\s/.test(src[j] ?? "")) j++;
      if (src[j] !== "=") throw new XmlError(`Attribute "${an[0]}" needs a value like ${an[0]}="..."`, src, j);
      j++; while (/\s/.test(src[j] ?? "")) j++;
      const q = src[j];
      if (q !== '"' && q !== "'") throw new XmlError(`The value of "${an[0]}" must be in quotes`, src, j);
      const e = src.indexOf(q, j + 1);
      if (e < 0) throw new XmlError(`The value of "${an[0]}" is never closed`, src, j);
      const val = src.slice(j + 1, e);
      if (val.includes("<")) throw new XmlError(`The value of "${an[0]}" cannot contain <`, src, j + 1 + val.indexOf("<"));
      checkEntities(val, j + 1);
      if (el.attrs.some((a) => a.n === an[0])) throw new XmlError(`Attribute "${an[0]}" appears twice`, src, j);
      el.attrs.push({ n: an[0], v: val, q }); j = e + 1;
    }
    target().push(el);
    if (!stack.length) roots++;
    if (src[j] === "/") i = j + 2; else { stack.push(el); i = j + 1; }
  }
  if (stack.length) throw new XmlError(`<${stack[stack.length - 1]!.name}> is never closed`, src, n);
  if (!roots) throw new XmlError("No root element found", src, 0);
  return doc;
}

const open = (e: Extract<XNode, { k: "el" }>) => `<${e.name}${e.attrs.map((a) => ` ${a.n}=${a.q}${a.v}${a.q}`).join("")}`;

export function prettyXml(src: string, indent = "  "): string {
  const doc = parseXml(src);
  const out: string[] = [];
  const meaningful = (kids: XNode[]) => kids.filter((c) => !(c.k === "text" && !c.v.trim()));
  const emit = (node: XNode, d: number) => {
    const pad = indent.repeat(d);
    switch (node.k) {
      case "text": out.push(pad + node.v.trim().replace(/\s*\n\s*/g, " ")); return;
      case "comment": out.push(`${pad}<!--${node.v}-->`); return;
      case "cdata": out.push(`${pad}<![CDATA[${node.v}]]>`); return;
      case "pi": out.push(`${pad}<?${node.v}?>`); return;
      case "doctype": out.push(`${pad}<!${node.v}>`); return;
      case "el": {
        const kids = meaningful(node.kids);
        if (!kids.length) { out.push(`${pad}${open(node)}/>`); return; }
        if (kids.every((c) => c.k === "text" || c.k === "cdata") ) {
          const inner = node.kids.map((c) => (c.k === "text" ? c.v : c.k === "cdata" ? `<![CDATA[${c.v}]]>` : "")).join("");
          if (!inner.includes("\n")) { out.push(`${pad}${open(node)}>${inner.trim()}</${node.name}>`); return; }
        }
        out.push(`${pad}${open(node)}>`);
        for (const c of kids) emit(c, d + 1);
        out.push(`${pad}</${node.name}>`);
      }
    }
  };
  for (const n of doc) emit(n, 0);
  return out.join("\n");
}

export function minifyXml(src: string, keepComments = false): string {
  const doc = parseXml(src);
  const emit = (node: XNode): string => {
    switch (node.k) {
      case "text": return node.v;
      case "comment": return keepComments ? `<!--${node.v}-->` : "";
      case "cdata": return `<![CDATA[${node.v}]]>`;
      case "pi": return `<?${node.v}?>`;
      case "doctype": return `<!${node.v}>`;
      case "el": {
        const hasEl = node.kids.some((c) => c.k === "el");
        // Indentation between elements goes; real text keeps its spaces.
        const kids = node.kids.filter((c) => !(c.k === "text" && hasEl && !c.v.trim()) && (keepComments || c.k !== "comment"));
        const body = kids.map(emit).join("");
        return body ? `${open(node)}>${body}</${node.name}>` : `${open(node)}/>`;
      }
    }
  };
  return doc.map(emit).join("");
}

export function countElements(nodes: XNode[]): number {
  return nodes.reduce((a, n) => a + (n.k === "el" ? 1 + countElements(n.kids) : 0), 0);
}

export const xmlFormatter = defineTool({
  id: "xml-formatter", name: "XML Formatter", category: "developer", alsoIn: ["data"],
  description: "Pretty-print or minify XML and check that it is well-formed.",
  keywords: ["xml", "format", "pretty print", "minify", "beautify", "validate"],
  accepts: { text: true, mime: ["application/xml", "text/xml"] }, processing: "local",
  options: [
    { kind: "select", key: "mode", label: "Action", default: "pretty", options: [{ value: "pretty", label: "Pretty print" }, { value: "minify", label: "Minify" }] },
    { kind: "select", key: "indent", label: "Indent", default: "2", options: [{ value: "2", label: "2 spaces" }, { value: "4", label: "4 spaces" }, { value: "tab", label: "Tab" }] },
    { kind: "boolean", key: "comments", label: "Keep comments when minifying", default: false },
  ],
  async run(input, o) {
    const src = needText(input, "some XML");
    const i = optS(o, "indent");
    const text = guardDepth(() => (optS(o, "mode") === "minify" ? minifyXml(src, optB(o, "comments")) : prettyXml(src, i === "tab" ? "\t" : " ".repeat(Number(i) || 2))));
    return { text, meta: { elements: guardDepth(() => countElements(parseXml(src))), chars: text.length } };
  },
});

export const xmlValidator = defineTool({
  id: "xml-validator", name: "XML Validator", category: "developer", alsoIn: ["data"],
  description: "Check XML is well-formed and point to the line and column of the first problem.",
  keywords: ["xml", "validate", "well-formed", "syntax", "check", "lint"],
  accepts: { text: true, mime: ["application/xml", "text/xml"] }, processing: "local", options: [],
  async run(input) {
    const doc = parseXml(needText(input, "some XML"));
    const root = doc.find((d): d is Extract<XNode, { k: "el" }> => d.k === "el")!;
    return { text: `Valid XML. Root element: <${root.name}>.`, meta: { elements: guardDepth(() => countElements(doc)) } };
  },
});

/* ---------- YAML formatter ---------- */
export function formatYaml(src: string, indent: number, sort: boolean, toJson: boolean): string {
  let docs: YAML.Document.Parsed[];
  try { docs = YAML.parseAllDocuments(src); } catch (e) { throw new ToolError(`Not valid YAML: ${(e as Error).message}`); }
  for (const d of docs) if (d.errors.length) throw new ToolError(`Not valid YAML: ${d.errors[0]!.message.split("\n")[0]}`);
  if (!docs.length) throw new ToolError("Add some YAML first.");
  try {
    if (toJson) {
      const vals = docs.map((d) => d.toJS());
      return JSON.stringify(vals.length === 1 ? vals[0] : vals, null, 2);
    }
    // Sort the parsed tree rather than rebuilding it, so comments survive.
    const keyOf = (k: unknown) => String((k as { value?: unknown } | null)?.value ?? k);
    if (sort) for (const d of docs) YAML.visit(d, { Map(_, map) { map.items.sort((a, b) => keyOf(a.key).localeCompare(keyOf(b.key))); } });
    return docs.map((d) => d.toString({ indent, lineWidth: 0 }).trimEnd().replace(/^---\n/, "")).join("\n---\n");
  } catch (e) { throw new ToolError(`Could not rewrite this YAML: ${(e as Error).message.split("\n")[0]}`); }
}
export const yamlFormatter = defineTool({
  id: "yaml-formatter", name: "YAML Formatter", category: "developer", alsoIn: ["data"],
  description: "Validate and tidy YAML, optionally sort keys or convert to JSON.",
  keywords: ["yaml", "yml", "format", "validate", "lint", "pretty"],
  accepts: { text: true, mime: ["application/yaml", "text/yaml"] }, processing: "local",
  options: [
    { kind: "select", key: "indent", label: "Indent", default: "2", options: [{ value: "2", label: "2 spaces" }, { value: "4", label: "4 spaces" }] },
    { kind: "boolean", key: "sort", label: "Sort keys A to Z", default: false },
    { kind: "boolean", key: "json", label: "Convert to JSON instead", default: false },
  ],
  async run(input, o) {
    const text = formatYaml(needText(input, "some YAML"), Number(optS(o, "indent")) || 2, optB(o, "sort"), optB(o, "json"));
    return { text, meta: { lines: text.split("\n").length } };
  },
});

export const xmlTools = [xmlFormatter, xmlValidator, yamlFormatter];
