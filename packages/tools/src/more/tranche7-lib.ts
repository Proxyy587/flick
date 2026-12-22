/** Pure logic for tranche 7: CSV compare, transpose and unpivot, readability scores, collage geometry, link-in-bio pages. */
import { escapeXml } from "./tranche5-lib";

// ============================================================ CSV compare
export interface Tab { header: string[]; rows: string[][] }
export interface CompareResult { header: string[]; rows: string[][]; added: number; removed: number; changed: number; same: number; dupKeys: number; onlyInOld: string[]; onlyInNew: string[] }
const norm = (s: string, loose: boolean) => (loose ? s.trim().replace(/\s+/g, " ").toLowerCase() : s);
export function colIdx(header: string[], ref: string, what: string): number {
  const r = ref.trim(); if (!r) throw new Error(`Name the ${what}.`);
  let k = header.findIndex((h) => h.trim().toLowerCase() === r.toLowerCase());
  if (k < 0 && /^\d+$/.test(r) && Number(r) >= 1 && Number(r) <= header.length) k = Number(r) - 1;
  if (k < 0) throw new Error(`There is no column "${r}" for the ${what}. The columns are: ${header.map((h) => h || "(blank)").join(", ")}.`);
  return k;
}
/** Rows are matched by the key column(s), not by position, so a re-sorted file is not a pile of changes. */
export function compareTables(a: Tab, b: Tab, keys: string[], loose: boolean): CompareResult {
  if (!keys.length) throw new Error("Name the column(s) that identify a row, such as an ID or an email.");
  const ka = keys.map((k) => colIdx(a.header, k, "key in the old file")), kb = keys.map((k) => colIdx(b.header, k, "key in the new file"));
  const common = b.header.map((h, j) => ({ h, j, i: a.header.findIndex((x) => x.trim().toLowerCase() === h.trim().toLowerCase()) })).filter((c) => c.i >= 0);
  const onlyInOld = a.header.filter((h) => !b.header.some((x) => x.trim().toLowerCase() === h.trim().toLowerCase())), onlyInNew = b.header.filter((h) => !a.header.some((x) => x.trim().toLowerCase() === h.trim().toLowerCase()));
  const keyOf = (r: string[], ix: number[]) => ix.map((i) => norm(r[i] ?? "", loose)).join("\u0001");
  const old = new Map<string, string[]>(); let dups = 0;
  for (const r of a.rows) { const k = keyOf(r, ka); if (k.replace(/\u0001/g, "") === "") continue; if (old.has(k)) dups++; else old.set(k, r); }
  const seen = new Set<string>(), out: string[][] = []; let added = 0, changed = 0, same = 0;
  for (const r of b.rows) {
    const k = keyOf(r, kb); if (k.replace(/\u0001/g, "") === "") continue;
    if (seen.has(k)) { dups++; continue; } seen.add(k);
    const o = old.get(k);
    if (!o) { added++; out.push(["added", "", ...b.header.map((_, j) => r[j] ?? "")]); continue; }
    const diffs = common.filter((c) => norm(o[c.i] ?? "", loose) !== norm(r[c.j] ?? "", loose));
    if (!diffs.length) { same++; continue; }
    changed++; out.push(["changed", diffs.map((d) => `${d.h}: ${o[d.i] ?? ""} → ${r[d.j] ?? ""}`).join("; "), ...b.header.map((_, j) => r[j] ?? "")]);
  }
  let removed = 0;
  for (const [k, o] of old) if (!seen.has(k)) { removed++; const row = b.header.map((h) => { const i = a.header.findIndex((x) => x.trim().toLowerCase() === h.trim().toLowerCase()); return i >= 0 ? o[i] ?? "" : ""; }); out.push(["removed", "", ...row]); }
  const order = { added: 0, changed: 1, removed: 2 } as Record<string, number>;
  out.sort((x, y) => order[x[0]!]! - order[y[0]!]!);
  return { header: ["Change", "What changed", ...b.header], rows: out, added, removed, changed, same, dupKeys: dups, onlyInOld, onlyInNew };
}

// ============================================================ transpose / unpivot
export const transpose = (rows: string[][]): string[][] => { const w = Math.max(0, ...rows.map((r) => r.length)); return Array.from({ length: w }, (_, c) => rows.map((r) => r[c] ?? "")); };
export function unpivot(t: Tab, idRefs: string[], valueRefs: string[], nameCol: string, valueCol: string, skipEmpty: boolean): Tab & { cells: number } {
  if (!idRefs.length) throw new Error("Name at least one column to keep as it is (an ID or a name).");
  const ids = idRefs.map((r) => colIdx(t.header, r, "column to keep")), set = new Set(ids);
  const vals = valueRefs.length ? valueRefs.map((r) => colIdx(t.header, r, "column to turn into rows")) : t.header.map((_, i) => i).filter((i) => !set.has(i));
  if (!vals.length) throw new Error("There are no other columns to turn into rows.");
  if (vals.some((v) => set.has(v))) throw new Error("A column cannot be both kept and turned into rows.");
  const out: string[][] = [];
  for (const r of t.rows) for (const v of vals) { const x = r[v] ?? ""; if (skipEmpty && x.trim() === "") continue; out.push([...ids.map((i) => r[i] ?? ""), t.header[v]!, x]); }
  return { header: [...ids.map((i) => t.header[i]!), nameCol || "Attribute", valueCol || "Value"], rows: out, cells: out.length };
}

