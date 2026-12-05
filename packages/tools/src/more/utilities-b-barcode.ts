import { ToolError } from "@gizmobit/core";

export type BarcodeKind = "code128" | "ean13" | "upca" | "ean8" | "code39";

/** Code 128 bar/space widths for symbols 0..105 plus stop (106). */
export const CODE128: string[] = ("212222,222122,222221,121223,121322,131222,122213,122312,132212,221213,221312,231212,112232,122132,122231,113222,123122,123221,223211,221132,221231,213212,223112,312131,311222,321122,321221,312212,322112,322211,212123,212321,232121,111323,131123,131321,112313,132113,132311,211313,231113,231311,112133,112331,132131,113123,113321,133121,313121,211331,231131,213113,213311,213131,311123,311321,331121,312113,312311,332111,314111,221411,431111,111224,111422,121124,121421,141122,141221,112214,112412,122114,122411,142112,142211,241211,221114,413111,241112,134111,111242,121142,121241,114212,124112,124211,411212,421112,421211,212141,214121,412121,111143,111341,131141,114113,114311,411113,411311,113141,114131,311141,411131,211412,211214,211232,2331112").split(",");

const widthsToBits = (w: string) => {
  let bits = "", bar = true;
  for (const c of w) { bits += (bar ? "1" : "0").repeat(Number(c)); bar = !bar; }
  return bits;
};

export function code128Values(text: string): number[] {
  if (!text) throw new ToolError("Enter the text or number to encode.");
  let vals: number[];
  if (/^\d{2,}$/.test(text) && text.length % 2 === 0) {
    vals = [105];
    for (let i = 0; i < text.length; i += 2) vals.push(Number(text.slice(i, i + 2)));
  } else {
    vals = [104];
    for (const ch of text) {
      const c = ch.codePointAt(0)!;
      if (c < 32 || c > 126) throw new ToolError("Code 128 here supports plain keyboard characters (letters, digits and symbols) only.");
      vals.push(c - 32);
    }
  }
  let sum = vals[0]!;
  for (let i = 1; i < vals.length; i++) sum += i * vals[i]!;
  vals.push(sum % 103, 106);
  return vals;
}
export const code128Bits = (text: string) => code128Values(text).map((v) => widthsToBits(CODE128[v]!)).join("");

/** Code 39 patterns: 9 elements, alternating bar/space, w = wide. */
export const CODE39: Record<string, string> = {
  "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn", "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw", "8": "wnnwnnwnn", "9": "nnwwnnwnn",
  A: "wnnnnwnnw", B: "nnwnnwnnw", C: "wnwnnwnnn", D: "nnnnwwnnw", E: "wnnnwwnnn", F: "nnwnwwnnn", G: "nnnnnwwnw", H: "wnnnnwwnn", I: "nnwnnwwnn", J: "nnnnwwwnn",
  K: "wnnnnnnww", L: "nnwnnnnww", M: "wnwnnnnwn", N: "nnnnwnnww", O: "wnnnwnnwn", P: "nnwnwnnwn", Q: "nnnnnnwww", R: "wnnnnnwwn", S: "nnwnnnwwn", T: "nnnnwnwwn",
  U: "wwnnnnnnw", V: "nwwnnnnnw", W: "wwwnnnnnn", X: "nwnnwnnnw", Y: "wwnnwnnnn", Z: "nwwnwnnnn", "-": "nwnnnnwnw", ".": "wwnnnnwnn", " ": "nwwnnnwnn", "*": "nwnnwnwnn",
  $: "nwnwnwnnn", "/": "nwnwnnnwn", "+": "nwnnnwnwn", "%": "nnnwnwnwn",
};
export function code39Bits(text: string): string {
  const t = text.toUpperCase();
  if (!t) throw new ToolError("Enter the text to encode.");
  const chars = [..."*" + t + "*"];
  return chars.map((c, i) => {
    const p = CODE39[c];
    if (!p || (c === "*" && i > 0 && i < chars.length - 1)) throw new ToolError(`Code 39 cannot encode "${c}". Use capital letters, digits, space and - . $ / + %.`);
    let bits = "", bar = true;
    for (const e of p) { bits += (bar ? "1" : "0").repeat(e === "w" ? 3 : 1); bar = !bar; }
    return bits;
  }).join("0");
}

