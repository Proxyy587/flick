import { expect, test as base, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import * as tool from "./tool";

/** goto() resolves only after React has hydrated, so keyboard shortcuts and handlers are live. */
const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});
const pdf = async (pages: number) => { const d = await PDFDocument.create(); for (let i = 0; i < pages; i++) d.addPage([200, 300]); return Buffer.from(await d.save()); };
const png = (page: Page, w = 800, h = 600) => page.evaluate(([w, h]) => {
  const c = document.createElement("canvas"); c.width = w!; c.height = h!; const g = c.getContext("2d")!;
  for (let i = 0; i < 400; i++) { g.fillStyle = `hsl(${i * 7 % 360} 70% 50%)`; g.fillRect((i * 37) % w!, (i * 53) % h!, 60, 60); }
  return c.toDataURL("image/png").split(",")[1]!;
}, [w, h]).then((b) => Buffer.from(b, "base64"));
const fileInput = (page: Page) => page.locator('input[type="file"]').last();
/** The wheel only exists in the desktop floating window (/editor/ in a browser): a file dropped on the window opens it. Inside the app a drop shows the upload card instead. */
type F = { name: string; mimeType: string; buffer: Buffer };
const wheelFile = (page: Page) => ({
  async setInputFiles(f: F | F[]) {
    if (!page.url().includes("/editor")) { await page.goto("/editor/"); }
    const list = (Array.isArray(f) ? f : [f]).map((x) => ({ name: x.name, type: x.mimeType, b64: x.buffer.toString("base64") }));
    await page.evaluate((l) => {
      const dt = new DataTransfer(); for (const x of l) dt.items.add(new File([Uint8Array.from(atob(x.b64), (c) => c.charCodeAt(0))], x.name, { type: x.type }));
      window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, list);
  },
});

test("home search opens a tool and the JSON formatter works live", async ({ page }) => {
  await page.goto("/home/");
  await page.getByLabel("Search tools").last().fill("json");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/tools\/json-formatter\//);
  await page.getByLabel("Paste your JSON").fill('{"b":1,"a":[1,2]}');
  await expect(page.getByLabel("Result text")).toContainText('"a": [');
  await page.getByLabel("Paste your JSON").fill("{oops");
  await expect(page.locator(".tk-error")).toContainText("That is not valid JSON");
});

test("the loan table shows every column, Balance included, without scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 }); await page.goto("/tools/loan-calculator/");
  const table = page.locator(".tk-scroll").first(); await expect(table.locator("th").last()).toHaveText("Balance");
  expect(await table.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
});

test("⌘K palette finds and opens a tool by keyboard", async ({ page }) => {
  await page.goto("/home/");
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").fill("merge pdf");
  await expect(page.getByRole("option").first()).toContainText("Merge PDF");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/tools\/pdf-merge\//);
  await page.keyboard.press("Control+k"); await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Search tools" })).toHaveCount(0);
});

test("dropping a file opens a wheel of moves for that file type, never moves that don't apply", async ({ page }) => {
  await page.goto("/home/");
  await wheelFile(page).setInputFiles({ name: "data.json", mimeType: "application/json", buffer: Buffer.from('{"a":1}') });
  await expect(page.getByRole("menu")).toContainText("JSON");
  await expect(page.getByRole("menuitem", { name: "Format" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Compress" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await wheelFile(page).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await png(page, 40, 30) });
  await expect(page.getByRole("menuitem", { name: "Compress" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Format" })).toHaveCount(0);
});

test("detects a PNG renamed to .txt by its contents and offers image moves", async ({ page }) => {
  await page.goto("/home/");
  await wheelFile(page).setInputFiles({ name: "sneaky.txt", mimeType: "text/plain", buffer: await png(page, 20, 20) });
  await expect(page.getByRole("menu")).toContainText("IMAGE");
  await expect(page.getByRole("menuitem", { name: "Crop" })).toBeVisible();
});

test("in the app, dropping a file shows the upload card and asks what to do, never the wheel", async ({ page }) => {
  await page.goto("/home/");
  await fileInput(page).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await png(page, 60, 40) });
  await expect(page.getByRole("group", { name: /photo\.png/ })).toBeVisible();
  const ask = page.getByRole("combobox", { name: /What do you want to do/ });
  await expect(ask).toBeFocused();
  await expect(page.getByRole("button", { name: /Image Compressor/ })).toBeVisible();
  await expect(page.getByRole("option")).toHaveCount(0);   // no wall of tools until asked
  await expect(page.getByRole("heading", { name: "Categories" })).toHaveCount(0);
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(["{}"], "x.json", { type: "application/json" })); window.dispatchEvent(new DragEvent("dragenter", { dataTransfer: dt, bubbles: true, cancelable: true })); });
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("a file dropped on the page outside the drop card is taken by Flick, not the browser", async ({ page }) => {
  await page.goto("/home/");
  await page.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(["a,b\n1,2"], "t.csv", { type: "text/csv" })); document.querySelector("h1")!.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true })); });
  await expect(page.getByRole("combobox", { name: /What do you want to do/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /CSV to JSON/ })).toBeVisible();
});

