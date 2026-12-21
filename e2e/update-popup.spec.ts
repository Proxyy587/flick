import { expect, test } from "@playwright/test";

/** Fakes the desktop host so the update popup can be checked in a browser. */
const fakeHost = (info: object) => `
  window.__TAURI__ = { core: { invoke: async (c) => (c === "update_status" ? ${JSON.stringify(info)} : c === "plugin:app|version" ? "0.1.2" : null) }, event: { listen: async () => () => {} }, dialog: {}, fs: {} };`;

test("small update: an alert banner, no blocking dialog", async ({ page }) => {
  await page.addInitScript(fakeHost({ version: "0.1.3", current: "0.1.2", big: false }));
  await page.goto("/home/");
  const b = page.getByRole("alert").filter({ hasText: "0.1.3 is ready" });
  await expect(b).toBeVisible();
  await expect(b.getByRole("button", { name: "Update and restart" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Update available" })).toHaveCount(0);
  await b.getByRole("button", { name: "Dismiss" }).click();
  await expect(b).toHaveCount(0);
});

test("big update: a dialog with Later and Update now", async ({ page }) => {
  await page.addInitScript(fakeHost({ version: "0.2.0", current: "0.1.2", big: true }));
  await page.goto("/home/");
  const d = page.getByRole("dialog", { name: "Update available" });
  await expect(d).toBeVisible();
  await expect(d.getByRole("button", { name: "Update now" })).toBeVisible();
  await d.getByRole("button", { name: "Later" }).click();
  await expect(d).toHaveCount(0);
});

test("new tools show on home and All tools", async ({ page }) => {
  await page.goto("/tools/");
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: /^New/ }).click();
  const sec = page.getByRole("region", { name: "New tools" });
  await expect(sec.getByRole("link", { name: /Aadhaar Number Validator/ })).toBeVisible();
});
