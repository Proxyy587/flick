import { expect, test as base, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import * as tool from "./tool";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});
const run = (page: Page) => tool.done(page);
const save = async (page: Page, index = 0) => (await tool.save(page))[index]!;
const example = async (page: Page, id: string) => { await page.goto(`/tools/${id}/`); await tool.example(page); /* tools that open with an answer have no example button */ await run(page); };

test("Offer Letter makes a one-page PDF from the example", async ({ page }) => {
  await example(page, "offer-letter-generator");
  await expect(page.getByText(/Offer letter ready/)).toBeVisible();
  const f = await save(page); expect(f.name).toBe("offer-letter-asha-verma.pdf"); expect((await PDFDocument.load(f.bytes)).getPageCount()).toBe(1);
});
test("Experience Letter works out the service length", async ({ page }) => {
  await example(page, "experience-letter-generator");
  await expect(page.getByText(/4 years and 9 months/)).toBeVisible();
  expect((await save(page)).name).toBe("experience-letter-asha-verma.pdf");
});
test("Business Card Maker gives an A4 sheet of ten", async ({ page }) => {
  await page.goto("/tools/business-card-maker/"); await run(page);   // it opens with sample details
  await expect(page.getByText(/Ten cards on one A4 page/)).toBeVisible();
  const d = await PDFDocument.load((await save(page)).bytes); expect(Math.round(d.getPage(0).getWidth())).toBe(595);
});
test("File Splitter cuts a file into parts the joiner rebuilds", async ({ page }) => {
  await page.goto("/tools/file-splitter/");
  const data = Buffer.alloc(1000, 7);
  await page.locator('input[type="file"]').last().setInputFiles([{ name: "big.bin", mimeType: "application/octet-stream", buffer: data }]);
  await tool.set(page, { unit: "kb", size: 0.4 });
  await run(page);
  await expect(page.getByText(/cut into 3 parts/)).toBeVisible();
  const parts = await tool.save(page);
  expect(parts.map((p) => p.name)).toEqual(["big.bin.001", "big.bin.002", "big.bin.003"]);
  await page.goto("/tools/file-joiner/");
  await page.locator('input[type="file"]').last().setInputFiles(parts.reverse().map((p) => ({ name: p.name, mimeType: "application/octet-stream", buffer: Buffer.from(p.bytes) })));
  await run(page);
  const j = await save(page); expect(j.name).toBe("big.bin"); expect(j.bytes.length).toBe(1000);
});
for (const [id, needle] of [["svg-to-jsx", /strokeLinecap/], ["env-file-formatter", /Repeated: DB_URL/], ["csp-builder", /Content-Security-Policy: default-src 'self'/], ["text-summarizer", /Key words: .*solar/]] as const) {
  test(`${id} runs its example`, async ({ page }) => { await example(page, id); await expect(page.getByText(needle).first()).toBeVisible(); });
}
test("Late Payment Interest works out simple interest over 89 days", async ({ page }) => {
  await page.goto("/tools/late-payment-interest-calculator/");
  await tool.set(page, { amount: 100000, due: "2026-01-31", asOf: "2026-04-30", rate: 18 });
  await expect(tool.result(page)).toContainText(/Interest\s*₹4,389\.04/);
});
