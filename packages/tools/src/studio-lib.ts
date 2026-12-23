// Pure logic for the small editors: annotating, covering private data, scanning paper and reading aloud. No DOM.
import type { WordBox } from "./ocr/ocr-lib";
import { scanPiiSpans } from "./more/tranche1-lib";

export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

/* ---------- annotations ---------- */

export type MarkKind = "arrow" | "box" | "oval" | "pen" | "text" | "step" | "marker" | "cover" | "pixel";
export interface Mark { id: number; kind: MarkKind; a: Pt; b: Pt; pts?: Pt[]; text?: string; color: string; size: number; /** Set on covers that were found, not drawn. */ found?: string; off?: boolean }
export const rectOf = (m: Pick<Mark, "a" | "b">): Rect => ({ x: Math.min(m.a.x, m.b.x), y: Math.min(m.a.y, m.b.y), w: Math.abs(m.a.x - m.b.x), h: Math.abs(m.a.y - m.b.y) });
export const moveMark = (m: Mark, dx: number, dy: number): Mark => ({ ...m, a: { x: m.a.x + dx, y: m.a.y + dy }, b: { x: m.b.x + dx, y: m.b.y + dy }, pts: m.pts?.map((p) => ({ x: p.x + dx, y: p.y + dy })) });
/** Step numbers follow the order they were placed, and close up when one is removed. */
export const stepNumber = (marks: Mark[], id: number) => marks.filter((m) => m.kind === "step").findIndex((m) => m.id === id) + 1;
const segDist = (p: Pt, a: Pt, b: Pt) => { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
/** Topmost mark under the pointer. Outlines are picked by their line, filled marks by their area. */
export function hitMark(marks: Mark[], p: Pt, slop: number): Mark | null {
  for (let i = marks.length - 1; i >= 0; i--) {
    const m = marks[i]!, r = rectOf(m), inside = p.x >= r.x - slop && p.x <= r.x + r.w + slop && p.y >= r.y - slop && p.y <= r.y + r.h + slop; if (m.off) continue;
    if (m.kind === "arrow" ? segDist(p, m.a, m.b) <= slop + m.size : m.kind === "pen" || m.kind === "marker" ? (m.pts ?? []).some((q, k, all) => k > 0 && segDist(p, all[k - 1]!, q) <= slop + m.size) : m.kind === "step" ? Math.hypot(p.x - m.a.x, p.y - m.a.y) <= m.size * 3 + slop : inside) return m;
  }
  return null;
}
/** The three corners of an arrow head, sized with the line but never longer than half the arrow. */
export function arrowHead(a: Pt, b: Pt, size: number): [Pt, Pt, Pt] {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, h = Math.min(size * 4.2, len * 0.5), ux = (b.x - a.x) / len, uy = (b.y - a.y) / len, w = h * 0.55, cx = b.x - ux * h, cy = b.y - uy * h;
  return [b, { x: cx - uy * w, y: cy + ux * w }, { x: cx + uy * w, y: cy - ux * w }];
}

/* ---------- private data in a picture ---------- */

export interface Found extends Rect { kind: string; masked: string }
const EXTRA: [string, RegExp][] = [
  ["Email", /[A-Za-z0-9._%+-]+\s?@\s?[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g],
  ["Secret key", /\b(?:sk|pk|rk|ghp|gho|github_pat|xox[abp]|AKIA|AIza|glpat)[-_A-Za-z0-9]{12,}/g],
  ["Card number", /(?<!\d)\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{2,4}(?!\d)/g],
  ["IBAN", /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g],
  ["Social Security number", /(?<![\d-])\d{3}-\d{2}-\d{4}(?![\d-])/g],
  ["Phone", /(?<![\d.])(?:\+\d{1,3}[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\d-])|(?<!\d)\+\d{1,3}(?:[ .-]?\d{2,5}){2,5}(?!\d)/g],
  ["IP address", /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])/g],
];
const hide = (s: string) => (s.length <= 4 ? "••••" : `${s.slice(0, 2)}${"•".repeat(Math.min(8, s.length - 4))}${s.slice(-2)}`);
/** Private-looking values among recognised words. A cover is wider than a checksum: a misread digit must not leave a real card number showing, so shapes count too. */
export function findPrivate(words: WordBox[], pad = 0.18): Found[] {
  const starts: number[] = []; let text = ""; for (const w of words) { starts.push(text.length); text += w.text + " "; }
  const spans: { kind: string; start: number; end: number }[] = scanPiiSpans(text).map((s) => ({ kind: s.kind, start: s.start, end: s.end }));
  for (const [kind, re] of EXTRA) for (const m of text.matchAll(re)) { const start = m.index!, end = start + m[0].length; if (!spans.some((s) => s.start < end && s.end > start)) spans.push({ kind, start, end }); }
  const out: Found[] = [];
  for (const s of spans.sort((a, b) => a.start - b.start)) {
    const hit = words.filter((w, i) => starts[i]! < s.end && starts[i]! + w.text.length > s.start), rows: WordBox[][] = [];
    // A value that runs onto a second line gets one cover per line, not one big block.
    for (const w of hit) { const r = rows.at(-1), l = r?.at(-1); if (l && Math.abs((w.y0 + w.y1) / 2 - (l.y0 + l.y1) / 2) < (l.y1 - l.y0) * 0.7) r!.push(w); else rows.push([w]); }
    for (const r of rows) { const x0 = Math.min(...r.map((w) => w.x0)), y0 = Math.min(...r.map((w) => w.y0)), x1 = Math.max(...r.map((w) => w.x1)), y1 = Math.max(...r.map((w) => w.y1)), p = (y1 - y0) * pad; out.push({ x: x0 - p, y: y0 - p, w: x1 - x0 + 2 * p, h: y1 - y0 + 2 * p, kind: s.kind, masked: hide(text.slice(s.start, s.end).trim()) }); }
  }
  return out;
}

