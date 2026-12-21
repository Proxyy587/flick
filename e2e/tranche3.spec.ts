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
const addFiles = (page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) => page.locator('input[type="file"]').last().setInputFiles(files);
async function save(page: Page, index = 0) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save" }).nth(index).click()]);
  return { name: dl.suggestedFilename(), bytes: new Uint8Array(readFileSync((await dl.path())!)) };
}
const run = (page: Page) => page.getByRole("button", { name: /^Run$/ }).click();
/** A busy picture drawn in the page, as PNG or JPEG bytes. `scene` picks a different composition. */
async function picture(page: Page, w: number, h: number, type: "image/png" | "image/jpeg", scene = 0, quality = 0.92, noise = false): Promise<Buffer> {
  const bytes = await page.evaluate(async ([w, h, type, scene, quality, noise]) => {
    const c = document.createElement("canvas"); c.width = w as number; c.height = h as number; const g = c.getContext("2d")!;
    const W = c.width, H = c.height;
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, scene === 0 ? "#1d4ed8" : "#f59e0b"); bg.addColorStop(1, scene === 0 ? "#f1f5f9" : "#064e3b"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = scene === 0 ? "#facc15" : "#e11d48"; g.beginPath(); g.arc(W * (scene === 0 ? 0.3 : 0.75), H * (scene === 0 ? 0.35 : 0.7), H * 0.22, 0, 7); g.fill();
    g.fillStyle = scene === 0 ? "#0f172a" : "#e0f2fe"; g.fillRect(W * (scene === 0 ? 0.55 : 0.1), H * (scene === 0 ? 0.6 : 0.15), W * 0.35, H * 0.25);
    if (noise) { const d = g.getImageData(0, 0, W, H); let s = 11; for (let i = 0; i < d.data.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; const n = (s >> 16) % 90; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } g.putImageData(d, 0, 0); }
    const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), type as string, quality as number));
    return [...new Uint8Array(await blob.arrayBuffer())];
  }, [w, h, type, scene, quality, noise] as const);
  return Buffer.from(bytes);
}
const pngSize = (b: Uint8Array) => ({ w: new DataView(b.buffer, b.byteOffset).getUint32(16), h: new DataView(b.buffer, b.byteOffset).getUint32(20) });

test("Compress PDF to Size shrinks pictures only as far as the limit needs", async ({ page }) => {
  await page.goto("/tools/pdf-compress-to-size/");
  const jpg = await picture(page, 2400, 1800, "image/jpeg", 0, 0.95, true);
  const d = await PDFDocument.create(), p = d.addPage([600, 450]); p.drawImage(await d.embedJpg(jpg), { x: 0, y: 0, width: 600, height: 450 });
  const source = Buffer.from(await d.save());
  expect(source.length).toBeGreaterThan(1_000_000);
  await addFiles(page, [{ name: "scan.pdf", mimeType: "application/pdf", buffer: source }]);
  await page.getByLabel("Largest size").fill("300");
  await run(page);
  await expect(page.getByText(/Done: /)).toBeVisible({ timeout: 60_000 });
  const out = await save(page);
  expect(out.name).toBe("scan-compressed.pdf");
  expect(out.bytes.length).toBeLessThanOrEqual(300_000);
  expect(out.bytes.length).toBeGreaterThan(20_000);                       // not squashed further than needed
  expect((await PDFDocument.load(out.bytes)).getPageCount()).toBe(1);
});

test("Compress PDF to Size says so when the limit cannot be reached", async ({ page }) => {
  await page.goto("/tools/pdf-compress-to-size/");
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < 40; i++) d.addPage([300, 400]).drawText(`Page ${i + 1} with some words on it`, { x: 20, y: 300, size: 14, font: f });
  const src = Buffer.from(await d.save({ useObjectStreams: false }));
  await addFiles(page, [{ name: "text.pdf", mimeType: "application/pdf", buffer: src }]);
  await page.getByLabel("Largest size").fill("1");
  await run(page);
  await expect(page.getByText(/Could not reach/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/no pictures to shrink/)).toBeVisible();
});

test("Auto-Redact PII burns the values into black boxes and leaves no text behind", async ({ page }) => {
  await page.goto("/tools/pdf-auto-redact-pii/");
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), p = d.addPage([420, 300]);
  p.drawText("Invoice for Ada", { x: 30, y: 250, size: 14, font: f });
  p.drawText("Card 4111 1111 1111 1111", { x: 30, y: 220, size: 14, font: f });
  p.drawText("Mail ada@example.com", { x: 30, y: 190, size: 14, font: f });
  const second = d.addPage([420, 300]); second.drawText("Nothing private here", { x: 30, y: 250, size: 14, font: f });
  await addFiles(page, [{ name: "bill.pdf", mimeType: "application/pdf", buffer: Buffer.from(await d.save({ useObjectStreams: false })) }]);
  await run(page);
  await expect(page.getByText(/Blacked out 2 items on 1 page/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("••••••••••••1111")).toBeVisible();
  const out = await save(page), text = Buffer.from(out.bytes).toString("latin1");
  expect((await PDFDocument.load(out.bytes)).getPageCount()).toBe(2);
  expect(text).not.toContain("4111");
  expect(text).not.toContain("example.com");
  expect(text).toContain("/Subtype /Image");                              // the redacted page is a picture
  expect(text).toContain("Nothing private here");                         // the clean page was copied untouched
});

test("Find Duplicate Images groups a resized, recompressed copy with its original", async ({ page }) => {
  await page.goto("/tools/find-duplicate-images/");
  const original = await picture(page, 1200, 800, "image/png", 0), copy = await picture(page, 600, 400, "image/jpeg", 0, 0.5), other = await picture(page, 1200, 800, "image/png", 1);
  await addFiles(page, [{ name: "holiday.png", mimeType: "image/png", buffer: original }, { name: "holiday-small.jpg", mimeType: "image/jpeg", buffer: copy }, { name: "different.png", mimeType: "image/png", buffer: other }]);
  await run(page);
  await expect(page.getByText(/1 group of the same picture in 3 pictures/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/keep\s+holiday\.png/)).toBeVisible();
  await expect(page.getByText(/same\s+holiday-small\.jpg/)).toBeVisible();
  await expect(page.getByText(/different\.png/)).toHaveCount(0);
});

test("Crop to Story cuts a 9:16 box from a landscape picture and keeps the PNG format", async ({ page }) => {
  await page.goto("/tools/crop-to-story/");
  await addFiles(page, [{ name: "wide.png", mimeType: "image/png", buffer: await picture(page, 800, 600, "image/png", 0) }]);
  await run(page);
  const out = await save(page);
  expect(out.name).toBe("wide-story.png");
  const { w, h } = pngSize(out.bytes);
  expect(h).toBe(600); expect(w).toBe(338); expect(Math.abs(w / h - 9 / 16)).toBeLessThan(0.002);
});
