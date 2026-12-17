import { describe, expect, it } from "vitest";
import { noopCtx } from "../util";
import { PHOTO_PRESETS, cardBrand, checkGstin, checkPan, coverRect, fitToBytes, gst, gstinCheckChar, hraExemption, luhnValid, mmToPx, removeLineBreaks, repeatText, reverseText } from "./longtail-math";
import { gstCalculatorIndia, gstinValidator, hraCalculator, luhnChecker, panValidator, removeLineBreaksTool, reverseTextTool, textRepeaterTool } from "./longtail";

const run = (t: { run: (i: never, o: never, c: never) => Promise<{ text?: string }> }, input: object, o: object = {}) => (t.run as (i: object, o: object, c: object) => Promise<{ text?: string }>)(input, o, noopCtx());

describe("text tools", () => {
  it("removes line breaks, keeping paragraphs when asked", () => {
    expect(removeLineBreaks("a\nb\r\nc", "space", false, true)).toBe("a b c");
    expect(removeLineBreaks("a\nb\n\nc\nd", "space", true, true)).toBe("a b\n\nc d");
    expect(removeLineBreaks("a\nb\nc", "comma", false, true)).toBe("a, b, c");
    expect(removeLineBreaks("ab\ncd", "none", false, false)).toBe("abcd");
    expect(removeLineBreaks("", "space", true, true)).toBe("");
  });
  it("reverses by letter, word order, and inside each word, keeping emoji whole", () => {
    expect(reverseText("hello world", "chars")).toBe("dlrow olleh");
    expect(reverseText("hello world", "words")).toBe("world hello");
    expect(reverseText("hello world", "each-word")).toBe("olleh dlrow");
    expect(reverseText("a👋b", "chars")).toBe("b👋a");
  });
  it("repeats text and refuses absurd sizes", () => {
    expect(repeatText("ha", 3, "none")).toBe("hahaha");
    expect(repeatText("a", 3, "newline")).toBe("a\na\na");
    expect(() => repeatText("a", 0, "none")).toThrow();
    expect(() => repeatText("abcdef", 2_000_000, "none")).toThrow(/5 million/);
  });
  it("tools throw a friendly error on empty input", async () => {
    await expect(run(removeLineBreaksTool, { text: "" }, { join: "space" })).rejects.toThrow();
    await expect(run(reverseTextTool, {}, { mode: "chars" })).rejects.toThrow();
    expect((await run(textRepeaterTool, { text: "x" }, { times: 2, sep: "comma" })).text).toBe("x, x");
  });
});

describe("Indian IDs", () => {
  it("validates PAN format and holder type", () => {
    expect(checkPan("abcpe1234f")).toMatchObject({ valid: true, holder: "Individual" });
    expect(checkPan("AAACR5055K")).toMatchObject({ valid: true, holder: "Company" });
    expect(checkPan("ABCZE1234F").valid).toBe(false);
    expect(checkPan("ABCDE12345").valid).toBe(false);
    expect(checkPan("ABC").reason).toMatch(/10 characters/);
  });
  it("accepts a well-known real-format GSTIN", () => { expect(checkGstin("27AAPFU0939F1ZV").valid).toBe(true); });
  it("computes the GSTIN check character and rejects typos", () => {
    const base = "27AAPFU0939F1Z";
    const c = gstinCheckChar(base);
    expect(checkGstin(base + c)).toMatchObject({ valid: true, state: "Maharashtra", pan: "AAPFU0939F" });
    const wrong = c === "A" ? "B" : "A";
    expect(checkGstin(base + wrong).valid).toBe(false);
    expect(checkGstin("99XXXXX").reason).toMatch(/15 characters/);
    expect(checkGstin("00AAPFU0939F1Z" + gstinCheckChar("00AAPFU0939F1Z")).reason).toMatch(/state code/);
  });
  it("the validator tools report per line and mask nothing sensitive in GSTIN output", async () => {
    const r = await run(panValidator, { text: "ABCPE1234F\nnope" });
    expect(r.text).toMatch(/OK\s+ABCPE1234F/); expect(r.text).toMatch(/INVALID\s+NOPE/);
    const g = await run(gstinValidator, { text: "27AAPFU0939F1Z" + gstinCheckChar("27AAPFU0939F1Z") });
    expect(g.text).toMatch(/OK/);
  });
});

