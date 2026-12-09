import { Flow, PAGE_SIZES, fit, tint, wrap, type Cmd, type FontKey, type Measure, type Page, type PageSize } from "./layout";
import { qrEncode } from "../more/utilities-b-qr";

export interface Party { name: string; address: string; email: string; phone: string; taxId: string }
export interface LineItem { desc: string; detail: string; qty: string; rate: string; hsn: string; taxPct: string }
export type TaxMode = "none" | "exclusive" | "inclusive";
export interface Invoice {
  title: string; number: string; date: string; due: string; po: string;
  from: Party; to: Party; taxIdLabel: string;
  currency: string; items: LineItem[];
  discountType: "percent" | "fixed"; discount: string;
  taxMode: TaxMode; taxLabel: string; taxRate: string; split: boolean; shipping: string; paid: string;
  notes: string; terms: string; payment: string; upiId: string;
  showHsn: boolean; words: boolean; stamp: "" | "PAID" | "DRAFT" | "OVERDUE";
}
export type InvoiceTemplate = "clean" | "bold" | "minimal";
export interface InvoiceStyle { template: InvoiceTemplate; accent: string; page: PageSize }
export interface LogoInfo { id: string; w: number; h: number }
export const DEFAULT_INVOICE_STYLE: InvoiceStyle = { template: "clean", accent: "#2f54ff", page: "a4" };

export const CURRENCIES: { code: string; name: string }[] = [
  { code: "INR", name: "Indian rupee" }, { code: "USD", name: "US dollar" }, { code: "EUR", name: "Euro" }, { code: "GBP", name: "British pound" }, { code: "AUD", name: "Australian dollar" }, { code: "CAD", name: "Canadian dollar" },
  { code: "SGD", name: "Singapore dollar" }, { code: "AED", name: "UAE dirham" }, { code: "SAR", name: "Saudi riyal" }, { code: "JPY", name: "Japanese yen" }, { code: "CNY", name: "Chinese yuan" }, { code: "CHF", name: "Swiss franc" },
  { code: "NZD", name: "New Zealand dollar" }, { code: "ZAR", name: "South African rand" }, { code: "BRL", name: "Brazilian real" }, { code: "MXN", name: "Mexican peso" }, { code: "IDR", name: "Indonesian rupiah" }, { code: "PHP", name: "Philippine peso" },
  { code: "NGN", name: "Nigerian naira" }, { code: "KES", name: "Kenyan shilling" }, { code: "PKR", name: "Pakistani rupee" }, { code: "BDT", name: "Bangladeshi taka" }, { code: "LKR", name: "Sri Lankan rupee" }, { code: "NPR", name: "Nepalese rupee" },
];

export const emptyParty = (): Party => ({ name: "", address: "", email: "", phone: "", taxId: "" });
export const emptyItem = (): LineItem => ({ desc: "", detail: "", qty: "1", rate: "", hsn: "", taxPct: "" });
export function emptyInvoice(today: string, number = "INV-0001"): Invoice {
  return { title: "Invoice", number, date: today, due: "", po: "", from: emptyParty(), to: emptyParty(), taxIdLabel: "GSTIN", currency: "INR", items: [emptyItem()], discountType: "percent", discount: "", taxMode: "none", taxLabel: "GST", taxRate: "18", split: false, shipping: "", paid: "", notes: "", terms: "", payment: "", upiId: "", showHsn: false, words: true, stamp: "" };
}
export function sampleInvoice(today: string): Invoice {
  const i = emptyInvoice(today, "INV-2026-014");
  return { ...i, due: addDays(today, 15), po: "PO-7781",
    from: { name: "Lakshmi Design Studio", address: "12, 4th Cross, Indiranagar\nBengaluru 560038, Karnataka", email: "hello@lakshmidesign.example", phone: "+91 98450 12345", taxId: "29ABCDE1234F1Z5" },
    to: { name: "Northwind Traders Pvt Ltd", address: "Plot 41, Sector 18\nGurugram 122015, Haryana", email: "accounts@northwind.example", phone: "", taxId: "06AAAAA0000A1Z5" },
    items: [{ desc: "Brand identity design", detail: "Logo, colour palette, usage guide", qty: "1", rate: "85000", hsn: "998391", taxPct: "" }, { desc: "Website design (5 pages)", detail: "Figma, responsive layouts", qty: "1", rate: "60000", hsn: "998391", taxPct: "" }, { desc: "Social media kit", detail: "12 templates", qty: "2", rate: "7500", hsn: "998391", taxPct: "" }],
    discountType: "percent", discount: "5", taxMode: "exclusive", taxLabel: "GST", taxRate: "18", split: false, shipping: "", paid: "50000",
    notes: "Thank you for your business.", terms: "Payment due within 15 days. Late payments may attract 1.5% interest per month.", payment: "Bank: HDFC Bank, Indiranagar\nA/c name: Lakshmi Design Studio\nA/c no: 50200012345678\nIFSC: HDFC0000123", upiId: "lakshmidesign@hdfcbank", showHsn: true, words: true, stamp: "" };
}

