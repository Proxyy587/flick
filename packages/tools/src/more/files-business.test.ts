import { describe, expect, it } from "vitest";
import { zipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { ToolError, type FileInput } from "@gizmobit/core";
import { noopCtx } from "../util";
import { filesBusinessTools, calc, compareBytes, findDuplicates, hexDump, parseSearch, matchSelector, listZip, parseSizeListing, analyzeSizes } from "./files-business";
import { computeTotals, formatMoney, parseDocText, parseItems, addDays } from "./files-business-docs";

const tool = (id: string) => filesBusinessTools.find((t) => t.id === id)!;
const run = (id: string, input: { text?: string; files?: FileInput[] }, opts: Record<string, string | number | boolean> = {}) => {
  const t = tool(id);
  return t.run(input, { ...Object.fromEntries(t.options.map((f) => [f.key, f.default])), ...opts }, noopCtx());
};
const file = (name: string, data: string | Uint8Array): FileInput => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return { name, type: "", size: bytes.length, bytes };
};
const enc = (s: string) => new TextEncoder().encode(s);
const rejects = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(ToolError);

describe("registry shape", () => {
  it("has unique ids, descriptions under 100 chars, 3+ keywords", () => {
    const ids = filesBusinessTools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of filesBusinessTools) { expect(t.description.length).toBeLessThan(100); expect(t.keywords.length).toBeGreaterThanOrEqual(3); }
  });
});

const zip = zipSync({ "a.txt": enc("hello"), "docs/b.md": enc("# hi"), "img/c.png": enc("png") });

describe("archive-browser and zip-extractor", () => {
  it("lists entries", async () => {
    const r = await run("archive-browser", { files: [file("x.zip", zip)] });
    expect(r.text).toContain("docs/b.md");
    expect(r.text).toContain("3 files");
    expect(listZip(zip).map((e) => e.size)).toEqual([5, 4, 3]);
  });
  it("extracts a selection", async () => {
    const r = await run("zip-extractor", { files: [file("x.zip", zip)] }, { pick: "*.md" });
    expect(r.files).toHaveLength(1);
    expect(r.files![0]!.name).toBe("b.md");
    expect(new TextDecoder().decode(r.files![0]!.bytes)).toBe("# hi");
  });
  it("matches selectors", () => { expect(matchSelector("docs/b.md", ["*.md"])).toBe(true); expect(matchSelector("a.txt", ["docs"])).toBe(false); });
  it("fails on non-zip and no match", async () => {
    await rejects(run("archive-browser", { files: [file("x.zip", "not a zip at all")] }));
    await rejects(run("zip-extractor", { files: [file("x.zip", zip)] }, { pick: "nothing-here" }));
  });
});

describe("file-size-analyzer", () => {
  it("groups by type from files and listings", async () => {
    const r = await run("file-size-analyzer", { files: [file("a.txt", "12345"), file("b.txt", "123")] });
    expect(r.text).toContain("Total: 8 B in 2 files");
    expect(parseSizeListing("2048 a/b.jpg\njunk")).toEqual([{ name: "a/b.jpg", size: 2048 }]);
    expect(analyzeSizes([{ name: "x.jpg", size: 100 }], 5)).toContain("jpg");
  });
  it("fails with nothing", async () => { await rejects(run("file-size-analyzer", {})); });
});

describe("duplicate-file-finder", () => {
  it("finds identical content", async () => {
    const g = await findDuplicates([{ name: "a", bytes: enc("same") }, { name: "b", bytes: enc("same") }, { name: "c", bytes: enc("diff") }]);
    expect(g).toHaveLength(1);
    expect(g[0]!.names).toEqual(["a", "b"]);
    const r = await run("duplicate-file-finder", { files: [file("a", "x"), file("b", "x")] });
    expect(r.meta!.groups).toBe(1);
  });
  it("fails with one file", async () => { await rejects(run("duplicate-file-finder", { files: [file("a", "x")] })); });
});

