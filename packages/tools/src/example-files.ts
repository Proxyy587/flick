import type { ExampleFileKind, FileInput } from "@gizmobit/core";
import { zipSync } from "fflate";
import { makeBitmap, encodePng } from "./more/images-b-core";
import { makeAudio, writeWav } from "./more/media-a-wav";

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

export async function exampleFile(kind: ExampleFileKind): Promise<FileInput> {
  switch (kind) {
    case "png": return file("sample.png", "image/png", png());
    case "pdf": return file("sample.pdf", "application/pdf", await pdf());
    case "wav": return file("sample.wav", "audio/wav", wav());
    case "zip": return file("sample.zip", "application/zip", zipSync({ "notes.txt": enc(SAMPLE_TEXT), "data.csv": enc(SAMPLE_CSV), "docs/readme.md": enc("# Sample\n") }));
    case "csv": return file("sample.csv", "text/csv", enc(SAMPLE_CSV));
    case "json": return file("sample.json", "application/json", enc(SAMPLE_JSON));
    default: return file("sample.txt", "text/plain", enc(SAMPLE_TEXT));
  }
}
