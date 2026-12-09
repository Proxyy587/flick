/** Pure helpers for the OCR tool: languages, picture clean-up maths and text tidying. No DOM, so they are tested in Node. */

export interface OcrLang { code: string; name: string; native: string; rtl?: boolean; cjk?: boolean }
/** Every language whose model ships with the site (apps/web/scripts/copy-ocr-assets.mjs copies exactly these). English first, then the rest A to Z. */
export const OCR_LANGS: OcrLang[] = [
  { code: "eng", name: "English", native: "English" },
  { code: "ara", name: "Arabic", native: "العربية", rtl: true },
  { code: "ben", name: "Bengali", native: "বাংলা" },
  { code: "chi_sim", name: "Chinese (Simplified)", native: "简体中文", cjk: true },
  { code: "nld", name: "Dutch", native: "Nederlands" },
  { code: "fra", name: "French", native: "Français" },
  { code: "deu", name: "German", native: "Deutsch" },
  { code: "guj", name: "Gujarati", native: "ગુજરાતી" },
  { code: "hin", name: "Hindi", native: "हिन्दी" },
  { code: "ind", name: "Indonesian", native: "Bahasa Indonesia" },
  { code: "ita", name: "Italian", native: "Italiano" },
  { code: "jpn", name: "Japanese", native: "日本語", cjk: true },
  { code: "kan", name: "Kannada", native: "ಕನ್ನಡ" },
  { code: "kor", name: "Korean", native: "한국어", cjk: true },
  { code: "mal", name: "Malayalam", native: "മലയാളം" },
  { code: "mar", name: "Marathi", native: "मराठी" },
  { code: "pan", name: "Punjabi", native: "ਪੰਜਾਬੀ" },
  { code: "pol", name: "Polish", native: "Polski" },
  { code: "por", name: "Portuguese", native: "Português" },
  { code: "rus", name: "Russian", native: "Русский" },
  { code: "spa", name: "Spanish", native: "Español" },
  { code: "tam", name: "Tamil", native: "தமிழ்" },
  { code: "tel", name: "Telugu", native: "తెలుగు" },
  { code: "tur", name: "Turkish", native: "Türkçe" },
  { code: "urd", name: "Urdu", native: "اردو", rtl: true },
  { code: "vie", name: "Vietnamese", native: "Tiếng Việt" },
];
export const MAX_LANGS = 3;
export const langByCode = (c: string) => OCR_LANGS.find((l) => l.code === c);
/** Keeps known codes, drops duplicates, caps at MAX_LANGS, never returns an empty list. */
export function cleanLangs(codes: string[]): string[] {
  const out: string[] = []; for (const c of codes) if (langByCode(c) && !out.includes(c)) out.push(c);
  return out.length ? out.slice(0, MAX_LANGS) : ["eng"];
}

/** Page segmentation presets shown to people in plain words. The value is Tesseract's PSM number. */
export const LAYOUTS = [
  { value: "3", label: "Automatic", hint: "Best for most pages, columns and mixed layouts." },
  { value: "4", label: "One column", hint: "A single column of text of different sizes, like a menu or a receipt." },
  { value: "6", label: "One block", hint: "A single uniform block, such as a paragraph or a screenshot." },
  { value: "7", label: "One line", hint: "A single line of text, such as a caption or a license plate." },
  { value: "11", label: "Scattered text", hint: "Find as much text as possible in no particular order: signs, labels, diagrams." },
] as const;

/* ---------- picture preparation ---------- */

/** Scale so the text is neither too small to read nor wastefully huge. Returns 1 when the picture is already a good size. */
export function targetScale(w: number, h: number): number {
  const long = Math.max(w, h);
  if (long <= 0) return 1;
  if (long < 1400) return Math.min(3, 2000 / long);       // small screenshots and phone crops read much better enlarged
  if (long > 4600) return 4000 / long;                    // very large scans are slow and gain nothing
  return 1;
}

/** ITU-R BT.601 luma, one byte per pixel. Transparent pixels count as white paper. */
export function toGray(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const n = rgba.length >> 2, g = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const a = rgba[p + 3]! / 255, l = 0.299 * rgba[p]! + 0.587 * rgba[p + 1]! + 0.114 * rgba[p + 2]!;
    g[i] = Math.round(l * a + 255 * (1 - a));
  }
  return g;
}

