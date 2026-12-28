import { ToolError } from "@flick/core";
import YAML from "yaml";
import { bigDigits, cellString, parseJsonExact, toJson } from "./more/data-lib";
import { htmlDecode } from "./more/dev-a-codec";
import { base64ToBytes, bytesToBase64, defineTool, getText, needText, optB, optS, optN, toHex } from "./util";

export function parseCsv(src: string, delim = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false, opened = 0, literalUntil = -1;
  for (let i = src.charCodeAt(0) === 0xfeff ? 1 : 0; i < src.length; i++) {
    const c = src[i]!;
    if (q) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; continue; }
        q = false;
        let j = i + 1;
        while (src[j] !== delim && (src[j] === " " || src[j] === "\t")) j++;
        if (j >= src.length || src[j] === delim || src[j] === "\n" || src[j] === "\r") i = j - 1;
        // Text follows the closing quote, as in "a" b: the quotes are part of the value, so keep them.
        else { cell = src.slice(opened, i + 1); literalUntil = i; }
      } else cell += c;
    } else if (c === '"' && cell === "" && i > literalUntil) { q = true; opened = i; }
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (q) throw new ToolError("A quoted value is never closed. Check for a missing \" in the data.");
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}
export const csvCell = (v: unknown, d: string) => {
  const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /["\n\r]/.test(s) || s.includes(d) ? `"${s.replace(/"/g, '""')}"` : s;
};
const sortKeys = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sortKeys(x)]))
  : v;
/** First whole number in JSON text that a JavaScript number cannot hold exactly (IDs, snowflakes), if any. */
export function unsafeNumber(json: string): string | undefined {
  const bare = json.replace(/"[^"\\]*(?:\\[\s\S][^"\\]*)*"/g, '""');
  for (const m of bare.matchAll(/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g))
    if (!/[.eE]/.test(m[0]) && !Number.isSafeInteger(Number(m[0]))) return m[0];
  return undefined;
}
/** Turns a stack or string-length overflow on hostile input into a readable message. */
export function guardDepth<T>(fn: () => T): T {
  try { return fn(); }
  catch (e) { if (e instanceof RangeError) throw new ToolError("This is nested too deeply or too large to process."); throw e; }
}
/** Keeps every digit of long numbers (see data-lib); print the result with toJson. */
const parseJson = (s: string) => parseJsonExact(s.replace(/^\uFEFF/, ""));
const mapDeep = (v: unknown, leaf: (x: unknown) => unknown): unknown =>
  Array.isArray(v) ? v.map((x) => mapDeep(x, leaf))
  : v && typeof v === "object" && !(v instanceof Date) && !(v instanceof Uint8Array) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapDeep(x, leaf)]))
  : leaf(v);

export const jsonFormatter = defineTool({
  id: "json-formatter", name: "JSON Formatter", category: "developer",
  description: "Format, minify and validate JSON.", keywords: ["json", "pretty", "beautify", "minify", "validate", "lint"],
  accepts: { text: true, mime: ["application/json"] }, processing: "local",
  options: [
    { kind: "select", key: "mode", label: "Action", default: "format", options: [{ value: "format", label: "Format" }, { value: "minify", label: "Minify" }, { value: "validate", label: "Validate only" }] },
    { kind: "select", key: "indent", label: "Indent", default: "2", options: [{ value: "2", label: "2 spaces" }, { value: "4", label: "4 spaces" }, { value: "tab", label: "Tab" }] },
    { kind: "boolean", key: "sort", label: "Sort keys", default: false },
  ],
  async run(input, o) {
    const src = needText(input, "some JSON");
    let v = parseJson(src);
    if (optB(o, "sort")) v = guardDepth(() => sortKeys(v));
    const mode = optS(o, "mode");
    const kind = Array.isArray(v) ? `array of ${v.length}` : v && typeof v === "object" ? `object with ${Object.keys(v).length} keys` : bigDigits(v) ? "number" : typeof v;
    if (mode === "validate") return { text: "Valid JSON.", meta: { type: kind } as Record<string, string | number>, view: { kind: "verdict", tone: "good", title: "This JSON is valid", detail: `It is ${/^(array|object)/.test(kind) ? `an ${kind}` : `a ${kind}`}.` } };
    const indent = optS(o, "indent") === "tab" ? "\t" : Number(optS(o, "indent"));
    const text = guardDepth(() => toJson(v, mode === "minify" ? undefined : indent));
    return { text, meta: { type: kind, size: `${text.length} chars` } as Record<string, string | number> };
  },
});

export const jsonToCsv = defineTool({
  id: "json-to-csv", name: "JSON to CSV", category: "data", alsoIn: ["developer"],
  description: "Turn a JSON array of objects into CSV.", keywords: ["convert", "spreadsheet", "table", "excel"],
  accepts: { text: true, mime: ["application/json"] }, processing: "local",
  options: [{ kind: "select", key: "delimiter", label: "Delimiter", default: ",", options: [{ value: ",", label: "Comma" }, { value: ";", label: "Semicolon" }, { value: "\t", label: "Tab" }] }],
  async run(input, o) {
    let v = parseJson(needText(input, "some JSON"));
    if (!Array.isArray(v)) v = [v];
    const rows = v as Record<string, unknown>[];
    if (rows.some((r) => r === null || typeof r !== "object" || Array.isArray(r))) throw new ToolError("Expected an array of objects, like [{\"a\":1}].");
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    if (!cols.length) throw new ToolError("There is nothing to convert: the array has no fields.");
    const d = optS(o, "delimiter");
    const text = [cols.map((c) => csvCell(c, d)).join(d), ...rows.map((r) => cols.map((c) => csvCell(Object.prototype.hasOwnProperty.call(r, c) ? cellString(r[c]) : "", d)).join(d))].join("\n");
    return { text, meta: { rows: rows.length, columns: cols.length } };
  },
});

export const csvToJson = defineTool({
  id: "csv-to-json", name: "CSV to JSON", category: "data", alsoIn: ["developer"],
  description: "Turn CSV rows into a JSON array.", keywords: ["convert", "spreadsheet", "table", "parse"],
  accepts: { text: true, mime: ["text/csv"] }, processing: "local",
  options: [
    { kind: "select", key: "delimiter", label: "Delimiter", default: ",", options: [{ value: ",", label: "Comma" }, { value: ";", label: "Semicolon" }, { value: "\t", label: "Tab" }] },
    { kind: "boolean", key: "header", label: "First row is a header", default: true },
  ],
  async run(input, o) {
    const rows = parseCsv(needText(input, "some CSV"), optS(o, "delimiter"));
    if (!rows.length) throw new ToolError("No rows found.");
    let out: unknown[] = rows;
    if (optB(o, "header")) {
      // Every cell must survive: name blank or extra columns, and number repeated headers.
      const width = rows.reduce((w, r) => Math.max(w, r.length), 0), used = new Set<string>();
      const names = Array.from({ length: width }, (_, i) => {
        const base = rows[0]![i] || `column_${i + 1}`;
        let n = base;
        for (let k = 2; used.has(n); k++) n = `${base}_${k}`;
        used.add(n);
        return n;
      });
      out = rows.slice(1).map((r) => Object.fromEntries(names.map((h, i) => [h, r[i] ?? ""])));
    }
    return { text: JSON.stringify(out, null, 2), meta: { rows: out.length } };
  },
});

export const base64 = defineTool({
  id: "base64", name: "Base64 Encode / Decode", category: "developer",
  description: "Encode text to Base64 or decode it back. UTF-8 safe.", keywords: ["base64", "encode", "decode", "atob", "btoa"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "mode", label: "Action", default: "encode", options: [{ value: "encode", label: "Encode" }, { value: "decode", label: "Decode" }] },
    { kind: "boolean", key: "urlsafe", label: "URL-safe alphabet", default: false },
  ],
  async run(input, o) {
    const src = getText(input);
    if (!src) throw new ToolError("Add some text first.");
    const url = optB(o, "urlsafe");
    if (optS(o, "mode") === "encode") {
      let t = bytesToBase64(new TextEncoder().encode(src));
      if (url) t = t.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      return { text: t, meta: { length: t.length } };
    }
    let bytes: Uint8Array;
    try {
      let s = src.trim().replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
      while (s.length % 4) s += "=";
      bytes = base64ToBytes(s);
    } catch {
      throw new ToolError("That is not valid Base64 text. Check for missing or extra characters.");
    }
    try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) }; }
    catch { throw new ToolError("This is valid Base64, but it holds a file, not text. Use Base64 Decoder and choose Downloadable file."); }
  },
});

export const urlEncoder = defineTool({
  id: "url-encoder", name: "URL Encode / Decode", category: "developer",
  description: "Percent-encode or decode URLs and query values.", keywords: ["url", "uri", "percent", "encode", "decode", "query"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "mode", label: "Action", default: "encode", options: [{ value: "encode", label: "Encode" }, { value: "decode", label: "Decode" }] },
    { kind: "select", key: "scope", label: "Scope", default: "component", options: [{ value: "component", label: "Value (encodeURIComponent)" }, { value: "full", label: "Whole URL (encodeURI)" }] },
  ],
  async run(input, o) {
    const s = needText(input);
    const full = optS(o, "scope") === "full";
    try {
      return { text: optS(o, "mode") === "encode" ? (full ? encodeURI(s) : encodeURIComponent(s)) : (full ? decodeURI(s) : decodeURIComponent(s)) };
    } catch { throw new ToolError(optS(o, "mode") === "encode" ? "This text contains half of an emoji or other broken character, so it cannot be encoded." : "This text has a broken % sequence and cannot be decoded."); }
  },
});

export const htmlEntities = defineTool({
  id: "html-entities", name: "HTML Entities", category: "developer", alsoIn: ["text"],
  description: "Escape or unescape HTML entities.", keywords: ["html", "escape", "unescape", "entities", "amp", "encode"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "mode", label: "Action", default: "encode", options: [{ value: "encode", label: "Encode" }, { value: "decode", label: "Decode" }] },
    { kind: "boolean", key: "nonAscii", label: "Also encode non-ASCII", default: false },
  ],
  async run(input, o) {
    const s = getText(input);
    if (!s) throw new ToolError("Add some text first.");
    if (optS(o, "mode") === "encode") {
      let t = s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
      if (optB(o, "nonAscii")) t = [...t].map((c) => (c.codePointAt(0)! > 127 ? `&#${c.codePointAt(0)};` : c)).join("");
      return { text: t };
    }
    return { text: htmlDecode(s) };
  },
});

