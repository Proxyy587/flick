import { ToolError } from "@flick/core";
import { defineTool, needText, optB, optS } from "../util";

export function safeDecode(s: string, plusAsSpace = false): string {
  try { return decodeURIComponent(plusAsSpace ? s.replace(/\+/g, " ") : s); }
  catch { throw new ToolError("That has a broken percent code (a % not followed by two hex digits, or invalid UTF-8)."); }
}
export function parseQuery(q: string): [string, string][] {
  if (!q.includes("?") && /^\s*(?:[a-z][a-z0-9+.-]*:\/\/|\/)/i.test(q)) return [];
  let t = q.trim();
  // Drop what is before "?" only when it is an address, not part of a bare query such as q=why?&n=1.
  if (/^(?:[a-z][a-z0-9+.-]*:\/\/|\/)/i.test(t) || !/^[^?]*[=&]/.test(t)) t = t.replace(/^[^?]*\?/, "");
  const s = t.replace(/#.*$/, "").replace(/^\?/, "");
  if (!s) return [];
  return s.split("&").filter(Boolean).map((p) => {
    const i = p.indexOf("=");
    return i < 0 ? [safeDecode(p, true), ""] : [safeDecode(p.slice(0, i), true), safeDecode(p.slice(i + 1), true)];
  });
}
export function toUrl(s: string): URL {
  const t = s.trim();
  // "localhost:3000" and "example.com:8080" parse as a made-up scheme, so treat host:port as a web address.
  const hostPort = /^[^/?#:]+:\d+(?:[/?#]|$)/.test(t);
  if (!hostPort) try { return new URL(t); } catch { /* try adding a scheme */ }
  if (hostPort || !/^[a-z][a-z0-9+.-]*:/i.test(t)) {
    try { const u = new URL("https://" + t.replace(/^\/\//, "")); if (u.hostname.includes(".") || u.hostname === "localhost") return u; } catch { /* fall through */ }
  }
  throw new ToolError(`"${t.length > 60 ? t.slice(0, 60) + "..." : t}" does not look like a web address. Try https://example.com/page`);
}

/* ---------- URL decoder ---------- */
export const urlDecoder = defineTool({
  id: "url-decoder", name: "URL Decoder", category: "developer",
  description: "Decode %XX percent-encoding and optionally list the query parameters.",
  keywords: ["url", "decode", "percent", "uri", "unescape", "query"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "boolean", key: "plus", label: "Treat + as a space", default: false },
    { kind: "boolean", key: "query", label: "Also list the query parameters", default: true },
  ],
  async run(input, o) {
    const s = needText(input, "a URL or encoded text").trim();
    let text = safeDecode(s, optB(o, "plus"));
    if (optB(o, "query") && s.includes("?")) {
      const ps = parseQuery(s);
      if (ps.length) text += `\n\nQuery parameters (${ps.length}):\n` + ps.map(([k, v]) => `  ${k} = ${v}`).join("\n");
    }
    return { text };
  },
});

/* ---------- URL parser ---------- */
export function describeUrl(u: URL): string {
  const rows: [string, string][] = [
    ["Protocol", u.protocol.replace(":", "")], ["Username", u.username], ["Password", u.password ? "(set)" : ""], ["Host", u.host], ["Hostname", u.hostname],
    ["Port", u.port || "(default)"], ["Path", u.pathname], ["Query", u.search], ["Fragment", u.hash], ["Origin", u.origin],
  ];
  const lines = rows.filter(([, v]) => v !== "").map(([k, v]) => `${k.padEnd(9)}: ${v}`);
  const ps = parseQuery(u.search);
  if (ps.length) lines.push("", `Query parameters (${ps.length}):`, ...ps.map(([k, v]) => `  ${k} = ${v}`));
  return lines.join("\n");
}
export const urlParser = defineTool({
  id: "url-parser", name: "URL Parser", category: "developer",
  description: "Split a URL into protocol, host, port, path, query parameters and fragment.",
  keywords: ["url", "parse", "host", "path", "query", "fragment", "protocol", "hostname"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) { const u = toUrl(needText(input, "a URL")); return { text: describeUrl(u), meta: { host: u.hostname } }; },
});

/* ---------- Cleaners ---------- */
export const TRACKING = ["fbclid", "gclid", "dclid", "gbraid", "wbraid", "msclkid", "yclid", "twclid", "ttclid", "li_fat_id", "igshid", "igsh", "mc_cid", "mc_eid", "_ga", "_gl", "mkt_tok", "vero_id", "s_cid", "oly_enc_id", "oly_anon_id", "__s", "_hsenc", "_hsmi", "hsa_acc", "hsa_cam", "ref_src", "ref_url"];
const isUtm = (k: string) => /^utm_/i.test(k);
/** Remove matching query params, keeping every other pair exactly as written. */
export function stripParams(url: string, drop: (key: string) => boolean, removeHash = false): { url: string; removed: string[] } {
  const hashAt = url.indexOf("#");
  let hash = hashAt >= 0 ? url.slice(hashAt) : "", rest = hashAt >= 0 ? url.slice(0, hashAt) : url;
  if (removeHash) hash = "";
  const q = rest.indexOf("?");
  if (q < 0) return { url: rest + hash, removed: [] };
  const base = rest.slice(0, q), removed: string[] = [], keep: string[] = [];
  for (const pair of rest.slice(q + 1).split("&")) {
    if (!pair) continue;
    const key = pair.split("=")[0]!;
    let k = key; try { k = decodeURIComponent(key); } catch { /* raw key */ }
    if (drop(k.toLowerCase())) removed.push(k); else keep.push(pair);
  }
  return { url: base + (keep.length ? "?" + keep.join("&") : "") + hash, removed };
}
function cleanLines(src: string, drop: (k: string) => boolean, removeHash: boolean) {
  const lines = src.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw new ToolError("Add one or more links first.");
  let total = 0;
  const out = lines.map((l, i) => {
    if (/\s/.test(l)) throw new ToolError(`Line ${i + 1} has spaces in it, so it is not a single link.`);
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(l) && !/^[^\s/?#]+\.[^\s/?#]+/.test(l)) throw new ToolError(`Line ${i + 1} does not look like a link.`);
    const r = stripParams(l, drop, removeHash); total += r.removed.length; return r.url;
  });
  return { text: out.join("\n"), total, links: lines.length };
}
export const urlCleaner = defineTool({
  id: "url-cleaner", name: "URL Cleaner", category: "developer", alsoIn: ["security", "social"],
  description: "Strip tracking parameters (utm_, fbclid, gclid and more) from links.",
  keywords: ["url", "clean", "tracking", "utm", "fbclid", "gclid", "privacy", "strip"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "boolean", key: "hash", label: "Also remove the #fragment", default: false },
    { kind: "text", key: "extra", label: "Extra parameters to remove (comma separated)", default: "", placeholder: "ref, source" },
  ],
  async run(input, o) {
    const extra = new Set(optS(o, "extra").split(/[,\s]+/).map((s) => s.toLowerCase()).filter(Boolean));
    const track = new Set(TRACKING);
    const r = cleanLines(needText(input, "a link"), (k) => isUtm(k) || track.has(k) || extra.has(k), optB(o, "hash"));
    return { text: r.text, meta: { links: r.links, removed: r.total } };
  },
});
export const utmCleaner = defineTool({
  id: "utm-cleaner", name: "UTM Cleaner", category: "developer", alsoIn: ["social", "business"],
  description: "Remove utm_source, utm_medium and other utm_ parameters from links.",
  keywords: ["utm", "clean", "remove", "campaign", "tracking", "links"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const r = cleanLines(needText(input, "a link"), isUtm, false);
    return { text: r.text, meta: { links: r.links, removed: r.total } };
  },
});

/* ---------- Query string builder / parser ---------- */
export function buildQuery(src: string, plus: boolean): string {
  const pairs: string[] = [];
  src.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const m = /^([^=:]+?)\s*[=:]\s*(.*)$/.exec(line);
    if (!m) throw new ToolError(`Line ${i + 1} needs a name and a value, like city=Paris.`);
    const enc = (s: string) => { if (/\p{Surrogate}/u.test(s)) throw new ToolError(`Line ${i + 1} has a broken character that cannot be encoded.`); const e = encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase()); return plus ? e.replace(/%20/g, "+") : e; };
    pairs.push(`${enc(m[1]!.trim())}=${enc(m[2]!)}`);
  });
  if (!pairs.length) throw new ToolError("Add at least one line like name=value.");
  return pairs.join("&");
}
export const queryStringBuilder = defineTool({
  id: "query-string-builder", name: "Query String Builder", category: "developer",
  description: "Turn name=value lines into a correctly encoded ?query=string.",
  keywords: ["query string", "build", "params", "encode", "url", "?key=value", "get"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "text", key: "base", label: "Web address to put it on (optional)", default: "", placeholder: "https://example.com/search" },
    { kind: "boolean", key: "plus", label: "Write spaces as + instead of %20", default: false },
  ],
  async run(input, o) {
    const qs = buildQuery(needText(input, "lines like name=value"), optB(o, "plus"));
    const base = optS(o, "base").trim();
    let text = "?" + qs;
    if (base) { const h = base.indexOf("#"); const b = h >= 0 ? base.slice(0, h) : base; text = b + (b.includes("?") ? "&" + qs : "?" + qs) + (h >= 0 ? base.slice(h) : ""); }
    return { text, meta: { params: qs.split("&").length } };
  },
});
export const queryStringParser = defineTool({
  id: "query-string-parser", name: "Query String Parser", category: "developer",
  description: "Split a ?query=string or full URL into decoded name and value pairs.",
  keywords: ["query string", "parse", "params", "decode", "url", "get parameters"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "select", key: "format", label: "Show as", default: "list", options: [{ value: "list", label: "List" }, { value: "json", label: "JSON" }] }],
  async run(input, o) {
    const src = needText(input, "a query string or URL");
    const ps = parseQuery(src);
    if (!ps.length) throw new ToolError("No query parameters found. They look like ?name=value&other=1");
    if (optS(o, "format") === "json") {
      const obj = Object.create(null) as Record<string, string | string[]>;
      for (const [k, v] of ps) { const c = obj[k]; obj[k] = c === undefined ? v : Array.isArray(c) ? [...c, v] : [c, v]; }
      return { text: JSON.stringify(obj, null, 2), meta: { params: ps.length } };
    }
    return { text: ps.map(([k, v]) => `${k} = ${v}`).join("\n"), meta: { params: ps.length } };
  },
});