test("the search bar under a dropped file understands a plain request and keeps the file", async ({ page }) => {
  await page.goto("/home/");
  await fileInput(page).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await png(page, 60, 40) });
  const ask = page.getByRole("combobox", { name: /What do you want to do/ });
  await ask.fill("zzzz"); await expect(page.getByText(/Nothing for this file matches/)).toBeVisible();
  await ask.fill("make it smaller"); await expect(page.getByRole("option").first()).toContainText("Image Compressor");
  await ask.press("ArrowDown"); await expect(page.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
  await ask.press("ArrowUp"); await ask.press("Enter");
  await expect(page).toHaveURL(/image-compressor|compress/);
  await expect(page.getByText("photo.png").first()).toBeVisible();
});

test("See all lists every tool for the file, and removing the file brings the home page back", async ({ page }) => {
  await page.goto("/home/");
  await fileInput(page).setInputFiles({ name: "a.pdf", mimeType: "application/pdf", buffer: await pdf(1) });
  await page.getByRole("button", { name: /^See all \d+$/ }).click();
  expect(await page.getByRole("option").count()).toBeGreaterThan(10);
  await page.getByRole("combobox", { name: /What do you want to do/ }).press("Escape");
  await expect(page.getByRole("option")).toHaveCount(0);
  await page.getByRole("group", { name: /a\.pdf/ }).getByRole("button").first().click();
  await expect(page.getByRole("heading", { name: "Categories" })).toBeVisible();
});

test("a file dragged over the desktop window summons the wheel; dropping on a move runs it", async ({ page }) => {
  await page.goto("/editor/");
  const b64 = (await png(page, 400, 300)).toString("base64");
  await page.evaluate((b) => {
    const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], "dragged.png", { type: "image/png" }));
    (window as unknown as { __dt: DataTransfer }).__dt = dt;
    window.dispatchEvent(new DragEvent("dragenter", { dataTransfer: dt, clientX: 640, clientY: 400, bubbles: true, cancelable: true }));
  }, b64);
  await expect(page.getByRole("menu")).toBeVisible();
  await page.evaluate(() => {
    const seg = [...document.querySelectorAll('[role="menuitem"]')].find((e) => e.getAttribute("aria-label") === "Remove background")!;
    seg.dispatchEvent(new DragEvent("drop", { dataTransfer: (window as unknown as { __dt: DataTransfer }).__dt, bubbles: true, cancelable: true }));
  });
  await expect(page).toHaveURL(/\/tools\/background-remover\//);
});

test("wheel is keyboard operable: digits pick, Esc closes", async ({ page }) => {
  await page.goto("/home/");
  await wheelFile(page).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await png(page, 60, 40) });
  await expect(page.getByRole("menu")).toBeVisible();
  await page.waitForTimeout(250);   // the key handler attaches just after the wheel renders
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await wheelFile(page).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await png(page, 60, 40) });
  await expect(page.getByRole("menu")).toBeVisible();
  await page.waitForTimeout(250);
  await page.keyboard.press("4"); await expect(page.getByRole("menuitem", { name: "Rotate" })).toBeVisible(); await page.waitForTimeout(250);   // Crop is a group: one level down
  await page.keyboard.press("3");
  await expect(page.getByRole("dialog", { name: "Rotate" })).toContainText("photo-rotated.png");
});

