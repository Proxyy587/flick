import type { FileInput } from "@gizmobit/core";
import type { IconName } from "./pixel-icons";

export interface Sample { file: FileInput; thumb?: string; icon: IconName }
const enc = (s: string) => new TextEncoder().encode(s);

/** Real files made in the browser for the landing demo, so every action on them is the real tool. */
export async function makeSampleFiles(): Promise<Sample[]> {
  const out: Sample[] = [];
  // a studio-style still life, drawn with canvas (noisy enough that compression visibly helps)
  const c = new OffscreenCanvas(1800, 1125), g = c.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, 0, 1125); bg.addColorStop(0, "#e8dccb"); bg.addColorStop(1, "#c9b49a"); g.fillStyle = bg; g.fillRect(0, 0, 1800, 1125);
  g.fillStyle = "rgba(120,90,60,0.25)"; g.beginPath(); g.ellipse(1250, 930, 190, 36, 0, 0, 7); g.fill();
  const box = g.createLinearGradient(300, 0, 900, 0); box.addColorStop(0, "#f1ebe2"); box.addColorStop(1, "#d9cfc2"); g.fillStyle = box; g.fillRect(300, 560, 600, 400);
  g.fillStyle = "#c2b5a5"; g.fillRect(900, 560, 90, 400);
  const vase = g.createLinearGradient(520, 0, 680, 0); vase.addColorStop(0, "#d98a5f"); vase.addColorStop(1, "#9a5330"); g.fillStyle = vase; g.beginPath(); g.ellipse(600, 450, 105, 150, 0, 0, 7); g.fill(); g.fillRect(565, 270, 70, 70);
  g.strokeStyle = "#5a4636"; g.lineWidth = 6; for (const [dx, dy] of [[-60, -140], [70, -150]] as const) { g.beginPath(); g.moveTo(600, 270); g.quadraticCurveTo(600 + dx / 2, 200, 600 + dx, 270 + dy); g.stroke(); }
  const ball = g.createRadialGradient(1200, 840, 10, 1250, 880, 130); ball.addColorStop(0, "#6c7a76"); ball.addColorStop(1, "#242d2b"); g.fillStyle = ball; g.beginPath(); g.arc(1250, 880, 100, 0, 7); g.fill();
  const id = g.getImageData(0, 0, 1800, 1125), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 22; d[i]! += n; d[i + 1]! += n; d[i + 2]! += n; } g.putImageData(id, 0, 0);
  const jpg = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: 0.97 })).arrayBuffer());
  out.push({ file: { name: "studio-shoot-04.jpg", type: "image/jpeg", size: jpg.length, bytes: jpg }, thumb: URL.createObjectURL(new Blob([jpg as BlobPart], { type: "image/jpeg" })), icon: "images" });

  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const lines = ["Title: Quarterly review", "", "Revenue grew 12% quarter over quarter.", "Support tickets fell by a third after the redesign.", "", "Next steps: ship the desktop beta, publish the docs,", "and invite the first hundred testers."];
  for (let p = 1; p <= 3; p++) { const pg = doc.addPage([595, 842]); pg.drawText(`Page ${p}`, { x: 50, y: 780, size: 22, font: bold, color: rgb(0.1, 0.1, 0.1) }); lines.forEach((l, i) => pg.drawText(l, { x: 50, y: 730 - i * 22, size: 13, font, color: rgb(0.2, 0.2, 0.2) })); }
  const pdf = await doc.save();
  out.push({ file: { name: "quarterly-review.pdf", type: "application/pdf", size: pdf.length, bytes: pdf }, icon: "pdf" });

  const json = enc(JSON.stringify({ project: "gizmobit", tools: 51, platforms: ["macos", "windows", "linux", "web"], local: true, team: [{ name: "Ada", role: "design" }, { name: "Lin", role: "engineering" }] }));
  out.push({ file: { name: "project.json", type: "application/json", size: json.length, bytes: json }, icon: "data" });
  const csv = enc("name,role,city\nAda,design,Lisbon\nLin,engineering,Taipei\nSam,support,Austin\n");
  out.push({ file: { name: "team.csv", type: "text/csv", size: csv.length, bytes: csv }, icon: "data" });
  return out;
}
