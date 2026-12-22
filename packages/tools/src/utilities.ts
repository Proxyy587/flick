import { ToolError } from "@flick/core";
import { defineTool, getText, needText, optN, optS } from "./util";

const UNITS: Record<string, Record<string, number>> = {
  length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254 },
  weight: { kg: 1, g: 0.001, mg: 1e-6, lb: 0.45359237, oz: 0.028349523125, t: 1000 },
  data: { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KiB: 1024, MiB: 1048576, GiB: 1073741824, TiB: 1099511627776 },
  time: { s: 1, ms: 0.001, min: 60, h: 3600, d: 86400, wk: 604800 },
  speed: { "m/s": 1, "km/h": 1 / 3.6, mph: 0.44704, kn: 0.514444 },
};
/** Accepts "KM" or "Kib" as well as the exact symbol. */
const unitKey = (raw: string, keys: string[]) => keys.find((k) => k === raw.trim()) ?? keys.find((k) => k.toLowerCase() === raw.trim().toLowerCase());
export function convertUnit(v: number, rawFrom: string, rawTo: string, kind: string): number {
  const keys = kind === "temperature" ? ["C", "F", "K"] : Object.keys(UNITS[kind] ?? {});
  const from = unitKey(rawFrom, keys), to = unitKey(rawTo, keys);
  if (!from || !to) throw new ToolError(`Pick units from the same group. For ${kind} use: ${keys.join(", ")}.`);
  if (kind === "temperature") {
    if ((from === "C" && v < -273.15) || (from === "F" && v < -459.67) || (from === "K" && v < 0)) throw new ToolError("That is below absolute zero, which cannot exist.");
    const c = from === "C" ? v : from === "F" ? (v - 32) * 5 / 9 : v - 273.15;
    return to === "C" ? c : to === "F" ? c * 9 / 5 + 32 : c + 273.15;
  }
  const t = UNITS[kind]!;
  return (v * t[from]!) / t[to]!;
}
export const unitConverter = defineTool({
  id: "unit-converter", name: "Unit Converter", category: "utilities",
  description: "Length, weight, temperature, data size, time and speed.", keywords: ["convert", "metric", "imperial", "temperature", "kg", "miles"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "kind", label: "Group", default: "length", options: [...Object.keys(UNITS), "temperature"].map((v) => ({ value: v, label: v })) },
    { kind: "text", key: "from", label: "From unit", default: "km", placeholder: "km" },
    { kind: "text", key: "to", label: "To unit", default: "mi", placeholder: "mi" },
  ],
  async run(input, o) {
    const v = Number(needText(input, "a number").trim().replace(/,(?=\d{3}(\D|$))/g, ""));
    if (!Number.isFinite(v)) throw new ToolError("Enter a number.");
    const r = convertUnit(v, optS(o, "from"), optS(o, "to"), optS(o, "kind"));
    return { text: `${v} ${optS(o, "from")} = ${Number(r.toPrecision(10))} ${optS(o, "to")}` };
  },
});

export const numberBase = defineTool({
  id: "number-base-converter", name: "Number Base Converter", category: "developer", alsoIn: ["utilities"],
  description: "Binary, octal, decimal and hex, including very large numbers.", keywords: ["binary", "hex", "octal", "decimal", "base"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "select", key: "from", label: "Input base", default: "10", options: [{ value: "2", label: "Binary" }, { value: "8", label: "Octal" }, { value: "10", label: "Decimal" }, { value: "16", label: "Hex" }] }],
  async run(input, o) {
    const base = Number(optS(o, "from"));
    const raw = needText(input, "a number").trim().replace(/[_\s]/g, "").toLowerCase();
    const neg = raw.startsWith("-");
    // Only strip the prefix that belongs to this base: "0b1f" is a valid hex number.
    const prefix = base === 16 ? "0x" : base === 8 ? "0o" : base === 2 ? "0b" : "";
    let s = neg ? raw.slice(1) : raw;
    if (prefix && s.startsWith(prefix)) s = s.slice(2);
    const digits = "0123456789abcdef".slice(0, base);
    if (!s || [...s].some((c) => !digits.includes(c))) throw new ToolError(`Not a valid base ${base} number.`);
    let n = 0n; for (const c of s) n = n * BigInt(base) + BigInt(digits.indexOf(c));
    const sign = neg && n !== 0n ? "-" : "";
    return { text: `Binary   ${sign}${n.toString(2)}\nOctal    ${sign}${n.toString(8)}\nDecimal  ${sign}${n.toString(10)}\nHex      ${sign}${n.toString(16)}` };
  },
});

