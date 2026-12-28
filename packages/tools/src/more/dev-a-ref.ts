import { ToolError, type ToolOutput } from "@flick/core";
import { defineTool, getText, optS } from "../util";

/* ================= Regex patterns ================= */
export interface PatternDef { id: string; name: string; source: string; flags: string; note: string; sample: string; nonMatch: string }
export const PATTERNS: PatternDef[] = [
  { id: "email", name: "Email address", source: "(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,}", flags: "g", note: "Practical match for most real addresses; not the full RFC 5322 grammar.", sample: "Write to ada@example.com or sam.lee+news@mail.co.uk today.", nonMatch: "ada@@example" },
  { id: "url", name: "Web URL (http/https)", source: "https?:\\/\\/(?:www\\.)?[-\\w@:%.+~#=]{1,256}\\.[a-zA-Z]{2,63}\\b[-\\w()@:%+.~#?&/=]*", flags: "g", note: "Finds http and https links in free text.", sample: "See https://example.com/path?x=1 and http://a.dev.", nonMatch: "ftp://example.com" },
  { id: "ipv4", name: "IPv4 address", source: "\\b(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\b", flags: "g", note: "Four numbers 0-255 separated by dots.", sample: "Server 192.168.1.10 and 8.8.8.8", nonMatch: "256.1.1.1" },
  { id: "ipv6", name: "IPv6 address (full or short)", source: "\\b(?:[A-Fa-f0-9]{1,4}:){7}[A-Fa-f0-9]{1,4}\\b|\\b(?:[A-Fa-f0-9]{1,4}:){1,7}:(?:[A-Fa-f0-9]{1,4}(?::[A-Fa-f0-9]{1,4}){0,6})?|(?<![\\w:])::[A-Fa-f0-9]{1,4}(?::[A-Fa-f0-9]{1,4}){0,6}\\b", flags: "g", note: "Covers full form and common :: shortenings.", sample: "Host 2001:0db8:85a3:0000:0000:8a2e:0370:7334 and ::1", nonMatch: "12345::" },
  { id: "date-iso", name: "Date (YYYY-MM-DD)", source: "\\b\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])\\b", flags: "g", note: "ISO 8601 calendar date; does not check month lengths.", sample: "Due 2024-03-15, shipped 2023-12-01.", nonMatch: "2024-13-01" },
  { id: "date-us", name: "Date (MM/DD/YYYY)", source: "\\b(?:0?[1-9]|1[0-2])\\/(?:0?[1-9]|[12]\\d|3[01])\\/\\d{4}\\b", flags: "g", note: "US style slash date.", sample: "On 3/15/2024 and 12/01/2023.", nonMatch: "13/45/2024" },
  { id: "time-24h", name: "Time (24-hour HH:MM)", source: "\\b(?:[01]\\d|2[0-3]):[0-5]\\d\\b", flags: "g", note: "Hours 00-23, minutes 00-59.", sample: "Open 09:30 to 17:45.", nonMatch: "25:61" },
  { id: "hex-color", name: "Hex colour", source: "#(?:[0-9a-fA-F]{3}){1,2}\\b", flags: "g", note: "#RGB or #RRGGBB.", sample: "Use #fff, #1a2B3c and #000.", nonMatch: "#12345" },
  { id: "phone", name: "Phone number (international-ish)", source: "\\+?\\d{1,3}[\\s.-]?\\(?\\d{2,4}\\)?[\\s.-]?\\d{3,4}[\\s.-]?\\d{3,4}\\b", flags: "g", note: "Loose; phone formats vary a lot by country.", sample: "Call +1 415-555-2671 or 020 7946 0958.", nonMatch: "12" },
  { id: "uuid", name: "UUID", source: "\\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\b", flags: "g", note: "Any UUID version, hyphenated.", sample: "id=123e4567-e89b-12d3-a456-426614174000", nonMatch: "123e4567-e89b-12d3-a456" },
  { id: "slug", name: "URL slug", source: "^[a-z0-9]+(?:-[a-z0-9]+)*$", flags: "", note: "Lowercase words joined by single hyphens (whole string).", sample: "my-first-post", nonMatch: "My First Post" },
  { id: "username", name: "Username (3-16 chars)", source: "^[a-zA-Z0-9_-]{3,16}$", flags: "", note: "Letters, digits, underscore and hyphen (whole string).", sample: "cool_user-9", nonMatch: "no spaces!" },
  { id: "password", name: "Strong password", source: "^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^A-Za-z0-9]).{8,}$", flags: "", note: "At least 8 chars with lower, upper, digit and symbol (whole string).", sample: "Tr1cky!Pass", nonMatch: "password" },
  { id: "zip-us", name: "US ZIP code", source: "\\b\\d{5}(?:-\\d{4})?\\b", flags: "g", note: "5 digits, optionally ZIP+4.", sample: "Send to 94105 or 10001-1234.", nonMatch: "1234" },
  { id: "mac", name: "MAC address", source: "\\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\\b", flags: "g", note: "Six hex pairs with : or -.", sample: "nic 00:1A:2b:3C:4d:5E", nonMatch: "00:1A:2b" },
  { id: "domain", name: "Domain name", source: "\\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,}\\b", flags: "gi", note: "Hostnames such as example.co.uk.", sample: "Visit blog.example.com and example.org", nonMatch: "localhost" },
  { id: "hashtag", name: "Hashtag", source: "(?<![\\w&])#[\\p{L}\\p{N}_]+", flags: "gu", note: "#word, including accented letters.", sample: "Loving #summer and #café days", nonMatch: "no tag here" },
  { id: "mention", name: "@mention", source: "(?<![\\w@])@[A-Za-z0-9_]{1,30}\\b", flags: "g", note: "@handle, not preceded by a word character.", sample: "cc @ada and @sam_lee", nonMatch: "mail me@home" },
  { id: "semver", name: "Semantic version", source: "\\bv?(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?\\b", flags: "g", note: "MAJOR.MINOR.PATCH with optional pre-release and build.", sample: "Upgrade 1.4.2 to v2.0.0-beta.1", nonMatch: "1.2" },
  { id: "html-tag", name: "HTML tag", source: "<\\/?[A-Za-z][A-Za-z0-9-]*(?:\\s+[^<>]*?)?\\/?>", flags: "g", note: "Opening, closing and self-closing tags; not a full HTML parser.", sample: "<p class=\"a\">Hi</p><br/>", nonMatch: "1 < 2 > 0" },
  { id: "integer", name: "Whole number", source: "-?\\b\\d+\\b", flags: "g", note: "Optional minus then digits.", sample: "Got 42 and -7 items", nonMatch: "abc" },
  { id: "decimal", name: "Decimal number", source: "-?\\d+(?:\\.\\d+)?", flags: "g", note: "Integers or numbers with a decimal point.", sample: "3.14 and -0.5 and 10", nonMatch: "abc" },
  { id: "extra-spaces", name: "Repeated spaces", source: " {2,}", flags: "g", note: "Two or more spaces in a row; replace with one.", sample: "too    many  spaces", nonMatch: "single spaces only" },
  { id: "duplicate-words", name: "Duplicate words", source: "\\b(\\w+)\\s+\\1\\b", flags: "gi", note: "A word immediately repeated, like 'the the'.", sample: "This is is a test of the the system", nonMatch: "no repeats here" },
];
export function patternLiteral(p: PatternDef): string { return `/${p.source}/${p.flags}`; }
export function runPattern(p: PatternDef, text: string): string[] {
  const re = new RegExp(p.source, p.flags.includes("g") ? p.flags : p.flags + "g");
  return [...text.matchAll(re)].map((m) => m[0]).filter((s) => s !== "");
}
const someOf = (found: string[]) => `${found.slice(0, 5).map((s) => (s.length > 80 ? `${s.slice(0, 80)}…` : s)).join(", ")}${found.length > 5 ? ` and ${found.length - 5} more` : ""}`;
/** The library as a page shows it: all of it, the patterns whose name or note has these words, or else the ones that match the text itself. */
export function patternEntries(query: string): { title: string; detail: string; code: string }[] {
  const q = query.trim(), words = q.toLowerCase().split(/\s+/).filter(Boolean), entry = (p: PatternDef, extra = "") => ({ title: p.name, detail: p.note + extra, code: patternLiteral(p) });
  const named = PATTERNS.filter((p) => words.every((w) => `${p.id} ${p.name} ${p.note}`.toLowerCase().includes(w)));
  if (named.length) return named.map((p) => entry(p));
  const text = q.slice(0, 2000);
  return PATTERNS.flatMap((p) => { const found = p.flags.includes("g") ? runPattern(p, text) : new RegExp(p.source, p.flags).test(text) ? [text] : []; return found.length ? [entry(p, ` Finds in your text: ${someOf(found)}`)] : []; });
}
export const regexPatterns = defineTool({
  id: "regex-patterns", name: "Regex Patterns", category: "developer",
  description: "Ready-made regex patterns (email, URL, date, IP...) to copy and try on your text.",
  keywords: ["regex", "regular expression", "patterns", "email", "url", "cheatsheet", "snippets"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "select", key: "pattern", label: "Pattern", default: "email", options: [...PATTERNS.map((p) => ({ value: p.id, label: p.name })), { value: "all", label: "Show the whole library" }] }],
  async run(input, o): Promise<ToolOutput> {
    const sel = optS(o, "pattern");
    if (sel === "all") return { text: PATTERNS.map((p) => `${p.name}\n  ${patternLiteral(p)}\n  ${p.note}`).join("\n\n"), meta: { patterns: PATTERNS.length }, view: { kind: "entries", items: patternEntries(getText(input)) } };
    const p = PATTERNS.find((x) => x.id === sel);
    if (!p) throw new ToolError("Pick a pattern from the list.");
    const given = getText(input).trim(), text = given || p.sample;
    const found = p.flags.includes("g") ? runPattern(p, text) : (new RegExp(p.source, p.flags).test(text) ? [text] : []);
    return {
      text: [`${p.name}`, ``, `Pattern:  ${patternLiteral(p)}`, `Note:     ${p.note}`, ``, `${given ? "Your text" : "Sample text"}: ${text}`, ``, found.length ? `Matches (${found.length}):\n${found.map((m) => "  " + m).join("\n")}` : "No matches in that text."].join("\n"),
      meta: { matches: found.length },
      view: { kind: "entries", items: [{ title: p.name, detail: `${p.note} ${found.length ? `Finds in ${given ? "your text" : "the sample"}: ${someOf(found)}` : "No matches in that text."}`, code: patternLiteral(p) }] },
    };
  },
});

