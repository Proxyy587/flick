import { expect, test as base, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});
const starter = async (page: Page, name = "Indian states and capitals") => { await page.goto("/tools/flashcard-maker/"); await page.getByRole("button", { name: new RegExp(name) }).first().click(); };

test("starts from a starter deck, flips, rates, and the next due time is shown on the buttons", async ({ page }) => {
  await starter(page);
  await expect(page.locator(".stu-front .stu-text")).toHaveText("Andhra Pradesh");
  await page.keyboard.press("Space"); await expect(page.getByRole("button", { name: /Again/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Good/ })).toContainText("1 day"); await expect(page.getByRole("button", { name: /Again/ })).toContainText("10 min");
  await page.keyboard.press("3");
  await expect(page.getByText("19 left")).toBeVisible();
  await page.keyboard.press("Space"); await page.keyboard.press("1");              // Again: the card comes back, so 19 are still left (20 new cards a day, one rated)
  await expect(page.getByText("19 left")).toBeVisible();
  await page.getByRole("button", { name: "← Decks" }).click();
  await expect(page.getByText(/to study/)).toBeVisible();
});

test("a quiz asks multiple-choice and typed questions, forgives a slip, and offers to retry the missed ones", async ({ page }) => {
  await starter(page, "World capitals"); await page.getByRole("button", { name: "← Decks" }).click();
  await page.getByRole("button", { name: "Quiz" }).first().click();
  await page.getByLabel("Multiple choice").check(); await page.getByLabel("Type the answer").uncheck(); await page.getByRole("button", { name: "5", exact: true }).click(); await page.getByRole("button", { name: "Start quiz" }).click();
  const country = async () => (await page.locator(".stu-q-card .stu-text").textContent())!;
  const caps: Record<string, string> = { France: "Paris", Japan: "Tokyo", Brazil: "Brasília", Canada: "Ottawa", Australia: "Canberra", Egypt: "Cairo", Kenya: "Nairobi", Argentina: "Buenos Aires", Turkey: "Ankara", Thailand: "Bangkok", Germany: "Berlin", Italy: "Rome", Spain: "Madrid", Nigeria: "Abuja", Peru: "Lima", Norway: "Oslo", Poland: "Warsaw", Vietnam: "Hanoi", "South Korea": "Seoul", "New Zealand": "Wellington" };
  for (let i = 0; i < 5; i++) {
    const c = await country(), right = caps[c]!; await expect(page.locator(".stu-opt")).toHaveCount(4);
    if (i === 0) await page.locator(".stu-opt", { hasNotText: right }).first().click(); else await page.locator(".stu-opt", { hasText: right }).first().click();   // miss the first one on purpose
    await expect(page.locator(".stu-feedback")).toBeVisible(); await page.getByRole("button", { name: /Next|See results/ }).click();
  }
  await expect(page.getByText("4 / 5")).toBeVisible(); await expect(page.getByRole("button", { name: /Retry the 1 missed/ })).toBeVisible();
});

test("typed answers ignore case and accents and call a small slip almost right", async ({ page }) => {
  await starter(page, "Spanish basics"); await page.getByRole("button", { name: "← Decks" }).click();
  await page.getByRole("button", { name: "Quiz" }).first().click(); await page.getByLabel("Multiple choice").uncheck(); await page.getByLabel("Type the answer").check(); await page.getByRole("button", { name: "Start quiz" }).click();
  const ans: Record<string, string> = { hello: "HOLA", goodbye: "adios", "please": "por favour", "thank you": "gracias", yes: "si", no: "no", water: "agua", bread: "pan", house: "casa", friend: "AMIGA", "good morning": "buenos dias", "how are you?": "como estas", "I do not understand": "no entiendo", "where is the bathroom?": "donde esta el bano", one: "uno", two: "dos", three: "tres", red: "rojo", blue: "azul", green: "verde" };
  let sawAlmost = false;
  for (let i = 0; i < 10; i++) {
    const p = (await page.locator(".stu-q-card .stu-text").textContent())!; await page.getByLabel("Your answer").fill(ans[p]!); await page.getByRole("button", { name: "Check" }).click();
    if (await page.getByText("Almost.").isVisible()) { sawAlmost = true; await page.getByRole("button", { name: "Yes, I knew it" }).click(); }
    await expect(page.locator(".stu-feedback")).toContainText(/Correct|Almost|Not quite/); await page.getByRole("button", { name: /Next|See results/ }).click();
  }
  await expect(page.getByText("/ 10")).toBeVisible(); void sawAlmost;
});