export const uuidGenerator = defineTool({
  id: "uuid-generator", name: "UUID Generator", category: "developer", alsoIn: ["security"],
  description: "Generate random v4 or time-ordered v7 UUIDs.", keywords: ["uuid", "guid", "random", "id", "v4", "v7"],
  accepts: {}, processing: "local",
  options: [
    { kind: "number", key: "count", label: "How many", default: 5, min: 1, max: 5000 },
    { kind: "select", key: "version", label: "Version", default: "4", options: [{ value: "4", label: "v4 (random)" }, { value: "7", label: "v7 (time-ordered)" }] },
    { kind: "boolean", key: "upper", label: "Uppercase", default: false },
    { kind: "boolean", key: "hyphens", label: "Hyphens", default: true },
    { kind: "select", key: "wrap", label: "Wrap each in", default: "none", options: [{ value: "none", label: "Nothing" }, { value: "double", label: 'Double quotes "…"' }, { value: "single", label: "Single quotes \'…\'" }, { value: "braces", label: "Braces {…} (GUID style)" }] },
    { kind: "select", key: "sep", label: "Separate with", default: "newline", options: [{ value: "newline", label: "New line" }, { value: "comma", label: "Comma" }, { value: "commanl", label: "Comma and new line" }] },
  ],
  async run(_i, o) {
    const n = Math.min(5000, Math.max(1, Math.floor(optN(o, "count")) || 1));
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      const b = crypto.getRandomValues(new Uint8Array(16));
      if (optS(o, "version") === "7") {
        const t = BigInt(Date.now());
        for (let k = 0; k < 6; k++) b[k] = Number((t >> BigInt(8 * (5 - k))) & 0xffn);
        b[6] = (b[6]! & 0x0f) | 0x70;
      } else b[6] = (b[6]! & 0x0f) | 0x40;
      b[8] = (b[8]! & 0x3f) | 0x80;
      const h = toHex(b);
      let u = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
      if (!optB(o, "hyphens")) u = u.replace(/-/g, "");
      u = optB(o, "upper") ? u.toUpperCase() : u;
      const w = optS(o, "wrap"); out.push(w === "double" ? `"${u}"` : w === "single" ? `'${u}'` : w === "braces" ? `{${u}}` : u);
    }
    const sp = optS(o, "sep"); return { text: out.join(sp === "comma" ? ", " : sp === "commanl" ? ",\n" : "\n"), meta: { count: n } };
  },
});