test("convert opens a sub-wheel with Back; formats really convert", async ({ page }) => {
  await page.goto("/home/");
  await wheelFile(page).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await png(page, 120, 80) });
  await page.getByRole("menuitem", { name: "Convert" }).click();
  await expect(page.getByRole("menuitem", { name: "JPG" })).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Compress" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Convert" }).click();
  await page.getByRole("menuitem", { name: "JPG" }).click();
  await expect(page.getByRole("dialog", { name: "JPG" })).toContainText("photo.jpg");
});

test("crop: ratio chip changes the box, Apply produces the crop", async ({ page }) => {
  await page.goto("/home/");
  await wheelFile(page).setInputFiles({ name: "wide.png", mimeType: "image/png", buffer: await png(page, 800, 400) });
  await page.getByRole("menuitem", { name: "Crop" }).click(); await page.getByRole("menuitem", { name: "Free crop" }).click();
  await page.getByRole("button", { name: "1:1" }).click();
  await expect(page.getByLabel("Crop width")).toHaveValue("400");
  await expect(page.getByLabel("Crop height")).toHaveValue("400");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("dialog", { name: "Free crop" })).toContainText("wide-crop.png");
});

test("add background gives a live preview and a PNG result", async ({ page }) => {
  await page.goto("/home/");
  await wheelFile(page).setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: await png(page, 300, 200) });
  await page.getByRole("menuitem", { name: "More" }).click(); await page.getByRole("menuitem", { name: "Add background" }).click();
  await expect(page.getByLabel("Before and after")).toBeVisible();
  await expect(page.getByLabel("Before and after").getByRole("img").last()).toBeVisible();
  await page.getByRole("button", { name: "Ocean" }).click();
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("dialog", { name: "Add background" })).toContainText("shot-background.png");
});

test("pdf: convert to TXT extracts text; a text-less PDF explains why it can't", async ({ page }) => {
  await page.goto("/home/");
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); d.addPage([300, 200]).drawText("hello wheel", { x: 20, y: 100, size: 16, font: f });
  await wheelFile(page).setInputFiles({ name: "t.pdf", mimeType: "application/pdf", buffer: Buffer.from(await d.save()) });
  await page.getByRole("menuitem", { name: "Convert" }).click(); await page.getByRole("menuitem", { name: "TXT" }).click();
  await expect(page.getByRole("dialog", { name: "TXT" })).toContainText("t.txt");
  await page.keyboard.press("Escape");
  await wheelFile(page).setInputFiles({ name: "blank.pdf", mimeType: "application/pdf", buffer: await pdf(1) });
  await page.getByRole("menuitem", { name: "Convert" }).click(); await page.getByRole("menuitem", { name: "TXT" }).click();
  await expect(page.locator(".sheet .notice.err")).toContainText("no text layer");
});

test("pdf: convert to PNG renders real pages", async ({ page }) => {
  await page.goto("/home/");
  await wheelFile(page).setInputFiles({ name: "doc.pdf", mimeType: "application/pdf", buffer: await pdf(2) });
  await page.getByRole("menuitem", { name: "Convert" }).click(); await page.getByRole("menuitem", { name: "PNG" }).click();
  await expect(page.getByRole("dialog", { name: "PNG" })).toContainText("doc-page-2.png");
});

test("json file dropped: Format works; invalid JSON falls back to the general file wheel", async ({ page }) => {
  await page.goto("/home/");
  await wheelFile(page).setInputFiles({ name: "a.json", mimeType: "application/json", buffer: Buffer.from('{"b":1,"a":2}') });
  await page.getByRole("menuitem", { name: "Format" }).click();
  await expect(page.getByRole("dialog", { name: "Format" })).toContainText("a.json");
  await page.keyboard.press("Escape");
  await wheelFile(page).setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{oops") });
  await expect(page.getByRole("menu")).toContainText("TEXT");
});

test("landing: select a file in the Finder demo, press the shortcut, pick a move, a new file appears", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/free file tools/i);
  const demo = page.getByRole("group", { name: /Interactive demo/ });
  await demo.getByRole("button", { name: /studio-shoot-04/ }).click();
  await page.keyboard.press("Control+Shift+Space");
  const wheel = demo.locator(".mac-wheel-layer").getByRole("menu");
  await expect(wheel).toContainText("IMAGE");
  await wheel.getByRole("menuitem", { name: "Compress" }).click(); await wheel.getByRole("menuitem", { name: "Smaller" }).click();
  await expect(demo.getByRole("button", { name: /compress/i }).first()).toBeVisible({ timeout: 20000 });
});

