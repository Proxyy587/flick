import { expect, test as base, type Page } from "@playwright/test";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});

test("The carousel mixes new and most-used tools and every pill opens its tool", async ({ page }) => {
  await page.goto("/tools/");
  const reel = page.getByRole("region", { name: "New and most used tools" });
  await expect(reel.getByText("New", { exact: true }).first()).toBeVisible();
  const first = reel.locator("a").first(), href = await first.getAttribute("href");
  expect(href).toMatch(/^\/tools\/[a-z0-9-]+\/$/);
  await first.evaluate((e) => (e as HTMLElement).click());
  await expect(page).toHaveURL(new RegExp(href!.replace(/\//g, "\\/") + "$"));
});
test("The wheel lights the slice under the pointer all the way round", async ({ page }) => {
  await page.goto("/");
  const wheel = page.locator(".mac-wheel-pos .wheel");
  // On a slow CI runner the demo can finish hydrating after the first click, so click again until the wheel opens.
  await expect(async () => { await page.getByRole("button", { name: "open the wheel" }).click(); await expect(wheel).toBeVisible({ timeout: 2000 }); }).toPass({ timeout: 30000 });
  const names = await wheel.locator(".wheel-petal").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!));
  const bad = await wheel.evaluate(async (w, names) => {
    const r = w.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width * 0.35, step = 360 / names.length, wrong: string[] = [];
    for (let a = 2; a < 360; a += 5) {   // never exactly on the line between two slices
      w.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: cx + R * Math.sin((a * Math.PI) / 180), clientY: cy - R * Math.cos((a * Math.PI) / 180), pointerType: "mouse" }));
      const want = names[Math.floor(((a + step / 2) % 360) / step)], label = () => w.querySelector(".hub-label")?.textContent; let got = label();
      for (let i = 0; i < 20 && got !== want; i++) { await new Promise((res) => setTimeout(res, 25)); got = label(); }   // a busy machine paints late
      if (got !== want) wrong.push(`${a}: ${got} not ${want}`);
    }
    return wrong;
  }, names);
  expect(bad).toEqual([]);
});
test("A saved 'drop' wheel look from an older version falls back to the default look", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("gb:wheel-look:v1", JSON.stringify({ style: "drop", material: "frosted", tone: "dark", accent: "#4f7cff", size: 320 })));
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("gb:wheel-look:v1")!).style)).toBe("dither");
});
test("The New and Most used chips filter the tools list", async ({ page }) => {
  await page.goto("/tools/");
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: /^New/ }).click();
  await expect(page.getByRole("region", { name: "New tools" }).locator("a").first()).toBeVisible();
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: /^Most used/ }).click();
  await expect(page.getByRole("region", { name: "Most used tools" }).locator("a").first()).toBeVisible();
});