describe("file-compare", () => {
  it("finds first differing offset", async () => {
    expect(compareBytes(enc("abcd"), enc("abXd"))).toMatchObject({ identical: false, offset: 2 });
    expect(compareBytes(enc("ab"), enc("abc"))).toMatchObject({ identical: false, offset: 2, sameLength: false });
    expect((await run("file-compare", { files: [file("a", "same"), file("b", "same")] })).text).toContain("Identical");
    expect((await run("file-compare", { files: [file("a", "abcd"), file("b", "abXd")] })).text).toContain("offset 2");
  });
  it("needs two files", async () => { await rejects(run("file-compare", { files: [file("a", "x")] })); });
});

describe("folder-overview", () => {
  it("counts by detected type", async () => {
    const r = await run("folder-overview", { files: [file("a.json", '{"a":1}'), file("b.json", '{"b":2}'), file("c.pdf", "%PDF-1.7 x")] });
    expect(r.text).toContain("3 files");
    expect(r.text).toContain("json");
  });
  it("fails empty", async () => { await rejects(run("folder-overview", {})); });
});

describe("hex-viewer", () => {
  it("dumps hex and ascii", () => {
    expect(hexDump(enc("Hello, World!!!!"), 0, 16, 16)).toBe("00000000  48 65 6c 6c 6f 2c 20 57 6f 72 6c 64 21 21 21 21  |Hello, World!!!!|");
  });
  it("searches text and hex, pages", async () => {
    const r = await run("hex-viewer", { text: "abcabc" }, { search: "bc" });
    expect(r.text).toContain("offsets: 1 (0x1), 4 (0x4)");
    expect((await run("hex-viewer", { text: "abcabc" }, { search: "hex: 62 63" })).text).toContain("1 (0x1)");
    expect((await run("hex-viewer", { text: "abcdef" }, { offset: 2, length: 2 })).text).toContain("00000002  63 64");
  });
  it("rejects bad hex and bad offset", async () => {
    expect(() => parseSearch("hex: 6")).toThrow(ToolError);
    await rejects(run("hex-viewer", { text: "abc" }, { offset: 99 }));
  });
});

describe("document maths", () => {
  it("parses fields and items", () => {
    const p = parseDocText("Bill To: Acme\n# c\nWork | 2 | 10.50\nFee | 5");
    expect(p.fields.billto).toBe("Acme");
    const it = parseItems(p.rows, "priced");
    expect(it.map((i) => i.lineCents)).toEqual([2100, 500]);
  });
  it("computes totals in cents", () => {
    const items = parseItems([["A", "3", "19.99"]], "priced");
    expect(computeTotals(items, "10%", 20)).toEqual({ subtotal: 5997, discount: 600, tax: 1079, total: 6476 });
    expect(computeTotals(items, "5.00", 0).total).toBe(5497);
    expect(() => computeTotals(items, "abc", 0)).toThrow(ToolError);
  });
  it("formats money and dates", () => { expect(formatMoney(123456789, "$")).toBe("$1,234,567.89"); expect(addDays("2026-01-15", 30)).toBe("2026-02-14"); });
  it("rejects bad item rows", () => { expect(() => parseItems([["Hdr", "q", "p"], ["X", "1", "abc"]], "priced")).toThrow(ToolError); });
});

