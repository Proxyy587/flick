import { ToolError, type OutputFile } from "@flick/core";
import { uniqueName } from "../files";
import { base64ToBytes, bytesToBase64, defineTool, formatBytes, getText, needText, optB, optN, optS, toHex } from "../util";
import { WORDS } from "./security-words";

const enc = new TextEncoder();
const bs = (b: Uint8Array) => b as BufferSource;
const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.floor(Number.isFinite(v) ? v : lo)));

/* ------------------------------------------------------------------ random helpers */

/** Unbiased random integer in [0, max) from crypto.getRandomValues. */
export function randomIndex(max: number): number {
  if (!(max >= 1) || max > 0x100000000) throw new ToolError("Nothing to choose from.");
  const lim = Math.floor(0x100000000 / max) * max;
  let x: number;
  do { x = crypto.getRandomValues(new Uint32Array(1))[0]!; } while (x >= lim);
  return x % max;
}
const randBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const b64url = (b: Uint8Array) => bytesToBase64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/* ------------------------------------------------------------------ passphrase */

export function makePassphrase(o: { words: number; separator: string; capitalize: boolean; addNumber: boolean }): { text: string; bits: number } {
  const parts: string[] = [];
  for (let i = 0; i < o.words; i++) {
    const w = WORDS[randomIndex(WORDS.length)]!;
    parts.push(o.capitalize ? w[0]!.toUpperCase() + w.slice(1) : w);
  }
  let bits = o.words * Math.log2(WORDS.length);
  if (o.addNumber) { parts[randomIndex(parts.length)] += String(randomIndex(100)); bits += Math.log2(100 * o.words); }
  return { text: parts.join(o.separator), bits };
}
const SEPARATORS: Record<string, string> = { dash: "-", space: " ", dot: ".", underscore: "_", none: "" };

export const passphraseGenerator = defineTool({
  id: "passphrase-generator", name: "Passphrase Generator", category: "security",
  description: "Memorable multi-word passphrases from a 1,000+ word list, with an entropy estimate.", keywords: ["passphrase", "words", "diceware", "password", "memorable", "entropy"],
  accepts: {}, processing: "local",
  options: [
    { kind: "number", key: "words", label: "Words per passphrase", default: 5, min: 3, max: 12 },
    { kind: "number", key: "count", label: "How many", default: 5, min: 1, max: 50 },
    { kind: "select", key: "separator", label: "Separator", default: "dash", options: [{ value: "dash", label: "Dash (-)" }, { value: "space", label: "Space" }, { value: "dot", label: "Dot (.)" }, { value: "underscore", label: "Underscore (_)" }, { value: "none", label: "None" }] },
    { kind: "boolean", key: "capitalize", label: "Capitalise each word", default: false },
    { kind: "boolean", key: "addNumber", label: "Add a number to one word", default: false },
  ],
  async run(_i, o) {
    const words = clampInt(optN(o, "words"), 3, 12), count = clampInt(optN(o, "count"), 1, 50);
    const cfg = { words, separator: SEPARATORS[optS(o, "separator")] ?? "-", capitalize: optB(o, "capitalize"), addNumber: optB(o, "addNumber") };
    const out = Array.from({ length: count }, () => makePassphrase(cfg));
    return { text: out.map((p) => p.text).join("\n"), meta: { "entropy (bits)": Math.round(out[0]!.bits), "word list size": WORDS.length } };
  },
});

/* ------------------------------------------------------------------ random string */

