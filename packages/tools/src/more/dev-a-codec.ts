import { ToolError, type OptionField } from "@flick/core";
import { base64ToBytes, defineTool, needText, optB, optN, optS } from "../util";

const enc = new TextEncoder();
const utf8 = (b: Uint8Array) => {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); }
  catch { throw new ToolError("Those bytes are not valid UTF-8 text, so they cannot be shown as text."); }
};
const MODE = (a: string, b: string, def = "encode"): OptionField => ({
  kind: "select", key: "mode", label: "Direction", default: def,
  options: [{ value: "encode", label: a }, { value: "decode", label: b }],
});

/* ---------- Base64 decoder ---------- */
export function sniffExtension(b: Uint8Array): string {
  const s = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (b[0] === 0x89 && s(1, 3) === "PNG") return "png";
  if (b[0] === 0xff && b[1] === 0xd8) return "jpg";
  if (s(0, 3) === "GIF") return "gif";
  if (s(0, 4) === "RIFF" && s(8, 4) === "WEBP") return "webp";
  if (s(0, 5) === "%PDF-") return "pdf";
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4) return "zip";
  return "bin";
}
export function decodeBase64(src: string): { bytes: Uint8Array; mime?: string } {
  let s = src.trim(), mime: string | undefined;
  const m = /^data:([^;,]*)(?:;[^,]*)?;base64,/i.exec(s);
  if (m) { mime = m[1] || undefined; s = s.slice(m[0].length); }
  s = s.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  if (!s || /[^A-Za-z0-9+/]/.test(s) || s.length % 4 === 1) throw new ToolError("That is not valid Base64 text. Check for missing or extra characters.");
  while (s.length % 4) s += "=";
  return { bytes: base64ToBytes(s), mime };
}
export const base64Decoder = defineTool({
  id: "base64-decoder", name: "Base64 Decoder", category: "developer",
  description: "Decode Base64 (or a data: URI) to readable text or a downloadable file.",
  keywords: ["base64", "decode", "atob", "data uri", "file"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "output", label: "Show result as", default: "text", options: [{ value: "text", label: "Text" }, { value: "file", label: "Downloadable file" }] },
    { kind: "text", key: "filename", label: "File name (without extension)", default: "decoded" },
  ],
  async run(input, o) {
    const { bytes } = decodeBase64(needText(input, "some Base64"));
    if (optS(o, "output") === "file") {
      const name = (optS(o, "filename").replace(/[^\w.-]+/g, "_").replace(/^\.+/, "") || "decoded") + "." + sniffExtension(bytes);
      return { files: [{ name, mime: "application/octet-stream", bytes }], meta: { bytes: bytes.length } };
    }
    let text: string;
    try { text = utf8(bytes); }
    catch { throw new ToolError(`This Base64 holds a ${sniffExtension(bytes) === "bin" ? "binary" : sniffExtension(bytes).toUpperCase()} file, not text. Set "Show result as" to Downloadable file.`); }
    return { text, meta: { bytes: bytes.length } };
  },
});

