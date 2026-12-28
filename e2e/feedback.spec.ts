import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { POST } from "../apps/web/api/feedback";

/** The real relay answers the page; only Discord is a stand-in. */
let got: { payload: any; files: File[] }[] = [], status = 200;
test.beforeEach(async ({ page }) => {
  got = []; status = 200; process.env.DISCORD_FEEDBACK_WEBHOOK = "https://discord.com/api/webhooks/1/test";
  globalThis.fetch = (async (_u: string, o: RequestInit) => { const f = o.body as FormData; got.push({ payload: JSON.parse(f.get("payload_json") as string), files: [...f.entries()].filter(([k]) => k.startsWith("files")).map(([, v]) => v as File) }); return new Response("{}", { status }); }) as typeof fetch;
  await page.route("**/api/feedback/", async (r) => { const q = r.request(), h = await q.allHeaders(); const a = await POST(new Request(q.url(), { method: "POST", headers: { origin: "http://localhost:3100", host: "localhost:3100", "content-type": h["content-type"]!, "x-forwarded-for": `${Math.random()}` }, body: q.postDataBuffer()! as unknown as BodyInit })); await r.fulfill({ status: a.status, contentType: "application/json", body: await a.text() }); });
});
const open = async (page: Page) => { await page.goto("/settings/"); await page.locator("main").getByRole("button", { name: "Send feedback" }).click(); return page.getByRole("dialog", { name: "Send feedback" }); };
const picture = (page: Page, w: number, h: number) => page.evaluate(async ([w, h]) => { const c = document.createElement("canvas"); c.width = w!; c.height = h!; const g = c.getContext("2d")!, d = g.createImageData(w!, h!); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : (Math.random() * 256) | 0; g.putImageData(d, 0, 0); return c.toDataURL("image/png").split(",")[1]!; }, [w, h]).then((b) => Buffer.from(b, "base64"));

test("feedback: words, a big picture, a log and an email arrive", async ({ page }) => {
  const d = await open(page); await expect(d.getByRole("textbox").first()).toBeFocused();
  await d.getByRole("button", { name: "An idea" }).click(); await d.getByLabel("What would you like Flick to do?").fill("More wheels please");
  const big = await picture(page, 1800, 1400); expect(big.length).toBeGreaterThan(4_000_000);   // too big to send as it is
  await d.locator('input[type="file"]').setInputFiles([{ name: "shot.png", mimeType: "image/png", buffer: big }, { name: "app.log", mimeType: "text/plain", buffer: Buffer.from("line") }]);
  await expect(d.locator(".fb-file")).toHaveCount(2); await d.getByLabel(/Your email/).fill("me@example.com"); await d.getByRole("button", { name: "Send feedback" }).click();
  await expect(page.getByText("Your feedback was sent")).toBeVisible(); await expect(page.getByRole("button", { name: "Done" })).toBeFocused();
  expect(got).toHaveLength(1); const e = got[0]!.payload.embeds[0]; expect(e.title).toBe("Idea"); expect(e.description).toBe("More wheels please"); expect(e.fields.map((f: { value: string }) => f.value).slice(0, 2)).toEqual(["me@example.com", "/settings/"]);
  expect(got[0]!.files.map((f) => f.name)).toEqual(["shot.jpg", "app.txt"]); expect(got[0]!.files[0]!.size).toBeLessThan(1_000_000);
});
test("feedback: mistakes are explained and nothing typed is lost", async ({ page }) => {
  const d = await open(page), send = d.getByRole("button", { name: "Send feedback" });
  await send.click(); await expect(d.getByRole("alert")).toHaveText("Write a few words first.");
  await d.getByRole("textbox").first().fill("Crop is off"); await d.getByLabel(/Your email/).fill("nope"); await send.click(); await expect(d.getByRole("alert")).toContainText("email address"); await expect(d.getByLabel(/Your email/)).toBeFocused();
  await d.locator('input[type="file"]').setInputFiles({ name: "x.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") }); await expect(d.getByRole("alert")).toContainText("can’t be attached");
  await d.getByLabel(/Your email/).fill(""); status = 500; await send.click(); await expect(d.getByRole("alert")).toContainText("could not be delivered");
  await page.keyboard.press("Escape"); await expect(d).toBeHidden(); await page.locator("main").getByRole("button", { name: "Send feedback" }).click(); await expect(d.getByRole("textbox").first()).toHaveValue("Crop is off");
  status = 200; await d.getByRole("switch").click(); await send.click(); await expect(page.getByText("Your feedback was sent")).toBeVisible(); expect(got.at(-1)!.payload.embeds[0].fields).toEqual([]);
});
test("feedback: paste, drop, search and footer; no access problems", async ({ page }) => {
  const d = await open(page), small = (await picture(page, 40, 30)).toString("base64");
  for (const how of ["paste", "drop"]) await d.getByRole("textbox").first().evaluate((el, [how, b]) => { const t = new DataTransfer(); t.items.add(new File([Uint8Array.from(atob(b!), (c) => c.charCodeAt(0))], `${how}.png`, { type: "image/png" })); el.dispatchEvent(how === "paste" ? new ClipboardEvent("paste", { clipboardData: t, bubbles: true, cancelable: true }) : new DragEvent("drop", { dataTransfer: t, bubbles: true, cancelable: true })); }, [how, small]).then(() => expect(d.locator(".fb-file img")).toHaveCount(how === "paste" ? 1 : 2));
  await expect(page.locator(".wheel-layer")).toHaveCount(0);
  for (const scheme of ["light", "dark"] as const) { await page.emulateMedia({ colorScheme: scheme }); await page.waitForTimeout(400); const r = await new AxeBuilder({ page }).include(".fb").withTags(["wcag2a", "wcag2aa"]).analyze(); expect(r.violations.map((v) => `${scheme} ${v.id}: ${v.nodes[0]!.target}`)).toEqual([]); }
  await d.getByRole("button", { name: "Close" }).click(); await page.keyboard.press("ControlOrMeta+k"); await page.getByRole("combobox").fill("feedback"); await page.getByRole("option", { name: /Send feedback/ }).click(); await expect(d).toBeVisible();
  for (const path of ["/", "/download/"]) { await page.goto(path); await page.locator("header.l-nav").getByRole("button", { name: "feedback" }).click(); await expect(d).toBeVisible(); }
  await page.goto("/"); await page.locator("footer").getByRole("button", { name: "send feedback" }).click(); await expect(d).toBeVisible();
});