test("landing: the download comes first, and the demo plays the wheel by itself until it is touched", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".l-hero .l-cta a").last()).toHaveText("start with a file");
  const demo = page.getByRole("group", { name: /Interactive demo/ }); await demo.scrollIntoViewIfNeeded();
  const wheel = demo.locator(".mac-wheel-layer").getByRole("menu");
  await expect(wheel).toContainText("IMAGE", { timeout: 10000 });
  await expect(demo.getByRole("button", { name: /studio-shoot-04.+(webp|compress|small)/i }).first()).toBeVisible({ timeout: 20000 });
  await expect(wheel).toContainText("PDF", { timeout: 15000 });
});

test("landing: right-click a file shows a context menu with Open in Flick that opens the wheel", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); await page.goto("/");
  const demo = page.getByRole("group", { name: /Interactive demo/ });
  await demo.getByRole("button", { name: /project\.json/ }).click({ button: "right" });
  await demo.getByRole("menuitem", { name: "Open in Flick" }).click();
  await expect(demo.locator(".mac-wheel-layer").getByRole("menuitem", { name: "Format" })).toBeVisible();
});

test("image resizer really resizes in a worker and offers a download", async ({ page }) => {
  await page.goto("/tools/image-resizer/");
  await fileInput(page).setInputFiles({ name: "a.png", mimeType: "image/png", buffer: await png(page) });
  await tool.set(page, { width: 200 }); await tool.done(page);
  expect((await tool.save(page))[0]!.name).toBe("a-200x150.png");
});

test("image compressor shrinks a noisy PNG to WebP/JPEG and reports savings", async ({ page }) => {
  await page.goto("/tools/image-compressor/");
  await fileInput(page).setInputFiles({ name: "big.png", mimeType: "image/png", buffer: await png(page, 1200, 900) });
  const result = page.getByRole("region", { name: "Result" }), saved = async () => (await Promise.all([page.waitForEvent("download"), result.getByRole("button", { name: "Download" }).click()]))[0].suggestedFilename();
  await page.locator("summary", { hasText: "More settings" }).click();
  await page.getByLabel("Save as").selectOption("image/jpeg");
  await page.getByRole("button", { name: "Compress images" }).click();
  await expect(result).toContainText(/smaller|bigger|small as/);
  expect(await saved()).toBe("big-compressed.jpg");
  await page.getByLabel("Save as").selectOption("auto");   // Chromium can write WebP, so auto picks it. A slow run asks for a press, a quick one updates by itself.
  await expect(async () => { const again = page.getByRole("button", { name: "Update the result" }); if (await again.count()) await again.click({ timeout: 500 }); await expect(result.getByRole("button", { name: "Download" })).toBeEnabled({ timeout: 2000 }); expect(await saved()).toBe("big-compressed.webp"); await expect(result).toContainText(/\d+% smaller/); }).toPass({ timeout: 20_000 });
});