/* ================= HTTP status codes ================= */
export const HTTP_CODES: [number, string, string][] = [
  [100, "Continue", "The server received the request headers; the client should send the body."],
  [101, "Switching Protocols", "The server agrees to switch protocols, for example to WebSocket."],
  [102, "Processing", "The server is still working on the request (WebDAV)."],
  [103, "Early Hints", "Preview headers sent before the final response so the browser can preload."],
  [200, "OK", "The request succeeded."],
  [201, "Created", "The request succeeded and a new resource was created."],
  [202, "Accepted", "The request was accepted but is not finished yet."],
  [203, "Non-Authoritative Information", "Success, but the content was modified by a proxy."],
  [204, "No Content", "Success with nothing to send back."],
  [205, "Reset Content", "Success; the client should reset the form or view."],
  [206, "Partial Content", "Only part of the resource is being sent (range request)."],
  [207, "Multi-Status", "Several results in one response (WebDAV)."],
  [301, "Moved Permanently", "The resource has a new permanent URL."],
  [302, "Found", "The resource is temporarily at another URL."],
  [303, "See Other", "Fetch the result from another URL with GET."],
  [304, "Not Modified", "The cached copy is still valid."],
  [307, "Temporary Redirect", "Temporarily at another URL; keep the same method."],
  [308, "Permanent Redirect", "Permanently at another URL; keep the same method."],
  [400, "Bad Request", "The server cannot understand the request because it is malformed."],
  [401, "Unauthorized", "Authentication is required or has failed."],
  [402, "Payment Required", "Reserved for payment systems; rarely used."],
  [403, "Forbidden", "The server understood but refuses to allow this."],
  [404, "Not Found", "The resource does not exist at this URL."],
  [405, "Method Not Allowed", "This HTTP method is not allowed for the resource."],
  [406, "Not Acceptable", "The server cannot produce a response matching the Accept headers."],
  [407, "Proxy Authentication Required", "You must authenticate with the proxy first."],
  [408, "Request Timeout", "The server gave up waiting for the request."],
  [409, "Conflict", "The request conflicts with the current state of the resource."],
  [410, "Gone", "The resource was removed on purpose and will not return."],
  [411, "Length Required", "The request needs a Content-Length header."],
  [412, "Precondition Failed", "A condition in the request headers was not met."],
  [413, "Content Too Large", "The request body is larger than the server allows."],
  [414, "URI Too Long", "The URL is longer than the server will accept."],
  [415, "Unsupported Media Type", "The request body format is not supported."],
  [416, "Range Not Satisfiable", "The requested byte range is outside the resource."],
  [417, "Expectation Failed", "The Expect header could not be met."],
  [418, "I'm a teapot", "April Fools joke from RFC 2324: the server refuses to brew coffee."],
  [421, "Misdirected Request", "The request was sent to a server that cannot answer it."],
  [422, "Unprocessable Content", "The request is well-formed but has invalid values."],
  [423, "Locked", "The resource is locked (WebDAV)."],
  [425, "Too Early", "The server will not risk processing a replayable request."],
  [426, "Upgrade Required", "The client must switch to a different protocol."],
  [428, "Precondition Required", "The server requires a conditional request."],
  [429, "Too Many Requests", "Rate limit hit; slow down and retry later."],
  [431, "Request Header Fields Too Large", "The headers are too big."],
  [451, "Unavailable For Legal Reasons", "Blocked because of a legal demand."],
  [500, "Internal Server Error", "The server hit an unexpected error."],
  [501, "Not Implemented", "The server does not support this feature or method."],
  [502, "Bad Gateway", "A gateway got an invalid response from the upstream server."],
  [503, "Service Unavailable", "The server is overloaded or down for maintenance."],
  [504, "Gateway Timeout", "A gateway timed out waiting for the upstream server."],
  [505, "HTTP Version Not Supported", "The HTTP version used is not supported."],
  [507, "Insufficient Storage", "The server cannot store what is needed (WebDAV)."],
  [508, "Loop Detected", "The server found an infinite loop (WebDAV)."],
  [511, "Network Authentication Required", "You must log in to the network, such as captive Wi-Fi."],
];
const CLASSES: Record<string, string> = { "1": "1xx Informational", "2": "2xx Success", "3": "3xx Redirection", "4": "4xx Client error", "5": "5xx Server error" };
export function lookupHttp(q: string): [number, string, string][] {
  const s = q.trim().toLowerCase();
  if (!s) return HTTP_CODES;
  const cls = /^([1-5])(?:xx|\*\*)$/.exec(s);
  if (cls) return HTTP_CODES.filter(([c]) => String(c)[0] === cls[1]);
  if (/^\d{1,3}$/.test(s)) return HTTP_CODES.filter(([c]) => String(c).startsWith(s));
  return HTTP_CODES.filter(([, n, d]) => n.toLowerCase().includes(s) || d.toLowerCase().includes(s));
}
export const httpStatusCodes = defineTool({
  id: "http-status-codes", name: "HTTP Status Codes", category: "developer",
  description: "Look up what an HTTP status code means, by number, class (4xx) or words.",
  keywords: ["http", "status", "404", "500", "response code", "reference", "redirect"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const q = getText(input), hits = lookupHttp(q);
    if (!hits.length) throw new ToolError(`No status code matches "${q.trim()}". Try a number like 404, a class like 5xx, or a word like redirect.`);
    const text = hits.map(([c, n, d]) => `${c} ${n}${q.trim() ? "" : ""}\n  ${d}${hits.length > 1 || !q.trim() ? "" : `\n  Class: ${CLASSES[String(c)[0]!]}`}`).join("\n\n");
    return { text, meta: { matches: hits.length }, view: { kind: "entries", items: hits.map(([c, n, d]) => ({ title: `${c} ${n}`, detail: d })) } };
  },
});

