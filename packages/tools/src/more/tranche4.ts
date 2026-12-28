import { PDFDocument } from "pdf-lib";
import { ToolError, throwIfAborted, type FileInput, type OptionField, type ToolDefinition, type ToolOutput } from "@flick/core";
import { defineTool, formatBytes, optB, optN, optS } from "../util";
import { openPdf } from "../pdfjs";
import { MAX_PDF_BYTES } from "../pdf";
import { fmtMoney, prettyDate, amountInWords } from "../docs/invoice";
import { getFonts, layoutBill, layoutRent, layoutSlip, parseBillItems, parseRows, billTotals, renderPdf, rentReceipts, slipTotals, monthLabel, type BillInput, type RentInput, type SlipInput } from "../docs/forms";

const SEL = (key: string, label: string, def: string, opts: [string, string][]): OptionField => ({ kind: "select", key, label, default: def, options: opts.map(([value, label]) => ({ value, label })) });
const N = (key: string, label: string, def: number, min?: number, max?: number, step?: number): OptionField => ({ kind: "number", key, label, default: def, min, max, step });
const T = (key: string, label: string, def = "", placeholder?: string): OptionField => ({ kind: "text", key, label, default: def, placeholder });
const TA = (key: string, label: string, def = "", placeholder?: string): OptionField => ({ kind: "textarea", key, label, default: def, placeholder });
const BOOL = (key: string, label: string, def: boolean): OptionField => ({ kind: "boolean", key, label, default: def });
const guard = async <R,>(fn: () => Promise<R> | R): Promise<R> => { try { return await fn(); } catch (e) { if (e instanceof ToolError || (e as Error).name === "AbortError") throw e; throw new ToolError((e as Error).message); } };
const today = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; };
/** April of the financial year that is running now. */
const fyStart = () => { const [y, m] = today().split("-").map(Number); return `${m! >= 4 ? y : y! - 1}-04`; };
const CUR: [string, string][] = [["INR", "Indian rupee (₹)"], ["USD", "US dollar ($)"], ["EUR", "Euro (€)"], ["GBP", "Pound (£)"]];
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s); // rejects 31 February
const pdfBytes = async (pages: Parameters<typeof renderPdf>[0], title: string, subject: string) => {
  const r = await renderPdf(pages, await getFonts(), { title, subject });
  return r;
};

// ---------- Rent receipt ----------
export const rentReceiptTool = defineTool({
  id: "rent-receipt-generator", name: "Rent Receipt Generator", category: "business", alsoIn: ["utilities"],
  description: "Monthly rent receipts as one PDF, three to a page, with the landlord's PAN and the amount in words. Made for HRA claims.",
  keywords: ["rent receipt", "hra receipt", "house rent receipt", "rent receipt for income tax", "landlord receipt", "rent slip", "12 month rent receipts"],
  accepts: {}, processing: "local", needsBrowser: true,
  options: [T("tenant", "Tenant's name", "", "Asha Verma"), T("landlord", "Landlord's name", "", "Ravi Kumar"), T("landlordPan", "Landlord's PAN (needed if rent is above ₹1 lakh a year)", "", "ABCPE1234F"), TA("address", "Rented property address", "", "Flat 4B, Lotus Apartments, Indiranagar, Bengaluru 560038"),
    N("rent", "Monthly rent", 25000, 1, 100000000, 100), T("startMonth", "First month (year-month, blank = April of this financial year)", "", "2026-04"), N("months", "Number of months", 12, 1, 24, 1),
    SEL("payDay", "Receipt dated", "last", [["last", "Last day of each month"], ["1", "1st of each month"], ["5", "5th of each month"], ["10", "10th of each month"]]), SEL("mode", "Paid by", "Bank transfer", [["Bank transfer", "Bank transfer"], ["UPI", "UPI"], ["Cheque", "Cheque"], ["Cash", "Cash"]]),
    T("prefix", "Receipt number prefix", "RR"), BOOL("stampBox", "Leave a box for a revenue stamp", false)],
  example: { options: { tenant: "Asha Verma", landlord: "Ravi Kumar", landlordPan: "ABCPE1234F", address: "Flat 4B, Lotus Apartments, Indiranagar, Bengaluru 560038", rent: 25000, startMonth: "2026-04", months: 12, payDay: "last", mode: "Bank transfer", prefix: "RR", stampBox: false } },
  async run(_i, o, ctx): Promise<ToolOutput> {
    return guard(async () => {
      const inp: RentInput = { tenant: optS(o, "tenant"), landlord: optS(o, "landlord"), landlordPan: optS(o, "landlordPan"), address: optS(o, "address"), rent: optN(o, "rent"), startMonth: optS(o, "startMonth").trim() || fyStart(), months: optN(o, "months"), payDay: optS(o, "payDay"), mode: optS(o, "mode"), prefix: optS(o, "prefix"), stampBox: optB(o, "stampBox") };
      const { receipts, notes } = rentReceipts(inp);
      ctx.onProgress(0.2, "Laying out the receipts");
      const fonts = await getFonts(), pages = layoutRent(inp, receipts, fonts.measure), r = await pdfBytes(pages, `Rent receipts ${monthLabel(receipts[0]!.date.slice(0, 7))}`, "Rent receipts");
      const text = [`${receipts.length} receipt${receipts.length === 1 ? "" : "s"} of ${receipts[0]!.amount} for ${receipts[0]!.month} to ${receipts[receipts.length - 1]!.month}.`, `Total rent: ${fmtMoney(receipts[0]!.minor * receipts.length, "INR")}.`, ...notes, ...(r.missing.length ? [`Some characters are not in the font and show as "?": ${r.missing.join(" ")}`] : []), "", "Sign each receipt before you submit it. A receipt is a record you and the landlord keep; check your employer's HRA rules for what proof they accept."].join("\n");
      return { text, files: [{ name: `rent-receipts-${receipts[0]!.date.slice(0, 7)}.pdf`, mime: "application/pdf", bytes: r.bytes }], meta: { receipts: receipts.length, pages: pages.length, size: formatBytes(r.bytes.length) } };
    });
  },
});

