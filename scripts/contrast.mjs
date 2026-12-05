// Computes WCAG contrast for the design tokens in both themes. Exit code 1 if any text pair < 4.5 (or UI pair < 3).
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("../apps/web/src/styles/tokens.css", import.meta.url), "utf8");
const block = (sel) => css.match(new RegExp(sel.replace(/[[\]"]/g, "\\$&") + "\\s*\\{([^}]*)\\}"))?.[1] ?? "";
const vars = (b) => Object.fromEntries([...b.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const light = vars(block(":root")), dark = { ...light, ...vars(block(':root[data-theme="dark"]')) };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (fg, bg, a) => fg.map((v, i) => Math.round(v * a + bg[i] * (1 - a)));
let bad = 0;
for (const [theme, t] of [["light", light], ["dark", dark]]) {
  const ink = hex(t.ink);
  const levels = { ink: 1, "ink-2": Number(/(\d+)%/.exec(t["ink-2"] ?? light["ink-2"])[1]) / 100, "ink-3": Number(/(\d+)%/.exec(t["ink-3"] ?? light["ink-3"])[1]) / 100 };
  for (const surf of ["app", "panel", "raised", "control", "inset", "hover"]) {
    for (const [name, a] of Object.entries(levels)) { const r = ratio(mix(ink, hex(t[surf]), a), hex(t[surf])); const ok = r >= 4.5; if (!ok) bad++; console.log(`${theme.padEnd(5)} ${name.padEnd(6)} on ${surf.padEnd(7)} ${r.toFixed(2)} ${ok ? "ok" : "FAIL (<4.5)"}`); }
  }
  for (const [fgN, bgN, min] of [["accent-text", "app", 4.5], ["accent-text", "raised", 4.5], ["on-accent", "accent", 4.5], ["ok", "raised", 4.5], ["danger", "raised", 4.5], ["warn", "raised", 4.5], ["focus", "app", 3], ["focus", "raised", 3], ["focus", "control", 3]]) {
    const r = ratio(hex(t[fgN]), hex(t[bgN])); const ok = r >= min; if (!ok) bad++; console.log(`${theme.padEnd(5)} ${fgN} on ${bgN}`.padEnd(34) + `${r.toFixed(2)} ${ok ? "ok" : `FAIL (<${min})`}`);
  }
}
process.exit(bad ? 1 : 0);