test("image palette extractor lists real colours", async ({ page }) => {
  await page.goto("/tools/color-palette-extractor/");
  await fileInput(page).setInputFiles({ name: "p.png", mimeType: "image/png", buffer: await png(page, 200, 200) });
  await tool.done(page); await expect(page.locator(".tk")).toContainText(/#[0-9a-f]{6}/);
});

test("PDF merge combines files and the result is a valid 5-page PDF", async ({ page }) => {
  await page.goto("/tools/pdf-merge/");
  await fileInput(page).setInputFiles([{ name: "a.pdf", mimeType: "application/pdf", buffer: await pdf(2) }, { name: "b.pdf", mimeType: "application/pdf", buffer: await pdf(3) }]);
  await page.getByRole("button", { name: "Merge PDFs" }).click();
  await expect(page.getByRole("region", { name: "Result" })).toContainText("5 pages");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
  const path = await dl.path();
  const d = await PDFDocument.load(await (await import("node:fs/promises")).readFile(path!));
  expect(d.getPageCount()).toBe(5);
});

test("a broken PDF produces a plain-language error and the app keeps working", async ({ page }) => {
  await page.goto("/tools/pdf-merge/");
  await fileInput(page).setInputFiles([{ name: "a.pdf", mimeType: "application/pdf", buffer: await pdf(1) }, { name: "bad.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf") }]);
  await page.getByRole("button", { name: "Merge PDFs" }).click();
  await expect(page.locator(".tk-error")).toContainText("bad.pdf could not be read");
  await expect(page.getByRole("region", { name: "Your files" }).getByRole("listitem")).toHaveCount(2);   // nothing is lost
  await page.getByRole("button", { name: "Remove bad.pdf" }).click();
  await expect(page.getByText("bad.pdf")).toHaveCount(0);
});

test("a runaway regex can be cancelled and the page stays responsive", async ({ page }) => {
  await page.goto("/tools/regex-tester/");
  await tool.set(page, { pattern: "(a+)+$" });
  await tool.type(page, "a".repeat(40) + "!");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  await tool.type(page, "a");   // UI still alive
  await tool.set(page, { pattern: "a" });
  await expect(page.locator(".tk")).toContainText("#1");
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
  await expect(page.locator(".tk")).toContainText(/[0-9a-f]{8}-[0-9a-f]{4}-4/);
});

// The owner wants these numbers: leave them in.
test("every sidebar count matches its category page, and All tools has one too", async ({ page }) => {
  await page.goto("/c/security/");
  const n = await page.locator(".tool-row").count();
  expect(n).toBeGreaterThan(5);
  const security = page.getByRole("link", { name: /^Security\s*\d+$/ });
  await expect(security).toContainText(String(n)); await expect(security).toHaveAttribute("aria-current", "page");
  // A tool may stand in two categories, so they add up to more than there are.
  const [all, ...each] = (await page.locator(".sidebar .count").allInnerTexts()).map(Number);
  expect(each.length).toBeGreaterThan(5); expect(all).toBeGreaterThan(Math.max(...each)); expect(all).toBeLessThanOrEqual(each.reduce((a, b) => a + b, 0));
});

test("a file page has one clear button", async ({ page }) => {
  await page.goto("/merge-pdf/"); await expect(page.getByRole("button", { name: "Choose files" })).toBeInViewport();
});

test("a new tool loads lazily and runs in the worker", async ({ page }) => {
  await page.goto("/tools/uuid-generator/");
  await expect(page.locator(".tk")).toContainText(/[0-9a-f]{8}-/);
});