/* ---------- HTML encoder / decoder ---------- */
const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", trade: "™",
  hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  euro: "€", pound: "£", yen: "¥", cent: "¢", sect: "§", deg: "°", plusmn: "±",
  times: "×", divide: "÷", laquo: "«", raquo: "»", bull: "•", middot: "·", para: "¶",
  larr: "←", rarr: "→", uarr: "↑", darr: "↓", hearts: "♥", frac12: "½", frac14: "¼",
  frac34: "¾", eacute: "é", egrave: "è", agrave: "à", aacute: "á", uuml: "ü", ouml: "ö",
  auml: "ä", szlig: "ß", ntilde: "ñ", ccedil: "ç", iexcl: "¡", iquest: "¿",
};
export function htmlEncode(s: string, opts: { nonAscii?: boolean; quotes?: boolean } = {}): string {
  let out = s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  if (opts.quotes !== false) out = out.replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  if (opts.nonAscii) out = [...out].map((c) => (c.codePointAt(0)! > 126 ? `&#${c.codePointAt(0)};` : c)).join("");
  return out;
}
export function htmlDecode(s: string): string {
  return s.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([A-Za-z][A-Za-z0-9]*));/g, (m, dec, hex, name) => {
    if (name) return Object.prototype.hasOwnProperty.call(NAMED, name) ? NAMED[name]! : m;
    const cp = dec ? parseInt(dec, 10) : parseInt(hex, 16);
    if (!(cp > 0 && cp <= 0x10ffff) || (cp >= 0xd800 && cp <= 0xdfff)) return m;
    return String.fromCodePoint(cp);
  });
}
export const htmlEncoder = defineTool({
  id: "html-encoder", name: "HTML Encoder", category: "developer", alsoIn: ["text"],
  description: "Turn <, >, & and quotes into HTML entities so text is safe to paste in HTML.",
  keywords: ["html", "encode", "escape", "entities", "xss"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "boolean", key: "quotes", label: "Also encode quotes", default: true },
    { kind: "boolean", key: "nonAscii", label: "Also encode accented and non-English characters", default: false },
  ],
  async run(input, o) { return { text: htmlEncode(needText(input), { quotes: optB(o, "quotes"), nonAscii: optB(o, "nonAscii") }) }; },
});
export const htmlDecoder = defineTool({
  id: "html-decoder", name: "HTML Decoder", category: "developer", alsoIn: ["text"],
  description: "Turn HTML entities like &amp; and &#169; back into normal characters.",
  keywords: ["html", "decode", "unescape", "entities"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) { return { text: htmlDecode(needText(input)) }; },
});

/* ---------- Nano ID ---------- */
export const NANO_DEFAULT = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
export function nanoIds(alphabet: string, size: number, count: number, rand: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string[] {
  const chars = [...alphabet];
  if (chars.length < 2 || chars.length > 256) throw new ToolError("The alphabet needs between 2 and 256 characters.");
  if (new Set(chars).size !== chars.length) throw new ToolError("The alphabet has repeated characters. Use each character once.");
  const mask = (2 << (31 - Math.clz32((chars.length - 1) | 1))) - 1;
  const out: string[] = [];
  for (let k = 0; k < count; k++) {
    let id = "";
    while (id.length < size) {
      const bytes = rand(Math.ceil((1.6 * mask * (size - id.length)) / chars.length) + 4);
      for (const b of bytes) { const c = chars[b & mask]; if (c !== undefined) { id += c; if (id.length === size) break; } }
    }
    out.push(id);
  }
  return out;
}
export const nanoIdGenerator = defineTool({
  id: "nano-id-generator", name: "Nano ID Generator", category: "developer",
  description: "Make short, random, URL-safe IDs with a length and alphabet you choose.",
  keywords: ["nanoid", "id", "random", "short id", "unique"],
  accepts: { text: false }, processing: "local",
  options: [
    { kind: "number", key: "size", label: "Length of each ID", default: 21, min: 1, max: 256 },
    { kind: "number", key: "count", label: "How many IDs", default: 5, min: 1, max: 1000 },
    { kind: "text", key: "alphabet", label: "Characters to use", default: NANO_DEFAULT },
  ],
  async run(_i, o) {
    const size = Math.floor(optN(o, "size")), count = Math.floor(optN(o, "count"));
    if (!(size >= 1 && size <= 256)) throw new ToolError("Length must be between 1 and 256.");
    if (!(count >= 1 && count <= 1000)) throw new ToolError("Count must be between 1 and 1000.");
    return { text: nanoIds(optS(o, "alphabet"), size, count).join("\n"), meta: { count, length: size } };
  },
});

/* ---------- Hex ---------- */
export function bytesToHex(b: Uint8Array, sep: string, upper: boolean, prefix = ""): string {
  const parts = [...b].map((x) => prefix + x.toString(16).padStart(2, "0"));
  const s = parts.join(sep);
  return upper ? s.toUpperCase().replace(/0X/g, "0x") : s;
}
export function hexToBytes(src: string): Uint8Array {
  const clean = src.replace(/0x/gi, "").replace(/\\x/gi, "").replace(/[\s,:;-]+/g, "");
  if (!clean) throw new ToolError("Add some hex first.");
  if (/[^0-9a-fA-F]/.test(clean)) throw new ToolError("Hex can only contain 0-9 and A-F (spaces, colons and 0x are fine).");
  if (clean.length % 2) throw new ToolError("The hex has an odd number of digits. Each byte needs two.");
  return Uint8Array.from(clean.match(/../g)!, (h) => parseInt(h, 16));
}
export const hexEncoder = defineTool({
  id: "hex-encoder", name: "Hex Encoder", category: "developer",
  description: "Turn text into hexadecimal bytes (UTF-8).", keywords: ["hex", "hexadecimal", "encode", "bytes"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "sep", label: "Between bytes", default: " ", options: [{ value: " ", label: "Space" }, { value: "", label: "Nothing" }, { value: ":", label: "Colon" }, { value: "0x", label: "0x prefix, comma separated" }] },
    { kind: "boolean", key: "upper", label: "Capital letters (A-F)", default: false },
  ],
  async run(input, o) {
    const b = enc.encode(needText(input)), sep = optS(o, "sep");
    return { text: sep === "0x" ? bytesToHex(b, ", ", optB(o, "upper"), "0x") : bytesToHex(b, sep, optB(o, "upper")), meta: { bytes: b.length } };
  },
});
export const hexDecoder = defineTool({
  id: "hex-decoder", name: "Hex Decoder", category: "developer",
  description: "Turn hexadecimal bytes back into text (UTF-8).", keywords: ["hex", "hexadecimal", "decode", "bytes"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) { const b = hexToBytes(needText(input, "some hex")); return { text: utf8(b), meta: { bytes: b.length } }; },
});

