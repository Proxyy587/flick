import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { ToolError, type Options, type ToolInput } from "@flick/core";
import { defineTool, getText, optN, optS } from "../util";

export type RowMode = "priced" | "unpriced" | "expense";
export interface DocItem { desc: string; qty: number; priceCents: number; lineCents: number; extra: string }
export interface Parsed { fields: Record<string, string>; rows: string[][] }

export interface DocSpec {
  id: string; name: string; description: string; keywords: string[];
  title: string; subtitle?: string;
  mode: RowMode;
  totals: "full" | "total" | "none";
  numberLabel: string;
  /** [label, normalised key] shown in the top right. */
  meta: [string, string][];
  /** [label, key] party blocks. */
  parties: [string, string][];
  qtyLabel?: string; priceLabel?: string;
  totalLabel?: string;
  stamp?: string;
  validDays?: number;
  example: string;
}

export const normKey = (k: string) => k.toLowerCase().replace(/[^a-z]/g, "");

export function parseDocText(text: string): Parsed {
  const fields: Record<string, string> = {}, rows: string[][] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.includes("|")) { rows.push(line.split("|").map((s) => s.trim())); continue; }
    const m = line.match(/^([A-Za-z][A-Za-z .#_-]{0,30}):\s*(.*)$/);
    if (m) fields[normKey(m[1]!)] = (m[2] ?? "").trim();
  }
  return { fields, rows };
}

export function parseNum(s: string): number | null {
  // "12,50" and "1.234,56" use a decimal comma; reading the comma as a thousands mark would be 100 times too big.
  const decimalComma = /\d,\d{1,2}(?!\d)/.test(s) && !/,\d*\./.test(s);
  const t = (decimalComma ? s.replace(/\./g, "").replace(",", ".") : s).replace(/[^0-9.\-]/g, "");
  if (!t || t === "-" || t === ".") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const roundHalfUp = (n: number) => Math.sign(n) * Math.round(Number(Math.abs(n).toPrecision(14)));
export const toCents = (n: number) => roundHalfUp(n * 100);

export function parseItems(rows: string[][], mode: RowMode): DocItem[] {
  const items: DocItem[] = [];
  rows.forEach((cols, idx) => {
    // A header row has words in every number column. A first item with one typo must not vanish silently.
    const isHeader = idx === 0 && cols.length > 1 && cols.slice(1).every((c) => parseNum(c) === null);
    const num = (s: string | undefined, what: string) => {
      const n = s === undefined ? null : parseNum(s);
      if (n === null) {
        if (isHeader) return undefined;
        throw new ToolError(`Item ${idx + 1}: "${s ?? ""}" is not a number for ${what}.`);
      }
      return n;
    };
    let desc = "", qty = 1, price = 0, extra = "";
    if (mode === "priced") {
      desc = cols[0] ?? "";
      if (cols.length >= 3) { const q = num(cols[1], "quantity"), p = num(cols[2], "price"); if (q === undefined || p === undefined) return; qty = q; price = p; }
      else { const p = num(cols[1], "price"); if (p === undefined) return; price = p; }
    } else if (mode === "unpriced") {
      desc = cols[0] ?? "";
      if (cols.length >= 2) { const q = num(cols[1], "quantity"); if (q === undefined) return; qty = q; }
    } else {
      if (cols.length < 3) throw new ToolError(`Item ${idx + 1}: use "date | description | amount".`);
      extra = cols[0] ?? ""; desc = cols[1] ?? "";
      const p = num(cols[2], "amount"); if (p === undefined) return; price = p;
    }
    if (!desc) throw new ToolError(`Item ${idx + 1} has no description.`);
    items.push({ desc, qty, priceCents: toCents(price), lineCents: roundHalfUp(qty * toCents(price)), extra });
  });
  return items;
}

export interface Totals { subtotal: number; discount: number; tax: number; total: number }
export function computeTotals(items: DocItem[], discountSpec: string, taxRate: number): Totals {
  const subtotal = items.reduce((s, i) => s + i.lineCents, 0);
  let discount = 0;
  const d = discountSpec.trim();
  if (d) {
    const n = parseNum(d);
    if (n === null || n < 0) throw new ToolError(`Discount "${d}" is not a number. Use 10% or 5.00.`);
    if (d.includes("%") && n > 100) throw new ToolError("A discount cannot be more than 100%.");
    discount = d.includes("%") ? Math.round((subtotal * n) / 100) : Math.min(subtotal, toCents(n));
  }
  if (!(taxRate >= 0)) throw new ToolError("Tax rate cannot be negative.");
  const tax = Math.round(((subtotal - discount) * taxRate) / 100);
  return { subtotal, discount, tax, total: subtotal - discount + tax };
}

export function formatMoney(cents: number, sym: string): string {
  const neg = cents < 0, a = Math.abs(cents);
  const whole = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${sym}${whole}.${String(a % 100).padStart(2, "0")}`;
}
const fmtQty = (q: number) => (Number.isInteger(q) ? String(q) : String(Math.round(q * 1000) / 1000));

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) throw new ToolError(`"${iso}" is not a date. Use YYYY-MM-DD.`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const safe = (font: PDFFont, s: string) => {
  let out = "";
  // The built-in PDF fonts have no rupee sign; "Rs." is the usual written form.
  for (const ch of s.replace(/₹\s*/g, "Rs. ").replace(/[\r\n\t]/g, " ")) { try { font.encodeText(ch); out += ch; } catch { out += "?"; } }
  return out;
};
function wrap(font: PDFFont, size: number, text: string, maxW: number): string[] {
  const lines: string[] = []; let cur = "";
  for (let word of safe(font, text).split(/\s+/).filter(Boolean)) {
    while (font.widthOfTextAtSize(word, size) > maxW) {
      let k = word.length - 1;
      while (k > 1 && font.widthOfTextAtSize(word.slice(0, k), size) > maxW) k--;
      if (cur) { lines.push(cur); cur = ""; }
      lines.push(word.slice(0, k)); word = word.slice(k);
    }
    const t = cur ? cur + " " + word : word;
    if (cur && font.widthOfTextAtSize(t, size) > maxW) { lines.push(cur); cur = word; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

export interface BuiltDoc { bytes: Uint8Array; items: DocItem[]; totals: Totals; summary: string }

export async function buildDocument(spec: DocSpec, text: string, o: { currency: string; taxRate: number; discount: string; validDays: number }, today: string): Promise<BuiltDoc> {
  const { fields, rows } = parseDocText(text);
  const items = parseItems(rows, spec.mode);
  if (!items.length) throw new ToolError('Add at least one item line like "Design work | 2 | 150.00".');
  const sym = o.currency;
  const typedTax = fields.tax ? parseNum(fields.tax) : null;
  if (spec.totals === "full" && fields.tax && typedTax === null) throw new ToolError(`Tax "${fields.tax}" is not a number. Write the rate, like tax: 18.`);
  const totals = computeTotals(items, fields.discount ?? o.discount, spec.totals === "full" ? (typedTax ?? o.taxRate) : 0);
  if (spec.totals !== "full") { totals.discount = 0; totals.tax = 0; totals.total = totals.subtotal; }

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.setTitle(spec.title);
  const W = 595.28, H = 841.89, M = 48, CW = W - 2 * M;
  const ink = rgb(0.1, 0.1, 0.12), muted = rgb(0.4, 0.4, 0.45), line = rgb(0.82, 0.82, 0.85);
  let page: PDFPage = pdf.addPage([W, H]); let y = H - M;
  const pages: PDFPage[] = [page];
  const T = (s: string, x: number, yy: number, size = 10, f = font, color = ink, right = false) => {
    const t = safe(f, s); page.drawText(t, { x: right ? x - f.widthOfTextAtSize(t, size) : x, y: yy, size, font: f, color });
  };
  const need = (h: number) => { if (y - h < M + 20) { page = pdf.addPage([W, H]); pages.push(page); y = H - M; } };

  // Header
  T(spec.title.toUpperCase(), M, y - 20, 22, bold);
  if (spec.subtitle) T(spec.subtitle, M, y - 36, 9, font, muted);
  const meta: [string, string][] = [];
  const num = fields.number ?? fields.no ?? fields.ref;
  if (num) meta.push([spec.numberLabel, num]);
  const date = fields.date || today;
  meta.push(["Date", date]);
  for (const [label, key] of spec.meta) {
    if (key === "validuntil" && !fields[key] && spec.validDays) meta.push([label, addDays(date, Number.isFinite(o.validDays) && o.validDays > 0 ? Math.min(3650, Math.round(o.validDays)) : spec.validDays)]);
    else if (fields[key]) meta.push([label, fields[key]]);
  }
  let my = y - 12;
  for (const [l, v] of meta) { T(l, W - M - 140, my, 9, font, muted); T(v, W - M, my, 10, font, ink, true); my -= 14; }
  y = Math.min(y - 56, my - 8);
  if (spec.stamp) { T(spec.stamp, M, y, 14, bold, rgb(0.1, 0.5, 0.25)); y -= 22; }

  // Parties
  const parties = spec.parties.filter(([, k]) => fields[k]);
  if (parties.length) {
    const colW = CW / 2 - 10; let lowest = y;
    parties.forEach(([label, key], idx) => {
      const x = M + (idx % 2) * (CW / 2 + 10); let py = idx >= 2 ? lowest - 10 : y;
      T(label.toUpperCase(), x, py, 8, bold, muted); py -= 13;
      for (const part of (fields[key] ?? "").split(";").map((s) => s.trim()).filter(Boolean))
        for (const l of wrap(font, 10, part, colW)) { T(l, x, py, 10); py -= 13; }
      lowest = Math.min(lowest, py);
    });
    y = lowest - 14;
  }

  // Table
  const cols = spec.mode === "priced"
    ? [{ h: spec.qtyLabel ?? "Qty", w: 60 }, { h: spec.priceLabel ?? "Unit price", w: 84 }, { h: "Amount", w: 90 }]
    : spec.mode === "unpriced" ? [{ h: "Qty", w: 70 }] : [{ h: "Amount", w: 100 }];
  const dateW = spec.mode === "expense" ? 80 : 0;
  const numW = cols.reduce((s, c) => s + c.w, 0), descW = CW - numW - dateW - 8;
  const header = () => {
    need(30);
    page.drawRectangle({ x: M, y: y - 18, width: CW, height: 20, color: rgb(0.94, 0.94, 0.96) });
    let x = M + 6;
    if (dateW) { T("Date", x, y - 12, 9, bold); x += dateW; }
    T("Description", x, y - 12, 9, bold);
    let rx = W - M - 6;
    for (const c of [...cols].reverse()) { T(c.h, rx, y - 12, 9, bold, ink, true); rx -= c.w; }
    y -= 24;
  };
  header();
  for (const it of items) {
    const ls = wrap(font, 10, it.desc, descW - 6), h = ls.length * 13 + 6;
    if (y - h < M + 20) { need(h + 100); header(); }
    let x = M + 6;
    if (dateW) { T(it.extra, x, y - 10, 10); x += dateW; }
    ls.forEach((l, i) => T(l, x, y - 10 - i * 13, 10));
    let rx = W - M - 6;
    const vals = spec.mode === "priced" ? [fmtQty(it.qty), formatMoney(it.priceCents, sym), formatMoney(it.lineCents, sym)]
      : spec.mode === "unpriced" ? [fmtQty(it.qty)] : [formatMoney(it.lineCents, sym)];
    for (let i = cols.length - 1; i >= 0; i--) { T(vals[i] ?? "", rx, y - 10, 10, font, ink, true); rx -= cols[i]!.w; }
    y -= h;
    page.drawLine({ start: { x: M, y: y + 1 }, end: { x: W - M, y: y + 1 }, thickness: 0.5, color: line });
  }
  y -= 8;

  // Totals
  const row = (l: string, v: string, strong = false) => {
    need(20); T(l, W - M - 150, y - 10, strong ? 11 : 10, strong ? bold : font, strong ? ink : muted); T(v, W - M - 6, y - 10, strong ? 11 : 10, strong ? bold : font, ink, true); y -= strong ? 20 : 15;
  };
  if (spec.totals === "full") {
    row("Subtotal", formatMoney(totals.subtotal, sym));
    if (totals.discount) row("Discount", "-" + formatMoney(totals.discount, sym));
    if (totals.tax) row("Tax", formatMoney(totals.tax, sym));
    page.drawLine({ start: { x: W - M - 150, y: y + 6 }, end: { x: W - M, y: y + 6 }, thickness: 0.8, color: ink });
    row(spec.totalLabel ?? "Total", formatMoney(totals.total, sym), true);
  } else if (spec.totals === "total") row(spec.totalLabel ?? "Total", formatMoney(totals.total, sym), true);
  else { const q = items.reduce((s, i) => s + i.qty, 0); row("Total items", fmtQty(q), true); }

  // Notes
  for (const [label, key] of [["Notes", "notes"], ["Terms", "terms"], ["Payment details", "payment"]] as const) {
    if (!fields[key]) continue;
    y -= 10; need(40); T(label.toUpperCase(), M, y - 8, 8, bold, muted); y -= 20;
    for (const l of wrap(font, 10, fields[key] ?? "", CW)) { need(14); T(l, M, y, 10); y -= 13; }
  }
  pages.forEach((p, i) => { page = p; T(`Page ${i + 1} of ${pages.length}`, W / 2 - 25, 26, 8, font, muted); });
  const summary = `${items.length} item${items.length === 1 ? "" : "s"}, total ${spec.totals === "none" ? fmtQty(items.reduce((s, i) => s + i.qty, 0)) + " units" : formatMoney(totals.total, sym)}`;
  return { bytes: await pdf.save(), items, totals, summary };
}

const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function docTool(spec: DocSpec) {
  const hasTax = spec.totals === "full";
  return defineTool({
    id: spec.id, name: spec.name, category: "business", description: spec.description, keywords: spec.keywords,
    accepts: { text: true }, processing: "local",
    options: [
      { kind: "textarea", key: "details", label: "Details (edit the example, or paste your own in the text box)", default: spec.example },
      { kind: "text", key: "currency", label: "Currency symbol", default: "$" },
      ...(hasTax ? [
        { kind: "number", key: "taxRate", label: "Tax rate (%)", default: 0, min: 0, max: 100, step: 0.1 } as const,
        { kind: "text", key: "discount", label: "Discount (10% or a fixed amount)", default: "" } as const,
      ] : []),
      ...(spec.validDays ? [{ kind: "number", key: "validDays", label: "Valid for (days)", default: spec.validDays, min: 1, max: 3650 } as const] : []),
    ],
    async run(input: ToolInput, o: Options) {
      const text = getText(input).trim() ? getText(input) : optS(o, "details");
      const built = await buildDocument(spec, text, {
        currency: optS(o, "currency"), taxRate: hasTax ? optN(o, "taxRate") : 0, discount: hasTax ? optS(o, "discount") : "", validDays: spec.validDays ? optN(o, "validDays") : 30,
      }, localToday());
      const num = parseDocText(text).fields.number;
      return {
        files: [{ name: `${slugOf(spec.title)}${num ? "-" + slugOf(num) : ""}.pdf`, mime: "application/pdf", bytes: built.bytes }],
        text: built.summary, meta: { items: built.items.length },
      };
    },
  });
}