/* ================= MIME types ================= */
export const MIME_TABLE: Record<string, string> = {
  txt: "text/plain", html: "text/html", htm: "text/html", css: "text/css", csv: "text/csv", tsv: "text/tab-separated-values", md: "text/markdown", ics: "text/calendar", xml: "application/xml",
  js: "text/javascript", mjs: "text/javascript", json: "application/json", jsonld: "application/ld+json", map: "application/json", yaml: "application/yaml", yml: "application/yaml", toml: "application/toml",
  sql: "application/sql", sh: "application/x-sh", php: "application/x-httpd-php", wasm: "application/wasm", rtf: "application/rtf", pdf: "application/pdf",
  zip: "application/zip", gz: "application/gzip", tar: "application/x-tar", "7z": "application/x-7z-compressed", rar: "application/vnd.rar", bz2: "application/x-bzip2", xz: "application/x-xz",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet", odp: "application/vnd.oasis.opendocument.presentation",
  epub: "application/epub+zip", jar: "application/java-archive", apk: "application/vnd.android.package-archive", dmg: "application/x-apple-diskimage", exe: "application/vnd.microsoft.portable-executable", iso: "application/x-iso9660-image", bin: "application/octet-stream",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/vnd.microsoft.icon", bmp: "image/bmp", tif: "image/tiff", tiff: "image/tiff", heic: "image/heic", apng: "image/apng",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/opus", flac: "audio/flac", aac: "audio/aac", m4a: "audio/mp4", weba: "audio/webm", mid: "audio/midi", midi: "audio/midi",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", ogv: "video/ogg", mov: "video/quicktime", avi: "video/x-msvideo", mkv: "video/x-matroska", mpeg: "video/mpeg", "3gp": "video/3gpp", wmv: "video/x-ms-wmv",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", eot: "application/vnd.ms-fontobject",
  vcf: "text/vcard", gpx: "application/gpx+xml", kml: "application/vnd.google-earth.kml+xml", rss: "application/rss+xml", atom: "application/atom+xml", swf: "application/x-shockwave-flash",
};
/** Preferred extension per MIME type: first entry in the table wins. */
export function mimeToExts(mime: string): string[] {
  const m = mime.toLowerCase().split(";")[0]!.trim();
  return Object.entries(MIME_TABLE).filter(([, v]) => v === m).map(([k]) => k);
}
export function extToMime(s: string): string | undefined {
  const ext = s.trim().toLowerCase().replace(/^.*\./, "").replace(/^\*?\.?/, "");
  return Object.prototype.hasOwnProperty.call(MIME_TABLE, ext) ? MIME_TABLE[ext] : undefined;
}
export function lookupMimeLine(line: string): string {
  const q = line.trim();
  // Many MIME types contain dots (application/vnd.ms-excel), so do not mistake them for file names.
  if (mimeToExts(q).length || /^(?:application|audio|video|image|text|font|multipart|message|model)\/[\w.+-]+(?:\s*;.*)?$/i.test(q) && !extToMime(q) || (q.includes("/") && !/\.[A-Za-z0-9]+$/.test(q))) {
    const exts = mimeToExts(q);
    if (!exts.length) throw new ToolError(`No common extension known for "${q}".`);
    return `${q}  ->  ${exts.map((e) => "." + e).join(" ")}`;
  }
  const m = extToMime(q);
  if (!m) throw new ToolError(`No MIME type known for "${q}".`);
  return `${q}  ->  ${m}`;
}
export const mimeTypeLookup = defineTool({
  id: "mime-type-lookup", name: "MIME Type Lookup", category: "developer", alsoIn: ["files"],
  description: "Find the MIME type for a file extension, or the extensions for a MIME type.",
  keywords: ["mime", "content-type", "extension", "media type", "file type", "lookup"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const lines = getText(input).split(/\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) throw new ToolError("Type an extension like .png, a file name like report.pdf, or a MIME type like image/webp (one per line).");
    const found = lines.map(lookupMimeLine);
    return { text: found.join("\n"), view: { kind: "entries", items: found.map((l, i) => ({ title: lines[i]!, code: l.slice(lines[i]!.length).replace(/^\s*->\s*/, "") })) } };
  },
});