describe("document PDFs", () => {
  const docIds = ["invoice-generator", "receipt-generator", "quote-generator", "simple-bill-generator", "expense-report-generator", "packing-slip-generator", "timesheet-to-invoice", "purchase-order-generator", "proforma-invoice-generator", "credit-note-generator"];
  it.each(docIds)("%s makes a valid PDF from its default example", async (id) => {
    const r = await run(id, {});
    const pdf = await PDFDocument.load(r.files![0]!.bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(r.files![0]!.name.endsWith(".pdf")).toBe(true);
  });
  it("invoice summary has the right total", async () => {
    const r = await run("invoice-generator", { text: "Work | 2 | 100\n" }, { taxRate: 10 });
    expect(r.text).toContain("$220.00");
  });
  it("paginates long lists and survives odd characters", async () => {
    const rows = Array.from({ length: 80 }, (_, i) => `Item ${i} ₹ 日本 | 1 | 1.00`).join("\n");
    const r = await run("invoice-generator", { text: rows });
    expect((await PDFDocument.load(r.files![0]!.bytes)).getPageCount()).toBeGreaterThan(1);
  });
  it("quote gets a valid-until date", async () => {
    const r = await run("quote-generator", { text: "date: 2026-01-01\nA | 1 | 5" }, { validDays: 10 });
    expect(r.files).toHaveLength(1);
  });
  it("fails with no items", async () => { await rejects(run("invoice-generator", { text: "number: 1" })); });
});

describe("calculators", () => {
  it("profit margin", () => { const r = calc.profitMargin(60, 100); expect(r.margin).toBe(40); expect(r.markup).toBeCloseTo(66.67, 1); });
  it("markup", () => { expect(calc.markup(40, 50).price).toBe(60); });
  it("break-even", () => { expect(calc.breakEven(5000, 25, 10).units).toBe(334); });
  it("revenue", async () => {
    expect(calc.revenue(100, 10, 3).list.map((x) => Math.round(x))).toEqual([100, 110, 121]);
    expect((await run("revenue-calculator", {}, { months: 3 })).text).toContain("Month  3");
  });
  it("commission", () => { expect(calc.commission(10000, 5, 1000, 8000, 10)).toMatchObject({ basic: 500, bonus: 200, total: 1700 }); });
  it("salary both ways", () => {
    expect(calc.salary(25, "hourly", 40, 52).annual).toBe(52000);
    expect(calc.salary(52000, "annual", 40, 52).hourly).toBe(25);
  });
  it("roi", () => { const r = calc.roi(10000, 13310, 3); expect(r.roi).toBeCloseTo(33.1, 5); expect(r.annual).toBeCloseTo(10, 5); });
  it("ratios", async () => {
    expect((await run("roas-calculator", {}, { spend: 100, revenue: 450 })).text).toContain("4.50x");
    expect((await run("ctr-calculator", {}, { clicks: 50, impressions: 1000 })).text).toContain("5%");
    expect((await run("cpm-calculator", {}, { spend: 10, impressions: 2000 })).text).toContain("5.00");
    expect((await run("cpc-calculator", {}, { spend: 10, clicks: 4 })).text).toContain("2.50");
    expect((await run("conversion-rate-calculator", {}, { visitors: 200, conversions: 5 })).text).toContain("2.5%");
  });
  it("freelance rate", () => { const r = calc.freelance(60000, 0, 40, 4, 0, 50, 0); expect(r.rate).toBeCloseTo(60000 / (40 * 48 * 0.5), 5); });
  it("fail paths", async () => {
    await rejects(run("break-even-calculator", {}, { price: 5, variable: 10 }));
    await rejects(run("cpc-calculator", {}, { clicks: 0 }));
    await rejects(run("profit-margin-calculator", {}, { revenue: 0 }));
    await rejects(run("roi-calculator", {}, { invested: 0 }));
    await rejects(run("freelance-rate-calculator", {}, { billable: 0 }));
    await rejects(run("hourly-annual-salary", {}, { hours: 0 }));
    await rejects(run("commission-calculator", {}, { sales: -1 }));
    await rejects(run("markup-calculator", {}, { cost: -1 }));
    await rejects(run("revenue-calculator", {}, { months: 0 }));
    await rejects(run("ctr-calculator", {}, { impressions: 0 }));
    await rejects(run("cpm-calculator", {}, { impressions: 0 }));
    await rejects(run("roas-calculator", {}, { spend: 0 }));
    await rejects(run("conversion-rate-calculator", {}, { visitors: 0 }));
  });
});
