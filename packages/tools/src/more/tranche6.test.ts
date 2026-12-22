import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PDFDocument } from "pdf-lib";
import { noopCtx } from "../util";
import { openPdf } from "../pdfjs";
import { setFontLoader } from "../docs/forms";
import { buildCsp, camelAttr, daysBetween, experienceBody, lateInterest, normSource, offerBody, orderParts, partName, sentences, splitPlan, summarize, svgToJsx, tenure, tidyEnv } from "./tranche6-lib";
import { businessCard, cspBuilder, envTidy, experienceLetter, joinFile, lateInterestTool, offerLetter, splitFile, summarizer, svgJsx } from "./tranche6";

const dir = fileURLToPath(new URL("../../../../apps/web/public/fonts/noto/", import.meta.url));
beforeAll(() => setFontLoader(async (f) => new Uint8Array(readFileSync(dir + f))));
const run = (t: { run: unknown }, input: object, o: object = {}) => (t.run as (i: object, o: object, c: unknown) => Promise<any>)(input, o, noopCtx());
const fileOf = (name: string, bytes: Uint8Array) => ({ name, type: "application/octet-stream", size: bytes.length, bytes });
async function pdfText(bytes: Uint8Array): Promise<string> { const d = await openPdf(bytes, "x.pdf"); let t = ""; for (let i = 1; i <= d.numPages; i++) t += ((await (await d.getPage(i)).getTextContent()).items as { str?: string }[]).map((x) => x.str ?? "").join(" ") + "\n"; return t; }

describe("split and join", () => {
  it("plan covers every byte exactly once", () => { const p = splitPlan(10, 4); expect(p).toEqual([{ start: 0, end: 4 }, { start: 4, end: 8 }, { start: 8, end: 10 }]); expect(() => splitPlan(0, 4)).toThrow(/empty/); expect(() => splitPlan(5000, 1)).toThrow(/at most 999/); });
  it("names are zero padded", () => { expect(partName("a.zip", 3, 12)).toBe("a.zip.003"); expect(partName("a", 1, 1200)).toBe("a.0001"); });
  it("round trip through the tools, parts given out of order", async () => {
    const data = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) % 256), r = await run(splitFile, { files: [fileOf("big.bin", data)] }, { size: 0.3, unit: "kb" });
    expect(r.files.map((f: any) => f.name)).toEqual(["big.bin.001", "big.bin.002", "big.bin.003", "big.bin.004"]);
    const j = await run(joinFile, { files: [...r.files].reverse().map((f: any) => fileOf(f.name, f.bytes)) });
    expect(j.files[0].name).toBe("big.bin"); expect([...j.files[0].bytes]).toEqual([...data]);
  });
  it("small file is not split; missing, duplicate, foreign and mixed parts are explained", async () => {
    expect((await run(splitFile, { files: [fileOf("a.txt", new Uint8Array(10))] }, { size: 1, unit: "mb" })).text).toMatch(/Nothing to split/);
    expect(() => orderParts(["a.001", "a.003"])).toThrow(/Part 2 is missing/); expect(() => orderParts(["a.001", "a.001"])).toThrow(/added twice/); expect(() => orderParts(["a.001", "b.002"])).toThrow(/different files/); expect(() => orderParts(["a.001", "readme.txt"])).toThrow(/not parts/); expect(() => orderParts(["a.002", "a.003"])).toThrow(/Part 1 is missing/);
  });
});

describe(".env", () => {
  const src = "# db\nDB_URL=postgres://u:p@h/db\nAPI_KEY=sk_live_123456789\nDB_URL=postgres://u:p@h/db2\nGREETING=hello world\nEMPTY=\nexport ZED=1\n1BAD=x\njunk";
  it("sorts, keeps the last duplicate, reports everything", () => {
    const r = tidyEnv(src, { sort: true, dedupe: true, mode: "keep" });
    expect(r.text.split("\n").filter((l) => l.startsWith("DB_URL"))).toEqual(["DB_URL=postgres://u:p@h/db2"]); expect(r.text.indexOf("API_KEY")).toBeLessThan(r.text.indexOf("DB_URL")); expect(r.duplicates).toEqual(["DB_URL"]); expect(r.empty).toEqual(["EMPTY"]);
    expect(r.problems.join("|")).toMatch(/GREETING.*spaces/); expect(r.problems.join("|")).toMatch(/"1BAD" is not a usual/); expect(r.problems.join("|")).toMatch(/Line 9 has no "="/);
  });
  it("comments stay with their variable", () => { expect(tidyEnv("# db\nB=1\nA=2", { sort: true, dedupe: true, mode: "keep" }).text).toBe("A=2\n# db\nB=1\n"); });
  it("example removes values; mask hides them", () => {
    expect(tidyEnv("A=secretvalue\nB=1", { sort: false, dedupe: true, mode: "example" }).text).toBe("A=\nB=\n"); expect(tidyEnv("A=secretvalue\nB=1", { sort: false, dedupe: true, mode: "mask" }).text).toBe("A=se••••••\nB=••••••\n");
  });
  it("unclosed quote and ' #' in an unquoted value are flagged", () => { expect(tidyEnv('A="oops', { sort: false, dedupe: true, mode: "keep" }).problems.join()).toMatch(/never closed/); expect(tidyEnv("A=x #note", { sort: false, dedupe: true, mode: "keep" }).problems.join()).toMatch(/Quote the value/); });
  it("tool appends notes as comments", async () => { const r = await run(envTidy, { text: "A=1\nA=2" }, { mode: "keep", sort: true, dedupe: true }); expect(r.text).toContain("# Repeated: A"); });
});