// ============================================================ readability
export function syllables(word: string): number {
  let w = word.toLowerCase().replace(/[^a-z]/g, ""); if (!w) return 0; if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const m = w.match(/[aeiouy]{1,2}/g); return Math.max(1, m ? m.length : 1);
}
export interface Readability { words: number; sentences: number; syllables: number; letters: number; complex: number; flesch: number; fk: number; fog: number; smog: number; ari: number; cli: number; grade: number; label: string; long: string[]; minutes: number }
export const fleschLabel = (s: number) => (s >= 90 ? "Very easy (about age 11)" : s >= 80 ? "Easy" : s >= 70 ? "Fairly easy" : s >= 60 ? "Plain English (about age 13 to 15)" : s >= 50 ? "Fairly difficult" : s >= 30 ? "Difficult (college level)" : "Very difficult (graduate level)");
export function readability(text: string): Readability {
  const sents = text.replace(/\s+/g, " ").replace(/\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|No|Fig|Inc|Ltd|Co)\./g, "$1\u0000").split(/(?<=[.!?]["')\]]?)\s+(?=[A-Z0-9"'(\[])/).map((s) => s.replace(/\u0000/g, ".").trim()).filter((s) => /[A-Za-z]/.test(s));
  const wordsArr = (text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) ?? []), W = wordsArr.length, S = Math.max(1, sents.length);
  if (W < 30) throw new Error("Add at least 30 words. Scores from a few sentences are not reliable.");
  const syl = wordsArr.map(syllables), Y = syl.reduce((a, b) => a + b, 0), L = wordsArr.reduce((a, w) => a + w.replace(/[^A-Za-z]/g, "").length, 0), C = syl.filter((s) => s >= 3).length;
  const flesch = 206.835 - 1.015 * (W / S) - 84.6 * (Y / W), fk = 0.39 * (W / S) + 11.8 * (Y / W) - 15.59, fog = 0.4 * (W / S + 100 * (C / W)), smog = 1.043 * Math.sqrt(C * (30 / S)) + 3.1291;
  const ari = 4.71 * (L / W) + 0.5 * (W / S) - 21.43, cli = 0.0588 * ((L / W) * 100) - 0.296 * ((S / W) * 100) - 15.8, grade = (fk + fog + ari + cli) / 4;
  return { words: W, sentences: S, syllables: Y, letters: L, complex: C, flesch, fk, fog, smog, ari, cli, grade, label: fleschLabel(flesch), long: sents.filter((s) => (s.match(/[A-Za-z]+/g) ?? []).length > 25).map((s) => s.length > 140 ? s.slice(0, 140) + "…" : s).slice(0, 5), minutes: W / 238 };
}

// ============================================================ collage geometry
export interface Cell { x: number; y: number; w: number; h: number }
export const CELL_RATIOS: Record<string, number> = { square: 1, "4:3": 4 / 3, "3:4": 3 / 4, "16:9": 16 / 9, "9:16": 9 / 16, "3:2": 3 / 2 };
/** n cells in `cols` columns; a short last row is centred. Cells have the given width/height ratio; the canvas is `width` wide. */
export function collageLayout(n: number, cols: number, ratio: number, gap: number, margin: number, width: number): { width: number; height: number; cells: Cell[] } {
  if (n < 1) throw new Error("Add at least one picture.");
  const c = Math.max(1, Math.min(cols, n)), rows = Math.ceil(n / c), cw = (width - 2 * margin - (c - 1) * gap) / c;
  if (cw < 8) throw new Error("The gap and margin leave no room for the pictures. Make them smaller or the collage wider.");
  const ch = cw / ratio, cells: Cell[] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / c), inRow = r === rows - 1 ? n - r * c : c, x0 = margin + ((c - inRow) * (cw + gap)) / 2;
    cells.push({ x: Math.round(x0 + (i - r * c) * (cw + gap)), y: Math.round(margin + r * (ch + gap)), w: Math.round(cw), h: Math.round(ch) });
  }
  return { width, height: Math.round(2 * margin + rows * ch + (rows - 1) * gap), cells };
}
/** The part of a sw×sh picture that fills a dw×dh cell without distortion (centred). */
export function coverRect(sw: number, sh: number, dw: number, dh: number): { x: number; y: number; w: number; h: number } {
  const k = Math.max(dw / sw, dh / sh), w = dw / k, h = dh / k; return { x: (sw - w) / 2, y: (sh - h) / 2, w, h };
}
export const autoCols = (n: number) => (n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : n <= 16 ? 4 : 5);

