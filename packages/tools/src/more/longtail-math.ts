/** Pure helpers for the long-tail tools (Indian ID checks, GST/HRA maths, text tricks, size fitting). No DOM, so they are unit-tested in Node. */

/* ---------- text ---------- */
export type BreakMode = "space" | "none" | "comma";
/** Join lines. With keepParagraphs, a blank line still separates paragraphs. */
export function removeLineBreaks(text: string, mode: BreakMode, keepParagraphs: boolean, collapse: boolean): string {
  const sep = mode === "space" ? " " : mode === "comma" ? ", " : "";
  const t = text.replace(/\r\n?/g, "\n");
  const join = (s: string) => {
    const lines = s.split("\n").map((l) => (mode === "none" ? l : l.trim())).filter((l) => (mode === "none" ? l.length > 0 : l !== ""));
    const out = lines.join(sep);
    return collapse ? out.replace(/ {2,}/g, " ") : out;
  };
  return keepParagraphs ? t.split(/\n{2,}/).map(join).filter((p) => p !== "").join("\n\n") : join(t);
}

const graphemes = (s: string): string[] => (typeof Intl !== "undefined" && "Segmenter" in Intl ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)].map((x) => x.segment) : Array.from(s));
export type ReverseMode = "chars" | "words" | "each-word";
export function reverseText(text: string, mode: ReverseMode): string {
  if (mode === "chars") return graphemes(text).reverse().join("");
  if (mode === "words") return text.split(/(\s+)/).reverse().join("");
  return text.replace(/\S+/g, (w) => graphemes(w).reverse().join(""));
}

export function repeatText(text: string, times: number, sep: "none" | "space" | "newline" | "comma", maxChars = 5_000_000): string {
  const n = Math.floor(times);
  if (!(n >= 1)) throw new Error("Repeat at least once.");
  const s = sep === "space" ? " " : sep === "newline" ? "\n" : sep === "comma" ? ", " : "";
  if ((text.length + s.length) * n > maxChars) throw new Error("That would be longer than 5 million characters. Use a smaller number.");
  return Array(n).fill(text).join(s);
}

/* ---------- Indian IDs ---------- */
const PAN_TYPES: Record<string, string> = { P: "Individual", C: "Company", H: "Hindu Undivided Family", F: "Firm or LLP", A: "Association of Persons", T: "Trust", B: "Body of Individuals", L: "Local authority", J: "Artificial juridical person", G: "Government" };
export interface PanResult { valid: boolean; reason?: string; holder?: string; fifth?: string }
/** Format check only: a PAN has no public checksum, so this cannot tell whether it was ever issued. */
export function checkPan(raw: string): PanResult {
  const p = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (p.length !== 10) return { valid: false, reason: `A PAN has 10 characters; this has ${p.length}.` };
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(p)) return { valid: false, reason: "The pattern is 5 letters, 4 digits, 1 letter (for example ABCDE1234F)." };
  const holder = PAN_TYPES[p[3]!];
  if (!holder) return { valid: false, reason: `The 4th character (${p[3]}) is not a holder type. It must be one of ${Object.keys(PAN_TYPES).join(", ")}.` };
  return { valid: true, holder, fifth: p[4] };
}

const GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const code = GST_CHARS.indexOf(first14[i]!);
    const prod = code * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(prod / 36) + (prod % 36);
  }
  return GST_CHARS[(36 - (sum % 36)) % 36]!;
}
export const GST_STATES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory", "99": "Centre Jurisdiction",
};
export interface GstinResult { valid: boolean; reason?: string; state?: string; pan?: string; entity?: string; checkChar?: string }
/** Checks length, pattern, state code and the check character. It cannot tell whether the number is registered. */
export function checkGstin(raw: string): GstinResult {
  const g = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (g.length !== 15) return { valid: false, reason: `A GSTIN has 15 characters; this has ${g.length}.` };
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return { valid: false, reason: "The pattern is 2 digits (state), 10 characters of PAN, 1 entity digit or letter, the letter Z, and a check character." };
  const state = GST_STATES[g.slice(0, 2)];
  if (!state) return { valid: false, reason: `${g.slice(0, 2)} is not a state code.` };
  const pan = checkPan(g.slice(2, 12));
  if (!pan.valid) return { valid: false, reason: `The PAN inside it is not valid: ${pan.reason}` };
  const want = gstinCheckChar(g.slice(0, 14));
  if (g[14] !== want) return { valid: false, reason: `The last character should be ${want}, not ${g[14]}. Check for a typing mistake.`, checkChar: want };
  return { valid: true, state, pan: g.slice(2, 12), entity: g[12], checkChar: want };
}

