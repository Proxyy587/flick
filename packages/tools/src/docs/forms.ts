/** Rent receipts, counter bills and salary slips. Pure models plus layouts onto the shared page engine (so ₹ and Devanagari work); the tools only gather input and call renderPdf. */
import { Flow, fit, wrap, type Cmd, type FontKey, type Measure, type Page } from "./layout";
import { amountInWords, currencyDigits, fmtMoney, parseNum, prettyDate, qrCmds, toMinor, upiLink } from "./invoice";
import { loadFonts, renderPdf, type FontLoader, type Fonts } from "./pdf";
import { checkPan } from "../more/longtail-math";

// ---------- fonts ----------
let loader: FontLoader | null = null, fontsP: Promise<Fonts> | null = null;
/** Tests and the desktop shell can supply their own font source. */
export function setFontLoader(l: FontLoader | null) { loader = l; fontsP = null; }
const webLoader: FontLoader = async (f) => {
  const origin = (globalThis as { location?: { origin: string } }).location?.origin ?? "";
  const r = await fetch(`${origin}/fonts/noto/${f}`);
  if (!r.ok) throw new Error(`The font ${f} could not be loaded (${r.status}). Check your connection and try again.`);
  return new Uint8Array(await r.arrayBuffer());
};
export const getFonts = () => (fontsP ??= loadFonts(loader ?? webLoader).catch((e) => { fontsP = null; throw e; }));
export { renderPdf };

const INK = "#1a1a1a", MUTED = "#5a5a5a", RULE = "#cfcfcf", ACCENT = "#2f54ff";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthLabel = (ym: string) => { const [y, m] = ym.split("-").map(Number); return `${MONTHS[m! - 1]} ${y}`; };
const isYm = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const pad2 = (n: number) => String(n).padStart(2, "0");