/* ---------- Binary ---------- */
export const textToBinary = (s: string) => [...enc.encode(s)].map((b) => b.toString(2).padStart(8, "0")).join(" ");
export function binaryToText(s: string): string {
  const clean = s.replace(/\s+/g, "");
  if (!clean) throw new ToolError("Add some binary first.");
  if (/[^01]/.test(clean)) throw new ToolError("Binary can only contain 0 and 1 (spaces are fine).");
  if (clean.length % 8) throw new ToolError("The number of bits is not a multiple of 8. Each character needs 8 bits.");
  return utf8(Uint8Array.from(clean.match(/.{8}/g)!, (x) => parseInt(x, 2)));
}
export const textBinary = defineTool({
  id: "text-binary-converter", name: "Text to Binary Converter", category: "developer", alsoIn: ["text"],
  description: "Convert text to 8-bit binary and binary back to text.", keywords: ["binary", "bits", "ones and zeros", "text"],
  accepts: { text: true }, processing: "local", options: [MODE("Text to binary", "Binary to text")],
  async run(input, o) {
    const s = needText(input);
    return { text: optS(o, "mode") === "encode" ? textToBinary(s) : binaryToText(s) };
  },
});

/* ---------- ASCII codes ---------- */
export function textToCodes(s: string, base: number): string { return [...s].map((c) => c.codePointAt(0)!.toString(base)).join(" "); }
export function codesToText(s: string, base: number): string {
  const toks = s.split(/[\s,;]+/).filter(Boolean);
  if (!toks.length) throw new ToolError("Add some character codes first.");
  const re = base === 16 ? /^(0x)?[0-9a-f]+$/i : /^\d+$/;
  return toks.map((t) => {
    if (!re.test(t)) throw new ToolError(`"${t}" is not a ${base === 16 ? "hex" : "decimal"} number.`);
    const n = parseInt(t.replace(/^0x/i, ""), base);
    if (n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) throw new ToolError(`${t} is not a valid character code.`);
    return String.fromCodePoint(n);
  }).join("");
}
export const textAscii = defineTool({
  id: "text-ascii-codes", name: "Text to ASCII Codes", category: "developer", alsoIn: ["text"],
  description: "Convert characters to their ASCII/Unicode numbers and back.", keywords: ["ascii", "char code", "charcode", "ord", "chr"],
  accepts: { text: true }, processing: "local",
  options: [MODE("Text to codes", "Codes to text"), { kind: "select", key: "base", label: "Number style", default: "10", options: [{ value: "10", label: "Decimal (72 101)" }, { value: "16", label: "Hex (48 65)" }] }],
  async run(input, o) {
    const s = needText(input), base = Number(optS(o, "base"));
    return { text: optS(o, "mode") === "encode" ? textToCodes(s, base) : codesToText(s, base) };
  },
});