export function buildCharset(o: { upper: boolean; lower: boolean; digits: boolean; symbols: boolean; custom: string; noLookalikes: boolean }): string[] {
  let set: string;
  if (o.custom) set = o.custom;
  else set = (o.lower ? "abcdefghijklmnopqrstuvwxyz" : "") + (o.upper ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ" : "") + (o.digits ? "0123456789" : "") + (o.symbols ? "!@#$%^&*()-_=+[]{};:,.?/~" : "");
  let chars = [...new Set(Array.from(set))];
  if (o.noLookalikes && !o.custom) chars = chars.filter((c) => !"0O1lI|".includes(c));
  if (!chars.length) throw new ToolError("Pick at least one kind of character.");
  return chars;
}
export function randomString(chars: string[], length: number): string {
  let s = "";
  for (let i = 0; i < length; i++) s += chars[randomIndex(chars.length)];
  return s;
}
export const randomStringGenerator = defineTool({
  id: "random-string-generator", name: "Random String Generator", category: "security", alsoIn: ["developer"],
  description: "Random strings from any character set you choose, or your own characters.", keywords: ["random", "string", "characters", "token", "generator", "alphanumeric"],
  accepts: {}, processing: "local",
  options: [
    { kind: "number", key: "length", label: "Length", default: 24, min: 1, max: 1024 },
    { kind: "number", key: "count", label: "How many", default: 5, min: 1, max: 100 },
    { kind: "boolean", key: "lower", label: "Lowercase a-z", default: true },
    { kind: "boolean", key: "upper", label: "Uppercase A-Z", default: true },
    { kind: "boolean", key: "digits", label: "Digits 0-9", default: true },
    { kind: "boolean", key: "symbols", label: "Symbols", default: false },
    { kind: "boolean", key: "noLookalikes", label: "Avoid look-alikes (0 O 1 l I)", default: false },
    { kind: "text", key: "custom", label: "Only use these characters (optional)", default: "", placeholder: "e.g. ACGT" },
  ],
  async run(_i, o) {
    const chars = buildCharset({ upper: optB(o, "upper"), lower: optB(o, "lower"), digits: optB(o, "digits"), symbols: optB(o, "symbols"), custom: optS(o, "custom"), noLookalikes: optB(o, "noLookalikes") });
    const len = clampInt(optN(o, "length"), 1, 1024), count = clampInt(optN(o, "count"), 1, 100);
    return { text: Array.from({ length: count }, () => randomString(chars, len)).join("\n"), meta: { "characters in set": chars.length, "entropy (bits)": Math.round(len * Math.log2(chars.length)) } };
  },
});

/* ------------------------------------------------------------------ random hex / base64 / pin */

export function formatHex(b: Uint8Array, upper: boolean, sep: string): string {
  const h = [...b].map((x) => x.toString(16).padStart(2, "0"));
  const s = h.join(sep);
  return upper ? s.toUpperCase() : s;
}
export const randomHexGenerator = defineTool({
  id: "random-hex-generator", name: "Random Hex Generator", category: "security", alsoIn: ["developer"],
  description: "Random hexadecimal strings from the secure random source.", keywords: ["hex", "random", "hexadecimal", "bytes", "token"],
  accepts: {}, processing: "local",
  options: [
    { kind: "number", key: "bytes", label: "Bytes (2 hex characters each)", default: 16, min: 1, max: 1024 },
    { kind: "number", key: "count", label: "How many", default: 5, min: 1, max: 100 },
    { kind: "boolean", key: "upper", label: "Uppercase", default: false },
    { kind: "select", key: "sep", label: "Separator between bytes", default: "", options: [{ value: "", label: "None" }, { value: " ", label: "Space" }, { value: ":", label: "Colon" }, { value: "-", label: "Dash" }] },
  ],
  async run(_i, o) {
    const n = clampInt(optN(o, "bytes"), 1, 1024), count = clampInt(optN(o, "count"), 1, 100);
    return { text: Array.from({ length: count }, () => formatHex(randBytes(n), optB(o, "upper"), optS(o, "sep"))).join("\n"), meta: { bits: n * 8 } };
  },
});

export function formatKey(b: Uint8Array, format: string, padding: boolean): string {
  if (format === "hex") return toHex(b);
  if (format === "base64url") return b64url(b);
  const s = bytesToBase64(b);
  return padding ? s : s.replace(/=+$/, "");
}
export const randomBase64KeyGenerator = defineTool({
  id: "random-base64-key-generator", name: "Random Base64 / Key Generator", category: "security", alsoIn: ["developer"],
  description: "Random keys in Base64, Base64URL or hex, ready for secrets and API tokens.", keywords: ["base64", "key", "random", "base64url", "api key", "secret", "token"],
  accepts: {}, processing: "local",
  options: [
    { kind: "number", key: "bytes", label: "Key size in bytes (32 = 256 bits)", default: 32, min: 1, max: 1024 },
    { kind: "number", key: "count", label: "How many", default: 3, min: 1, max: 100 },
    { kind: "select", key: "format", label: "Format", default: "base64", options: [{ value: "base64", label: "Base64" }, { value: "base64url", label: "Base64URL (safe in links)" }, { value: "hex", label: "Hex" }] },
    { kind: "boolean", key: "padding", label: "Keep = padding (Base64 only)", default: true },
  ],
  async run(_i, o) {
    const n = clampInt(optN(o, "bytes"), 1, 1024), count = clampInt(optN(o, "count"), 1, 100);
    return { text: Array.from({ length: count }, () => formatKey(randBytes(n), optS(o, "format"), optB(o, "padding"))).join("\n"), meta: { bits: n * 8 } };
  },
});

export function isWeakPin(p: string): boolean {
  if (/^(\d)\1*$/.test(p)) return true;
  const d = [...p].map(Number);
  if (d.length >= 3) {
    const step = d[1]! - d[0]!;
    if ((step === 1 || step === -1) && d.every((x, i) => i === 0 || x - d[i - 1]! === step)) return true;
  }
  for (const per of [2, 3]) if (p.length >= per * 2 && p.length % per === 0 && p === p.slice(0, per).repeat(p.length / per)) return true;
  return false;
}
export const pinGenerator = defineTool({
  id: "pin-generator", name: "PIN Generator", category: "security",
  description: "Random numeric PINs, with the option to skip easy ones like 1234 or 0000.", keywords: ["pin", "passcode", "numeric", "random", "code", "digits"],
  accepts: {}, processing: "local",
  options: [
    { kind: "number", key: "length", label: "Digits", default: 6, min: 3, max: 16 },
    { kind: "number", key: "count", label: "How many", default: 5, min: 1, max: 50 },
    { kind: "boolean", key: "avoidWeak", label: "Skip easy-to-guess PINs (1234, 1111, 1212)", default: true },
  ],
  async run(_i, o) {
    const len = clampInt(optN(o, "length"), 3, 16), count = clampInt(optN(o, "count"), 1, 50), avoid = optB(o, "avoidWeak");
    const out: string[] = [];
    while (out.length < count) {
      const p = randomString([..."0123456789"], len);
      if (avoid && isWeakPin(p)) continue;
      out.push(p);
    }
    return { text: out.join("\n"), meta: { "possible PINs": 10 ** len } };
  },
});

/* ------------------------------------------------------------------ token inspector */

export function b64urlDecodeText(s: string): string {
  const t = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(t + "=".repeat((4 - (t.length % 4)) % 4));
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
export function humanSpan(sec: number): string {
  const a = Math.abs(Math.round(sec)), u: [string, number][] = [["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]];
  const parts: string[] = [];
  let rest = a;
  for (const [n, s] of u) { const q = Math.floor(rest / s); if (q > 0 && parts.length < 2) { parts.push(`${q} ${n}${q > 1 ? "s" : ""}`); rest -= q * s; } }
  return parts.join(" ") || "0 seconds";
}
export interface TokenReport { header: Record<string, unknown>; payload: Record<string, unknown>; status: "valid" | "expired" | "not-yet-valid" | "no-expiry"; warnings: string[]; lines: string[] }
export function inspectToken(raw: string, nowMs: number, skewSec = 0): TokenReport {
  const token = raw.trim().replace(/^authorization:\s*/i, "").replace(/^bearer\s+/i, "").trim();
  const parts = token.split(".");
  if (parts.length === 5) throw new ToolError("This is an encrypted token (JWE). Its contents cannot be read without the key.");
  if (parts.length !== 3 || parts.some((p, i) => i < 2 && !p)) throw new ToolError("A JWT has three parts separated by dots, like xxxxx.yyyyy.zzzzz.");
  let header: Record<string, unknown>, payload: Record<string, unknown>;
  try {
    header = JSON.parse(b64urlDecodeText(parts[0]!)); payload = JSON.parse(b64urlDecodeText(parts[1]!));
    if (!header || typeof header !== "object" || Array.isArray(header) || !payload || typeof payload !== "object" || Array.isArray(payload)) throw 0;
  } catch { throw new ToolError("The header or payload is not valid Base64URL JSON, so this is not a JWT."); }
  const now = nowMs / 1000, warnings: string[] = [], lines: string[] = [];
  const time = (k: string): number | undefined => (typeof payload[k] === "number" ? (payload[k] as number) : undefined);
  const exp = time("exp"), nbf = time("nbf"), iat = time("iat");
  let status: TokenReport["status"] = exp === undefined ? "no-expiry" : "valid";
  if (exp !== undefined && now > exp + skewSec) status = "expired";
  else if (nbf !== undefined && now < nbf - skewSec) status = "not-yet-valid";
  const alg = String(header.alg ?? "");
  if (!alg) warnings.push("No signing algorithm is named in the header.");
  if (alg.toLowerCase() === "none") warnings.push("Algorithm is \"none\": this token is unsigned and anyone could have made it.");
  if (!parts[2]) warnings.push("The signature part is empty.");
  if (exp === undefined) warnings.push("No expiry (exp) claim: this token never expires on its own.");
  if (exp !== undefined && iat !== undefined && exp - iat > 365 * 86400) warnings.push("Lifetime is longer than a year.");
  if (iat !== undefined && iat > now + 300 + skewSec) warnings.push("Issued-at (iat) is in the future.");
  const headline = { valid: exp !== undefined ? `VALID: expires in ${humanSpan(exp - now)}` : "", expired: exp !== undefined ? `EXPIRED ${humanSpan(now - exp)} ago` : "", "not-yet-valid": nbf !== undefined ? `NOT VALID YET: starts in ${humanSpan(nbf - now)}` : "", "no-expiry": "NO EXPIRY CLAIM" }[status];
  lines.push(`Status: ${headline}`, "Signature: not checked (this tool does not have your key)", "", "Header", ...Object.entries(header).map(([k, v]) => `  ${k}: ${JSON.stringify(v)}`), "", "Claims");
  const names: Record<string, string> = { iss: "issuer", sub: "subject", aud: "audience", jti: "token id", exp: "expires", nbf: "not before", iat: "issued at" };
  for (const [k, v] of Object.entries(payload)) {
    const label = Object.prototype.hasOwnProperty.call(names, k) ? `${k} (${names[k]})` : k;
    if (["exp", "nbf", "iat"].includes(k) && typeof v === "number" && Math.abs(v) <= 8.64e12) {
      const rel = v >= now ? `in ${humanSpan(v - now)}` : `${humanSpan(now - v)} ago`;
      lines.push(`  ${label}: ${new Date(v * 1000).toISOString()} (${rel})`);
    } else lines.push(`  ${label}: ${typeof v === "string" ? v : JSON.stringify(v)}`);
  }
  if (warnings.length) lines.push("", "Warnings", ...warnings.map((w) => `  - ${w}`));
  return { header, payload, status, warnings, lines };
}
export function parseWhen(s: string): number {
  const t = s.trim();
  if (!t) return Date.now();
  if (/^\d+(\.\d+)?$/.test(t)) { const n = Number(t); return n < 1e11 ? n * 1000 : n; }
  const d = new Date(t).getTime();
  if (Number.isNaN(d)) throw new ToolError("Could not read that time. Use a Unix time or a date like 2025-01-31T12:00:00Z.");
  return d;
}
export const tokenInspector = defineTool({
  id: "token-inspector", name: "Token Inspector", category: "security", alsoIn: ["developer"],
  description: "Read a JWT's claims and check whether it is expired, not yet valid, or unsigned.", keywords: ["jwt", "token", "claims", "expiry", "exp", "bearer", "inspect"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "text", key: "at", label: "Check at this time (blank = now)", default: "", placeholder: "2025-01-31T12:00:00Z or Unix seconds" },
    { kind: "number", key: "skew", label: "Allowed clock difference (seconds)", default: 0, min: 0, max: 3600 },
  ],
  async run(input, o) {
    const r = inspectToken(needText(input, "a token"), parseWhen(optS(o, "at")), clampInt(optN(o, "skew"), 0, 3600));
    return { text: r.lines.join("\n"), meta: { status: r.status, alg: String(r.header.alg ?? "?"), warnings: r.warnings.length } };
  },
});

/* ------------------------------------------------------------------ text redactor */

export type RedactKind = "card" | "email" | "name" | "phone";
export function luhn(digits: string): boolean {
  let sum = 0, alt = false;
  for (let i = digits.length - 1; i >= 0; i--) { let d = digits.charCodeAt(i) - 48; if (alt) { d *= 2; if (d > 9) d -= 9; } sum += d; alt = !alt; }
  return digits.length > 0 && sum % 10 === 0;
}
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function findSensitive(text: string, want: { cards: boolean; emails: boolean; phones: boolean; names: string[] }): { start: number; end: number; kind: RedactKind }[] {
  const found: { start: number; end: number; kind: RedactKind }[] = [];
  const add = (start: number, end: number, kind: RedactKind) => { if (!found.some((f) => start < f.end && end > f.start)) found.push({ start, end, kind }); };
  // Test every run of digit groups, so a number written next to a card does not hide it.
  if (want.cards) for (const run of text.matchAll(/\d+(?:[ -]\d+)*/g)) {
    const g = [...run[0].matchAll(/\d+/g)];
    for (let i = 0; i < g.length; i++) {
      let digits = "", hit = -1;
      for (let j = i; j < g.length && digits.length + g[j]![0].length <= 19; j++) { digits += g[j]![0]; if (digits.length >= 13 && luhn(digits)) hit = j; }
      if (hit >= 0) { add(run.index! + g[i]!.index!, run.index! + g[hit]!.index! + g[hit]![0].length, "card"); i = hit; }
    }
  }
  if (want.emails) for (const m of text.matchAll(/(?<![\p{L}\p{M}\p{N}._%+'-])[\p{L}\p{M}\p{N}._%+'-]+@[\p{L}\p{M}\p{N}-]+(?:\.[\p{L}\p{M}\p{N}-]+)+/gu)) add(m.index!, m.index! + m[0].length, "email");
  const names = [...new Set(want.names.map((n) => n.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (names.length) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.map(escRe).join("|")})(?![\\p{L}\\p{N}])`, "giu");
    for (const m of text.matchAll(re)) add(m.index!, m.index! + m[0].length, "name");
  }
  if (want.phones) for (const m of text.matchAll(/(?<![\w@.+-])\+?\(?\d[\d \t\u00a0().-]{5,}\d(?![\w])/g)) {
    const s = m[0], digits = s.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) continue;
    if (/^\d{4}-\d{2}-\d{2}(?:[ \t]\d{1,2})?$/.test(s) || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(s) || /^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(s)) continue;
    add(m.index!, m.index! + s.length, "phone");
  }
  return found.sort((a, b) => a.start - b.start);
}
export function redactText(text: string, want: Parameters<typeof findSensitive>[1], style: "block" | "label"): { text: string; counts: Record<RedactKind, number> } {
  const counts: Record<RedactKind, number> = { card: 0, email: 0, name: 0, phone: 0 };
  let out = "", pos = 0;
  for (const f of findSensitive(text, want)) {
    out += text.slice(pos, f.start) + (style === "label" ? `[${f.kind === "card" ? "CARD" : f.kind.toUpperCase()}]` : text.slice(f.start, f.end).replace(/[^\s]/gu, "█"));
    counts[f.kind]++; pos = f.end;
  }
  return { text: out + text.slice(pos), counts };
}
export const textRedactor = defineTool({
  id: "text-redactor", name: "Text Redactor", category: "security", alsoIn: ["text"],
  description: "Black out emails, phone numbers, card numbers and names you list. Check the result before sharing.", keywords: ["redact", "censor", "mask", "pii", "privacy", "email", "credit card", "anonymize"],
  accepts: { text: true },
  processing: "local",
  options: [
    { kind: "boolean", key: "emails", label: "Email addresses", default: true },
    { kind: "boolean", key: "phones", label: "Phone numbers", default: true },
    { kind: "boolean", key: "cards", label: "Card numbers (checked with the Luhn test)", default: true },
    { kind: "textarea", key: "names", label: "Names or words to hide (one per line)", default: "" },
    { kind: "select", key: "style", label: "Replace with", default: "block", options: [{ value: "block", label: "Black blocks" }, { value: "label", label: "Labels like [EMAIL]" }] },
  ],
  async run(input, o) {
    const r = redactText(needText(input), { emails: optB(o, "emails"), phones: optB(o, "phones"), cards: optB(o, "cards"), names: optS(o, "names").split(/[\n,]/) }, optS(o, "style") === "label" ? "label" : "block");
    const total = r.counts.card + r.counts.email + r.counts.name + r.counts.phone;
    return { text: r.text, meta: { redacted: total, emails: r.counts.email, phones: r.counts.phone, cards: r.counts.card, names: r.counts.name } };
  },
});

/* ------------------------------------------------------------------ EXIF */

type Group = "Camera" | "Photo" | "Date" | "Location" | "Other";
export interface ExifField { group: Group; name: string; value: string }
export interface ExifReport { found: boolean; fields: ExifField[]; gps?: { lat: number; lon: number; alt?: number }; notes: string[] }

/** Locate the Exif TIFF block inside a JPEG. */
export function findExifSegment(b: Uint8Array): { start: number; end: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new ToolError("This is not a JPEG photo. EXIF reading works on .jpg and .jpeg files.");
  for (const s of jpegSegments(b)) if (isExifSeg(b, s)) return { start: s.start + 10, end: s.end };
  return null;
}
interface Seg { marker: number; start: number; end: number }
export function jpegSegments(b: Uint8Array): Seg[] {
  const segs: Seg[] = [];
  let i = 2;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) break;
    const m = b[i + 1]!;
    if (m === 0xff) { i++; continue; }
    if (m === 0xda || m === 0xd9) break;
    if ((m >= 0xd0 && m <= 0xd8) || m === 0x01) { segs.push({ marker: m, start: i, end: i + 2 }); i += 2; continue; }
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    if (len < 2 || i + 2 + len > b.length) throw new ToolError("This JPEG looks damaged (a metadata block runs past the end of the file).");
    segs.push({ marker: m, start: i, end: i + 2 + len });
    i += 2 + len;
  }
  return segs;
}
const ascii = (b: Uint8Array, s: number, e: number) => String.fromCharCode(...b.subarray(s, Math.min(e, b.length)));
const isExifSeg = (b: Uint8Array, s: Seg) => s.marker === 0xe1 && ascii(b, s.start + 4, s.start + 10) === "Exif\0\0";
/** Where the first picture ends (after its EOI marker). Phones append more images or video, with their own GPS. */
function pictureEnd(b: Uint8Array, from: number): number {
  let i = from;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1]!;
    if (m === 0xd9) return i + 2;
    if (m === 0xff) i++;
    else if (m === 0x00 || (m >= 0xd0 && m <= 0xd8) || m === 0x01) i += 2;
    else i += 2 + (((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0));
  }
  return b.length;
}

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8 };
const ORIENT = ["", "Normal", "Mirrored", "Rotated 180°", "Mirrored vertically", "Mirrored, rotated 90° left", "Rotated 90° right", "Mirrored, rotated 90° right", "Rotated 90° left"];
type RawVal = number[] | string | Uint8Array;
interface Reader { dv: DataView; b: Uint8Array; base: number; le: boolean }
function readIfd(r: Reader, off: number): { tag: number; val: RawVal }[] {
  const out: { tag: number; val: RawVal }[] = [];
  const { dv, base, le } = r;
  if (base + off + 2 > dv.byteLength) return out;
  const n = Math.min(dv.getUint16(base + off, le), 512);
  for (let i = 0; i < n; i++) {
    const e = base + off + 2 + i * 12;
    if (e + 12 > dv.byteLength) break;
    const tag = dv.getUint16(e, le), type = dv.getUint16(e + 2, le), count = dv.getUint32(e + 4, le), size = (TYPE_SIZE[type] ?? 0) * count;
    if (!size || count > 1_000_000) continue;
    const at = size <= 4 ? e + 8 : base + dv.getUint32(e + 8, le);
    if (at < 0 || at + size > dv.byteLength) continue;
    let val: RawVal;
    if (type === 2) { val = new TextDecoder().decode(r.b.subarray(at, at + size)).replace(/\0.*$/s, "").trim(); }
    else if (type === 7 || type === 1 || type === 6) val = r.b.slice(at, at + size);
    else {
      const nums: number[] = [];
      for (let k = 0; k < Math.min(count, 64); k++) {
        if (type === 3) nums.push(dv.getUint16(at + k * 2, le));
        else if (type === 8) nums.push(dv.getInt16(at + k * 2, le));
        else if (type === 4) nums.push(dv.getUint32(at + k * 4, le));
        else if (type === 9) nums.push(dv.getInt32(at + k * 4, le));
        else if (type === 5) { const d = dv.getUint32(at + k * 8 + 4, le); nums.push(d ? dv.getUint32(at + k * 8, le) / d : 0); }
        else if (type === 10) { const d = dv.getInt32(at + k * 8 + 4, le); nums.push(d ? dv.getInt32(at + k * 8, le) / d : 0); }
      }
      val = nums;
    }
    out.push({ tag, val });
  }
  return out;
}
const num = (v: RawVal | undefined) => (Array.isArray(v) ? v[0] : undefined);
const trim = (n: number) => String(Math.round(n * 1000) / 1000);
const FLASH = (v: number) => (v & 1 ? "Fired" : "Did not fire");

export function parseExif(bytes: Uint8Array): ExifReport {
  const seg = findExifSegment(bytes);
  if (!seg) return { found: false, fields: [], notes: [] };
  const b = bytes.subarray(seg.start, seg.end);
  if (b.length < 8) return { found: false, fields: [], notes: [] };
  const le = b[0] === 0x49 && b[1] === 0x49;
  if (!le && !(b[0] === 0x4d && b[1] === 0x4d)) throw new ToolError("The EXIF block in this photo is damaged.");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const r: Reader = { dv, b, base: 0, le };
  const fields: ExifField[] = [], notes: string[] = [];
  const put = (group: Group, name: string, value: string | undefined) => { if (value) fields.push({ group, name, value }); };
  const str = (v: RawVal | undefined) => (typeof v === "string" ? v : undefined);
  const ifd0 = readIfd(r, dv.getUint32(4, le));
  const get = (list: { tag: number; val: RawVal }[], t: number) => list.find((e) => e.tag === t)?.val;
  put("Camera", "Make", str(get(ifd0, 0x010f))); put("Camera", "Model", str(get(ifd0, 0x0110)));
  put("Camera", "Software", str(get(ifd0, 0x0131)));
  put("Photo", "Description", str(get(ifd0, 0x010e)));
  const o = num(get(ifd0, 0x0112)); if (o) put("Photo", "Orientation", ORIENT[o] ?? String(o));
  put("Date", "Modified", str(get(ifd0, 0x0132)));
  put("Other", "Artist", str(get(ifd0, 0x013b))); put("Other", "Copyright", str(get(ifd0, 0x8298)));
  const exifPtr = num(get(ifd0, 0x8769)), gpsPtr = num(get(ifd0, 0x8825));
  if (exifPtr) {
    const ex = readIfd(r, exifPtr);
    put("Camera", "Lens", str(get(ex, 0xa434))); put("Camera", "Lens maker", str(get(ex, 0xa433)));
    put("Other", "Camera owner", str(get(ex, 0xa430))); put("Other", "Camera serial number", str(get(ex, 0xa431))); put("Other", "Lens serial number", str(get(ex, 0xa435)));
    const et = num(get(ex, 0x829a)); if (et) put("Photo", "Exposure time", et < 1 ? `1/${Math.round(1 / et)} s` : `${trim(et)} s`);
    const fn = num(get(ex, 0x829d)); if (fn) put("Photo", "Aperture", `f/${trim(fn)}`);
    const iso = num(get(ex, 0x8827)); if (iso) put("Photo", "ISO", String(iso));
    const fl = num(get(ex, 0x920a)); if (fl) put("Photo", "Focal length", `${trim(fl)} mm`);
    const bias = num(get(ex, 0x9204)); if (bias !== undefined) put("Photo", "Exposure bias", `${trim(bias)} EV`);
    const flash = num(get(ex, 0x9209)); if (flash !== undefined) put("Photo", "Flash", FLASH(flash));
    const w = num(get(ex, 0xa002)), h = num(get(ex, 0xa003)); if (w && h) put("Photo", "Size", `${w} × ${h} px`);
    put("Date", "Taken", str(get(ex, 0x9003))); put("Date", "Digitised", str(get(ex, 0x9004))); put("Date", "Time zone offset", str(get(ex, 0x9011)) ?? str(get(ex, 0x9010)));
    const uc = get(ex, 0x9286);
    if (uc instanceof Uint8Array && uc.length > 8) { const t = new TextDecoder().decode(uc.subarray(8)).replace(/\0/g, "").trim(); put("Other", "User comment", t); }
  }
  let gps: ExifReport["gps"];
  if (gpsPtr) {
    const g = readIfd(r, gpsPtr);
    const dms = (v: RawVal | undefined) => (Array.isArray(v) && v.length >= 3 ? v[0]! + v[1]! / 60 + v[2]! / 3600 : undefined);
    let lat = dms(get(g, 2)), lon = dms(get(g, 4));
    if (lat !== undefined && lon !== undefined) {
      if (str(get(g, 1))?.toUpperCase().startsWith("S")) lat = -lat;
      if (str(get(g, 3))?.toUpperCase().startsWith("W")) lon = -lon;
      gps = { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 };
      const alt = num(get(g, 6)); if (alt !== undefined) gps.alt = (get(g, 5) instanceof Uint8Array && (get(g, 5) as Uint8Array)[0] === 1 ? -alt : alt);
      put("Location", "Latitude", String(gps.lat)); put("Location", "Longitude", String(gps.lon));
      if (gps.alt !== undefined) put("Location", "Altitude", `${trim(gps.alt)} m`);
      const dir = num(get(g, 0x11)); if (dir !== undefined) put("Location", "Facing", `${trim(dir)}°`);
      put("Date", "GPS date", str(get(g, 0x1d)));
    }
  }
  if (gps) notes.push(`Anyone with this file can see where it was taken (${gps.lat}, ${gps.lon}).`);
  if (fields.some((f) => f.name === "Camera serial number")) notes.push("It includes your camera's serial number, which can link photos to one device.");
  if (fields.some((f) => f.name === "Taken")) notes.push("It records the exact date and time the photo was taken.");
  if (fields.some((f) => f.name === "Make" || f.name === "Model")) notes.push("It names the device that took it.");
  return { found: true, fields, gps, notes };
}
export function formatExif(r: ExifReport): string {
  if (!r.found) return "No EXIF data in this photo. It does not carry camera, time or location details.";
  const out: string[] = [];
  for (const g of ["Camera", "Photo", "Date", "Location", "Other"] as Group[]) {
    const fs = r.fields.filter((f) => f.group === g);
    if (fs.length) out.push(g, ...fs.map((f) => `  ${f.name.padEnd(22)}${f.value}`), "");
  }
  if (!r.fields.length) out.push("The EXIF block is present but holds no readable fields.", "");
  if (r.notes.length) out.push("What this photo gives away", ...r.notes.map((n) => `  - ${n}`));
  return out.join("\n").trimEnd();
}
const IMG_JPEG = ["image/jpeg"];
export const exifViewer = defineTool({
  id: "exif-viewer", name: "EXIF Viewer", category: "security", alsoIn: ["images"],
  description: "See what a JPEG photo reveals: camera, settings, time and GPS location.", keywords: ["exif", "metadata", "gps", "camera", "photo", "location", "privacy"],
  accepts: { mime: IMG_JPEG, min: 1, max: 10 }, processing: "local", options: [],
  async run(input) {
    const fs = input.files ?? [];
    if (!fs.length) throw new ToolError("Add a JPEG photo first.");
    const blocks = fs.map((f) => { const r = parseExif(f.bytes); return (fs.length > 1 ? `=== ${f.name} ===\n` : "") + formatExif(r); });
    const first = parseExif(fs[0]!.bytes);
    return { text: blocks.join("\n\n"), meta: { fields: first.fields.length, "has GPS": first.gps ? "yes" : "no" } };
  },
});

/** Strip metadata from a JPEG byte-for-byte; the picture data is never re-encoded. */
export function stripJpegMetadata(b: Uint8Array, opt: { keepOrientation: boolean; removeAll: boolean }): { bytes: Uint8Array; removed: number; hadGps: boolean } {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new ToolError("This is not a JPEG photo. Only .jpg and .jpeg files can be cleaned without re-encoding.");
  const segs = jpegSegments(b);
  let orientation = 0, hadGps = false;
  const drop = new Set<Seg>();
  for (const s of segs) {
    // APP1 is Exif and XMP (including extended XMP); APP2 "MPF" points at extra pictures that are cut off below.
    if (s.marker === 0xe1 || (s.marker === 0xe2 && ascii(b, s.start + 4, s.start + 8) === "MPF\0")) drop.add(s);
    // Other app blocks and comments. APP0 (JFIF), APP2 (colour profile) and APP14 (Adobe colour) are needed to draw it.
    else if (opt.removeAll && (s.marker === 0xfe || (s.marker >= 0xe3 && s.marker <= 0xef && s.marker !== 0xee))) drop.add(s);
  }
  try { const r = parseExif(b); orientation = Number(r.fields.find((f) => f.name === "Orientation") ? ORIENT.indexOf(r.fields.find((f) => f.name === "Orientation")!.value) : 0); hadGps = !!r.gps; } catch { /* damaged exif: just drop it */ }
  const lastSegEnd = segs.length ? segs[segs.length - 1]!.end : 2;
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let removed = 0, inserted = false;
  const keep = opt.keepOrientation && orientation > 0 ? minimalOrientationApp1(orientation) : null;
  const insert = () => { if (keep && !inserted) { parts.push(keep); inserted = true; } };
  for (const s of segs) {
    if (drop.has(s)) { removed += s.end - s.start; continue; }
    if (s.marker !== 0xe0) insert();
    parts.push(b.subarray(s.start, s.end));
  }
  insert();
  const end = pictureEnd(b, lastSegEnd);
  parts.push(b.subarray(lastSegEnd, end));
  removed += b.length - end;
  if (keep) removed -= keep.length;
  const total = parts.reduce((n, p) => n + p.length, 0), out = new Uint8Array(total);
  let p = 0; for (const x of parts) { out.set(x, p); p += x.length; }
  return { bytes: out, removed: Math.max(0, removed), hadGps };
}
function minimalOrientationApp1(o: number): Uint8Array {
  const t = new Uint8Array([0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);
  return t;
}
export const exifRemover = defineTool({
  id: "exif-remover", name: "EXIF Remover", category: "security", alsoIn: ["images"],
  description: "Strip GPS, camera and other metadata from JPEGs without re-encoding the picture.", keywords: ["exif", "remove", "strip", "metadata", "gps", "privacy", "clean", "photo"],
  accepts: { mime: IMG_JPEG, min: 1, max: 50 }, processing: "local",
  options: [
    { kind: "boolean", key: "keepOrientation", label: "Keep the rotation so the photo still shows upright", default: true },
    { kind: "boolean", key: "removeAll", label: "Also remove comments and IPTC captions", default: true },
  ],
  async run(input, o) {
    const fs = input.files ?? [];
    if (!fs.length) throw new ToolError("Add a JPEG photo first.");
    const used = new Set<string>(), files: OutputFile[] = [];
    let removed = 0, gps = 0;
    for (const f of fs) {
      const r = stripJpegMetadata(f.bytes, { keepOrientation: optB(o, "keepOrientation"), removeAll: optB(o, "removeAll") });
      removed += r.removed; if (r.hadGps) gps++;
      const dot = f.name.lastIndexOf("."), base = (dot > 0 ? f.name.slice(0, dot) : f.name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_") || "photo";
      files.push({ name: uniqueName(`${base}-clean.jpg`, used), mime: "image/jpeg", bytes: r.bytes });
    }
    return { text: `Cleaned ${fs.length} photo${fs.length > 1 ? "s" : ""}. Removed ${formatBytes(removed)} of metadata${gps ? `, including GPS location from ${gps}` : ""}. The picture itself is untouched.`, files, meta: { photos: fs.length, "photos with GPS": gps, "metadata removed": formatBytes(removed) } };
  },
});

/* ------------------------------------------------------------------ file encryption */

const MAGIC = enc.encode("GZBXENC\u0001"); // 8 bytes: format name + version 1
const HEADER_LEN = 8 + 4 + 16 + 12;
export const ENC_ITERATIONS = 310_000;
const MIN_ITER = 210_000, MAX_ITER = 5_000_000, MAX_FILE = 200 * 1024 * 1024;
async function aesKey(pass: string, salt: Uint8Array, iter: number) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: bs(salt), iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
/**
 * Format: "GZBXENC\x01" | iterations u32 BE | salt 16 | iv 12 | AES-256-GCM(ciphertext+tag).
 * The first 40 bytes are authenticated as additional data. Plaintext = u16 BE name length | UTF-8 name | file bytes.
 */
export async function encryptBytes(data: Uint8Array, name: string, pass: string): Promise<Uint8Array> {
  if (!pass) throw new ToolError("Choose a password.");
  const nameBytes = enc.encode(name).subarray(0, 1024);
  const plain = new Uint8Array(2 + nameBytes.length + data.length);
  plain[0] = nameBytes.length >> 8; plain[1] = nameBytes.length & 255; plain.set(nameBytes, 2); plain.set(data, 2 + nameBytes.length);
  const header = new Uint8Array(HEADER_LEN);
  header.set(MAGIC, 0); new DataView(header.buffer).setUint32(8, ENC_ITERATIONS);
  header.set(randBytes(16), 12); header.set(randBytes(12), 28);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: bs(header.subarray(28, 40)), additionalData: bs(header) }, await aesKey(pass, header.subarray(12, 28), ENC_ITERATIONS), bs(plain)));
  const out = new Uint8Array(HEADER_LEN + ct.length);
  out.set(header, 0); out.set(ct, HEADER_LEN);
  return out;
}
export async function decryptBytes(file: Uint8Array, pass: string): Promise<{ data: Uint8Array; name: string }> {
  if (file.length < HEADER_LEN + 16 + 2 || MAGIC.some((m, i) => file[i] !== m)) throw new ToolError("This is not a file made by Encrypt File.");
  const iter = new DataView(file.buffer, file.byteOffset, file.byteLength).getUint32(8);
  if (iter < MIN_ITER || iter > MAX_ITER) throw new ToolError("This file's header is damaged or unsafe.");
  let plain: Uint8Array;
  try {
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bs(file.subarray(28, 40)), additionalData: bs(file.subarray(0, HEADER_LEN)) }, await aesKey(pass, file.subarray(12, 28), iter), bs(file.subarray(HEADER_LEN))));
  } catch { throw new ToolError("Wrong password, or the file was changed."); }
  const n = (plain[0]! << 8) | plain[1]!;
  return { name: new TextDecoder().decode(plain.subarray(2, 2 + n)), data: plain.subarray(2 + n) };
}
const safeName = (n: string) => n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "").trim() || "file";
const filePass = { kind: "text" as const, key: "password", label: "Password", default: "", placeholder: "choose a strong one" };
export const encryptFile = defineTool({
  id: "encrypt-file", name: "Encrypt File", category: "security", alsoIn: ["files"],
  description: "Lock any file with a password (AES-256-GCM). Lose the password and it cannot be opened.", keywords: ["encrypt", "file", "aes", "password", "lock", "protect", "secure"],
  accepts: { mime: ["*/*"], min: 1, max: 20 }, processing: "local", options: [filePass],
  async run(input, o, ctx) {
    const fs = input.files ?? [];
    if (!fs.length) throw new ToolError("Add a file first.");
    const pass = optS(o, "password");
    if (!pass) throw new ToolError("Choose a password.");
    const used = new Set<string>(), files: OutputFile[] = [];
    for (const [i, f] of fs.entries()) {
      if (ctx.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      if (f.bytes.length > MAX_FILE) throw new ToolError(`${f.name} is over 200 MB. Encrypt a smaller file or split it first.`);
      files.push({ name: uniqueName(safeName(f.name) + ".enc", used), mime: "application/octet-stream", bytes: await encryptBytes(f.bytes, f.name, pass) });
      ctx.onProgress((i + 1) / fs.length);
    }
    return { text: `Encrypted ${files.length} file${files.length > 1 ? "s" : ""}. Keep the password safe: there is no way to recover it.`, files, meta: { cipher: "AES-256-GCM", kdf: `PBKDF2-SHA256 ${ENC_ITERATIONS}` } };
  },
});
export const decryptFile = defineTool({
  id: "decrypt-file", name: "Decrypt File", category: "security", alsoIn: ["files"],
  description: "Open a .enc file made by Encrypt File and get the original back.", keywords: ["decrypt", "file", "aes", "unlock", "enc", "password"],
  accepts: { mime: ["*/*"], min: 1, max: 20 }, processing: "local", options: [filePass],
  async run(input, o, ctx) {
    const fs = input.files ?? [];
    if (!fs.length) throw new ToolError("Add a .enc file first.");
    const pass = optS(o, "password");
    if (!pass) throw new ToolError("Enter the password.");
    const used = new Set<string>(), files: OutputFile[] = [];
    for (const [i, f] of fs.entries()) {
      if (ctx.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const r = await decryptBytes(f.bytes, pass);
      files.push({ name: uniqueName(safeName(r.name), used), mime: "application/octet-stream", bytes: r.data });
      ctx.onProgress((i + 1) / fs.length);
    }
    return { text: `Decrypted ${files.length} file${files.length > 1 ? "s" : ""}.`, files };
  },
});

/* ------------------------------------------------------------------ TOTP */

export function base32Decode(s: string): Uint8Array {
  const clean = s.toUpperCase().replace(/[\s=-]/g, "");
  if (!clean) throw new ToolError("Paste the secret key or the otpauth:// link first.");
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, acc = 0;
  const out: number[] = [];
  for (const c of clean) {
    const v = A.indexOf(c);
    if (v < 0) throw new ToolError("A 2FA secret uses only the letters A-Z and the digits 2-7.");
    acc = (acc << 5) | v; bits += 5;
    if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); acc &= (1 << bits) - 1; }
  }
  return Uint8Array.from(out);
}
export type TotpAlgo = "SHA-1" | "SHA-256" | "SHA-512";
export async function hotp(key: Uint8Array, counter: number, digits: number, algo: TotpAlgo): Promise<string> {
  const msg = new Uint8Array(8), dv = new DataView(msg.buffer);
  dv.setUint32(0, Math.floor(counter / 0x100000000)); dv.setUint32(4, counter >>> 0);
  const k = await crypto.subtle.importKey("raw", bs(key), { name: "HMAC", hash: algo }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", k, msg));
  const off = h[h.length - 1]! & 15;
  const code = (((h[off]! & 0x7f) << 24) | (h[off + 1]! << 16) | (h[off + 2]! << 8) | h[off + 3]!) % 10 ** digits;
  return String(code).padStart(digits, "0");
}
export async function totp(key: Uint8Array, unixSec: number, o: { digits?: number; period?: number; algo?: TotpAlgo } = {}): Promise<string> {
  return hotp(key, Math.floor(unixSec / (o.period ?? 30)), o.digits ?? 6, o.algo ?? "SHA-1");
}
export function parseOtpauth(s: string): { secret: string; digits?: number; period?: number; algo?: TotpAlgo; issuer?: string; account?: string } {
  let u: URL;
  try { u = new URL(s.trim()); } catch { throw new ToolError("That is not a valid otpauth:// link."); }
  if (u.protocol !== "otpauth:") throw new ToolError("That is not an otpauth:// link.");
  if (u.hostname.toLowerCase() !== "totp") throw new ToolError("Only time-based (totp) links are supported. This one is counter-based.");
  const secret = u.searchParams.get("secret");
  if (!secret) throw new ToolError("The link has no secret in it.");
  const a = (u.searchParams.get("algorithm") ?? "SHA1").toUpperCase().replace("SHA", "SHA-").replace("SHA--", "SHA-");
  let label = u.pathname.replace(/^\//, "");
  try { label = decodeURIComponent(label); } catch { /* show the label as written */ }
  if (!["SHA-1", "SHA-256", "SHA-512"].includes(a)) throw new ToolError(`This link uses ${a.replace("SHA-", "SHA")}, which is not supported. Only SHA1, SHA256 and SHA512 are.`);
  const num = (k: string) => { const v = Number(u.searchParams.get(k)); return v > 0 ? v : undefined; };
  const d = num("digits"), p = num("period");
  if ((d && ![6, 7, 8].includes(d)) || (p && !Number.isInteger(p))) throw new ToolError("The link asks for an unusual code length or period that is not supported.");
  return { secret, digits: num("digits"), period: num("period"), algo: a as TotpAlgo, issuer: u.searchParams.get("issuer") ?? (label.includes(":") ? label.split(":")[0] : undefined), account: label.includes(":") ? label.split(":").slice(1).join(":") : label };
}
const grp = (c: string) => (c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c.length === 8 ? `${c.slice(0, 4)} ${c.slice(4)}` : c);
export const totpGenerator = defineTool({
  id: "totp-generator", name: "2FA Code Generator (TOTP)", category: "security",
  description: "Make the current 2FA code from a base32 secret or an otpauth:// link.", keywords: ["totp", "2fa", "authenticator", "otp", "two factor", "otpauth", "google authenticator", "rfc 6238"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "number", key: "digits", label: "Digits", default: 6, min: 6, max: 8 },
    { kind: "number", key: "period", label: "Seconds per code", default: 30, min: 10, max: 120 },
    { kind: "select", key: "algo", label: "Algorithm", default: "SHA-1", options: [{ value: "SHA-1", label: "SHA-1 (most apps)" }, { value: "SHA-256", label: "SHA-256" }, { value: "SHA-512", label: "SHA-512" }] },
    { kind: "text", key: "at", label: "Use this time instead of now (optional)", default: "", placeholder: "2025-01-31T12:00:00Z or Unix seconds" },
  ],
  async run(input, o) {
    const raw = needText(input, "a secret key or otpauth link").trim();
    let secret = raw, digits = clampInt(optN(o, "digits"), 6, 8), period = clampInt(optN(o, "period"), 10, 120), algo = optS(o, "algo") as TotpAlgo, who = "";
    if (/^otpauth:/i.test(raw)) {
      const p = parseOtpauth(raw);
      secret = p.secret; digits = p.digits ?? digits; period = p.period ?? period; algo = p.algo ?? algo;
      who = [p.issuer, p.account].filter(Boolean).join(" / ");
    }
    const key = base32Decode(secret);
    if (key.length < 10) throw new ToolError("That secret is too short to be a real 2FA key.");
    const t = Math.floor(parseWhen(optS(o, "at")) / 1000);
    const [cur, prev, next] = await Promise.all([totp(key, t, { digits, period, algo }), totp(key, t - period, { digits, period, algo }), totp(key, t + period, { digits, period, algo })]);
    const left = period - (t % period);
    return { text: `${who ? `Account: ${who}\n` : ""}Code: ${grp(cur)}\nExpires in: ${left} s\nPrevious: ${grp(prev)}\nNext: ${grp(next)}`, meta: { code: cur, "seconds left": left, algorithm: algo } };
  },
});

/* ------------------------------------------------------------------ key pairs */

export const pemWrap = (label: string, der: Uint8Array) => `-----BEGIN ${label}-----\n${bytesToBase64(der).match(/.{1,64}/g)!.join("\n")}\n-----END ${label}-----`;
interface Tlv { tag: number; start: number; end: number }
function tlv(b: Uint8Array, o: number): Tlv {
  const tag = b[o]!; let len = b[o + 1]!, p = o + 2;
  if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = len * 256 + b[p + i]!; p += n; }
  if (p + len > b.length) throw new ToolError("The generated key had an unexpected format.");
  return { tag, start: p, end: p + len };
}
/** PKCS#8 RSA private key -> PKCS#1 ("BEGIN RSA PRIVATE KEY"). */
export function pkcs8ToPkcs1(der: Uint8Array): Uint8Array {
  const outer = tlv(der, 0), ver = tlv(der, outer.start), alg = tlv(der, ver.end), oct = tlv(der, alg.end);
  if (oct.tag !== 4) throw new ToolError("The generated key had an unexpected format.");
  return der.slice(oct.start, oct.end);
}
/** SPKI RSA public key -> PKCS#1 ("BEGIN RSA PUBLIC KEY"). */
export function spkiToPkcs1(der: Uint8Array): Uint8Array {
  const outer = tlv(der, 0), alg = tlv(der, outer.start), bit = tlv(der, alg.end);
  if (bit.tag !== 3) throw new ToolError("The generated key had an unexpected format.");
  return der.slice(bit.start + 1, bit.end);
}
export type KeyAlgo = "ed25519" | "ecdsa-p256" | "ecdsa-p384" | "ecdsa-p521" | "rsa-2048" | "rsa-3072" | "rsa-4096";
function genParams(a: KeyAlgo): { p: Record<string, unknown>; usages: KeyUsage[] } {
  if (a === "ed25519") return { p: { name: "Ed25519" }, usages: ["sign", "verify"] };
  if (a.startsWith("ecdsa")) return { p: { name: "ECDSA", namedCurve: "P-" + a.slice(7) }, usages: ["sign", "verify"] };
  if (a.startsWith("rsa")) return { p: { name: "RSASSA-PKCS1-v1_5", modulusLength: Number(a.slice(4)), publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, usages: ["sign", "verify"] };
  throw new ToolError("Unknown key type.");
}
export async function generateKeyPair(a: KeyAlgo): Promise<{ privatePem: string; publicPem: string; privateDer: Uint8Array; publicDer: Uint8Array; privateJwk: JsonWebKey; publicJwk: JsonWebKey }> {
  const { p, usages } = genParams(a);
  let pair: CryptoKeyPair;
  try { pair = (await crypto.subtle.generateKey(p as unknown as Algorithm, true, usages)) as CryptoKeyPair; }
  catch { throw new ToolError(a === "ed25519" ? "This browser cannot make Ed25519 keys yet. Try ECDSA P-256 or RSA instead." : "This browser could not make that kind of key."); }
  const privateDer = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)), publicDer = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
  return { privateDer, publicDer, privatePem: pemWrap("PRIVATE KEY", privateDer), publicPem: pemWrap("PUBLIC KEY", publicDer), privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey), publicJwk: await crypto.subtle.exportKey("jwk", pair.publicKey) };
}
const KEY_NOTE = "Keep the private key secret. This key was made in your browser and was never sent anywhere.";
export const keyPairGenerator = defineTool({
  id: "key-pair-generator", name: "Key Pair Generator", category: "security", alsoIn: ["developer"],
  description: "Make Ed25519, ECDSA or RSA key pairs as PEM and JWK, entirely in your browser.", keywords: ["key pair", "keypair", "ed25519", "ecdsa", "rsa", "pem", "jwk", "public key", "private key"],
  accepts: {}, processing: "local",
  options: [
    { kind: "select", key: "algo", label: "Key type", default: "ed25519", options: [{ value: "ed25519", label: "Ed25519 (modern, small)" }, { value: "ecdsa-p256", label: "ECDSA P-256" }, { value: "ecdsa-p384", label: "ECDSA P-384" }, { value: "ecdsa-p521", label: "ECDSA P-521" }, { value: "rsa-2048", label: "RSA 2048" }, { value: "rsa-3072", label: "RSA 3072" }, { value: "rsa-4096", label: "RSA 4096 (slow)" }] },
    { kind: "select", key: "format", label: "Format", default: "pem", options: [{ value: "pem", label: "PEM" }, { value: "jwk", label: "JWK (JSON)" }, { value: "both", label: "Both" }] },
  ],
  async run(_i, o) {
    const algo = optS(o, "algo") as KeyAlgo, fmt = optS(o, "format");
    if (!["ed25519", "ecdsa-p256", "ecdsa-p384", "ecdsa-p521", "rsa-2048", "rsa-3072", "rsa-4096"].includes(algo)) throw new ToolError("Pick a key type.");
    const k = await generateKeyPair(algo);
    const pem = `${k.privatePem}\n\n${k.publicPem}`, jwk = `// private key (JWK)\n${JSON.stringify(k.privateJwk, null, 2)}\n\n// public key (JWK)\n${JSON.stringify(k.publicJwk, null, 2)}`;
    return { text: `${fmt === "jwk" ? jwk : fmt === "both" ? `${pem}\n\n${jwk}` : pem}\n\n${KEY_NOTE}`, meta: { type: algo } };
  },
});

export const rsaKeyGenerator = defineTool({
  id: "rsa-key-generator", name: "RSA Key Generator", category: "security", alsoIn: ["developer"],
  description: "Generate a 2048 to 4096 bit RSA key pair as PEM, in PKCS#8 or PKCS#1 form.", keywords: ["rsa", "key", "pem", "pkcs8", "pkcs1", "private key", "public key", "openssl"],
  accepts: {}, processing: "local",
  options: [
    { kind: "select", key: "bits", label: "Key size", default: "2048", options: [{ value: "2048", label: "2048 bits" }, { value: "3072", label: "3072 bits" }, { value: "4096", label: "4096 bits (slow)" }] },
    { kind: "select", key: "form", label: "PEM style", default: "pkcs8", options: [{ value: "pkcs8", label: "PKCS#8 / SPKI (BEGIN PRIVATE KEY)" }, { value: "pkcs1", label: "PKCS#1 (BEGIN RSA PRIVATE KEY)" }] },
  ],
  async run(_i, o) {
    const bits = optS(o, "bits");
    if (!["2048", "3072", "4096"].includes(bits)) throw new ToolError("Choose 2048, 3072 or 4096 bits.");
    const k = await generateKeyPair(`rsa-${bits}` as KeyAlgo);
    const text = optS(o, "form") === "pkcs1" ? `${pemWrap("RSA PRIVATE KEY", pkcs8ToPkcs1(k.privateDer))}\n\n${pemWrap("RSA PUBLIC KEY", spkiToPkcs1(k.publicDer))}` : `${k.privatePem}\n\n${k.publicPem}`;
    return { text: `${text}\n\n${KEY_NOTE}`, meta: { bits: Number(bits), exponent: 65537 } };
  },
});

/* ------------------------------------------------------------------ OpenSSH ed25519 */

const u32 = (n: number) => Uint8Array.of(n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
const sshStr = (b: Uint8Array | string) => { const x = typeof b === "string" ? enc.encode(b) : b; return concat(u32(x.length), x); };
function concat(...p: Uint8Array[]): Uint8Array { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; }
/** Serialise an unencrypted OpenSSH "openssh-key-v1" Ed25519 private key plus its authorized_keys line. */
export function buildOpenSshEd25519(seed: Uint8Array, pub: Uint8Array, comment: string, check = crypto.getRandomValues(new Uint32Array(1))[0]!): { privatePem: string; publicLine: string; fingerprint: string; blob: Uint8Array } {
  if (seed.length !== 32 || pub.length !== 32) throw new ToolError("Ed25519 keys must be 32 bytes.");
  const blob = concat(sshStr("ssh-ed25519"), sshStr(pub));
  let priv = concat(u32(check), u32(check), sshStr("ssh-ed25519"), sshStr(pub), sshStr(concat(seed, pub)), sshStr(comment));
  const pad = (8 - (priv.length % 8)) % 8;
  priv = concat(priv, Uint8Array.from({ length: pad }, (_, i) => i + 1));
  const file = concat(enc.encode("openssh-key-v1\0"), sshStr("none"), sshStr("none"), sshStr(""), u32(1), sshStr(blob), sshStr(priv));
  const privatePem = `-----BEGIN OPENSSH PRIVATE KEY-----\n${bytesToBase64(file).match(/.{1,70}/g)!.join("\n")}\n-----END OPENSSH PRIVATE KEY-----\n`;
  return { privatePem, publicLine: `ssh-ed25519 ${bytesToBase64(blob)}${comment ? " " + comment : ""}`, fingerprint: "", blob };
}
export async function sshFingerprint(blob: Uint8Array): Promise<string> {
  return "SHA256:" + bytesToBase64(new Uint8Array(await crypto.subtle.digest("SHA-256", bs(blob)))).replace(/=+$/, "");
}
export const sshKeyGenerator = defineTool({
  id: "ssh-key-generator", name: "SSH Key Generator", category: "security", alsoIn: ["developer"],
  description: "Make an Ed25519 SSH key pair (id_ed25519 and id_ed25519.pub) for logins and Git.", keywords: ["ssh", "key", "ed25519", "openssh", "id_ed25519", "git", "github", "authorized_keys"],
  accepts: {}, processing: "local",
  options: [{ kind: "text", key: "comment", label: "Comment (shown at the end of the public key)", default: "", placeholder: "you@laptop" }],
  async run(_i, o) {
    const comment = optS(o, "comment").replace(/[\r\n]/g, " ").trim().slice(0, 200);
    let pair: CryptoKeyPair;
    try { pair = (await crypto.subtle.generateKey({ name: "Ed25519" } as unknown as Algorithm, true, ["sign", "verify"])) as CryptoKeyPair; }
    catch { throw new ToolError("This browser cannot make Ed25519 keys yet. Update your browser or use the Key Pair Generator with ECDSA."); }
    const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)), pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    if (pkcs8.length !== 48) throw new ToolError("The generated key had an unexpected format.");
    const k = buildOpenSshEd25519(pkcs8.slice(16), pub, comment);
    const fp = await sshFingerprint(k.blob);
    return {
      text: `${k.privatePem}\n${k.publicLine}\n\nFingerprint: ${fp}\n\nSave the first block as id_ed25519 (chmod 600) and the one-line key as id_ed25519.pub. The private key has no passphrase. ${KEY_NOTE}`,
      files: [{ name: "id_ed25519", mime: "application/octet-stream", bytes: enc.encode(k.privatePem) }, { name: "id_ed25519.pub", mime: "text/plain", bytes: enc.encode(k.publicLine + "\n") }],
      meta: { type: "ssh-ed25519", fingerprint: fp },
    };
  },
});

export const securityMoreTools = [
  passphraseGenerator, randomStringGenerator, exifViewer, exifRemover, textRedactor, tokenInspector, randomHexGenerator, randomBase64KeyGenerator, pinGenerator,
  encryptFile, decryptFile, totpGenerator, keyPairGenerator, sshKeyGenerator, rsaKeyGenerator,
];
