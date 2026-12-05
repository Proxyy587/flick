import { it, expect } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { openPdf } from "./pdfjs";
it("pdf.js reads text in Node", async () => {
  const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica);
  d.addPage([300, 200]).drawText("Hello Gizmobit", { x: 20, y: 100, size: 18, font: f });
  const doc = await openPdf(await d.save(), "t.pdf");
  const tc = await (await doc.getPage(1)).getTextContent();
  expect(tc.items.map((i: any) => i.str).join(" ")).toContain("Hello Gizmobit");
}, 20000);