/* ---------- scanning paper ---------- */

export type Quad = [Pt, Pt, Pt, Pt];   // top left, top right, bottom right, bottom left; 0..1 of the picture
export const FULL: Quad = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const area = (q: Pt[]) => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % q.length]!; return s + p.x * n.y - n.x * p.y; }, 0)) / 2;
export const convex = (q: Quad) => { const s = q.map((p, i) => { const b = q[(i + 1) % 4]!, c = q[(i + 2) % 4]!; return (b.x - p.x) * (c.y - b.y) - (b.y - p.y) * (c.x - b.x); }); return s.every((v) => v > 0) || s.every((v) => v < 0); };
/** Looks for a bright sheet on a darker table in a small grey picture. Returns the whole picture when it is not sure. */
export function findPaper(gray: Uint8Array, w: number, h: number, threshold: number): Quad {
  const seen = new Uint8Array(w * h); let best: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || gray[s]! < threshold) continue; const blob = [s]; seen[s] = 1;
    for (let i = 0; i < blob.length; i++) { const p = blob[i]!, x = p % w; for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < w * h && !seen[q] && gray[q]! >= threshold) { seen[q] = 1; blob.push(q); } }
    if (blob.length > best.length) best = blob;
  }
  if (best.length < w * h * 0.15 || best.length > w * h * 0.97) return FULL;
  const pick = (f: (x: number, y: number) => number) => { let v = -Infinity, at = 0; for (const p of best) { const n = f(p % w, Math.floor(p / w)); if (n > v) { v = n; at = p; } } return { x: ((at % w) + 0.5) / w, y: (Math.floor(at / w) + 0.5) / h }; };
  const q: Quad = [pick((x, y) => -x - y), pick((x, y) => x - y), pick((x, y) => x + y), pick((x, y) => y - x)];
  return convex(q) && area(q) > 0.15 && best.length / (w * h) > area(q) * 0.7 ? q : FULL;
}
/** Solves the 3x3 perspective that maps the unit square onto a quad: top left (0,0) to bottom right (1,1). */
export function squareToQuad(q: Quad): (u: number, v: number) => Pt {
  const [a, b, c, d] = q, sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y, d1x = b.x - c.x, d1y = b.y - c.y, d2x = d.x - c.x, d2y = d.y - c.y, det = d1x * d2y - d2x * d1y || 1e-12;
  const g = (sx * d2y - d2x * sy) / det, h = (d1x * sy - sx * d1y) / det, A = b.x - a.x + g * b.x, B = d.x - a.x + h * d.x, D = b.y - a.y + g * b.y, E = d.y - a.y + h * d.y;
  return (u, v) => { const z = g * u + h * v + 1; return { x: (A * u + B * v + a.x) / z, y: (D * u + E * v + a.y) / z }; };
}
/** Size of the straightened page: the longer of each pair of opposite sides. */
export function flatSize(q: Quad, w: number, h: number, max: number): { w: number; h: number } {
  const d = (a: Pt, b: Pt) => Math.hypot((a.x - b.x) * w, (a.y - b.y) * h), W = Math.max(d(q[0], q[1]), d(q[3], q[2])), H = Math.max(d(q[0], q[3]), d(q[1], q[2])), k = Math.min(1, max / Math.max(W, H, 1)); return { w: Math.max(1, Math.round(W * k)), h: Math.max(1, Math.round(H * k)) };
}
export function flatten(src: Uint8ClampedArray, sw: number, sh: number, q: Quad, out: { w: number; h: number }): Uint8ClampedArray {
  const map = squareToQuad(q), o = new Uint8ClampedArray(out.w * out.h * 4);
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) {
    const p = map((x + 0.5) / out.w, (y + 0.5) / out.h), fx = Math.max(0, Math.min(sw - 1, p.x * sw - 0.5)), fy = Math.max(0, Math.min(sh - 1, p.y * sh - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1), tx = fx - x0, ty = fy - y0, at = (y * out.w + x) * 4;
    for (let c = 0; c < 3; c++) o[at + c] = (src[(y0 * sw + x0) * 4 + c]! * (1 - tx) + src[(y0 * sw + x1) * 4 + c]! * tx) * (1 - ty) + (src[(y1 * sw + x0) * 4 + c]! * (1 - tx) + src[(y1 * sw + x1) * 4 + c]! * tx) * ty; o[at + 3] = 255;
  }
  return o;
}
export type Ink = "clean" | "gray" | "bw" | "photo";
/** Evens out the light: each part of the page is divided by how bright its paper is, so shadows go and paper turns white. */
export function whiten(px: Uint8ClampedArray, w: number, h: number, ink: Ink): void {
  if (ink === "photo") return; const cell = Math.max(8, Math.round(Math.max(w, h) / 40)), gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), grid = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const v: number[] = []; for (let y = gy * cell; y < Math.min(h, (gy + 1) * cell); y += 2) for (let x = gx * cell; x < Math.min(w, (gx + 1) * cell); x += 2) { const i = (y * w + x) * 4; v.push(Math.max(px[i]!, px[i + 1]!, px[i + 2]!)); } v.sort((a, b) => a - b); grid[gy * gw + gx] = v[Math.floor(v.length * 0.9)] ?? 255; }
  // A cell full of ink reads dark; take the brightest neighbour so big black shapes stay black.
  const lit = Float32Array.from(grid, (_, i) => { const gx = i % gw, gy = Math.floor(i / gw); let m = 0; for (let y = Math.max(0, gy - 2); y <= Math.min(gh - 1, gy + 2); y++) for (let x = Math.max(0, gx - 2); x <= Math.min(gw - 1, gx + 2); x++) m = Math.max(m, grid[y * gw + x]!); return Math.max(60, m); });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = Math.max(0, Math.min(gw - 1, x / cell - 0.5)), fy = Math.max(0, Math.min(gh - 1, y / cell - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
    const b = (lit[y0 * gw + x0]! * (1 - tx) + lit[y0 * gw + x1]! * tx) * (1 - ty) + (lit[y1 * gw + x0]! * (1 - tx) + lit[y1 * gw + x1]! * tx) * ty, i = (y * w + x) * 4, k = 1 / (b * 0.93);
    const f = (v: number) => { const n = Math.min(1, v * k); return 255 * (n < 0.5 ? n * n * 2 : 1 - (1 - n) * (1 - n) * 2) * 0.6 + 255 * n * 0.4; };
    let r = f(px[i]!), g = f(px[i + 1]!), l = f(px[i + 2]!); if (ink !== "clean") { r = g = l = 0.299 * r + 0.587 * g + 0.114 * l; if (ink === "bw") r = g = l = r < 150 ? 0 : 255; } px[i] = r; px[i + 1] = g; px[i + 2] = l;
  }
}