export const hashGenerator = defineTool({
  id: "hash-generator", name: "Hash Generator", category: "security", alsoIn: ["developer"],
  description: "SHA-1, SHA-256, SHA-384 and SHA-512 hashes of text.", keywords: ["hash", "sha", "sha256", "checksum", "digest"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "boolean", key: "upper", label: "Uppercase hex", default: false }],
  async run(input, o) {
    const data = new TextEncoder().encode(getText(input));
    const lines: string[] = [];
    for (const a of ["SHA-1", "SHA-256", "SHA-384", "SHA-512"]) {
      const h = toHex(new Uint8Array(await crypto.subtle.digest(a, data)));
      lines.push(`${a.padEnd(8)} ${optB(o, "upper") ? h.toUpperCase() : h}`);
    }
    return { text: lines.join("\n"), meta: { bytes: data.length } };
  },
});

const b64url = (s: string) => {
  let t = s.replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4) t += "=";
  return new TextDecoder().decode(base64ToBytes(t));
};
export const jwtDecoder = defineTool({
  id: "jwt-decoder", name: "JWT Decoder", category: "developer", alsoIn: ["security"],
  description: "Read the header and payload of a JSON Web Token. Does not verify the signature.", keywords: ["jwt", "token", "bearer", "claims", "auth"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const parts = needText(input, "a token").trim().replace(/^Bearer\s+/i, "").split(".");
    if (parts.length === 5) throw new ToolError("This is an encrypted token (JWE). Its contents cannot be read without the key.");
    if (parts.length !== 3) throw new ToolError("A JWT has three parts separated by dots.");
    try {
      const header = JSON.parse(b64url(parts[0]!)), payload = parseJsonExact(b64url(parts[1]!)) as Record<string, any>;
      const meta: Record<string, string | number> = { alg: String(header.alg ?? "?"), signature: "not verified" };
      for (const k of ["iat", "nbf", "exp"] as const)
        if (typeof payload[k] === "number") meta[k] = Math.abs(payload[k]) <= 8.64e12 ? new Date(payload[k] * 1000).toISOString() : "not a readable date";
      if (typeof payload.exp === "number") meta.expired = payload.exp * 1000 < Date.now() ? "yes" : "no";
      return { text: `// header\n${JSON.stringify(header, null, 2)}\n\n// payload\n${toJson(payload, 2)}`, meta };
    } catch { throw new ToolError("The header or payload is not valid Base64URL JSON."); }
  },
});

