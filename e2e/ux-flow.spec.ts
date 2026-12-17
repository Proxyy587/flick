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
async function pdf(label: string, w = 300) { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); d.addPage([w, 400]).drawText(label, { x: 40, y: 340, size: 24, font: f }); return Buffer.from(await d.save()); }

test("Merge PDF keeps the order you drag files into, and the new keyword pages load", async ({ page }) => {
  await page.goto("/tools/pdf-merge/");
  await page.locator('input[type="file"]').last().setInputFiles([
    { name: "a.pdf", mimeType: "application/pdf", buffer: await pdf("AAA") },
    { name: "b.pdf", mimeType: "application/pdf", buffer: await pdf("BBB", 200) },
  ]);
  const rows = page.locator(".filerow");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("a.pdf");
  await page.getByRole("button", { name: "Move a.pdf down" }).click();
  await expect(rows.nth(0)).toContainText("b.pdf");
  await page.getByRole("button", { name: /^Run$/ }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save" }).first().click()]);
  const out = await PDFDocument.load(new Uint8Array(readFileSync((await dl.path())!)));
  expect(out.getPageCount()).toBe(2);
  // b.pdf is 200pt wide and was moved to the front, so page 1 must be 200 wide and page 2 300 wide
  expect(out.getPages()[0]!.getWidth()).toBe(200);
  expect(out.getPages()[1]!.getWidth()).toBe(300);
});

test("a file dropped anywhere on a tool page is added", async ({ page }) => {
  await page.goto("/tools/pdf-merge/");
  const dt = await page.evaluateHandle(async (b64) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), t = new DataTransfer();
    t.items.add(new File([bin], "dropped.pdf", { type: "application/pdf" })); return t;
  }, (await pdf("DROP")).toString("base64"));
  await page.dispatchEvent("body", "dragenter", { dataTransfer: dt });
  await expect(page.locator(".page-drop")).toBeVisible();
  await page.dispatchEvent("body", "drop", { dataTransfer: dt });
  await expect(page.locator(".filerow")).toContainText("dropped.pdf");
});

for (const slug of ["compress-pdf", "jpg-to-pdf", "protect-pdf", "word-to-pdf", "redact-pdf"]) {
  test(`/${slug}/ renders its h1 and canonical`, async ({ page }) => {
    await page.goto(`/${slug}/`);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/${slug}/$`));
  });
}