// ---------- rent receipt ----------
export interface RentInput { tenant: string; landlord: string; landlordPan: string; address: string; rent: number; startMonth: string; months: number; payDay: string; mode: string; prefix: string; stampBox: boolean; currency?: string }
export interface RentReceipt { no: string; month: string; date: string; minor: number; words: string; amount: string }
export function rentReceipts(i: RentInput): { receipts: RentReceipt[]; notes: string[] } {
  const need = (v: string, what: string) => { if (!v.trim()) throw new Error(`Add ${what}.`); };
  need(i.tenant, "the tenant's name"); need(i.landlord, "the landlord's name"); need(i.address, "the rented property's address");
  if (!(i.rent > 0)) throw new Error("Monthly rent must be above zero.");
  if (!isYm(i.startMonth)) throw new Error("Pick the first month of the rent.");
  const months = Math.floor(i.months);
  if (!(months >= 1 && months <= 24)) throw new Error("Choose between 1 and 24 months.");
  const pan = i.landlordPan.trim().toUpperCase(), cur = i.currency ?? "INR", notes: string[] = [];
  if (pan && !checkPan(pan).valid) throw new Error(`"${i.landlordPan.trim()}" is not a valid PAN. It looks like ABCPE1234F.`);
  if (cur === "INR" && !pan && i.rent * 12 > 100000) notes.push("Rent above ₹1,00,000 a year: the landlord's PAN is normally needed to claim HRA. Add it before you submit.");
  const [y0, m0] = i.startMonth.split("-").map(Number) as [number, number], minor = toMinor(i.rent, cur), out: RentReceipt[] = [];
  const day = i.payDay === "last" ? 0 : Math.min(28, Math.max(1, Math.floor(Number(i.payDay)) || 1));
  for (let k = 0; k < months; k++) {
    const idx = m0 - 1 + k, y = y0 + Math.floor(idx / 12), m = (idx % 12) + 1, d = day === 0 ? lastDay(y, m) : day;
    out.push({ no: `${i.prefix.trim() || "RR"}-${y}${pad2(m)}`, month: monthLabel(`${y}-${pad2(m)}`), date: `${y}-${pad2(m)}-${pad2(d)}`, minor, words: amountInWords(minor, cur), amount: fmtMoney(minor, cur) });
  }
  return { receipts: out, notes };
}
const BLOCK = 236, GAP = 12;
export function layoutRent(i: RentInput, rs: RentReceipt[], measure: Measure): Page[] {
  const W = 595.28, H = 841.89, M = 40, pages: Page[] = [], pan = i.landlordPan.trim().toUpperCase();
  rs.forEach((r, n) => {
    if (n % 3 === 0) pages.push({ w: W, h: H, cmds: [] });
    const p = pages[pages.length - 1]!, top = M + (n % 3) * (BLOCK + GAP), x0 = M, x1 = W - M, cw = x1 - x0 - 28, tx = x0 + 14;
    const T = (s: string, x: number, y: number, size: number, font: FontKey, color = INK, align: "l" | "r" | "c" = "l") => p.cmds.push({ k: "text", x, y, s, size, font, color, align });
    p.cmds.push({ k: "rect", x: x0, y: top, w: x1 - x0, h: BLOCK, stroke: RULE, sw: 0.8, r: 6 });
    p.cmds.push({ k: "rect", x: x0, y: top, w: x1 - x0, h: 4, fill: ACCENT });
    T("RENT RECEIPT", tx, top + 32, 16, "b", ACCENT);
    T(`Receipt no. ${r.no}`, x1 - 14, top + 24, 9, "r", MUTED, "r"); T(`Date: ${prettyDate(r.date)}`, x1 - 14, top + 38, 9, "r", MUTED, "r");
    let y = top + 62;
    const para = `Received with thanks from ${i.tenant.trim()} a sum of ${r.amount} (${r.words}) as rent for the month of ${r.month} for the property at ${i.address.trim().replace(/\s*\n\s*/g, ", ")}. Paid by ${i.mode.toLowerCase()}.`;
    for (const line of wrap(measure, "r", 10.5, para, cw)) { T(line, tx, y, 10.5, "r"); y += 15; }
    const sy = top + BLOCK - 54;
    if (i.stampBox) { p.cmds.push({ k: "rect", x: tx, y: sy - 14, w: 46, h: 40, stroke: RULE, sw: 0.8 }); T("Revenue", tx + 23, sy + 2, 7, "r", MUTED, "c"); T("stamp", tx + 23, sy + 11, 7, "r", MUTED, "c"); }
    p.cmds.push({ k: "line", x1: x1 - 190, y1: sy, x2: x1 - 14, y2: sy, color: MUTED, w: 0.7 });
    T(i.landlord.trim(), x1 - 14, sy + 14, 10, "b", INK, "r"); T(`Landlord${pan ? `  ·  PAN ${pan}` : ""}`, x1 - 14, sy + 27, 8.5, "r", MUTED, "r");
    T(`Tenant: ${i.tenant.trim()}`, tx, top + BLOCK - 12, 8.5, "r", MUTED);
  });
  return pages;
}

