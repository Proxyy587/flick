import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/** The system wheel's own panels, with the Mac side mocked: nothing here touches this computer. SHOTS=<dir> also saves pictures. */
type Call = [string, { id?: string; arg?: unknown } | undefined];
const DATA: Record<string, unknown> = {
  "clip-history": { on: true, items: [{ id: 2, text: "Meeting moved to 3 pm" }, { id: 1, text: "https://example.com/report" }] },
  "mac-storage": { path: "~", parent: null, total: 494e9, free: 120e9, partial: false, items: [{ name: "Movies", path: "~/Movies", size: 82e9, dir: true }, { name: "Documents", path: "~/Documents", size: 31e9, dir: true }, { name: "disk.dmg", path: "~/disk.dmg", size: 4e9, dir: false }] },
  "mac-clean": [{ id: "caches", label: "App caches", detail: "Apps make these again when they need them.", size: 3.2e9, count: 40 }, { id: "logs", label: "Old logs", detail: "Records of past problems.", size: 12e6, count: 9 }],
  "mac-clean-run": "Moved 3.2 GB to the Trash.",
  apps: [{ name: "Sketchpad", path: "/Applications/Sketchpad.app", quarantined: true }, { name: "Notes Plus", path: "/Applications/Notes Plus.app", quarantined: false }],
  "app-details": { size: 210e6, running: false, leftovers: [{ name: "com.sketchpad", path: "~/Library/Caches/com.sketchpad", size: 8e6, dir: true }] },
  "app-uninstall": "Sketchpad is in the Trash.", "app-fix": "Done. Try opening Sketchpad again.",
  "mac-battery": [["Charge", "81%"], ["Maximum capacity", "91%"], ["Cycles", "212"], ["Condition", "Normal"]],
  "mac-wifi": ["Home", "Studio"], "wifi-password": "correct horse", "mac-net": [["Download", "212 Mbps"], ["Upload", "38 Mbps"]], "mac-disk": [["Write", "2900 MB/s"], ["Read", "3100 MB/s"]],
  "translate-languages": ["en", "de", "fr"], "transcribe-languages": ["en-US"], translate: "Guten Morgen", "sw-quit": "Asked 3 apps to quit", "sw-eject": "1 disk is safe to unplug", "clip-clear": "Clipboard cleared",
};
const IDS = ["clip-history", "clip-translate", "clip-clear", "sw-theme", "sw-eject", "sw-quit", "mac-storage", "mac-clean", "mac-uninstall", "mac-battery", "mac-login", "mac-wifi", "mac-net", "mac-disk", "mac-fix"];
async function start(page: Page) {
  await page.addInitScript(([ids, data]) => {
    Object.defineProperty(navigator, "platform", { get: () => "MacIntel" }); const w = window as unknown as Record<string, unknown>, calls: unknown[] = (w.__calls = []);
    w.__TAURI__ = { core: { invoke: async (c: string, a: { id?: string }) => { calls.push([c, a]); return c === "system_moves" ? ids : c === "take_pending" ? [] : c === "clipboard_text" ? "Good morning" : c === "system_run" ? ((data as Record<string, unknown>)[a.id!] ?? null) : null; } }, event: { listen: async () => () => {} } };
  }, [IDS, DATA] as const);
  await page.goto("/editor/"); await page.waitForSelector("html[data-ready]", { state: "attached" }); await page.waitForTimeout(300);
}
/** Opens a move the way a person who knows its name does: open the wheel, type, Enter. */
async function open(page: Page, words: string) {
  await page.evaluate(() => window.dispatchEvent(new Event("flick:system-wheel"))); await expect(page.locator(".wheel").last()).toBeVisible(); await page.waitForTimeout(250);
  await page.keyboard.type(words); await expect(page.locator(".wheel-find [aria-selected=true]")).toBeVisible(); await page.keyboard.press("Enter");
}
const ran = (page: Page) => page.evaluate(() => ((window as unknown as { __calls: Call[] }).__calls).filter((c) => c[0] === "system_run").map((c) => c[1]!.id));
async function look(page: Page, name: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme }); await page.waitForTimeout(350);
    const r = await new AxeBuilder({ page }).include("[role=dialog], [role=alertdialog]").withTags(["wcag2a", "wcag2aa"]).analyze(); expect(r.violations.map((v) => `${name} ${colorScheme} ${v.id}: ${v.nodes[0]!.target}`)).toEqual([]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${colorScheme}.png` });
  }
}
test.describe.configure({ mode: "parallel" }); test.use({ viewport: { width: 620, height: 620 } });

for (const [words, title, sees] of [["storage", "Storage", "374 GB used"], ["battery", "Battery", "91%"], ["history", "Clipboard history", "Meeting moved"]] as const)
  test(`panel: ${title}`, async ({ page }) => { await start(page); await open(page, words); const d = page.getByRole("dialog", { name: title }); await expect(d).toContainText(sees); await look(page, words); });
test("panel: the cleaner asks before it moves anything", async ({ page }) => {
  await start(page); await open(page, "cleaner"); const d = page.getByRole("dialog", { name: "Cleaner" }); await expect(d).toContainText("App caches"); await expect(d.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await d.getByRole("checkbox").first().check(); await d.locator(".btn-primary").click(); expect(await ran(page)).not.toContain("mac-clean-run"); await look(page, "cleaner"); await d.getByRole("button", { name: /^Yes, move/ }).click(); await expect(d).toContainText("Moved 3.2 GB");
});
test("panel: uninstall shows every file first", async ({ page }) => {
  await start(page); await open(page, "uninstall"); const d = page.getByRole("dialog", { name: "Uninstall an app" }); await d.getByRole("button", { name: "Sketchpad" }).click(); await expect(d).toContainText("com.sketchpad"); expect(await ran(page)).not.toContain("app-uninstall"); await look(page, "uninstall"); await d.getByRole("button", { name: "Move to the Trash" }).click(); await expect(d).toContainText("is in the Trash");
});
test("panel: fixing an app offers only held apps and explains the flag", async ({ page }) => {
  await start(page); await open(page, "damaged"); const d = page.getByRole("dialog", { name: "Fix a damaged app" }); await expect(d.getByRole("button", { name: "Notes Plus" })).toHaveCount(0); await d.getByRole("button", { name: "Sketchpad" }).click(); await expect(d).toContainText("quarantine flag"); expect(await ran(page)).not.toContain("app-fix"); await look(page, "fix");
});
test("panel: Wi-Fi hides the password until asked", async ({ page }) => {
  await start(page); await open(page, "wi-fi"); const d = page.getByRole("dialog", { name: "Wi-Fi" }); await d.getByRole("button", { name: "Home" }).click(); await expect(d.getByRole("img", { name: /joins Home/ })).toBeVisible(); await expect(d).not.toContainText("correct horse"); await look(page, "wifi"); await d.getByRole("button", { name: "Show" }).click(); await expect(d).toContainText("correct horse");
});
test("panel: the network test says where data goes and waits for a press", async ({ page }) => {
  await start(page); await open(page, "network"); const d = page.getByRole("dialog", { name: "Network speed" }); await expect(d).toContainText("Apple’s servers"); expect(await ran(page)).not.toContain("mac-net"); await d.getByRole("button", { name: "Start test" }).click(); await expect(d).toContainText("212 Mbps"); await look(page, "network");
});
test("panel: translate works on the copied text", async ({ page }) => { await start(page); await open(page, "translate"); const d = page.getByRole("dialog", { name: "Translate" }); await expect(d).toContainText("Good morning"); await expect(d.getByRole("combobox")).toHaveValue("de"); await look(page, "translate"); });
for (const [words, id, button] of [["quit all", "sw-quit", "Quit all"], ["eject", "sw-eject", /Eject/], ["clear", "clip-clear", /Clear/]] as const)
  test(`asks first: ${words}`, async ({ page }) => { await start(page); await open(page, words); const b = page.getByRole("button", { name: button }).last(); await expect(b).toBeVisible(); expect(await ran(page)).not.toContain(id); await look(page, id); await b.click(); await expect.poll(() => ran(page)).toContain(id); });