/* ---------- Octal ---------- */
export const textToOctal = (s: string) => [...enc.encode(s)].map((b) => b.toString(8).padStart(3, "0")).join(" ");
export function octalToText(s: string): string {
  const toks = s.split(/[\s,]+/).filter(Boolean);
  if (!toks.length) throw new ToolError("Add some octal first.");
  return utf8(Uint8Array.from(toks, (t) => {
    if (!/^[0-7]{1,3}$/.test(t) || parseInt(t, 8) > 255) throw new ToolError(`"${t}" is not an octal byte (000 to 377).`);
    return parseInt(t, 8);
  }));
}
export const textOctal = defineTool({
  id: "text-octal-converter", name: "Text to Octal Converter", category: "developer", alsoIn: ["text"],
  description: "Convert text to octal bytes and back.", keywords: ["octal", "base 8", "text", "bytes"],
  accepts: { text: true }, processing: "local", options: [MODE("Text to octal", "Octal to text")],
  async run(input, o) { const s = needText(input); return { text: optS(o, "mode") === "encode" ? textToOctal(s) : octalToText(s) }; },
});

/* ---------- Unicode escapes ---------- */
export function unicodeEscape(s: string, all: boolean, style: "u" | "brace"): string {
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (!all && cp >= 32 && cp < 127) { out += ch; continue; }
    if (style === "brace") out += `\\u{${cp.toString(16).toUpperCase()}}`;
    else if (cp > 0xffff) { const v = cp - 0x10000; out += `\\u${(0xd800 + (v >> 10)).toString(16).toUpperCase()}\\u${(0xdc00 + (v & 0x3ff)).toString(16).toUpperCase()}`; }
    else out += `\\u${cp.toString(16).toUpperCase().padStart(4, "0")}`;
  }
  return out;
}
export function unicodeUnescape(s: string): string {
  return s.replace(/\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})/g, (m, a, b) => {
    const cp = parseInt(a ?? b, 16);
    if (cp > 0x10ffff) throw new ToolError(`${m} is beyond the Unicode range.`);
    return a ? String.fromCodePoint(cp) : String.fromCharCode(cp);
  });
}
export const unicodeEscapeConverter = defineTool({
  id: "unicode-escape-converter", name: "Unicode Escape Converter", category: "developer", alsoIn: ["text"],
  description: "Turn non-ASCII text into \\uXXXX escapes, or escapes back into text.", keywords: ["unicode", "escape", "\\u", "unescape", "javascript"],
  accepts: { text: true }, processing: "local",
  options: [
    MODE("Text to escapes", "Escapes to text"),
    { kind: "select", key: "style", label: "Escape style", default: "u", options: [{ value: "u", label: "\\u00E9 (JSON / older JavaScript)" }, { value: "brace", label: "\\u{E9} (modern JavaScript)" }] },
    { kind: "boolean", key: "all", label: "Escape plain English letters too", default: false },
  ],
  async run(input, o) {
    const s = needText(input);
    return { text: optS(o, "mode") === "encode" ? unicodeEscape(s, optB(o, "all"), optS(o, "style") === "brace" ? "brace" : "u") : unicodeUnescape(s) };
  },
});