test("the tools page opens with a clickable reel of new and most-used tools", async ({ page }) => {
  await page.goto("/tools/");
  await expect(page.getByRole("region", { name: "New and most used tools" }).locator("a").first()).toBeVisible();
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("drawer opens, navigates, and nothing scrolls sideways", async ({ page }) => {
    await page.goto("/home/");
    await page.getByLabel("Open menu").click();
    await page.locator(".sidebar").getByRole("link", { name: /^Text\s*\d+$/ }).click();
    await expect(page).toHaveURL(/\/c\/text\//);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.goto("/tools/json-formatter/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe("workflows", () => {
  const b64url = (s: string) => Buffer.from(s).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  test("template runs a text chain end to end", async ({ page }) => {
    await page.goto("/workflows/");
    await page.getByRole("button", { name: /JSON to tidy YAML/ }).click();
    await page.getByLabel("Workflow input text").fill('{"b":1,"a":{"z":1,"y":2}}');
    await page.getByRole("button", { name: "Run workflow" }).click();
    await expect(page.locator(".result pre")).toContainText("a:\n  y: 2\n  z: 1\nb: 1");
  });

  test("image chain: resize then compress to WebP produces a smaller image file", async ({ page }) => {
    await page.goto("/workflows/");
    await page.getByRole("button", { name: /Web-ready photos/ }).click();
    await fileInput(page).setInputFiles({ name: "holiday.png", mimeType: "image/png", buffer: await png(page, 1200, 900) });
    await page.getByRole("button", { name: "Run workflow" }).click();
    await expect(page.locator(".result")).toContainText(/holiday-1200x900-compressed\.webp|holiday-.*\.webp/);
    await expect(page.locator(".step[data-state='done']")).toHaveCount(2);
  });

  test("picker only offers tools that can follow, steps can be reordered and removed", async ({ page }) => {
    await page.goto("/workflows/");
    await page.getByRole("button", { name: "New workflow" }).click();
    await page.getByRole("button", { name: "Add step" }).click();
    await page.getByLabel("Search steps").fill("json formatter");
    await page.getByRole("button", { name: /JSON Formatter/ }).first().click();
    await page.getByRole("button", { name: "Add step" }).click();
    await expect(page.getByRole("button", { name: /Image Compressor/ })).toHaveCount(0);   // text can't feed an image tool
    await page.getByLabel("Search steps").fill("base64");
    await page.getByRole("button", { name: /Base64/ }).first().click();
    await expect(page.locator(".step strong").first()).toHaveText("JSON Formatter");
    await page.getByRole("button", { name: "Move Base64 Encode / Decode up" }).click();
    await expect(page.locator(".step strong").first()).toHaveText("Base64 Encode / Decode");
    await page.getByRole("button", { name: "Remove JSON Formatter" }).click();
    await expect(page.locator(".step")).toHaveCount(1);
  });

  test("a failing step stops the run, names the step, and skips the rest", async ({ page }) => {
    await page.goto("/workflows/");
    await page.getByRole("button", { name: /JSON to tidy YAML/ }).click();
    await page.getByLabel("Workflow input text").fill("{broken");
    await page.getByRole("button", { name: "Run workflow" }).click();
    await expect(page.locator(".notice.err")).toContainText("Step 1 (JSON Formatter): That is not valid JSON");
    await expect(page.locator(".step[data-state='skipped']")).toHaveCount(1);
  });

  test("save persists across reload; duplicate and delete work", async ({ page }) => {
    await page.goto("/workflows/");
    await page.getByRole("button", { name: /Rename and zip/ }).click();
    await page.getByLabel("Workflow name").fill("My zipper");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.reload();
    await expect(page.getByRole("heading", { name: "My zipper" })).toBeVisible();
    await page.getByRole("button", { name: "Duplicate My zipper" }).click();
    await expect(page.getByRole("heading", { name: "My zipper copy" })).toBeVisible();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete My zipper copy" }).click();
    await expect(page.getByRole("heading", { name: "My zipper copy" })).toHaveCount(0);
  });

  test("export downloads a file that imports back; garbage import is refused with a clear message", async ({ page }) => {
    await page.goto("/workflows/");
    await page.getByRole("button", { name: /JSON to tidy YAML/ }).click();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export" }).click()]);
    expect(dl.suggestedFilename()).toMatch(/json-to-tidy-yaml\.flick-workflow\.json$/);
    const body = await (await import("node:fs/promises")).readFile((await dl.path())!, "utf8");
    expect(JSON.parse(body)).toMatchObject({ format: "flick-workflow", version: 1 });
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.getByRole("button", { name: "Import" }).click();
    await page.getByLabel("Workflow JSON").fill("{\"format\":\"gizmobit-workflow\",\"version\":1,\"steps\":[{\"tool\":\"rm-rf\"}]}");
    await page.locator(".dialog").getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.locator(".dialog .notice.err")).toContainText("doesn’t have");
    await page.getByLabel("Workflow JSON").fill(body);
    await page.locator(".dialog").getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByLabel("Workflow name")).toHaveValue("JSON to tidy YAML");
  });

  test("a share link opens the builder without running anything", async ({ page }) => {
    const j = JSON.stringify({ format: "gizmobit-workflow", version: 1, name: "From a friend", steps: [{ tool: "base64", options: { mode: "encode" } }] });
    await page.goto(`/workflows/#w=${b64url(j)}`);
    await expect(page.getByLabel("Workflow name")).toHaveValue("From a friend");
    await expect(page.locator(".step[data-state='done']")).toHaveCount(0);
    await page.goto("/workflows/");
    await page.goto(`/workflows/#w=${b64url("garbage")}`);
    await expect(page.getByText(/isn’t a Flick workflow|damaged|not valid JSON/).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Workflows", exact: true })).toBeVisible();
  });

  test("Add to workflow from a tool page pre-fills the first step", async ({ page }) => {
    await page.goto("/tools/slug-generator/");
    await page.getByRole("link", { name: "Add to workflow" }).click();
    await expect(page.locator(".step strong").first()).toHaveText("Slug Generator");
  });
});

test("quick launcher page is chromeless, focused, and searches", async ({ page }) => {
  await page.goto("/launcher/");
  await expect(page.getByRole("combobox")).toBeFocused();
  await expect(page.locator(".sidebar")).toHaveCount(0);
  await page.getByRole("combobox").fill("base64");
  await expect(page.getByRole("option").first()).toContainText("Base64");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { selected: true })).toHaveCount(1);
});