// ---------- counter bill (80 mm roll) ----------
export interface BillInput { shop: string; address: string; phone: string; gstin: string; billNo: string; date: string; time: string; items: string; taxMode: "none" | "exclusive" | "inclusive"; taxRate: number; splitGst: boolean; discount: string; roundOff: boolean; payment: string; upi: string; footer: string; currency: string; customer: string }
export interface BillLine { name: string; qty: number; rate: number; amount: number }
export interface BillTotals { subtotal: number; discount: number; taxable: number; tax: number; round: number; total: number }
export function parseBillItems(text: string, cur: string): BillLine[] {
  const rows = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")), out: BillLine[] = [];
  for (const [n, row] of rows.entries()) {
    const c = row.split("|").map((s) => s.trim());
    if (c.length < 3) throw new Error(`Line ${n + 1} ("${row.slice(0, 30)}"): use  name | quantity | price.`);
    const qty = parseNum(c[1]!), rate = parseNum(c[2]!);
    if (!c[0]) throw new Error(`Line ${n + 1} has no item name.`);
    if (!Number.isFinite(qty) || qty <= 0) throw new Error(`Line ${n + 1} (${c[0]}): the quantity must be a number above zero.`);
    if (!Number.isFinite(rate) || rate < 0) throw new Error(`Line ${n + 1} (${c[0]}): the price must be a number, zero or more.`);
    out.push({ name: c[0], qty, rate: toMinor(rate, cur), amount: Math.round(qty * toMinor(rate, cur)) });
  }
  if (!out.length) throw new Error("Add at least one item, one per line: name | quantity | price.");
  if (out.length > 200) throw new Error("A counter bill holds up to 200 lines.");
  return out;
}
export function billTotals(lines: BillLine[], i: Pick<BillInput, "taxMode" | "taxRate" | "discount" | "roundOff" | "currency">): BillTotals {
  const cur = i.currency, subtotal = lines.reduce((a, l) => a + l.amount, 0), ds = i.discount.trim();
  let discount = 0;
  if (ds) {
    const pct = ds.endsWith("%"), v = parseNum(pct ? ds.slice(0, -1) : ds);
    if (!Number.isFinite(v) || v < 0) throw new Error(`The discount "${ds}" must be an amount like 50 or a percentage like 10%.`);
    discount = pct ? Math.round((subtotal * v) / 100) : toMinor(v, cur);
    if (pct && v > 100) throw new Error("A discount cannot be more than 100%.");
    if (discount > subtotal) throw new Error("The discount is more than the bill.");
  }
  const base = subtotal - discount, r = Math.max(0, i.taxRate) / 100;
  let tax = 0, taxable = base, total = base;
  if (i.taxMode === "exclusive") { tax = Math.round(base * r); total = base + tax; }
  else if (i.taxMode === "inclusive") { taxable = Math.round(base / (1 + r)); tax = base - taxable; }
  let round = 0;
  if (i.roundOff) { const unit = 10 ** currencyDigits(cur); round = Math.round(total / unit) * unit - total; total += round; }
  return { subtotal, discount, taxable, tax, round, total };
}
const BILL_W = 226.77;
export function layoutBill(i: BillInput, lines: BillLine[], t: BillTotals, measure: Measure): Page {
  const M = 10, f = new Flow(BILL_W, 4000, 12, 12, M, M), cur = i.currency, money = (m: number) => fmtMoney(m, cur), cw = f.cw, cx = BILL_W / 2;
  const T = (s: string, x: number, size: number, font: FontKey, align: "l" | "r" | "c" = "l", color = INK) => f.text(s, x, size, font, color, align);
  const rule = () => { f.space(3); f.add({ k: "line", x1: M, y1: f.y, x2: BILL_W - M, y2: f.y, color: INK, w: 0.6 }); f.space(9); };
  const center = (s: string, size: number, font: FontKey, color = INK) => { for (const l of wrap(measure, font, size, s, cw)) { f.space(size + 2.5); T(l, cx, size, font, "c", color); } };
  center(i.shop.trim() || "Shop", 13, "b");
  if (i.address.trim()) for (const l of i.address.split(/\r?\n/)) if (l.trim()) center(l.trim(), 8, "r", MUTED);
  if (i.phone.trim()) center(`Ph: ${i.phone.trim()}`, 8, "r", MUTED);
  if (i.gstin.trim()) center(`GSTIN: ${i.gstin.trim().toUpperCase()}`, 8, "r", MUTED);
  rule();
  f.space(9); T(`Bill ${i.billNo.trim() || "1"}`, M, 8.5, "r"); T(prettyDate(i.date), BILL_W - M, 8.5, "r", "r");
  if (i.time.trim()) { f.space(11); T(i.time.trim(), BILL_W - M, 8.5, "r", "r", MUTED); }
  if (i.customer.trim()) { f.space(11); T(`Customer: ${i.customer.trim()}`, M, 8.5, "r"); }
  rule();
  f.space(8); T("Item", M, 8, "b"); T("Amount", BILL_W - M, 8, "b", "r"); f.space(4);
  const q = (n: number) => String(Math.round(n * 1000) / 1000);
  for (const l of lines) {
    for (const nm of wrap(measure, "r", 9, l.name, cw - 58)) { f.space(12); T(nm, M, 9, "r"); }
    f.space(0); T(money(l.amount), BILL_W - M, 9, "r", "r");
    f.space(10.5); T(`${q(l.qty)} × ${money(l.rate)}`, M + 6, 7.5, "r", "l", MUTED);
  }
  rule();
  const row = (label: string, v: string, bold = false, size = 9) => { f.space(size + 3); T(label, M, size, bold ? "b" : "r"); T(v, BILL_W - M, size, bold ? "b" : "r", "r"); };
  row("Subtotal", money(t.subtotal));
  if (t.discount) row("Discount", `- ${money(t.discount)}`);
  if (i.taxMode !== "none" && t.tax) {
    const lab = i.taxMode === "inclusive" ? "incl. " : "";
    if (i.splitGst) { row(`${lab}CGST ${i.taxRate / 2}%`, money(Math.floor(t.tax / 2))); row(`${lab}SGST ${i.taxRate / 2}%`, money(t.tax - Math.floor(t.tax / 2))); }
    else row(`${lab}Tax ${i.taxRate}%`, money(t.tax));
  }
  if (t.round) row("Round off", `${t.round > 0 ? "+" : "-"} ${money(Math.abs(t.round))}`);
  f.space(3); f.add({ k: "line", x1: M, y1: f.y + 3, x2: BILL_W - M, y2: f.y + 3, color: INK, w: 1.2 }); f.space(5);
  row("TOTAL", money(t.total), true, 12);
  f.space(11); T(`Paid by ${i.payment === "UPI" ? "UPI" : i.payment.toLowerCase()}`, M, 8, "r", "l", MUTED);
  if (i.upi.trim() && cur === "INR") {
    const size = 92; f.space(12);
    for (const c of qrCmds(upiLink(i.upi, i.shop, t.total, cur, `Bill ${i.billNo.trim()}`.trim()), cx - size / 2, f.y, size)) f.add(c);
    f.space(size + 8); center("Scan to pay with any UPI app", 7.5, "r", MUTED);
  }
  rule();
  center(i.footer.trim() || "Thank you. Visit again!", 9, "r");
  f.space(14);
  f.page.h = Math.ceil(f.y);
  return f.page;
}

