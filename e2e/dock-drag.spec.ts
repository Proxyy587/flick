import { expect, test, type Page } from "@playwright/test";

/** The drag wheel page, driven the way the desktop app drives it: begin, pointer positions, release. */
async function open(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>, listeners: Record<string, (e: { payload: unknown }) => void> = {}, calls: [string, unknown][] = [];
    w.__calls = calls; w.__emit = (name: string, payload: unknown) => listeners[name]?.({ payload });
    w.__TAURI__ = { core: { invoke: async (cmd: string, args: unknown) => { calls.push([cmd, args]); } }, event: { listen: async (name: string, fn: (e: { payload: unknown }) => void) => { listeners[name] = fn; return () => {}; } } };
  });
  await page.setViewportSize({ width: 500, height: 500 });
  await page.goto("/dock/");
  await page.waitForSelector("html[data-ready]", { state: "attached" });
}
const emit = (page: Page, name: string, payload?: unknown) => page.evaluate(([n, p]) => (window as unknown as { __emit: (n: unknown, p: unknown) => void }).__emit(n, p), [name, payload]);
const sent = (page: Page) => page.evaluate(() => (window as unknown as { __calls: [string, { action?: string }][] }).__calls.filter((c) => c[0] === "open_files").map((c) => c[1]));
async function begin(page: Page, path: string) {
  await emit(page, "dock-begin", [path]);
  await expect(page.locator(".dock-wheel .wheel")).toBeVisible();
}
/** A point at `deg` (0 = up, clockwise) and `frac` of the wheel's width from its centre. */
async function at(page: Page, deg: number, frac: number) {
  const r = (await page.locator(".dock-wheel").boundingBox())!;
  return { x: r.x + r.width / 2 + r.width * frac * Math.sin((deg * Math.PI) / 180), y: r.y + r.height / 2 - r.width * frac * Math.cos((deg * Math.PI) / 180) };
}
async function dropAt(page: Page, p: { x: number; y: number }) { await emit(page, "dock-cursor", p); await emit(page, "dock-release"); }

test("releasing on each move sends that move", async ({ page }) => {
  await open(page);
  const ids = ["open:size", "open:convert", "remove-bg", "open:frame", "annotate", "ocr", "share-safely", "open:more"];   // a group opens the full wheel inside that group
  for (const [i, id] of ids.entries()) {
    await begin(page, "/tmp/photo.png");
    await dropAt(page, await at(page, (i * 360) / ids.length, 0.37));
    await expect.poll(async () => (await sent(page)).at(-1)?.action, { message: `slice ${i}` }).toBe(id);
    await expect(page.locator(".dock-tab")).toBeVisible();
  }
});
test("moving out to a submenu choice and releasing runs that format", async ({ page }) => {
  await open(page);
  for (const label of ["JPG", "PNG", "WebP"]) {
    await begin(page, "/tmp/photo.png");
    const convert = await at(page, 360 / 8, 0.37);
    await emit(page, "dock-cursor", convert);
    const sat = page.locator(`.wheel-sat[aria-label="${label}"]`);
    await expect(sat).toBeVisible();
    await sat.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
    const b = (await sat.boundingBox())!, to = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    for (let t = 0.2; t <= 1; t += 0.2) await emit(page, "dock-cursor", { x: convert.x + (to.x - convert.x) * t, y: convert.y + (to.y - convert.y) * t });
    await emit(page, "dock-release");
    await expect.poll(async () => (await sent(page)).at(-1)?.action).toBe(`to-${label.toLowerCase()}`);
  }
});
test("releasing away from the wheel does nothing; on the centre it opens the file", async ({ page }) => {
  await open(page);
  await begin(page, "/tmp/photo.png");
  await dropAt(page, { x: 2, y: 2 });
  await expect(page.locator(".dock-tab")).toBeVisible();
  expect(await sent(page)).toEqual([]);
  await begin(page, "/tmp/photo.png");
  await dropAt(page, await at(page, 0, 0));
  await expect.poll(async () => (await sent(page)).at(-1)?.action).toBe("wheel");
});
test("a PDF gets PDF moves", async ({ page }) => {
  await open(page);
  await begin(page, "/tmp/report.pdf");
  await expect(page.locator('.wheel-petal[aria-label="Edit pages"]')).toBeAttached();
});

test("several photos keep the image wheel", async ({ page }) => {
  await open(page);
  await emit(page, "dock-begin", ["/tmp/a.jpg", "/tmp/b.png"]);
  await expect(page.getByRole("menuitem", { name: "Compress" })).toBeVisible();
});
test("a tool you added is a move you can drop on", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("gb:wheel-prefs:v1", JSON.stringify({ hidden: [], order: { image: ["tool:exif-remover"] }, added: { image: ["exif-remover"] } })));
  await open(page);
  await begin(page, "/tmp/photo.png");
  await dropAt(page, await at(page, 0, 0.37));
  await expect.poll(async () => (await sent(page)).at(-1)?.action).toBe("tool:exif-remover");
});
