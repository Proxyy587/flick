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
  const rows = page.getByRole("region", { name: "Your files" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("a.pdf");
  await page.getByRole("button", { name: "Move a.pdf down" }).click();
  await expect(rows.nth(0)).toContainText("b.pdf");
  await page.getByRole("button", { name: "Merge PDFs" }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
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
  await expect(page.getByRole("region", { name: "Your files" })).toContainText("dropped.pdf");
});

for (const slug of ["compress-pdf", "jpg-to-pdf", "protect-pdf", "word-to-pdf", "redact-pdf"]) {
  test(`/${slug}/ renders its h1 and canonical`, async ({ page }) => {
    await page.goto(`/${slug}/`);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/${slug}/$`));
  });
}

test("on a wide screen the result sits beside the input and is visible without scrolling", async ({ page }) => {
  await page.goto("/tools/json-formatter/");
  await page.getByRole("button", { name: "Try an example" }).click();
  const input = page.getByLabel("Paste your JSON"), result = page.getByRole("region", { name: "Result" });
  await expect(result).toContainText("Copy");
  const a = (await input.boundingBox())!, b = (await result.boundingBox())!;
  expect(b.x).toBeGreaterThan(a.x + a.width - 4);   // to the right, not below
  expect(b.y).toBeLessThan(860);                     // on screen with no scrolling
});

test("on a phone the layout stacks and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tools/json-formatter/");
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.getByRole("region", { name: "Result" })).toContainText("Copy");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("hovering anything inside a tool row shows the pointer cursor", async ({ page }) => {
  await page.goto("/c/pdf/");
  for (const sel of [".tool-row h3", ".tool-row p", ".tool-row .ico"]) {
    expect(await page.locator(sel).first().evaluate((e) => getComputedStyle(e).cursor), sel).toBe("pointer");
  }
});

test("settings: wheel moves reorder by drag and drop, and the look controls change the wheel", async ({ page }) => {
  await page.goto("/settings/");
  const rows = page.locator(".moves .move-list").first().locator(".move-row");
  await expect(rows.first()).toContainText("Compress");
  await rows.filter({ hasText: "Annotate" }).dragTo(rows.first());
  await expect(rows.first()).toContainText("Annotate");
  await page.getByRole("group", { name: "Wheel style" }).getByRole("button", { name: "Orbit" }).click();
  await expect(page.locator(".wheel-stage .wheel")).toHaveAttribute("data-style", "orbit");
  await page.getByRole("group", { name: "Tone" }).getByRole("button", { name: "Light" }).click();
  await expect(page.locator(".wheel-stage .wheel")).toHaveAttribute("data-tone", "light");
});

test("an error is short, and goes away when the box is emptied", async ({ page }) => {
  await page.goto("/tools/http-status-codes/"); await page.waitForSelector("html[data-ready]", { state: "attached" });
  const box = page.locator("#tk-in"); await box.fill("nothing like this ".repeat(40));
  const error = page.locator(".tk-error"); await expect(error).toContainText("No status code matches"); expect((await error.innerText()).length).toBeLessThan(400);
  await box.fill(""); await expect(error).toHaveCount(0); await expect(page.locator(".tk-entries")).toContainText("404");
});

test("a picture that is not one is explained", async ({ page }) => {
  await page.goto("/tools/add-caption-to-image/"); await page.waitForSelector("html[data-ready]", { state: "attached" });
  await page.locator('.tk input[type="file"]').last().setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("no picture") });
  await expect(page.locator(".tk")).toContainText("broken.png can’t be shown");
});
