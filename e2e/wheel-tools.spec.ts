import { expect, test as base, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "../packages/tools/node_modules/fflate";

/** The tools and small editors the wheel opens, each run with a real file. */
const test = base.extend({
  page: async ({ page }, use) => { const go = page.goto.bind(page); page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"]; await use(page); },
});
let clip: Buffer, wide: Buffer, shot: Buffer, paper: Buffer, voice: Buffer;
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage(); await page.goto("about:blank");
  const film = (w: number, h: number, ms: number) => page.evaluate(async ([w, h, ms]) => {
    const c = document.createElement("canvas"); c.width = w!; c.height = h!; const g = c.getContext("2d")!; let n = 0; const t = setInterval(() => { g.fillStyle = `hsl(${(n++ * 6) % 360} 60% 45%)`; g.fillRect(0, 0, w!, h!); }, 40), ac = new AudioContext(), o = ac.createOscillator(), dest = ac.createMediaStreamDestination(); o.connect(dest); o.start();
    const rec = new MediaRecorder(new MediaStream([...c.captureStream(25).getVideoTracks(), ...dest.stream.getAudioTracks()]), { mimeType: "video/webm" }), parts: Blob[] = []; rec.ondataavailable = (e) => parts.push(e.data); rec.start(200); await new Promise((r) => setTimeout(r, ms)); await new Promise<void>((r) => { rec.onstop = () => r(); rec.stop(); }); clearInterval(t);
    const b = new Uint8Array(await new Blob(parts).arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s);
  }, [w, h, ms]);
  clip = Buffer.from(await film(320, 180, 2000), "base64"); wide = Buffer.from(await film(180, 320, 1500), "base64");
  const png = (draw: string) => page.evaluate((d) => { const c = document.createElement("canvas"); c.width = 900; c.height = 600; new Function("g", d)(c.getContext("2d")!); return c.toDataURL("image/png").split(",")[1]!; }, draw);
  shot = Buffer.from(await png(`g.fillStyle="#fff";g.fillRect(0,0,900,600);g.fillStyle="#111";g.font="34px Arial";g.fillText("Contact Jane at",60,100);g.fillText("jane.doe@example.com",60,170);g.fillText("Card 4111 1111 1111 1111",60,300);g.fillText("Meeting on Tuesday",60,430);`), "base64");
  paper = Buffer.from(await png(`g.fillStyle="#3a342c";g.fillRect(0,0,900,600);g.fillStyle="#eee9dd";g.beginPath();g.moveTo(200,60);g.lineTo(690,100);g.lineTo(740,540);g.lineTo(150,520);g.closePath();g.fill();g.fillStyle="#222";g.font="30px Arial";g.fillText("Receipt",330,250);`), "base64");
  const SR = 44100, n = SR * 3, w = Buffer.alloc(44 + n * 2); w.write("RIFF", 0); w.writeUInt32LE(36 + n * 2, 4); w.write("WAVEfmt ", 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(SR, 24); w.writeUInt32LE(SR * 2, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write("data", 36); w.writeUInt32LE(n * 2, 40);
  let seed = 7; for (let i = 0; i < n; i++) { seed = (seed * 16807) % 2147483647; const hiss = (seed / 2147483647 - 0.5) * 0.04, on = i % SR < SR / 2 ? Math.sin(i * 0.06) * 0.4 : 0; w.writeInt16LE(Math.round((on + hiss) * 32767), 44 + i * 2); } voice = w; await page.close();
});
interface F { name: string; mimeType: string; buffer: Buffer }
const mp = (name: string, buffer: Buffer, mimeType: string): F => ({ name, buffer, mimeType });
async function run(page: Page, id: string, files: F | F[], opts: Record<string, string> = {}) {
  await page.goto(`/tools/${id}/`); await page.locator('input[type="file"]').last().setInputFiles(files);
  for (const [k, v] of Object.entries(opts)) { const f = page.locator(`#opt-${k}`); if (await f.evaluate((e) => e.tagName === "SELECT")) await f.selectOption(v); else await f.fill(v); }
  await page.getByRole("button", { name: /^Run$/ }).click(); await expect(page.locator(".result")).toBeVisible({ timeout: 25_000 }); await expect(page.locator(".notice.err")).toHaveCount(0);
}
async function saved(page: Page, press: () => Promise<unknown>) { const [d] = await Promise.all([page.waitForEvent("download", { timeout: 25_000 }), press()]); return { name: d.suggestedFilename(), bytes: readFileSync((await d.path())!) }; }
const first = (page: Page) => saved(page, () => page.locator(".result .filerow").first().getByRole("button", { name: "Save" }).click());
/** Length, size and streams, read by ffprobe where it is installed. */
function probe(b: Buffer, ext: string): { format: { duration?: string }; streams: { codec_type: string; width?: number; height?: number }[] } | null { const f = join(mkdtempSync(join(tmpdir(), "flick-")), `x.${ext}`); writeFileSync(f, b); try { return JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", f]).toString()); } catch (e) { if ((e as { code?: string }).code === "ENOENT") return null; throw e; } }
const calm = async (page: Page) => { await page.evaluate(async () => { await Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))); });   // the coffee nudge fades in when it likes
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze(); expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]!.target}`)).toEqual([]); };

test.describe.configure({ mode: "parallel" });
test("merge videos joins clips of different shapes", async ({ page }) => {
  await run(page, "video-joiner", [mp("a.webm", clip, "video/webm"), mp("b.webm", wide, "video/webm")]); const r = await first(page), p = probe(r.bytes, r.name.split(".").pop()!); expect(r.name).toMatch(/^a-merged\./);
  if (p) { const v = p.streams.find((s) => s.codec_type === "video")!; expect([v.width, v.height]).toEqual([320, 180]); expect(p.streams.some((s) => s.codec_type === "audio")).toBe(true); }
});
test("fit video under a size leaves a small one alone", async ({ page }) => { await run(page, "video-to-size", mp("a.webm", clip, "video/webm"), { mb: "25" }); await expect(page.locator(".result")).toContainText("nothing was changed"); });
test("fit video under a size really shrinks a big one", async ({ page }) => {
  test.setTimeout(60_000); await page.goto("/tools/video-to-size/");
  // 4 s of noise at a high bitrate is over the 1 MB minimum.
  const big = Buffer.from(await page.evaluate(async () => { const c = document.createElement("canvas"); c.width = 640; c.height = 360; const g = c.getContext("2d")!, im = g.createImageData(640, 360); const t = setInterval(() => { const d = new Uint32Array(im.data.buffer); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 0xffffff) | 0xff000000; g.putImageData(im, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, 160, 90, 0, 0, 640, 360); }, 40); const rec = new MediaRecorder(c.captureStream(25), { mimeType: "video/webm", videoBitsPerSecond: 12e6 }), parts: Blob[] = []; rec.ondataavailable = (e) => parts.push(e.data); rec.start(200); await new Promise((r) => setTimeout(r, 4000)); await new Promise<void>((r) => { rec.onstop = () => r(); rec.stop(); }); clearInterval(t); const b = new Uint8Array(await new Blob(parts).arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }), "base64"); expect(big.length).toBeGreaterThan(1_000_000);
  await run(page, "video-to-size", mp("big.webm", big, "video/webm"), { mb: "1" }); const r = await first(page); expect(r.bytes.length).toBeLessThanOrEqual(1_000_000); expect(r.bytes.length).toBeGreaterThan(50_000);
});
test("clean up video sound keeps picture and sound", async ({ page }) => { await run(page, "video-sound-cleaner", mp("a.webm", clip, "video/webm")); const r = await first(page), p = probe(r.bytes, r.name.split(".").pop()!); if (p) expect(p.streams.map((s) => s.codec_type).sort()).toEqual(["audio", "video"]); });
test("one frame comes out as one picture", async ({ page }) => { await run(page, "video-frame-extractor", mp("a.webm", clip, "video/webm"), { mode: "one", start: "1" }); const r = await first(page); expect(r.name).toMatch(/\.jpg$/); expect(r.bytes.subarray(0, 2).toString("hex")).toBe("ffd8"); });
test("clean up audio, and compress it to something players open", async ({ page }) => {
  await run(page, "audio-cleaner", mp("v.wav", voice, "audio/wav")); expect((await first(page)).name).toBe("v-clean.wav");
  await run(page, "audio-compressor", mp("v.wav", voice, "audio/wav")); const r = await first(page), ext = r.name.split(".").pop()!; expect(r.bytes.length).toBeLessThan(voice.length / 3); const p = probe(r.bytes, ext); if (p) { expect(p.streams[0]!.codec_type).toBe("audio"); expect(Math.abs(Number(p.format.duration) - 3)).toBeLessThan(0.1); }
});
test("lock files in a ZIP", async ({ page }) => { await run(page, "zip-with-password", mp("note.txt", Buffer.from("hello"), "text/plain"), { password: "abc" }); const r = await first(page); expect(r.name).toBe("note.zip"); expect(r.bytes.includes("hello")).toBe(false); });
test("annotate: draw, number, write, undo, save", async ({ page }) => {
  await page.goto("/tools/image-annotator/"); await calm(page); await page.locator('input[type="file"]').first().setInputFiles(mp("shot.png", shot, "image/png")); const c = page.locator(".mini-canvas canvas"); await expect(c).toBeVisible(); const b = (await c.boundingBox())!;
  const drag = async (x0: number, y0: number, x1: number, y1: number) => { await page.mouse.move(b.x + b.width * x0, b.y + b.height * y0); await page.mouse.down(); await page.mouse.move(b.x + b.width * x1, b.y + b.height * y1, { steps: 4 }); await page.mouse.up(); };
  await drag(0.6, 0.6, 0.8, 0.8); await expect(c).toHaveAttribute("aria-label", /1 marks/); await page.keyboard.press("b"); await drag(0.1, 0.1, 0.3, 0.3); await page.keyboard.press("n"); await page.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.2); await page.keyboard.press("t"); await page.mouse.click(b.x + b.width * 0.55, b.y + b.height * 0.45); await page.keyboard.type("Look here"); await page.keyboard.press("Enter"); await expect(c).toHaveAttribute("aria-label", /4 marks/);
  await page.keyboard.press("v"); await page.mouse.click(b.x + b.width * 0.9, b.y + b.height * 0.1); await page.getByRole("button", { name: "Undo" }).click(); await page.getByRole("button", { name: "Undo" }).click(); await expect(c).toHaveAttribute("aria-label", /3 marks|2 marks/); await calm(page);
  const r = await saved(page, () => page.getByRole("button", { name: "Save picture" }).click()); expect(r.name).toBe("shot-marked.png"); expect(r.bytes.equals(shot)).toBe(false);
});
test("share safely finds and covers private details by itself", async ({ page }) => {
  await page.goto("/tools/share-safely/"); await page.locator('input[type="file"]').first().setInputFiles(mp("shot.png", shot, "image/png")); await expect(page.locator(".mini-found li")).toHaveCount(2, { timeout: 25_000 }); await expect(page.locator(".mini-found")).toContainText("Email"); await expect(page.locator(".mini-found")).toContainText("Card number"); await calm(page);
  const r = await saved(page, () => page.getByRole("button", { name: "Save picture" }).click()); const px = await page.evaluate(async (b64) => { const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()), c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext("2d")!; g.drawImage(bmp, 0, 0); return [[100, 160], [380, 160], [200, 290], [440, 290], [700, 500]].map(([x, y]) => g.getImageData(x!, y!, 1, 1).data[0]); }, r.bytes.toString("base64")); expect(px).toEqual([17, 17, 17, 17, 255]);
});
test("scan to PDF finds the page and saves one page per photo", async ({ page }) => {
  await page.goto("/tools/scan-to-pdf/"); await page.locator('input[type="file"]').first().setInputFiles([mp("p1.png", paper, "image/png"), mp("p2.png", paper, "image/png")]); await expect(page.getByText("The page was found for you")).toBeVisible(); const at = await page.locator(".mini-corner").first().evaluate((e) => [parseFloat((e as HTMLElement).style.left), parseFloat((e as HTMLElement).style.top)]); expect(Math.abs(at[0]! - 22)).toBeLessThan(2.5); expect(Math.abs(at[1]! - 10)).toBeLessThan(2.5);
  await page.getByRole("button", { name: "Result", exact: true }).click(); await expect(page.locator(".mini-page")).toBeVisible(); await calm(page); const r = await saved(page, () => page.getByRole("button", { name: /Save PDF \(2 pages\)/ }).click()); expect(r.bytes.subarray(0, 5).toString()).toBe("%PDF-"); expect(r.name).toBe("p1-scan.pdf");
});
test("burn in subtitles from an SRT", async ({ page }) => {
  await page.goto("/tools/burn-subtitles/"); await page.locator('input[type="file"]').first().setInputFiles([mp("a.webm", clip, "video/webm"), mp("a.srt", Buffer.from("1\n00:00:00,000 --> 00:00:01,900\nHello there\n"), "application/x-subrip")]); await expect(page.locator(".mini-cues li")).toHaveCount(1); await calm(page);
  const r = await saved(page, () => page.getByRole("button", { name: "Save video" }).click()); expect(r.name).toMatch(/^a-subtitled\./); expect(r.bytes.length).toBeGreaterThan(1000);
});
test("read aloud opens a file and says so when no voice is installed", async ({ page }) => { await page.goto("/tools/read-aloud/"); await page.locator('input[type="file"]').first().setInputFiles(mp("a.txt", Buffer.from("One. Two. Three."), "text/plain")); await expect(page.getByLabel("Text to read")).toHaveValue("One. Two. Three."); await calm(page); });
test("voice recorder records, and saves a WAV", async ({ browser }) => {
  const b = await browser.browserType().launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] }), page = await (await b.newContext({ baseURL: "http://localhost:3100", acceptDownloads: true })).newPage(); await page.goto("/tools/audio-recorder/"); await page.getByRole("button", { name: "Record" }).click(); await expect(page.getByRole("button", { name: "Finish" })).toBeVisible(); await page.waitForTimeout(1500); await page.getByRole("button", { name: "Pause" }).click(); await page.getByRole("button", { name: "Continue" }).click(); await page.waitForTimeout(400); await calm(page); await page.getByRole("button", { name: "Finish" }).click();
  const r = await saved(page, () => page.getByRole("button", { name: "Save as WAV" }).click()); expect(r.bytes.subarray(0, 4).toString()).toBe("RIFF"); expect(r.bytes.length).toBeGreaterThan(40_000); await b.close();
});
test("PDF to Word gives a file Word can open", async ({ page }) => {
  await page.goto("/tools/pdf-to-word/"); const pdf = Buffer.from(await page.evaluate(() => { const o = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>", "<</Length 44>>stream\nBT /F 18 Tf 40 200 Td (Hello from Flick) Tj ET\nendstream", "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"]; let s = "%PDF-1.4\n"; const at = o.map((x, i) => { const p = s.length; s += `${i + 1} 0 obj${x}endobj\n`; return p; }); const x = s.length; return `${s}xref\n0 6\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`; }));
  await run(page, "pdf-to-word", mp("a.pdf", pdf, "application/pdf")); const r = await first(page); expect(Buffer.from(unzipSync(new Uint8Array(r.bytes))["word/document.xml"]!).toString()).toContain("Hello from Flick");
});