const clip = (s: string) => (s.length > 500 ? s.slice(0, 500) + "…" : s);
export const regexTester = defineTool({
  id: "regex-tester", name: "Regex Tester", category: "developer", alsoIn: ["text"],
  description: "Test a JavaScript regular expression and list every match with its groups.", keywords: ["regex", "regexp", "pattern", "match", "capture"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "text", key: "pattern", label: "Pattern", default: "", placeholder: "(\\w+)@(\\w+)\\.com" },
    { kind: "text", key: "flags", label: "Flags", default: "g", placeholder: "gimsu" },
  ],
  async run(input, o) {
    const src = getText(input);
    const pattern = optS(o, "pattern");
    if (!pattern) throw new ToolError("Enter a pattern first.");
    if (src.length > 1_000_000) throw new ToolError("Text is over 1 MB. Regex testing is limited to keep the app responsive.");
    let re: RegExp;
    try { re = new RegExp(pattern, [...new Set(optS(o, "flags"))].join("").replace(/[^dgimsuvy]/g, "")); }
    catch (e) { throw new ToolError(`Invalid pattern: ${(e as Error).message}`); }
    const flagsG = re.global ? re : new RegExp(re.source, re.flags + "g");
    const lines: string[] = []; let n = 0;
    for (const m of src.matchAll(flagsG)) {
      n++;
      if (n <= 500) lines.push(`#${n} @${m.index}  ${clip(JSON.stringify(m[0]))}${m.length > 1 ? "  groups: " + clip(JSON.stringify(m.slice(1))) : ""}${m.groups ? "  named: " + clip(JSON.stringify(m.groups)) : ""}`);
    }
    return { text: n ? lines.join("\n") + (n > 500 ? `\n… ${n - 500} more` : "") : "No matches.", meta: { matches: n } };
  },
});

