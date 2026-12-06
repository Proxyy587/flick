import type { ExampleFileKind, FileInput } from "@gizmobit/core";
import { zipSync } from "fflate";
import { makeBitmap, encodePng } from "./more/images-b-core";
import { makeAudio, writeWav } from "./more/media-a-wav";
import { encodeGif } from "./more/images-b-gif";
import { encryptBytes } from "./more/security";

const ascii = (s: string) => new TextEncoder().encode(s);

/** Small real sample files, built with no assets and no DOM, so "Try an example" and the test suite use the same bytes. */
const enc = (s: string) => new TextEncoder().encode(s);
const file = (name: string, type: string, bytes: Uint8Array): FileInput => ({ name, type, size: bytes.length, bytes });

export const SAMPLE_CSV = "name,role,city,score\nAda,design,Lisbon,91\nLin,engineering,Taipei,84\nSam,support,Austin,77\nMo,engineering,Cairo,88\n";
export const SAMPLE_JSON = JSON.stringify({ project: "demo", tools: 3, tags: ["a", "b"], team: [{ name: "Ada", role: "design" }, { name: "Lin", role: "engineering" }] }, null, 2);
export const SAMPLE_TEXT = "The quick brown fox jumps over the lazy dog.\nPack my box with five dozen liquor jugs.\nHow vexingly quick daft zebras jump!\n";

async function pdf(): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 3; i++) { const p = doc.addPage([595, 842]); p.drawText(`Sample page ${i}`, { x: 50, y: 780, size: 24, font }); p.drawText("The quick brown fox jumps over the lazy dog.", { x: 50, y: 740, size: 12, font }); }
  return doc.save();
}
async function pdfForm(): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), page = doc.addPage([595, 842]);
  page.drawText("Sample form", { x: 50, y: 780, size: 22, font });
  const form = doc.getForm(), name = form.createTextField("name"); name.setText("Ada Lovelace"); name.addToPage(page, { x: 50, y: 720, width: 220, height: 24 });
  const ok = form.createCheckBox("agree"); ok.check(); ok.addToPage(page, { x: 50, y: 680, width: 18, height: 18 });
  return doc.save();
}
function png(): Uint8Array {
  const b = makeBitmap(240, 160);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) { const o = (y * b.w + x) * 4, r = (x * 255) / b.w, g = (y * 255) / b.h, ring = Math.hypot(x - 120, y - 80) < 46; b.data[o] = ring ? 250 : r; b.data[o + 1] = ring ? 240 : g; b.data[o + 2] = ring ? 200 : 180; b.data[o + 3] = 255; }
  return encodePng(b);
}
function wav(): Uint8Array {
  const a = makeAudio(22050, 1, 22050 * 2), c = a.channels[0]!;
  for (let i = 0; i < c.length; i++) c[i] = 0.4 * Math.sin((2 * Math.PI * 440 * i) / a.sampleRate) * (i < 4000 || i > 40000 ? 0.05 : 1);
  return writeWav(a, 16);
}

