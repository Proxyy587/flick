import { describe, expect, it } from "vitest";
import { noopCtx } from "../util";
import { affixLines, checkAadhaar, checkIban, checkIsbn, dateFacts, indianFormat, isPalindrome, linesToList, listToLines, parseDate, toMarkdownTable, verhoeffCheckDigit, wordFrequency } from "./daily-math";
import { dailyTools } from "./daily";

const tool = (id: string) => dailyTools.find((t) => t.id === id)!;
const run = async (id: string, text: string, o: object = {}) => { const t = tool(id); const opts = Object.fromEntries((t.options ?? []).map((f) => [f.key, f.default])); return (await (t.run as (i: object, o: object, c: object) => Promise<{ text?: string }>)({ text }, { ...opts, ...o }, noopCtx())).text ?? ""; };

describe("Aadhaar", () => {
  it("matches the Verhoeff reference vector and round-trips", () => {
    expect(verhoeffCheckDigit("236")).toBe(3);
    const base = "29876543210"; const full = base + verhoeffCheckDigit(base);
    expect(checkAadhaar(full)).toEqual({ valid: true });
    expect(checkAadhaar(full.slice(0, 11) + ((Number(full[11]) + 1) % 10))).toMatchObject({ valid: false });
  });
  it("rejects wrong length, leading 0/1 and letters", () => {
    expect(checkAadhaar("1234")).toMatchObject({ valid: false });
    expect(checkAadhaar("123412341234")).toMatchObject({ valid: false, reason: expect.stringMatching(/0 or 1/) });
    expect(checkAadhaar("abcd")).toMatchObject({ valid: false });
  });
  it("masks the number in output", async () => {
    const base = "29876543210", n = base + verhoeffCheckDigit(base);
    const out = await run("aadhaar-validator", n);
    expect(out).toContain("XXXX XXXX " + n.slice(-4)); expect(out).not.toContain(n);
  });
});
describe("IBAN and ISBN", () => {
  it("validates real IBANs and catches typos", () => {
    expect(checkIban("GB82 WEST 1234 5698 7654 32")).toMatchObject({ valid: true });
    expect(checkIban("DE89370400440532013000")).toMatchObject({ valid: true });
    expect(checkIban("GB82 WEST 1234 5698 7654 33")).toMatchObject({ valid: false });
    expect(checkIban("DE8937040044053201300")).toMatchObject({ valid: false, reason: expect.stringMatching(/22/) });
    expect(checkIban("ZZ00 1234")).toMatchObject({ valid: false });
  });
  it("validates and converts ISBNs", () => {
    expect(checkIsbn("978-0-306-40615-7")).toMatchObject({ valid: true, kind: 13, isbn10: "0306406152" });
    expect(checkIsbn("0-306-40615-2")).toMatchObject({ valid: true, kind: 10, isbn13: "9780306406157" });
    expect(checkIsbn("080442957X")).toMatchObject({ valid: true });
    expect(checkIsbn("9780306406158")).toMatchObject({ valid: false });
    expect(checkIsbn("123")).toMatchObject({ valid: false });
  });
});
describe("Indian format", () => {
  it("groups the Indian way and reads lakh and crore", () => {
    expect(indianFormat("1234567")).toEqual({ grouped: "12,34,567", short: "12.35 lakh" });
    expect(indianFormat("100000")!.grouped).toBe("1,00,000");
    expect(indianFormat("123456789.50")).toEqual({ grouped: "12,34,56,789.50", short: "12.35 crore" });
    expect(indianFormat("-9999")).toEqual({ grouped: "-9,999", short: "-10 thousand" });
    expect(indianFormat("₹ 1,234")!.grouped).toBe("1,234");
    expect(indianFormat("abc")).toBeNull();
  });
});
describe("text helpers", () => {
  it("counts words, ignoring case and optionally common words", () => {
    const r = wordFrequency("The cat and the hat. The CAT!", { top: 5, minLength: 1, skipCommon: false, ignoreCase: true });
    expect(r.rows[0]).toMatchObject({ word: "the", count: 3 }); expect(r.total).toBe(7);
    const s = wordFrequency("The cat and the hat. The CAT!", { top: 5, minLength: 1, skipCommon: true, ignoreCase: true });
    expect(s.rows.map((x) => x.word)).toEqual(["cat", "hat"]);
  });
  it("detects palindromes", () => {
    expect(isPalindrome("A man, a plan, a canal: Panama", true, true)).toBe(true);
    expect(isPalindrome("A man, a plan", true, true)).toBe(false);
    expect(isPalindrome("Level", false, true)).toBe(false);
    expect(isPalindrome("", true, true)).toBe(false);
  });
  it("adds prefix and suffix with numbering", () => {
    expect(affixLines("a\n\nb", "{n}. ", ";", true, 1)).toBe("1. a;\n\n2. b;");
  });
  it("joins and splits lists", () => {
    expect(linesToList("a\nb\n\nb", ", ", "single", true, true, "()")).toBe("('a', 'b')");
    expect(linesToList("it's", ",", "single", true, false, "none")).toBe("'it\\'s'");
    expect(listToLines("('a', 'b', c)", ",", true)).toBe("a\nb\nc");
  });
});
describe("dates", () => {
  it("finds weekday, leap year and ISO week", () => {
    const d = parseDate("25/12/2026", "dmy")!; expect(dateFacts(d)).toMatchObject({ weekday: "Friday", dayOfYear: 359, daysInYear: 365, isoWeek: 52, leap: false });
    expect(dateFacts(parseDate("29/02/2024", "dmy")!)).toMatchObject({ weekday: "Thursday", leap: true, dayOfYear: 60 });
    expect(dateFacts(parseDate("2021-01-03", "dmy")!).isoWeek).toBe(53);
    expect(dateFacts(parseDate("2024-12-30", "dmy")!).isoWeek).toBe(1);
  });
  it("honours order and rejects fake dates", () => {
    expect(parseDate("12/25/2026", "mdy")!.getUTCMonth()).toBe(11);
    expect(parseDate("31/02/2026", "dmy")).toBeNull();
    expect(parseDate("nope", "dmy")).toBeNull();
  });
  it("tool reports a clear line for a bad date", async () => { expect(await run("day-of-week-finder", "30/02/2026")).toMatch(/not a real date/); });
});
describe("markdown table", () => {
  it("builds an aligned table and escapes pipes", () => {
    expect(toMarkdownTable(["a", "b"], [["1", "x|y"]], "left", false)).toBe("| a | b |\n| --- | --- |\n| 1 | x\\|y |");
    expect(toMarkdownTable(["name"], [["al"]], "right", true).split("\n")[1]).toBe("| ---: |");
  });
  it("converts a pasted TSV through the tool", async () => {
    const out = await run("csv-to-markdown-table", "name\tage\nAsha\t30", { pretty: false });
    expect(out).toBe("| name | age |\n| --- | --- |\n| Asha | 30 |");
  });
});
describe("tool errors", () => {
  it("every tool refuses empty input with a message", async () => {
    for (const t of dailyTools) await expect(run(t.id, "", {})).rejects.toThrow();
  });
});
