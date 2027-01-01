import { expect, test as base, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});
const more = async (page: Page, name: string) => { await page.getByText("More", { exact: true }).click(); await page.getByRole("button", { name }).click(); };
const preview = (page: Page) => page.locator("svg.doc-page text").allTextContents().then((t) => t.join("\n"));

test("starts empty beside a marked example, follows your typing, and downloads a PDF", async ({ page }) => {
  await page.goto("/tools/resume-builder/");
  await expect(page.locator("svg.doc-page").first()).toBeVisible();
  expect(await preview(page)).toContain("Northwind Labs");
  await expect(page.getByText("Yours appears here as you type.")).toBeVisible(); await expect(page.getByLabel("Full name")).toHaveValue(""); await expect(page.getByRole("button", { name: "Download PDF" })).toBeDisabled();
  await page.getByLabel("Full name").fill("Priya Nair");
  await expect.poll(() => preview(page)).toContain("Priya Nair"); expect(await preview(page)).not.toContain("Northwind Labs");
  await page.getByRole("button", { name: "Modern" }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
  expect(dl.suggestedFilename()).toBe("Priya-Nair-resume.pdf"); expect(readFileSync(await dl.path()!).subarray(0, 5).toString()).toBe("%PDF-");
});

test("remembers your resume after a reload, and a backup file round-trips", async ({ page }) => {
  await page.goto("/resume-builder/");
  await page.getByLabel("Full name").fill("Saved Person"); await page.waitForTimeout(700);
  await page.reload(); await page.waitForSelector("html[data-ready]", { state: "attached" });
  await expect(page.getByLabel("Full name")).toHaveValue("Saved Person");
  const [bk] = await Promise.all([page.waitForEvent("download"), more(page, "Save backup")]);
  const json = readFileSync(await bk.path()!, "utf8"); expect(JSON.parse(json).resume.name).toBe("Saved Person");
  page.once("dialog", (d) => void d.accept()); await more(page, "Start blank");
  await expect(page.getByLabel("Full name")).toHaveValue("");
  await page.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(json) });
  await expect(page.getByLabel("Full name")).toHaveValue("Saved Person");
  await page.locator('input[type="file"]').setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(page.getByText("not a Flick resume")).toBeVisible();
});

test("a blank resume gets specific advice, hiding and renaming sections works, and the page count is shown", async ({ page }) => {
  await page.goto("/resume-builder/");
  await expect(page.getByText("Fix before you send")).toHaveCount(0);   // nothing to criticise yet
  await page.getByLabel("Email").fill("a@b.co");
  await expect(page.getByText("Fix before you send")).toBeVisible();   // it opens by itself when there is something to fix
  await expect(page.getByText("Add your name")).toBeVisible();
  page.once("dialog", (d) => void d.accept()); await more(page, "Load example"); await page.getByText("Layout", { exact: true }).click();
  await page.getByLabel("Heading for experience").fill("Work history"); await page.getByLabel("Show Education").uncheck();
  await expect.poll(() => preview(page)).toContain("WORK HISTORY"); await expect.poll(async () => (await preview(page)).includes("Vellore")).toBe(false);
  await expect(page.getByText(/^1 page/)).toBeVisible();
});

test("Hindi and the rupee sign are drawn in the preview", async ({ page }) => {
  await page.goto("/resume-builder/");
  await page.getByLabel("Full name").fill("आरव शर्मा"); await page.getByLabel("Job title or headline").fill("Salary ₹12,00,000");
  await expect.poll(() => preview(page)).toContain("आरव शर्मा"); expect(await preview(page)).toContain("₹12,00,000");
});

test("the builder has no serious accessibility violations", async ({ page }) => {
  const AxeBuilder = (await import("@axe-core/playwright")).default;
  await page.goto("/tools/resume-builder/"); await expect(page.locator("svg.doc-page").first()).toBeVisible();
  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.filter((x) => ["serious", "critical"].includes(x.impact ?? ""));
  expect(v.map((x) => `${x.id}: ${x.nodes[0]?.html.slice(0, 120)}`)).toEqual([]);
});

test("Bold template, completeness meter, and Fit to one page", async ({ page }) => {
  await page.goto("/tools/resume-builder/");
  await more(page, "Load example");
  await expect(page.getByRole("progressbar", { name: "Basics filled in" })).toHaveAttribute("aria-valuenow", "6");
  await page.getByRole("button", { name: "Bold", exact: true }).click();
  await expect(page.locator("svg.doc-page").first().locator("rect").first()).toHaveAttribute("width", /59|61/); // the full-width header band
  await page.getByLabel("Full name").fill("");
  await expect(page.getByRole("progressbar", { name: "Basics filled in" })).toHaveAttribute("aria-valuenow", "5");
  // make it run long, then fit it
  await page.getByText("Layout", { exact: true }).click();
  await page.getByRole("button", { name: "Relaxed" }).click(); await page.getByRole("button", { name: "Wide" }).click(); await page.getByRole("button", { name: "Large" }).click();
  await expect(page.getByText(/Runs to 2 pages/)).toBeVisible();
  await page.getByRole("button", { name: "Fit to one page" }).click();
  await expect(page.locator("svg.doc-page")).toHaveCount(1);
});

test("one step is open at a time, and Next leads through them", async ({ page }) => {
  await page.goto("/resume-builder/");
  await expect(page.locator(".doc-sec[open]")).toHaveCount(1);
  for (const n of ["Experience", "Education", "Skills", "Summary"]) { await page.getByRole("button", { name: `Next: ${n}` }).click(); await expect(page.locator(".doc-sec[open] > summary")).toHaveText(n); await expect(page.locator(".doc-sec[open]")).toBeInViewport(); }
});