// ---------- POS bill ----------
const BILL_EXAMPLE = "Masala dosa | 2 | 90\nFilter coffee | 2 | 35.50\nIdli (2 pc) | 1 | 45";
export const posBillTool = defineTool({
  id: "pos-bill-generator", name: "POS Bill Generator", category: "business", alsoIn: ["utilities"],
  description: "A counter bill as a PDF sized for 80 mm roll paper, with GST split, round-off and an optional UPI QR code.",
  keywords: ["pos bill", "thermal receipt", "80mm bill", "counter bill", "shop bill", "cash memo", "gst bill", "upi qr bill", "restaurant bill"],
  accepts: {}, processing: "local", needsBrowser: true,
  options: [TA("items", "Items, one per line: name | quantity | price", BILL_EXAMPLE), T("shop", "Shop name", "Corner Cafe"), SEL("taxMode", "Tax", "exclusive", [["none", "No tax"], ["exclusive", "Added on top of the prices"], ["inclusive", "Already in the prices"]]), N("taxRate", "Tax rate (%)", 5, 0, 100, 0.5), T("discount", "Discount (an amount, or a percentage like 10%)", ""), SEL("payment", "Paid by", "Cash", [["Cash", "Cash"], ["UPI", "UPI"], ["Card", "Card"]]), TA("address", "Address", "12 Market Road\nPune 411001"), T("phone", "Phone", ""), T("gstin", "GSTIN", ""), T("billNo", "Bill number", "101"), T("date", "Date (year-month-day, blank = today)", ""), T("time", "Time", ""), T("customer", "Customer (optional)", ""), SEL("currency", "Currency", "INR", CUR), BOOL("splitGst", "Show as CGST + SGST halves", true), BOOL("roundOff", "Round the total to the nearest whole amount", true), T("upi", "UPI ID for a pay-now QR (INR only)", "", "shop@upi"), T("footer", "Footer message", "Thank you. Visit again!")],
  example: { options: { shop: "Corner Cafe", address: "12 Market Road\nPune 411001", billNo: "101", date: "2026-12-21", items: BILL_EXAMPLE, currency: "INR", taxMode: "exclusive", taxRate: 5, splitGst: true, roundOff: true, payment: "Cash" } },
  async run(_i, o, ctx): Promise<ToolOutput> {
    return guard(async () => {
      const date = optS(o, "date").trim() || today();
      if (!isDate(date)) throw new ToolError("The date must look like 2026-12-21.");
      const rate = optN(o, "taxRate"), mode = optS(o, "taxMode") as BillInput["taxMode"];
      if (mode !== "none" && !(rate >= 0 && rate <= 100)) throw new ToolError("The tax rate must be between 0 and 100.");
      const inp: BillInput = { shop: optS(o, "shop"), address: optS(o, "address"), phone: optS(o, "phone"), gstin: optS(o, "gstin"), billNo: optS(o, "billNo"), date, time: optS(o, "time"), items: optS(o, "items"), taxMode: mode, taxRate: rate, splitGst: optB(o, "splitGst"), discount: optS(o, "discount"), roundOff: optB(o, "roundOff"), payment: optS(o, "payment"), upi: optS(o, "upi"), footer: optS(o, "footer"), currency: optS(o, "currency") || "INR", customer: optS(o, "customer") };
      if (inp.upi.trim() && !/^[\w.\-]{2,}@[A-Za-z]{2,}$/.test(inp.upi.trim())) throw new ToolError("A UPI ID looks like name@bank.");
      const lines = parseBillItems(inp.items, inp.currency), t = billTotals(lines, inp), fonts = await getFonts();
      ctx.onProgress(0.4, "Drawing the bill");
      const page = layoutBill(inp, lines, t, fonts.measure), r = await pdfBytes([page], `Bill ${inp.billNo}`, "Counter bill");
      const text = [`${lines.length} item${lines.length === 1 ? "" : "s"}, total ${fmtMoney(t.total, inp.currency)} (${amountInWords(t.total, inp.currency)}).`, ...(t.tax ? [`Tax ${fmtMoney(t.tax, inp.currency)}${mode === "inclusive" ? " (already in the prices)" : ""}.`] : []), ...(r.missing.length ? [`Some characters are not in the font and show as "?": ${r.missing.join(" ")}`] : []), "", "Page is 80 mm wide and as tall as the bill. In the print dialog choose 'Actual size' and your roll printer."].join("\n");
      return { text, files: [{ name: `bill-${inp.billNo.trim().replace(/[^\w-]+/g, "") || "1"}.pdf`, mime: "application/pdf", bytes: r.bytes }], meta: { items: lines.length, total: fmtMoney(t.total, inp.currency), "page height": `${Math.round((page.h / 72) * 25.4)} mm` }, view: { kind: "headline", title: `Total ${fmtMoney(t.total, inp.currency)}`, detail: `${t.round ? `Rounded from ${fmtMoney(t.total - t.round, inp.currency)} · ` : ""}${lines.length} ${lines.length === 1 ? "line" : "lines"} · 80 mm paper` } };
    });
  },
});