/* ================= User-Agent inspector ================= */
export interface UaInfo { browser: string; browserVersion: string; engine: string; os: string; osVersion: string; device: string; bot: string }
const WIN: Record<string, string> = { "10.0": "10 or 11", "6.3": "8.1", "6.2": "8", "6.1": "7", "6.0": "Vista", "5.1": "XP" };
export function parseUserAgent(ua: string): UaInfo {
  const r = { browser: "Unknown", browserVersion: "", engine: "Unknown", os: "Unknown", osVersion: "", device: "Desktop", bot: "" };
  const m = (re: RegExp) => re.exec(ua);
  let x: RegExpExecArray | null;
  const bot = m(/(Googlebot|bingbot|Slurp|DuckDuckBot|Baiduspider|YandexBot|facebookexternalhit|Twitterbot|LinkedInBot|GPTBot|ClaudeBot|AhrefsBot|SemrushBot|curl|Wget|python-requests|[A-Za-z]*[Bb]ot|[Cc]rawler|[Ss]pider)\b[\/ ]?([\d.]*)/);
  if (bot) { r.bot = bot[1]!; r.device = "Bot"; }
  if ((x = m(/(?:Edg|EdgA|EdgiOS)\/([\d.]+)/))) { r.browser = "Edge"; r.browserVersion = x[1]!; }
  else if ((x = m(/OPR\/([\d.]+)/)) || (x = m(/Opera\/([\d.]+)/))) { r.browser = "Opera"; r.browserVersion = x[1]!; }
  else if ((x = m(/SamsungBrowser\/([\d.]+)/))) { r.browser = "Samsung Internet"; r.browserVersion = x[1]!; }
  else if ((x = m(/(?:Firefox|FxiOS)\/([\d.]+)/))) { r.browser = "Firefox"; r.browserVersion = x[1]!; }
  else if ((x = m(/(?:MSIE |rv:)([\d.]+)\)?.*Trident|MSIE ([\d.]+)/)) || (x = m(/Trident\/.*rv:([\d.]+)/))) { r.browser = "Internet Explorer"; r.browserVersion = x[1] ?? x[2] ?? ""; }
  else if ((x = m(/(?:Chrome|CriOS|HeadlessChrome)\/([\d.]+)/))) { r.browser = /Chromium/.test(ua) ? "Chromium" : "Chrome"; r.browserVersion = x[1]!; }
  else if ((x = m(/Version\/([\d.]+).*Safari/))) { r.browser = "Safari"; r.browserVersion = x[1]!; }
  else if (!bot && (x = m(/^([A-Za-z][\w.-]*)\/([\d.]+)/))) { r.browser = x[1]!; r.browserVersion = x[2]!; }
  else if (bot) { r.browser = bot[1]!; r.browserVersion = bot[2] ?? ""; }

  if (/Trident|MSIE/.test(ua)) r.engine = "Trident";
  else if (/FxiOS/.test(ua)) r.engine = "WebKit";
  else if (/Firefox\//.test(ua)) r.engine = "Gecko";
  else if (/(Chrome|CriOS|Edg|OPR|SamsungBrowser)\//.test(ua) && !/CriOS|EdgiOS/.test(ua)) r.engine = "Blink";
  else if (/AppleWebKit/.test(ua)) r.engine = "WebKit";
  else if (/Gecko\/\d/.test(ua)) r.engine = "Gecko";

  if ((x = m(/Windows NT ([\d.]+)/))) { r.os = "Windows"; r.osVersion = WIN[x[1]!] ?? x[1]!; }
  else if ((x = m(/(?:iPhone|CPU) OS ([\d_]+)/)) && /iPhone|iPad|iPod/.test(ua)) { r.os = /iPad/.test(ua) ? "iPadOS" : "iOS"; r.osVersion = x[1]!.replace(/_/g, "."); }
  else if ((x = m(/Android ([\d.]+)/))) { r.os = "Android"; r.osVersion = x[1]!; }
  else if ((x = m(/Mac OS X ([\d_.]+)/))) { r.os = "macOS"; r.osVersion = x[1]!.replace(/_/g, "."); }
  else if (/CrOS/.test(ua)) r.os = "ChromeOS";
  else if (/Android/.test(ua)) r.os = "Android";
  else if (/Linux|X11/.test(ua)) r.os = /Ubuntu/.test(ua) ? "Linux (Ubuntu)" : "Linux";

  if (!bot) {
    if (/iPad|Tablet|Nexus 7|Nexus 9|SM-T\d/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) r.device = "Tablet";
    else if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/.test(ua)) r.device = "Mobile";
  }
  return r;
}
export const userAgentInspector = defineTool({
  id: "user-agent-inspector", name: "User-Agent Inspector", category: "developer",
  description: "Read a User-Agent string and report browser, engine, OS and device type.",
  keywords: ["user agent", "ua", "browser", "device", "os", "sniff", "parse"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    let ua = getText(input).trim();
    if (!ua && typeof navigator !== "undefined" && navigator.userAgent) ua = navigator.userAgent;
    if (!ua) throw new ToolError("Paste a User-Agent string first.");
    if (ua.length > 4000) throw new ToolError("That is too long to be a User-Agent string. Paste just one.");
    const r = parseUserAgent(ua);
    const text = [`Browser : ${r.browser}${r.browserVersion ? " " + r.browserVersion : ""}`, `Engine  : ${r.engine}`, `OS      : ${r.os}${r.osVersion ? " " + r.osVersion : ""}`, `Device  : ${r.device}`, ...(r.bot ? [`Bot     : ${r.bot}`] : [])].join("\n");
    return { text, meta: { browser: r.browser, os: r.os, device: r.device } };
  },
});

