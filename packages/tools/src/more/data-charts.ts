import { ToolError } from "@flick/core";
import { fmt, histogramBins, maxOf, minOf } from "./data-lib";

// Control characters are not allowed in XML and would make the SVG unreadable.
export const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const PALETTE = ["#2563eb", "#f97316", "#16a34a", "#9333ea", "#dc2626", "#0891b2", "#ca8a04", "#db2777", "#4b5563", "#65a30d"];
const W = 720, H = 420, L = 64, R = 24, T = 48, B = 80;
const PW = W - L - R, PH = H - T - B;

export function niceTicks(min: number, max: number, count = 5): { lo: number; hi: number; ticks: number[] } {
  if (min === max) { if (min === 0) max = 1; else if (min > 0) min = 0; else max = 0; }
  const raw = (max - min) / count, mag = 10 ** Math.floor(Math.log10(raw)), norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const lo = Math.floor(min / step + 1e-9) * step, hi = Math.ceil(max / step - 1e-9) * step, ticks: number[] = [];
  for (let k = 0; lo + k * step <= hi + step / 2; k++) ticks.push(+(lo + k * step).toPrecision(12));
  return { lo: ticks[0]!, hi: ticks[ticks.length - 1]!, ticks };
}
const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const doc = (title: string, inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="12">\n` +
  `<rect width="${W}" height="${H}" fill="#ffffff"/>\n<text x="${W / 2}" y="28" text-anchor="middle" font-size="16" font-weight="600" fill="#111827">${esc(title)}</text>\n${inner}\n</svg>\n`;

function yGrid(lo: number, hi: number, ticks: number[]): { y: (v: number) => number; svg: string } {
  const y = (v: number) => T + PH - ((v - lo) / (hi - lo)) * PH;
  const svg = ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" stroke="${t === 0 ? "#6b7280" : "#e5e7eb"}"/><text x="${L - 8}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end" fill="#4b5563">${esc(fmt(t))}</text>`).join("\n");
  return { y, svg };
}
function catLabels(labels: string[], xs: number[]): string {
  const rotate = labels.length > 8;
  return labels.map((l, i) => {
    const x = xs[i]!.toFixed(1);
    return rotate
      ? `<text x="${x}" y="${T + PH + 14}" text-anchor="end" transform="rotate(-35 ${x} ${T + PH + 14})" fill="#374151">${esc(trunc(l, 14))}</text>`
      : `<text x="${x}" y="${T + PH + 18}" text-anchor="middle" fill="#374151">${esc(trunc(l, 14))}</text>`;
  }).join("\n");
}
const axisTitle = (x?: string, y?: string) =>
  (x ? `<text x="${L + PW / 2}" y="${H - 8}" text-anchor="middle" fill="#374151">${esc(x)}</text>` : "") +
  (y ? `<text transform="translate(14 ${T + PH / 2}) rotate(-90)" text-anchor="middle" fill="#374151">${esc(y)}</text>` : "");

export function barChartSvg(labels: string[], values: number[], title: string, xTitle = "", yTitle = ""): string {
  if (!values.length) throw new ToolError("There is nothing to chart.");
  const { lo, hi, ticks } = niceTicks(minOf(values, 0), maxOf(values, 0));
  const { y, svg } = yGrid(lo, hi, ticks), band = PW / values.length, bw = Math.max(1, band * 0.7);
  const xs = values.map((_, i) => L + (i + 0.5) * band);
  const bars = values.map((v, i) => {
    const y0 = y(0), y1 = y(v);
    return `<rect x="${(xs[i]! - bw / 2).toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.5, Math.abs(y0 - y1)).toFixed(1)}" fill="${PALETTE[0]}"><title>${esc(labels[i]!)}: ${esc(fmt(v))}</title></rect>`;
  }).join("\n");
  return doc(title, `${svg}\n${bars}\n${catLabels(labels, xs)}\n${axisTitle(xTitle, yTitle)}`);
}

export function lineChartSvg(labels: string[], values: number[], title: string, xTitle = "", yTitle = ""): string {
  if (!values.length) throw new ToolError("There is nothing to chart.");
  const { lo, hi, ticks } = niceTicks(minOf(values), maxOf(values));
  const { y, svg } = yGrid(lo, hi, ticks), band = PW / values.length;
  const xs = values.map((_, i) => L + (i + 0.5) * band);
  const pts = values.map((v, i) => `${xs[i]!.toFixed(1)},${y(v).toFixed(1)}`);
  const dots = values.length <= 80 ? values.map((v, i) => `<circle cx="${xs[i]!.toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5" fill="${PALETTE[0]}"><title>${esc(labels[i]!)}: ${esc(fmt(v))}</title></circle>`).join("\n") : "";
  const step = Math.ceil(values.length / 12), idx = values.map((_, i) => i).filter((i) => i % step === 0);
  return doc(title, `${svg}\n<polyline points="${pts.join(" ")}" fill="none" stroke="${PALETTE[0]}" stroke-width="2"/>\n${dots}\n${catLabels(idx.map((i) => labels[i]!), idx.map((i) => xs[i]!))}\n${axisTitle(xTitle, yTitle)}`);
}

