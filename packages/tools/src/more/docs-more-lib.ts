// Pure logic for the document tools and the password ZIP. No DOM.
import { strToU8, zipSync, deflateSync } from "fflate";
import type { Block, Run } from "./pdf-b-layout";

/* ---------- Word file from blocks ---------- */

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
export type Para = { kind: "h1" | "h2" | "h3" | "p" | "li" | "break"; runs: Run[] };
const run = (r: Run) => `<w:r>${r.bold || r.italic ? `<w:rPr>${r.bold ? "<w:b/>" : ""}${r.italic ? "<w:i/>" : ""}</w:rPr>` : ""}<w:t xml:space="preserve">${xml(r.text)}</w:t></w:r>`;
const STYLE: Record<string, string> = { h1: "Heading1", h2: "Heading2", h3: "Heading3", li: "ListParagraph" };
/** A small, valid .docx with real heading styles and lists, so Word's outline and navigation work. */
export function writeDocx(paras: Para[], title: string): Uint8Array {
  const body = paras.map((p) => p.kind === "break" ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
    : `<w:p>${STYLE[p.kind] ? `<w:pPr><w:pStyle w:val="${STYLE[p.kind]}"/>${p.kind === "li" ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ""}</w:pPr>` : ""}${p.runs.map(run).join("")}</w:p>`).join("");
  const heading = (n: number, size: number) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${360 - n * 60}" w:after="80"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', CT = "application/vnd.openxmlformats-officedocument.wordprocessingml", REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return zipSync({
    "[Content_Types].xml": strToU8(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${CT}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${CT}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${CT}.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`),
    "_rels/.rels": strToU8(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`),
    "docProps/core.xml": strToU8(`${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(title)}</dc:title></cp:coreProperties>`),
    "word/_rels/document.xml.rels": strToU8(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/numbering" Target="numbering.xml"/></Relationships>`),
    "word/styles.xml": strToU8(`${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heading(1, 34)}${heading(2, 28)}${heading(3, 24)}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:style></w:styles>`),
    "word/numbering.xml": strToU8(`${HEAD}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`),
    "word/document.xml": strToU8(`${HEAD}<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`),
  });
}

/** Lines read from a PDF, joined back into paragraphs, headings (by size) and list items. */
export function linesToParas(pages: { text: string; size: number; y: number; x: number }[][], pageBreaks: boolean): Para[] {
  const weight = new Map<number, number>();
  for (const p of pages) for (const l of p) { const k = Math.round(l.size * 2) / 2; weight.set(k, (weight.get(k) ?? 0) + l.text.length); }
  const body = [...weight.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10, out: Para[] = [];
  pages.forEach((lines, pi) => {
    if (pi && pageBreaks && out.length) out.push({ kind: "break", runs: [] });
    let cur: { kind: Para["kind"]; text: string } | null = null, lastY = 0, lastSize = 0;
    const close = () => { if (cur?.text.trim()) out.push({ kind: cur.kind, runs: [{ text: cur.text.trim() }] }); cur = null; };
    for (const l of lines) {
      const r = l.size / body, h: Para["kind"] | null = r >= 1.7 ? "h1" : r >= 1.35 ? "h2" : r >= 1.15 ? "h3" : null, bullet = l.text.match(/^[•●▪\-–*·]\s+(.*)$/);
      const near = Math.abs(lastY - l.y) <= Math.max(l.size, lastSize) * 1.8;
      if (h) { if ((cur as { kind: string } | null)?.kind === h && near) cur!.text += " " + l.text; else { close(); cur = { kind: h, text: l.text }; } }
      else if (bullet) { close(); cur = { kind: "li", text: bullet[1]! }; }
      else {
        const c = cur as { kind: Para["kind"]; text: string } | null;
        // A word split over two lines ("exam-" "ple") is joined again.
        if (c && near && !c.kind.startsWith("h")) c.text = /[a-z]-$/.test(c.text) && /^[a-z]/.test(l.text) ? c.text.slice(0, -1) + l.text : `${c.text} ${l.text}`;
        else { close(); cur = { kind: "p", text: l.text }; }
      }
      lastY = l.y; lastSize = l.size;
    }
    close();
  });
  return out;
}
export const blocksToText = (blocks: Block[]) => blocks.map((b) => (b.rule ? "" : `${b.bullet ? `${b.bullet} ` : ""}${b.runs.map((r) => r.text).join("")}`)).join("\n").replace(/\n{3,}/g, "\n\n").trim();

/* ---------- spreadsheet pages ---------- */

/** Column widths for a table: as wide as the longest cell needs, then shrunk together until the page fits them. */
export function columnWidths(rows: string[][], measure: (s: string) => number, total: number, pad: number, min = 26): number[] {
  const n = Math.max(1, ...rows.map((r) => r.length)), want = Array.from({ length: n }, (_, i) => Math.max(min, Math.min(total * 0.5, Math.max(0, ...rows.slice(0, 400).map((r) => measure(r[i] ?? ""))) + pad * 2)));
  const sum = want.reduce((a, b) => a + b, 0); if (sum <= total) return want;
  const k = (total - min * n) / Math.max(1, sum - min * n); return want.map((w) => (k > 0 ? min + (w - min) * k : total / n));
}
/** Splits a wide sheet into groups of columns that each fit one page. */
export function columnGroups(n: number, perPage: number): [number, number][] { const out: [number, number][] = []; for (let i = 0; i < n; i += perPage) out.push([i, Math.min(n, i + perPage)]); return out; }

/* ---------- ZIP with a password ---------- */

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]!) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** The older ZIP cipher. Weak by today's standards, but the only one Finder and Windows Explorer open by themselves. */
export function zipCrypto(data: Uint8Array, password: Uint8Array, head: Uint8Array): Uint8Array {
  let a = 0x12345678, b = 0x23456789, c = 0x34567890;
  const step = (x: number) => { a = (CRC[(a ^ x) & 255]! ^ (a >>> 8)) >>> 0; b = (Math.imul((b + (a & 255)) >>> 0, 134775813) + 1) >>> 0; c = (CRC[(c ^ (b >>> 24)) & 255]! ^ (c >>> 8)) >>> 0; };
  for (const x of password) step(x);
  const out = new Uint8Array(12 + data.length);
  for (let i = 0; i < out.length; i++) { const p = i < 12 ? head[i]! : data[i - 12]!, t = (c | 2) & 0xffff; out[i] = p ^ ((Math.imul(t, t ^ 1) >>> 8) & 255); step(p); }
  return out;
}

