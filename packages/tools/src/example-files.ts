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
/** The password for the sample encrypted file. */
export const EXAMPLE_PASSWORD = "demo-password-123";

export async function exampleFile(kind: ExampleFileKind): Promise<FileInput> {
  switch (kind) {
    case "png": return file("sample.png", "image/png", png());
    case "pdf-form": return file("form.pdf", "application/pdf", await pdfForm());
    case "pdf": return file("sample.pdf", "application/pdf", await pdf());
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