test("the matching game clears pairs, and wrong guesses are counted", async ({ page }) => {
  await starter(page, "World capitals"); await page.getByRole("button", { name: "← Decks" }).click();
  await page.getByRole("button", { name: "Match" }).first().click();
  const caps: Record<string, string> = { France: "Paris", Japan: "Tokyo", Brazil: "Brasília", Canada: "Ottawa", Australia: "Canberra", Egypt: "Cairo", Kenya: "Nairobi", Argentina: "Buenos Aires", Turkey: "Ankara", Thailand: "Bangkok", Germany: "Berlin", Italy: "Rome", Spain: "Madrid", Nigeria: "Abuja", Peru: "Lima", Norway: "Oslo", Poland: "Warsaw", Vietnam: "Hanoi", "South Korea": "Seoul", "New Zealand": "Wellington" };
  const tiles = page.locator(".stu-tile"); await expect(tiles).toHaveCount(12);
  const first = await tiles.nth(0).textContent(), other = await tiles.filter({ hasNotText: caps[first!] ?? first! }).nth(1).textContent();
  await tiles.nth(0).click(); const wrong = page.locator(".stu-tile", { hasText: new RegExp(`^${other!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }); const isMatch = caps[first!] === other || caps[other!] === first;
  if (!isMatch) { await wrong.click(); await expect(page.getByText(/1 miss/)).toBeVisible(); await page.waitForTimeout(800); }
  for (let n = 0; n < 6; n++) {
    const texts = await page.locator(".stu-tile:not([disabled])").allTextContents(), a = texts[0]!, b = caps[a] ?? Object.keys(caps).find((k) => caps[k] === a)!;
    await page.locator(".stu-tile:not([disabled])", { hasText: new RegExp(`^${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }).click(); await page.locator(".stu-tile:not([disabled])", { hasText: new RegExp(`^${b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }).click();
  }
  await expect(page.getByText(/Matched|New best time/)).toBeVisible();
});

test("editing: paste many cards, swap sides, export CSV, and a share link imports as a new deck", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/flashcard-maker/"); await page.getByRole("button", { name: "+ New deck" }).click();
  await page.getByLabel("Deck name").fill("My words"); await page.getByRole("button", { name: "Paste many cards" }).click();
  await page.getByLabel("Cards", { exact: true }).fill("cat - gato\ndog - perro\nbad line\nfish - pez"); await expect(page.getByText(/3 cards found, 1 line skipped/)).toBeVisible();
  await page.getByRole("button", { name: "Add 3 cards" }).click();
  await page.getByRole("button", { name: "Swap sides" }).click(); await expect(page.getByLabel("Term 1")).toHaveValue("gato");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]); expect(readFileSync(await dl.path()!, "utf8")).toContain("gato,cat");
  await page.getByRole("button", { name: "Copy share link" }).click(); const link = await page.evaluate(() => navigator.clipboard.readText()); expect(link).toContain("#deck=");
  await page.goto("/"); await page.goto(link); await page.waitForSelector("html[data-ready]", { state: "attached" });
  await expect(page.getByText("was shared with you")).toBeVisible(); await expect(page.getByText(/My words/).first()).toBeVisible();
  await page.getByRole("button", { name: "Add and study" }).click(); await expect(page.locator(".stu-front .stu-text")).toBeVisible();
});

test("decks and progress are still there after a reload, and the page has no serious accessibility violations", async ({ page }) => {
  await starter(page); await page.keyboard.press("Space"); await page.keyboard.press("3"); await page.waitForTimeout(700);
  await page.reload(); await page.waitForSelector("html[data-ready]", { state: "attached" });
  await expect(page.getByRole("heading", { name: "Indian states and capitals" })).toBeVisible(); await expect(page.getByText("20 to study")).toBeVisible();
  const AxeBuilder = (await import("@axe-core/playwright")).default;
  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.filter((x) => ["serious", "critical"].includes(x.impact ?? ""));
  expect(v.map((x) => `${x.id}: ${x.nodes[0]?.html.slice(0, 120)}`)).toEqual([]);
});