describe("SVG to JSX", () => {
  const svg = '<?xml version="1.0"?><!-- x --><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24" class="icon" style="fill:none;stroke-linecap:round;opacity:.5;-webkit-x:1"><path stroke-width="2" fill-rule="evenodd" d="M5 12h14"/><use xlink:href="#a" data-x="1"/><text font-family="a&quot;b">Hi &amp; bye</text><style>.a{fill:red}</style></svg>';
  it("renames attributes, converts style, spreads props", () => {
    const j = svgToJsx(svg, { name: "Minus", typescript: true, rootProps: true, size1em: false });
    expect(j).toContain('import * as React from "react";'); expect(j).toContain("const Minus = (props: React.SVGProps<SVGSVGElement>) => ("); expect(j).toContain('viewBox="0 0 24 24"'); expect(j).toContain('className="icon"'); expect(j).toContain('xmlnsXlink="http://www.w3.org/1999/xlink"');
    expect(j).toContain('style={{ fill: "none", strokeLinecap: "round", opacity: .5, WebkitX: 1 }}'.replace("opacity: .5", 'opacity: ".5"')); expect(j).toContain('strokeWidth="2"'); expect(j).toContain('fillRule="evenodd"'); expect(j).toContain('xlinkHref="#a"'); expect(j).toContain('data-x="1"'); expect(j).toContain("{...props}");
    expect(j).toContain('fontFamily={"a\\"b"}'); expect(j).toContain("Hi & bye".replace("&", "&amp;")); expect(j).toContain("{`.a{fill:red}`}"); expect(j).not.toContain("<?xml"); expect(j).not.toContain("<!--"); expect(j).toContain("export default Minus;");
  });
  it("javascript flavour, 1em size, name cleanup", () => {
    const j = svgToJsx('<svg width="10" height="10"><g/></svg>', { name: "arrow-left icon", typescript: false, rootProps: false, size1em: true });
    expect(j).toContain("const ArrowLeftIcon = () => ("); expect(j).toContain('width="1em"'); expect(j).not.toContain("{...props}"); expect(j).not.toContain("import");
  });
  it("refuses non-SVG", () => { expect(() => svgToJsx("<div/>", { name: "A", typescript: false, rootProps: false, size1em: false })).toThrow(/does not look like an SVG/); });
  it("camelAttr", () => { expect(camelAttr("stroke-linejoin")).toBe("strokeLinejoin"); expect(camelAttr("aria-label")).toBe("aria-label"); expect(camelAttr("class")).toBe("className"); });
  it("tool", async () => { expect((await run(svgJsx, { text: '<svg><path d="M0 0"/></svg>' }, { name: "X", typescript: false, rootProps: true, size1em: false })).text).toContain("const X = (props) => ("); });
});

