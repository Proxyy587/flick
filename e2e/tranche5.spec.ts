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
const addFiles = (page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) => page.locator('input[type="file"]').last().setInputFiles(files);
const run = (page: Page) => page.getByRole("button", { name: /^(Run|Generate)$/ }).click();
async function save(page: Page, index = 0) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save" }).nth(index).click()]);
  return { name: dl.suggestedFilename(), bytes: new Uint8Array(readFileSync((await dl.path())!)) };
}
const pngSize = (b: Uint8Array) => ({ w: new DataView(b.buffer, b.byteOffset).getUint32(16), h: new DataView(b.buffer, b.byteOffset).getUint32(20) });
async function png(page: Page, w: number, h: number): Promise<Buffer> {
  const bytes = await page.evaluate(async ([w, h]) => {
    const c = document.createElement("canvas"); c.width = w as number; c.height = h as number; const g = c.getContext("2d")!;
    const bg = g.createLinearGradient(0, 0, c.width, 0); bg.addColorStop(0, "#1d4ed8"); bg.addColorStop(1, "#f59e0b"); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), "image/png")); return [...new Uint8Array(await blob.arrayBuffer())];
  }, [w, h] as const);
  return Buffer.from(bytes);
}
async function coveredPdf(covered: boolean): Promise<Buffer> {
  const d = await PDFDocument.create(), p = d.addPage([400, 200]), font = await d.embedFont(StandardFonts.Helvetica);
  p.drawText("Invoice total 120", { x: 30, y: 150, size: 16, font });
  p.drawText("Card 4111 1111 1111 1111", { x: 30, y: 100, size: 16, font });
  if (covered) p.drawRectangle({ x: 25, y: 92, width: 280, height: 28, color: rgb(0, 0, 0) });
  return Buffer.from(await d.save());
}

test("Redaction Checker finds text still sitting under a black box", async ({ page }) => {
  await page.goto("/tools/pdf-redaction-checker/");
  await addFiles(page, [{ name: "bad.pdf", mimeType: "application/pdf", buffer: await coveredPdf(true) }]);
  await run(page);
  await expect(page.getByText(/NOT SAFELY REDACTED/)).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/Page 1: .*4111/)).toBeVisible();
  await expect(page.getByText(/Invoice total/).filter({ hasText: /Page 1:/ })).toHaveCount(0); // the visible line is not reported
});
test("Redaction Checker clears a PDF with nothing hidden", async ({ page }) => {
  await page.goto("/tools/pdf-redaction-checker/");
  await addFiles(page, [{ name: "ok.pdf", mimeType: "application/pdf", buffer: await coveredPdf(false) }]);
  await run(page);
  await expect(page.getByText(/No hidden text found on 1 page/)).toBeVisible({ timeout: 30000 });
});
test("Pad to Square keeps the whole picture on a square canvas", async ({ page }) => {
  await page.goto("/tools/pad-to-square/");
  await addFiles(page, [{ name: "wide.png", mimeType: "image/png", buffer: await png(page, 800, 600) }]);
  await run(page);
  const f = await save(page);
  expect(f.name).toBe("wide-square.png"); expect(pngSize(f.bytes)).toEqual({ w: 800, h: 800 });
});
test("Carousel Splitter cuts three matching slides and a ZIP", async ({ page }) => {
  await page.goto("/tools/carousel-splitter/");
  await addFiles(page, [{ name: "panorama.png", mimeType: "image/png", buffer: await png(page, 3240, 1350) }]);
  await run(page);
  await expect(page.getByText(/3 slides of 1080 × 1350 px/)).toBeVisible();
  const f = await save(page);
  expect(f.name).toBe("panorama-slide-1.png"); expect(pngSize(f.bytes)).toEqual({ w: 1080, h: 1350 });
  await expect(page.getByText("panorama-carousel.zip")).toBeVisible();
});
test("XML to JSON converts the example and points at a broken tag", async ({ page }) => {
  await page.goto("/tools/xml-to-json/");
  await page.getByRole("button", { name: "Try an example" }).click();
  await run(page);
  await expect(page.getByText(/"@id": 1042/)).toBeVisible();
  await page.getByRole("textbox", { name: "Input text" }).fill("<a>\n<b>\n</a>");
  await page.getByRole("button", { name: /^(Run|Run again|Generate)$/ }).click();
  await expect(page.getByText(/Line 3: expected <\/b> but found <\/a>/)).toBeVisible();
});
test("CSV Group By totals a column and pivots it", async ({ page }) => {
  await page.goto("/tools/csv-group-by/");
  await page.getByRole("button", { name: "Try an example" }).click();
  await run(page);
  await expect(page.getByText(/Region,Feb,Jan/).first()).toBeVisible();
});
