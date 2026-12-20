import { expect, test as base, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});
/** A noisy picture, so it is big as a JPEG and really has to be compressed. */
const noisy = (page: Page, w = 1200, h = 900, amount = 255) => page.evaluate(([w, h, amount]) => {
  const c = document.createElement("canvas"); c.width = w!; c.height = h!; const g = c.getContext("2d")!, d = g.createImageData(w!, h!);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i] = Math.random() * amount; d.data[i + 1] = Math.random() * amount; d.data[i + 2] = Math.random() * amount; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0); return c.toDataURL("image/png").split(",")[1]!;
}, [w, h, amount]).then((b) => Buffer.from(b, "base64"));
/** A smooth, photo-like picture (gradients and soft shapes) that JPEG can compress well. */
const smooth = (page: Page, w = 1000, h = 1000) => page.evaluate(([w, h]) => {
  const c = document.createElement("canvas"); c.width = w!; c.height = h!; const g = c.getContext("2d")!;
  const l = g.createLinearGradient(0, 0, w!, h!); l.addColorStop(0, "#334"); l.addColorStop(1, "#cde"); g.fillStyle = l; g.fillRect(0, 0, w!, h!);
  const r = g.createRadialGradient(w! / 2, h! / 3, 20, w! / 2, h! / 3, w! / 4); r.addColorStop(0, "#fb9"); r.addColorStop(1, "#a63"); g.fillStyle = r; g.beginPath(); g.arc(w! / 2, h! / 3, w! / 4, 0, 7); g.fill();
  return c.toDataURL("image/png").split(",")[1]!;
}, [w, h]).then((b) => Buffer.from(b, "base64"));
const input = (page: Page) => page.locator('input[type="file"]').last();
const saveFirst = async (page: Page) => { const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save" }).first().click()]); return { name: dl.suggestedFilename(), bytes: readFileSync((await dl.path())!) }; };
const dims = (page: Page, b: Buffer) => page.evaluate(async (b64) => { const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))])); return [bmp.width, bmp.height]; }, b.toString("base64"));

test("Compress Image to KB gets a noisy photo under the limit", async ({ page }) => {
  await page.goto("/compress-image-to-20kb/");
  await input(page).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await noisy(page) });
  await page.getByRole("button", { name: /^Run$/ }).click();
  await expect(page.locator(".result")).toBeVisible({ timeout: 60_000 });
  const f = await saveFirst(page);
  expect(f.name).toBe("photo-20kb.jpg");
  expect(f.bytes.length).toBeLessThanOrEqual(20 * 1024);
  expect(f.bytes.length).toBeGreaterThan(2 * 1024); // not crushed to nothing
  expect(f.bytes.subarray(0, 2).toString("hex")).toBe("ffd8");
});

test("Passport Photo Resizer makes exactly 35x45 mm at 300 DPI and can cap the size", async ({ page }) => {
  await page.goto("/passport-size-photo-maker/");
  await input(page).setInputFiles({ name: "me.png", mimeType: "image/png", buffer: await smooth(page) });
  await page.getByRole("button", { name: /^Run$/ }).click();
  await expect(page.locator(".result")).toBeVisible({ timeout: 60_000 });
  const a = await saveFirst(page);
  expect(await dims(page, a.bytes)).toEqual([413, 531]);
  const before = await page.locator(".result .meta").innerText();
  await page.locator("#opt-maxKb").fill("30");
  await page.getByRole("button", { name: /^Run$/ }).click();
  await expect(page.locator(".result .meta")).not.toHaveText(before, { timeout: 60_000 });
  const b = await saveFirst(page);
  expect(b.bytes.length).toBeLessThanOrEqual(30 * 1024);
  expect(await dims(page, b.bytes)).toEqual([413, 531]); // the size in mm is never traded for KB
});

test("text and validator tools work from their keyword pages", async ({ page }) => {
  await page.goto("/remove-line-breaks/");
  await page.getByLabel("Input text").fill("one\ntwo\nthree");
  await page.getByRole("button", { name: /^Run$/ }).click();
  await expect(page.locator(".result")).toContainText("one two three");

  await page.goto("/gstin-validator/");
  await page.getByLabel("Input text").fill("27AAPFU0939F1ZV\n27AAPFU0939F1ZX");
  await page.getByRole("button", { name: /^Run$/ }).click();
  await expect(page.locator(".result")).toContainText("Maharashtra");
  await expect(page.locator(".result")).toContainText("INVALID");

  await page.goto("/gst-calculator/");
  await page.getByRole("button", { name: /^Generate$/ }).click();
  await expect(page.locator(".result")).toContainText("CGST @ 9%");
});

test("daily tool: lines to comma list makes a SQL IN list", async ({ page }) => {
  await page.goto("/tools/lines-to-comma-list/");
  await page.getByRole("textbox").first().fill("a\nb\nb");
  await page.getByLabel("Wrap each item in").selectOption("single");
  await page.getByLabel("Wrap the whole list in").selectOption("()");
  await page.getByLabel("Remove duplicates (lines → list)").check();
  await page.getByRole("button", { name: /^Run/ }).click();
  await expect(page.getByText("('a', 'b')")).toBeVisible();
});