describe("CSP", () => {
  it("quotes keywords, warns about weakening settings", () => {
    expect(normSource("self")).toBe("'self'"); expect(normSource("'none'")).toBe("'none'"); expect(normSource("nonce-abc")).toBe("'nonce-abc'"); expect(normSource("https://x.com")).toBe("https://x.com");
    const r = buildCsp({ "default-src": "self", "script-src": "self unsafe-inline http://a.com", "frame-ancestors": "none" }, true);
    expect(r.header).toBe("default-src 'self'; script-src 'self' 'unsafe-inline' http://a.com; frame-ancestors 'none'; upgrade-insecure-requests");
    expect(r.warnings.join("|")).toMatch(/unsafe-inline/); expect(r.warnings.join("|")).toMatch(/plain http/); expect(r.warnings.join("|")).toMatch(/base-uri/); expect(r.metaNote).toMatch(/ignores frame-ancestors/); expect(r.meta).toMatch(/^<meta http-equiv="Content-Security-Policy" content="default-src/);
  });
  it("'none' mixed with others is flagged; empty is refused", () => { expect(buildCsp({ "default-src": "none self" }, false).warnings.join()).toMatch(/cannot be combined/); expect(() => buildCsp({}, false)).toThrow(/at least one directive/); });
  it("strict preset has no warnings", async () => { const r = await run(cspBuilder, {}, { preset: "strict", upgrade: true }); expect(r.text).toContain("No warnings."); expect(r.text).toContain("object-src 'none'"); });
});

describe("late payment interest", () => {
  it("days and simple interest", () => {
    expect(daysBetween("2026-01-31", "2026-04-30")).toBe(89);
    const r = lateInterest({ principal: 100000, due: "2026-01-31", asOf: "2026-04-30", ratePct: 18, per: "year", grace: 0, flatFee: 0, yearDays: 365, compound: false });
    expect(r.days).toBe(89); expect(r.interest).toBe(4389.04); expect(r.total).toBe(104389.04);
  });
  it("grace period, flat fee only when charged, monthly rate, compounding", () => {
    expect(lateInterest({ principal: 1000, due: "2026-01-01", asOf: "2026-01-11", ratePct: 12, per: "year", grace: 15, flatFee: 50, yearDays: 365, compound: false })).toMatchObject({ days: 10, chargeable: 0, interest: 0, fee: 0, total: 1000 });
    expect(lateInterest({ principal: 1000, due: "2026-01-01", asOf: "2026-01-31", ratePct: 2, per: "month", grace: 0, flatFee: 0, yearDays: 365, compound: false }).interest).toBe(20);
    expect(lateInterest({ principal: 1000, due: "2026-01-01", asOf: "2026-03-02", ratePct: 12, per: "year", grace: 0, flatFee: 0, yearDays: 365, compound: true }).interest).toBe(20.1);
  });
  it("not yet due, and bad input", async () => {
    expect((await run(lateInterestTool, {}, { amount: 100, due: "2030-01-01", asOf: "2026-01-01", rate: 10, per: "year", grace: 0, flat: 0, method: "simple", currency: "INR", days: "365" })).text).toMatch(/Not overdue yet/);
    await expect(run(lateInterestTool, {}, { amount: 100, due: "tomorrow" })).rejects.toThrow(/due date must look like/); expect(() => lateInterest({ principal: 0, due: "2026-01-01", asOf: "2026-02-01", ratePct: 1, per: "year", grace: 0, flatFee: 0, yearDays: 365, compound: false })).toThrow(/above zero/);
  });
  it("tool prints totals in the currency", async () => { const r = await run(lateInterestTool, {}, { amount: 100000, due: "2026-01-31", asOf: "2026-04-30", rate: 18, per: "year", grace: 0, flat: 500, method: "simple", currency: "INR", days: "365" }); expect(r.text).toContain("₹4,389.04"); expect(r.text).toContain("₹1,04,889.04"); });
});

describe("summary", () => {
  const text = "Solar power is growing faster than any other source of electricity. Prices for solar panels have fallen by about ninety percent over the last decade. Because of this, many countries now build solar farms instead of new coal plants. Dr. Smith had lunch. Batteries are also getting cheaper, which helps store solar energy for the evening. Solar power could supply a third of the world's electricity by 2040.";
  it("splits sentences without breaking on Dr. or U.S.-style abbreviations", () => { const s = sentences(text); expect(s).toHaveLength(6); expect(s[3]).toBe("Dr. Smith had lunch."); });
  it("keeps original order, prefers on-topic sentences, lists keywords", () => {
    const r = summarize(text, 2); expect(r.picked).toHaveLength(2); expect(text.indexOf(r.picked[0]!)).toBeLessThan(text.indexOf(r.picked[1]!)); expect(r.picked.join(" ")).not.toContain("Dr. Smith"); expect(r.keywords).toContain("solar");
  });
  it("short text is refused; count is capped below the total", () => { expect(() => summarize("One. Two.", 1)).toThrow(/at least three sentences/); expect(summarize(text, 99).picked.length).toBe(5); });
  it("tool formats bullets", async () => { const r = await run(summarizer, { text }, { sentences: 2, format: "bullets" }); expect(r.text.split("\n")[0]).toMatch(/^• /); expect(r.meta).toEqual({ kept: 2, of: 6 }); });
});

describe("letters", () => {
  const offer = { company: "Acme Pvt Ltd", address: "Mumbai", candidate: "Asha Verma", position: "Senior Designer", department: "Design", startDate: "2027-01-04", ctc: 1200000, probationMonths: 3, noticeDays: 60, reportsTo: "R. Kumar", location: "Mumbai", date: "2026-12-21", signer: "R. Kumar", signerTitle: "HR", currency: "INR", validDays: 7 };
  it("offer text has pay in numbers and words, probation and notice", () => {
    const b = offerBody(offer).paras.join("\n"); expect(b).toContain("₹12,00,000.00"); expect(b).toContain("Twelve Lakh"); expect(b).toContain("4 Jan 2027"); expect(b).toContain("probation for 3 months"); expect(b).toContain("60 days' written notice"); expect(offerBody({ ...offer, probationMonths: 0 }).paras.join()).not.toContain("probation");
  });
  it("tenure is exact", () => { expect(tenure("2022-03-01", "2026-11-30")).toEqual({ years: 4, months: 8, days: 29 }); expect(tenure("2024-01-31", "2024-03-01")).toMatchObject({ years: 0, months: 1 }); expect(() => tenure("2026-02-01", "2026-01-01")).toThrow(/before the joining/); });
  it("experience text follows the pronoun", () => {
    const e = { company: "Acme", address: "", employee: "Asha", designation: "Designer", department: "", from: "2022-03-01", to: "2026-11-30", conduct: "", signer: "R", signerTitle: "", date: "2026-12-21", pronoun: "she" as const };
    expect(experienceBody(e).paras.join("\n")).toContain("4 years and 9 months"); expect(experienceBody(e).paras.join("\n")).toContain("During this time she was found"); expect(experienceBody({ ...e, pronoun: "they" }).paras.join("\n")).toContain("they were found"); expect(experienceBody({ ...e, conduct: "Great." }).paras[2]).toBe("Great.");
  });
  it("offer PDF: one page with the words on it", async () => {
    const r = await run(offerLetter, {}, { candidate: "Asha Verma", position: "Senior Designer", startDate: "2027-01-04", ctc: 1200000, company: "Acme Pvt Ltd", address: "5 Business Park", signer: "R. Kumar", signerTitle: "HR", date: "2026-12-21", currency: "INR", probation: 3, notice: 60, valid: 7, department: "", reportsTo: "", location: "" });
    expect((await PDFDocument.load(r.files[0].bytes)).getPageCount()).toBe(1); const t = await pdfText(r.files[0].bytes); expect(t).toContain("Dear Asha Verma,"); expect(t).toContain("Offer of employment: Senior Designer"); expect(t).toContain("Acceptance"); expect(r.files[0].name).toBe("offer-letter-asha-verma.pdf");
    await expect(run(offerLetter, {}, { candidate: "", position: "x" })).rejects.toThrow(/candidate/); await expect(run(offerLetter, {}, { candidate: "a", position: "b", company: "c", signer: "d", startDate: "soon" })).rejects.toThrow(/joining date must look like/);
  });
  it("experience PDF", async () => {
    const r = await run(experienceLetter, {}, { employee: "Asha Verma", designation: "Designer", from: "2022-03-01", to: "2026-11-30", company: "Acme", address: "", department: "", pronoun: "she", conduct: "", date: "2026-12-21", signer: "R. Kumar", signerTitle: "HR" });
    const t = await pdfText(r.files[0].bytes); expect(t).toContain("Experience certificate"); expect(t).toContain("4 years and 9 months"); expect(t).not.toContain("Acceptance");
  });
});

describe("business card", () => {
  const o = { name: "Asha Verma", title: "Designer", company: "Acme", phone: "+91 98765 43210", email: "a@acme.example", website: "acme.example", address: "", accent: "#2f54ff", qr: true, layout: "sheet" };
  it("A4 sheet holds ten cards and the text on every one", async () => {
    const r = await run(businessCard, {}, o), d = await PDFDocument.load(r.files[0].bytes); expect(Math.round(d.getPage(0).getWidth())).toBe(595);
    const t = await pdfText(r.files[0].bytes); expect(t.match(/Asha Verma/g)).toHaveLength(10); expect(t.match(/acme\.example/g)!.length).toBeGreaterThanOrEqual(10);
  });
  it("single card is 89 × 51 mm", async () => { const r = await run(businessCard, {}, { ...o, layout: "single", qr: false }), pg = (await PDFDocument.load(r.files[0].bytes)).getPage(0); expect(Math.round((pg.getWidth() / 72) * 25.4)).toBe(89); expect(Math.round((pg.getHeight() / 72) * 25.4)).toBe(51); });
  it("refuses a missing name and a bad colour", async () => { await expect(run(businessCard, {}, { ...o, name: "" })).rejects.toThrow(/name/); await expect(run(businessCard, {}, { ...o, accent: "blue" })).rejects.toThrow(/accent colour/); });
});
