/** Header-level image work with no decoding: metadata stripping and dimensions. */
import { ToolError } from "@flick/core";
import { readImageFacts } from "../image-math";

const ascii = (b: Uint8Array, s: number, e: number) => String.fromCharCode(...b.subarray(s, e));
export interface Stripped { bytes: Uint8Array; removed: string[] }

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** Index just past the end-of-image marker that closes the scan data starting at `p`. */
function endOfImage(b: Uint8Array, p: number): number {
  while (p + 1 < b.length) {
    if (b[p] !== 0xff) { p++; continue; }
    const m = b[p + 1]!;
    if (m === 0xd9) return p + 2;
    // progressive JPEGs have tables and further scan headers between scans: step over them
    if ((m === 0xc4 || m === 0xda || m === 0xdb || m === 0xdc || m === 0xdd) && p + 3 < b.length) p += 2 + ((b[p + 2]! << 8) | b[p + 3]!);
    else p += m === 0xff ? 1 : 2;
  }
  return b.length;
}

/** Drops EXIF/XMP (APP1), Photoshop/IPTC (APP13), other APPn extras and comments. Keeps JFIF, ICC colour profile, Adobe colour flag and all image data untouched. */
export function stripJpeg(b: Uint8Array): Stripped {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new ToolError("This does not look like a JPEG file.");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), parts: Uint8Array[] = [b.subarray(0, 2)], removed: string[] = [];
  let p = 2;
  while (p + 4 <= b.length) {
    if (b[p] !== 0xff) throw new ToolError("This JPEG looks damaged, so it was left alone.");
    const m = b[p + 1]!;
    if (m === 0xff) { p++; continue; }
    if (m === 0xd9) { parts.push(b.subarray(p, p + 2)); if (p + 2 < b.length) removed.push("data appended after the picture"); p = b.length; break; }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { parts.push(b.subarray(p, p + 2)); p += 2; continue; }
    const len = dv.getUint16(p + 2);
    if (len < 2 || p + 2 + len > b.length) throw new ToolError("This JPEG looks damaged, so it was left alone.");
    if (m === 0xda) { // scan data: copy it untouched, but not whatever is appended after the image (extra photos and videos carry their own GPS)
      const end = endOfImage(b, p + 2 + len);
      parts.push(b.subarray(p, end));
      if (end < b.length) removed.push("data appended after the picture");
      p = b.length; break;
    }
    const seg = b.subarray(p, p + 2 + len);
    let drop = false, label = "";
    if (m === 0xe1) { drop = true; label = ascii(b, p + 4, p + 8) === "Exif" ? "EXIF" : "XMP"; }
    else if (m === 0xed) { drop = true; label = "Photoshop/IPTC"; }
    else if (m === 0xfe) { drop = true; label = "comment"; }
    else if (m === 0xe2) { if (ascii(b, p + 4, p + 15) !== "ICC_PROFILE") { drop = true; label = "extra data (APP2)"; } }
    else if ((m >= 0xe3 && m <= 0xec) || m === 0xef) { drop = true; label = `extra data (APP${m - 0xe0})`; }
    if (drop) removed.push(label); else parts.push(seg);
    p += 2 + len;
  }
  if (p < b.length) parts.push(b.subarray(p));
  return { bytes: join(parts), removed };
}

const PNG_DROP = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);
export function stripPng(b: Uint8Array): Stripped {
  if (b.length < 33 || b[0] !== 0x89 || ascii(b, 1, 4) !== "PNG") throw new ToolError("This does not look like a PNG file.");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), parts: Uint8Array[] = [b.subarray(0, 8)], removed: string[] = [];
  let p = 8;
  while (p + 12 <= b.length) {
    const len = dv.getUint32(p), type = ascii(b, p + 4, p + 8), end = p + 12 + len;
    if (end > b.length) throw new ToolError("This PNG looks damaged, so it was left alone.");
    if (PNG_DROP.has(type)) removed.push(type === "eXIf" ? "EXIF" : type === "tIME" ? "modified time" : "text note"); else parts.push(b.subarray(p, end));
    p = end;
    if (type === "IEND") break;
  }
  return { bytes: join(parts), removed };
}

export function stripWebp(b: Uint8Array): Stripped {
  if (b.length < 20 || ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 12) !== "WEBP") throw new ToolError("This does not look like a WebP file.");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), parts: Uint8Array[] = [], removed: string[] = [];
  let p = 12;
  while (p + 8 <= b.length) {
    const type = ascii(b, p, p + 4), len = dv.getUint32(p + 4, true), end = Math.min(b.length, p + 8 + len + (len & 1));
    if (type === "EXIF" || type === "XMP ") removed.push(type === "EXIF" ? "EXIF" : "XMP");
    else if (type === "VP8X") { const c = b.slice(p, end); c[8] = c[8]! & ~0x0c; parts.push(c); }
    else parts.push(b.subarray(p, end));
    p = end;
  }
  const body = join(parts), head = new Uint8Array(12);
  head.set(b.subarray(0, 12));
  new DataView(head.buffer).setUint32(4, body.length + 4, true);
  return { bytes: join([head, body]), removed };
}

export function stripMetadata(b: Uint8Array): Stripped & { format: string } {
  if (b[0] === 0xff && b[1] === 0xd8) return { ...stripJpeg(b), format: "JPEG" };
  if (b[0] === 0x89 && ascii(b, 1, 4) === "PNG") return { ...stripPng(b), format: "PNG" };
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return { ...stripWebp(b), format: "WebP" };
  throw new ToolError("Only JPEG, PNG and WebP files can be cleaned without re-encoding.");
}

export interface Dimensions { format: string; width: number; height: number; orientation?: number }
export function readDimensions(b: Uint8Array): Dimensions {
  if (b.length > 26 && b[0] === 0x42 && b[1] === 0x4d) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return { format: "BMP", width: Math.abs(dv.getInt32(18, true)), height: Math.abs(dv.getInt32(22, true)) };
  }
  const f = readImageFacts(b);
  if (!f.width || !f.height) throw new ToolError(f.format === "unknown" ? "That is not a PNG, JPEG, WebP, GIF or BMP image." : "The size could not be read from this image's header. It may be damaged.");
  return { format: f.format, width: f.width, height: f.height, orientation: f.orientation };
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
export function describeDimensions(d: Dimensions) {
  const swap = d.orientation !== undefined && d.orientation >= 5 && d.orientation <= 8;
  const w = swap ? d.height : d.width, h = swap ? d.width : d.height, g = gcd(w, h);
  return { w, h, ratio: `${w / g}:${h / g}`, decimal: Math.round((w / h) * 1000) / 1000, megapixels: Math.round((w * h) / 1e4) / 100, swapped: swap };
}