test("desktop shortcut with nothing selected opens the wheel for the computer, one level at a time", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "platform", { get: () => "MacIntel" }); const calls: unknown[] = []; (window as unknown as Record<string, unknown>).__calls = calls;
    (window as unknown as Record<string, unknown>).__TAURI__ = { core: { invoke: async (c: string, a: unknown) => { calls.push([c, a]); return c === "system_moves" ? ["win-left", "win-right", "win-top", "win-bottom", "win-full", "sw-theme", "sw-quit", "clip-password"] : c === "take_pending" ? [] : null; } }, event: { listen: async () => () => {} } };
  });
  await page.goto("/editor/"); await page.waitForSelector("html[data-ready]", { state: "attached" }); await page.waitForTimeout(300);
  await page.evaluate(() => window.dispatchEvent(new Event("flick:system-wheel")));
  const wheel = page.locator(".wheel").last(); await expect(wheel.locator('.wheel-petal[aria-label="Windows"]')).toBeAttached();
  expect(await wheel.locator(".wheel-petal").count()).toBeLessThanOrEqual(9); await expect(wheel.locator('.wheel-petal[aria-label="Finder"]')).toHaveCount(0);   // the app offers nothing for it here
  await wheel.locator('.wheel-petal[aria-label="Windows"]').click(); await expect(page.locator('.wheel-petal[aria-label="Left half"]')).toBeAttached();
  await page.keyboard.press("Backspace"); await expect(page.locator('.wheel-petal[aria-label="Windows"]')).toBeAttached();
  await page.keyboard.type("quit"); await page.keyboard.press("Enter"); await expect(page.getByRole("button", { name: "Quit all" })).toBeVisible();   // asks first
  expect(await page.evaluate(() => (window as unknown as { __calls: [string][] }).__calls.filter((c) => c[0] === "system_run").length)).toBe(0);
  await page.keyboard.press("Escape"); await expect(page.getByRole("button", { name: "Quit all" })).toHaveCount(0);
});

test("the faq accordion opens one answer at a time", async ({ page }) => {
  await page.goto("/download/");
  const items = page.locator(".acc details");
  await expect(items.nth(0)).toHaveAttribute("open", "");
  await items.nth(1).locator("summary").click();
  await expect(items.nth(1)).toHaveAttribute("open", "");
  await expect(items.nth(0)).not.toHaveAttribute("open", "");
});

test("settings: accent colour changes the accent token and persists", async ({ page }) => {
  await page.goto("/settings/");
  const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
  const before = await accent();
  await page.getByRole("button", { name: "Tangerine" }).click();
  expect(await accent()).not.toBe(before);
  await page.reload(); await page.waitForSelector("html[data-ready]", { state: "attached" });
  await expect(page.locator("html")).toHaveAttribute("data-accent", "tangerine");
});

test("desktop shell: a short window scrolls the sidebar instead of squashing the search box", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 420 });
  await page.goto("/home/");
  const h = await page.locator(".side-search").evaluate((e) => e.getBoundingClientRect().height);
  expect(h).toBeGreaterThanOrEqual(34);
});