const buf = (u: Uint8Array) => u as unknown as BufferSource;
/** AES in the counter mode WinZip uses. Its counter counts up from the first byte and WebCrypto's from the last, so WebCrypto cannot do it. */
export function aesCtrLe(key: Uint8Array, data: Uint8Array): Uint8Array {
  const enc = aesEncryptor(key), out = new Uint8Array(data.length), ctr = new Uint8Array(16), ks = new Uint8Array(16);
  for (let i = 0; i < data.length; i += 16) {
    for (let j = 0; j < 16; j++) { ctr[j] = (ctr[j]! + 1) & 255; if (ctr[j]) break; }
    enc(ctr, ks); const n = Math.min(16, data.length - i); for (let j = 0; j < n; j++) out[i + j] = data[i + j]! ^ ks[j]!;
  }
  return out;
}
const SBOX = (() => { const s = new Uint8Array(256); let p = 1, q = 1; do { p = (p ^ (p << 1) ^ (p & 0x80 ? 0x11b : 0)) & 255; q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 0x80) q ^= 0x09; const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4)); s[p] = (x ^ 0x63) & 255; } while (p !== 1); s[0] = 0x63; return s; })();
const T0 = Uint32Array.from({ length: 256 }, (_, i) => { const s = SBOX[i]!, d = ((s << 1) ^ (s & 0x80 ? 0x11b : 0)) & 255; return ((d << 24) | (s << 16) | (s << 8) | (s ^ d)) >>> 0; });
const ror = (x: number, n: number) => ((x >>> n) | (x << (32 - n))) >>> 0;
/** One AES block at a time (128, 192 or 256-bit key). Checked against the FIPS-197 vectors in the tests. */
export function aesEncryptor(key: Uint8Array): (block: Uint8Array, out: Uint8Array) => void {
  const nk = key.length / 4, rounds = nk + 6, w = new Uint32Array(4 * (rounds + 1));
  for (let i = 0; i < nk; i++) w[i] = ((key[4 * i]! << 24) | (key[4 * i + 1]! << 16) | (key[4 * i + 2]! << 8) | key[4 * i + 3]!) >>> 0;
  const sub = (x: number) => ((SBOX[x >>> 24]! << 24) | (SBOX[(x >>> 16) & 255]! << 16) | (SBOX[(x >>> 8) & 255]! << 8) | SBOX[x & 255]!) >>> 0;
  for (let i = nk, rc = 1; i < w.length; i++) { let t = w[i - 1]!; if (i % nk === 0) { t = (sub(((t << 8) | (t >>> 24)) >>> 0) ^ (rc << 24)) >>> 0; rc = ((rc << 1) ^ (rc & 0x80 ? 0x11b : 0)) & 255; } else if (nk > 6 && i % nk === 4) t = sub(t); w[i] = (w[i - nk]! ^ t) >>> 0; }
  return (b, out) => {
    let s = [0, 1, 2, 3].map((i) => (((b[4 * i]! << 24) | (b[4 * i + 1]! << 16) | (b[4 * i + 2]! << 8) | b[4 * i + 3]!) ^ w[i]!) >>> 0) as [number, number, number, number];
    for (let r = 1; r < rounds; r++) {
      const m = (i: number) => (T0[s[i]! >>> 24]! ^ ror(T0[(s[(i + 1) & 3]! >>> 16) & 255]!, 8) ^ ror(T0[(s[(i + 2) & 3]! >>> 8) & 255]!, 16) ^ ror(T0[s[(i + 3) & 3]! & 255]!, 24) ^ w[4 * r + i]!) >>> 0;
      s = [m(0), m(1), m(2), m(3)];
    }
    for (let i = 0; i < 4; i++) { const x = (((SBOX[s[i]! >>> 24]! << 24) | (SBOX[(s[(i + 1) & 3]! >>> 16) & 255]! << 16) | (SBOX[(s[(i + 2) & 3]! >>> 8) & 255]! << 8) | SBOX[s[(i + 3) & 3]! & 255]!) ^ w[4 * rounds + i]!) >>> 0; out[4 * i] = x >>> 24; out[4 * i + 1] = x >>> 16; out[4 * i + 2] = x >>> 8; out[4 * i + 3] = x; }
  };
}
/** WinZip AE-2: salt, check bytes, AES-256 data, then the first ten bytes of an HMAC-SHA1 over it. */
export async function aesZipData(plain: Uint8Array, password: Uint8Array, salt: Uint8Array): Promise<Uint8Array> {
  const c = globalThis.crypto.subtle, base = await c.importKey("raw", buf(password), "PBKDF2", false, ["deriveBits"]);
  const k = new Uint8Array(await c.deriveBits({ name: "PBKDF2", hash: "SHA-1", salt: buf(salt), iterations: 1000 }, base, (32 + 32 + 2) * 8)), data = aesCtrLe(k.subarray(0, 32), plain);
  const mac = new Uint8Array(await c.sign("HMAC", await c.importKey("raw", buf(k.slice(32, 64)), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]), buf(data)));
  const out = new Uint8Array(salt.length + 2 + data.length + 10); out.set(salt); out.set(k.subarray(64, 66), salt.length); out.set(data, salt.length + 2); out.set(mac.subarray(0, 10), out.length - 10); return out;
}

