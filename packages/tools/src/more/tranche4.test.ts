import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PDFDocument } from "pdf-lib";
import { noopCtx } from "../util";
import { openPdf } from "../pdfjs";
import { setFontLoader, getFonts, rentReceipts, layoutRent, parseBillItems, billTotals, parseRows, slipTotals, monthLabel } from "../docs/forms";
import { grayPixels, invertPixels, rentReceiptTool, posBillTool, salarySlipTool } from "./tranche4";

const dir = fileURLToPath(new URL("../../../../apps/web/public/fonts/noto/", import.meta.url));
beforeAll(() => setFontLoader(async (f) => new Uint8Array(readFileSync(dir + f))));
const ctx = noopCtx(), run = (t: { run: unknown }, o: object) => (t.run as (i: object, o: object, c: unknown) => Promise<any>)({}, o, ctx);
async function textOf(bytes: Uint8Array): Promise<string[]> {
  const doc = await openPdf(bytes, "x.pdf"), out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) out.push(((await (await doc.getPage(i)).getTextContent()).items as { str?: string }[]).map((x) => x.str ?? "").join(" "));
  return out;
}
const RENT = { tenant: "Asha Verma", landlord: "Ravi Kumar", landlordPan: "ABCPE1234F", address: "Flat 4B, Lotus Apartments\nBengaluru", rent: 25000, startMonth: "2026-04", months: 12, payDay: "last", mode: "Bank transfer", prefix: "RR", stampBox: false };

describe("rent receipt model", () => {
  it("12 months, April to March, dated on the last day", () => {
    const { receipts } = rentReceipts(RENT);
    expect(receipts).toHaveLength(12); expect(receipts[0]).toMatchObject({ no: "RR-202604", month: "April 2026", date: "2026-04-30" }); expect(receipts[9]).toMatchObject({ month: "January 2027", date: "2027-01-31" }); expect(receipts[10]!.date).toBe("2027-02-28"); expect(receipts[11]!.month).toBe("March 2027");
    expect(receipts[0]!.amount).toBe("₹25,000.00"); expect(receipts[0]!.words).toBe("Rupees Twenty Five Thousand Only");
  });
  it("leap February and a fixed day", () => { expect(rentReceipts({ ...RENT, startMonth: "2028-02", months: 1 }).receipts[0]!.date).toBe("2028-02-29"); expect(rentReceipts({ ...RENT, payDay: "5", months: 2 }).receipts[1]!.date).toBe("2026-05-05"); });
  it("asks for PAN above 1 lakh a year, not below", () => { expect(rentReceipts({ ...RENT, landlordPan: "" }).notes[0]).toMatch(/PAN/); expect(rentReceipts({ ...RENT, landlordPan: "", rent: 8000 }).notes).toEqual([]); });
  it("refuses bad input in plain words", () => {
    expect(() => rentReceipts({ ...RENT, tenant: " " })).toThrow(/tenant/); expect(() => rentReceipts({ ...RENT, rent: 0 })).toThrow(/above zero/); expect(() => rentReceipts({ ...RENT, landlordPan: "ABCDE1234F" })).toThrow(/not a valid PAN/);
    expect(() => rentReceipts({ ...RENT, startMonth: "April" })).toThrow(/first month/); expect(() => rentReceipts({ ...RENT, months: 30 })).toThrow(/1 and 24/);
  });
  it("month label", () => { expect(monthLabel("2026-12")).toBe("December 2026"); });
});
describe("rent receipt PDF", () => {
  it("three to a page, with real text in it", async () => {
    const r = await run(rentReceiptTool, RENT);
    expect(r.meta).toMatchObject({ receipts: 12, pages: 4 }); const doc = await PDFDocument.load(r.files[0].bytes); expect(doc.getPageCount()).toBe(4);
    const t = await textOf(r.files[0].bytes); expect(t[0]).toContain("RENT RECEIPT"); expect(t[0]).toContain("Asha Verma"); expect(t[0]).toContain("₹25,000.00"); expect(t[0]).toContain("Rupees Twenty Five Thousand Only"); expect(t[0]).toContain("ABCPE1234F"); expect(t[3]).toContain("March 2027");
  });
  it("tool errors are plain", async () => { await expect(run(rentReceiptTool, { ...RENT, landlord: "" })).rejects.toThrow(/landlord/); });
  it("layout puts every receipt inside the page", async () => {
    const f = await getFonts(), { receipts } = rentReceipts(RENT), pages = layoutRent(RENT, receipts, f.measure);
    for (const p of pages) for (const c of p.cmds) if (c.k === "text") { expect(c.y).toBeLessThan(p.h - 20); expect(c.y).toBeGreaterThan(0); }
  });
});

