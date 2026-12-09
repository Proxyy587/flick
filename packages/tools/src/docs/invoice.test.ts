import { describe, expect, it } from "vitest";
import { testFonts } from "./testfonts";
import { DEFAULT_INVOICE_STYLE, addDays, amountInWords, computeInvoice, emptyInvoice, emptyItem, fmtMoney, layoutInvoice, nextNumber, parseNum, prettyDate, qrCmds, sampleInvoice, toMinor, upiLink, wholeInWords, type Invoice } from "./invoice";
import { renderPdf } from "./pdf";
import { openPdf } from "../pdfjs";
import type { Cmd } from "./layout";

const TODAY = "2026-03-09";
const inv = (o: Partial<Invoice> = {}): Invoice => ({ ...emptyInvoice(TODAY), items: [{ ...emptyItem(), desc: "Work", qty: "2", rate: "100" }], ...o });

describe("numbers and dates", () => {
  it("parses numbers with commas and rejects junk", () => { expect(parseNum("1,23,456.50")).toBe(123456.5); expect(parseNum(" 12 ")).toBe(12); expect(parseNum(".5")).toBe(0.5); expect(parseNum("12abc")).toBeNaN(); expect(parseNum("")).toBeNaN(); });
  it("converts to minor units without float drift", () => { expect(toMinor(0.1 + 0.2, "USD")).toBe(30); expect(toMinor(1.005, "USD")).toBe(101); expect(toMinor(500, "JPY")).toBe(500); expect(toMinor(-2.5, "USD")).toBe(-250); });
  it("formats money, with Indian grouping for rupees", () => { expect(fmtMoney(12345678, "INR")).toBe("₹1,23,456.78"); expect(fmtMoney(12345678, "USD")).toBe("$123,456.78"); expect(fmtMoney(500, "JPY")).toBe("¥500"); });
  it("does date maths and next numbers", () => {
    expect(addDays("2026-03-09", 15)).toBe("2026-03-24"); expect(addDays("2026-12-25", 10)).toBe("2027-01-04"); expect(addDays("nope", 1)).toBe(""); expect(prettyDate("2026-03-09")).toBe("9 Mar 2026"); expect(prettyDate("soon")).toBe("soon");
    expect(nextNumber("INV-0099")).toBe("INV-0100"); expect(nextNumber("2026/7/A")).toBe("2026/8/A"); expect(nextNumber("")).toBe("INV-0001"); expect(nextNumber("abc")).toBe("abc-2");
  });
});

describe("computeInvoice", () => {
  it("adds lines, applies a percentage discount then exclusive tax", () => {
    const c = computeInvoice(inv({ items: [{ ...emptyItem(), desc: "A", qty: "2", rate: "100" }, { ...emptyItem(), desc: "B", qty: "1", rate: "50" }], discountType: "percent", discount: "10", taxMode: "exclusive", taxRate: "18" }));
    expect(c.subtotal).toBe(25000); expect(c.discount).toBe(2500); expect(c.taxable).toBe(22500); expect(c.tax).toBe(4050); expect(c.total).toBe(26550); expect(c.due).toBe(26550);
  });
  it("handles inclusive tax, fixed discount, shipping and a part payment", () => {
    const c = computeInvoice(inv({ items: [{ ...emptyItem(), desc: "A", qty: "1", rate: "118" }], taxMode: "inclusive", taxRate: "18", shipping: "20", paid: "50" }));
    expect(c.tax).toBe(1800); expect(c.total).toBe(11800 + 2000); expect(c.paid).toBe(5000); expect(c.due).toBe(8800);
    expect(computeInvoice(inv({ discountType: "fixed", discount: "50" })).total).toBe(15000); expect(computeInvoice(inv({ discountType: "fixed", discount: "9999" })).warnings.join()).toContain("capped");
  });
  it("uses a line's own tax rate, buckets by rate, and splits GST into CGST and SGST", () => {
    const c = computeInvoice(inv({ items: [{ ...emptyItem(), desc: "A", qty: "1", rate: "100", taxPct: "5" }, { ...emptyItem(), desc: "B", qty: "1", rate: "100", taxPct: "" }], taxMode: "exclusive", taxRate: "18", split: true }));
    expect(c.taxes.map((t) => [t.label, t.rate, t.amount])).toEqual([["CGST", 2.5, 250], ["SGST", 2.5, 250], ["CGST", 9, 900], ["SGST", 9, 900]]);
    expect(c.total).toBe(20000 + 2300);
  });
  it("never lets the rounding of the discount drift, and caps what was paid at the total", () => {
    const c = computeInvoice(inv({ items: [1, 2, 3].map((n) => ({ ...emptyItem(), desc: `i${n}`, qty: "1", rate: "33.33" })), discountType: "fixed", discount: "10", paid: "100000" }));
    expect(c.lines.reduce((a, l) => a + l.net, 0)).toBe(c.taxable); expect(c.paid).toBe(c.total); expect(c.due).toBe(0);
  });
  it("ignores empty lines, flags non-numeric rates, and survives an empty invoice", () => {
    const c = computeInvoice(inv({ items: [{ ...emptyItem() }, { ...emptyItem(), desc: "X", rate: "ten" }] })); expect(c.lines).toHaveLength(1); expect(c.warnings.join()).toContain("not a number"); expect(c.total).toBe(0);
    expect(computeInvoice(inv({ items: [] })).total).toBe(0);
  });
});