/* ---------- money ---------- */
const digitsCache = new Map<string, number>();
export function currencyDigits(code: string): number {
  let d = digitsCache.get(code); if (d !== undefined) return d;
  try { d = new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits ?? 2; } catch { d = 2; }
  digitsCache.set(code, d ?? 2); return d ?? 2;
}
/** "1,23,456.50", " 12.5 " or "-3" to a number, or NaN when it is not one. */
export function parseNum(s: string): number { const t = s.replace(/[,\s]/g, ""); return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN; }
const num = (s: string, d = 0) => { const n = parseNum(s); return Number.isFinite(n) ? n : d; };
export const toMinor = (n: number, code: string) => Math.round(n * 10 ** currencyDigits(code) + (n < 0 ? -1e-9 : 1e-9));
export function fmtMoney(minor: number, code: string): string {
  const d = currencyDigits(code);
  try { return new Intl.NumberFormat(code === "INR" ? "en-IN" : "en-US", { style: "currency", currency: code, currencyDisplay: "narrowSymbol", minimumFractionDigits: d, maximumFractionDigits: d }).format(minor / 10 ** d); }
  catch { return `${code} ${(minor / 10 ** d).toFixed(d)}`; }
}
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`); if (Number.isNaN(d.getTime())) return ""; d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
}
/** "2026-03-09" to "9 Mar 2026"; anything else is returned as typed. */
export function prettyDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); if (!m) return iso;
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1]; return mon ? `${Number(m[3])} ${mon} ${m[1]}` : iso;
}
/** Next invoice number: keeps the prefix and padding, adds one to the last number. "INV-0099" gives "INV-0100". */
export function nextNumber(n: string): string {
  const m = /^(.*?)(\d+)(\D*)$/.exec(n.trim()); if (!m) return n.trim() ? `${n.trim()}-2` : "INV-0001";
  return `${m[1]}${String(Number(m[2]) + 1).padStart(m[2]!.length, "0")}${m[3]}`;
}

/** Quantity times rate for one line, in minor units. Quantity defaults to 1 and a missing rate counts as 0. */
export const lineAmount = (it: LineItem, cur: string) => toMinor(num(it.qty, 1) * num(it.rate, 0), cur);

/* ---------- totals ---------- */
export interface TaxLine { label: string; rate: number; amount: number }
export interface Computed { lines: { amount: number; net: number; rate: number }[]; subtotal: number; discount: number; taxable: number; taxes: TaxLine[]; tax: number; shipping: number; total: number; paid: number; due: number; warnings: string[] }
export function computeInvoice(inv: Invoice): Computed {
  const cur = inv.currency, warnings: string[] = [];
  const lines = inv.items.filter((it) => it.desc.trim() || it.rate.trim()).map((it) => {
    const q = num(it.qty, 1), r = num(it.rate, 0); if (it.rate.trim() && !Number.isFinite(parseNum(it.rate))) warnings.push(`“${it.rate}” is not a number`);
    const amount = toMinor(q * r, cur), tp = it.taxPct.trim() ? num(it.taxPct, 0) : inv.taxMode === "none" ? 0 : num(inv.taxRate, 0);
    return { amount, net: amount, rate: inv.taxMode === "none" ? 0 : tp };
  });
  const subtotal = lines.reduce((a, l) => a + l.amount, 0);
  let discount = 0; const dv = num(inv.discount, 0);
  if (dv > 0) discount = inv.discountType === "percent" ? Math.round((subtotal * Math.min(dv, 100)) / 100) : Math.min(toMinor(dv, cur), subtotal);
  let left = discount; lines.forEach((l, i) => { const share = i === lines.length - 1 ? left : subtotal ? Math.round((discount * l.amount) / subtotal) : 0; l.net = l.amount - share; left -= share; });
  const taxable = subtotal - discount, buckets = new Map<number, number>();
  for (const l of lines) { if (l.rate <= 0) continue; const t = inv.taxMode === "inclusive" ? l.net - Math.round(l.net / (1 + l.rate / 100)) : Math.round((l.net * l.rate) / 100); buckets.set(l.rate, (buckets.get(l.rate) ?? 0) + t); }
  const taxes: TaxLine[] = [];
  for (const [rate, amount] of [...buckets].sort((a, b) => a[0] - b[0])) {
    if (inv.split && inv.taxLabel.trim().toUpperCase() === "GST") { const half = Math.floor(amount / 2); taxes.push({ label: "CGST", rate: rate / 2, amount: half }, { label: "SGST", rate: rate / 2, amount: amount - half }); }
    else taxes.push({ label: inv.taxLabel.trim() || "Tax", rate, amount });
  }
  const tax = taxes.reduce((a, t) => a + t.amount, 0), shipping = Math.max(0, toMinor(num(inv.shipping, 0), cur));
  const total = taxable + (inv.taxMode === "exclusive" ? tax : 0) + shipping, paid = Math.min(Math.max(0, toMinor(num(inv.paid, 0), cur)), Math.max(total, 0));
  if (inv.discountType === "fixed" && dv > 0 && toMinor(dv, cur) > subtotal) warnings.push("The discount is more than the subtotal, so it was capped");
  return { lines, subtotal, discount, taxable, taxes, tax, shipping, total, paid, due: total - paid, warnings };
}

/* ---------- amount in words ---------- */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const below100 = (n: number) => (n < 20 ? ONES[n]! : `${TENS[Math.floor(n / 10)]}${n % 10 ? " " + ONES[n % 10] : ""}`);
const below1000 = (n: number) => (n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? " " + below100(n % 100) : ""}` : below100(n));
/** 123456 gives "One Lakh Twenty Three Thousand Four Hundred Fifty Six" (Indian system) or "One Hundred Twenty Three Thousand ..." (international). */
export function wholeInWords(n: number, indian: boolean): string {
  if (n === 0) return "Zero"; const parts: string[] = []; let r = n;
  const scales: [number, string][] = indian ? [[1e7, "Crore"], [1e5, "Lakh"], [1e3, "Thousand"]] : [[1e12, "Trillion"], [1e9, "Billion"], [1e6, "Million"], [1e3, "Thousand"]];
  for (const [v, name] of scales) { const q = Math.floor(r / v); if (q > 0) { parts.push(`${indian && v === 1e7 && q >= 100 ? wholeInWords(q, true) : below1000(q)} ${name}`); r -= q * v; } }
  if (r > 0) parts.push(below1000(r)); return parts.join(" ");
}
const NAMES: Record<string, [string, string]> = { INR: ["Rupees", "Paise"], USD: ["US Dollars", "Cents"], EUR: ["Euros", "Cents"], GBP: ["Pounds", "Pence"], AUD: ["Australian Dollars", "Cents"], CAD: ["Canadian Dollars", "Cents"], SGD: ["Singapore Dollars", "Cents"], AED: ["Dirhams", "Fils"], JPY: ["Yen", ""], PKR: ["Rupees", "Paisa"], BDT: ["Taka", "Poisha"], LKR: ["Rupees", "Cents"], NPR: ["Rupees", "Paisa"] };
export function amountInWords(minor: number, code: string): string {
  const d = currencyDigits(code), neg = minor < 0, abs = Math.abs(minor), whole = Math.floor(abs / 10 ** d), frac = abs % 10 ** d, [major, minorName] = NAMES[code] ?? [code, "minor units"];
  let out = `${major} ${wholeInWords(whole, code === "INR" || code === "PKR" || code === "BDT" || code === "LKR" || code === "NPR")}`;
  if (frac > 0 && d > 0) out += ` and ${wholeInWords(frac, false)} ${minorName}`;
  return `${neg ? "Minus " : ""}${out} Only`;
}

