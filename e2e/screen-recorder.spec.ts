import { expect, test as base, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});

/** A headless browser has no screen to share, so the picker is replaced by an animated canvas that plays the part of the screen. */
const fakeScreen = () => {
  navigator.mediaDevices.getDisplayMedia = async () => {
    const c = document.createElement("canvas"); c.width = 640; c.height = 360; const g = c.getContext("2d")!; let n = 0;
    const draw = () => { g.fillStyle = `hsl(${(n * 4) % 360} 60% 50%)`; g.fillRect(0, 0, 640, 360); g.fillStyle = "#fff"; g.font = "40px sans-serif"; g.fillText(`frame ${n++}`, 40, 190); };
    draw(); setInterval(draw, 50); return c.captureStream(20);
  };
};

test("records, pauses, stops, and offers a playable download with a known length", async ({ page }) => {
  await page.addInitScript(fakeScreen);
  await page.goto("/tools/screen-recorder/");
  await page.getByText("More settings").click(); await page.getByLabel("Countdown").selectOption("0");
  await page.getByLabel("Computer audio", { exact: false }).uncheck();
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Pause" }).click(); await expect(page.getByText("Paused")).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Stop and save" }).click();
  await expect(page.getByRole("heading", { name: "Your recording" })).toBeVisible({ timeout: 15_000 });
  const dur = await page.locator("video.rec-video").evaluate((v: HTMLVideoElement) => new Promise<number>((res) => { const done = () => res(v.duration); if (v.readyState >= 1) done(); else v.addEventListener("loadedmetadata", done, { once: true }); }));
  expect(Number.isFinite(dur)).toBe(true); expect(dur).toBeGreaterThan(1.5); expect(dur).toBeLessThan(6);
  await page.getByLabel("File name").fill("my demo");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^my demo\.(webm|mp4)$/);
  const bytes = readFileSync(await dl.path()!); expect(bytes.length).toBeGreaterThan(2000);
  const sig = bytes.subarray(0, 4).toString("hex"); expect(sig === "1a45dfa3" || bytes.subarray(4, 8).toString() === "ftyp").toBe(true);
  await page.getByRole("button", { name: "Record again" }).click(); await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();
});

/** A blue "screen", a pure green "webcam" and a tone as the microphone: enough to check where the bubble lands and that sound is recorded. */
const fakeDevices = () => {
  navigator.mediaDevices.getDisplayMedia = async () => { const c = document.createElement("canvas"); c.width = 1280; c.height = 720; const g = c.getContext("2d")!; const d = () => { g.fillStyle = "#1a2a6c"; g.fillRect(0, 0, 1280, 720); g.fillStyle = "#fff"; g.fillRect((Date.now() / 10) % 1200, 300, 80, 80); }; d(); setInterval(d, 40); return c.captureStream(25); };
  navigator.mediaDevices.getUserMedia = async (cs?: MediaStreamConstraints) => {
    if (cs?.video) { const c = document.createElement("canvas"); c.width = c.height = 480; const g = c.getContext("2d")!; const d = () => { g.fillStyle = "#00ff00"; g.fillRect(0, 0, 480, 480); g.fillStyle = "#00dd00"; g.fillRect(0, (Date.now() / 5) % 480, 480, 4); }; d(); setInterval(d, 40); return c.captureStream(25); }
    const ac = new AudioContext(), o = ac.createOscillator(), dest = ac.createMediaStreamDestination(); o.connect(dest); o.start(); return dest.stream;
  };
};

test("a webcam bubble lands in the chosen corner and the size cap applies", async ({ page }) => {
  await page.addInitScript(fakeDevices);
  await page.goto("/record-screen-and-webcam/");
  await page.getByText("More settings").click(); await page.getByLabel("Countdown").selectOption("0"); await page.getByLabel("Computer audio", { exact: false }).uncheck();
  await page.getByLabel("Microphone").check(); await page.getByLabel("Show my face in a bubble").check();
  await page.getByRole("button", { name: "Top right" }).click(); await page.locator(".rec-selects select").nth(1).selectOption("360");
  await page.getByRole("button", { name: "Start recording" }).click(); await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await page.waitForTimeout(2000); await page.getByRole("button", { name: "Stop and save" }).click();
  await expect(page.getByRole("heading", { name: "Your recording" })).toBeVisible({ timeout: 15_000 });
  const r = await page.locator("video.rec-video").evaluate(async (v: HTMLVideoElement) => {
    await new Promise<void>((res) => (v.readyState >= 1 ? res() : v.addEventListener("loadedmetadata", () => res(), { once: true })));
    v.currentTime = 1; await new Promise<void>((res) => v.addEventListener("seeked", () => res(), { once: true }));
    const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; const g = c.getContext("2d")!; g.drawImage(v, 0, 0);
    const px = (x: number, y: number) => [...g.getImageData(x, y, 1, 1).data];
    return { w: v.videoWidth, h: v.videoHeight, bubble: px(Math.round(v.videoWidth - 79 - 11 + 40), 51), corner: px(10, v.videoHeight - 10) };
  });
  expect(r.h).toBe(360); expect(r.w).toBe(640);
  expect(r.bubble[1]!).toBeGreaterThan(180); expect(r.bubble[0]!).toBeLessThan(90);            // green: the webcam, top right
  expect(r.corner[2]!).toBeGreaterThan(r.corner[1]!);                                          // bottom left is still the blue screen
  expect(await page.textContent(".rec-meta")).toContain("640×360");
});

test("cancelling while the browser asks what to share returns to the setup", async ({ page }) => {
  await page.addInitScript(() => { navigator.mediaDevices.getDisplayMedia = () => new Promise(() => {}); });
  await page.goto("/tools/screen-recorder/");
  await page.getByRole("button", { name: "Start recording" }).click(); await expect(page.getByText("Waiting for you to choose")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click(); await expect(page.getByRole("button", { name: "Start recording" })).toBeEnabled();
});

test("discarding a recording returns to the setup, and the settings are remembered", async ({ page }) => {
  await page.addInitScript(fakeScreen);
  await page.goto("/screen-recorder/");
  await page.getByText("More settings").click(); await page.getByLabel("Countdown").selectOption("0"); await page.getByRole("button", { name: "Small file" }).click();
  await page.getByRole("button", { name: "Start recording" }).click(); await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Discard" }).click(); await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();
  await page.reload(); await page.waitForSelector("html[data-ready]", { state: "attached" });
  await expect(page.getByRole("button", { name: "Small file" })).toHaveAttribute("aria-pressed", "true");
});

test("a browser that cannot share the screen is told so plainly", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", { value: undefined, configurable: true }); });
  await page.goto("/tools/screen-recorder/");
  await expect(page.getByText("This browser cannot record the screen")).toBeVisible();
});

test("the setup screen has no serious accessibility violations", async ({ page }) => {
  await page.addInitScript(fakeScreen);
  const AxeBuilder = (await import("@axe-core/playwright")).default;
  await page.goto("/tools/screen-recorder/"); await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();
  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.filter((x) => ["serious", "critical"].includes(x.impact ?? ""));
  expect(v.map((x) => `${x.id}: ${x.nodes[0]?.html.slice(0, 100)}`)).toEqual([]);
});
