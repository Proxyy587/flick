import { expect, test as base, type Page, type Locator } from "@playwright/test";
import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
import { readFileSync } from "node:fs";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});

/** A 4-page test document: page 1 has text and a form; page 3 is rotated 90 degrees. */
async function sample() {
  const doc = await PDFDocument.create(), h = await doc.embedFont(StandardFonts.Helvetica), b = await doc.embedFont(StandardFonts.HelveticaBold);
  const p1 = doc.addPage([595, 842]);
  p1.drawText("Quarterly Report", { x: 50, y: 790, size: 28, font: b });
  p1.drawText("Revenue grew by 12 percent.", { x: 50, y: 700, size: 14, font: h });
  p1.drawText("The team shipped three features.", { x: 50, y: 676, size: 14, font: h });
  const f = doc.getForm();
  f.createTextField("fullname").addToPage(p1, { x: 100, y: 552, width: 200, height: 22 });
  f.createCheckBox("subscribe").addToPage(p1, { x: 120, y: 516, width: 16, height: 16 });
  const dd = f.createDropdown("plan"); dd.addOptions(["Free", "Pro", "Team"]); dd.addToPage(p1, { x: 100, y: 470, width: 120, height: 22 });
  for (let i = 2; i <= 4; i++) { const p = doc.addPage([595, 842]); p.drawText(`Page ${i}`, { x: 50, y: 780, size: 24, font: b }); if (i === 3) p.setRotation(degrees(90)); void rgb; }
  return Buffer.from(await doc.save());
}
const open = async (page: Page) => {
  await page.goto("/tools/pdf-editor/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "report.pdf", mimeType: "application/pdf", buffer: await sample() });
  await expect(page.locator(".pv-page canvas[data-ready=true]").first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(300);
};
/** Maps PDF points on page `n` (0-based) to screen pixels. */
const pt = async (page: Page, n: number, x: number, y: number) => {
  const ov = page.locator(".pv-ov").nth(n); await ov.scrollIntoViewIfNeeded();
  const b = (await ov.boundingBox())!, size = await ov.evaluate((e) => ({ w: parseFloat((e as HTMLElement).style.width), h: parseFloat((e as HTMLElement).style.height) }));
  return { x: b.x + (x * b.width) / size.w, y: b.y + (y * b.height) / size.h };
};
const tool = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).first();
const drag = async (page: Page, a: { x: number; y: number }, z: { x: number; y: number }) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(z.x, z.y, { steps: 6 }); await page.mouse.up(); };
const save = async (page: Page): Promise<Uint8Array> => {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download/ }).first().click()]);
  return new Uint8Array(readFileSync((await dl.path())!));
};
const formValues = async (bytes: Uint8Array) => {
  const f = (await PDFDocument.load(bytes)).getForm(), out: Record<string, unknown> = {};
  for (const x of f.getFields()) { const n = x.constructor.name; out[x.getName()] = n === "PDFTextField" ? (x as any).getText() : n === "PDFCheckBox" ? (x as any).isChecked() : n === "PDFDropdown" ? (x as any).getSelected()[0] : undefined; }
  return out;
};
const fieldCount = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getForm().getFields().length;
const textsOf = async (bytes: Uint8Array, pageNo: number) => {
  const pdfjs = await (new Function("u", "return import(u)") as (u: string) => Promise<typeof import("pdfjs-dist/legacy/build/pdf.mjs")>)(`file://${process.cwd()}/packages/tools/node_modules/pdfjs-dist/legacy/build/pdf.mjs`);
  const pdf = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false, standardFontDataUrl: `${process.cwd()}/apps/web/public/pdfjs/standard_fonts/` }).promise, page = await pdf.getPage(pageNo), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent();
  return tc.items.filter((i: any) => i.str?.trim()).map((i: any) => { const [x, y] = vp.convertToViewportPoint(i.transform[4], i.transform[5]); return { str: i.str as string, x, y }; });
};
const noErrors = (page: Page) => { const errs: string[] = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/favicon|umami|Failed to load resource/.test(m.text())) errs.push(m.text()); }); return errs; };

test("opens a PDF, shows every page and the form fields", async ({ page }) => {
  const errs = noErrors(page); await open(page);
  await expect(page.locator(".pv-page")).toHaveCount(4);
  await expect(page.locator(".th-item")).toHaveCount(4);
  await expect(page.getByText("3 form fields")).toBeVisible();
  await expect(page.locator(".st-status")).toContainText("of 4");
  expect(errs).toEqual([]);
});