/* ---------- layout ---------- */
const INK = "#1a1a1a", MUTED = "#5a5a5a", RULE = "#d6d6d6";
export const upiLink = (vpa: string, name: string, amountMinor: number, code: string, note: string) =>
  `upi://pay?pa=${encodeURIComponent(vpa.trim())}&pn=${encodeURIComponent(name.trim() || "Payee")}${amountMinor > 0 ? `&am=${(amountMinor / 10 ** currencyDigits(code)).toFixed(currencyDigits(code))}` : ""}&cu=INR${note ? `&tn=${encodeURIComponent(note)}` : ""}`;
/** A QR code as drawing commands: runs of dark modules become rectangles, so it stays sharp at any size. */
export function qrCmds(text: string, x: number, y: number, size: number): Cmd[] {
  const qr = qrEncode(new TextEncoder().encode(text), "M"), n = qr.size, q = 2, unit = size / (n + q * 2), cmds: Cmd[] = [{ k: "rect", x, y, w: size, h: size, fill: "#ffffff" }];
  for (let r = 0; r < n; r++) { let c = 0; while (c < n) { if (!qr.modules[r]![c]) { c++; continue; } let e = c; while (e < n && qr.modules[r]![e]) e++; cmds.push({ k: "rect", x: x + (q + c) * unit, y: y + (q + r) * unit, w: (e - c) * unit, h: unit, fill: "#000000" }); c = e; } }
  return cmds;
}

