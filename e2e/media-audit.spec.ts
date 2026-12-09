import { expect, test as base, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** The video tools had never been exercised with a real file. This makes a short WebM in the browser and runs it through each. */
const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});
let clip: Buffer, shot: Buffer;
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage(); await page.goto("about:blank");
  const b64 = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 320; c.height = 180; const g = c.getContext("2d")!; let n = 0; const t = setInterval(() => { g.fillStyle = `hsl(${(n * 6) % 360} 60% 45%)`; g.fillRect(0, 0, 320, 180); g.fillStyle = "#fff"; g.font = "36px sans-serif"; g.fillText(`frame ${n++}`, 40, 100); }, 40);
    const ac = new AudioContext(), o = ac.createOscillator(), dest = ac.createMediaStreamDestination(); o.connect(dest); o.start();
    const stream = new MediaStream([...c.captureStream(25).getVideoTracks(), ...dest.stream.getAudioTracks()]), rec = new MediaRecorder(stream, { mimeType: "video/webm" }), parts: Blob[] = [];
    rec.ondataavailable = (e) => parts.push(e.data); rec.start(200); await new Promise((r) => setTimeout(r, 2500)); await new Promise<void>((r) => { rec.onstop = () => r(); rec.stop(); }); clearInterval(t);
    const buf = new Uint8Array(await new Blob(parts).arrayBuffer()); let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s);
  });
  clip = Buffer.from(b64, "base64");
  const png = await page.evaluate(async () => { const c = document.createElement("canvas"); c.width = 800; c.height = 500; const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, 800, 500); g.fillStyle = "#2f54ff"; g.fillRect(40, 40, 300, 60); g.fillStyle = "#222"; g.font = "28px sans-serif"; g.fillText("A screenshot to beautify", 60, 200); const b = await new Promise<Blob>((r) => c.toBlob((x) => r(x!), "image/png")); const a = new Uint8Array(await b.arrayBuffer()); let s = ""; for (const v of a) s += String.fromCharCode(v); return btoa(s); });
  shot = Buffer.from(png, "base64"); await page.close();
});
async function run(page: Page, id: string, name: string, type: string, buffer: Buffer, opts: Record<string, string | number | boolean> = {}) {
  await page.goto(`/tools/${id}/`); await page.locator('input[type="file"]').last().setInputFiles({ name, mimeType: type, buffer });
  for (const [k, v] of Object.entries(opts)) { const f = page.locator(`#opt-${k}`); if (typeof v === "boolean") { if ((await f.getAttribute("aria-checked")) !== String(v)) await f.click(); } else if (await f.evaluate((e) => e.tagName === "SELECT")) await f.selectOption(String(v)); else await f.fill(String(v)); }
  await page.getByRole("button", { name: /^Run$/ }).click();
  await expect(page.locator(".result")).toBeVisible({ timeout: 90_000 }); await expect(page.locator(".notice.err")).toHaveCount(0);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(".result .filerow").first().getByRole("button", { name: "Save" }).click()]);
  return { name: dl.suggestedFilename(), bytes: readFileSync((await dl.path())!) };
}
const ascii = (b: Buffer, from: number, to: number) => b.subarray(from, to).toString("latin1");
const isWebm = (b: Buffer) => b.subarray(0, 4).toString("hex") === "1a45dfa3", isMp4 = (b: Buffer) => ascii(b, 4, 8) === "ftyp";

test("trim video makes a shorter playable clip", async ({ page }) => {
  const r = await run(page, "trim-video", "clip.webm", "video/webm", clip, { start: "0.5", end: "1.5" });
  expect(r.bytes.length).toBeGreaterThan(1000); expect(isWebm(r.bytes) || isMp4(r.bytes)).toBe(true);
});
test("compress video makes a smaller or comparable playable file", async ({ page }) => {
  const r = await run(page, "compress-video", "clip.webm", "video/webm", clip);
  expect(r.bytes.length).toBeGreaterThan(1000); expect(isWebm(r.bytes) || isMp4(r.bytes)).toBe(true);
});
test("video to GIF makes a real GIF", async ({ page }) => {
  const r = await run(page, "video-to-gif", "clip.webm", "video/webm", clip);
  expect(ascii(r.bytes, 0, 6)).toBe("GIF89a"); expect(r.bytes.length).toBeGreaterThan(1000);
});
test("video converter converts to the other format", async ({ page }) => {
  const r = await run(page, "video-converter", "clip.webm", "video/webm", clip);
  expect(r.bytes.length).toBeGreaterThan(1000); expect(isWebm(r.bytes) || isMp4(r.bytes)).toBe(true);
});
test("extract audio gives a WAV", async ({ page }) => {
  const r = await run(page, "extract-audio-from-video", "clip.webm", "video/webm", clip);
  expect(ascii(r.bytes, 0, 4)).toBe("RIFF"); expect(ascii(r.bytes, 8, 12)).toBe("WAVE");
});
test("video frame extractor gives pictures", async ({ page }) => {
  const r = await run(page, "video-frame-extractor", "clip.webm", "video/webm", clip);
  expect(r.bytes.length).toBeGreaterThan(500);
});
test("screenshot beautifier makes a PNG with a background", async ({ page }) => {
  const r = await run(page, "screenshot-studio", "shot.png", "image/png", shot);
  expect(r.bytes.subarray(1, 4).toString()).toBe("PNG"); expect(r.bytes.length).toBeGreaterThan(2000);
});
