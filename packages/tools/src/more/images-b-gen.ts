/** Pure generators, mockup frames, icon sets and sprite packing for images-b. No DOM. */
import { ToolError, type OutputFile } from "@flick/core";
import {
  addBorderFrame, buildIco, circleCrop, colorHex, composite, containResize, coverResize, cropToRatio, drawLine, dropShadow, encodePng, fillCircle, fillRRect, flatten, makeBitmap,
  parseColor, resize, roundCorners, rrCoverage, type Bitmap, type RGBA, type TextJob,
} from "./images-b-core";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const stem = (n: string) => n.replace(/\.[^.]+$/, "");
export const safeStem = (n: string) => stem(n).replace(/[^\p{L}\p{N}._ -]+/gu, "_").replace(/^\.+/, "").trim() || "image";
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "item";
export const pngFile = (name: string, b: Bitmap): OutputFile => ({ name, mime: "image/png", bytes: encodePng(b) });
export const dataUri = (bytes: Uint8Array, mime: string) => {
  let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
};

/* ------------------------------ SVG helpers ------------------------------ */

function svgLen(v: string | undefined): number | null {
  if (!v) return null;
  const m = /^\s*(\d*\.?\d+)\s*(px|pt|pc|in|cm|mm)?\s*$/i.exec(v);
  if (!m) return null;
  return +m[1]! * ({ pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4 } as Record<string, number>)[(m[2] ?? "").toLowerCase()]! || +m[1]!;
}
const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag)?.slice(2, 4).find((x) => x !== undefined);
export function svgSize(svg: string): [number, number] {
  const tag = /<svg\b[^>]*>/i.exec(svg)?.[0];
  if (!tag) throw new ToolError("That does not look like SVG. It should start with <svg ...>.");
  const w = svgLen(attr(tag, "width")), h = svgLen(attr(tag, "height")), vb = attr(tag, "viewBox")?.trim().split(/[\s,]+/).map(Number);
  const vw = vb && vb.length === 4 && vb[2]! > 0 && vb[3]! > 0 ? vb : null;
  if (w && h) return [w, h];
  if (vw) { const r = vw[3]! / vw[2]!; if (w) return [w, w * r]; if (h) return [h / r, h]; return [vw[2]!, vw[3]!]; }
  return [w ?? 300, h ?? 150];
}
/** Force explicit size, a viewBox and the SVG namespace on the root tag so it rasterises at any size. */
export function normalizeSvg(svg: string, w: number, h: number): string {
  const tag = /<svg\b[^>]*>/i.exec(svg)?.[0];
  if (!tag) throw new ToolError("That does not look like SVG. It should start with <svg ...>.");
  const [ow, oh] = svgSize(svg), hadVb = /\sviewBox\s*=/i.test(tag), hadNs = /\sxmlns\s*=/i.test(tag);
  let t = tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, "");
  const self = t.endsWith("/>");
  t = t.slice(0, self ? -2 : -1).trimEnd();
  t += `${hadVb ? "" : ` viewBox="0 0 ${+ow.toFixed(3)} ${+oh.toFixed(3)}"`}${hadNs ? "" : ' xmlns="http://www.w3.org/2000/svg"'} width="${Math.round(w)}" height="${Math.round(h)}"${self ? "/>" : ">"}`;
  return svg.replace(tag, () => t);
}

/* ------------------------------ mockups ------------------------------ */

export interface Mockup { bitmap: Bitmap; texts: TextJob[]; radius: number }
const fillRect = (b: Bitmap, x: number, y: number, w: number, h: number, c: RGBA) => fillRRect(b, x, y, w, h, 0, c);

