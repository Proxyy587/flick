/** Text layout shared by the browser editor (its text boxes) and the exporter, so what you see is what is saved. */
import type { Align, FontFamily } from "./types";

export const LINE_HEIGHT = 1.2;
/** Distance from the top of the first line box to its baseline, as a fraction of the font size (Helvetica/Times/Courier ascent centred in a 1.2 line box). */
export const BASELINE = { sans: 0.8555, serif: 0.8265, mono: 0.8295 } as const satisfies Record<FontFamily, number>;

export const CSS_FONT: Record<FontFamily, string> = {
  sans: 'Helvetica, Arial, "Liberation Sans", sans-serif',
  serif: '"Times New Roman", Times, "Liberation Serif", serif',
  mono: '"Courier New", Courier, "Liberation Mono", monospace',
};

/** The characters the 14 standard PDF fonts can draw (Windows-1252). Anything else needs a picture of the text. */
const WIN1252_EXTRA = new Set([0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178]);
export function isWinAnsi(ch: string): boolean {
  const c = ch.codePointAt(0)!;
  return c === 9 || c === 10 || (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN1252_EXTRA.has(c);
}
export const needsRaster = (text: string) => { for (const ch of text.replace(/[\r\n\t]/g, "")) if (!isWinAnsi(ch)) return true; return false; };

/** Greedy word wrap. `measure` returns the width of a string in points. A word longer than the box is broken into pieces. */
export function wrapText(text: string, width: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n")) {
    let line = "";
    for (const word of para.split(/(?<= )/)) {
      if (line && measure((line + word).trimEnd()) <= width) { line += word; continue; }
      if (line) { out.push(line.trimEnd()); line = ""; }
      let rest = word;
      while (rest.length > 1 && measure(rest.trimEnd()) > width) { const cut = fitPrefix(rest, width, measure); out.push(rest.slice(0, cut)); rest = rest.slice(cut); }
      line = rest;
    }
    out.push(line.trimEnd());
  }
  return out;
}
function fitPrefix(s: string, width: number, measure: (s: string) => number): number {
  let i = 1;
  while (i < s.length - 1 && measure(s.slice(0, i + 1)) <= width) i++;
  return i;
}
export const lineX = (align: Align, boxX: number, boxW: number, lineW: number) => (align === "center" ? boxX + (boxW - lineW) / 2 : align === "right" ? boxX + boxW - lineW : boxX);