/* ---------- Code points ---------- */
export const textToCodePoints = (s: string) => [...s].map((c) => "U+" + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")).join(" ");
export function codePointsToText(s: string): string {
  const toks = s.split(/[\s,;]+/).filter(Boolean);
  if (!toks.length) throw new ToolError("Add some code points like U+0041 first.");
  return toks.map((t) => {
    const m = /^(?:U\+|0x|\\u\{?)?([0-9a-f]{1,6})\}?$/i.exec(t);
    if (!m) throw new ToolError(`"${t}" is not a code point. Use the form U+0041.`);
    const n = parseInt(m[1]!, 16);
    if (n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) throw new ToolError(`${t} is not a valid Unicode character.`);
    return String.fromCodePoint(n);
  }).join("");
}
export const textCodePoints = defineTool({
  id: "text-unicode-code-points", name: "Text to Unicode Code Points", category: "developer", alsoIn: ["text"],
  description: "Convert text to U+0041 style code points and back.", keywords: ["unicode", "code point", "U+", "codepoint"],
  accepts: { text: true }, processing: "local", options: [MODE("Text to code points", "Code points to text")],
  async run(input, o) { const s = needText(input); return { text: optS(o, "mode") === "encode" ? textToCodePoints(s) : codePointsToText(s) }; },
});

/* ---------- Base32 ---------- */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Encode(b: Uint8Array, pad = true): string {
  let bits = 0, val = 0, out = "";
  for (const x of b) { val = (val << 8) | x; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } val &= (1 << bits) - 1; }
  if (bits) out += B32[(val << (5 - bits)) & 31];
  if (pad) while (out.length % 8) out += "=";
  return out;
}
export function base32Decode(s: string): Uint8Array {
  const clean = s.replace(/[\s=]+/g, "").toUpperCase();
  if (!clean) throw new ToolError("Add some Base32 first.");
  const out: number[] = []; let bits = 0, val = 0;
  for (const c of clean) {
    const i = B32.indexOf(c);
    if (i < 0) throw new ToolError(`"${c}" is not a Base32 character. Use A-Z and 2-7.`);
    val = (val << 5) | i; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; val &= (1 << bits) - 1; }
  }
  if (clean.length % 8 === 1 || clean.length % 8 === 3 || clean.length % 8 === 6) throw new ToolError("That Base32 text has an impossible length. Something is missing.");
  return Uint8Array.from(out);
}
export const base32Codec = defineTool({
  id: "base32-encode-decode", name: "Base32 Encode / Decode", category: "developer",
  description: "Encode text to Base32 (RFC 4648) or decode it back.", keywords: ["base32", "rfc4648", "encode", "decode", "totp"],
  accepts: { text: true }, processing: "local",
  options: [MODE("Encode", "Decode"), { kind: "boolean", key: "pad", label: "Add = padding when encoding", default: true }],
  async run(input, o) {
    const s = needText(input);
    return { text: optS(o, "mode") === "encode" ? base32Encode(enc.encode(s), optB(o, "pad")) : utf8(base32Decode(s)) };
  },
});

/* ---------- ROT13 ---------- */
export function rotate(s: string, n: number): string {
  const k = ((n % 26) + 26) % 26;
  return s.replace(/[a-z]/gi, (c) => { const base = c <= "Z" ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - base + k) % 26) + base); });
}
export const rot13 = defineTool({
  id: "rot13", name: "ROT13", category: "developer", alsoIn: ["text"],
  description: "Swap each letter 13 places along the alphabet; run again to undo.", keywords: ["rot13", "caesar", "cipher", "rotate", "spoiler"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "number", key: "shift", label: "Shift (13 is classic ROT13)", default: 13, min: 1, max: 25 }],
  async run(input, o) { return { text: rotate(needText(input), Math.round(optN(o, "shift")) || 13) }; },
});

/* ---------- Morse ---------- */
const MORSE: Record<string, string> = {
  A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---", K: "-.-", L: ".-..", M: "--",
  N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..",
  0: "-----", 1: ".----", 2: "..---", 3: "...--", 4: "....-", 5: ".....", 6: "-....", 7: "--...", 8: "---..", 9: "----.",
  ".": ".-.-.-", ",": "--..--", "?": "..--..", "'": ".----.", "!": "-.-.--", "/": "-..-.", "(": "-.--.", ")": "-.--.-", "&": ".-...",
  ":": "---...", ";": "-.-.-.", "=": "-...-", "+": ".-.-.", "-": "-....-", _: "..--.-", '"': ".-..-.", $: "...-..-", "@": ".--.-.",
};
const MORSE_REV = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
export function toMorse(s: string): string {
  const bad = new Set<string>();
  const out = s.trim().split(/\s+/).map((w) => [...w.toUpperCase()].map((c) => { const m = MORSE[c]; if (!m) bad.add(c); return m; }).join(" ")).join(" / ");
  if (bad.size) throw new ToolError(`Morse code has no symbol for: ${[...bad].join(" ")}`);
  return out;
}
export function fromMorse(s: string): string {
  return s.trim().split(/\s*(?:\/|\|)\s*|\s{3,}/).map((w) => w.split(/\s+/).filter(Boolean).map((c) => {
    const norm = c.replace(/[•·]/g, ".").replace(/[–—_]/g, "-");
    const r = Object.prototype.hasOwnProperty.call(MORSE_REV, norm) ? MORSE_REV[norm] : undefined;
    if (!r) throw new ToolError(`"${c}" is not a Morse letter. Use dots and dashes, a space between letters and / between words.`);
    return r;
  }).join("")).join(" ");
}
export const morseTranslator = defineTool({
  id: "morse-code-translator", name: "Morse Code Translator", category: "developer", alsoIn: ["text"],
  description: "Translate text to Morse code (dots and dashes) and back.", keywords: ["morse", "code", "dots", "dashes", "telegraph"],
  accepts: { text: true }, processing: "local", options: [MODE("Text to Morse", "Morse to text")],
  async run(input, o) { const s = needText(input); return { text: optS(o, "mode") === "encode" ? toMorse(s) : fromMorse(s) }; },
});

