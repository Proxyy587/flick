import { test, expect } from "@playwright/test";
import { MANIFEST } from "../packages/tools/src/manifest.generated";
import ids from "./browser-examples.json";
import * as tool from "./tool";

/** Every tool that needs the browser (canvas, audio) works on its own example in a real page. Node tests cover the rest (packages/tools/src/examples.test.ts). */
test.describe.configure({ mode: "parallel" });
for (const id of ids as string[]) {
  test(`example works: ${id}`, async ({ page }) => {
    test.setTimeout(45_000);
    await page.goto(`/tools/${id}/`); await page.waitForSelector("html[data-ready]", { state: "attached" });
    await tool.example(page);
    await tool.done(page, 30_000);
  });
}

/** Every tool, on a phone: opens without an error, has one button that names the task (look-up lists and live checks may have none), and nothing scrolls sideways, before or after a result. */
const cats = [...new Set(MANIFEST.map((t) => t.category))];
for (const cat of cats) test(`every ${cat} tool opens and shows a result on a phone`, async ({ page }) => {
  const list = MANIFEST.filter((t) => t.category === cat && t.ui); test.setTimeout(list.length * 20_000); await page.setViewportSize({ width: 390, height: 844 }); const bad: string[] = [];
  let at = ""; page.on("pageerror", (e) => bad.push(`${at}: ${e.message}`)); page.on("console", (m) => { if (m.type() === "error" && !(at === "markdown-preview" && /Content Security Policy/.test(m.text()))) bad.push(`${at}: ${m.text()}`)   /* the preview refuses pictures from other servers, on purpose */; });
  for (const t of list) {
    at = t.id; await page.goto(`/tools/${t.id}/`); await page.waitForSelector("html[data-ready]", { state: "attached" });
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (await sideways() > 0) bad.push(`${at}: scrolls sideways`);
    const had = await tool.example(page), main = tool.main(page), waits = !had && !!t.accepts.mime?.length && (!t.accepts.text || (t.accepts.min ?? 0) > 0);   // PowerPoint files have no sample
    const wrong = waits ? "" : await tool.outcome(page); if (wrong) bad.push(`${at}: ${wrong}`);
    // A live page offers Copy or Download once there is something to copy, so the button is looked for after the result.
    if (!await main.count() && !waits && !["lookup", "check"].includes(t.ui!.layout)) bad.push(`${at}: no main button`);
    if (await sideways() > 0) bad.push(`${at}: the result scrolls sideways`);
  }
  expect(bad).toEqual([]);
});

/** One page of each layout at every width we design for. */
const SHOW = ["pdf-merge", "image-compressor", "json-formatter", "emi-calculator", "password-generator", "pos-bill-generator", "password-strength-checker", "image-cropper", "css-gradient-generator", "http-status-codes", "receipt-generator", "date-difference"];
for (const id of SHOW) for (const width of [390, 768, 1280, 1600]) test(`fits: ${id} at ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await page.goto(`/tools/${id}/`); await page.waitForSelector("html[data-ready]", { state: "attached" });
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); expect(await sideways()).toBeLessThanOrEqual(0);
  await tool.example(page); expect(await tool.outcome(page, 20_000)).toBe(""); await expect(tool.problem(page)).toHaveCount(0); expect(await sideways()).toBeLessThanOrEqual(0);
});
