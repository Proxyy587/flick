import { ToolError } from "@flick/core";
import { unsafeNumber } from "../developer";
import { bytesToBase64, defineTool, needText, optB, optS } from "../util";

export interface HttpRequest {
  method: string;
  url: string;
  headers: [string, string][];
  body?: string;
}

/* ---------- shell tokenizer ---------- */

export function shellSplit(src: string): string[] {
  const out: string[] = [];
  let cur = "";
  let has = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (c === "\\") {
      const n = src[i + 1];
      if (n === "\n") { i += 1; continue; }
      if (n === "\r" && src[i + 2] === "\n") { i += 2; continue; }
      cur += n ?? ""; i++; has = true; continue;
    }
    if (c === "'") {
      const j = src.indexOf("'", i + 1);
      if (j < 0) throw new ToolError("A single quote ' is never closed in that command.");
      cur += src.slice(i + 1, j); i = j; has = true; continue;
    }
    if (c === '"') {
      i++;
      for (; i < src.length && src[i] !== '"'; i++) {
        if (src[i] === "\\" && '"\\$`\n'.includes(src[i + 1] ?? "#")) {
          if (src[i + 1] !== "\n") cur += src[i + 1];
          i++;
        } else cur += src[i];
      }
      if (i >= src.length) throw new ToolError('A double quote " is never closed in that command.');
      has = true; continue;
    }
    if (c === "$" && src[i + 1] === "'") {
      i += 2;
      for (; i < src.length && src[i] !== "'"; i++) {
        if (src[i] === "\\") {
          const n = src[++i];
          if (n === "n") cur += "\n";
          else if (n === "t") cur += "\t";
          else if (n === "r") cur += "\r";
          else if (n === "x") { cur += String.fromCharCode(parseInt(src.slice(i + 1, i + 3), 16)); i += 2; }
          else if (n === "u") { cur += String.fromCharCode(parseInt(src.slice(i + 1, i + 5), 16)); i += 4; }
          else cur += n ?? "";
        } else cur += src[i];
      }
      if (i >= src.length) throw new ToolError("A $'...' string is never closed in that command.");
      has = true; continue;
    }
    if (/\s/.test(c)) { if (has) { out.push(cur); cur = ""; has = false; } continue; }
    cur += c; has = true;
  }
  if (has) out.push(cur);
  return out;
}

/* ---------- cURL parser ---------- */

const SHORT_ARG = new Set(["X", "H", "d", "u", "A", "e", "b", "F", "o", "m", "x", "E", "T", "w", "c", "K", "r", "y", "Y", "z", "C", "D", "t", "Q"]);
const LONG_ARG = new Set([
  "request", "header", "data", "data-raw", "data-binary", "data-ascii", "data-urlencode", "user", "user-agent", "referer", "cookie", "url", "json", "form", "form-string",
  "output", "max-time", "connect-timeout", "proxy", "cacert", "cert", "key", "retry", "write-out", "limit-rate", "resolve", "dump-header", "cookie-jar", "upload-file", "config",
  "range", "proxy-user", "capath", "ciphers", "interface", "local-port", "retry-delay", "retry-max-time", "max-redirs", "oauth2-bearer", "aws-sigv4", "expect100-timeout",
]);
const LONG_ALIAS: Record<string, string> = { "data-ascii": "data", "data-binary": "data", "data-raw": "data" };
const SHORT_LONG: Record<string, string> = { X: "request", H: "header", d: "data", u: "user", A: "user-agent", e: "referer", b: "cookie", F: "form", G: "get", I: "head" };

const enc = (s: string) => encodeURIComponent(s).replace(/%20/g, "+");

