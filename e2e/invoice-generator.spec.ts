import { expect, test as base, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";
import { readFileSync } from "node:fs";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});
const preview = (page: Page) => page.locator("svg.doc-page text").allTextContents().then((t) => t.join("\n"));
const png = (w: number, h: number) => { // a plain red PNG, made by hand so the test needs no asset
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { raw[y * (w * 3 + 1) + 1 + x * 3] = 220; } }
  const crc = (b: Buffer) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
};

test("totals follow the form: rupee grouping, GST on top, balance due and amount in words", async ({ page }) => {
  await page.goto("/tools/invoice-generator/");
  await expect.poll(() => preview(page)).toContain("₹1,29,360.00");
  const t = await preview(page); for (const must of ["INVOICE", "Lakshmi Design Studio", "GSTIN: 29ABCDE1234F1Z5", "GST (18%)", "Balance due", "Rupees One Lakh Twenty Nine Thousand Three Hundred Sixty Only", "Scan to pay (UPI)"]) expect(t, must).toContain(must);
  await page.getByLabel("Amount already paid").fill("0");
  await expect.poll(() => preview(page)).toContain("Rupees One Lakh Seventy Nine Thousand Three Hundred Sixty Only");
  await page.locator("select", { has: page.locator('option[value="exclusive"]') }).selectOption("none");
  await expect.poll(async () => (await preview(page)).includes("GST (18%)")).toBe(false);
  expect(await preview(page)).toContain("₹1,52,000.00");
});

test("a dollar invoice drops the UPI code, the title can be changed, and a logo is placed", async ({ page }) => {
  await page.goto("/invoice-generator/");
  await page.getByLabel("Currency").selectOption("USD");
  await expect.poll(() => preview(page)).toContain("$");
  expect(await preview(page)).not.toContain("Scan to pay"); expect(await preview(page)).toContain("US Dollars");
  await page.getByLabel("Document type").fill("Tax Invoice"); await expect.poll(() => preview(page)).toContain("TAX INVOICE");
  await page.locator('input[type="file"][accept^="image"]').setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png(200, 80) });
  await expect(page.locator("svg.doc-page image")).toHaveCount(1);
});

test("remembers the draft, offers the next number, and keeps the business details", async ({ page }) => {
  await page.goto("/invoice-generator/");
  await page.getByLabel("Number", { exact: true }).fill("INV-0099"); await page.waitForTimeout(700); await page.reload(); await page.waitForSelector("html[data-ready]", { state: "attached" });
  await expect(page.getByLabel("Number", { exact: true })).toHaveValue("INV-0099");
  page.once("dialog", (d) => void d.accept()); await page.getByRole("button", { name: "New invoice" }).click();
  await expect(page.getByLabel("Number", { exact: true })).toHaveValue("INV-0100");
  await expect(page.getByLabel("Business name")).toHaveValue("Lakshmi Design Studio"); await expect(page.getByLabel("Client name")).toHaveValue("");
  await expect(page.getByText("Before you send")).toBeVisible(); await expect(page.getByText("Add who the invoice is for.")).toBeVisible();
});

test("downloads a PDF named after the invoice, and a backup file round-trips", async ({ page }) => {
  await page.goto("/invoice-generator/");
  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
  expect(pdf.suggestedFilename()).toBe("Invoice-INV-2026-014.pdf"); expect(readFileSync(await pdf.path()!).subarray(0, 5).toString()).toBe("%PDF-");
  const [bk] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save backup" }).click()]);
  const json = readFileSync(await bk.path()!, "utf8"); expect(JSON.parse(json).invoice.number).toBe("INV-2026-014");
  await page.getByLabel("Number", { exact: true }).fill("CHANGED");
  await page.locator('input[type="file"][accept^="application/json"]').setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(json) });
  await expect(page.getByLabel("Number", { exact: true })).toHaveValue("INV-2026-014");
});

test("a long invoice runs onto a second page", async ({ page }) => {
  await page.goto("/invoice-generator/");
  for (let i = 0; i < 14; i++) await page.getByRole("button", { name: "+ Add an item" }).click();
  const descs = page.getByLabel("Description", { exact: true }); const n = await descs.count();
  for (let i = 3; i < n; i++) { await descs.nth(i).fill(`Extra line ${i}`); await page.getByLabel(/^Rate/).nth(i).fill("10"); }
  await expect.poll(() => page.locator("svg.doc-page").count()).toBeGreaterThanOrEqual(2);
});

test("the generator has no serious accessibility violations", async ({ page }) => {
  const AxeBuilder = (await import("@axe-core/playwright")).default;
  await page.goto("/tools/invoice-generator/"); await expect(page.locator("svg.doc-page").first()).toBeVisible();
  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.filter((x) => ["serious", "critical"].includes(x.impact ?? ""));
  expect(v.map((x) => `${x.id}: ${x.nodes[0]?.html.slice(0, 120)}`)).toEqual([]);
});
