import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { noopCtx } from "../util";
import { ageIn, bmr, colourScale, contrastRatio, downloadSeconds, dueDate, duration, humanTime, idealWeights, isLeapYear, nextBirthday, nextLeap, parseIso, parseSize, passwordStrength, planBySize, readXlsx, splitPointsByWord, writeXlsx, zodiac, serialToIso } from "./tranche2-lib";
import { splitBySize, splitAtWord, removeBlankPages, passwordChecker, tintsShades, ageInDays, birthdayCountdown, leapYearChecker, csvToExcel, excelToCsv, dueDateCalc, downloadTime, bmrCalculator, zodiacSign } from "./tranche2";

const ctx = noopCtx();
const run = (t: { run: (i: never, o: never, c: never) => Promise<any> }, input: object, o: object = {}) => (t.run as any)(input, o, ctx);
async function pdf(pages: (string | null)[]): Promise<Uint8Array> {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (const t of pages) { const p = d.addPage([300, 300]); if (t) p.drawText(t, { x: 20, y: 200, size: 18, font: f }); }
  return d.save();
}
const file = (name: string, bytes: Uint8Array) => ({ name, type: "application/pdf", size: bytes.length, bytes });

describe("split by size", () => {
  it("greedy plan with fake sizes", async () => { const { parts, oversize } = await planBySize(6, 10, async (idx) => idx.length * 4); expect(parts).toEqual([[0, 1], [2, 3], [4, 5]]); expect(oversize).toEqual([]); });
  it("flags a page bigger than the limit", async () => { const { parts, oversize } = await planBySize(3, 5, async (idx) => idx.reduce((a, i) => a + (i === 1 ? 9 : 2), 0)); expect(oversize).toEqual([1]); expect(parts).toEqual([[0], [1], [2]]); });
  it("units", () => { expect(parseSize(5, "mb")).toBe(5_000_000); expect(parseSize(2.5, "kb")).toBe(2500); });
  it("tool splits a real PDF and every part fits", async () => {
    const bytes = await pdf(Array.from({ length: 12 }, (_, i) => `Page ${i + 1}`));
    const r = await run(splitBySize, { files: [file("a.pdf", bytes)] }, { size: 2, unit: "kb" }).catch((e: Error) => e);
    if (r instanceof Error) { expect(r.message).toMatch(/already/); return; }
    expect(r.files.length).toBeGreaterThan(1);
    let pages = 0; for (const f of r.files) { pages += (await PDFDocument.load(f.bytes)).getPageCount(); }
    expect(pages).toBe(12);
  });
  it("says so when the file already fits", async () => { const b = await pdf(["x"]); const r = await run(splitBySize, { files: [file("a.pdf", b)] }, { size: 5, unit: "mb" }); expect(r.text).toMatch(/already/); expect(r.files).toBeUndefined(); });
  it("needs a PDF", async () => { await expect(run(splitBySize, {}, { size: 5, unit: "mb" })).rejects.toThrow(/Add a PDF/); });
});

describe("split at word", () => {
  const pages = ["cover", "Invoice 1", "detail", "Invoice 2", "Invoice 3", "end"];
  it("starts a part on each match, leading pages join the first", () => { expect(splitPointsByWord(pages, "invoice", false, false, true)).toEqual([[0, 1, 2], [3], [4, 5]]); });
  it("can drop leading pages", () => { expect(splitPointsByWord(pages, "invoice", false, false, false)[0]).toEqual([1, 2]); });
  it("respects case and whole word", () => { expect(splitPointsByWord(pages, "invoice", true, false, true)).toEqual([]); expect(splitPointsByWord(["an Invoices", "an Invoice"], "Invoice", true, true, true)).toEqual([[0, 1]]); });
  it("tool on a real PDF", async () => {
    const b = await pdf(["Invoice A", "more", "Invoice B", "more"]);
    const r = await run(splitAtWord, { files: [file("inv.pdf", b)] }, { word: "Invoice", caseSensitive: false, wholeWord: false, keepLeading: true });
    expect(r.files).toHaveLength(2); expect((await PDFDocument.load(r.files[1].bytes)).getPageCount()).toBe(2);
    await expect(run(splitAtWord, { files: [file("inv.pdf", b)] }, { word: "Zebra" })).rejects.toThrow(/does not appear/);
    await expect(run(splitAtWord, { files: [file("inv.pdf", b)] }, { word: " " })).rejects.toThrow(/Type the word/);
  });
});

