import { expect, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";

/** Drives any tool page the way a person would. Options are found by their key, so a reworded label does not hide a broken tool. */
export type File = { name: string; mimeType: string; buffer: Buffer };
export type Values = Record<string, string | number | boolean>;
export interface Saved { name: string; bytes: Buffer }

export const main = (page: Page) => page.locator("[data-main-action]").first();
export const result = (page: Page) => page.locator(".tk");
export const problem = (page: Page) => page.locator(".tk-error");
export const add = (page: Page, files: File | File[]) => page.locator('.tk input[type="file"]').last().setInputFiles(files);
export const type = (page: Page, text: string) => page.locator(".tk #tk-in, .tk [data-tool-input]").first().fill(text);

export async function set(page: Page, values: Values) {
  for (const [key, v] of Object.entries(values)) {
    const w = page.locator(`.tk [data-opt="${key}"]`).first(); await w.waitFor({ state: "attached" });
    await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>(".tk details").forEach((d) => { d.open = true; })); await w.waitFor();
    const tag = await w.evaluate((e) => e.tagName);
    if (tag === "SELECT") { await w.selectOption(String(v)); continue; }
    if (typeof v === "boolean") { const b = tag === "BUTTON" ? w : w.getByRole("switch"), on = await b.evaluate((e) => (e.getAttribute("aria-checked") ?? e.getAttribute("aria-pressed")) === "true"); if (on !== v) await b.click(); continue; }
    const radio = w.locator(`[role=radio][data-value="${v}"]`); if (await radio.count()) { await radio.click(); continue; }
    const select = w.locator("select:not(.tk-unit)"); if (await select.count()) { await select.selectOption(String(v)); continue; }
    await w.locator("input:not([type=range]):not([type=color]), textarea").first().fill(String(v));
  }
}
/** Waits for a result, pressing the page's own button first when the tool is not live. */
export async function done(page: Page, timeout = 60_000) {
  const b = main(page); await expect(b).toBeEnabled({ timeout });
  if (!/^(Download|Copy)/.test((await b.innerText()).trim())) await b.click();
  await expect(page.locator(".tk-after")).toBeVisible({ timeout }); await expect(page.locator('.tk [data-busy="true"], .tk [data-stale="true"]')).toHaveCount(0, { timeout }); await expect(problem(page)).toHaveCount(0);
}
export async function saved(page: Page, press: () => Promise<unknown>): Promise<Saved> { const [d] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), press()]); return { name: d.suggestedFilename(), bytes: readFileSync((await d.path())!) }; }
/** Everything the tool made: one file, or each file inside the ZIP that Download all gives. */
export async function save(page: Page): Promise<Saved[]> {
  const b: Locator = main(page), many = /all \d+/.test(await b.innerText()); await expect(b).toBeEnabled(); const f = await saved(page, () => b.click());
  return many && /\.zip$/i.test(f.name) ? Object.entries(unzipSync(new Uint8Array(f.bytes))).map(([name, bytes]) => ({ name, bytes: Buffer.from(bytes) })) : [f];
}
export async function run(page: Page, id: string, files: File | File[], values: Values = {}) { await page.goto(`/tools/${id}/`); await add(page, files); await set(page, values); await done(page); }
/** Presses "Try an example" when the page has one. A document page shows it once its sample is drawn. */
export async function example(page: Page): Promise<boolean> {
  const b = page.getByRole("button", { name: /Try an example|Fill the form with this sample/ }).first(), slow = await page.locator(".tk-doc-top").count() > 0;
  await b.waitFor({ timeout: slow ? 8000 : 700 }).catch(() => {}); if (!await b.count()) return false; await b.click(); return true;
}
/** Waits for a result and gives back what went wrong, or "". A sample may take a moment to be made, and a page that is not live has its own button to press first. */
export async function outcome(page: Page, ms = 15_000): Promise<string> {
  const b = main(page);
  for (let pressed = false, end = Date.now() + ms; !await page.locator(".tk-after").count();) {
    const name = await b.count() ? (await b.innerText()).trim() : ""; if (/^(Run|Generate|Submit|Process|Go|OK)$/i.test(name)) return `button says ${name}`;
    if (Date.now() > end || await problem(page).count()) return `no result. ${(await problem(page).allInnerTexts()).join(" ")}`;
    if (!pressed && name && !/^(Download|Copy)/.test(name) && await b.isEnabled()) { pressed = true; await b.click(); }
    await page.waitForTimeout(100);
  }
  return "";
}
