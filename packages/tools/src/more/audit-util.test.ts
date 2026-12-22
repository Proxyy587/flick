import { describe, expect, it } from "vitest";
import { zipSync } from "fflate";
import { ToolError, type ToolDefinition } from "@flick/core";
import { noopCtx } from "../util";
import { aspectRatio, convertUnit, numberBase } from "../utilities";
import { ageBetween, evaluate, parseDate as isoDay } from "./utilities-a-math";
import { compound, proportion, utilitiesATools } from "./utilities-a";
import { parseInstant, utilitiesBTools } from "./utilities-b";
import { indianFormat, linesToList, listToLines, parseDate, wordFrequency } from "./daily-math";
import { cleanPath, isEncryptedZip } from "./files-business";
import { parseItems, parseNum, toCents } from "./files-business-docs";
import { formatCaption, formatHashtags, xWeightedLen } from "./social-text";

const run = (t: ToolDefinition, text: string, options: Record<string, string | number | boolean> = {}) =>
  t.run({ text }, { ...Object.fromEntries(t.options.map((f) => [f.key, f.default])), ...options }, noopCtx());
const tool = (id: string) => [...utilitiesATools, ...utilitiesBTools].find((t) => t.id === id)!;

describe("utility audit regressions", () => {
  it("unit converter rejects wrong-group and impossible temperatures", () => {
    expect(() => convertUnit(1, "km", "F", "temperature")).toThrow(ToolError);
    expect(() => convertUnit(-500, "C", "F", "temperature")).toThrow(ToolError);
    expect(convertUnit(1, "KM", "m", "length")).toBe(1000);
  });
  it("number base keeps hex digits that look like a prefix", async () => {
    expect((await run(numberBase, "0b1f", { from: "16" })).text).toContain("Decimal  2847");
    expect((await run(numberBase, "-10", { from: "10" })).text).toContain("Binary   -1010");
  });
  it("aspect ratio reads thousands separators", async () => {
    expect((await run(aspectRatio, "1,920 x 1,080")).text).toContain("16:9");
  });
  it("age never shows negative days at month ends", () => {
    expect(ageBetween(isoDay("2000-01-31", "b"), isoDay("2001-03-01", "a"))).toMatchObject({ years: 1, months: 1, days: 1 });
  });
  it("calculator refuses spaced numbers", () => {
    expect(() => evaluate("12 000")).toThrow(ToolError);
    expect(evaluate("2(3)")).toBe(6);
  });
  it("proportion and compound guard bad input", () => {
    expect(() => proportion("abc", "2", "3", "x")).toThrow(ToolError);
    expect(proportion("x", "2", "0", "4")).toContain("x = 0");
    expect(() => compound(100, 5, 0.1, 1, 0, false)).toThrow(ToolError);
  });
  it("people counts below one are refused", async () => {
    await expect(run(tool("tip-calculator"), "", { people: 0.4 })).rejects.toThrow(ToolError);
  });
  it("dates: rolled-over and junk values are refused", () => {
    expect(() => parseInstant("2026-02-30T10:00")).toThrow(ToolError);
    expect(() => parseInstant("room 5")).toThrow(ToolError);
  });
  it("date difference counts the last day on every line", async () => {
    const r = await run(tool("date-difference"), "2026-01-01 2026-01-31", { inclusive: true });
    expect(r.text).toContain("31 days\n4 weeks and 3 days\n1 month, 0 days");
  });
  it("add days out of range and same-colour QR give plain errors", async () => {
    await expect(run(tool("add-subtract-days"), "2026-01-01", { amount: 1e12 })).rejects.toThrow(ToolError);
    await expect(run(tool("qr-code-generator"), "hi", { bg: "#000000" })).rejects.toThrow(ToolError);
  });
  it("daily helpers", () => {
    expect(wordFrequency("नमस्ते नमस्ते", { top: 3, minLength: 1, skipCommon: false, ignoreCase: true }).rows[0]).toMatchObject({ word: "नमस्ते", count: 2 });
    expect(parseDate("15/8/47", "dmy")!.getUTCFullYear()).toBe(1947);
    expect(indianFormat("9999999")!.short).toBe("1 crore");
    expect(linesToList("O'Brien", ", ", "single", true, false, "()")).toBe("('O''Brien')");
    expect(listToLines("'O''Brien','b'", ", ", true)).toBe("O'Brien\nb");
  });
  it("zip names are safe and passwords are detected", () => {
    expect(cleanPath("..\\..\\.. /etc/a.txt")).toBe("etc/a.txt");
    const zip = zipSync({ "a.txt": new Uint8Array([1, 2, 3]) });
    expect(isEncryptedZip(zip)).toBe(false);
    const at = zip.findIndex((_, i) => zip[i] === 0x50 && zip[i + 1] === 0x4b && zip[i + 2] === 1 && zip[i + 3] === 2);
    zip[at + 8] = zip[at + 8]! | 1;
    expect(isEncryptedZip(zip)).toBe(true);
  });
  it("documents keep a first item with a typo and read decimal commas", () => {
    expect(() => parseItems([["Design", "1", "abc"]], "priced")).toThrow(ToolError);
    expect(parseItems([["item", "qty", "price"], ["A", "1", "12,50"]], "priced")[0]!.lineCents).toBe(1250);
    expect(parseNum("1.234,56")).toBe(1234.56);
    expect(parseNum("$1,234.56")).toBe(1234.56);
    expect(toCents(1.005)).toBe(101);
  });
  it("social text", () => {
    expect(xWeightedLen("👨‍👩‍👧‍👦🇮🇳")).toBe(4);
    expect(formatCaption("We are #1 #भारत", { blank: "none", hashtags: "end", maxTags: 30 }).text).toBe("We are #1\n\n#भारत");
    expect(formatCaption("#a #b #c", { blank: "none", hashtags: "end", maxTags: 2 }).text).toContain("#c");
    expect(formatHashtags("हिन्दी", { style: "camel", stripAccents: false, max: 0 }).tags).toEqual(["#हिन्दी"]);
  });
});