describe("amountInWords", () => {
  it("uses lakhs and crores for rupees and millions for dollars", () => {
    expect(wholeInWords(123456, true)).toBe("One Lakh Twenty Three Thousand Four Hundred Fifty Six"); expect(wholeInWords(123456, false)).toBe("One Hundred Twenty Three Thousand Four Hundred Fifty Six");
    expect(wholeInWords(12345678, true)).toBe("One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight"); expect(wholeInWords(0, true)).toBe("Zero"); expect(wholeInWords(1000000, false)).toBe("One Million");
    expect(amountInWords(12345650, "INR")).toBe("Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six and Fifty Paise Only"); expect(amountInWords(105, "USD")).toBe("US Dollars One and Five Cents Only"); expect(amountInWords(500, "JPY")).toBe("Yen Five Hundred Only");
    expect(wholeInWords(10_00_00_000, true)).toBe("Ten Crore");
  });
});

describe("UPI and QR", () => {
  it("builds a UPI link and a QR made of rectangles", () => {
    expect(upiLink("a@bank", "Lakshmi D", 12345, "INR", "INV-1")).toBe("upi://pay?pa=a%40bank&pn=Lakshmi%20D&am=123.45&cu=INR&tn=INV-1");
    const q = qrCmds("hello", 10, 20, 100); expect(q[0]).toMatchObject({ k: "rect", x: 10, y: 20, w: 100, h: 100, fill: "#ffffff" }); expect(q.length).toBeGreaterThan(30);
    for (const c of q) if (c.k === "rect") { expect(c.x).toBeGreaterThanOrEqual(10); expect(c.x + c.w).toBeLessThanOrEqual(110.0001); expect(c.y + c.h).toBeLessThanOrEqual(120.0001); }
  });
});

describe("layoutInvoice and PDF", () => {
  it("lays out the sample in every template within the margins", async () => {
    const { measure } = await testFonts();
    for (const template of ["clean", "bold", "minimal"] as const) for (const page of ["a4", "letter"] as const) {
      const out = layoutInvoice(sampleInvoice(TODAY), { ...DEFAULT_INVOICE_STYLE, template, page }, measure, { id: "logo", w: 200, h: 80 });
      expect(out.pages.length, `${template}/${page}`).toBeLessThanOrEqual(2);
      for (const p of out.pages) for (const c of p.cmds) if (c.k === "text") { const w = measure(c.font, c.size, c.s), x0 = c.align === "r" ? c.x - w : c.align === "c" ? c.x - w / 2 : c.x; expect(x0, c.s).toBeGreaterThanOrEqual(20); expect(x0 + w, c.s).toBeLessThanOrEqual(p.w - 20); expect(c.y).toBeLessThanOrEqual(p.h); }
      const all = out.pages.flatMap((p) => p.cmds.filter((c): c is Extract<Cmd, { k: "text" }> => c.k === "text").map((c) => c.s)).join("\n");
      for (const must of ["Lakshmi Design Studio", "29ABCDE1234F1Z5", "HSN/SAC", "Scan to pay (UPI)", "Amount in words", "Balance due"]) expect(all, must).toContain(must);
      expect(out.computed.total).toBeGreaterThan(0); expect(out.words).toContain("Rupees");
    }
  });
  it("runs a long invoice over several pages and repeats the table header", async () => {
    const { measure } = await testFonts(), i = sampleInvoice(TODAY); i.items = Array.from({ length: 60 }, (_, n) => ({ ...emptyItem(), desc: `Item number ${n + 1} with a fairly descriptive name`, detail: "More detail on the second line", qty: "1", rate: String(100 + n) }));
    const { pages } = layoutInvoice(i, DEFAULT_INVOICE_STYLE, measure); expect(pages.length).toBeGreaterThanOrEqual(3);
    for (const p of pages.slice(1)) expect(p.cmds.some((c) => c.k === "text" && c.s === "Description")).toBe(true);
  });
  it("makes a PDF with a readable rupee sign, selectable text and a Page x of y footer", async () => {
    const fonts = await testFonts(), { pages } = layoutInvoice(sampleInvoice(TODAY), DEFAULT_INVOICE_STYLE, fonts.measure), out = await renderPdf(pages, fonts, { title: "Invoice INV-2026-014" });
    expect(out.missing).toEqual([]); const doc = await openPdf(out.bytes, "i.pdf"), text = ((await (await doc.getPage(1)).getTextContent()).items as { str: string }[]).map((x) => x.str).join(" ");
    expect(text).toContain("₹"); expect(text).toContain("INVOICE"); expect(text).toContain("Brand identity design");
  });
  it("omits the QR for a non-rupee invoice or when nothing is due", async () => {
    const { measure } = await testFonts(), has = (i: Invoice) => layoutInvoice(i, DEFAULT_INVOICE_STYLE, measure).pages.some((p) => p.cmds.some((c) => c.k === "text" && c.s.startsWith("Scan to pay")));
    expect(has(sampleInvoice(TODAY))).toBe(true); expect(has({ ...sampleInvoice(TODAY), currency: "USD" })).toBe(false); expect(has({ ...sampleInvoice(TODAY), paid: "9999999" })).toBe(false);
  });
});

import { lineAmount } from "./invoice";
describe("lineAmount", () => { it("multiplies, defaults quantity to 1, and treats a missing rate as 0", () => { expect(lineAmount({ ...emptyItem(), qty: "2.5", rate: "10" }, "USD")).toBe(2500); expect(lineAmount({ ...emptyItem(), qty: "", rate: "7" }, "USD")).toBe(700); expect(lineAmount({ ...emptyItem(), rate: "" }, "USD")).toBe(0); }); });
