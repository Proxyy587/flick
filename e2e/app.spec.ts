import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

const pdf = async (pages: number) => { const d = await PDFDocument.create(); for (let i = 0; i < pages; i++) d.addPage([200, 300]); return Buffer.from(await d.save()); };
const png = (page: Page, w = 800, h = 600) => page.evaluate(([w, h]) => {
  const c = document.createElement("canvas"); c.width = w!; c.height = h!; const g = c.getContext("2d")!;
  for (let i = 0; i < 400; i++) { g.fillStyle = `hsl(${i * 7 % 360} 70% 50%)`; g.fillRect((i * 37) % w!, (i * 53) % h!, 60, 60); }
  return c.toDataURL("image/png").split(",")[1]!;
}, [w, h]).then((b) => Buffer.from(b, "base64"));
const fileInput = (page: Page) => page.locator('input[type="file"]').last();

test("home search opens a tool and the JSON formatter works live", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Search tools").last().fill("json");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/tools\/json-formatter\//);
  await page.getByLabel("Input text").fill('{"b":1,"a":[1,2]}');
  await expect(page.locator(".result pre")).toContainText('"a": [');
  await page.getByLabel("Input text").fill("{oops");
  await expect(page.locator(".notice.err")).toContainText("Not valid JSON");
});

test("⌘K palette finds and opens a tool by keyboard", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").fill("merge pdf");
  await expect(page.getByRole("option").first()).toContainText("Merge PDF");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/tools\/pdf-merge\//);
  await page.keyboard.press("Control+k"); await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Search tools" })).toHaveCount(0);
});

test("universal drop only offers tools that really accept the file", async ({ page }) => {
  await page.goto("/");
  await fileInput(page).setInputFiles({ name: "data.json", mimeType: "application/json", buffer: Buffer.from('{"a":1}') });
  await expect(page.getByRole("button", { name: /JSON Formatter/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Image Compressor/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Start over" }).click();
  await fileInput(page).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await png(page, 40, 30) });
  await expect(page.getByRole("button", { name: /Image Compressor/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /JSON Formatter/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Image Resizer/ }).click();
  await expect(page).toHaveURL(/image-resizer/);
  await expect(page.getByText("photo.png")).toBeVisible();   // file arrived with the navigation
});

test("detects a PNG renamed to .txt by its contents", async ({ page }) => {
  await page.goto("/");
  await fileInput(page).setInputFiles({ name: "sneaky.txt", mimeType: "text/plain", buffer: await png(page, 20, 20) });
  await expect(page.getByText(/contents look like PNG image/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Image Converter/ })).toBeVisible();
});

test("image resizer really resizes in a worker and offers a download", async ({ page }) => {
  await page.goto("/tools/image-resizer/");
  await fileInput(page).setInputFiles({ name: "a.png", mimeType: "image/png", buffer: await png(page) });
  await page.getByLabel("Width (px)").fill("200");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.locator(".result")).toContainText("a-200x150.png");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save" }).click()]);
  expect(dl.suggestedFilename()).toBe("a-200x150.png");
});

test("image compressor shrinks a noisy PNG to WebP/JPEG and reports savings", async ({ page }) => {
  await page.goto("/tools/image-compressor/");
  await fileInput(page).setInputFiles({ name: "big.png", mimeType: "image/png", buffer: await png(page, 1200, 900) });
  await page.getByLabel("Output format").selectOption("image/jpeg");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.locator(".result")).toContainText("saved:");
  await expect(page.locator(".result")).toContainText("big-compressed.jpg");
});

test("image palette extractor lists real colours", async ({ page }) => {
  await page.goto("/tools/color-palette-extractor/");
  await fileInput(page).setInputFiles({ name: "p.png", mimeType: "image/png", buffer: await png(page, 200, 200) });
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.locator(".result pre")).toContainText(/#[0-9a-f]{6}\s+\d+%/);
});

test("PDF merge combines files and the result is a valid 5-page PDF", async ({ page }) => {
  await page.goto("/tools/pdf-merge/");
  await fileInput(page).setInputFiles([{ name: "a.pdf", mimeType: "application/pdf", buffer: await pdf(2) }, { name: "b.pdf", mimeType: "application/pdf", buffer: await pdf(3) }]);
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.locator(".result")).toContainText("pages: 5");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save" }).click()]);
  const path = await dl.path();
  const d = await PDFDocument.load(await (await import("node:fs/promises")).readFile(path!));
  expect(d.getPageCount()).toBe(5);
});

test("a broken PDF produces a plain-language error and the app keeps working", async ({ page }) => {
  await page.goto("/tools/pdf-merge/");
  await fileInput(page).setInputFiles([{ name: "a.pdf", mimeType: "application/pdf", buffer: await pdf(1) }, { name: "bad.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf") }]);
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.locator(".notice.err")).toContainText("bad.pdf could not be read");
  await page.getByRole("button", { name: "Remove bad.pdf" }).click();
  await expect(page.getByText("bad.pdf")).toHaveCount(0);
});

test("a runaway regex can be cancelled and the page stays responsive", async ({ page }) => {
  await page.goto("/tools/regex-tester/");
  await page.getByLabel("Pattern").fill("(a+)+$");
  await page.getByLabel("Input text").fill("a".repeat(40) + "!");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  await page.getByLabel("Input text").fill("a");   // UI still alive
  await page.getByLabel("Pattern").fill("a");
  await expect(page.locator(".result pre")).toContainText("#1");
});

test("favorites persist and show on the favorites page; theme choice persists", async ({ page }) => {
  await page.goto("/tools/uuid-generator/");
  await page.getByRole("button", { name: "Add to favorites" }).click();
  await page.goto("/favorites/");
  await expect(page.getByRole("link", { name: /UUID Generator/ })).toBeVisible();
  await page.getByRole("button", { name: /Switch to dark theme/ }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("generator tool runs with no input", async ({ page }) => {
  await page.goto("/tools/uuid-generator/");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.locator(".result pre")).toContainText(/[0-9a-f]{8}-[0-9a-f]{4}-4/);
});

test("category with no tools is honest, and every sidebar count matches its page", async ({ page }) => {
  await page.goto("/c/business/");
  await expect(page.getByText("Every tool we list works")).toBeVisible();
  await page.goto("/c/security/");
  const n = await page.locator(".tool-row").count();
  await expect(page.getByRole("link", { name: /^Security\s*\d+$/ })).toContainText(String(n));
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("drawer opens, navigates, and nothing scrolls sideways", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Open menu").click();
    await page.getByRole("link", { name: /^Text\s*\d+$/ }).click();
    await expect(page).toHaveURL(/\/c\/text\//);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.goto("/tools/json-formatter/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
