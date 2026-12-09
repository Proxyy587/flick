/** A tiny page layout engine shared by the Resume Builder and the Invoice Generator.
 *  Layout produces drawing commands in points with the origin at the top left (y grows downward). The live preview draws the very same commands the PDF exporter does, so what you see is what you save. */

export type FontKey = "r" | "b" | "i";
export type Cmd =
  | { k: "text"; x: number; y: number; s: string; size: number; font: FontKey; color: string; align?: "l" | "r" | "c"; link?: string }
  | { k: "rect"; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; sw?: number; r?: number }
  | { k: "line"; x1: number; y1: number; x2: number; y2: number; color: string; w: number }
  | { k: "image"; x: number; y: number; w: number; h: number; id: string };
export interface Page { w: number; h: number; cmds: Cmd[] }
export const PAGE_SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const;
export type PageSize = keyof typeof PAGE_SIZES;

/** Width of `text` in points. Must understand every script the fonts cover (see runs). */
export type Measure = (font: FontKey, size: number, text: string) => number;

/** Devanagari (and the joiners used with it) is set in its own font; everything else in the main one. */
export const isDeva = (cp: number) => (cp >= 0x900 && cp <= 0x97f) || cp === 0x200c || cp === 0x200d || (cp >= 0xa8e0 && cp <= 0xa8ff);
export function runs(text: string): { s: string; deva: boolean }[] {
  const out: { s: string; deva: boolean }[] = []; let cur: { s: string; deva: boolean } | null = null;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!, space = cp === 0x20;
    const deva: boolean = space && cur ? cur.deva : isDeva(cp);                // a space stays with the run before it
    if (cur && cur.deva === deva) cur.s += ch; else { cur = { s: ch, deva }; out.push(cur); }
  }
  return out;
}

/** Breaks `text` into lines no wider than `maxW`. Honours "\n", keeps words whole, splits a word only when it alone is too wide. */
export function wrap(measure: Measure, font: FontKey, size: number, text: string, maxW: number): string[] {
  const lines: string[] = [];
  for (const para of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (!para.trim()) { lines.push(""); continue; }
    let line = "";
    for (const word of para.split(/ +/).filter(Boolean)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (measure(font, size, tryLine) <= maxW) { line = tryLine; continue; }
      if (line) { lines.push(line); line = ""; }
      if (measure(font, size, word) <= maxW) { line = word; continue; }
      let chunk = "";                                                     // one very long word (a URL): split by characters
      for (const ch of word) { if (chunk && measure(font, size, chunk + ch) > maxW) { lines.push(chunk); chunk = ""; } chunk += ch; }
      line = chunk;
    }
    lines.push(line);
  }
  return lines;
}

/** Cuts `text` with an ellipsis so that it fits `maxW`. */
export function fit(measure: Measure, font: FontKey, size: number, text: string, maxW: number): string {
  if (measure(font, size, text) <= maxW) return text;
  let t = text; while (t.length > 1 && measure(font, size, t + "…") > maxW) t = t.slice(0, -1); return t + "…";
}

/** A cursor that moves down the page, starts a new page when something does not fit, and collects the commands. */
export class Flow {
  pages: Page[] = []; page!: Page; y = 0;
  constructor(readonly W: number, readonly H: number, readonly mt: number, readonly mb: number, readonly ml: number, readonly mr: number, private onPage?: (p: Page, index: number) => void) { this.newPage(); }
  get cw() { return this.W - this.ml - this.mr; }
  get left() { return this.ml; } get right() { return this.W - this.mr; }
  newPage() { this.page = { w: this.W, h: this.H, cmds: [] }; this.pages.push(this.page); this.y = this.mt; this.onPage?.(this.page, this.pages.length - 1); }
  /** Makes sure `h` points fit on this page, otherwise starts a new one. Returns true when it did. */
  need(h: number): boolean { if (this.y + h > this.H - this.mb && this.y > this.mt + 1) { this.newPage(); return true; } return false; }
  add(c: Cmd) { this.page.cmds.push(c); }
  space(h: number) { this.y += h; }
  text(s: string, x: number, size: number, font: FontKey, color: string, align: "l" | "r" | "c" = "l", link?: string) { this.add({ k: "text", x, y: this.y, s, size, font, color, align, link }); }
}

export const hex = (c: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})$/i.exec(c.trim()); const n = m ? parseInt(m[1]!, 16) : 0; return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
/** Mixes a colour with white: 0 keeps it, 1 is white. Used for soft rules and tints. */
export function tint(c: string, amount: number): string { const [r, g, b] = hex(c).map((v) => Math.round((v + (1 - v) * amount) * 255)); return `#${[r, g, b].map((v) => v!.toString(16).padStart(2, "0")).join("")}`; }
/** True if text in `fg` on `bg` is hard to read (contrast below 3:1). */
export function lowContrast(fg: string, bg: string): boolean {
  const lum = (c: string) => { const [r, g, b] = hex(c).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const a = lum(fg), b = lum(bg), hi = Math.max(a, b), lo = Math.min(a, b); return (hi + 0.05) / (lo + 0.05) < 3;
}