function tiff(): Uint8Array {
  const buf = new Uint8Array(512), dv = new DataView(buf.buffer);
  const ents: Record<number, [number, number, number, number | string]>[] = [];
  void ents;
  let heap = 200;
  const putStr = (s: string) => { const at = heap; buf.set(ascii(s + "\0"), at); heap += s.length + 1; return at; };
  const putRat = (list: [number, number][]) => { const at = heap; list.forEach(([n, d], i) => { dv.setUint32(at + i * 8, n, true); dv.setUint32(at + i * 8 + 4, d, true); }); heap += list.length * 8; return at; };
  buf.set([0x49, 0x49, 0x2a, 0], 0); dv.setUint32(4, 8, true);
  const ifd = (off: number, es: [number, number, number, number][]) => { dv.setUint16(off, es.length, true); es.forEach(([tag, type, count, val], i) => { const e = off + 2 + i * 12; dv.setUint16(e, tag, true); dv.setUint16(e + 2, type, true); dv.setUint32(e + 4, count, true); if (type === 3 && count === 1) dv.setUint16(e + 8, val, true); else dv.setUint32(e + 8, val, true); }); };
  const make = putStr("Acme"), model = putStr("Cam 9"), taken = putStr("2024:05:01 10:20:30"), latRef = putStr("N").valueOf();
  void latRef;
  const lat = putRat([[37, 1], [46, 1], [30, 1]]), lon = putRat([[122, 1], [25, 1], [0, 1]]);
  const fnum = putRat([[18, 10]]);
  // IFD0 at 8: Make, Model, Orientation, ExifIFD, GPS
  ifd(8, [[0x010f, 2, 5, make], [0x0110, 2, 6, model], [0x0112, 3, 1, 6], [0x8769, 4, 1, 100], [0x8825, 4, 1, 140]]);
  ifd(100, [[0x9003, 2, 20, taken], [0x829d, 5, 1, fnum]]);
  // GPS: refs stored inline (2 bytes "N\0", "W\0")
  dv.setUint16(140, 4, true);
  const g = (i: number, tag: number, type: number, count: number) => { const e = 142 + i * 12; dv.setUint16(e, tag, true); dv.setUint16(e + 2, type, true); dv.setUint32(e + 4, count, true); return e + 8; };
  buf[g(0, 1, 2, 2)] = 0x4e; buf[g(1, 2, 5, 3)] = 0; dv.setUint32(142 + 12 + 8, lat, true);
  buf[g(2, 3, 2, 2)] = 0x57; dv.setUint32(g(3, 4, 5, 3), lon, true);
  return buf.slice(0, heap);
}
function jpeg(): Uint8Array {
  const t = tiff(), exifBody = new Uint8Array([...ascii("Exif\0\0"), ...t]);
  const seg = (m: number, body: Uint8Array) => new Uint8Array([0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255, ...body]);
  const xmp = ascii("http://ns.adobe.com/xap/1.0/\0<x/>");
  const parts = [Uint8Array.of(0xff, 0xd8), seg(0xe0, ascii("JFIF\0\x01\x01\0\0\x01\0\x01\0\0")), seg(0xe1, exifBody), seg(0xe1, xmp), seg(0xfe, ascii("secret note")), seg(0xdb, new Uint8Array(65)), Uint8Array.of(0xff, 0xda, 0, 4, 0, 0, 1, 2, 3, 0xff, 0xd9)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}


function gif(): Uint8Array {
  const frames = [0, 1, 2, 3].map((i) => { const b = makeBitmap(64, 48); for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) { const o = (y * b.w + x) * 4, on = Math.hypot(x - (12 + i * 14), y - 24) < 9; b.data[o] = on ? 249 : 30; b.data[o + 1] = on ? 115 : 41; b.data[o + 2] = on ? 22 : 59; b.data[o + 3] = 255; } return { bitmap: b, delayMs: 200 }; });
  return encodeGif(frames);
}
/** A real, decodable 240 x 160 JPEG for tools that decode it in the browser. */
const JPEG_PHOTO_B64 = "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";
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function pngLarge(): Uint8Array {
  const bm = makeBitmap(1024, 1024);
  for (let y = 0; y < bm.h; y++) for (let x = 0; x < bm.w; x++) { const o = (y * bm.w + x) * 4, ring = Math.hypot(x - 512, y - 512) < 300; bm.data[o] = ring ? 250 : (x * 255) / bm.w; bm.data[o + 1] = ring ? 240 : (y * 255) / bm.h; bm.data[o + 2] = ring ? 200 : 180; bm.data[o + 3] = 255; }
  return encodePng(bm);
}
/** The password for the sample encrypted file. */
export const EXAMPLE_PASSWORD = "demo-password-123";

export async function exampleFile(kind: ExampleFileKind): Promise<FileInput> {
  switch (kind) {
    case "png": return file("sample.png", "image/png", png());
    case "pdf-form": return file("form.pdf", "application/pdf", await pdfForm());
    case "pdf": return file("sample.pdf", "application/pdf", await pdf());
    case "png-large": return file("sample-large.png", "image/png", pngLarge());
    case "jpeg-photo": return file("sample.jpg", "image/jpeg", b64(JPEG_PHOTO_B64));
    case "jpeg": return file("sample.jpg", "image/jpeg", jpeg());
    case "gif": return file("sample.gif", "image/gif", gif());
    case "enc": return file("notes.txt.enc", "application/octet-stream", await encryptBytes(enc(SAMPLE_TEXT), "notes.txt", EXAMPLE_PASSWORD));
    case "wav": return file("sample.wav", "audio/wav", wav());
    case "zip": return file("sample.zip", "application/zip", zipSync({ "notes.txt": enc(SAMPLE_TEXT), "data.csv": enc(SAMPLE_CSV), "docs/readme.md": enc("# Sample\n") }));
    case "csv": return file("sample.csv", "text/csv", enc(SAMPLE_CSV));
    case "json": return file("sample.json", "application/json", enc(SAMPLE_JSON));
    default: return file("sample.txt", "text/plain", enc(SAMPLE_TEXT));
  }
}
