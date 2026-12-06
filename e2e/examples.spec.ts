import { test, expect } from "@playwright/test";
import ids from "./browser-examples.json";

/** Every tool that needs the browser (canvas, audio) runs its own "Try an example" in a real page. Node tests cover the rest (packages/tools/src/examples.test.ts). */
test.describe.configure({ mode: "parallel" });
test("browser tools run their example", async ({ browser }) => {
  test.setTimeout(900_000);
  const failures: string[] = [];
  for (const id of ids as string[]) {
    const page = await browser.newPage();
    try {
      await page.goto(`/tools/${id}/`);
      await page.getByRole("button", { name: "Try an example" }).click();
      const run = page.getByRole("button", { name: /^(Run|Generate)/ });
      if (await run.isEnabled()) await run.click();
      const res = page.locator('[aria-label="Result"], [role="alert"].notice');
      await res.first().waitFor({ timeout: 25_000 });
      const bad = await page.locator('[role="alert"].notice').count();
      if (bad) failures.push(`${id}: ${(await page.locator('[role="alert"].notice pre').first().innerText()).slice(0, 140)}`);
    } catch (e) { failures.push(`${id}: ${String(e).split("\n")[0]!.slice(0, 120)}`); }
    await page.close();
  }
  console.log("BROWSER-EXAMPLE FAILURES", failures.length, "\n" + failures.join("\n"));
  expect(failures).toEqual([]);
});