export function browserMockup(shot: Bitmap, o: { theme: "light" | "dark"; url: string }): Mockup {
  const u = Math.min(3, Math.max(0.7, shot.w / 1100)), bar = Math.round(46 * u), W = shot.w, H = bar + shot.h, dark = o.theme === "dark";
  const win = makeBitmap(W, H), r = Math.round(10 * u), barC: RGBA = dark ? [43, 45, 49, 255] : [233, 234, 237, 255];
  fillRect(win, 0, 0, W, bar, barC);
  composite(win, shot, 0, bar);
  fillRect(win, 0, bar - 1, W, 1, dark ? [0, 0, 0, 90] : [0, 0, 0, 40]);
  (["#ff5f57", "#febc2e", "#28c840"] as const).forEach((c, i) => fillCircle(win, 18 * u + i * 20 * u, bar / 2, 6 * u, parseColor(c)));
  const px = Math.round(90 * u), pw = W - px - Math.round(24 * u), ph = Math.round(28 * u), texts: TextJob[] = [];
  if (pw > 60 * u) {
    fillRRect(win, px, (bar - ph) / 2, pw, ph, ph / 2, dark ? [27, 28, 31, 255] : [255, 255, 255, 255]);
    if (o.url.trim()) texts.push({ text: o.url.trim(), x: px + 14 * u, y: bar / 2, size: 13 * u, color: dark ? "#b8bcc4" : "#5f6368", baseline: "middle", align: "left" });
  }
  return { bitmap: roundCorners(win, r), texts, radius: r };
}
export function macosMockup(shot: Bitmap, o: { theme: "light" | "dark"; title: string }): Mockup {
  const u = Math.min(3, Math.max(0.7, shot.w / 1100)), bar = Math.round(40 * u), W = shot.w, dark = o.theme === "dark";
  const win = makeBitmap(W, bar + shot.h), r = Math.round(10 * u);
  fillRect(win, 0, 0, W, bar, dark ? [46, 46, 46, 255] : [232, 232, 232, 255]);
  composite(win, shot, 0, bar);
  fillRect(win, 0, bar - 1, W, 1, dark ? [0, 0, 0, 120] : [0, 0, 0, 36]);
  (["#ff5f57", "#febc2e", "#28c840"] as const).forEach((c, i) => fillCircle(win, 20 * u + i * 20 * u, bar / 2, 6.5 * u, parseColor(c)));
  const texts: TextJob[] = o.title.trim() ? [{ text: o.title.trim(), x: W / 2, y: bar / 2, size: 13 * u, color: dark ? "#d0d0d0" : "#4d4d4d", baseline: "middle", align: "center", weight: "600" }] : [];
  return { bitmap: roundCorners(win, r), texts, radius: r };
}
export function windowsMockup(shot: Bitmap, o: { theme: "light" | "dark"; title: string }): Mockup {
  const u = Math.min(3, Math.max(0.7, shot.w / 1100)), bar = Math.round(34 * u), W = shot.w, dark = o.theme === "dark";
  const win = makeBitmap(W, bar + shot.h), r = Math.round(8 * u), ink: RGBA = dark ? [240, 240, 240, 255] : [26, 26, 26, 255];
  fillRect(win, 0, 0, W, bar, dark ? [32, 32, 32, 255] : [243, 243, 243, 255]);
  composite(win, shot, 0, bar);
  const bw = 46 * u, cy = bar / 2, lw = Math.max(1, u), s = 5 * u;
  const xs = [W - bw * 2.5, W - bw * 1.5, W - bw * 0.5]; // minimise, maximise, close centres
  fillRect(win, xs[0]! - s, cy, s * 2, lw, ink);
  fillRect(win, xs[1]! - s, cy - s, s * 2, lw, ink); fillRect(win, xs[1]! - s, cy + s - lw, s * 2, lw, ink); fillRect(win, xs[1]! - s, cy - s, lw, s * 2, ink); fillRect(win, xs[1]! + s - lw, cy - s, lw, s * 2, ink);
  drawLine(win, xs[2]! - s, cy - s, xs[2]! + s, cy + s, lw, ink); drawLine(win, xs[2]! - s, cy + s, xs[2]! + s, cy - s, lw, ink);
  const texts: TextJob[] = o.title.trim() ? [{ text: o.title.trim(), x: 14 * u, y: cy, size: 12 * u, color: dark ? "#e8e8e8" : "#1a1a1a", baseline: "middle", align: "left" }] : [];
  return { bitmap: roundCorners(win, r), texts, radius: r };
}
export const PHONE_COLORS: Record<string, { body: string; edge: string }> = {
  black: { body: "#111214", edge: "#3a3c40" }, silver: { body: "#d9dbdf", edge: "#f4f5f7" }, titanium: { body: "#8c8a85", edge: "#b7b5b0" }, blue: { body: "#2d4a6b", edge: "#5d7ea3" },
};
export function phoneMockup(shot: Bitmap, o: { color: string }): Mockup {
  const W = shot.w, H = Math.round((W * 19.5) / 9), bz = Math.max(4, Math.round(W * 0.045)), BW = W + bz * 2, BH = H + bz * 2, R = Math.round(W * 0.17), ring = Math.max(1, Math.round(W * 0.006));
  const c = PHONE_COLORS[o.color] ?? PHONE_COLORS.black!, out = makeBitmap(BW, BH);
  fillRRect(out, 0, 0, BW, BH, R, parseColor(c.edge));
  fillRRect(out, ring, ring, BW - ring * 2, BH - ring * 2, R - ring, parseColor(c.body));
  fillRRect(out, bz - 2, bz - 2, W + 4, H + 4, Math.round(W * 0.125) + 2, [0, 0, 0, 255]);
  composite(out, roundCorners(coverResize(shot, W, H, 0), Math.round(W * 0.125)), bz, bz);
  fillRRect(out, (BW - W * 0.28) / 2, bz + W * 0.03, W * 0.28, W * 0.075, W * 0.0375, [0, 0, 0, 255]);
  return { bitmap: out, texts: [], radius: R };
}
export function laptopMockup(shot: Bitmap, o: { color: string }): Mockup {
  const W = shot.w, H = Math.round((W * 10) / 16), bz = Math.max(4, Math.round(W * 0.02)), top = Math.round(bz * 1.4), bot = Math.round(bz * 1.2);
  const lidW = W + bz * 2, lidH = H + top + bot, baseW = Math.round(lidW * 1.14), baseH = Math.max(6, Math.round(lidW * 0.03)), R = Math.round(W * 0.02);
  const metal = o.color === "space-gray" ? [[88, 90, 96], [52, 53, 57]] : [[222, 224, 228], [176, 180, 187]];
  const out = makeBitmap(baseW, lidH + baseH), lx = Math.round((baseW - lidW) / 2), ring = Math.max(1, Math.round(W * 0.004));
  fillRRect(out, lx, 0, lidW, lidH, [R, R, 0, 0], [...metal[1]!, 255] as RGBA);
  fillRRect(out, lx + ring, ring, lidW - ring * 2, lidH - ring, [Math.max(0, R - ring), Math.max(0, R - ring), 0, 0], [10, 10, 12, 255]);
  composite(out, shot.w === W && shot.h === H ? shot : coverResize(shot, W, H, 0), lx + bz, top);
  fillCircle(out, baseW / 2, top / 2 + ring / 2, Math.max(1, bz * 0.2), [42, 42, 46, 255]);
  fillRRect(out, 0, lidH, baseW, baseH, [0, 0, baseH, baseH], (_x, y) => { const t = (y - lidH) / baseH; return [0, 1, 2].map((i) => Math.round(metal[0]![i]! * (1 - t) + metal[1]![i]! * t)).concat(255) as RGBA; });
  fillRRect(out, (baseW - baseW * 0.14) / 2, lidH, baseW * 0.14, baseH * 0.5, [0, 0, baseH * 0.5, baseH * 0.5], [0, 0, 0, 55]);
  return { bitmap: out, texts: [], radius: 0 };
}
/** Drop a framed window on a padded, optionally coloured canvas with a soft shadow. */
export function presentMockup(m: Mockup, o: { padding: number; background: RGBA; shadow: boolean }): Mockup {
  const pad = Math.max(0, Math.round(o.padding));
  if (!pad && !o.shadow && !o.background[3]) return m;
  const { w, h } = m.bitmap, sh = o.shadow ? Math.max(8, Math.round(Math.min(w, h) * 0.04)) : 0, m2 = pad + Math.round(sh * 1.2);
  const out = makeBitmap(w + m2 * 2, h + m2 * 2, o.background);
  if (sh) dropShadow(out, m2, m2, w, h, m.radius, sh, sh / 2.5);
  composite(out, m.bitmap, m2, m2);
  return { bitmap: out, radius: m.radius, texts: m.texts.map((t) => ({ ...t, x: t.x + m2, y: t.y + m2 })) };
}