export interface InvoiceLayout { pages: Page[]; computed: Computed; words: string }
export function layoutInvoice(inv: Invoice, st: InvoiceStyle, measure: Measure, logo?: LogoInfo): InvoiceLayout {
  const [W, H] = PAGE_SIZES[st.page], M = 44, ac = st.accent, t = st.template, bs = 9.5, ln = 13.2, cur = inv.currency, c = computeInvoice(inv);
  const f = new Flow(W, H, t === "bold" ? 0 : M, M + 10, M, M);
  const T = (s: string, x: number, size: number, font: FontKey, color = INK, align: "l" | "r" | "c" = "l") => f.text(s, x, size, font, color, align);
  const money = (m: number) => fmtMoney(m, cur), white = "#ffffff";

  // ----- header -----
  const title = inv.title.trim() || "Invoice", hasHsn = inv.showHsn;
  let top = f.y;
  if (t === "bold") { f.add({ k: "rect", x: 0, y: 0, w: W, h: 96, fill: ac }); f.y = M; }
  const hx = f.left, headColor = t === "bold" ? white : ac;
  f.space(26); T(title.toUpperCase(), hx, t === "minimal" ? 22 : 26, "b", t === "minimal" ? INK : headColor);
  if (inv.stamp) { const label = inv.stamp, w = measure("b", 12, label) + 20, sx = hx + measure("b", t === "minimal" ? 22 : 26, title.toUpperCase()) + 16, col = inv.stamp === "PAID" ? "#15803d" : inv.stamp === "OVERDUE" ? "#b91c1c" : "#6b7280", bg = t === "bold" ? white : "#ffffff"; f.add({ k: "rect", x: sx, y: f.y - 19, w, h: 25, fill: bg, stroke: col, sw: 1.5, r: 4 }); T(label, sx + w / 2, 12, "b", col, "c"); }
  if (logo) { const mw = 130, mh = 50, k = Math.min(mw / logo.w, mh / logo.h, 1), lw = logo.w * k, lh = logo.h * k; f.add({ k: "image", x: f.right - lw, y: M - 4, w: lw, h: lh, id: logo.id }); }
  f.y = Math.max(f.y, t === "bold" ? 96 : top + 40) + (t === "bold" ? 22 : 8); top = f.y;

  // meta (right) and parties (left)
  const metaRows: [string, string][] = [["Invoice no.", inv.number.trim()], ["Date", prettyDate(inv.date)], ["Due date", prettyDate(inv.due)], ["PO number", inv.po.trim()]]; const meta = metaRows.filter(([, v]) => v);
  const colW = (f.cw - 24) / 2;
  const party = (label: string, p: Party, x: number): number => {
    let y = top; const put = (s: string, size: number, font: FontKey, color: string) => { y += size + 3.2; f.add({ k: "text", x, y, s, size, font, color }); };
    put(label.toUpperCase(), 8, "b", t === "minimal" ? MUTED : ac);
    if (p.name.trim()) put(fit(measure, "b", 11, p.name.trim(), colW), 11, "b", INK);
    for (const l of wrap(measure, "r", bs, p.address.trim(), colW)) if (l.trim()) put(l, bs, "r", INK);
    for (const s of [p.email.trim(), p.phone.trim(), p.taxId.trim() ? `${inv.taxIdLabel.trim() || "Tax ID"}: ${p.taxId.trim()}` : ""]) if (s) put(fit(measure, "r", bs, s, colW), bs, "r", MUTED);
    return y;
  };
  const yFrom = party("From", inv.from, f.left), yTo = party("Bill to", inv.to, f.left + colW + 24);
  f.y = Math.max(yFrom, yTo) + 12;
  if (meta.length) {
    const cols = Math.min(meta.length, 4), cw = f.cw / cols, y0 = f.y;
    f.add({ k: "rect", x: f.left, y: y0 - 4, w: f.cw, h: 36, fill: t === "minimal" ? undefined : tint(ac, 0.92), stroke: t === "minimal" ? RULE : undefined, sw: 0.7, r: 4 });
    meta.forEach(([l, v], i) => { const x = f.left + i * cw + 12; f.add({ k: "text", x, y: y0 + 8, s: l.toUpperCase(), size: 7.5, font: "b", color: MUTED }); f.add({ k: "text", x, y: y0 + 23, s: fit(measure, "b", 10.5, v, cw - 16), size: 10.5, font: "b", color: INK }); });
    f.y = y0 + 48;
  }

  // ----- items table -----
  const showTaxCol = inv.items.some((i) => i.taxPct.trim());
  const wQty = 46, wRate = 78, wAmt = 88, wHsn = hasHsn ? 58 : 0, wTax = showTaxCol ? 44 : 0, wNo = 22, wDesc = f.cw - wQty - wRate - wAmt - wHsn - wTax - wNo - 8;
  const headRow = () => {
    f.need(50); const y0 = f.y;
    if (t === "minimal") { f.add({ k: "line", x1: f.left, y1: y0 + 18, x2: f.right, y2: y0 + 18, color: INK, w: 1 }); } else f.add({ k: "rect", x: f.left, y: y0, w: f.cw, h: 20, fill: t === "bold" ? ac : tint(ac, 0.9) });
    const col = t === "bold" ? white : INK; let x = f.left + 6; const base = y0 + 13.5;
    f.add({ k: "text", x, y: base, s: "#", size: 8.5, font: "b", color: col }); x += wNo;
    f.add({ k: "text", x, y: base, s: "Description", size: 8.5, font: "b", color: col }); x += wDesc;
    if (hasHsn) { f.add({ k: "text", x, y: base, s: "HSN/SAC", size: 8.5, font: "b", color: col }); x += wHsn; }
    let rx = f.right - 6; for (const [l, w] of [["Amount", wAmt], ["Rate", wRate], ["Qty", wQty]] as [string, number][]) { f.add({ k: "text", x: rx, y: base, s: l, size: 8.5, font: "b", color: col, align: "r" }); rx -= w; }
    if (showTaxCol) f.add({ k: "text", x: rx, y: base, s: "Tax %", size: 8.5, font: "b", color: col, align: "r" });
    f.y = y0 + 26;
  };
  headRow();
  inv.items.filter((it) => it.desc.trim() || it.rate.trim()).forEach((it, i) => {
    const d = wrap(measure, "b", bs, it.desc.trim(), wDesc - 6), dd = it.detail.trim() ? wrap(measure, "r", 8.5, it.detail.trim(), wDesc - 6) : [], h = d.length * ln + dd.length * 11.5 + 8;
    if (f.need(h + 6)) headRow();
    const y0 = f.y, a = c.lines[i]!; let x = f.left + 6;
    f.add({ k: "text", x, y: y0 + bs + 2, s: String(i + 1), size: bs, font: "r", color: MUTED }); x += wNo;
    d.forEach((l, j) => f.add({ k: "text", x, y: y0 + bs + 2 + j * ln, s: l, size: bs, font: "b", color: INK }));
    dd.forEach((l, j) => f.add({ k: "text", x, y: y0 + bs + 2 + d.length * ln + 1 + j * 11.5, s: l, size: 8.5, font: "r", color: MUTED })); x += wDesc;
    if (hasHsn) { f.add({ k: "text", x, y: y0 + bs + 2, s: fit(measure, "r", bs, it.hsn.trim(), wHsn - 4), size: bs, font: "r", color: INK }); }
    let rx = f.right - 6; const base = y0 + bs + 2;
    f.add({ k: "text", x: rx, y: base, s: money(a.amount), size: bs, font: "b", color: INK, align: "r" }); rx -= wAmt;
    f.add({ k: "text", x: rx, y: base, s: fmtRate(it.rate, cur), size: bs, font: "r", color: INK, align: "r" }); rx -= wRate;
    f.add({ k: "text", x: rx, y: base, s: fmtQty(it.qty), size: bs, font: "r", color: INK, align: "r" }); rx -= wQty;
    if (showTaxCol) f.add({ k: "text", x: rx, y: base, s: it.taxPct.trim() ? `${trimZeros(num(it.taxPct))}%` : "", size: bs, font: "r", color: MUTED, align: "r" });
    f.y = y0 + h; f.add({ k: "line", x1: f.left, y1: f.y - 2, x2: f.right, y2: f.y - 2, color: RULE, w: 0.6 });
  });
  f.space(10);

  // ----- totals -----
  const rows: [string, string, boolean?][] = [["Subtotal", money(c.subtotal)]];
  if (c.discount) rows.push([inv.discountType === "percent" ? `Discount (${trimZeros(num(inv.discount))}%)` : "Discount", `−${money(c.discount)}`]);
  for (const x of c.taxes) rows.push([`${x.label} (${trimZeros(x.rate)}%)${inv.taxMode === "inclusive" ? " incl." : ""}`, money(x.amount)]);
  if (c.shipping) rows.push(["Shipping", money(c.shipping)]);
  rows.push(["Total", money(c.total), true]); if (c.paid) { rows.push(["Paid", `−${money(c.paid)}`]); rows.push(["Balance due", money(c.due), true]); }
  const bw = 230, bx = f.right - bw; f.need(rows.length * 18 + 70);
  for (const [l, v, strong] of rows) {
    if (strong) { f.space(3); f.add({ k: "rect", x: bx - 6, y: f.y - 2, w: bw + 6, h: 22, fill: l === "Balance due" ? (t === "bold" ? ac : tint(ac, 0.88)) : undefined }); f.space(14); const col = l === "Balance due" && t === "bold" ? white : INK; T(l, bx, 10.5, "b", col); T(v, f.right - 6, 10.5, "b", col, "r"); f.space(9); }
    else { f.space(bs + 4); T(l, bx, bs, "r", MUTED); T(v, f.right - 6, bs, "r", INK, "r"); f.space(3); }
  }
  const words = c.total > 0 ? amountInWords(c.due > 0 && c.paid ? c.due : c.total, cur) : "";
  if (inv.words && words) { f.space(14); for (const l of wrap(measure, "r", 8.8, `Amount in words: ${words}`, f.cw)) { f.need(12); f.space(10); T(l, f.left, 8.8, "r", MUTED); f.space(2); } }

  // ----- payment, notes, terms, UPI -----
  const block = (label: string, text: string, maxW = f.cw) => { if (!text.trim()) return; f.space(14); f.need(40); f.space(9); T(label.toUpperCase(), f.left, 8, "b", t === "minimal" ? MUTED : ac); f.space(3); for (const l of wrap(measure, "r", bs, text.trim(), maxW)) { f.need(ln); f.space(bs + 2.2); if (l) T(l, f.left, bs, "r"); f.space(1); } };
  const upi = inv.upiId.trim() && cur === "INR" && c.due > 0 ? upiLink(inv.upiId, inv.from.name, c.due, cur, inv.number.trim()) : "";
  if (upi) f.need(130);
  const y0 = f.y + 14;
  block("Payment details", inv.payment, upi ? f.cw - 120 : f.cw);
  if (upi) {
    for (const cmd of qrCmds(upi, f.right - 96, y0, 96)) f.add(cmd);
    f.add({ k: "text", x: f.right - 48, y: y0 + 96 + 10, s: "Scan to pay (UPI)", size: 7.5, font: "r", color: MUTED, align: "c" }); f.y = Math.max(f.y, y0 + 96 + 16);
  }
  block("Notes", inv.notes); block("Terms", inv.terms);

  // ----- footer -----
  const n = f.pages.length; f.pages.forEach((p, i) => { p.cmds.push({ k: "text", x: W / 2, y: H - 24, s: n > 1 ? `${inv.number.trim() || title} · Page ${i + 1} of ${n}` : inv.number.trim() || title, size: 7.5, font: "r", color: "#8a8a8a", align: "c" }); });
  return { pages: f.pages, computed: c, words };
}
const trimZeros = (n: number) => String(Math.round(n * 100) / 100);
const fmtQty = (s: string) => { const n = parseNum(s); return Number.isFinite(n) ? trimZeros(n) : s.trim(); };
const fmtRate = (s: string, cur: string) => { const n = parseNum(s); return Number.isFinite(n) ? fmtMoney(toMinor(n, cur), cur) : ""; };