/* ---------- Unicode character inspector ---------- */
const CATS: [string, string][] = [
  ["Lu", "Uppercase letter"], ["Ll", "Lowercase letter"], ["Lt", "Titlecase letter"], ["Lm", "Modifier letter"], ["Lo", "Other letter"],
  ["Mn", "Nonspacing mark"], ["Mc", "Spacing mark"], ["Me", "Enclosing mark"], ["Nd", "Decimal number"], ["Nl", "Letter number"], ["No", "Other number"],
  ["Pc", "Connector punctuation"], ["Pd", "Dash punctuation"], ["Ps", "Open punctuation"], ["Pe", "Close punctuation"], ["Pi", "Initial quote"], ["Pf", "Final quote"], ["Po", "Other punctuation"],
  ["Sm", "Math symbol"], ["Sc", "Currency symbol"], ["Sk", "Modifier symbol"], ["So", "Other symbol"],
  ["Zs", "Space separator"], ["Zl", "Line separator"], ["Zp", "Paragraph separator"], ["Cc", "Control"], ["Cf", "Format"], ["Cs", "Surrogate"], ["Co", "Private use"],
];
const CAT_RE = CATS.map(([c, n]) => [c, n, new RegExp(`^\\p{${c}}$`, "u")] as const);
export function generalCategory(ch: string): string {
  for (const [c, n, re] of CAT_RE) if (re.test(ch)) return `${c} (${n})`;
  return "Cn (Unassigned)";
}
export function inspectChar(ch: string): string {
  const cp = ch.codePointAt(0)!, b = enc.encode(ch);
  const u16 = [...Array(ch.length).keys()].map((i) => ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0"));
  const shown = cp < 32 || cp === 127 || (cp >= 0x80 && cp < 0xa0) ? "(control)" : /^\p{Z}$/u.test(ch) ? "(space)" : ch;
  return [
    `${shown}  U+${cp.toString(16).toUpperCase().padStart(4, "0")}  decimal ${cp}`,
    `  Category : ${generalCategory(ch)}`,
    `  UTF-8    : ${bytesToHex(b, " ", true)}`,
    `  UTF-16   : ${u16.join(" ")}`,
    `  HTML     : &#${cp};   JS: \\u{${cp.toString(16).toUpperCase()}}`,
  ].join("\n");
}
export const unicodeInspector = defineTool({
  id: "unicode-character-inspector", name: "Unicode Character Inspector", category: "developer", alsoIn: ["text"],
  description: "Show code point, category and UTF-8/UTF-16 bytes for each character.", keywords: ["unicode", "character", "code point", "utf-8", "utf-16", "inspect"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const chars = [...needText(input)];
    if (chars.length > 300) throw new ToolError("Please paste 300 characters or fewer to inspect.");
    return { text: chars.map(inspectChar).join("\n\n"), meta: { characters: chars.length, bytesUtf8: enc.encode(chars.join("")).length } };
  },
});

export const codecTools = [
  base64Decoder, htmlEncoder, htmlDecoder, nanoIdGenerator, hexEncoder, hexDecoder, textBinary, textAscii, textOctal,
  unicodeEscapeConverter, textCodePoints, base32Codec, rot13, morseTranslator, unicodeInspector,
];