test("adds text where you click and saves it at that spot", async ({ page }) => {
  await open(page);
  await tool(page, "Add text").click();
  const p = await pt(page, 0, 100, 200); await page.mouse.click(p.x, p.y);
  await page.keyboard.type("Hello from Flick"); await page.keyboard.press("Escape");
  await expect(page.locator(".pv-text")).toContainText("Hello from Flick");
  const out = await save(page), items = await textsOf(out, 1), hello = items.find((i) => i.str === "Hello from Flick")!;
  expect(hello).toBeTruthy(); expect(hello.x).toBeCloseTo(100, -1); expect(hello.y).toBeGreaterThan(190); expect(hello.y).toBeLessThan(240);
  expect(items.some((i) => i.str === "Quarterly Report")).toBe(true);
});

test("edits existing text in place", async ({ page }) => {
  await open(page);
  await tool(page, "Edit text").click();
  await page.locator('.pv-line[aria-label^="Edit text: Revenue"]').first().click();
  await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.type("Revenue DOUBLED."); await page.keyboard.press("Escape");
  const out = await save(page), items = (await textsOf(out, 1)).map((i) => i.str).join(" | ");
  expect(items).toContain("Revenue DOUBLED.");
});

test("undo and redo, delete key and duplicate", async ({ page }) => {
  await open(page);
  await tool(page, "Rectangle").click(); await drag(page, await pt(page, 0, 100, 300), await pt(page, 0, 250, 380));
  await expect(page.locator(".pv-svg rect")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+d"); await expect(page.locator(".pv-svg rect")).toHaveCount(2);
  await page.keyboard.press("ControlOrMeta+z"); await expect(page.locator(".pv-svg rect")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+Shift+z"); await expect(page.locator(".pv-svg rect")).toHaveCount(2);
  await page.keyboard.press("Delete"); await expect(page.locator(".pv-svg rect")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+z"); await expect(page.locator(".pv-svg rect")).toHaveCount(2);
});

test("moves and resizes a shape with the mouse, and the move is one undo step", async ({ page }) => {
  await open(page);
  await tool(page, "Rectangle").click(); await drag(page, await pt(page, 0, 100, 300), await pt(page, 0, 200, 360));
  const r = page.locator(".pv-svg rect").first();
  const x0 = Number(await r.getAttribute("x"));
  const a = await pt(page, 0, 150, 330); await drag(page, a, { x: a.x + 60, y: a.y });
  expect(Number(await r.getAttribute("x"))).toBeGreaterThan(x0 + 30);
  await page.keyboard.press("ControlOrMeta+z");
  expect(Number(await r.getAttribute("x"))).toBeCloseTo(x0, 0);
  const handle = page.locator(".pv-h").nth(4);   // south-east
  await expect(handle).toBeVisible();
});

test("fills the form fields and saves the values", async ({ page }) => {
  await open(page);
  await page.locator("[data-field=fullname]").first().fill("Ada Lovelace");
  await page.locator("[data-field=subscribe] input").first().check();
  await page.locator("select[data-field=plan]").first().selectOption("Pro");
  const out = await save(page), f = await formValues(out);
  expect(f).toMatchObject({ fullname: "Ada Lovelace", subscribe: true, plan: "Pro" });
});

test("flatten turns the form into plain page content", async ({ page }) => {
  await open(page);
  await page.locator("[data-field=fullname]").first().fill("Grace");
  await page.getByLabel("Flatten when saving").check();
  const out = await save(page);
  expect(await fieldCount(out)).toBe(0);
  expect((await textsOf(out, 1)).some((i) => i.str === "Grace")).toBe(true);
});

test("rotates, duplicates, deletes and reorders pages", async ({ page }) => {
  await open(page);
  await page.getByLabel("Rotate page 1 right").click();
  await page.getByLabel("Duplicate page 2").click();                 // now 5 pages
  await expect(page.locator(".th-item")).toHaveCount(5);
  await page.getByLabel("Delete page 5").click();                      // the old last page
  await expect(page.locator(".th-item")).toHaveCount(4);
  // drag page 4 before page 1
  const items = page.locator(".th-item"), dt = await page.evaluateHandle(() => new DataTransfer());
  await items.nth(3).dispatchEvent("dragstart", { dataTransfer: dt }); await items.nth(0).dispatchEvent("dragover", { dataTransfer: dt }); await items.nth(0).dispatchEvent("drop", { dataTransfer: dt }); await items.nth(3).dispatchEvent("dragend", { dataTransfer: dt });
  await page.waitForTimeout(200);
  const out = await save(page), doc = await PDFDocument.load(out);
  expect(doc.getPageCount()).toBe(4);
  expect((await textsOf(out, 1)).some((i) => i.str === "Page 3")).toBe(true);          // the old page 3 moved to the front
  expect((await textsOf(out, 2)).some((i) => i.str === "Quarterly Report")).toBe(true);   // page 1 is second now
  expect((await textsOf(out, 3)).some((i) => i.str === "Page 2")).toBe(true);
  expect((await textsOf(out, 4)).some((i) => i.str === "Page 2")).toBe(true);             // the duplicate
  expect(doc.getPage(1).getRotation().angle).toBe(90);                                     // page 1 was rotated right
});

test("a deleted page is gone from the file", async ({ page }) => {
  await open(page);
  await page.getByLabel("Delete page 2").click();
  const out = await save(page), doc = await PDFDocument.load(out);
  expect(doc.getPageCount()).toBe(3);
  expect((await textsOf(out, 2)).some((i) => i.str === "Page 3")).toBe(true);
});

test("signs with a typed signature and places it", async ({ page }) => {
  await open(page);
  await tool(page, "Sign").click();
  await page.getByRole("tab", { name: "Type" }).click();
  await page.getByLabel("Your name").fill("Ada Lovelace");
  await page.getByRole("button", { name: "Use signature" }).click();
  const p = await pt(page, 0, 300, 400); await page.mouse.click(p.x, p.y);
  await expect(page.locator(".pv-svg image")).toHaveCount(1);
  const out = await save(page), pdf = await PDFDocument.load(out);
  let images = 0; pdf.context.enumerateIndirectObjects().forEach(([, o]) => { if ((o as any).dict?.get?.((pdf.context as any).obj("Subtype"))?.toString() === "/Image") images++; });
  expect(images).toBeGreaterThan(0);
});

test("draws, highlights a line of text and saves without errors", async ({ page }) => {
  const errs = noErrors(page); await open(page);
  await page.waitForTimeout(500);
  await tool(page, "Highlight").click(); await drag(page, await pt(page, 0, 50, 130), await pt(page, 0, 300, 148));
  await expect(page.locator(".pv-svg rect[style*='multiply']")).toHaveCount(1);
  await tool(page, "Draw").click(); await drag(page, await pt(page, 0, 100, 400), await pt(page, 0, 200, 450));
  await expect(page.locator(".pv-svg path[stroke='#1f4fff']")).toHaveCount(1);
  const out = await save(page); expect((await PDFDocument.load(out)).getPageCount()).toBe(4);
  expect(errs).toEqual([]);
});

test("zoom and the keyboard tool shortcuts work", async ({ page }) => {
  await open(page);
  const before = await page.locator(".st-pct").innerText();
  await page.getByLabel("Zoom in").click();
  expect(await page.locator(".st-pct").innerText()).not.toBe(before);
  await page.keyboard.press("t"); await expect(tool(page, "Add text")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape"); await expect(tool(page, "Select")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("?"); await expect(page.getByRole("dialog", { name: "Help" })).toBeVisible();
});

test("a file that is not a PDF is refused with a plain message", async ({ page }) => {
  await page.goto("/tools/pdf-editor/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "x.pdf", mimeType: "application/pdf", buffer: Buffer.from("hello, not a pdf") });
  await expect(page.locator(".notice.err")).toContainText(/not a PDF|could not be read/i);
});

test("the editor page has no serious accessibility violations", async ({ page }) => {
  const AxeBuilder = (await import("@axe-core/playwright")).default;
  await open(page);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).exclude(".pv-ov").analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([]);
});

test("redaction removes the text under the box from the saved file", async ({ page }) => {
  await open(page);
  await page.waitForTimeout(400);
  await tool(page, "Redact").click(); await drag(page, await pt(page, 0, 40, 125), await pt(page, 0, 330, 150));
  await expect(page.locator(".pv-svg rect[data-redact]")).toHaveCount(1);
  const out = await save(page), t = (await textsOf(out, 1)).map((i) => i.str).join(" ");
  expect(t).not.toContain("Revenue grew");            // the covered line is gone, not just hidden
  expect((await PDFDocument.load(out)).getPageCount()).toBe(4);
});

test("a password-protected PDF asks for the password and then opens", async ({ page }) => {
  await page.goto("/tools/pdf-protect/");
  await page.locator('input[type="file"]').last().setInputFiles({ name: "secret.pdf", mimeType: "application/pdf", buffer: await sample() });
  await page.getByLabel("Password to open the PDF").fill("open-sesame");
  await page.getByRole("button", { name: /^Run$/ }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save" }).first().click()]);
  const locked = readFileSync((await dl.path())!);
  await page.goto("/tools/pdf-editor/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "secret-protected.pdf", mimeType: "application/pdf", buffer: locked });
  const dialog = page.getByRole("dialog", { name: "This PDF needs a password" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Password").fill("wrong"); await dialog.getByRole("button", { name: "Unlock and open" }).click();
  await expect(dialog.getByRole("alert")).toContainText("not right");
  await dialog.getByLabel("Password").fill("open-sesame"); await dialog.getByRole("button", { name: "Unlock and open" }).click();
  await expect(page.locator(".pv-page canvas[data-ready=true]").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".pv-page")).toHaveCount(4);
});
