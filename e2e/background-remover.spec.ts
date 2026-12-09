import { expect, test as base, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});

/** A bright ball on a dark, noisy floor: an easy subject for the model, drawn here so the test needs no asset. */
async function ball(page: Page): Promise<Buffer> {
  const bytes = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 640; c.height = 480; const g = c.getContext("2d")!;
    g.fillStyle = "#2b2f2a"; g.fillRect(0, 0, 640, 480);
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${40 + (i * 7) % 40},${50 + (i * 13) % 30},${40},0.5)`; g.fillRect((i * 97) % 640, (i * 53) % 480, 6, 6); }
    const r = g.createRadialGradient(300, 220, 10, 320, 250, 150); r.addColorStop(0, "#fff2c4"); r.addColorStop(1, "#e8590c"); g.fillStyle = r; g.beginPath(); g.arc(320, 250, 150, 0, 7); g.fill();
    return [...new Uint8Array(await (await new Promise<Blob>((res) => c.toBlob((b) => res(b!), "image/png"))).arrayBuffer())];
  });
  return Buffer.from(bytes);
}
const alphaAt = (page: Page, fx: number, fy: number) => page.evaluate(async ([x, y]) => {
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));   // let the preview repaint first
  const c = document.querySelector("canvas.bgr-canvas") as HTMLCanvasElement, d = c.getContext("2d")!.getImageData(Math.round(c.width * x!), Math.round(c.height * y!), 1, 1).data; return d[3]!;
}, [fx, fy]);

test("removes a background, lets you erase and undo, and saves a transparent PNG", async ({ page }) => {
  await page.goto("/remove-background/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "ball.png", mimeType: "image/png", buffer: await ball(page) });
  await page.waitForSelector(".ocr-thumb-n i[data-state=done]", { timeout: 120_000 });
  expect(await alphaAt(page, 0.04, 0.04)).toBe(0);                    // the floor is gone
  expect(await alphaAt(page, 0.5, 0.52)).toBeGreaterThan(200);        // the ball stays
  // erase the middle of the ball with the brush
  await page.keyboard.press("e");
  const box = (await page.locator("canvas.bgr-canvas").boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.52); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.52, box.y + box.height * 0.54, { steps: 5 }); await page.mouse.up();
  expect(await alphaAt(page, 0.5, 0.52)).toBeLessThan(60);
  await page.keyboard.press("Control+z");
  expect(await alphaAt(page, 0.5, 0.52)).toBeGreaterThan(200);        // undo brings it back
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
  const png = readFileSync(await dl.path()!); expect(dl.suggestedFilename()).toBe("ball-no-bg.png"); expect(png.subarray(1, 4).toString()).toBe("PNG");
});

test("a gradient background fills the area the subject left, and a bad file is refused plainly", async ({ page }) => {
  await page.goto("/tools/background-remover/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "x.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await expect(page.locator(".notice.err")).toContainText("not a picture");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "ball.png", mimeType: "image/png", buffer: await ball(page) });
  await page.waitForSelector(".ocr-thumb-n i[data-state=done]", { timeout: 120_000 });
  await page.getByRole("tab", { name: "Gradient" }).click();
  expect(await alphaAt(page, 0.04, 0.04)).toBe(255);
});

test("the editor has no serious accessibility violations", async ({ page }) => {
  const AxeBuilder = (await import("@axe-core/playwright")).default;
  await page.goto("/tools/background-remover/");
  const bad = async () => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.filter((v) => ["serious", "critical"].includes(v.impact ?? "")).map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 100)}`);
  expect(await bad()).toEqual([]);
  await page.locator('input[type="file"]').first().setInputFiles({ name: "ball.png", mimeType: "image/png", buffer: await ball(page) });
  await page.waitForSelector(".ocr-thumb-n i[data-state=done]", { timeout: 120_000 });
  expect(await bad()).toEqual([]);
});