// ---------- salary slip ----------
export interface SlipInput { company: string; address: string; employee: string; empId: string; designation: string; department: string; pan: string; month: string; paidDays: string; payDate: string; bank: string; earnings: string; deductions: string; currency: string }
export interface Row { label: string; minor: number }
export function parseRows(text: string, cur: string, what: string): Row[] {
  const out: Row[] = [];
  for (const [n, raw] of text.split(/\r?\n/).map((l) => l.trim()).entries()) {
    if (!raw || raw.startsWith("#")) continue;
    const c = raw.split("|").map((s) => s.trim()), v = parseNum(c[1] ?? "");
    if (c.length < 2 || !c[0] || !Number.isFinite(v) || v < 0) throw new Error(`${what}, line ${n + 1} ("${raw.slice(0, 30)}"): use  name | amount.`);
    out.push({ label: c[0], minor: toMinor(v, cur) });
  }
  if (out.length > 24) throw new Error(`${what}: a one-page payslip holds up to 24 lines. Combine some of them.`);
  return out;
}
export function slipTotals(e: Row[], d: Row[]) { const ge = e.reduce((a, r) => a + r.minor, 0), gd = d.reduce((a, r) => a + r.minor, 0); return { gross: ge, deductions: gd, net: ge - gd }; }
export function layoutSlip(i: SlipInput, e: Row[], d: Row[], measure: Measure): Page[] {
  const [W, H, M] = [595.28, 841.89, 44] as const, f = new Flow(W, H, M, M, M, M), cur = i.currency, money = (m: number) => fmtMoney(m, cur), tot = slipTotals(e, d), mid = W / 2;
  const T = (s: string, x: number, size: number, font: FontKey, align: "l" | "r" | "c" = "l", color = INK) => f.text(s, x, size, font, color, align);
  f.space(20); T((i.company.trim() || "Company").toUpperCase(), f.left, 17, "b", "l", ACCENT);
  for (const l of wrap(measure, "r", 9, i.address.replace(/\s*\n\s*/g, ", "), f.cw)) if (l.trim()) { f.space(13); T(l, f.left, 9, "r", "l", MUTED); }
  f.space(16); f.add({ k: "line", x1: f.left, y1: f.y, x2: f.right, y2: f.y, color: ACCENT, w: 1.5 });
  f.space(24); T(`Payslip for ${monthLabel(i.month)}`, f.left, 13, "b");
  f.space(8);
  const info: [string, string][] = [["Employee", i.employee], ["Employee ID", i.empId], ["Designation", i.designation], ["Department", i.department], ["PAN", i.pan.toUpperCase()], ["Paid days", i.paidDays], ["Pay date", i.payDate ? prettyDate(i.payDate) : ""], ["Bank account", i.bank]].filter(([, v]) => (v ?? "").trim()) as [string, string][];
  for (let k = 0; k < info.length; k += 2) {
    f.space(15);
    for (const [c, [lab, val]] of info.slice(k, k + 2).entries()) { const x = c === 0 ? f.left : mid + 8; T(lab, x, 8.5, "r", "l", MUTED); T(val, x + 78, 9.5, "r"); }
  }
  f.space(18);
  const top = f.y, colW = (f.cw - 16) / 2, xe = f.left, xd = f.left + colW + 16;
  f.add({ k: "rect", x: xe, y: top, w: colW, h: 20, fill: "#eef1ff" }); f.add({ k: "rect", x: xd, y: top, w: colW, h: 20, fill: "#eef1ff" });
  f.add({ k: "text", x: xe + 8, y: top + 14, s: "Earnings", size: 9.5, font: "b", color: INK }); f.add({ k: "text", x: xe + colW - 8, y: top + 14, s: "Amount", size: 9.5, font: "b", color: INK, align: "r" });
  f.add({ k: "text", x: xd + 8, y: top + 14, s: "Deductions", size: 9.5, font: "b", color: INK }); f.add({ k: "text", x: xd + colW - 8, y: top + 14, s: "Amount", size: 9.5, font: "b", color: INK, align: "r" });
  const col = (rows: Row[], x: number) => { let y = top + 20; for (const r of rows) { y += 17; f.add({ k: "text", x: x + 8, y, s: r.label, size: 9.5, font: "r", color: INK }); f.add({ k: "text", x: x + colW - 8, y, s: money(r.minor), size: 9.5, font: "r", color: INK, align: "r" }); f.add({ k: "line", x1: x, y1: y + 5, x2: x + colW, y2: y + 5, color: "#e6e6e6", w: 0.5 }); } return y; };
  const ye = col(e, xe), yd = col(d.length ? d : [{ label: "None", minor: 0 }], xd), yEnd = Math.max(ye, yd) + 6;
  f.add({ k: "text", x: xe + 8, y: yEnd + 14, s: "Gross earnings", size: 9.5, font: "b", color: INK }); f.add({ k: "text", x: xe + colW - 8, y: yEnd + 14, s: money(tot.gross), size: 9.5, font: "b", color: INK, align: "r" });
  f.add({ k: "text", x: xd + 8, y: yEnd + 14, s: "Total deductions", size: 9.5, font: "b", color: INK }); f.add({ k: "text", x: xd + colW - 8, y: yEnd + 14, s: money(tot.deductions), size: 9.5, font: "b", color: INK, align: "r" });
  f.y = yEnd + 34;
  f.add({ k: "rect", x: f.left, y: f.y, w: f.cw, h: 38, fill: ACCENT, r: 4 });
  f.add({ k: "text", x: f.left + 14, y: f.y + 24, s: "Net pay", size: 12, font: "b", color: "#ffffff" }); f.add({ k: "text", x: f.right - 14, y: f.y + 24, s: money(tot.net), size: 14, font: "b", color: "#ffffff", align: "r" });
  f.y += 58;
  for (const l of wrap(measure, "i", 9.5, amountInWords(tot.net, cur), f.cw)) { T(l, f.left, 9.5, "i", "l", MUTED); f.space(13); }
  f.y = Math.max(f.y + 40, H - 120);
  T("This is a computer-generated payslip and does not need a signature.", f.left, 8, "i", "l", MUTED);
  return f.pages;
}

