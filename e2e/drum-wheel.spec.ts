import { expect, test as base, type Page } from "@playwright/test";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});

test("Most used sits above New, as a rotating drum with one open row", async ({ page }) => {
  await page.goto("/tools/");
  const most = page.getByRole("region", { name: "Most used tools" }), fresh = page.getByRole("region", { name: "New tools" });
  const [a, b] = [await most.boundingBox(), await fresh.boundingBox()];
  expect(a!.y).toBeLessThan(b!.y);
  const drum = page.locator(".drum[data-ready]");
  await expect(drum).toBeVisible();
  await expect(drum.locator(".drum-item[data-front]")).toHaveCount(1);
  const first = await drum.locator(".drum-item[data-front] b").innerText();
  await page.getByRole("button", { name: "Next tool" }).click();
  await expect(drum.locator(".drum-item[data-front] b")).not.toHaveText(first);
  await page.getByRole("button", { name: "Previous tool" }).click();
  await expect(drum.locator(".drum-item[data-front] b")).toHaveText(first);
});
test("Clicking a side row turns the drum; clicking the open row opens the tool", async ({ page }) => {
  await page.goto("/tools/");
  const drum = page.locator(".drum[data-ready]"), items = drum.locator(".drum-item");
  const before = await drum.locator(".drum-item[data-front] b").innerText();
  const next = items.nth(((await items.evaluateAll((els) => els.findIndex((e) => e.hasAttribute("data-front")))) + 1) % 12);
  await next.evaluate((e) => (e as HTMLElement).click());
  await expect(drum.locator(".drum-item[data-front] b")).not.toHaveText(before);
  expect(new URL(page.url()).pathname).toBe("/tools/");
  await drum.locator(".drum-item[data-front]").evaluate((e) => (e as HTMLElement).click());
  await expect(page).toHaveURL(/\/tools\/[a-z0-9-]+\/$/);
});
test("The drum is keyboard operable and hides rows that are round the back", async ({ page }) => {
  await page.goto("/tools/");
  const drum = page.locator(".drum[data-ready]");
  await drum.locator(".drum-item[data-front]").focus();
  const before = await drum.locator(".drum-item[data-front] b").innerText();
  await page.keyboard.press("ArrowDown");
  await expect(drum.locator(".drum-item[data-front] b")).not.toHaveText(before);
  expect(await drum.locator(".drum-item[data-off='1']").count()).toBeGreaterThan(4);
});
test("The wheel lights the slice under the pointer all the way round", async ({ page }) => {
  await page.goto("/");
  const wheel = page.locator(".mac-wheel-pos .wheel");
  // On a slow CI runner the demo can finish hydrating after the first click, so click again until the wheel opens.
  await expect(async () => { await page.getByRole("button", { name: "open the wheel" }).click(); await expect(wheel).toBeVisible({ timeout: 2000 }); }).toPass({ timeout: 30000 });
  const names = await wheel.locator(".wheel-petal").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!));
  const bad = await wheel.evaluate(async (w, names) => {
    const r = w.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width * 0.35, step = 360 / names.length, wrong: string[] = [];
    for (let a = 0; a < 360; a += 5) {
      w.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: cx + R * Math.sin((a * Math.PI) / 180), clientY: cy - R * Math.cos((a * Math.PI) / 180), pointerType: "mouse" }));
      await new Promise((res) => setTimeout(res, 30));
      const want = names[Math.floor(((a + step / 2) % 360) / step)], got = w.querySelector(".hub-label")?.textContent;
      if (got !== want) wrong.push(`${a}: ${got} not ${want}`);
    }
    return wrong;
  }, names);
  expect(bad).toEqual([]);
});
test("A saved 'drop' wheel look from an older version falls back to the ring", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("gb:wheel-look:v1", JSON.stringify({ style: "drop", material: "frosted", tone: "dark", accent: "#4f7cff", size: 320 })));
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("gb:wheel-look:v1")!).style)).toBe("ring");
});
