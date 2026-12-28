import { ToolError, type FileInput } from "@flick/core";
import { MAX_PIXELS, readImageFacts } from "../image-math";

// ---------- pure maths (unit tested) ----------

export interface Rect { x: number; y: number; w: number; h: number }

/** Source rectangle to crop so the image fills dw x dh with no gaps (CSS object-fit: cover). */
export function coverRect(sw: number, sh: number, dw: number, dh: number): Rect {
  if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return { x: 0, y: 0, w: Math.max(sw, 0), h: Math.max(sh, 0) };
  const s = Math.max(dw / sw, dh / sh), w = dw / s, h = dh / s;
  return { x: (sw - w) / 2, y: (sh - h) / 2, w, h };
}
/** Destination rectangle that fits the whole image inside dw x dh, centred (object-fit: contain). */
export function containRect(sw: number, sh: number, dw: number, dh: number): Rect {
  if (sw <= 0 || sh <= 0) return { x: 0, y: 0, w: dw, h: dh };
  const s = Math.min(dw / sw, dh / sh), w = sw * s, h = sh * s;
  return { x: (dw - w) / 2, y: (dh - h) / 2, w, h };
}

/** Wrap text to a pixel width using any measuring function. Honors line breaks; breaks over-long words by character. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (!para.trim()) { out.push(""); continue; }
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (measure(tryLine) <= maxWidth) { line = tryLine; continue; }
      if (line) { out.push(line); line = ""; }
      if (measure(word) <= maxWidth) { line = word; continue; }
      let chunk = "";
      for (const ch of word) {
        if (chunk && measure(chunk + ch) > maxWidth) { out.push(chunk); chunk = ch; } else chunk += ch;
      }
      line = chunk;
    }
    if (line) out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out;
}

/** Largest font size (between min and max) whose wrapped text fits the box. */
export function fitText(text: string, boxW: number, boxH: number, measure: (s: string, size: number) => number, maxSize: number, minSize: number, lineHeight = 1.15): { size: number; lines: string[] } {
  let size = maxSize, lines = wrapText(text, boxW, (s) => measure(s, size));
  // Shrink before breaking a word in two: only one that cannot fit at the smallest size is ever cut.
  const words = text.split(/\s+/).filter(Boolean), split = () => words.some((w) => measure(w, size) > boxW);
  while (size > minSize && (split() || lines.length * size * lineHeight > boxH)) {
    size = Math.max(minSize, Math.floor(size * 0.94));
    lines = wrapText(text, boxW, (s) => measure(s, size));
  }
  return { size, lines };
}

export function parseHex(c: string): [number, number, number] {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) throw new ToolError(`"${c}" is not a colour. Use a hex code like #1d4ed8.`);
  let h = m[1]!;
  if (h.length === 3) h = [...h].map((x) => x + x).join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
/** Black or white, whichever reads better on the given colour. */
export function contrastColor(c: string): string {
  const [r, g, b] = parseHex(c);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? "#000000" : "#ffffff";
}

// ---------- platform sizes ----------

export interface Guide { kind: "keepout" | "safe" | "circle"; x: number; y: number; w: number; h: number; label: string }
export interface SizeSpec { key: string; label: string; w: number; h: number; guides?: (w: number, h: number) => Guide[] }

export const SIZES: SizeSpec[] = [
  { key: "instagram-post", label: "Instagram post (1080 x 1080)", w: 1080, h: 1080 },
  { key: "instagram-portrait", label: "Instagram portrait (1080 x 1350)", w: 1080, h: 1350 },
  {
    key: "instagram-story", label: "Instagram story (1080 x 1920)", w: 1080, h: 1920,
    guides: (w, h) => [
      { kind: "keepout", x: 0, y: 0, w, h: 250, label: "Top bar area" },
      { kind: "keepout", x: 0, y: h - 250, w, h: 250, label: "Reply bar area" },
    ],
  },
  { key: "x-post", label: "X / Twitter post (1600 x 900)", w: 1600, h: 900 },
  {
    key: "x-header", label: "X / Twitter header (1500 x 500)", w: 1500, h: 500,
    guides: (w, h) => [{ kind: "circle", x: 40, y: h - 166, w: 333, h: 333, label: "Avatar (approx.)" }],
  },
  { key: "linkedin-post", label: "LinkedIn post (1200 x 627)", w: 1200, h: 627 },
  { key: "linkedin-banner", label: "LinkedIn banner (1584 x 396)", w: 1584, h: 396 },
  { key: "youtube-thumbnail", label: "YouTube thumbnail (1280 x 720)", w: 1280, h: 720 },
  {
    key: "youtube-banner", label: "YouTube banner (2560 x 1440)", w: 2560, h: 1440,
    guides: (w, h) => [{ kind: "safe", x: (w - 1546) / 2, y: (h - 423) / 2, w: 1546, h: 423, label: "Safe on every device (1546 x 423)" }],
  },
  { key: "open-graph", label: "Link preview / Open Graph (1200 x 630)", w: 1200, h: 630 },
  { key: "square-16x9", label: "Landscape 16:9 (1920 x 1080)", w: 1920, h: 1080 },
  { key: "story-9x16", label: "Vertical 9:16 (1080 x 1920)", w: 1080, h: 1920 },
];
export const sizeByKey = (k: string): SizeSpec => {
  const s = SIZES.find((x) => x.key === k);
  if (!s) throw new ToolError("Pick a size from the list.");
  return s;
};