// ---------- letters (offer, experience) ----------
export interface LetterInput { company: string; address: string; date: string; to: string; subject: string; paras: string[]; signer: string; signerTitle: string; accept: boolean }
export function layoutLetter(i: LetterInput, measure: Measure): Page[] {
  const [W, H, M] = [595.28, 841.89, 64] as const, f = new Flow(W, H, M, M, M, M), T = (s: string, x: number, size: number, font: FontKey, align: "l" | "r" | "c" = "l", color = INK) => f.text(s, x, size, font, color, align);
  f.space(18); T((i.company.trim() || "Company").toUpperCase(), f.left, 15, "b", "l", ACCENT);
  for (const l of wrap(measure, "r", 9, i.address.replace(/\s*\n\s*/g, ", "), f.cw)) if (l.trim()) { f.space(13); T(l, f.left, 9, "r", "l", MUTED); }
  f.space(12); f.add({ k: "line", x1: f.left, y1: f.y, x2: f.right, y2: f.y, color: ACCENT, w: 1.2 });
  f.space(30); T(`Date: ${prettyDate(i.date)}`, f.left, 10.5, "r");
  if (i.to.trim()) for (const l of i.to.split(/\r?\n/)) { f.space(16); T(l, f.left, 10.5, "r"); }
  f.space(30); T(i.subject, f.left, 11.5, "b");
  const para = (txt: string) => { const lines = wrap(measure, "r", 10.5, txt, f.cw); f.space(8); for (const l of lines) { f.need(18); f.space(16); T(l, f.left, 10.5, "r"); } };
  for (const p of i.paras) para(p);
  f.need(120); f.space(34); T("Yours sincerely,", f.left, 10.5, "r"); f.space(46);
  f.add({ k: "line", x1: f.left, y1: f.y, x2: f.left + 170, y2: f.y, color: MUTED, w: 0.7 }); f.space(15); T(i.signer, f.left, 10.5, "b");
  if (i.signerTitle.trim()) { f.space(14); T(i.signerTitle, f.left, 9.5, "r", "l", MUTED); } f.space(14); T(i.company, f.left, 9.5, "r", "l", MUTED);
  if (i.accept) {
    f.need(110); f.space(34); f.add({ k: "rect", x: f.left, y: f.y, w: f.cw, h: 86, stroke: RULE, sw: 0.8, r: 4 });
    f.add({ k: "text", x: f.left + 12, y: f.y + 20, s: "Acceptance", size: 10, font: "b", color: INK }); f.add({ k: "text", x: f.left + 12, y: f.y + 36, s: "I accept this offer on the terms above.", size: 9.5, font: "r", color: INK });
    for (const [x, lab] of [[f.left + 12, "Name"], [f.left + 168, "Signature"], [f.left + 324, "Date"]] as const) { f.add({ k: "line", x1: x, y1: f.y + 68, x2: x + 130, y2: f.y + 68, color: MUTED, w: 0.6 }); f.add({ k: "text", x, y: f.y + 79, s: lab, size: 8, font: "r", color: MUTED }); }
  }
  return f.pages;
}