/** Stretches the tones so the darkest 1% become black and the lightest 1% white. Faded and dim photos get readable. Returns the new array. */
export function stretchLevels(gray: Uint8Array, clip = 0.01): Uint8Array {
  const hist = new Uint32Array(256); for (let i = 0; i < gray.length; i++) hist[gray[i]!]!++;
  const cut = gray.length * clip; let lo = 0, hi = 255, acc = 0;
  for (; lo < 255; lo++) { acc += hist[lo]!; if (acc > cut) break; }
  acc = 0; for (; hi > 0; hi--) { acc += hist[hi]!; if (acc > cut) break; }
  if (hi - lo < 16) return gray.slice();                  // a flat picture: stretching would only add noise
  const out = new Uint8Array(gray.length), k = 255 / (hi - lo);
  for (let i = 0; i < gray.length; i++) out[i] = Math.max(0, Math.min(255, Math.round((gray[i]! - lo) * k)));
  return out;
}

/** Otsu's threshold: the grey level that best separates ink from paper. */
export function otsu(gray: Uint8Array): number {
  const hist = new Float64Array(256); for (let i = 0; i < gray.length; i++) hist[gray[i]!]!++;
  const total = gray.length; let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t]!;
  let wB = 0, sumB = 0, best = 0, thr = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]!; if (!wB) continue; const wF = total - wB; if (!wF) break;
    sumB += t * hist[t]!; const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; thr = t; }
  }
  return thr;
}

export interface Prep { grayscale: boolean; levels: boolean; blackWhite: boolean }
/** Applies the chosen clean-ups to RGBA pixels in place. With every option off the pixels are untouched. */
export function prepare(rgba: Uint8ClampedArray, o: Prep): void {
  if (!o.grayscale && !o.levels && !o.blackWhite) return;
  let g = toGray(rgba);
  if (o.levels) g = stretchLevels(g);
  if (o.blackWhite) { const t = otsu(g); for (let i = 0; i < g.length; i++) g[i] = g[i]! > t ? 255 : 0; }
  for (let i = 0, p = 0; i < g.length; i++, p += 4) { rgba[p] = rgba[p + 1] = rgba[p + 2] = g[i]!; rgba[p + 3] = 255; }
}

/* ---------- text ---------- */

export interface TidyOptions { joinLines: boolean; fixHyphens: boolean; cjk?: boolean }
/** Cleans OCR output: normalises newlines, trims trailing spaces, removes runs of blank lines, and optionally rejoins wrapped lines and hyphenated words. */
export function tidyText(raw: string, o: TidyOptions): string {
  let t = raw.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/\u000c/g, "\n");
  if (o.fixHyphens) t = t.replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2");
  if (o.joinLines) {
    t = t.split(/\n{2,}/).map((para) => para.split("\n").map((s) => s.trim()).filter(Boolean).reduce((acc, s) => (acc ? acc + (o.cjk ? "" : " ") + s : s), "")).join("\n\n");
  }
  return t.replace(/\n{3,}/g, "\n\n").trim();
}

export interface PageText { name: string; text: string }
/** One text for several pages. With markers each page starts with `--- name ---`. */
export function combine(pages: PageText[], markers: boolean): string {
  const live = pages.filter((p) => p.text.trim());
  if (live.length === 1 && !markers) return live[0]!.text;
  return live.map((p) => (markers ? `--- ${p.name} ---\n${p.text.trim()}` : p.text.trim())).join("\n\n");
}

export const confidenceLabel = (c: number) => (c >= 85 ? "High" : c >= 65 ? "Medium" : "Low");
export const countWords = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);
/** `scan.final.PNG` to `scan.final`. */
export const stemOf = (name: string) => name.replace(/\.[^./\\]+$/, "") || "text";

export interface WordBox { text: string; conf: number; x0: number; y0: number; x1: number; y1: number }
interface BlockLike { paragraphs?: { lines?: { words?: { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }[] }[] }[] }
/** Flattens Tesseract's blocks into a list of word boxes, skipping empty words. Coordinates are those of the picture that was recognised. */
export function wordBoxes(blocks: BlockLike[] | null | undefined): WordBox[] {
  const out: WordBox[] = [];
  for (const b of blocks ?? []) for (const p of b.paragraphs ?? []) for (const l of p.lines ?? []) for (const w of l.words ?? []) if (w.text?.trim()) out.push({ text: w.text, conf: w.confidence, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 });
  return out;
}
