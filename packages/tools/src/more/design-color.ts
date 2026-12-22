import { ToolError } from "@flick/core";

/** Colour maths shared by the design batch. r/g/b are 0-255, a is 0-1. */
export interface Color { r: number; g: number; b: number; a: number }

const NAMED: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00",
  orange: "#ffa500", purple: "#800080", pink: "#ffc0cb", gray: "#808080", grey: "#808080", cyan: "#00ffff",
  magenta: "#ff00ff", lime: "#00ff00", navy: "#000080", teal: "#008080", maroon: "#800000", olive: "#808000",
  silver: "#c0c0c0", coral: "#ff7f50", gold: "#ffd700", indigo: "#4b0082", violet: "#ee82ee", crimson: "#dc143c",
  tomato: "#ff6347", salmon: "#fa8072", turquoise: "#40e0d0", transparent: "#00000000",
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const round = (n: number, d = 0) => { const k = 10 ** d; return Math.round(n * k) / k; };
/** Trim trailing zeros: 1.50 -> "1.5". */
export const fmt = (n: number, d = 4) => String(Number(n.toFixed(d)));

const BAD = "Use a colour like #ff6600, rgb(255 102 0), hsl(24 100% 50%), hsv(24 100% 100%) or oklch(70% 0.2 50).";

function num(s: string | undefined, pctScale = 1): number {
  if (s === undefined) throw new ToolError(BAD);
  const t = s.replace(/deg$/i, "");
  const v = parseFloat(t);
  if (!Number.isFinite(v) || !/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?(%|deg)?$/i.test(s)) throw new ToolError(BAD);
  return s.endsWith("%") ? (v / 100) * pctScale : v;
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hh = ((h % 360) + 360) % 360, a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + hh / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return [f(0), f(8), f(4)];
}
export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255, mx = Math.max(R, G, B), mn = Math.min(R, G, B), d = mx - mn, l = (mx + mn) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d === 0 ? 0 : mx === R ? ((G - B) / d + 6) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
}
export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b) / 255, [h] = rgbToHsl(r, g, b), mn = Math.min(r, g, b) / 255;
  return [h, mx === 0 ? 0 : (mx - mn) / mx, mx];
}
export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const l = v * (1 - s / 2), sl = l === 0 || l === 1 ? 0 : (v - l) / Math.min(l, 1 - l);
  return hslToRgb(h, sl, l);
}
const toLin = (c: number) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const fromLin = (x: number) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);

export function rgbToOklch(r: number, g: number, b: number): [number, number, number] {
  const R = toLin(r), G = toLin(g), B = toLin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, Bb);
  return [L, C, C < 1e-4 ? 0 : (((Math.atan2(Bb, A) * 180) / Math.PI) + 360) % 360];
}
export function oklchToRgb(L: number, C: number, H: number): [number, number, number] {
  const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    fromLin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** Parse HEX (3/4/6/8), rgb(), hsl(), hsv(), oklch() or a short list of names. */
export function parseAnyColor(input: string): Color {
  let t = input.trim().toLowerCase();
  if (!t) throw new ToolError("Add a colour first. " + BAD);
  if (Object.hasOwn(NAMED, t)) t = NAMED[t]!;
  const hex = t.match(/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/);
  if (hex) {
    let h = hex[1]!;
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    const v = [0, 2, 4, 6].map((i) => (h.length > i ? parseInt(h.slice(i, i + 2), 16) : 255));
    return { r: v[0]!, g: v[1]!, b: v[2]!, a: round(v[3]! / 255, 3) };
  }
  const fn = t.match(/^(rgba?|hsla?|hsv|hsb|oklch)\(\s*([^)]*)\)$/);
  if (!fn) throw new ToolError(BAD);
  const parts = fn[2]!.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4) throw new ToolError(BAD);
  const alpha = parts[3] === undefined ? 1 : clamp(num(parts[3], 1), 0, 1);
  const kind = fn[1]!;
  if (kind.startsWith("rgb")) {
    const [r, g, b] = [0, 1, 2].map((i) => clamp(num(parts[i], 255), 0, 255));
    return { r: r!, g: g!, b: b!, a: alpha };
  }
  if (kind.startsWith("hsl") || kind === "hsv" || kind === "hsb") {
    // CSS also allows these without "%": hsl(24 100 50). Read anything above 1 as a percentage, not as "full".
    const pct = (p: string | undefined) => { const v = num(p, 1); return clamp(!p!.endsWith("%") && v > 1 ? v / 100 : v, 0, 1); };
    const h = num(parts[0]), s = pct(parts[1]), x = pct(parts[2]);
    const [r, g, b] = kind.startsWith("hsl") ? hslToRgb(h, s, x) : hsvToRgb(h, s, x);
    return { r, g, b, a: alpha };
  }
  const [r, g, b] = oklchToRgb(clamp(num(parts[0], 1), 0, 1), Math.max(0, num(parts[1], 0.4)), num(parts[2]));
  return { r: clamp(r, 0, 255), g: clamp(g, 0, 255), b: clamp(b, 0, 255), a: alpha };
}

const h2 = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0");
export const toHex = (c: Color) => `#${h2(c.r)}${h2(c.g)}${h2(c.b)}${c.a < 1 ? h2(c.a * 255) : ""}`;
export const toRgbCss = (c: Color) =>
  c.a < 1 ? `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${fmt(c.a, 3)})` : `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;
export const withAlpha = (c: Color, a: number): Color => ({ ...c, a: clamp(a, 0, 1) });
export function toHslCss(c: Color): string {
  const [h, s, l] = rgbToHsl(c.r, c.g, c.b);
  return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%${c.a < 1 ? ` / ${fmt(c.a, 3)}` : ""})`;
}
export function toHsvCss(c: Color): string {
  const [h, s, v] = rgbToHsv(c.r, c.g, c.b);
  return `hsv(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(v * 100)}%)`;
}
export function toOklchCss(c: Color): string {
  const [L, C, H] = rgbToOklch(c.r, c.g, c.b);
  return `oklch(${fmt(L * 100, 2)}% ${fmt(C, 4)} ${fmt(H, 2)}${c.a < 1 ? ` / ${fmt(c.a, 3)}` : ""})`;
}

/** Blend a toward b by t (0..1) in sRGB. */
export const mix = (a: Color, b: Color, t: number): Color => ({
  r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: a.a + (b.a - a.a) * t,
});
export const rotateHue = (c: Color, deg: number): Color => {
  const [h, s, l] = rgbToHsl(c.r, c.g, c.b);
  const [r, g, b] = hslToRgb(h + deg, s, l);
  return { r, g, b, a: c.a };
};

export function luminance(c: Color): number {
  return 0.2126 * toLin(c.r) + 0.7152 * toLin(c.g) + 0.0722 * toLin(c.b);
}
export function contrastRatio(fg: Color, bg: Color): number {
  const a = luminance(fg), b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
/** Put a translucent colour on top of an opaque background. */
export const flatten = (fg: Color, bg: Color): Color => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
/** Black or white, whichever reads better on c. */
export const readableOn = (c: Color): Color => (contrastRatio({ r: 0, g: 0, b: 0, a: 1 }, c) >= contrastRatio({ r: 255, g: 255, b: 255, a: 1 }, c) ? { r: 0, g: 0, b: 0, a: 1 } : { r: 255, g: 255, b: 255, a: 1 });

/** Small seedable PRNG (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
