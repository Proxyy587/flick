// Pure logic for tranche 3: PII boxes on PDF text, picture hashing, crop boxes. No DOM.
import { spanRect, type TextItem } from "./pdf-a-core";
import { scanPiiSpans, type PiiKind, type PiiSpan } from "./tranche1-lib";

export interface PiiBox { x: number; y: number; w: number; h: number; kind: PiiKind; masked: string }
/** Finds identifiers across the text runs of one page. Runs are joined with a space so a number split over two runs ("2345" "6789 0124") is still found; each hit is boxed run by run. */
export function piiBoxes(items: TextItem[], kinds: ReadonlySet<PiiKind>, pad: number): { boxes: PiiBox[]; spans: PiiSpan[] } {
  const starts: number[] = [];
  let text = "";
  for (const it of items) { starts.push(text.length); text += it.str + " "; }
  const spans = scanPiiSpans(text, kinds), boxes: PiiBox[] = [];
  for (const s of spans) {
    items.forEach((it, i) => {
      const a = starts[i]!, b = a + it.str.length;
      if (!it.str.length || s.end <= a || s.start >= b) return;
      boxes.push({ ...spanRect(it, Math.max(s.start, a) - a, Math.min(s.end, b) - a, pad), kind: s.kind, masked: s.masked });
    });
  }
  return { boxes, spans };
}

// ---------- Picture hashing ----------
/** 64-bit difference hash of a 9 wide by 8 high grey picture (72 values): each bit says whether a pixel is brighter than its right-hand neighbour. Survives resizing, recompression and small colour changes. */
export function dhash(gray: ArrayLike<number>): string {
  if (gray.length !== 72) throw new Error("dhash needs a 9 by 8 grey picture.");
  let hex = "";
  for (let row = 0; row < 8; row++) {
    let byte = 0;
    for (let col = 0; col < 8; col++) byte = (byte << 1) | (gray[row * 9 + col]! > gray[row * 9 + col + 1]! ? 1 : 0);
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}
const POP = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
export function hamming(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += POP[parseInt(a[i]!, 16) ^ parseInt(b[i]!, 16)]!;
  return d;
}
export interface Pic { name: string; size: number; width: number; height: number; sha: string; hash: string; mean?: [number, number, number] }
const bits = (h: string) => [...h].reduce((a, c) => a + POP[parseInt(c, 16)]!, 0);
/** The hash only sees left-to-right brightness steps, so two plain or smoothly shaded pictures hash alike whatever is in them. Check more before calling them the same. */
function looksAlike(a: Pic, b: Pic, maxDist: number): boolean {
  if (hamming(a.hash, b.hash) > maxDist || bits(a.hash) <= 2 || bits(b.hash) <= 2) return false;
  if (a.mean && b.mean && a.mean.some((v, k) => Math.abs(v - b.mean![k]!) > (maxDist <= 5 ? 16 : 48))) return false;
  if (maxDist > 5 || !a.width || !a.height || !b.width || !b.height) return true;
  return Math.abs((a.width * b.height) / (a.height * b.width) - 1) < 0.03; // a resize keeps the shape
}
/** Groups pictures that are byte-identical or within `maxDist` bits of each other (chains join up). Singletons are left out. */
export function groupPictures(pics: Pic[], maxDist: number): number[][] {
  const parent = pics.map((_, i) => i), find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < pics.length; i++) for (let j = i + 1; j < pics.length; j++) {
    const same = pics[i]!.sha === pics[j]!.sha || (maxDist > 0 && looksAlike(pics[i]!, pics[j]!, maxDist));
    if (same) parent[find(j)] = find(i);
  }
  const by = new Map<number, number[]>();
  pics.forEach((_, i) => by.set(find(i), [...(by.get(find(i)) ?? []), i]));
  return [...by.values()].filter((g) => g.length > 1);
}
/** The copy worth keeping: most pixels, then biggest file (least squeezed), then the shortest name (usually the original, not "copy (2)"). */
export function bestOf(pics: Pic[], group: number[]): number {
  return [...group].sort((a, b) => pics[b]!.width * pics[b]!.height - pics[a]!.width * pics[a]!.height || pics[b]!.size - pics[a]!.size || pics[a]!.name.length - pics[b]!.name.length || a - b)[0]!;
}
export const sizeHint = (maxDist: number) => (maxDist === 0 ? "identical files" : maxDist <= 5 ? "the same picture" : "similar pictures");

// ---------- Crop boxes ----------
export type Focus = "center" | "top" | "bottom" | "left" | "right";
/** The biggest box of ratio rw:rh that fits the picture, placed by `focus`. Whole pixels, always inside the picture. */
export function cropBox(sw: number, sh: number, rw: number, rh: number, focus: Focus): { x: number; y: number; w: number; h: number } {
  let w = sw, h = Math.round((sw * rh) / rw);
  if (h > sh) { h = sh; w = Math.round((sh * rw) / rh); }
  w = Math.max(1, Math.min(sw, w)); h = Math.max(1, Math.min(sh, h));
  const fx = focus === "left" ? 0 : focus === "right" ? 1 : 0.5, fy = focus === "top" ? 0 : focus === "bottom" ? 1 : 0.5;
  return { x: Math.round((sw - w) * fx), y: Math.round((sh - h) * fy), w, h };
}