export const slugName = (s: string, fallback: string) =>
  s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40) || fallback;

// ---------- canvas rendering (browser only) ----------

export async function loadBitmap(f: FileInput): Promise<ImageBitmap> {
  if (typeof createImageBitmap === "undefined" || typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't draw images here. Try a recent Chrome, Edge, Firefox or Safari.");
  const facts = readImageFacts(f.bytes);
  if (facts.width && facts.height && facts.width * facts.height > MAX_PIXELS) throw new ToolError(`${f.name} is larger than 100 megapixels and could use all your memory.`);
  try { return await createImageBitmap(new Blob([f.bytes as BlobPart]), { imageOrientation: "from-image" }); }
  catch { throw new ToolError(`${f.name} could not be read as an image. It may be damaged or an unsupported format.`); }
}
export async function canvasToPng(c: OffscreenCanvas): Promise<Uint8Array> {
  const blob = await c.convertToBlob({ type: "image/png" });
  return new Uint8Array(await blob.arrayBuffer());
}

export const SANS = `"Inter", "Helvetica Neue", Arial, system-ui, sans-serif`;
export const SERIF = `Georgia, "Times New Roman", serif`;
export const MONO = `ui-monospace, "SF Mono", Menlo, Consolas, monospace`;

export function drawGuides(g: OffscreenCanvasRenderingContext2D, guides: Guide[]) {
  const fs = Math.max(14, Math.round(g.canvas.width / 90));
  g.save();
  g.font = `600 ${fs}px ${SANS}`;
  g.textBaseline = "top";
  for (const d of guides) {
    if (d.kind === "keepout") { g.fillStyle = "rgba(220,38,38,0.28)"; g.fillRect(d.x, d.y, d.w, d.h); g.fillStyle = "#fff"; g.fillText(d.label, d.x + fs, d.y + fs * 0.6); continue; }
    g.setLineDash([fs, fs * 0.6]); g.lineWidth = Math.max(3, fs / 4);
    g.strokeStyle = d.kind === "safe" ? "#16a34a" : "#dc2626";
    g.beginPath();
    if (d.kind === "circle") g.ellipse(d.x + d.w / 2, d.y + d.h / 2, d.w / 2, d.h / 2, 0, 0, Math.PI * 2); else g.rect(d.x, d.y, d.w, d.h);
    g.stroke(); g.setLineDash([]);
    g.fillStyle = g.strokeStyle; g.fillText(d.label, d.x + fs * 0.5, d.kind === "circle" ? Math.max(d.y, 0) + fs * 0.5 : d.y + fs * 0.5);
  }
  g.restore();
}

export interface CardSpec {
  w: number; h: number; bg: string; bg2: string; textColor: string; headline: string;
  photo?: ImageBitmap; photoFit: "cover" | "contain"; darken: number;
  align: "left" | "center"; vertical: "middle" | "bottom" | "top"; font: "sans" | "serif" | "mono"; heavy?: boolean; outline?: boolean;
  guides?: Guide[];
}

export function renderCard(s: CardSpec): OffscreenCanvas {
  const c = new OffscreenCanvas(s.w, s.h), g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, s.w, s.h);
  grad.addColorStop(0, s.bg); grad.addColorStop(1, s.bg2);
  g.fillStyle = grad; g.fillRect(0, 0, s.w, s.h);
  if (s.photo) {
    g.imageSmoothingQuality = "high";
    if (s.photoFit === "cover") { const r = coverRect(s.photo.width, s.photo.height, s.w, s.h); g.drawImage(s.photo, r.x, r.y, r.w, r.h, 0, 0, s.w, s.h); }
    else { const r = containRect(s.photo.width, s.photo.height, s.w, s.h); g.drawImage(s.photo, r.x, r.y, r.w, r.h); }
    if (s.darken > 0) { g.fillStyle = `rgba(0,0,0,${Math.min(0.9, s.darken / 100)})`; g.fillRect(0, 0, s.w, s.h); }
  }
  if (s.headline.trim()) {
    const family = s.font === "serif" ? SERIF : s.font === "mono" ? MONO : SANS, weight = s.heavy ? 900 : 700;
    const pad = Math.round(Math.min(s.w, s.h) * 0.08), boxW = s.w - pad * 2, boxH = s.h - pad * 2;
    const measure = (t: string, size: number) => { g.font = `${weight} ${size}px ${family}`; return g.measureText(t).width; };
    const fit = fitText(s.headline.trim(), boxW, boxH, measure, Math.round(s.h * (s.heavy ? 0.3 : 0.22)), Math.max(12, Math.round(s.h * 0.03)), 1.15);
    g.font = `${weight} ${fit.size}px ${family}`; g.textBaseline = "top"; g.textAlign = s.align === "center" ? "center" : "left";
    const lh = fit.size * 1.15, total = fit.lines.length * lh;
    const y0 = s.vertical === "middle" ? (s.h - total) / 2 : s.vertical === "top" ? pad : s.h - pad - total;
    const x = s.align === "center" ? s.w / 2 : pad;
    g.lineJoin = "round";
    fit.lines.forEach((ln, i) => {
      if (s.outline) { g.lineWidth = fit.size * 0.16; g.strokeStyle = contrastColor(s.textColor); g.strokeText(ln, x, y0 + i * lh); }
      g.fillStyle = s.textColor; g.fillText(ln, x, y0 + i * lh);
    });
  }
  if (s.guides?.length) drawGuides(g, s.guides);
  return c;
}