// ---------- business cards ----------
export interface CardInput { name: string; title: string; company: string; phone: string; email: string; website: string; address: string; accent: string; qr: boolean; sheet: boolean }
const CW = 252.28, CH = 144.57;
function cardCmds(i: CardInput, x: number, y: number, measure: Measure): Cmd[] {
  const out: Cmd[] = [], ac = i.accent, pad = 16, qrSize = i.qr ? 54 : 0, maxW = CW - pad * 2 - (i.qr ? qrSize + 8 : 0);
  out.push({ k: "rect", x, y, w: 6, h: CH, fill: ac });
  out.push({ k: "text", x: x + pad + 4, y: y + 34, s: fit(measure, "b", 15, i.name, CW - pad * 2 - 4), size: 15, font: "b", color: INK });
  if (i.title.trim()) out.push({ k: "text", x: x + pad + 4, y: y + 49, s: fit(measure, "r", 9, i.title, CW - pad * 2 - 4), size: 9, font: "r", color: MUTED });
  if (i.company.trim()) out.push({ k: "text", x: x + pad + 4, y: y + 66, s: fit(measure, "b", 9.5, i.company, CW - pad * 2 - 4), size: 9.5, font: "b", color: ac });
  const lines = [i.phone, i.email, i.website, i.address].map((s) => s.trim()).filter(Boolean); let ly = y + CH - 14 - (lines.length - 1) * 12.5;
  for (const l of lines) { out.push({ k: "text", x: x + pad + 4, y: ly, s: fit(measure, "r", 8.5, l, maxW - 4), size: 8.5, font: "r", color: INK }); ly += 12.5; }
  if (i.qr) { const v = ["BEGIN:VCARD", "VERSION:3.0", `FN:${i.name.trim()}`, i.company.trim() && `ORG:${i.company.trim()}`, i.phone.trim() && `TEL:${i.phone.trim()}`, i.email.trim() && `EMAIL:${i.email.trim()}`, i.website.trim() && `URL:${i.website.trim()}`, "END:VCARD"].filter(Boolean).join("\n"); out.push(...qrCmds(v, x + CW - qrSize - 12, y + CH - qrSize - 12, qrSize)); }
  return out;
}
export function layoutCards(i: CardInput, measure: Measure): Page[] {
  if (!i.name.trim()) throw new Error("Add the name for the card.");
  if (!/^#[0-9a-f]{6}$/i.test(i.accent.trim())) throw new Error("The accent colour must look like #2f54ff.");
  const c = { ...i, accent: i.accent.trim() };
  if (!c.sheet) return [{ w: CW, h: CH, cmds: cardCmds(c, 0, 0, measure) }];
  const W = 595.28, H = 841.89, x0 = (W - CW * 2) / 2, y0 = (H - CH * 5) / 2, cmds: Cmd[] = [], mark = "#888888";
  for (let r = 0; r < 5; r++) for (let k = 0; k < 2; k++) { const x = x0 + k * CW, y = y0 + r * CH; cmds.push({ k: "rect", x, y, w: CW, h: CH, fill: "#ffffff" }, ...cardCmds(c, x, y, measure)); }
  for (let k = 0; k <= 2; k++) { const x = x0 + k * CW; cmds.push({ k: "line", x1: x, y1: y0 - 14, x2: x, y2: y0 - 4, color: mark, w: 0.4 }, { k: "line", x1: x, y1: y0 + CH * 5 + 4, x2: x, y2: y0 + CH * 5 + 14, color: mark, w: 0.4 }); }
  for (let r = 0; r <= 5; r++) { const y = y0 + r * CH; cmds.push({ k: "line", x1: x0 - 14, y1: y, x2: x0 - 4, y2: y, color: mark, w: 0.4 }, { k: "line", x1: x0 + CW * 2 + 4, y1: y, x2: x0 + CW * 2 + 14, y2: y, color: mark, w: 0.4 }); }
  return [{ w: W, h: H, cmds }];
}