/* ---------- reading aloud ---------- */

export interface Spoken { text: string; start: number; end: number }
/** Sentences with their place in the text. Long ones are cut at a comma or space, because some voices stop after about 200 characters. */
export function speechParts(text: string, max = 220): Spoken[] {
  const out: Spoken[] = [], push = (a: number, b: number) => { while (a < b && /\s/.test(text[a]!)) a++; while (b > a && /\s/.test(text[b - 1]!)) b--; if (b > a) out.push({ text: text.slice(a, b), start: a, end: b }); };
  let at = 0; const cut = (end: number) => { while (end - at > max) { const s = text.slice(at, at + max), k = Math.max(s.lastIndexOf(", "), s.lastIndexOf("; "), s.lastIndexOf(": ")), n = k > max * 0.4 ? k + 1 : s.lastIndexOf(" ") > 0 ? s.lastIndexOf(" ") : max; push(at, at + n); at += n; } push(at, end); at = end; };
  for (const m of text.matchAll(/[.!?…]+["”’)\]]*(?=\s|$)|[。！？।]|\n+/g)) { const end = m.index! + m[0].length, word = text.slice(at, end); if (/(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|St|vs|etc|e\.g|i\.e|No|[A-Z])\.$/.test(word)) continue; cut(end); }
  cut(text.length); return out;
}