describe("POS bill", () => {
  const ITEMS = "Masala dosa | 2 | 90\nFilter coffee | 2 | 35.50\nIdli | 1 | 45";
  it("parses and totals, tax on top", () => {
    const lines = parseBillItems(ITEMS, "INR"), t = billTotals(lines, { taxMode: "exclusive", taxRate: 5, discount: "", roundOff: false, currency: "INR" });
    expect(lines.map((l) => l.amount)).toEqual([18000, 7100, 4500]); expect(t.subtotal).toBe(29600); expect(t.tax).toBe(1480); expect(t.total).toBe(31080);
  });
  it("inclusive tax splits out of the price; round-off lands on a whole rupee", () => {
    const lines = parseBillItems("Tea | 3 | 33.33", "INR"), t = billTotals(lines, { taxMode: "inclusive", taxRate: 5, discount: "", roundOff: true, currency: "INR" });
    expect(t.subtotal).toBe(9999); expect(t.taxable + t.tax).toBe(9999); expect(t.total).toBe(10000); expect(t.round).toBe(1);
  });
  it("discount as amount and percent, and bad ones", () => {
    const l = parseBillItems("A | 1 | 200", "INR"), b = { taxMode: "none" as const, taxRate: 0, roundOff: false, currency: "INR" };
    expect(billTotals(l, { ...b, discount: "10%" }).total).toBe(18000); expect(billTotals(l, { ...b, discount: "50" }).total).toBe(15000);
    expect(() => billTotals(l, { ...b, discount: "500" })).toThrow(/more than the bill/); expect(() => billTotals(l, { ...b, discount: "abc" })).toThrow(/amount like/); expect(() => billTotals(l, { ...b, discount: "150%" })).toThrow(/100%/);
  });
  it("item errors name the line", () => { expect(() => parseBillItems("Tea | x | 5", "INR")).toThrow(/Line 1 \(Tea\)/); expect(() => parseBillItems("Tea | 2", "INR")).toThrow(/name \| quantity \| price/); expect(() => parseBillItems("", "INR")).toThrow(/at least one item/); });
  it("makes a narrow, tall PDF with the numbers on it", async () => {
    const r = await run(posBillTool, { shop: "Corner Cafe", address: "12 Market Road", billNo: "101", date: "2026-12-21", items: ITEMS, currency: "INR", taxMode: "exclusive", taxRate: 5, splitGst: true, discount: "", roundOff: true, payment: "UPI", upi: "cafe@upi", footer: "", phone: "", gstin: "", time: "", customer: "" });
    const doc = await PDFDocument.load(r.files[0].bytes), pg = doc.getPage(0); expect(Math.round(pg.getWidth())).toBe(227); expect(pg.getHeight()).toBeGreaterThan(300);
    const t = (await textOf(r.files[0].bytes))[0]!; expect(t).toContain("Corner Cafe"); expect(t).toContain("CGST 2.5%"); expect(t).toContain("₹310.80".replace("310.80", "311.00")); expect(t).toContain("Scan to pay");
  });
  it("bad date and UPI id", async () => {
    const base = { shop: "S", items: ITEMS, currency: "INR", taxMode: "none", taxRate: 0, discount: "", roundOff: false, payment: "Cash", billNo: "1" };
    await expect(run(posBillTool, { ...base, date: "21-12-2026" })).rejects.toThrow(/date must look like/); await expect(run(posBillTool, { ...base, date: "2026-12-21", upi: "nope" })).rejects.toThrow(/name@bank/);
  });
});

describe("salary slip", () => {
  it("totals and rows", () => { const e = parseRows("Basic | 50000\nHRA | 20,000", "INR", "Earnings"), d = parseRows("PF | 6000", "INR", "Deductions"); expect(slipTotals(e, d)).toEqual({ gross: 7000000, deductions: 600000, net: 6400000 }); });
  it("row errors say where", () => { expect(() => parseRows("Basic 50000", "INR", "Earnings")).toThrow(/Earnings, line 1/); expect(() => parseRows("Basic | -5", "INR", "Earnings")).toThrow(); });
  const base = { company: "Acme Pvt Ltd", address: "Mumbai", employee: "Asha Verma", empId: "E-1", designation: "Designer", department: "", pan: "", month: "2026-12", paidDays: "31", payDate: "2026-12-31", bank: "", earnings: "Basic | 50000\nHRA | 20000", deductions: "PF | 6000", currency: "INR" };
  it("makes a one-page payslip with net pay in words", async () => {
    const r = await run(salarySlipTool, base), t = (await textOf(r.files[0].bytes))[0]!;
    expect((await PDFDocument.load(r.files[0].bytes)).getPageCount()).toBe(1); expect(t).toContain("Payslip for December 2026"); expect(t).toContain("₹64,000.00"); expect(t).toContain("Sixty Four Thousand"); expect(r.files[0].name).toBe("payslip-asha-verma-2026-12.pdf");
  });
  it("refuses negative net, no earnings, bad month", async () => {
    await expect(run(salarySlipTool, { ...base, deductions: "Loan | 90000" })).rejects.toThrow(/more than earnings/); await expect(run(salarySlipTool, { ...base, earnings: "" })).rejects.toThrow(/at least one earning/); await expect(run(salarySlipTool, { ...base, month: "Dec" })).rejects.toThrow(/2026-12/);
  });
});

describe("pixel filters", () => {
  it("invert flips colour, keeps alpha", () => { const d = new Uint8ClampedArray([255, 255, 255, 255, 0, 10, 200, 128]); invertPixels(d); expect([...d]).toEqual([0, 0, 0, 255, 255, 245, 55, 128]); });
  it("grayscale uses luma and equal channels", () => { const d = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 100, 100, 100, 255]); grayPixels(d); expect(d[0]).toBe(d[1]); expect(d[0]).toBe(54); expect(d[4]).toBe(182); expect(d[8]).toBe(100); expect(d[3]).toBe(255); });
  it("contrast pushes greys apart", () => { const d = new Uint8ClampedArray([100, 100, 100, 255, 160, 160, 160, 255]); grayPixels(d, 2); expect(d[0]).toBe(72); expect(d[4]).toBe(192); });
});