// ============================================================ link in bio
export interface BioLink { label: string; url: string }
export function parseBioLinks(text: string): BioLink[] {
  const out: BioLink[] = [];
  for (const [n, raw] of text.split(/\r?\n/).map((l) => l.trim()).entries()) {
    if (!raw || raw.startsWith("#")) continue;
    const sep = raw.lastIndexOf("|"); if (sep < 1) throw new Error(`Line ${n + 1} ("${raw.slice(0, 30)}"): write it as  Label | address.`);
    const label = raw.slice(0, sep).trim(); let url = raw.slice(sep + 1).trim();
    if (!label) throw new Error(`Line ${n + 1} has no label.`);
    if (/^(javascript|data|vbscript|file):/i.test(url)) throw new Error(`Line ${n + 1}: "${url.split(":")[0]}:" links are not allowed. Use a web address, mailto: or tel:.`);
    if (!/^(https?:\/\/|mailto:|tel:)/i.test(url)) { if (/^[\w.-]+\.[a-z]{2,}(\/|$|\?)/i.test(url)) url = "https://" + url; else throw new Error(`Line ${n + 1} ("${label}"): "${url.slice(0, 40)}" is not a web address. Use something like example.com/page.`); }
    try { if (/^https?:/i.test(url)) new URL(url); } catch { throw new Error(`Line ${n + 1} ("${label}"): that address is not valid.`); }
    out.push({ label, url });
  }
  if (!out.length) throw new Error("Add at least one link, one per line: Label | address.");
  if (out.length > 30) throw new Error("A link page works best with 30 links or fewer.");
  return out;
}
export const BIO_THEMES: Record<string, { bg: string; ink: string; sub: string; card: string; border: string }> = {
  light: { bg: "#f6f6f4", ink: "#16171a", sub: "#5c5f66", card: "#ffffff", border: "#e3e3df" },
  dark: { bg: "#121316", ink: "#f2f3f5", sub: "#9aa0aa", card: "#1c1e23", border: "#2b2e35" },
  sand: { bg: "#f3ead9", ink: "#2b2418", sub: "#6e6250", card: "#fbf6ea", border: "#e0d3b8" },
  midnight: { bg: "#0b1020", ink: "#eef1ff", sub: "#9aa6d6", card: "#141b36", border: "#252f5a" },
};
const onColor = (hex: string) => { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const l = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? "#111111" : "#ffffff"; }; // whichever has more WCAG contrast
export function buildBioPage(o: { name: string; bio: string; links: BioLink[]; theme: string; accent: string; style: "filled" | "outline" | "soft"; avatar?: string; title?: string }): string {
  if (!o.name.trim()) throw new Error("Add your name or brand.");
  if (!/^#[0-9a-f]{6}$/i.test(o.accent)) throw new Error("The accent colour must look like #2f54ff.");
  const t = BIO_THEMES[o.theme] ?? BIO_THEMES.light!, E = (s: string) => escapeXml(s, true), initials = o.name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]!.toUpperCase()).join("");
  const btn = o.style === "filled" ? `background:${o.accent};color:${onColor(o.accent)};border:1px solid ${o.accent}` : o.style === "outline" ? `background:transparent;color:${t.ink};border:1.5px solid ${o.accent}` : `background:${t.card};color:${t.ink};border:1px solid ${t.border}`;
  const desc = o.bio.trim() || `Links from ${o.name.trim()}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>${E(o.title?.trim() || o.name.trim())}</title>
<meta name="description" content="${E(desc.slice(0, 160))}">
<meta property="og:title" content="${E(o.name.trim())}">
<meta property="og:description" content="${E(desc.slice(0, 160))}">
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:${t.bg};color:${t.ink};font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;justify-content:center;padding:48px 20px}
main{width:100%;max-width:520px;text-align:center}
.av{width:96px;height:96px;border-radius:50%;margin:0 auto 16px;display:grid;place-items:center;background:${o.accent};color:${onColor(o.accent)};font-size:34px;font-weight:600;object-fit:cover}
h1{font-size:24px;line-height:1.25;margin:0 0 6px}p{margin:0 0 28px;color:${t.sub};white-space:pre-line}
a.l{display:block;margin:0 0 12px;padding:15px 18px;border-radius:14px;text-decoration:none;font-weight:500;${btn};transition:transform .15s,opacity .15s}
a.l:hover{transform:translateY(-2px)}a.l:focus-visible{outline:3px solid ${o.accent};outline-offset:3px}
@media (prefers-reduced-motion:reduce){a.l{transition:none}}
</style>
</head>
<body>
<main>
${o.avatar ? `<img class="av" src="${E(o.avatar)}" alt="">` : `<div class="av" aria-hidden="true">${E(initials)}</div>`}
<h1>${E(o.name.trim())}</h1>
${o.bio.trim() ? `<p>${E(o.bio.trim())}</p>` : ""}
${o.links.map((l) => `<a class="l" href="${E(l.url)}" rel="noopener noreferrer"${/^https?:/i.test(l.url) ? ' target="_blank"' : ""}>${E(l.label)}</a>`).join("\n")}
</main>
</body>
</html>
`;
}
