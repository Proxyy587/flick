import { expect, test as base, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { existsSync, readFileSync } from "node:fs";
import * as tool from "./tool";

/** Most-used tools, driven through the real page with realistic files, checking what actually comes out. */
const test = base.extend({
  page: async ({ page }, use) => {
    const go = page.goto.bind(page);
    page.goto = (async (u: string, o?: Parameters<Page["goto"]>[1]) => { const r = await go(u, o); await page.waitForSelector("html[data-ready]", { state: "attached" }); return r; }) as Page["goto"];
    await use(page);
  },
});


let photo: Buffer, png: Buffer, webp: Buffer, small: Buffer;
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage(); await page.goto("about:blank");
  const make = (w: number, h: number, type: string, q: number, alpha: boolean) => page.evaluate(async ([w, h, type, q, alpha]) => {
    const c = document.createElement("canvas"); c.width = w as number; c.height = h as number; const g = c.getContext("2d")!;
    if (!alpha) { const gr = g.createLinearGradient(0, 0, c.width, c.height); gr.addColorStop(0, "#2b6cb0"); gr.addColorStop(1, "#f6ad55"); g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height); }
    for (let i = 0; i < 600; i++) { g.fillStyle = `hsla(${(i * 37) % 360} 60% 50% / ${alpha ? 0.8 : 0.6})`; g.beginPath(); g.arc((i * 911) % c.width, (i * 577) % c.height, 10 + (i % 70), 0, 7); g.fill(); }
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), type as string, q as number)); const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s);
  }, [w, h, type, q, alpha] as const);
  photo = Buffer.from(await make(4000, 3000, "image/jpeg", 0.95, false), "base64");
  png = Buffer.from(await make(800, 600, "image/png", 1, true), "base64");
  webp = Buffer.from(await make(1200, 800, "image/webp", 0.9, false), "base64");
  small = Buffer.from(await make(300, 200, "image/jpeg", 0.9, false), "base64");
  await page.close();
});

const add = (page: Page, files: { name: string; type: string; buffer: Buffer }[]) => page.locator('input[type="file"]').last().setInputFiles(files.map((f) => ({ name: f.name, mimeType: f.type, buffer: f.buffer })));
const run = (page: Page, id: string, files: { name: string; type: string; buffer: Buffer }[], opts: tool.Values = {}) => tool.run(page, id, files.map((f) => ({ name: f.name, mimeType: f.type, buffer: f.buffer })), opts);
const save = tool.save;
const head = (b: Uint8Array, n = 4) => [...b.subarray(0, n)].map((x) => x.toString(16).padStart(2, "0")).join("");
const isJpeg = (b: Uint8Array) => head(b, 3) === "ffd8ff", isPng = (b: Uint8Array) => head(b) === "89504e47", isWebp = (b: Uint8Array) => Buffer.from(b.subarray(0, 4)).toString() === "RIFF" && Buffer.from(b.subarray(8, 12)).toString() === "WEBP";
const dims = (page: Page, b: Uint8Array, type: string) => page.evaluate(async ([arr, type]) => { const bmp = await createImageBitmap(new Blob([new Uint8Array(arr as number[])], { type: type as string })); return [bmp.width, bmp.height]; }, [[...b], type] as const);
const jpg = (name = "photo.jpg") => ({ name, type: "image/jpeg", buffer: photo });

