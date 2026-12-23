import { describe, expect, it } from "vitest";
import { FULL, arrowHead, convex, findPaper, findPrivate, flatSize, flatten, hitMark, moveMark, rectOf, speechParts, squareToQuad, stepNumber, whiten, type Mark, type Quad } from "./studio-lib";
import type { WordBox } from "./ocr/ocr-lib";

const words = (...lines: string[]): WordBox[] => lines.flatMap((l, y) => { let x = 0; return l.split(" ").map((t) => { const b = { text: t, conf: 90, x0: x, y0: y * 30, x1: x + t.length * 10, y1: y * 30 + 20 }; x += t.length * 10 + 10; return b; }); });
const mark = (kind: Mark["kind"], id = 1, o: Partial<Mark> = {}): Mark => ({ id, kind, a: { x: 10, y: 10 }, b: { x: 110, y: 60 }, color: "#000", size: 4, ...o });
describe("annotations", () => {
  it("picks the top mark by its line or area", () => {
    const list = [mark("cover"), mark("arrow", 2)]; expect(hitMark(list, { x: 60, y: 35 }, 2)!.id).toBe(2); expect(hitMark(list, { x: 100, y: 15 }, 2)!.id).toBe(1); expect(hitMark(list, { x: 400, y: 400 }, 2)).toBeNull(); expect(hitMark([mark("cover", 1, { off: true })], { x: 60, y: 35 }, 2)).toBeNull();
    expect(hitMark([mark("pen", 5, { pts: [{ x: 0, y: 0 }, { x: 50, y: 0 }] })], { x: 25, y: 3 }, 1)!.id).toBe(5);
  });
  it("moves everything, numbers steps in order", () => { const m = moveMark(mark("pen", 1, { pts: [{ x: 1, y: 1 }] }), 5, -1); expect(m.a).toEqual({ x: 15, y: 9 }); expect(m.pts).toEqual([{ x: 6, y: 0 }]); const s = [mark("step", 1), mark("box", 2), mark("step", 3)]; expect(stepNumber(s, 3)).toBe(2); expect(stepNumber(s.slice(1), 3)).toBe(1); });
  it("rects are never negative and heads fit short arrows", () => { expect(rectOf({ a: { x: 9, y: 9 }, b: { x: 1, y: 2 } })).toEqual({ x: 1, y: 2, w: 8, h: 7 }); const [tip, l] = arrowHead({ x: 0, y: 0 }, { x: 10, y: 0 }, 20); expect(tip.x).toBe(10); expect(l.x).toBeCloseTo(5); });
});
describe("private data", () => {
  it("covers emails, cards, phones, keys and split values", () => {
    const f = findPrivate(words("Mail jo.doe@example.com or call (415) 555-0132", "Card 4111 1111 1111 1111 exp 12/29", "Token ghp_abcdEFGH1234567890zz host 192.168.1.20", "SSN 078-05-1120 page 12 of 40"));
    expect(f.map((x) => x.kind)).toEqual(["Email", "Phone", "Card number", "Secret key", "IP address", "Social Security number"]);
    const card = f[2]!; expect(card.x).toBeLessThan(50); expect(card.x + card.w).toBeGreaterThan(240); expect(f.every((x) => !x.masked.includes("4111 1111"))).toBe(true);
  });
  it("still covers a card whose digit was misread, one cover per line", () => { expect(findPrivate(words("4111 1111 1111 1112"))[0]!.kind).toBe("Card number"); const s = findPrivate(words("pay 4111 1111", "1111 1111 now")); expect(s).toHaveLength(2); });
  it("leaves ordinary text alone", () => { expect(findPrivate(words("Version 2.4.1 shipped on 12 May 2026", "Total 1,234.50 for 12 items", "Room 1204, 3rd floor"))).toEqual([]); expect(findPrivate([])).toEqual([]); });
});
describe("scanning", () => {
  const W = 80, H = 60, quad: Quad = [{ x: 0.2, y: 0.15 }, { x: 0.8, y: 0.2 }, { x: 0.85, y: 0.85 }, { x: 0.15, y: 0.8 }];
  const inside = (x: number, y: number) => quad.every((p, i) => { const n = quad[(i + 1) % 4]!; return (n.x - p.x) * (y - p.y) - (n.y - p.y) * (x - p.x) >= 0; });
  it("finds a sheet on a dark table, and gives up on a plain picture", () => {
    const g = Uint8Array.from({ length: W * H }, (_, i) => (inside((i % W) / W, Math.floor(i / W) / H) ? 230 : 40)), q = findPaper(g, W, H, 130); q.forEach((p, i) => { expect(Math.abs(p.x - quad[i]!.x)).toBeLessThan(0.04); expect(Math.abs(p.y - quad[i]!.y)).toBeLessThan(0.04); });
    expect(findPaper(new Uint8Array(W * H).fill(200), W, H, 130)).toBe(FULL); expect(findPaper(new Uint8Array(W * H).fill(10), W, H, 130)).toBe(FULL);
  });
  it("maps corners exactly and flattens the sheet", () => {
    const m = squareToQuad(quad); [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => { const p = m(u!, v!); expect(p.x).toBeCloseTo(quad[i]!.x); expect(p.y).toBeCloseTo(quad[i]!.y); });
    const src = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { src.fill(inside((i % W) / W, Math.floor(i / W) / H) ? 230 : 40, i * 4, i * 4 + 3); src[i * 4 + 3] = 255; }
    const size = flatSize(quad, W, H, 1000), out = flatten(src, W, H, quad, size); let bright = 0; for (let i = 0; i < size.w * size.h; i++) if (out[i * 4]! > 180) bright++; expect(bright / (size.w * size.h)).toBeGreaterThan(0.92); expect(flatSize(FULL, 4000, 3000, 2000)).toEqual({ w: 2000, h: 1500 });
  });
  it("knows a crossed shape", () => { expect(convex(quad)).toBe(true); expect(convex([quad[0], quad[2], quad[1], quad[3]])).toBe(false); });
  it("turns shaded paper white and keeps ink dark", () => {
    const w = 400, h = 100, px = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { const x = i % w, paper = 110 + (x / w) * 120, v = x % 50 < 4 ? paper * 0.2 : paper; px.fill(v, i * 4, i * 4 + 3); px[i * 4 + 3] = 255; } whiten(px, w, h, "gray");
    const at = (x: number) => px[(50 * w + x) * 4]!; for (const x of [25, 175, 375]) expect(at(x)).toBeGreaterThan(235); for (const x of [51, 201, 351]) expect(at(x)).toBeLessThan(70);
  });
});
describe("reading aloud", () => {
  it("splits sentences without tripping on titles, and keeps their place", () => { const t = "Dr. Lee arrived. She said \"Hello!\" Then left\nNew line", p = speechParts(t); expect(p.map((x) => x.text)).toEqual(["Dr. Lee arrived.", "She said \"Hello!\"", "Then left", "New line"]); for (const x of p) expect(t.slice(x.start, x.end)).toBe(x.text); });
  it("cuts very long sentences and loses nothing", () => { const t = `${"word ".repeat(200)}end`, p = speechParts(t, 100); expect(Math.max(...p.map((x) => x.text.length))).toBeLessThanOrEqual(100); expect(p.map((x) => x.text).join(" ")).toBe(t); expect(speechParts("  \n ")).toEqual([]); expect(speechParts("x".repeat(500), 100)).toHaveLength(5); });
});
