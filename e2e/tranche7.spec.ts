import { expect, test as base, type Page } from "@playwright/test";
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

const csv = (s: string, name: string) => ({ name, mimeType: "text/csv", buffer: Buffer.from(s) });

test("Photo Collage Maker builds one PNG from several pictures", async ({ page }) => {
  await page.goto("/tools/photo-collage-maker/");
  await addFiles(page, await Promise.all([1, 2, 3, 4, 5].map(async (i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: await png(page, 300 + i * 40, 200 + i * 20) }))));
  await run(page);
  await expect(page.getByText(/5 pictures in a 3-column grid, 2000 × /)).toBeVisible({ timeout: 30000 });
  const out = await save(page);
  expect(out.name).toBe("collage.png");
  const s = pngSize(out.bytes); expect(s.w).toBe(2000); expect(s.h).toBeGreaterThan(1000);
});
test("Link-in-Bio makes a script-free page, with the picture embedded", async ({ page }) => {
  await page.goto("/tools/link-in-bio-page-generator/");
  await addFiles(page, [{ name: "me.png", mimeType: "image/png", buffer: await png(page, 400, 300) }]);
  await run(page);
  await expect(page.getByText(/page with 4 links/)).toBeVisible({ timeout: 30000 });
  const html = new TextDecoder().decode((await save(page)).bytes);
  expect(html).toContain("data:image/jpeg;base64,"); expect(html).not.toMatch(/<script/i); expect(html).toContain("Asha Verma");
});
test("Compare Two CSVs lists what was added, removed and changed", async ({ page }) => {
  await page.goto("/tools/csv-compare/");
  await page.getByLabel(/Column that identifies a row/).fill("id");
  await addFiles(page, [csv("id,name,qty\n1,Ann,5\n2,Bob,6\n3,Cy,7", "old.csv"), csv("id,name,qty\n1,Ann,9\n3,Cy,7\n4,Di,1", "new.csv")]);
  await run(page);
  await expect(page.getByText("1 added, 1 removed, 1 changed, 1 unchanged.")).toBeVisible({ timeout: 30000 });
  const out = new TextDecoder().decode((await save(page)).bytes);
  expect(out).toContain("changed,qty: 5 → 9"); expect(out).toContain("removed");
});
test("Unpivot, Transpose and Readability run on pasted text", async ({ page }) => {
  await page.goto("/tools/csv-unpivot/");
  await page.getByLabel(/Columns to keep/).fill("Name");
  await page.locator("textarea").first().fill("Name,Jan,Feb\nN,1,2");
  await run(page);
  await expect(page.getByText("N,Feb,2").first()).toBeVisible({ timeout: 20000 });
  await page.goto("/tools/csv-transpose/");
  await page.locator("textarea").first().fill("a,b,c\n1,2,3");
  await run(page);
  await expect(page.getByText("b,2").first()).toBeVisible({ timeout: 20000 });
  await page.goto("/tools/readability-score/");
  await page.locator("textarea").first().fill("The cat sat on the mat. It was a warm day. The dog ran to the park and played with a ball. Then they all went home to eat. The sun was low and the sky was red. We had a good day and we were glad.");
  await run(page);
  await expect(page.getByText(/Flesch reading ease/).first()).toBeVisible({ timeout: 20000 });
});