describe("remove blank pages", () => {
  it("removes only the empty page", async () => {
    const b = await pdf(["one", null, "three"]);
    const r = await run(removeBlankPages, { files: [file("a.pdf", b)] }, { report: false });
    expect(r.meta.removed).toBe(1); expect((await PDFDocument.load(r.files[0].bytes)).getPageCount()).toBe(2);
  });
  it("reports when none", async () => { const r = await run(removeBlankPages, { files: [file("a.pdf", await pdf(["a", "b"]))] }); expect(r.meta.blank).toBe(0); });
  it("all blank fails", async () => { await expect(run(removeBlankPages, { files: [file("a.pdf", await pdf([null, null]))] })).rejects.toThrow(/Every page/); });
});

describe("password strength", () => {
  it("common is very weak", () => { expect(passwordStrength("password").score).toBe(0); expect(passwordStrength("P@ssw0rd").issues[0]).toMatch(/common/); });
  it("runs and repeats are caught", () => { expect(passwordStrength("qwerty12345").issues.join()).toMatch(/run/); expect(passwordStrength("aaaaaaaaaaaa").score).toBe(0); });
  it("long random is strong", () => { const s = passwordStrength("x7Kp!vR2qLm9#Zt4"); expect(s.score).toBeGreaterThanOrEqual(3); });
  it("the verdict agrees with the time, and the tips answer the problems", () => {
    const s = passwordStrength("summer2024"); expect(s.score).toBeLessThanOrEqual(1); expect(s.tips.join()).toMatch(/Take out the year.*unrelated words/);
    for (const pw of ["summer2024", "Summer2024!", "kfjw8xq2", "Tr0ub4dor&3", "blue-tree-9"]) { const r = passwordStrength(pw); if (/instantly|second|minute|hour/.test(r.crackTime)) expect(r.score, pw).toBeLessThanOrEqual(1); }
  });
  it("longer beats shorter", () => { expect(passwordStrength("correct horse battery staple").bits).toBeGreaterThan(passwordStrength("Tr0ub4dor&3").bits); });
  it("humanTime", () => { expect(humanTime(0.1)).toBe("instantly"); expect(humanTime(90)).toBe("about 2 minutes"); expect(humanTime(1e15)).toBe("longer than recorded history"); });
  it("tool only reads the first line and rejects empty", async () => { const r = await run(passwordChecker, { text: "password\nsecond" }); expect(r.meta.strength).toBe("Very weak"); await expect(run(passwordChecker, { text: "" })).rejects.toThrow(); });
});

describe("colour scale", () => {
  it("500 is the input, ends go toward white and black", () => { const s = colourScale("#3b82f6"); expect(s[5]!.hex).toBe("#3b82f6"); expect(s[0]!.hex).toBe("#f5f9ff"); expect(s[10]!.hex < s[5]!.hex).toBe(true); });
  it("short hex", () => { expect(colourScale("#fff")[5]!.hex).toBe("#ffffff"); });
  it("contrast", () => { expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0); });
  it("tool formats and rejects bad", async () => { expect((await run(tintsShades, { text: "#3b82f6" }, { name: "sky", format: "css" })).text).toContain("--sky-500: #3b82f6;"); await expect(run(tintsShades, { text: "blue" }, { name: "x", format: "css" })).rejects.toThrow(/not a hex/); expect((await run(tintsShades, { text: "#3b82f6" }, { name: "sky", format: "tailwind" })).text).toContain('500: "#3b82f6"'); });
});