export function parseCurl(cmd: string): HttpRequest {
  const toks = shellSplit(cmd.trim());
  if (!toks.length) throw new ToolError("Paste a cURL command first.");
  let i = 0;
  if (toks[0] === "$") toks.shift(); // copied with the shell prompt
  if (/(^|\/)curl(\.exe)?$/i.test(toks[0] ?? "")) i = 1;
  else throw new ToolError("That does not look like a cURL command. It should start with curl.");

  let method = "";
  let url = "";
  const headers: [string, string][] = [];
  const data: string[] = [];
  let json: string | undefined;
  let get = false, head = false;
  let user = "";

  const handle = (name: string, value: string | undefined) => {
    const key = LONG_ALIAS[name] ?? name;
    if (((name === "data" || name === "data-binary" || name === "data-ascii" || name === "json") && value!.startsWith("@")) || (name === "data-urlencode" && /^[^=]*@/.test(value!)))
      throw new ToolError(`This command reads the body from a file (${value!.slice(0, 80)}), which cannot be read here. Paste the file's contents in place of the @name.`);
    switch (key) {
      case "request": method = value!.toUpperCase(); break;
      case "header": {
        const idx = value!.indexOf(":");
        if (idx > 0) {
          const v = value!.slice(idx + 1).trim();
          if (v) headers.push([value!.slice(0, idx).trim(), v]);
        }
        break;
      }
      case "data": data.push(value!); break;
      case "data-urlencode": {
        const v = value!;
        const eq = v.indexOf("=");
        data.push(eq < 0 ? enc(v) : (eq === 0 ? "" : v.slice(0, eq) + "=") + enc(v.slice(eq + 1)));
        break;
      }
      case "json": json = value!; break;
      case "user": user = value!; break;
      case "user-agent": headers.push(["User-Agent", value!]); break;
      case "referer": headers.push(["Referer", value!]); break;
      case "cookie": headers.push(["Cookie", value!]); break;
      case "url": if (!url) url = value!; break;
      case "get": get = true; break;
      case "head": head = true; break;
      case "form": case "form-string":
        throw new ToolError("Form uploads (-F / --form) cannot be converted. Use -d with a body instead.");
      default: break;
    }
  };

  for (; i < toks.length; i++) {
    const t = toks[i]!;
    if (t.startsWith("--") && t.length > 2) {
      const eq = t.indexOf("=");
      const name = eq > 0 ? t.slice(2, eq) : t.slice(2);
      let value: string | undefined = eq > 0 ? t.slice(eq + 1) : undefined;
      if (LONG_ARG.has(name) && value === undefined) {
        value = toks[++i];
        if (value === undefined) throw new ToolError(`The option --${name} needs a value.`);
      }
      handle(name, value);
    } else if (t.startsWith("-") && t.length > 1) {
      for (let k = 1; k < t.length; k++) {
        const ch = t[k]!;
        if (SHORT_ARG.has(ch)) {
          let value = t.slice(k + 1);
          if (!value) {
            value = toks[++i] as string;
            if (value === undefined) throw new ToolError(`The option -${ch} needs a value.`);
          }
          handle(SHORT_LONG[ch] ?? ch, value);
          break;
        }
        handle(SHORT_LONG[ch] ?? ch, undefined);
      }
    } else if (!url) url = t;
  }

  if (!url) throw new ToolError("No URL found in that cURL command.");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = "http://" + url;

  const hasHeader = (n: string) => headers.some(([k]) => k.toLowerCase() === n);
  if (user) {
    headers.push(["Authorization", "Basic " + bytesToBase64(new TextEncoder().encode(user))]);
  }
  let body: string | undefined;
  if (json !== undefined) {
    body = [...data, json].join("");
    if (!hasHeader("content-type")) headers.push(["Content-Type", "application/json"]);
    if (!hasHeader("accept")) headers.push(["Accept", "application/json"]);
  } else if (data.length) {
    body = data.join("&");
    if (!get && !hasHeader("content-type")) headers.push(["Content-Type", "application/x-www-form-urlencoded"]);
  }
  if (get && body !== undefined) {
    url += (url.includes("?") ? "&" : "?") + body;
    body = undefined;
  }
  const m = method || (head ? "HEAD" : body !== undefined ? "POST" : "GET");
  return { method: m, url, headers, ...(body !== undefined ? { body } : {}) };
}

