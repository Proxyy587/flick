import { expect, test as base, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { readFileSync } from "node:fs";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});
const open = async (page: Page) => { await page.goto("/tools/latex-editor/"); await expect(page.locator(".cm-content")).toBeVisible({ timeout: 20_000 }); };
const source = (page: Page) => page.locator(".cm-content");
const fresh = async (page: Page, id = "blank") => { await open(page); await page.getByRole("button", { name: "New", exact: true }).click(); await page.locator(".lx-tpl", { hasText: id === "blank" ? "Blank" : id }).click(); await page.waitForTimeout(150); };
const online = async () => { try { return (await fetch("https://packages.siglum.org/engines/0.2.2/latest.json", { signal: AbortSignal.timeout(8000) })).ok; } catch { return false; } };

test("opens with the article template and shows files, source and outline", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("treeitem", { name: /main\.tex/ })).toBeVisible();
  await expect(page.getByRole("treeitem", { name: /refs\.bib/ })).toBeVisible();
  await expect(source(page)).toContainText("\\documentclass[11pt]{article}");
  await page.getByRole("tab", { name: "Outline" }).click();
  await expect(page.getByRole("button", { name: /Introduction/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Results/ })).toBeVisible();
});

test("autocompletes commands, labels and citation keys", async ({ page }) => {
  await open(page);
  await source(page).click(); await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\n\\sec");
  await expect(page.locator(".cm-tooltip-autocomplete")).toContainText("\\section");
  await page.keyboard.press("Escape");
  await page.keyboard.type("tion{x}\n\\ref{eq:");
  await expect(page.locator(".cm-tooltip-autocomplete")).toContainText("eq:gauss");
  await page.keyboard.press("Escape");
  await page.keyboard.type("\n\\cite{kn");
  await expect(page.locator(".cm-tooltip-autocomplete")).toContainText("knuth1984");
});

test("typing \\begin{...} and Enter adds the matching \\end", async ({ page }) => {
  await fresh(page);
  await source(page).click(); await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\n\\begin{itemize}"); await page.keyboard.press("Enter"); await page.keyboard.type("\\item one");
  await expect(source(page)).toContainText("\\end{itemize}");
  const text = await source(page).innerText();
  expect(text.indexOf("\\item one")).toBeGreaterThan(text.indexOf("\\begin{itemize}")); expect(text.indexOf("\\end{itemize}")).toBeGreaterThan(text.indexOf("\\item one"));
});

test("creates, renames, uploads and deletes files; a ZIP download contains the project", async ({ page }) => {
  await fresh(page);
  await page.getByRole("button", { name: "New file" }).click();
  await page.getByLabel("New file name").fill("chapters/intro.tex"); await page.keyboard.press("Enter");
  await expect(page.getByRole("treeitem", { name: /intro\.tex/ })).toBeVisible();
  await source(page).click(); await page.keyboard.type("Hello intro");
  await page.getByRole("treeitem", { name: /intro\.tex/ }).hover(); await page.getByRole("button", { name: "Rename intro.tex" }).click();
  await page.getByLabel("Rename intro.tex").fill("chapters/start.tex"); await page.keyboard.press("Enter");
  await expect(page.getByRole("treeitem", { name: /start\.tex/ })).toBeVisible();
  await page.locator('.lx-files input[type="file"]').setInputFiles({ name: "pic.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
  await expect(page.getByRole("treeitem", { name: /pic\.png/ })).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download project as ZIP" }).click()]);
  const zip = unzipSync(new Uint8Array(readFileSync((await dl.path())!)));
  expect(Object.keys(zip).sort()).toEqual(["chapters/start.tex", "main.tex", "pic.png"]);
  expect(new TextDecoder().decode(zip["chapters/start.tex"])).toContain("Hello intro");
  await page.getByRole("treeitem", { name: /start\.tex/ }).hover(); await page.getByRole("button", { name: "Delete start.tex" }).click(); await page.getByRole("button", { name: "Delete?" }).click();
  await expect(page.getByRole("treeitem", { name: /start\.tex/ })).toHaveCount(0);
});

test("rejects unsafe file names", async ({ page }) => {
  await fresh(page);
  await page.getByRole("button", { name: "New file" }).click();
  await page.getByLabel("New file name").fill("../evil.tex"); await page.keyboard.press("Enter");
  await expect(page.locator(".lx-err")).toContainText("not allowed");
  await expect(page.getByRole("treeitem", { name: /evil/ })).toHaveCount(0);
});

test("the project survives a reload", async ({ page }) => {
  await fresh(page);
  await source(page).click(); await page.keyboard.press("ControlOrMeta+End"); await page.keyboard.type("\nremember me 42");
  await page.waitForTimeout(1200);
  await page.reload(); await expect(source(page)).toContainText("remember me 42", { timeout: 20_000 });
});

test("compiles in the browser, shows the PDF, and jumps from an error to its line", async ({ page }) => {
  test.setTimeout(420_000);
  test.skip(!(await online()), "needs a network connection for the one-time TeX engine download");
  await fresh(page);
  await source(page).click(); await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.type("\\documentclass{article}\n\\begin{document}\nHello Flick.\n\\end{document}\n");
  await page.getByRole("button", { name: /^Compile/ }).click();
  await page.getByRole("button", { name: "Download and compile" }).click();
  await expect(page.locator(".lx-page canvas").first()).toBeVisible({ timeout: 300_000 });
  await expect(page.getByText("Compiled", { exact: true })).toBeVisible();
  // now break it
  await source(page).click(); await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("\\documentclass{article}\n\\begin{document}\nfine line\n\\nosuchcommand here\n\\end{document}\n");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByText(/1 error/)).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole("tab", { name: "Problems" })).toBeVisible();   // the log opens by itself when there is an error
  await page.getByRole("button", { name: /Undefined control sequence/ }).first().click();
  await expect(page.locator(".cm-activeLine")).toContainText("nosuchcommand");
});

test("the LaTeX editor has no serious accessibility violations", async ({ page }) => {
  const AxeBuilder = (await import("@axe-core/playwright")).default;
  await open(page);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 140)}`)).toEqual([]);
});
