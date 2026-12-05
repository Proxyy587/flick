import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const pages = ["/", "/home/", "/tools/", "/tools/json-formatter/", "/tools/pdf-merge/", "/tools/image-compressor/", "/c/images/", "/c/business/", "/workflows/", "/favorites/", "/settings/", "/download/", "/launcher/"];
for (const scheme of ["light", "dark"] as const) {
  test.describe(`axe ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    for (const path of pages) {
      test(`${path}`, async ({ page }) => {
        await page.goto(path); await page.waitForLoadState("networkidle");
        const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
        const summary = r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
        expect(summary, summary.join("\n")).toEqual([]);
      });
    }
  });
}