/* ---------- request spec parser ---------- */

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "TRACE", "CONNECT"];

export function parseRequestSpec(text: string): HttpRequest {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length && !lines[i]!.trim()) i++;
  if (i >= lines.length) throw new ToolError("Describe the request first, for example: POST https://api.example.com/items");
  const first = lines[i++]!.trim().split(/\s+/);
  let method = "GET";
  let url: string;
  if (first.length >= 2 && /^[A-Za-z]+$/.test(first[0]!)) {
    method = first[0]!.toUpperCase();
    if (!METHODS.includes(method)) throw new ToolError(`"${first[0]}" is not an HTTP method. Start the first line with GET, POST, PUT, PATCH, DELETE and so on.`);
    url = first[1]!;
  } else url = first[0]!;
  if (!/^https?:\/\/\S+$/i.test(url)) throw new ToolError("The first line needs a full URL starting with http:// or https://.");
  const headers: [string, string][] = [];
  for (; i < lines.length; i++) {
    const l = lines[i]!;
    if (!l.trim()) { i++; break; }
    const mm = /^([!#$%&'*+.^_`|~0-9A-Za-z-]+):\s*(.*)$/.exec(l.trim());
    if (!mm) throw new ToolError(`Line ${i + 1} is not a header. Write headers as Name: value, then a blank line before the body.`);
    headers.push([mm[1]!, mm[2]!]);
  }
  const body = lines.slice(i).join("\n").replace(/\s+$/, "");
  return { method, url, headers, ...(body ? { body } : {}) };
}

/* ---------- code generators ---------- */

const lit = (s: string) => JSON.stringify(s);
const indent = (s: string, n: number) => s.split("\n").map((l, k) => (k ? " ".repeat(n) + l : l)).join("\n");
const header = (r: HttpRequest, name: string) => r.headers.find(([k]) => k.toLowerCase() === name)?.[1];
const jsonBody = (r: HttpRequest): unknown | undefined => {
  if (r.body === undefined || !/json/i.test(header(r, "content-type") ?? "") || unsafeNumber(r.body)) return undefined; // huge IDs stay as written
  try { return JSON.parse(r.body); } catch { return undefined; }
};
const jsHeaders = (r: HttpRequest, pad: number) => {
  if (!r.headers.length) return "";
  const p = " ".repeat(pad);
  return `${p}headers: {\n${r.headers.map(([k, v]) => `${p}  ${lit(k)}: ${lit(v)},`).join("\n")}\n${p}},\n`;
};

export function shq(s: string): string {
  return "'" + s.replace(/'/g, "'\\''") + "'";
}
const shqMin = (s: string) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(s) ? s : shq(s));

export function toFetch(r: HttpRequest, style: "await" | "then" = "await"): string {
  const j = jsonBody(r);
  const opts =
    `{\n  method: ${lit(r.method)},\n${jsHeaders(r, 2)}` +
    (r.body !== undefined ? `  body: ${j !== undefined ? `JSON.stringify(${indent(JSON.stringify(j, null, 2), 2)})` : lit(r.body)},\n` : "") +
    "}";
  if (style === "then") return `fetch(${lit(r.url)}, ${opts})\n  .then((response) => response.text())\n  .then((data) => console.log(data))\n  .catch((error) => console.error(error));`;
  return `const response = await fetch(${lit(r.url)}, ${opts});\nconst data = await response.text();\nconsole.log(data);`;
}

export function toAxios(r: HttpRequest): string {
  const j = jsonBody(r);
  return (
    `import axios from "axios";\n\nconst response = await axios({\n  method: ${lit(r.method.toLowerCase())},\n  url: ${lit(r.url)},\n${jsHeaders(r, 2)}` +
    (r.body !== undefined ? `  data: ${j !== undefined ? indent(JSON.stringify(j, null, 2), 2) : lit(r.body)},\n` : "") +
    `});\nconsole.log(response.data);`
  );
}

const pyVal = (v: unknown, lvl = 0): string => {
  const pad = "    ".repeat(lvl + 1), end = "    ".repeat(lvl);
  if (v === null) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return lit(v);
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => pad + pyVal(x, lvl + 1)).join(",\n")},\n${end}]` : "[]";
  const e = Object.entries(v as Record<string, unknown>);
  return e.length ? `{\n${e.map(([k, x]) => `${pad}${lit(k)}: ${pyVal(x, lvl + 1)}`).join(",\n")},\n${end}}` : "{}";
};

export function toPython(r: HttpRequest): string {
  const j = jsonBody(r);
  const fn = ["get", "post", "put", "patch", "delete", "head", "options"].includes(r.method.toLowerCase());
  const args: string[] = [];
  if (!fn) args.push(lit(r.method));
  args.push(lit(r.url));
  if (r.headers.length) args.push(`headers=${pyVal(Object.fromEntries(r.headers), 1)}`);
  if (r.body !== undefined) args.push(j !== undefined ? `json=${pyVal(j, 1)}` : `data=${lit(r.body)}`);
  return `import requests\n\nresponse = requests.${fn ? r.method.toLowerCase() : "request"}(\n${args.map((a) => "    " + a).join(",\n")},\n)\nprint(response.text)`;
}

export function toGo(r: HttpRequest): string {
  const hasBody = r.body !== undefined;
  return (
    `package main\n\nimport (\n\t"fmt"\n\t"io"\n\t"net/http"\n${hasBody ? '\t"strings"\n' : ""})\n\nfunc main() {\n` +
    `\treq, err := http.NewRequest(${lit(r.method)}, ${lit(r.url)}, ${hasBody ? `strings.NewReader(${lit(r.body!)})` : "nil"})\n\tif err != nil {\n\t\tpanic(err)\n\t}\n` +
    r.headers.map(([k, v]) => `\treq.Header.Set(${lit(k)}, ${lit(v)})\n`).join("") +
    `\tresp, err := http.DefaultClient.Do(req)\n\tif err != nil {\n\t\tpanic(err)\n\t}\n\tdefer resp.Body.Close()\n\tdata, _ := io.ReadAll(resp.Body)\n\tfmt.Println(string(data))\n}`
  );
}

const phpStr = (s: string) => "'" + s.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
export function toPhp(r: HttpRequest): string {
  const lines = [`    CURLOPT_URL => ${phpStr(r.url)},`, "    CURLOPT_RETURNTRANSFER => true,"];
  if (r.method === "HEAD") lines.push("    CURLOPT_NOBODY => true,");
  else if (r.method !== "GET") lines.push(`    CURLOPT_CUSTOMREQUEST => ${phpStr(r.method)},`);
  if (r.headers.length) lines.push(`    CURLOPT_HTTPHEADER => [\n${r.headers.map(([k, v]) => `        ${phpStr(`${k}: ${v}`)},`).join("\n")}\n    ],`);
  if (r.body !== undefined) lines.push(`    CURLOPT_POSTFIELDS => ${phpStr(r.body)},`);
  return `<?php\n$ch = curl_init();\ncurl_setopt_array($ch, [\n${lines.join("\n")}\n]);\n$response = curl_exec($ch);\ncurl_close($ch);\necho $response;`;
}

export function toHttpie(r: HttpRequest): string {
  const parts = ["http", ...(r.method === "GET" ? [] : [shqMin(r.method)]), shqMin(r.url), ...r.headers.map(([k, v]) => shqMin(`${k}:${v}`))];
  if (r.body !== undefined) parts.push("--raw", shq(r.body));
  return parts.join(" ");
}

export function toCurl(r: HttpRequest, multiline = true, explicitGet = false): string {
  const parts: string[] = ["curl"];
  if (r.method === "HEAD") parts.push("-I");
  else if (r.method !== "GET" || explicitGet) parts.push("-X " + shqMin(r.method));
  parts.push(shq(r.url));
  for (const [k, v] of r.headers) parts.push("-H " + shq(`${k}: ${v}`));
  if (r.body !== undefined) parts.push("--data-raw " + shq(r.body));
  return parts.join(multiline ? " \\\n  " : " ");
}

/* ---------- tools ---------- */

const SPEC_HELP = "Write METHOD URL on the first line, then headers (Name: value), a blank line and the body.";
const specAccepts = { text: true } as const;

export const curlConverter = defineTool({
  id: "curl-converter", name: "cURL Converter", category: "developer",
  description: "Turn a cURL command into fetch, Axios, Python, Go, PHP or HTTPie code.",
  keywords: ["curl", "convert", "fetch", "axios", "python requests", "go", "php", "httpie", "api"],
  accepts: specAccepts, processing: "local",
  options: [{
    kind: "select", key: "target", label: "Convert to", default: "fetch",
    options: [
      { value: "fetch", label: "JavaScript (fetch)" }, { value: "axios", label: "JavaScript (Axios)" }, { value: "python", label: "Python (requests)" },
      { value: "go", label: "Go (net/http)" }, { value: "php", label: "PHP (cURL)" }, { value: "httpie", label: "HTTPie" },
    ],
  }],
  async run(input, o) {
    const r = parseCurl(needText(input, "a cURL command"));
    const t = optS(o, "target");
    const text = t === "axios" ? toAxios(r) : t === "python" ? toPython(r) : t === "go" ? toGo(r) : t === "php" ? toPhp(r) : t === "httpie" ? toHttpie(r) : toFetch(r);
    return { text, meta: { method: r.method, headers: r.headers.length } };
  },
});

export const curlGenerator = defineTool({
  id: "curl-generator", name: "cURL Generator", category: "developer",
  description: `Build a cURL command from a request. ${SPEC_HELP}`,
  keywords: ["curl", "generate", "request", "command", "http", "api"],
  accepts: specAccepts, processing: "local",
  options: [
    { kind: "boolean", key: "multiline", label: "One option per line", default: true },
    { kind: "boolean", key: "explicitGet", label: "Always include -X, even for GET", default: false },
  ],
  async run(input, o) {
    const r = parseRequestSpec(needText(input, "a request"));
    return { text: toCurl(r, optB(o, "multiline"), optB(o, "explicitGet")) };
  },
});

export const fetchCodeGenerator = defineTool({
  id: "fetch-code-generator", name: "fetch() Code Generator", category: "developer",
  description: `Build JavaScript fetch() code from a request. ${SPEC_HELP}`,
  keywords: ["fetch", "javascript", "request", "code", "http", "api"],
  accepts: specAccepts, processing: "local",
  options: [{ kind: "select", key: "style", label: "Style", default: "await", options: [{ value: "await", label: "async / await" }, { value: "then", label: ".then() chain" }] }],
  async run(input, o) {
    return { text: toFetch(parseRequestSpec(needText(input, "a request")), optS(o, "style") === "then" ? "then" : "await") };
  },
});

export const axiosCodeGenerator = defineTool({
  id: "axios-code-generator", name: "Axios Code Generator", category: "developer",
  description: `Build Axios code from a request. ${SPEC_HELP}`,
  keywords: ["axios", "javascript", "request", "code", "http", "api"],
  accepts: specAccepts, processing: "local", options: [],
  async run(input) { return { text: toAxios(parseRequestSpec(needText(input, "a request"))) }; },
});

export const httpieGenerator = defineTool({
  id: "httpie-command-generator", name: "HTTPie Command Generator", category: "developer",
  description: `Build an HTTPie command from a request. ${SPEC_HELP}`,
  keywords: ["httpie", "http", "command", "request", "cli", "api"],
  accepts: specAccepts, processing: "local", options: [],
  async run(input) { return { text: toHttpie(parseRequestSpec(needText(input, "a request"))) }; },
});

export const devBCurlTools = [curlConverter, curlGenerator, fetchCodeGenerator, axiosCodeGenerator, httpieGenerator];