// ---------- Salary slip ----------
export const salarySlipTool = defineTool({
  id: "salary-slip-generator", name: "Salary Slip Generator", category: "business", alsoIn: ["utilities"],
  description: "A payslip PDF: earnings and deductions side by side, gross, net pay and the net in words.",
  keywords: ["salary slip", "payslip", "pay slip", "salary slip format", "pay stub", "monthly payslip", "salary certificate"],
  accepts: {}, processing: "local", needsBrowser: true,
  options: [T("employee", "Employee name", "Asha Verma"), TA("earnings", "Earnings, one per line: name | amount", "Basic | 50000\nHRA | 20000\nSpecial allowance | 10000"), TA("deductions", "Deductions, one per line: name | amount", "Provident fund | 6000\nProfessional tax | 200\nIncome tax (TDS) | 4500"), T("month", "Pay month (year-month, blank = this month)", "", "2026-12"), T("company", "Company name", "Acme Pvt Ltd"), SEL("currency", "Currency", "INR", CUR), TA("address", "Company address", "5 Business Park, Mumbai 400051"), T("empId", "Employee ID", "E-1042"), T("designation", "Designation", "Senior Designer"), T("department", "Department", "Design"), T("pan", "PAN", ""), T("paidDays", "Paid days", "31"), T("payDate", "Pay date (year-month-day)", ""), T("bank", "Bank account (last digits only)", "")],
  example: { options: { company: "Acme Pvt Ltd", address: "5 Business Park, Mumbai 400051", employee: "Asha Verma", empId: "E-1042", designation: "Senior Designer", department: "Design", month: "2026-12", paidDays: "31", earnings: "Basic | 50000\nHRA | 20000\nSpecial allowance | 10000", deductions: "Provident fund | 6000\nProfessional tax | 200\nIncome tax (TDS) | 4500", currency: "INR" } },
  async run(_i, o, ctx): Promise<ToolOutput> {
    return guard(async () => {
      if (!optS(o, "employee").trim()) throw new ToolError("Add the employee's name.");
      const month = optS(o, "month").trim() || today().slice(0, 7);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ToolError("The pay month must look like 2026-12.");
      const payDate = optS(o, "payDate").trim();
      if (payDate && !isDate(payDate)) throw new ToolError("The pay date must look like 2026-12-31, or be empty.");
      const cur = optS(o, "currency") || "INR", e = parseRows(optS(o, "earnings"), cur, "Earnings"), d = parseRows(optS(o, "deductions"), cur, "Deductions");
      if (!e.length) throw new ToolError("Add at least one earning, such as: Basic | 50000");
      const tot = slipTotals(e, d);
      if (tot.net < 0) throw new ToolError(`Deductions (${fmtMoney(tot.deductions, cur)}) are more than earnings (${fmtMoney(tot.gross, cur)}).`);
      const inp: SlipInput = { company: optS(o, "company"), address: optS(o, "address"), employee: optS(o, "employee"), empId: optS(o, "empId"), designation: optS(o, "designation"), department: optS(o, "department"), pan: optS(o, "pan"), month, paidDays: optS(o, "paidDays"), payDate, bank: optS(o, "bank"), earnings: "", deductions: "", currency: cur };
      const fonts = await getFonts();
      ctx.onProgress(0.4, "Drawing the payslip");
      const r = await pdfBytes(layoutSlip(inp, e, d, fonts.measure), `Payslip ${month}`, "Payslip");
      return { text: [`Gross ${fmtMoney(tot.gross, cur)}, deductions ${fmtMoney(tot.deductions, cur)}, net pay ${fmtMoney(tot.net, cur)}.`, amountInWords(tot.net, cur), ...(r.missing.length ? [`Some characters are not in the font and show as "?": ${r.missing.join(" ")}`] : []), "", `Payslip for ${monthLabel(month)}${payDate ? `, paid ${prettyDate(payDate)}` : ""}. Flick does not calculate PF, ESI or TDS: enter the figures your payroll gives you.`].join("\n"), files: [{ name: `payslip-${optS(o, "employee").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "employee"}-${month}.pdf`, mime: "application/pdf", bytes: r.bytes }], meta: { gross: fmtMoney(tot.gross, cur), net: fmtMoney(tot.net, cur) } };
    });
  },
});