/* ------------------------------ icons ------------------------------ */

export function squareMaster(b: Bitmap): Bitmap { return cropToRatio(b, "1:1", 0.5); }

export function faviconSet(master: Bitmap, o: { background: RGBA | null; name: string; themeColor: string }): { files: OutputFile[]; html: string } {
  const sq = squareMaster(master), at = (n: number) => resize(sq, n, n), apple = flatten(at(180), o.background ?? [255, 255, 255, 255]);
  const p16 = at(16), p32 = at(32), p48 = at(48), a192 = at(192), a512 = at(512);
  const inner = resize(sq, 410, 410), mask = makeBitmap(512, 512, o.background ?? parseColor(o.themeColor));
  composite(mask, inner, 51, 51);
  const png = (n: string, b: Bitmap) => ({ name: n, mime: "image/png", bytes: encodePng(b) });
  const manifest = JSON.stringify({
    name: o.name, short_name: o.name, theme_color: o.themeColor, background_color: o.themeColor, display: "standalone",
    icons: [{ src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" }, { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" }, { src: "/maskable-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
  }, null, 2);
  const files: OutputFile[] = [
    { name: "favicon.ico", mime: "image/x-icon", bytes: buildIco([{ size: 16, png: encodePng(p16) }, { size: 32, png: encodePng(p32) }, { size: 48, png: encodePng(p48) }]) },
    png("favicon-16x16.png", p16), png("favicon-32x32.png", p32), png("apple-touch-icon.png", apple), png("android-chrome-192x192.png", a192), png("android-chrome-512x512.png", a512), png("maskable-512x512.png", mask),
    { name: "site.webmanifest", mime: "application/manifest+json", bytes: new TextEncoder().encode(manifest) },
  ];
  const html = [
    `<link rel="icon" href="/favicon.ico" sizes="48x48">`, `<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">`, `<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`, `<link rel="manifest" href="/site.webmanifest">`, `<meta name="theme-color" content="${esc(o.themeColor)}">`,
  ].join("\n");
  return { files, html };
}

export function graphemes(s: string, max: number): string[] {
  const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? [...new (Intl as unknown as { Segmenter: new (l?: string, o?: object) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter(undefined, { granularity: "grapheme" }).segment(s)].map((x) => x.segment) : Array.from(s);
  return seg.filter((c) => c.trim()).slice(0, max);
}
export type IconShape = "square" | "rounded" | "circle";
export function letterIcon(size: number, o: { text: string; background: RGBA; color: string; shape: IconShape }): Mockup {
  const g = graphemes(o.text, 3), n = g.length;
  if (!n) throw new ToolError("Type a letter, initials or an emoji first.");
  const b = makeBitmap(size, size), r = o.shape === "circle" ? size / 2 : o.shape === "rounded" ? size * 0.22 : 0;
  fillRRect(b, 0, 0, size, size, r, o.background);
  const fs = size * (n === 1 ? 0.62 : n === 2 ? 0.46 : 0.34);
  return { bitmap: b, radius: r, texts: [{ text: g.join(""), x: size / 2, y: size / 2 + fs * 0.04, size: fs, color: o.color, weight: "700", align: "center", baseline: "middle" }] };
}
export function letterIconSvg(o: { text: string; background: string; color: string; shape: IconShape; font?: string }): string {
  const g = graphemes(o.text, 3), n = g.length;
  if (!n) throw new ToolError("Type a letter, initials or an emoji first.");
  const fs = 64 * (n === 1 ? 0.62 : n === 2 ? 0.46 : 0.34), shape = o.shape === "circle" ? `<circle cx="32" cy="32" r="32" fill="${esc(o.background)}"/>` : `<rect width="64" height="64" rx="${o.shape === "rounded" ? 14 : 0}" fill="${esc(o.background)}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">${shape}<text x="32" y="33" text-anchor="middle" dominant-baseline="central" font-family="${{ serif: "Georgia, 'Times New Roman', serif", mono: "ui-monospace, Menlo, Consolas, monospace" }[o.font ?? ""] ?? "system-ui, -apple-system, 'Segoe UI', sans-serif"}" font-weight="700" font-size="${+fs.toFixed(1)}" fill="${esc(o.color)}">${esc(g.join(""))}</text></svg>\n`;
}

export const IOS_ICONS: { idiom: string; size: number; scale: number }[] = [
  { idiom: "iphone", size: 20, scale: 2 }, { idiom: "iphone", size: 20, scale: 3 }, { idiom: "iphone", size: 29, scale: 2 }, { idiom: "iphone", size: 29, scale: 3 },
  { idiom: "iphone", size: 40, scale: 2 }, { idiom: "iphone", size: 40, scale: 3 }, { idiom: "iphone", size: 60, scale: 2 }, { idiom: "iphone", size: 60, scale: 3 },
  { idiom: "ipad", size: 20, scale: 1 }, { idiom: "ipad", size: 20, scale: 2 }, { idiom: "ipad", size: 29, scale: 1 }, { idiom: "ipad", size: 29, scale: 2 },
  { idiom: "ipad", size: 40, scale: 1 }, { idiom: "ipad", size: 40, scale: 2 }, { idiom: "ipad", size: 76, scale: 1 }, { idiom: "ipad", size: 76, scale: 2 },
  { idiom: "ipad", size: 83.5, scale: 2 }, { idiom: "ios-marketing", size: 1024, scale: 1 },
];
export const ANDROID_ICONS: { dir: string; px: number }[] = [{ dir: "mipmap-mdpi", px: 48 }, { dir: "mipmap-hdpi", px: 72 }, { dir: "mipmap-xhdpi", px: 96 }, { dir: "mipmap-xxhdpi", px: 144 }, { dir: "mipmap-xxxhdpi", px: 192 }];

export function appIconFiles(master: Bitmap, o: { iosBackground: RGBA }): OutputFile[] {
  const sq = squareMaster(master), files: OutputFile[] = [], images: object[] = [], made = new Map<number, Bitmap>();
  const ios = (px: number) => { if (!made.has(px)) made.set(px, flatten(resize(sq, px, px), o.iosBackground)); return made.get(px)!; };
  for (const i of IOS_ICONS) {
    const px = Math.round(i.size * i.scale), filename = `icon-${i.size}@${i.scale}x-${i.idiom}.png`;
    files.push(pngFile(`ios/AppIcon.appiconset/${filename}`, ios(px)));
    images.push({ filename, idiom: i.idiom, scale: `${i.scale}x`, size: `${i.size}x${i.size}` });
  }
  files.push({ name: "ios/AppIcon.appiconset/Contents.json", mime: "application/json", bytes: new TextEncoder().encode(JSON.stringify({ images, info: { author: "gizmobit", version: 1 } }, null, 2)) });
  for (const a of ANDROID_ICONS) files.push(pngFile(`android/${a.dir}/ic_launcher.png`, resize(sq, a.px, a.px)));
  files.push(pngFile("android/play-store-icon-512.png", resize(sq, 512, 512)));
  return files;
}

/* ------------------------------ placeholders ------------------------------ */

export function parseSizeLine(s: string): [number, number] {
  const m = /^\s*(\d{1,5})\s*[x×*,\s]\s*(\d{1,5})\s*$/i.exec(s);
  if (!m) throw new ToolError(`"${s.trim()}" is not a size. Use something like 800x600.`);
  return [+m[1]!, +m[2]!];
}
export function placeholderFontSize(w: number, h: number, text: string) { return Math.max(8, Math.min(h * 0.22, (w * 0.8) / Math.max(1, text.length * 0.6))); }
export function placeholderSvg(w: number, h: number, o: { background: string; color: string; text: string; cross: boolean }): string {
  const fs = placeholderFontSize(w, h, o.text), line = `stroke="${esc(o.color)}" stroke-opacity="0.25" stroke-width="${Math.max(1, Math.round(Math.min(w, h) / 200))}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${esc(o.background)}"/>${o.cross ? `<path d="M0 0L${w} ${h}M${w} 0L0 ${h}" ${line}/>` : ""}<text x="${w / 2}" y="${h / 2}" text-anchor="middle" dominant-baseline="central" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="${+fs.toFixed(1)}" fill="${esc(o.color)}">${esc(o.text)}</text></svg>\n`;
}
export function placeholderBitmap(w: number, h: number, o: { background: RGBA; color: string; text: string; cross: boolean }): Mockup {
  const b = makeBitmap(w, h, o.background);
  if (o.cross) { const c = parseColor(o.color), t = Math.max(1, Math.min(w, h) / 200); drawLine(b, 0, 0, w, h, t, [c[0], c[1], c[2], 64]); drawLine(b, w, 0, 0, h, t, [c[0], c[1], c[2], 64]); }
  return { bitmap: b, radius: 0, texts: [{ text: o.text, x: w / 2, y: h / 2, size: placeholderFontSize(w, h, o.text), color: o.color, align: "center", baseline: "middle" }] };
}

/* ------------------------------ generators ------------------------------ */

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const PALETTES: Record<string, { label: string; colors: string[] }> = {
  sunset: { label: "Sunset", colors: ["#ff9a8b", "#ff6a88", "#ffbf69", "#f6d365"] }, ocean: { label: "Ocean", colors: ["#4facfe", "#00f2fe", "#43e97b", "#2b5876"] },
  candy: { label: "Candy", colors: ["#f093fb", "#f5576c", "#fbc2eb", "#a6c1ee"] }, dusk: { label: "Dusk", colors: ["#667eea", "#764ba2", "#f093fb", "#30cfd0"] },
  forest: { label: "Forest", colors: ["#134e5e", "#71b280", "#c7e9b0", "#2e7d32"] }, mono: { label: "Mono", colors: ["#111111", "#444444", "#999999", "#eeeeee"] },
  paper: { label: "Paper", colors: ["#f6f4ef", "#e9e2d0", "#d8cfb8", "#fffaf0"] },
};
/** A preset name, or hex colours separated by commas/spaces. */
export function parsePalette(s: string, preset: string): RGBA[] {
  const t = s.trim(), parts = t ? t.split(/[\s,;]+/).filter(Boolean) : (PALETTES[preset] ?? PALETTES.sunset!).colors;
  const bad = parts.find((c) => !/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c));
  if (bad) throw new ToolError(`"${bad}" is not a colour. Use hex colours like #ff8800, separated by commas.`);
  if (parts.length < 2 && t) throw new ToolError("Give at least two colours, separated by commas.");
  return parts.map((c) => parseColor(c));
}
const mix = (a: RGBA, b: RGBA, t: number): RGBA => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
const stops = (colors: RGBA[], t: number): RGBA => { const x = Math.min(1, Math.max(0, t)) * (colors.length - 1), i = Math.min(colors.length - 2, Math.floor(x)); return colors.length === 1 ? colors[0]! : mix(colors[i]!, colors[i + 1]!, x - i); };

export function addGrain(b: Bitmap, amount: number, seed: number): Bitmap {
  if (amount <= 0) return b;
  const rnd = mulberry32(seed + 9973), o = new Uint8ClampedArray(b.data), a = amount * 2.55;
  for (let i = 0; i < o.length; i += 4) { const n = (rnd() + rnd() + rnd() - 1.5) * a; o[i]! += n; o[i + 1]! += n; o[i + 2]! += n; }
  return { w: b.w, h: b.h, data: o };
}
export function linearGradient(w: number, h: number, colors: RGBA[], angle: number): Bitmap {
  const b = makeBitmap(w, h), a = (angle * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), span = Math.abs(dx) * w + Math.abs(dy) * h || 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = stops(colors, ((x + 0.5 - w / 2) * dx + (y + 0.5 - h / 2) * dy) / span + 0.5), i = (y * w + x) * 4; b.data[i] = c[0]; b.data[i + 1] = c[1]; b.data[i + 2] = c[2]; b.data[i + 3] = c[3]; }
  return b;
}
export function radialGradient(w: number, h: number, colors: RGBA[]): Bitmap {
  const b = makeBitmap(w, h), r = Math.hypot(w, h) / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = stops(colors, Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2) / r), i = (y * w + x) * 4; b.data[i] = c[0]; b.data[i + 1] = c[1]; b.data[i + 2] = c[2]; b.data[i + 3] = c[3]; }
  return b;
}
/** Soft blobs of colour: computed on a small grid then smoothly enlarged. */
export function meshGradient(w: number, h: number, o: { colors: RGBA[]; seed: number; points?: number }): Bitmap {
  if (!o.colors.length) throw new ToolError("Add at least one colour.");
  const rnd = mulberry32(o.seed), n = Math.max(o.points ?? 0, o.colors.length, 3), gw = Math.max(2, Math.min(w, 96)), gh = Math.max(2, Math.min(h, Math.round((gw * h) / w)));
  const pts = Array.from({ length: n }, (_, i) => ({ x: rnd(), y: rnd(), c: o.colors[i % o.colors.length]! }));
  const g = makeBitmap(gw, gh), asp = w / h;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    let r = 0, gg = 0, bl = 0, a = 0, ws = 0;
    for (const p of pts) { const d2 = ((x + 0.5) / gw - p.x) ** 2 * asp * asp + ((y + 0.5) / gh - p.y) ** 2, wt = 1 / (d2 + 0.02) ** 2; r += p.c[0] * wt; gg += p.c[1] * wt; bl += p.c[2] * wt; a += p.c[3] * wt; ws += wt; }
    const i = (y * gw + x) * 4; g.data[i] = r / ws; g.data[i + 1] = gg / ws; g.data[i + 2] = bl / ws; g.data[i + 3] = a / ws;
  }
  return resize(g, w, h);
}