export function parseColor(s: string): [number, number, number] {
  const t = s.trim().toLowerCase();
  let m = t.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (m) { const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join("") : m[1]!; return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]; }
  m = t.match(/^rgb\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)\s*\)$/);
  if (m) { const v = [m[1], m[2], m[3]].map(Number) as [number, number, number]; if (v.every((x) => x <= 255)) return v; }
  m = t.match(/^hsl\(\s*(\d+)[ ,]+(\d+)%[ ,]+(\d+)%\s*\)$/);
  if (m) {
    const h = Number(m[1]) % 360, s2 = Number(m[2]) / 100, l = Number(m[3]) / 100, a = s2 * Math.min(l, 1 - l);
    const f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  throw new ToolError("Use #ff6600, rgb(255, 102, 0) or hsl(24, 100%, 50%).");
}
export function toHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255, mx = Math.max(R, G, B), mn = Math.min(R, G, B), d = mx - mn, l = (mx + mn) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d === 0 ? 0 : mx === R ? ((G - B) / d + 6) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [Math.round(h * 60) % 360, Math.round(s * 100), Math.round(l * 100)];
}
export const colorConverter = defineTool({
  id: "color-converter", name: "Color Converter", category: "design", alsoIn: ["developer"],
  description: "Convert colours between HEX, RGB and HSL.", keywords: ["color", "colour", "hex", "rgb", "hsl", "css"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const rgb = parseColor(needText(input, "a colour"));
    const [h, s, l] = toHsl(rgb);
    return { text: `HEX  #${rgb.map((x) => x.toString(16).padStart(2, "0")).join("")}\nRGB  rgb(${rgb.join(", ")})\nHSL  hsl(${h}, ${s}%, ${l}%)` };
  },
});

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
export const aspectRatio = defineTool({
  id: "aspect-ratio-calculator", name: "Aspect Ratio Calculator", category: "design", alsoIn: ["utilities", "images"],
  description: "Simplify a size to a ratio and scale it to a new width or height.", keywords: ["ratio", "16:9", "resize", "dimensions", "scale"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "number", key: "newWidth", label: "New width (optional)", default: 0, min: 0 }, { kind: "number", key: "newHeight", label: "New height (optional)", default: 0, min: 0 }],
  async run(input, o) {
    const size = getText(input);
    // "1,920 x 1,080" has thousands separators; "1920,1080" uses the comma as the separator.
    const m = (/[x×:]/i.test(size) ? size.replace(/(\d),(?=\d{3}(\D|$))/g, "$1") : size).match(/(\d+(?:\.\d+)?)\s*[x×:,\s]\s*(\d+(?:\.\d+)?)/);
    if (!m) throw new ToolError("Enter a size like 1920x1080.");
    const w = Number(m[1]), h = Number(m[2]);
    if (!w || !h) throw new ToolError("Width and height must be above zero.");
    const g = Number.isInteger(w) && Number.isInteger(h) ? gcd(w, h) : 1;
    const lines = [`Ratio  ${w / g}:${h / g}`, `Decimal  ${(w / h).toFixed(4)}`];
    if (optN(o, "newWidth") > 0) lines.push(`At width ${optN(o, "newWidth")}  →  ${Math.round((optN(o, "newWidth") * h) / w)} high`);
    if (optN(o, "newHeight") > 0) lines.push(`At height ${optN(o, "newHeight")}  →  ${Math.round((optN(o, "newHeight") * w) / h)} wide`);
    return { text: lines.join("\n") };
  },
});
export const utilityTools = [unitConverter, numberBase, colorConverter, aspectRatio];