export function scatterChartSvg(xv: number[], yv: number[], title: string, xTitle = "", yTitle = ""): string {
  if (!xv.length) throw new ToolError("There is nothing to chart.");
  const xt = niceTicks(minOf(xv), maxOf(xv)), yt = niceTicks(minOf(yv), maxOf(yv));
  const { y, svg } = yGrid(yt.lo, yt.hi, yt.ticks), x = (v: number) => L + ((v - xt.lo) / (xt.hi - xt.lo)) * PW;
  const xAx = xt.ticks.map((t) => `<line x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${T}" y2="${T + PH}" stroke="#f3f4f6"/><text x="${x(t).toFixed(1)}" y="${T + PH + 18}" text-anchor="middle" fill="#374151">${esc(fmt(t))}</text>`).join("\n");
  const dots = xv.map((v, i) => `<circle cx="${x(v).toFixed(1)}" cy="${y(yv[i]!).toFixed(1)}" r="4" fill="${PALETTE[0]}" fill-opacity="0.7"><title>${esc(fmt(v))}, ${esc(fmt(yv[i]!))}</title></circle>`).join("\n");
  return doc(title, `${xAx}\n${svg}\n${dots}\n${axisTitle(xTitle, yTitle)}`);
}

export function histogramSvg(values: number[], bins: number, title: string, xTitle = "", yTitle = "Count"): string {
  if (!values.length) throw new ToolError("There is nothing to chart.");
  const h = histogramBins(values, Math.max(1, Math.round(bins))), n = h.counts.length;
  const { lo, hi, ticks } = niceTicks(0, maxOf(h.counts));
  const { y, svg } = yGrid(lo, hi, ticks), bw = PW / n, w = n === 1 ? 0 : (h.hi - h.lo) / n;
  const edge = (i: number) => fmt(+(h.lo + i * w).toPrecision(6));
  const bars = h.counts.map((c, i) => `<rect x="${(L + i * bw + 0.5).toFixed(1)}" y="${y(c).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${Math.max(0, y(0) - y(c)).toFixed(1)}" fill="${PALETTE[0]}"><title>${esc(edge(i))} to ${esc(edge(i + 1))}: ${c}</title></rect>`).join("\n");
  const every = Math.ceil((n + 1) / 11);
  const lab = Array.from({ length: n + 1 }, (_, i) => i).filter((i) => i % every === 0 || i === n).map((i) => `<text x="${(L + i * bw).toFixed(1)}" y="${T + PH + 16}" text-anchor="middle" fill="#374151">${esc(n === 1 ? fmt(h.lo) : edge(i))}</text>`).join("\n");
  return doc(title, `${svg}\n${bars}\n${lab}\n${axisTitle(xTitle, yTitle)}`);
}

export function pieChartSvg(labels: string[], values: number[], title: string): string {
  if (values.some((v) => v < 0)) throw new ToolError("A pie chart cannot show negative values. Try a bar chart instead.");
  let items = labels.map((l, i) => ({ l, v: values[i]! })).filter((x) => x.v > 0);
  if (!items.length) throw new ToolError("A pie chart needs at least one value above zero.");
  items.sort((a, b) => b.v - a.v);
  if (items.length > 10) { const rest = items.slice(9).reduce((a, b) => a + b.v, 0); items = [...items.slice(0, 9), { l: "Other", v: rest }]; }
  const total = items.reduce((a, b) => a + b.v, 0), cx = 230, cy = 235, r = 150;
  let ang = -Math.PI / 2;
  const slices = items.map((it, i) => {
    const color = PALETTE[i % PALETTE.length]!, frac = it.v / total, tip = `<title>${esc(it.l)}: ${esc(fmt(it.v))} (${(frac * 100).toFixed(1)}%)</title>`;
    if (items.length === 1) return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}">${tip}</circle>`;
    const a1 = ang + frac * 2 * Math.PI, p = (a: number) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
    const d = `M ${cx} ${cy} L ${p(ang)} A ${r} ${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${p(a1)} Z`;
    ang = a1;
    return `<path d="${d}" fill="${color}" stroke="#ffffff" stroke-width="1.5">${tip}</path>`;
  }).join("\n");
  const legend = items.map((it, i) => `<rect x="420" y="${80 + i * 24}" width="14" height="14" fill="${PALETTE[i % PALETTE.length]}"/><text x="442" y="${92 + i * 24}" fill="#111827">${esc(trunc(it.l, 24))} (${((it.v / total) * 100).toFixed(1)}%)</text>`).join("\n");
  return doc(title, `${slices}\n${legend}`);
}