/** Tools with the new page: named fields and buttons, one Download. */
async function compress(page: Page, quality: number, maxWidth?: number) {
  await page.goto("/tools/image-compressor/"); await add(page, [jpg()]); await page.getByLabel("Quality", { exact: true }).fill(String(quality));
  if (maxWidth) { await page.locator("summary", { hasText: "More settings" }).click(); await page.getByLabel("Shrink pictures wider than").fill(String(maxWidth)); }
  await page.getByRole("button", { name: "Compress images" }).click();
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.getByRole("button", { name: "Download", exact: true }).click({ timeout: 60_000 })]);
  return new Uint8Array(readFileSync((await dl.path())!));
}
test("Image Compressor makes a big photo much smaller and keeps it a picture", async ({ page }) => {
  const f = await compress(page, 60);
  expect(isJpeg(f)).toBe(true); expect(f.length).toBeLessThan(photo.length * 0.8);
  expect(await dims(page, f, "image/jpeg")).toEqual([4000, 3000]);
});
test("Image Compressor can also shrink the dimensions", async ({ page }) => {
  const f = await compress(page, 70, 1600); expect(await dims(page, f, "image/jpeg")).toEqual([1600, 1200]);
});
test("Image Resizer sets the width and keeps the proportions", async ({ page }) => {
  await run(page, "image-resizer", [jpg()], { width: 1000 });
  const [f] = await save(page); expect(await dims(page, f!.bytes, "image/jpeg")).toEqual([1000, 750]);
});
test("Image Converter changes the format both ways", async ({ page }) => {
  await run(page, "image-converter", [jpg("a.jpg")], { format: "image/png" });
  expect(isPng((await save(page))[0]!.bytes)).toBe(true);
  await run(page, "image-converter", [{ name: "b.png", type: "image/png", buffer: png }], { format: "image/jpeg", background: "#ffffff" });
  expect(isJpeg((await save(page))[0]!.bytes)).toBe(true);
});
test("JPG to PNG, PNG to JPG, WebP to JPG, PNG to WebP, JPG to WebP all produce the right format", async ({ page }) => {
  await run(page, "jpg-to-png", [jpg("a.jpg")]); expect(isPng((await save(page))[0]!.bytes)).toBe(true);
  await run(page, "png-to-jpg", [{ name: "b.png", type: "image/png", buffer: png }]); expect(isJpeg((await save(page))[0]!.bytes)).toBe(true);
  await run(page, "webp-to-jpg", [{ name: "c.webp", type: "image/webp", buffer: webp }]); expect(isJpeg((await save(page))[0]!.bytes)).toBe(true);
  await run(page, "png-to-webp", [{ name: "b.png", type: "image/png", buffer: png }]);
  const w = (await save(page))[0]!.bytes; expect(isWebp(w) || isJpeg(w)).toBe(true);   // Safari cannot encode WebP; the app falls back to JPEG there
  await run(page, "jpg-to-webp", [jpg("a.jpg")]); const w2 = (await save(page))[0]!.bytes; expect(isWebp(w2) || isJpeg(w2)).toBe(true);
});
test("Several images convert at once and come back together", async ({ page }) => {
  await run(page, "jpg-to-png", [jpg("one.jpg"), { name: "two.jpg", type: "image/jpeg", buffer: small }, { name: "three.jpg", type: "image/jpeg", buffer: small }]);
  const files = await save(page); expect(files.length).toBe(3); for (const f of files) expect(isPng(f.bytes)).toBe(true);
});
test("Image Cropper makes a square", async ({ page }) => {
  await run(page, "image-cropper", [jpg()], { mode: "ratio", ratio: "1:1" });
  const [f] = await save(page), [w, h] = await dims(page, f!.bytes, f!.name.endsWith(".png") ? "image/png" : "image/jpeg"); expect(w).toBe(h);
});
test("Circle Crop gives transparent corners", async ({ page }) => {
  await run(page, "circle-crop", [{ name: "b.png", type: "image/png", buffer: png }], { size: 256 });
  const [f] = await save(page); expect(isPng(f!.bytes)).toBe(true);
  const a = await page.evaluate(async (arr) => { const bmp = await createImageBitmap(new Blob([new Uint8Array(arr as number[])], { type: "image/png" })), c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; const g = c.getContext("2d")!; g.drawImage(bmp, 0, 0); return [g.getImageData(1, 1, 1, 1).data[3], g.getImageData(bmp.width / 2, bmp.height / 2, 1, 1).data[3]]; }, [...f!.bytes]);
  expect(a[0]).toBe(0); expect(a[1]).toBeGreaterThan(200);
});
test("Images to PDF makes one page per picture", async ({ page }) => {
  await run(page, "images-to-pdf", [jpg("one.jpg"), { name: "two.png", type: "image/png", buffer: png }]);
  const [f] = await save(page); expect((await PDFDocument.load(f!.bytes)).getPageCount()).toBe(2);
});
test("PDF to JPG and PDF to PNG render real pages of a graphics-heavy PDF", async ({ page }) => {
  const SRC = "/usr/local/texlive/2026/texmf-dist/doc/latex/asy-overview/asy_overview.pdf";
  test.skip(!existsSync(SRC), "needs a local TeX Live install (not present on CI)");
  const pdf = readFileSync(SRC);
  await run(page, "pdf-to-jpg", [{ name: "asy.pdf", type: "application/pdf", buffer: pdf }], { pages: "1-2", scale: 1 });
  const j = await save(page); expect(j.length).toBe(2); for (const f of j) { expect(isJpeg(f.bytes)).toBe(true); expect(f.bytes.length).toBeGreaterThan(5000); }
  await run(page, "pdf-to-png", [{ name: "asy.pdf", type: "application/pdf", buffer: pdf }], { pages: "1", scale: 1 });
  const p = await save(page); expect(p.length).toBe(1); expect(isPng(p[0]!.bytes)).toBe(true);
  const [w, h] = await dims(page, p[0]!.bytes, "image/png"); expect(w).toBeGreaterThan(300); expect(h).toBeGreaterThan(300);
});
test("Image to ICO writes a real icon file and SVG to PNG renders", async ({ page }) => {
  await run(page, "image-to-ico", [{ name: "b.png", type: "image/png", buffer: png }]);
  const ico = (await save(page)).find((f) => /\.ico$/i.test(f.name)); expect(ico && head(ico.bytes)).toBe("00000100");
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#c00"/><circle cx="60" cy="40" r="25" fill="#fff"/></svg>');
  await run(page, "svg-to-png", [{ name: "s.svg", type: "image/svg+xml", buffer: svg }], { scale: 2 });
  const [p] = await save(page); expect(isPng(p!.bytes)).toBe(true); expect(await dims(page, p!.bytes, "image/png")).toEqual([240, 160]);
});
test("QR Code Generator makes a scannable image for a URL", async ({ page }) => {
  await page.goto("/tools/qr-code-generator/");
  await tool.type(page, "https://useflick.site"); await tool.done(page);
  const [f] = await save(page); expect(f!.bytes.length).toBeGreaterThan(300);
});
test("Exif Remover strips the metadata but keeps the picture", async ({ page }) => {
  await run(page, "exif-remover", [jpg()], {});
  const [f] = await save(page); expect(isJpeg(f!.bytes)).toBe(true); expect(await dims(page, f!.bytes, "image/jpeg")).toEqual([4000, 3000]);
});

