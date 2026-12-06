import { test, expect } from "@playwright/test";
import ids from "./browser-examples.json";

/** Every tool that needs the browser (canvas, audio) runs its own "Try an example" in a real page. Node tests cover the rest (packages/tools/src/examples.test.ts). */
test.describe.configure({ mode: "parallel" });
for (const id of ids as string[]) {
  test(`example runs: ${id}`, async ({ page }) => {
    test.setTimeout(45_000);
    await page.goto(`/tools/${id}/`);
    await page.getByRole("button", { name: "Try an example" }).click();
    const run = page.getByRole("button", { name: /^(Run|Generate)/ });
    await expect(run).toBeEnabled({ timeout: 15_000 });
    await run.click();
    const err = page.locator('[role="alert"].notice');
    const ok = page.locator('[aria-label="Result"]');
    await expect(err.or(ok).first()).toBeVisible({ timeout: 30_000 });
    expect(await err.count() ? await err.first().innerText() : "").toBe("");
  });
}
