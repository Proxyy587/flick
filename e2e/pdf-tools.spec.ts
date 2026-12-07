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
