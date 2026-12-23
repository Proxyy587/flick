import { expect, test } from "@playwright/test";

test("add any tool to the wheel from Settings, then take it off", async ({ page }) => {
  await page.goto("/settings/");
  const card = page.locator(".wheel-card");
  await card.getByRole("searchbox", { name: /Add any tool to the Images wheel/ }).fill("watermark");
  await card.getByRole("option").first().click();
  await expect(card.locator(".wheel-stage").getByRole("menuitem")).toHaveCount(9);
  await page.reload();
  await expect(card.locator(".wheel-stage").getByRole("menuitem")).toHaveCount(9);
  await card.getByRole("button", { name: /Remove .* from the wheel/ }).click();
  await expect(card.locator(".wheel-stage").getByRole("menuitem")).toHaveCount(8);
});

test("a tool page offers Add to wheel in the desktop app", async ({ page }) => {
  await page.addInitScript(() => { (window as unknown as Record<string, unknown>).__TAURI__ = { core: { invoke: async () => null }, event: { listen: async () => () => {} } }; });
  await page.goto("/tools/photo-editor/");
  await page.getByRole("button", { name: "Add to wheel" }).click();
  await expect(page.getByRole("button", { name: "On the wheel" })).toHaveAttribute("aria-pressed", "true");
});
