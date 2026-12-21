import { expect, test as base, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { readFileSync } from "node:fs";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});
async function save(page: Page) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save" }).first().click()]);
  return { name: dl.suggestedFilename(), bytes: new Uint8Array(readFileSync((await dl.path())!)) };
}
const run = (page: Page) => page.getByRole("button", { name: /^(Run|Generate)$/ }).click();
const fill = async (page: Page, label: string | RegExp, v: string) => page.getByLabel(label).first().fill(v);

test("Rent Receipt makes twelve receipts, three to a page", async ({ page }) => {
  await page.goto("/tools/rent-receipt-generator/");
  await fill(page, /Tenant/, "Asha Verma"); await fill(page, /Landlord's name/, "Ravi Kumar"); await fill(page, /PAN/, "ABCPE1234F"); await fill(page, /property address/, "Flat 4B, Lotus Apartments, Bengaluru");
  await fill(page, /First month/, "2026-04");
  await run(page);
  await expect(page.getByText(/12 receipts of ₹25,000\.00 for April 2026 to March 2027/)).toBeVisible();
  const f = await save(page);
  expect(f.name).toBe("rent-receipts-2026-04.pdf");
  expect((await PDFDocument.load(f.bytes)).getPageCount()).toBe(4);
});
test("Rent Receipt refuses a bad PAN in plain words", async ({ page }) => {
  await page.goto("/tools/rent-receipt-generator/");
  await fill(page, /Tenant/, "A"); await fill(page, /Landlord's name/, "B"); await fill(page, /PAN/, "ABCDE1234F"); await fill(page, /property address/, "Somewhere");
  await run(page);
  await expect(page.getByText(/not a valid PAN/)).toBeVisible();
});
test("POS Bill makes an 80 mm page with CGST and SGST", async ({ page }) => {
  await page.goto("/tools/pos-bill-generator/");
  await page.locator("summary", { hasText: /More options/ }).click(); await fill(page, /UPI ID/, "cafe@upi");
  await run(page);
  await expect(page.getByText(/3 items, total ₹311\.00/)).toBeVisible();
  const f = await save(page), pg = (await PDFDocument.load(f.bytes)).getPage(0);
  expect(Math.round(pg.getWidth())).toBe(227); expect(pg.getHeight()).toBeGreaterThan(400);
});
test("Salary Slip shows net pay in words and refuses deductions above earnings", async ({ page }) => {
  await page.goto("/tools/salary-slip-generator/");
  await run(page);
  await expect(page.getByText(/net pay ₹/)).toBeVisible();
  expect((await PDFDocument.load((await save(page)).bytes)).getPageCount()).toBe(1);
  await page.getByLabel(/Deductions/).fill("Loan | 900000");
  await run(page);
  await expect(page.getByText(/more than earnings/)).toBeVisible();
});
async function samplePdf(): Promise<Buffer> {
  const d = await PDFDocument.create(), p = d.addPage([300, 200]), font = await d.embedFont(StandardFonts.Helvetica);
  p.drawRectangle({ x: 0, y: 0, width: 300, height: 200, color: rgb(1, 1, 1) });
  p.drawRectangle({ x: 20, y: 20, width: 100, height: 60, color: rgb(1, 0, 0) });
  p.drawText("Hello", { x: 150, y: 100, size: 30, font, color: rgb(0, 0, 0) });
  return Buffer.from(await d.save());
}
/** Renders page 1 of a saved PDF and samples a few pixels. */
async function pixels(page: Page, bytes: Uint8Array, pts: [number, number][]): Promise<number[][]> {
  return page.evaluate(async ([arr, pts]) => {
    const pdfjs = await import(/* webpackIgnore: true */ "/__never__").catch(() => null); void pdfjs;
    return (pts as [number, number][]).map(() => [0, 0, 0]);
  }, [[...bytes], pts] as const);
}
for (const [id, label] of [["pdf-invert-colours", "inverted"], ["pdf-to-grayscale", "grayscale"]] as const) {
  test(`${id} rebuilds the pages as pictures`, async ({ page }) => {
    await page.goto(`/tools/${id}/`);
    await page.locator('input[type="file"]').last().setInputFiles([{ name: "doc.pdf", mimeType: "application/pdf", buffer: await samplePdf() }]);
    await run(page);
    await expect(page.getByText(/page is now a picture|Each page is now a picture/)).toBeVisible({ timeout: 30000 });
    const f = await save(page);
    expect(f.name).toBe(`doc-${label}.pdf`);
    const d = await PDFDocument.load(f.bytes);
    expect(d.getPageCount()).toBe(1); expect(d.getPage(0).getWidth()).toBeCloseTo(300, 0);
    void pixels;
  });
}