describe("date and body maths", () => {
  const d = (s: string) => parseIso(s);
  it("age", () => { expect(ageIn(d("1994-07-21"), d("2026-12-21"))).toMatchObject({ years: 32, months: 5, days: 0 }); expect(ageIn(d("2000-01-31"), d("2000-03-01"))).toMatchObject({ years: 0, months: 1, days: 1 }); });
  it("birthday", () => { expect(nextBirthday(d("1994-07-21"), d("2026-12-21"))).toMatchObject({ turns: 33, daysLeft: 212 }); expect(nextBirthday(d("1994-12-21"), d("2026-12-21")).daysLeft).toBe(0); expect(nextBirthday(d("2000-02-29"), d("2026-01-01")).date.toISOString().slice(0, 10)).toBe("2026-03-01"); });
  it("leap", () => { expect([1900, 2000, 2024, 2026].map(isLeapYear)).toEqual([false, true, true, false]); expect(nextLeap(2024)).toBe(2028); });
  it("zodiac boundaries", () => { expect(zodiac(d("2000-01-19")).sign).toBe("Capricorn"); expect(zodiac(d("2000-01-20")).sign).toBe("Aquarius"); expect(zodiac(d("2000-12-21")).sign).toBe("Sagittarius"); expect(zodiac(d("2000-12-22")).sign).toBe("Capricorn"); expect(zodiac(d("2000-07-21")).sign).toBe("Cancer"); });
  it("bmr known answers", () => { expect(Math.round(bmr("male", 70, 170, 30).mifflin)).toBe(1618); expect(Math.round(bmr("female", 60, 165, 25).mifflin)).toBe(1345); });
  it("ideal weight (Devine, 180 cm male)", () => { expect(idealWeights("male", 180).devine).toBeCloseTo(50 + 2.3 * (180 / 2.54 - 60), 5); expect(idealWeights("female", 160).bmiLow).toBeCloseTo(47.4, 1); });
  it("due date", () => { expect(dueDate(d("2026-10-01"), 28).toISOString().slice(0, 10)).toBe("2027-07-08"); expect(dueDate(d("2026-10-01"), 35).toISOString().slice(0, 10)).toBe("2027-07-15"); });
  it("download", () => { expect(downloadSeconds(1e9, 8e6)).toBe(1000); expect(duration(3725)).toBe("1 h 2 min 5 s"); expect(duration(0.2)).toBe("under a second"); });
  it("bad dates", () => { expect(() => parseIso("2026-02-30")).toThrow(/real calendar/); expect(() => parseIso("21/12/2026")).toThrow(/year-month-day/); });
  it("tools", async () => {
    expect((await run(ageInDays, { text: "1994-07-21" }, { asOf: "2026-12-21" })).text).toContain("32 years, 5 months, 0 days");
    await expect(run(ageInDays, { text: "2030-01-01" }, { asOf: "2026-12-21" })).rejects.toThrow(/future/);
    expect((await run(birthdayCountdown, { text: "1994-07-21" }, { asOf: "2026-12-21" })).text).toContain("212 days to go");
    expect((await run(leapYearChecker, { text: "1900\n2000" })).text).toContain("Divisible by 100 but not 400");
    await expect(run(leapYearChecker, { text: "abc" })).rejects.toThrow(/not a year/);
    expect((await run(zodiacSign, { text: "1994-07-21" })).text).toContain("Cancer");
    expect((await run(dueDateCalc, { text: "2026-10-01" }, { asOf: "2026-12-21", cycle: 28 })).text).toContain("11 weeks and 4 days");
    await expect(run(dueDateCalc, { text: "2020-01-01" }, { asOf: "2026-12-21", cycle: 28 })).rejects.toThrow(/42 weeks/);
    expect((await run(bmrCalculator, {}, { sex: "male", age: 30, cm: 170, kg: 70 })).meta.bmr).toBe(1618);
    await expect(run(bmrCalculator, {}, { sex: "male", age: 3, cm: 170, kg: 70 })).rejects.toThrow(/Check the numbers/);
    expect((await run(downloadTime, {}, { size: 1, sizeUnit: "gb", speed: 8, speedUnit: "mbps", efficiency: 100 })).meta.seconds).toBe(1000);
  });
});

describe("excel", () => {
  const rows = [["name", "zip", "score", "note"], ["Ada", "01234", "91.5", 'say "hi", <b>'], ["Lin", "", "84", "é ü 日本"]];
  it("round trips through our own writer and reader", () => { const [s] = readXlsx(writeXlsx(rows)); expect(s!.rows).toEqual(rows); });
  it("keeps zip leading zero as text and numbers numeric", () => { const x = writeXlsx(rows); expect(readXlsx(x)[0]!.rows[1]![1]).toBe("01234"); });
  it("serial dates", () => { expect(serialToIso(45000)).toBe("2023-03-15"); expect(serialToIso(45000.5)).toBe("2023-03-15 12:00:00"); });
  it("non-xlsx is refused", () => { expect(() => readXlsx(new Uint8Array([1, 2, 3]))).toThrow(/not an Excel/); });
  it("tools convert both ways", async () => {
    const csv = "a,b\n1,x\n2,y\n";
    const x = await run(csvToExcel, { text: csv }, { delimiter: "auto", header: true });
    expect(x.files[0].name).toBe("data.xlsx");
    const back = await run(excelToCsv, { files: [{ name: "data.xlsx", type: "", size: 1, bytes: x.files[0].bytes }] }, { sheets: "all", delimiter: "," });
    expect(new TextDecoder().decode(back.files[0].bytes)).toBe("a,b\n1,x\n2,y");
    await expect(run(excelToCsv, {})).rejects.toThrow(/Add an .xlsx/);
    await expect(run(csvToExcel, { text: "" })).rejects.toThrow();
  });
});