export const PATTERN_KINDS = ["dots", "grid", "stripes", "waves", "zigzag", "checks", "diamonds", "crosses"] as const;
export type PatternKind = (typeof PATTERN_KINDS)[number];
const mod = (a: number, n: number) => ((a % n) + n) % n, clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export function patternBitmap(w: number, h: number, o: { kind: PatternKind; size: number; thickness: number; angle: number; fg: RGBA; bg: RGBA }): Bitmap {
  const s = Math.max(2, o.size), t = Math.max(0.5, (s * Math.min(100, Math.max(1, o.thickness))) / 100), a = (o.angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const stripe = (u: number) => clamp01(t / 2 - Math.abs(mod(u, s) - s / 2) + 0.5);
  const cov: (x: number, y: number) => number = {
    dots: (x: number, y: number) => clamp01(t / 2 - Math.hypot(mod(x, s) - s / 2, mod(y, s) - s / 2) + 0.5),
    grid: (x: number, y: number) => Math.max(clamp01(t / 2 - Math.min(mod(x, s), s - mod(x, s)) + 0.5), clamp01(t / 2 - Math.min(mod(y, s), s - mod(y, s)) + 0.5)),
    stripes: (x: number, y: number) => stripe(x * ca + y * sa),
    waves: (x: number, y: number) => stripe(y + s * 0.3 * Math.sin((2 * Math.PI * x) / (s * 2.4))),
    zigzag: (x: number, y: number) => stripe(y + s * 0.4 * (2 * Math.abs(mod(x / (s * 1.2), 1) * 2 - 1) - 1)),
    checks: (x: number, y: number) => ((Math.floor(x / s) + Math.floor(y / s)) & 1),
    diamonds: (x: number, y: number) => ((Math.floor((x + y) / s) + Math.floor((x - y) / s)) & 1),
    crosses: (x: number, y: number) => {
      const dx = Math.abs(mod(x, s) - s / 2), dy = Math.abs(mod(y, s) - s / 2), arm = s * 0.34;
      return Math.max(clamp01(Math.min(t / 2 - dx, arm - dy) + 0.5), clamp01(Math.min(t / 2 - dy, arm - dx) + 0.5));
    },
  }[o.kind];
  if (!cov) throw new ToolError("Unknown pattern.");
  const b = makeBitmap(w, h, o.bg);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = cov(x + 0.5, y + 0.5);
    if (c > 0) { const m = mix(o.bg, o.fg, c), i = (y * w + x) * 4; b.data[i] = m[0]; b.data[i + 1] = m[1]; b.data[i + 2] = m[2]; b.data[i + 3] = m[3]; }
  }
  return b;
}
export function noiseTexture(w: number, h: number, o: { seed: number; intensity: number; grain: number; base: RGBA; colored: boolean }): Bitmap {
  const rnd = mulberry32(o.seed), g = Math.max(1, Math.round(o.grain)), gw = Math.ceil(w / g), gh = Math.ceil(h / g), amp = Math.min(100, Math.max(0, o.intensity)) * 2.55, cell = new Float32Array(gw * gh * 3);
  const n = () => rnd() + rnd() + rnd() - 1.5;
  for (let i = 0; i < gw * gh; i++) { const v = n(); cell[i * 3] = v; cell[i * 3 + 1] = o.colored ? n() : v; cell[i * 3 + 2] = o.colored ? n() : v; }
  const b = makeBitmap(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = (Math.floor(y / g) * gw + Math.floor(x / g)) * 3, i = (y * w + x) * 4;
    b.data[i] = o.base[0] + cell[c]! * amp; b.data[i + 1] = o.base[1] + cell[c + 1]! * amp; b.data[i + 2] = o.base[2] + cell[c + 2]! * amp; b.data[i + 3] = o.base[3];
  }
  return b;
}