/* ---------- UTM link builder ---------- */
export function buildUtmLink(base: string, utm: Record<string, string>, lower: boolean): string {
  const u = toUrl(base);
  for (const k of [...u.searchParams.keys()]) if (isUtm(k)) u.searchParams.delete(k);
  for (const [k, v] of Object.entries(utm)) { const val = lower ? v.trim().toLowerCase() : v.trim(); if (val) u.searchParams.set(`utm_${k}`, val); }
  return u.toString();
}
export const utmLinkBuilder = defineTool({
  id: "utm-link-builder", name: "UTM Link Builder", category: "developer", alsoIn: ["business", "social"],
  description: "Add utm_source, medium and campaign tags to a link for campaign tracking.",
  keywords: ["utm", "campaign", "link", "analytics", "tracking", "marketing", "builder"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "text", key: "source", label: "Source (where it is posted, e.g. newsletter)", default: "" },
    { kind: "text", key: "medium", label: "Medium (e.g. email, social, cpc)", default: "" },
    { kind: "text", key: "campaign", label: "Campaign name", default: "" },
    { kind: "text", key: "term", label: "Term (paid keyword, optional)", default: "" },
    { kind: "text", key: "content", label: "Content (to tell links apart, optional)", default: "" },
    { kind: "boolean", key: "lower", label: "Make everything lowercase", default: true },
  ],
  async run(input, o) {
    const source = optS(o, "source").trim();
    if (!source) throw new ToolError("Fill in at least the Source (where the link will be posted).");
    const text = buildUtmLink(needText(input, "the page address"), { source, medium: optS(o, "medium"), campaign: optS(o, "campaign"), term: optS(o, "term"), content: optS(o, "content") }, optB(o, "lower"));
    return { text };
  },
});

export const urlTools = [urlDecoder, urlParser, urlCleaner, utmCleaner, queryStringBuilder, queryStringParser, utmLinkBuilder];
