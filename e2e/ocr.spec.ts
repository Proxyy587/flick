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
const text = (page: Page) => page.inputValue("textarea.ocr-text");
const settled = (page: Page, n = 1) => page.waitForFunction((k) => document.querySelectorAll(".ocr-thumb-n i[data-state=done]").length === k, n, { timeout: 90_000 });

test("reads the sample receipt, shows words, and downloads the text", async ({ page }) => {
  await page.goto("/tools/image-to-text/");
  await page.getByRole("button", { name: "Try a sample receipt" }).click();
  await settled(page);
  const t = await text(page);
  expect(t).toContain("Corner Cafe"); expect(t).toMatch(/13\.75/);
  await page.getByLabel("Show words").check();
  await expect(page.locator(".ocr-prep svg rect").first()).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download .txt" }).click()]);
  expect(readFileSync(await dl.path()!, "utf8")).toContain("Corner Cafe");
});

test("a scanned PDF becomes pages, and rotating a page asks for a fresh read", async ({ page }) => {
  const doc = await PDFDocument.create(), f = await doc.embedFont(StandardFonts.Helvetica);
  for (const n of [1, 2]) doc.addPage([595, 842]).drawText(`Report page ${n}`, { x: 50, y: 760, size: 28, font: f });
  await page.goto("/pdf-ocr/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "two.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) });
  await settled(page, 2);
  expect(await text(page)).toContain("page 1");
  await page.locator(".ocr-thumb").nth(1).click();
  expect(await text(page)).toContain("page 2");
  await page.getByRole("button", { name: "Rotate right" }).click();
  await expect(page.getByText("Settings changed")).toBeVisible();
  await page.getByRole("button", { name: "Read again" }).click();
  await settled(page, 2);
});

test("the Hindi page starts with Hindi selected, and a non-picture is refused plainly", async ({ page }) => {
  await page.goto("/hindi-ocr/");
  await expect(page.locator(".ocr-langs .chip").first()).toContainText("Hindi");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hi") });
  await expect(page.locator(".notice.err")).toContainText("not a picture or a PDF");
});

test("the empty and result views have no accessibility violations", async ({ page }) => {
  const AxeBuilder = (await import("@axe-core/playwright")).default;
  await page.goto("/tools/image-to-text/");
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.filter((v) => ["serious", "critical"].includes(v.impact ?? ""))).toEqual([]);
  await page.getByRole("button", { name: "Try a sample receipt" }).click(); await settled(page); await page.waitForTimeout(400);   // let the scan animation and fades finish
  await page.evaluate(async () => { await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))); });   // the coffee nudge fades in late on a slow runner; axe would measure it half transparent
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.filter((v) => ["serious", "critical"].includes(v.impact ?? ""))).toEqual([]);
});