/* ================= Browser info ================= */
export interface BrowserEnv { [k: string]: string | number | boolean | undefined }
export function formatBrowserInfo(e: BrowserEnv): string {
  const yn = (b: unknown) => (b ? "yes" : "no");
  const rows: [string, string][] = [
    ["User agent", String(e.userAgent ?? "")], ["Language", String(e.language ?? "")], ["Platform", String(e.platform ?? "")],
    ["CPU threads", String(e.cores ?? "unknown")], ["Memory hint (GB)", String(e.memory ?? "unknown")], ["Online", yn(e.online)], ["Cookies enabled", yn(e.cookies)],
    ["Screen", `${e.screenW} x ${e.screenH}`], ["Window", `${e.innerW} x ${e.innerH}`], ["Pixel ratio", String(e.dpr)], ["Colour depth", `${e.depth} bit`],
    ["Time zone", String(e.timeZone ?? "")], ["Dark mode preferred", yn(e.dark)], ["Reduced motion preferred", yn(e.reducedMotion)], ["Touch points", String(e.touch ?? 0)],
    ["localStorage", yn(e.localStorage)], ["Service workers", yn(e.serviceWorker)], ["WebAssembly", yn(e.wasm)], ["WebGL", yn(e.webgl)], ["Clipboard API", yn(e.clipboard)], ["Web Crypto", yn(e.crypto)], ["File System Access", yn(e.fsAccess)], ["OffscreenCanvas", yn(e.offscreen)],
  ];
  const w = Math.max(...rows.map(([k]) => k.length));
  return rows.map(([k, v]) => `${k.padEnd(w)} : ${v}`).join("\n");
}
export const browserInfo = defineTool({
  id: "browser-info", name: "Browser Info", category: "developer", alsoIn: ["utilities"],
  description: "Show this browser's version, screen, language, time zone and supported features.",
  keywords: ["browser", "screen", "resolution", "user agent", "features", "capabilities", "viewport"],
  accepts: { text: false }, processing: "local", needsBrowser: true, options: [],
  async run() {
    const g = globalThis as unknown as Record<string, any>;
    if (typeof g.navigator === "undefined" || typeof g.window === "undefined" || typeof g.screen === "undefined") throw new ToolError("This tool needs a web browser or the desktop app to read browser details.");
    const n = g.navigator, mq = (q: string) => { try { return !!g.matchMedia?.(q).matches; } catch { return false; } };
    let ls = false; try { ls = !!g.localStorage; } catch { ls = false; }
    let webgl = false; try { webgl = !!g.document?.createElement("canvas").getContext("webgl"); } catch { webgl = false; }
    return {
      text: formatBrowserInfo({
        userAgent: n.userAgent, language: n.language, platform: n.userAgentData?.platform ?? n.platform, cores: n.hardwareConcurrency, memory: n.deviceMemory, online: n.onLine, cookies: n.cookieEnabled,
        screenW: g.screen.width, screenH: g.screen.height, innerW: g.innerWidth, innerH: g.innerHeight, dpr: g.devicePixelRatio, depth: g.screen.colorDepth,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, dark: mq("(prefers-color-scheme: dark)"), reducedMotion: mq("(prefers-reduced-motion: reduce)"), touch: n.maxTouchPoints,
        localStorage: ls, serviceWorker: "serviceWorker" in n, wasm: typeof g.WebAssembly === "object", webgl, clipboard: !!n.clipboard, crypto: !!g.crypto?.subtle, fsAccess: "showOpenFilePicker" in g, offscreen: typeof g.OffscreenCanvas === "function",
      }),
    };
  },
});

export const refTools = [regexPatterns, httpStatusCodes, mimeTypeLookup, userAgentInspector, browserInfo];
