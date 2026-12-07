import { expect, test as base, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { readFileSync } from "node:fs";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});
async function pdf(pages = 3) { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let i = 0; i < pages; i++) d.addPage([300, 400]).drawText(`Page ${i + 1}`, { x: 40, y: 340, size: 24, font: f }); return Buffer.from(await d.save()); }
const addFile = (page: Page, name: string, buffer: Buffer, type = "application/pdf") => page.locator('input[type="file"]').last().setInputFiles({ name, mimeType: type, buffer });
async function runAndSave(page: Page) {
  await page.getByRole("button", { name: /^Run$/ }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save" }).first().click()]);
  return { name: dl.suggestedFilename(), bytes: new Uint8Array(readFileSync((await dl.path())!)) };
}

test("Protect PDF locks a file, Unlock PDF opens it again, and a wrong password is explained", async ({ page }) => {
  await page.goto("/tools/pdf-protect/");
  await addFile(page, "report.pdf", await pdf());
  await page.getByLabel("Password to open the PDF").fill("hunter2");
  const locked = await runAndSave(page);
  expect(locked.name).toBe("report-protected.pdf");
  await expect(PDFDocument.load(locked.bytes)).rejects.toThrow(/encrypted/i);

  await page.goto("/tools/pdf-unlock/");
  await addFile(page, "report-protected.pdf", Buffer.from(locked.bytes));
  await page.getByLabel(/Password/).fill("nope");
  await page.getByRole("button", { name: /^Run$/ }).click();
  await expect(page.locator(".notice.err")).toContainText("That password is not right.");
  await page.getByLabel(/Password/).fill("hunter2");
  const opened = await runAndSave(page);
  expect((await PDFDocument.load(opened.bytes)).getPageCount()).toBe(3);
});

test("Repair PDF rebuilds a file whose index is broken", async ({ page }) => {
  const good = await pdf(2), text = good.toString("latin1");
  await page.goto("/tools/pdf-repair/");
  await addFile(page, "broken.pdf", Buffer.from(text.replace(/startxref\s+\d+/, "startxref\n99999"), "latin1"));
  const fixed = await runAndSave(page);
  expect(fixed.name).toBe("broken-repaired.pdf"); expect((await PDFDocument.load(fixed.bytes)).getPageCount()).toBe(2);
});

test("Compress PDF recompresses big pictures in the browser", async ({ page }) => {
  await page.goto("/tools/pdf-compress/");
  // a large, detailed JPEG made by the browser itself
  const b64 = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 3200; c.height = 2200; const g = c.getContext("2d")!;
    for (let i = 0; i < 1800; i++) { g.fillStyle = `hsl(${(i * 37) % 360} ${40 + (i % 50)}% ${30 + (i % 40)}%)`; g.beginPath(); g.arc((i * 911) % 3200, (i * 577) % 2200, 20 + (i % 90), 0, 7); g.fill(); }
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.97));
    const buf = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s);
  });
  const jpg = Buffer.from(b64, "base64"), d = await PDFDocument.create();
  d.addPage([595, 842]).drawImage(await d.embedJpg(jpg), { x: 20, y: 300, width: 555, height: 381 });
  const src = Buffer.from(await d.save());
  expect(src.length).toBeGreaterThan(500_000);
  await addFile(page, "photos.pdf", src);
  const out = await runAndSave(page);
  expect(out.name).toBe("photos-compressed.pdf");
  expect(out.bytes.length).toBeLessThan(src.length * 0.6);
  const doc = await PDFDocument.load(out.bytes); expect(doc.getPageCount()).toBe(1);
  let w = 0; doc.context.enumerateIndirectObjects().forEach(([, o]) => { const dict = (o as any).dict; const wv = dict?.get?.((doc.context as any).obj("Width")); if (wv && (dict.get((doc.context as any).obj("Subtype")))?.toString() === "/Image") w = Math.max(w, wv.asNumber()); });
  expect(w).toBeLessThanOrEqual(1700); expect(w).toBeGreaterThan(800);
  await expect(page.getByText(/recompressed/)).toBeVisible();
});