const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const R = L.map((s) => [...s].map((c) => (c === "1" ? "0" : "1")).join(""));
const G = R.map((s) => [...s].reverse().join(""));
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/** Check digit for the digits that come before it (works for EAN-8, UPC-A and EAN-13). */
export function eanCheckDigit(digits: string): number {
  let sum = 0;
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = 4 - w) sum += Number(digits[i]) * w;
  return (10 - (sum % 10)) % 10;
}
/** Accepts `len-1` digits (check digit added) or `len` digits (check digit verified). */
export function completeEan(input: string, len: number): string {
  const d = input.replace(/[\s-]/g, "");
  if (!/^\d+$/.test(d)) throw new ToolError("Use digits only.");
  if (d.length === len - 1) return d + eanCheckDigit(d);
  if (d.length === len) {
    if (eanCheckDigit(d.slice(0, -1)) !== Number(d[len - 1])) throw new ToolError(`The last digit should be ${eanCheckDigit(d.slice(0, -1))} for this number. Remove it and we will add it for you.`);
    return d;
  }
  throw new ToolError(`Enter ${len - 1} digits (we add the check digit) or all ${len}.`);
}
export function ean13Bits(d13: string): string {
  const par = PARITY[Number(d13[0])]!;
  let s = "101";
  for (let i = 0; i < 6; i++) s += (par[i] === "L" ? L : G)[Number(d13[i + 1])]!;
  s += "01010";
  for (let i = 7; i < 13; i++) s += R[Number(d13[i])]!;
  return s + "101";
}
export function upcaBits(d12: string): string {
  let s = "101";
  for (let i = 0; i < 6; i++) s += L[Number(d12[i])]!;
  s += "01010";
  for (let i = 6; i < 12; i++) s += R[Number(d12[i])]!;
  return s + "101";
}
export function ean8Bits(d8: string): string {
  let s = "101";
  for (let i = 0; i < 4; i++) s += L[Number(d8[i])]!;
  s += "01010";
  for (let i = 4; i < 8; i++) s += R[Number(d8[i])]!;
  return s + "101";
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export function barcodeSvg(bits: string, label: string, opts: { moduleWidth?: number; height?: number; showText?: boolean; quiet?: number } = {}): string {
  const mw = opts.moduleWidth ?? 2, h = opts.height ?? 80, quiet = opts.quiet ?? 10, showText = opts.showText ?? true;
  const width = (bits.length + quiet * 2) * mw, textH = showText ? 22 : 0, total = h + textH + 8;
  let rects = "";
  for (let i = 0; i < bits.length;) {
    if (bits[i] !== "1") { i++; continue; }
    let j = i; while (bits[j] === "1") j++;
    rects += `<rect x="${(i + quiet) * mw}" y="4" width="${(j - i) * mw}" height="${h}"/>`;
    i = j;
  }
  const text = showText ? `<text x="${width / 2}" y="${h + 20}" text-anchor="middle" font-family="monospace" font-size="16" fill="#000">${esc(label)}</text>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${total}" viewBox="0 0 ${width} ${total}"><rect width="${width}" height="${total}" fill="#fff"/><g fill="#000">${rects}</g>${text}</svg>`;
}

export function buildBarcode(kind: BarcodeKind, input: string): { bits: string; label: string } {
  const t = input.trim();
  switch (kind) {
    case "code128": return { bits: code128Bits(t), label: t };
    case "code39": return { bits: code39Bits(t), label: t.toUpperCase() };
    case "ean13": { const d = completeEan(t, 13); return { bits: ean13Bits(d), label: d }; }
    case "upca": { const d = completeEan(t, 12); return { bits: upcaBits(d), label: d }; }
    case "ean8": { const d = completeEan(t, 8); return { bits: ean8Bits(d), label: d }; }
  }
}