test("feedback: a failed tool can be reported without the file, its name or what was typed", async ({ page }) => {
  await page.goto("/tools/pdf-merge/");
  await page.locator('input[type="file"]').first().setInputFiles([{ name: "salary-of-maria.pdf", mimeType: "application/pdf", buffer: Buffer.from("no") }, { name: "b.pdf", mimeType: "application/pdf", buffer: Buffer.from("no") }]);
  await page.getByRole("button", { name: "Merge PDFs" }).click(); await expect(page.locator(".tk-error")).toContainText("salary-of-maria.pdf"); await page.getByRole("button", { name: "Tell us what happened" }).click();
  const d = page.getByRole("dialog", { name: "Send feedback" }); await expect(d.locator(".fb-about")).toContainText("About Merge PDF"); await expect(d.locator(".fb-about")).toContainText("could not be read as a PDF");
  await d.getByRole("textbox").first().fill("It did not open"); await d.getByRole("button", { name: "Send feedback" }).click(); await expect(page.getByText("Your feedback was sent")).toBeVisible();
  expect(JSON.stringify(got[0]!.payload)).toContain("Merge PDF"); expect(JSON.stringify(got[0]!.payload)).not.toContain("maria"); expect(got[0]!.files).toEqual([]);
});
test("feedback: the question after a result, and a button that is always there and covers nothing", async ({ page }) => {
  await page.goto("/tools/password-strength-checker/"); await page.getByRole("button", { name: "Try an example" }).click();
  const ask = page.getByRole("group", { name: "Did this work for you?" }); await ask.getByRole("button", { name: "No" }).click();
  const d = page.getByRole("dialog", { name: "Send feedback" }); await expect(d.locator(".fb-about")).toContainText("Password Strength Checker"); await d.getByRole("button", { name: "Leave this out" }).click(); await expect(d.locator(".fb-about")).toHaveCount(0); await page.keyboard.press("Escape");
  await ask.getByRole("button", { name: "Yes" }).click(); await expect(page.getByText("Good to hear. Thanks!")).toBeVisible(); expect(got).toEqual([]);
  await expect(page.locator(".side-feedback")).toBeInViewport(); await page.setViewportSize({ width: 390, height: 844 }); await expect(page.locator(".top-feedback")).toBeInViewport();
});