export const timestampConverter = defineTool({
  id: "timestamp-converter", name: "Timestamp Converter", category: "developer", alsoIn: ["utilities"],
  description: "Convert between Unix timestamps and readable dates.", keywords: ["unix", "epoch", "time", "date", "iso", "timestamp"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const s = (getText(input).trim() || String(Math.floor(Date.now() / 1000)));
    let d: Date, read = "a date";
    if (/^-?\d+(\.\d+)?$/.test(s)) {
      const n = Number(s), a = Math.abs(n);
      const [unit, ms] = a < 1e11 ? ["seconds", n * 1000] : a < 1e14 ? ["milliseconds", n] : a < 1e17 ? ["microseconds", n / 1e3] : ["nanoseconds", n / 1e6];
      d = new Date(ms as number); read = unit as string;
    } else {
      d = new Date(s);
      // JavaScript silently rolls 2024-02-30 over into March.
      const ymd = /^(\d{4})-(\d\d)-(\d\d)/.exec(s);
      if (ymd && Number(ymd[3]) > new Date(Date.UTC(Number(ymd[1]), Number(ymd[2]), 0)).getUTCDate()) d = new Date(NaN);
    }
    if (Number.isNaN(d.getTime())) throw new ToolError("Could not read that as a Unix time or a date. Try 1700000000 or 2024-05-01T12:00:00Z.");
    return { text: [`Seconds       ${Math.floor(d.getTime() / 1000)}`, `Milliseconds  ${d.getTime()}`, `ISO 8601      ${d.toISOString()}`, `UTC           ${d.toUTCString()}`, `Local         ${d.toString()}`].join("\n"), meta: { "read as": read } };
  },
});

export function lineDiff(a: string[], b: string[]): string[] {
  const n = a.length, m = b.length, w = m + 1;
  const dp = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i * w + j] = a[i] === b[j] ? dp[(i + 1) * w + j + 1]! + 1 : Math.max(dp[(i + 1) * w + j]!, dp[i * w + j + 1]!);
  const out: string[] = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push("  " + a[i]); i++; j++; }
    else if (dp[(i + 1) * w + j]! >= dp[i * w + j + 1]!) out.push("- " + a[i++]);
    else out.push("+ " + b[j++]);
  }
  while (i < n) out.push("- " + a[i++]);
  while (j < m) out.push("+ " + b[j++]);
  return out;
}
export const textDiff = defineTool({
  id: "text-diff", name: "Text Diff", category: "developer", alsoIn: ["text"],
  description: "Compare two texts line by line. Separate them with a line containing only ===.", keywords: ["diff", "compare", "difference", "changes"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "boolean", key: "ignoreSpace", label: "Ignore trailing spaces", default: false }],
  async run(input, o) {
    const parts = getText(input).split(/\r?\n===\r?\n/);
    if (parts.length !== 2) throw new ToolError("Put the two texts in the box with a line containing only === between them.");
    const prep = (s: string) => s.split(/\r?\n/).map((l) => (optB(o, "ignoreSpace") ? l.trimEnd() : l));
    const a = prep(parts[0]!), b = prep(parts[1]!);
    if (a.length * b.length > 25_000_000) throw new ToolError("These texts are too large to compare. Try fewer than 5000 lines each.");
    const d = lineDiff(a, b);
    return { text: d.join("\n"), meta: { added: d.filter((l) => l.startsWith("+ ")).length, removed: d.filter((l) => l.startsWith("- ")).length } };
  },
});

export const yamlJson = defineTool({
  id: "yaml-json", name: "YAML ⇄ JSON", category: "developer", alsoIn: ["data"],
  description: "Convert YAML to JSON or JSON to YAML.", keywords: ["yaml", "yml", "json", "convert", "config"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "select", key: "mode", label: "Direction", default: "y2j", options: [{ value: "y2j", label: "YAML → JSON" }, { value: "j2y", label: "JSON → YAML" }] }],
  async run(input, o) {
    const s = needText(input);
    try {
      if (optS(o, "mode") === "y2j") {
        const v = mapDeep(YAML.parse(s, { intAsBigInt: true }), (x) => (typeof x !== "bigint" ? x : Number.isSafeInteger(Number(x)) ? Number(x) : `\u0001n:${x}`));
        return { text: toJson(v, 2) };
      }
      const v = mapDeep(parseJsonExact(s), (x) => { const d = bigDigits(x); return d !== null && /^-?\d+$/.test(d) ? BigInt(d) : d !== null ? Number(d) : x; });
      return { text: YAML.stringify(v).trimEnd() };
    } catch (e) { throw new ToolError(`Could not convert: ${(e as Error).message.split("\n")[0]}`); }
  },
});

export const developerTools = [jsonFormatter, jsonToCsv, csvToJson, base64, urlEncoder, htmlEntities, uuidGenerator, hashGenerator, jwtDecoder, regexTester, timestampConverter, textDiff, yamlJson];