export interface ZipEntry { name: string; bytes: Uint8Array }
export async function zipLocked(entries: ZipEntry[], password: string, mode: "aes" | "classic", now = new Date(), tick?: (done: number) => void | Promise<void>): Promise<Uint8Array> {
  const pw = strToU8(password), local: Uint8Array[] = [], central: Uint8Array[] = []; let at = 0;
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = (Math.max(0, now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const [i, e] of entries.entries()) {
    const name = strToU8(e.name), small = deflateSync(e.bytes, { level: 6 }), stored = small.length >= e.bytes.length, plain = stored ? e.bytes : small, method = stored ? 0 : 8, crc = crc32(e.bytes), rnd = globalThis.crypto.getRandomValues(new Uint8Array(16));
    let data: Uint8Array, extra: Uint8Array;
    if (mode === "aes") { data = await aesZipData(plain, pw, rnd); extra = Uint8Array.of(0x01, 0x99, 7, 0, 2, 0, 0x41, 0x45, 3, method, 0); }
    else { rnd[11] = crc >>> 24; data = zipCrypto(plain, pw, rnd); extra = new Uint8Array(0); }
    const h = new Uint8Array(30), v = new DataView(h.buffer), m = mode === "aes" ? 99 : method, c = mode === "aes" ? 0 : crc;
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, mode === "aes" ? 51 : 20, true); v.setUint16(6, 0x801, true); v.setUint16(8, m, true); v.setUint16(10, time, true); v.setUint16(12, date, true); v.setUint32(14, c, true); v.setUint32(18, data.length, true); v.setUint32(22, e.bytes.length, true); v.setUint16(26, name.length, true); v.setUint16(28, extra.length, true);
    const d = new Uint8Array(46), w = new DataView(d.buffer); w.setUint32(0, 0x02014b50, true); w.setUint16(4, 63, true); d.set(h.subarray(4, 30), 6); w.setUint32(42, at, true);
    local.push(h, name, extra, data); central.push(d, name, extra); at += 30 + name.length + extra.length + data.length; await tick?.(i + 1);
  }
  const size = central.reduce((n, x) => n + x.length, 0), end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, entries.length, true); v.setUint16(10, entries.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true);
  const out = new Uint8Array(at + size + 22); let o = 0; for (const x of [...local, ...central, end]) { out.set(x, o); o += x.length; } return out;
}