describe("Luhn", () => {
  it("accepts the standard test numbers and rejects a changed digit", () => {
    expect(luhnValid("4111111111111111")).toBe(true);
    expect(luhnValid("5555555555554444")).toBe(true);
    expect(luhnValid("378282246310005")).toBe(true);
    expect(luhnValid("4111111111111112")).toBe(false);
    expect(luhnValid("1234")).toBe(false);
  });
  it("guesses the network", () => {
    expect(cardBrand("4111111111111111")).toBe("Visa"); expect(cardBrand("5555555555554444")).toBe("Mastercard"); expect(cardBrand("378282246310005")).toBe("American Express"); expect(cardBrand("9999")).toBe("Unknown");
  });
  it("masks card numbers in its output", async () => {
    const r = await run(luhnChecker, { text: "4111 1111 1111 1111" });
    expect(r.text).toContain("••••••••••••1111"); expect(r.text).not.toContain("4111111111111111");
  });
});

describe("money", () => {
  it("adds and removes GST with the right split", () => {
    expect(gst(1000, 18, "add", false)).toEqual({ net: 1000, gst: 180, gross: 1180, cgst: 90, sgst: 90, igst: 0 });
    expect(gst(1180, 18, "remove", false)).toMatchObject({ net: 1000, gst: 180, gross: 1180 });
    expect(gst(1000, 5, "add", true)).toMatchObject({ gst: 50, igst: 50, cgst: 0, sgst: 0 });
    const odd = gst(100.01, 18, "add", false); expect(odd.cgst + odd.sgst).toBeCloseTo(odd.gst, 2);
    expect(gst(500, 0, "add", false).gst).toBe(0);
  });
  it("GST calculator tool reports a table and rejects bad input", async () => {
    const r = await run(gstCalculatorIndia, {}, { amount: 1180, rate: "18", mode: "remove", interstate: false });
    expect(r.text).toMatch(/CGST @ 9%\s+₹ 90.00/); expect(r.text).toMatch(/Price before GST\s+₹ 1,000.00/);
    await expect(run(gstCalculatorIndia, {}, { amount: "abc", rate: "18", mode: "add" })).rejects.toThrow(/number/);
    await expect(run(gstCalculatorIndia, {}, { amount: -5, rate: "18", mode: "add" })).rejects.toThrow(/negative/);
  });
  it("HRA exemption is the least of three limits", () => {
    expect(hraExemption(600000, 240000, 180000, true)).toMatchObject({ rentMinus10: 120000, percentOfSalary: 300000, exempt: 120000, taxable: 120000 });
    expect(hraExemption(600000, 100000, 300000, false)).toMatchObject({ exempt: 100000, taxable: 0 });
    expect(hraExemption(600000, 240000, 30000, true).exempt).toBe(0);
  });
  it("HRA tool output", async () => {
    const r = await run(hraCalculator, {}, { basic: 600000, hra: 240000, rent: 180000, metro: true });
    expect(r.text).toMatch(/Tax-free \(least of the three\)\s+₹ 1,20,000.00/);
  });
});

describe("image maths", () => {
  it("converts mm to pixels", () => { expect(mmToPx(35, 300)).toBe(413); expect(mmToPx(45, 300)).toBe(531); expect(Object.keys(PHOTO_PRESETS).length).toBeGreaterThan(4); });
  it("covers a target aspect and honours the vertical focus", () => {
    expect(coverRect(1000, 1000, 35, 45, 0.5)).toEqual({ sx: 111, sy: 0, sw: 778, sh: 1000 });
    const wide = coverRect(2000, 1000, 1, 1); expect(wide).toEqual({ sx: 500, sy: 0, sw: 1000, sh: 1000 });
    const tall = coverRect(1000, 2000, 1, 1, 0); expect(tall.sy).toBe(0);
    expect(coverRect(1000, 2000, 1, 1, 1).sy).toBe(1000);
  });
  it("fits to a byte budget by lowering quality, then size", async () => {
    const enc = async (scale: number, q: number) => new Uint8Array(Math.round(200_000 * scale * scale * q));
    const a = await fitToBytes(enc, 50_000); expect(a.hit).toBe(true); expect(a.bytes.length).toBeLessThanOrEqual(50_000); expect(a.scale).toBe(1);
    const b = await fitToBytes(enc, 10_000); expect(b.hit).toBe(true); expect(b.bytes.length).toBeLessThanOrEqual(10_000);
    const c = await fitToBytes(async () => new Uint8Array(500_000), 1000); expect(c.hit).toBe(false);
    const fixed = await fitToBytes(enc, 10_000, { minScale: 1 }); expect(fixed.scale).toBe(1); expect(fixed.hit).toBe(false);
    const easy = await fitToBytes(enc, 10_000_000); expect(easy.quality).toBe(0.95);
  });
});