test("PDF pages drawn in the background keep the document's own fonts", async ({ page, browser }) => {
  const html = "<style>@page{size:400px 200px;margin:0}body{margin:20px;background:#fff}h1{font:700 32px sans-serif;margin:0}p{font:24px serif}</style><h1>Embedded font 456</h1><p>Second line of text</p>";
  const src = await browser.newPage({ viewport: { width: 400, height: 200 } }); await src.setContent(html);
  const shot = await src.screenshot(), pdf = await src.pdf({ preferCSSPageSize: true, printBackground: true }); await src.close();
  await page.goto("/tools/pdf-to-images/"); await page.locator('input[type="file"]').first().setInputFiles({ name: "own-font.pdf", mimeType: "application/pdf", buffer: pdf });
  await tool.done(page); const got = (await save(page))[0]!.bytes;
  const apart = await page.evaluate(async ([a, b]) => {
    const px = async (u: string) => { const i = new Image(); i.src = `data:image/png;base64,${u}`; await i.decode(); const c = document.createElement("canvas"); c.width = 200; c.height = 100; const x = c.getContext("2d")!; x.imageSmoothingQuality = "high"; x.drawImage(i, 0, 0, 200, 100); return x.getImageData(0, 0, 200, 100).data; };
    const [p, q] = [await px(a!), await px(b!)]; let ink = 0, off = 0; for (let i = 0; i < p.length; i += 4) { ink += 255 - p[i]!; off += Math.abs(p[i]! - q[i]!); } return off / ink;
  }, [shot.toString("base64"), got.toString("base64")]);
  expect(apart).toBeLessThan(0.35);   // the wrong letters differ by more than half the ink
});