/* ---------- Luhn ---------- */
export function luhnValid(digits: string): boolean {
  if (!/^\d{12,19}$/.test(digits)) return false;
  let sum = 0, dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) { let d = Number(digits[i]); if (dbl) { d *= 2; if (d > 9) d -= 9; } sum += d; dbl = !dbl; }
  return sum % 10 === 0;
}
export function cardBrand(d: string): string {
  if (/^4/.test(d)) return "Visa";
  if (/^(5[1-5]|2(2[2-9][1-9]|2[3-9]|[3-6]|7[01]|720))/.test(d)) return "Mastercard";
  if (/^3[47]/.test(d)) return "American Express";
  if (/^3(0[0-5]|[689])/.test(d)) return "Diners Club";
  if (/^(6011|65|64[4-9])/.test(d)) return "Discover";
  if (/^35(2[89]|[3-8])/.test(d)) return "JCB";
  return "Unknown";
}

/* ---------- money ---------- */
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export interface GstResult { net: number; gst: number; gross: number; cgst: number; sgst: number; igst: number }
/** `mode` "add": amount is before tax. "remove": amount already includes GST. Intra-state splits into CGST + SGST halves. */
export function gst(amount: number, rate: number, mode: "add" | "remove", interstate: boolean): GstResult {
  const net = mode === "add" ? amount : amount / (1 + rate / 100);
  const gross = mode === "add" ? amount * (1 + rate / 100) : amount;
  const tax = r2(gross) - r2(net);
  const half = r2(tax / 2);
  return { net: r2(net), gst: r2(tax), gross: r2(gross), cgst: interstate ? 0 : half, sgst: interstate ? 0 : r2(tax - half), igst: interstate ? r2(tax) : 0 };
}

/** Old-regime HRA exemption (Section 10(13A)): the least of HRA received, rent paid minus 10% of salary, and 50% (metro) or 40% of salary, where salary = basic + DA. All figures per year. */
export function hraExemption(basicDa: number, hraReceived: number, rentPaid: number, metro: boolean) {
  const rentMinus = Math.max(0, rentPaid - 0.1 * basicDa), cap = (metro ? 0.5 : 0.4) * basicDa;
  const parts = { received: hraReceived, rentMinus10: rentMinus, percentOfSalary: cap };
  const exempt = r2(Math.max(0, Math.min(parts.received, parts.rentMinus10, parts.percentOfSalary)));
  return { ...parts, exempt, taxable: r2(Math.max(0, hraReceived - exempt)) };
}

/* ---------- images ---------- */
export const PHOTO_PRESETS: Record<string, { label: string; w: number; h: number }> = {
  "india-35x45": { label: "India passport / visa, 35 × 45 mm", w: 35, h: 45 },
  "us-51x51": { label: "US passport, 2 × 2 in (51 × 51 mm)", w: 50.8, h: 50.8 },
  "eu-35x45": { label: "UK / Schengen / Australia, 35 × 45 mm", w: 35, h: 45 },
  "pan-25x35": { label: "Small ID photo, 25 × 35 mm", w: 25, h: 35 },
  "stamp-20x25": { label: "Stamp size, 20 × 25 mm", w: 20, h: 25 },
  "square-40": { label: "Square, 40 × 40 mm", w: 40, h: 40 },
};
export const mmToPx = (mm: number, dpi: number) => Math.max(1, Math.round((mm / 25.4) * dpi));
/** Largest source rectangle with the target's aspect, positioned by focusY (0 = top, 0.5 = centre). */
export function coverRect(sw: number, sh: number, tw: number, th: number, focusY = 0.5) {
  const target = tw / th, src = sw / sh;
  if (src > target) { const w = Math.round(sh * target); return { sx: Math.round((sw - w) / 2), sy: 0, sw: w, sh }; }
  const h = Math.round(sw / target);
  return { sx: 0, sy: Math.round((sh - h) * Math.min(1, Math.max(0, focusY))), sw, sh: h };
}

export interface FitResult { bytes: Uint8Array; quality: number; scale: number; hit: boolean }
/** Find the best picture that is at most `target` bytes: binary-search the quality, and shrink the picture in steps when even the lowest quality is too big. */
export async function fitToBytes(encode: (scale: number, quality: number) => Promise<Uint8Array>, target: number, opts: { minQuality?: number; minScale?: number } = {}): Promise<FitResult> {
  const minQ = opts.minQuality ?? 0.1, minScale = opts.minScale ?? 0.1;
  let scale = 1, last: FitResult | null = null;
  for (let step = 0; step < 24; step++) {
    const top = await encode(scale, 0.95);
    if (top.length <= target) return { bytes: top, quality: 0.95, scale, hit: true };
    const low = await encode(scale, minQ);
    if (low.length <= target) {
      let lo = minQ, hi = 0.95, best = low, bq = minQ;
      for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2, b = await encode(scale, mid); if (b.length <= target) { best = b; bq = mid; lo = mid; } else hi = mid; }
      return { bytes: best, quality: Math.round(bq * 100) / 100, scale, hit: true };
    }
    last = { bytes: low, quality: minQ, scale, hit: false };
    if (scale <= minScale) break;
    scale = Math.max(minScale, scale * 0.8);
  }
  return last!;
}