/* ------------------------------ sprite sheets ------------------------------ */

export function packSprites(sizes: { w: number; h: number }[], o: { mode: "grid" | "packed"; columns: number; padding: number }): { positions: { x: number; y: number }[]; width: number; height: number } {
  if (!sizes.length) throw new ToolError("Add at least one image.");
  const pad = Math.max(0, Math.round(o.padding)), n = sizes.length;
  if (o.mode === "grid") {
    const cw = Math.max(...sizes.map((s) => s.w)), ch = Math.max(...sizes.map((s) => s.h)), cols = Math.max(1, Math.min(n, Math.round(o.columns) || Math.ceil(Math.sqrt(n)))), rows = Math.ceil(n / cols);
    return { positions: sizes.map((_, i) => ({ x: pad + (i % cols) * (cw + pad), y: pad + Math.floor(i / cols) * (ch + pad) })), width: pad + cols * (cw + pad), height: pad + rows * (ch + pad) };
  }
  const area = sizes.reduce((s, z) => s + (z.w + pad) * (z.h + pad), 0), maxW = Math.max(...sizes.map((s) => s.w)) + pad * 2, rowW = Math.max(maxW, Math.ceil(Math.sqrt(area) * 1.15));
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b]!.h - sizes[a]!.h || sizes[b]!.w - sizes[a]!.w), positions = new Array<{ x: number; y: number }>(n);
  let x = pad, y = pad, rowH = 0, width = 0;
  for (const i of order) {
    const z = sizes[i]!;
    if (x + z.w + pad > rowW && x > pad) { x = pad; y += rowH + pad; rowH = 0; }
    positions[i] = { x, y }; x += z.w + pad; rowH = Math.max(rowH, z.h); width = Math.max(width, x);
  }
  return { positions, width, height: y + rowH + pad };
}
export function spriteCss(names: string[], pos: { x: number; y: number }[], sizes: { w: number; h: number }[], sheet: string, prefix: string): string {
  const used = new Set<string>(), cls = names.map((n) => { let c = prefix + slug(n), k = 2; while (used.has(c)) c = `${prefix}${slug(n)}-${k++}`; used.add(c); return c; });
  const css = [`.${prefix}sprite { background-image: url("${sheet}"); background-repeat: no-repeat; display: inline-block; }`];
  cls.forEach((c, i) => css.push(`.${c} { width: ${sizes[i]!.w}px; height: ${sizes[i]!.h}px; background-position: ${pos[i]!.x ? -pos[i]!.x + "px" : "0"} ${pos[i]!.y ? -pos[i]!.y + "px" : "0"}; }`));
  return css.join("\n") + "\n";
}
export function spriteJson(names: string[], pos: { x: number; y: number }[], sizes: { w: number; h: number }[], sheet: string, W: number, H: number): string {
  const used = new Set<string>(), frames: Record<string, { x: number; y: number; w: number; h: number }> = {};
  names.forEach((n, i) => { let k = slug(n), j = 2; while (used.has(k)) k = `${slug(n)}-${j++}`; used.add(k); frames[k] = { x: pos[i]!.x, y: pos[i]!.y, w: sizes[i]!.w, h: sizes[i]!.h }; });
  return JSON.stringify({ meta: { image: sheet, size: { w: W, h: H } }, frames }, null, 2) + "\n";
}

export { addBorderFrame, circleCrop, colorHex, containResize, rrCoverage };