// ---------- Invert / grayscale a PDF ----------
export function invertPixels(d: Uint8ClampedArray): void { for (let i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]!; d[i + 1] = 255 - d[i + 1]!; d[i + 2] = 255 - d[i + 2]!; } }
/** Luma (Rec. 709) grey. `contrast` 1 = unchanged; above 1 pushes mid-greys apart, which prints crisper from a faint scan. */
export function grayPixels(d: Uint8ClampedArray, contrast = 1): void {
  for (let i = 0; i < d.length; i += 4) {
    let g = 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
    if (contrast !== 1) g = (g - 128) * contrast + 128;
    d[i] = d[i + 1] = d[i + 2] = g;
  }
}
async function restyle(f: FileInput, op: (d: Uint8ClampedArray) => void, o: { scale: number; jpeg: boolean }, ctx: { signal: AbortSignal; onProgress: (f: number, m?: string) => void }): Promise<{ bytes: Uint8Array; pages: number }> {
  if (typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't draw PDF pages here. Try a recent Chrome, Edge, Firefox or Safari.");
  const doc = await openPdf(f.bytes, f.name, true), out = await PDFDocument.create();
  for (let i = 1; i <= doc.numPages; i++) {
    throwIfAborted(ctx);
    const page = await doc.getPage(i), vp = page.getViewport({ scale: o.scale }), vp1 = page.getViewport({ scale: 1 });
    if (vp.width * vp.height > 40_000_000) throw new ToolError(`Page ${i} is too large at this sharpness. Choose a lower one and try again.`);
    const canvas = new OffscreenCanvas(Math.ceil(vp.width), Math.ceil(vp.height)), g = canvas.getContext("2d", { willReadFrequently: true })!;
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas: canvas as never, canvasContext: g as never, viewport: vp }).promise;
    const img = g.getImageData(0, 0, canvas.width, canvas.height); op(img.data); g.putImageData(img, 0, 0);
    const blob = await canvas.convertToBlob(o.jpeg ? { type: "image/jpeg", quality: 0.88 } : { type: "image/png" }), bytes = new Uint8Array(await blob.arrayBuffer());
    const pic = o.jpeg ? await out.embedJpg(bytes) : await out.embedPng(bytes);
    out.addPage([vp1.width, vp1.height]).drawImage(pic, { x: 0, y: 0, width: vp1.width, height: vp1.height });
    ctx.onProgress(i / doc.numPages, `Page ${i} of ${doc.numPages}`);
  }
  return { bytes: await out.save(), pages: doc.numPages };
}
const SHARP: OptionField = SEL("sharpness", "Sharpness", "2", [["1.5", "Screen (smaller file)"], ["2", "Good for reading and printing (about 144 dpi)"], ["3", "Fine print (about 216 dpi, bigger file)"]]);
const FORMAT: OptionField = SEL("format", "Picture format", "jpeg", [["jpeg", "JPEG (smaller)"], ["png", "PNG (sharpest text, bigger)"]]);
const pdfIn = (i: { files?: FileInput[] }): FileInput => {
  const f = i.files?.[0];
  if (!f) throw new ToolError("Add a PDF first.");
  if (f.size > MAX_PDF_BYTES) throw new ToolError(`${f.name} is larger than 200 MB, which is more than this tool handles safely.`);
  return f;
};
const WARN = "Each page is now a picture, so the text can no longer be selected or searched.";
export const invertPdf = defineTool({
  id: "pdf-invert-colours", name: "Invert PDF Colours", category: "pdf", alsoIn: ["images"],
  description: "White on black for reading at night. Each page is rebuilt as a picture, so the text stops being selectable.",
  keywords: ["invert pdf", "dark mode pdf", "night mode pdf", "white text on black", "reverse pdf colors", "pdf negative", "dark pdf"],
  accepts: { mime: ["application/pdf"], min: 1, max: 1 }, processing: "local", needsBrowser: true,
  options: [SHARP, FORMAT], example: { file: "pdf" },
  async run(input, o, ctx): Promise<ToolOutput> {
    const f = pdfIn(input), r = await restyle(f, invertPixels, { scale: optN(o, "sharpness") || 2, jpeg: optS(o, "format") !== "png" }, ctx);
    return { text: `Inverted ${r.pages} page${r.pages === 1 ? "" : "s"}. ${WARN} Photos are inverted too.`, files: [{ name: `${f.name.replace(/\.pdf$/i, "")}-inverted.pdf`, mime: "application/pdf", bytes: r.bytes }], meta: { pages: r.pages, before: formatBytes(f.size), after: formatBytes(r.bytes.length) } };
  },
});
export const grayscalePdf = defineTool({
  id: "pdf-to-grayscale", name: "PDF to Grayscale", category: "pdf", alsoIn: ["images"],
  description: "Print a colour PDF in black and white. Pages become pictures, so the text is no longer selectable.",
  keywords: ["pdf to grayscale", "black and white pdf", "greyscale pdf", "pdf to b&w", "print pdf in black and white", "remove colour from pdf", "save ink"],
  accepts: { mime: ["application/pdf"], min: 1, max: 1 }, processing: "local", needsBrowser: true,
  options: [SHARP, FORMAT, N("contrast", "Contrast (1 = as is, 1.3 = crisper)", 1, 0.5, 2.5, 0.1)], example: { file: "pdf" },
  async run(input, o, ctx): Promise<ToolOutput> {
    const f = pdfIn(input), c = optN(o, "contrast") || 1, r = await restyle(f, (d) => grayPixels(d, c), { scale: optN(o, "sharpness") || 2, jpeg: optS(o, "format") !== "png" }, ctx);
    return { text: `Converted ${r.pages} page${r.pages === 1 ? "" : "s"} to grayscale. ${WARN}`, files: [{ name: `${f.name.replace(/\.pdf$/i, "")}-grayscale.pdf`, mime: "application/pdf", bytes: r.bytes }], meta: { pages: r.pages, before: formatBytes(f.size), after: formatBytes(r.bytes.length) } };
  },
});

export const tranche4Tools: ToolDefinition[] = [rentReceiptTool, posBillTool, salarySlipTool, invertPdf, grayscalePdf];
