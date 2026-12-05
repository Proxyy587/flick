import { describe, expect, it } from "vitest";
import { ToolError } from "@gizmobit/core";
import { noopCtx } from "../util";
import * as B from "./utilities-b";
import { utilitiesBTools } from "./utilities-b";
import * as Q from "./utilities-b-qr";
import * as BC from "./utilities-b-barcode";

const run = (id: string, text: string | undefined, opts: Record<string, string | number | boolean> = {}) => {
  const t = utilitiesBTools.find((x) => x.id === id)!;
  expect(t, id).toBeTruthy();
  const o = Object.fromEntries(t.options.map((f) => [f.key, f.default]));
  return t.run({ text }, { ...o, ...opts }, noopCtx());
};
const fails = (id: string, text: string | undefined, opts = {}) => expect(run(id, text, opts)).rejects.toBeInstanceOf(ToolError);
const NOW = "2026-12-05T10:00:00Z";
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]!; };

describe("registry shape", () => {
  it("has unique ids, descriptions under 100 chars, keywords", () => {
    const ids = utilitiesBTools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of utilitiesBTools) {
      expect(t.description.length).toBeLessThan(100);
      expect(t.keywords.length).toBeGreaterThanOrEqual(3);
      expect(t.processing).toBe("local");
    }
  });
});

describe("QR encoder", () => {
  it("matches known format and version bits", () => {
    expect(Q.formatBits("L", 0)).toBe(0x77c4);
    expect(Q.formatBits("M", 0)).toBe(0x5412);
    expect(Q.versionBits(7)).toBe(0x07c94);
  });
  it("Reed-Solomon matches the classic HELLO WORLD 1-M example", () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(Q.rsRemainder(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });
  it("block tables add up to the real codeword count for every version and level", () => {
    for (let v = 1; v <= 10; v++) for (const l of ["L", "M", "Q", "H"] as const) {
      const total = Q.totalCodewords(v);
      expect(total).toBeGreaterThan(Q.dataCodewords(v, l));
    }
    expect(Q.totalCodewords(1)).toBe(26);
    expect(Q.totalCodewords(7)).toBe(196);
    expect(Q.totalCodewords(10)).toBe(346);
  });
  it("builds a valid-looking v1 symbol", () => {
    const r = Q.qrEncode(new TextEncoder().encode("HELLO"), "M");
    expect(r.version).toBe(1); expect(r.size).toBe(21);
    const m = r.modules;
    expect([m[0]![0], m[0]![6], m[6]![0], m[3]![3], m[1]![1]]).toEqual([true, true, true, true, false]);
    expect(m[6]![8]).toBe(true); expect(m[6]![9]).toBe(false); // timing pattern
    expect(m[13]![8]).toBe(true); // dark module
    // format bits read back from around the top-left finder
    let bits = 0;
    const pos: [number, number][] = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
    pos.forEach(([x, y], i) => { if (m[y]![x]) bits |= 1 << i; });
    expect(bits).toBe(Q.formatBits("M", r.mask));
  });
  it("picks bigger versions for longer data and writes version info from v7", () => {
    const r = Q.qrEncode(new TextEncoder().encode("x".repeat(100)), "M");
    expect(r.version).toBe(6);
    const big = Q.qrEncode(new TextEncoder().encode("y".repeat(150)), "L");
    expect(big.version).toBeGreaterThanOrEqual(7);
    let bits = 0;
    for (let i = 0; i < 18; i++) if (big.modules[Math.floor(i / 3)]![big.size - 11 + (i % 3)]) bits |= 1 << i;
    expect(bits).toBe(Q.versionBits(big.version));
  });
  it("forced mask is honoured and too much data fails", () => {
    expect(Q.qrEncode(new TextEncoder().encode("a"), "L", { mask: 3 }).mask).toBe(3);
    expect(() => Q.qrEncode(new Uint8Array(400), "L")).toThrow(ToolError);
  });
  it("capacity: 17 bytes fit v1-L? 17 at L is v1, 18 is v2", () => {
    expect(Q.byteCapacity(1, "L")).toBe(17);
    expect(Q.qrEncode(new Uint8Array(17).fill(65), "L").version).toBe(1);
    expect(Q.qrEncode(new Uint8Array(18).fill(65), "L").version).toBe(2);
  });
});

describe("QR tools", () => {
  it("qr-code-generator outputs SVG and meta", async () => {
    const r = await run("qr-code-generator", "https://example.com");
    expect(r.files![0]!.name).toBe("qr-code.svg");
    expect(r.text).toMatch(/^<svg/);
    expect(r.meta!.Version).toBe(2);
    expect((await run("qr-code-generator", "hi", { format: "text" })).text).toContain("██");
  });
  it("qr rejects empty, bad colours and oversize", async () => {
    await fails("qr-code-generator", "");
    await fails("qr-code-generator", "hi", { fg: "red" });
    await fails("qr-code-generator", "z".repeat(500));
  });
  it("wifi payload escapes and validates", async () => {
    expect(Q.wifiPayload("My;Net", "pa:ss", "WPA", false)).toBe("WIFI:T:WPA;S:My\\;Net;P:pa\\:ss;;");
    expect(Q.wifiPayload("Open", "", "nopass", true)).toBe("WIFI:T:nopass;S:Open;H:true;;");
    expect((await run("wifi-qr-code", "Home", { password: "secret123" })).files).toHaveLength(1);
    await fails("wifi-qr-code", "Home");
    await fails("wifi-qr-code", "");
  });
  it("vCard payload", async () => {
    const v = Q.vcardPayload({ name: "Ada Lovelace", email: "ada@example.com", org: "A, B" });
    expect(v).toBe("BEGIN:VCARD\nVERSION:3.0\nN:Lovelace;Ada;;;\nFN:Ada Lovelace\nORG:A\\, B\nEMAIL:ada@example.com\nEND:VCARD");
    expect((await run("contact-qr-code", "Ada Lovelace", { phone: "+1 555 0100" })).files).toHaveLength(1);
    await fails("contact-qr-code", "");
  });
});

describe("barcodes", () => {
  it("Code 128 table is internally consistent", () => {
    expect(BC.CODE128).toHaveLength(107);
    BC.CODE128.slice(0, 106).forEach((w) => expect([...w].reduce((a, c) => a + Number(c), 0)).toBe(11));
    expect([...BC.CODE128[106]!].reduce((a, c) => a + Number(c), 0)).toBe(13);
    expect(new Set(BC.CODE128).size).toBe(107);
    expect([BC.CODE128[103], BC.CODE128[104], BC.CODE128[105]]).toEqual(["211412", "211214", "211232"]);
  });
  it("Code 128 checksum and length", () => {
    expect(BC.code128Values("A")).toEqual([104, 33, (104 + 33) % 103, 106]);
    expect(BC.code128Values("1234")).toEqual([105, 12, 34, (105 + 12 + 68) % 103, 106]);
    expect(BC.code128Bits("Hello")).toHaveLength(11 * 8 + 2);
    expect(() => BC.code128Bits("")).toThrow(ToolError);
    expect(() => BC.code128Bits("é")).toThrow(ToolError);
  });
  it("Code 39 patterns have 3 wide elements; bits length right", () => {
    for (const p of Object.values(BC.CODE39)) expect([...p].filter((c) => c === "w")).toHaveLength(3);
    expect(new Set(Object.values(BC.CODE39)).size).toBe(Object.keys(BC.CODE39).length);
    expect(BC.code39Bits("A")).toHaveLength(3 * 15 + 2);
    expect(() => BC.code39Bits("a*b")).toThrow(ToolError);
    expect(() => BC.code39Bits("é")).toThrow(ToolError);
  });
  it("EAN/UPC check digits and bit layouts", () => {
    expect(BC.eanCheckDigit("400638133393")).toBe(1);
    expect(BC.eanCheckDigit("03600029145")).toBe(2);
    expect(BC.eanCheckDigit("9638507")).toBe(4);
    expect(BC.completeEan("400638133393", 13)).toBe("4006381333931");
    expect(BC.ean13Bits("4006381333931")).toHaveLength(95);
    expect(BC.upcaBits("036000291452")).toHaveLength(95);
    expect(BC.ean8Bits("96385074")).toHaveLength(67);
    expect(BC.ean13Bits("4006381333931").startsWith("101")).toBe(true);
    expect(() => BC.completeEan("4006381333930", 13)).toThrow(ToolError);
    expect(() => BC.completeEan("123", 13)).toThrow(ToolError);
    expect(() => BC.completeEan("12a456789012", 13)).toThrow(ToolError);
  });
  it("upc-a equals ean-13 with a leading zero (same bars outside the first digit)", () => {
    expect(BC.upcaBits("036000291452")).toBe(BC.ean13Bits("0036000291452"));
  });
  it("tools render SVG and escape labels", async () => {
    const e = await run("ean-13-barcode", "400638133393");
    expect(e.meta!.Encoded).toBe("4006381333931");
    expect(e.text).toContain("<svg");
    expect((await run("upc-a-barcode", "03600029145")).meta!.Encoded).toBe("036000291452");
    expect((await run("barcode-generator", "AB<&>", { kind: "code128" })).text).toContain("AB&lt;&amp;&gt;");
    expect((await run("barcode-generator", "96385074", { kind: "ean8" })).meta!.Encoded).toBe("96385074");
    await fails("ean-13-barcode", "12345");
    await fails("upc-a-barcode", "");
  });
});

describe("time calculator", () => {
  it("adds across midnight and subtracts", async () => {
    expect((await run("time-calculator", "23:30", { hours: 1, minutes: 45 })).text).toContain("01:15:00");
    expect((await run("time-calculator", "23:30", { hours: 1, minutes: 45 })).meta!["Day change"]).toBe(1);
    expect((await run("time-calculator", "2:00 AM", { op: "subtract", hours: 3, minutes: 0 })).text).toContain("23:00:00");
    await fails("time-calculator", "25:00");
    await fails("time-calculator", "noon");
  });
});

describe("date difference / working days / add days", () => {
  it("date difference", async () => {
    const r = await run("date-difference", "2026-01-01\n2026-12-31");
    expect(r.text).toContain("364 days");
    expect(r.text).toContain("52 weeks and 0 days");
    expect(r.text).toContain("11 months, 30 days");
    expect(r.meta!["Business days"]).toBe(260);
    expect((await run("date-difference", "2024-02-28 2024-03-01")).text).toContain("2 days");
    await fails("date-difference", "2026-01-01");
    await fails("date-difference", "2026-02-30 2026-03-01");
  });
  it("working days count and add", async () => {
    expect((await run("working-days-calculator", "2026-12-21 2026-12-31", { holidays: "2026-12-25" })).meta!["Working days"]).toBe(8);
    expect((await run("working-days-calculator", "2026-12-04", { mode: "add", days: 1 })).text).toContain("2026-12-07 (Monday)");
    expect((await run("working-days-calculator", "2026-12-07", { mode: "add", days: -1 })).text).toContain("2026-12-04 (Friday)");
    expect(B.countWorkingDays(B.parseYmd("2026-12-05"), B.parseYmd("2026-12-06"), true)).toBe(0);
    await fails("working-days-calculator", "2026-12-04");
    await fails("working-days-calculator", "2026-12-04 2026-12-30", { holidays: "xmas" });
  });
  it("add / subtract days, months clamp", async () => {
    expect((await run("add-subtract-days", "2026-12-05", { amount: 30 })).text).toBe("2027-01-04 (Monday)");
    expect((await run("add-subtract-days", "2026-03-01", { op: "subtract", amount: 1 })).text).toBe("2026-02-28 (Saturday)");
    expect((await run("add-subtract-days", "2026-01-31", { amount: 1, unit: "months" })).text).toBe("2026-02-28 (Saturday)");
    expect((await run("add-subtract-days", "2024-02-29", { amount: 1, unit: "years" })).text).toContain("2025-02-28");
    await fails("add-subtract-days", "tomorrow");
  });
});

describe("time zones", () => {
  it("zonedToUtc handles DST and half-hour zones", () => {
    expect(new Date(B.zonedToUtc(2026, 3, 10, 14, 30, 0, "America/New_York")).toISOString()).toBe("2026-03-10T18:30:00.000Z");
    expect(new Date(B.zonedToUtc(2026, 1, 1, 0, 0, 0, "Asia/Kolkata")).toISOString()).toBe("2025-12-31T18:30:00.000Z");
    expect(new Date(B.zonedToUtc(2026, 1, 15, 12, 0, 0, "America/New_York")).toISOString()).toBe("2026-01-15T17:00:00.000Z");
  });
  it("converter tool", async () => {
    const r = await run("time-zone-converter", "2026-03-10 14:30", { from: "New York", to: "Tokyo, Europe/London" });
    expect(r.text).toContain("Tokyo (Asia/Tokyo): Wed 2026-03-11 03:30:00 (UTC+09:00)");
    expect(r.text).toContain("Europe/London (Europe/London): Tue 2026-03-10 18:30:00 (UTC+00:00)");
    expect(r.meta!.UTC).toBe("2026-03-10T18:30:00.000Z");
    await fails("time-zone-converter", "2026-03-10 14:30", { to: "Atlantis" });
    await fails("time-zone-converter", "2026-03-10 25:30");
    await fails("time-zone-converter", "2026-03-10 14:30", { to: "" });
  });
  it("world clock at a fixed moment", async () => {
    const r = await run("world-clock", "Tokyo, London", { now: NOW });
    expect(r.text).toContain("2026-12-05 19:00:00 (UTC+09:00)");
    expect(r.text).toContain("2026-12-05 10:00:00 (UTC+00:00)");
    expect((await run("world-clock", "", { now: NOW })).text!.split("\n")).toHaveLength(7);
    await fails("world-clock", "Nowhereville", { now: NOW });
  });
});

describe("week number, ISO formatter, relative time, countdown", () => {
  it("ISO week edge cases", async () => {
    expect((await run("week-number", "2021-01-01")).text).toContain("ISO week 53 of 2020");
    expect((await run("week-number", "2024-12-30")).text).toContain("ISO week 1 of 2025");
    const r = await run("week-number", "2026-12-05");
    expect(r.text).toContain("Day 339 of 365");
    expect(r.text).toContain("2026-11-30 (Monday) to 2026-12-06 (Sunday)");
    await fails("week-number", "05/12/2026");
  });
  it("ISO formatter", async () => {
    const r = await run("iso-8601-formatter", "2026-12-05T10:00:00Z");
    expect(r.text).toContain("ISO 8601   2026-12-05T10:00:00Z");
    expect(r.text).toContain("RFC 2822   Sat, 05 Dec 2026 10:00:00 +0000");
    expect(r.text).toContain("Unix (s)   1796464800");
    expect((await run("iso-8601-formatter", "1796464800", { tz: "Asia/Kolkata" })).text).toContain("2026-12-05T15:30:00+05:30");
    await fails("iso-8601-formatter", "not a date");
    await fails("iso-8601-formatter", "2026-12-05", { tz: "Mars/Base" });
  });
  it("relative time", async () => {
    const now = Date.parse(NOW);
    expect(B.relativeTime(now - 3 * 86400000, now)).toBe("3 days ago");
    expect(B.relativeTime(now + 2 * 3600000 + 5, now)).toBe("in 2 hours");
    expect(B.relativeTime(now, now)).toBe("just now");
    expect(B.relativeTime(now - 86400000, now)).toBe("1 day ago");
    expect((await run("relative-time", "2026-12-02T10:00:00Z", { now: NOW })).text).toBe("3 days ago");
    await fails("relative-time", "", { now: NOW });
    await fails("relative-time", "2026-12-02", { now: "garbage" });
  });
  it("countdown", async () => {
    const r = await run("countdown", "2026-12-07T12:30:15Z", { now: NOW });
    expect(r.text).toContain("2 days 2 hours 30 minutes 15 seconds remaining");
    expect(r.meta!["Total seconds"]).toBe(2 * 86400 + 2 * 3600 + 30 * 60 + 15);
    expect((await run("countdown", "2026-12-05T09:00:00Z", { now: NOW })).text).toContain("passed 0 days 1 hour 0 minutes 0 seconds ago");
    await fails("countdown", "soonish", { now: NOW });
  });
});

describe("duration calculator", () => {
  it("adds mixed forms", async () => {
    const r = await run("duration-calculator", "1h 30m + 2:20:00");
    expect(r.text).toContain("Total      3:50:00");
    expect(r.text).toContain("ISO 8601   PT3H50M");
    expect(r.text).toContain("3 hours 50 minutes");
    expect(B.evalDurations("PT1H30M + 45m - 15m")).toBe(7200);
    expect(B.evalDurations("1.5h")).toBe(5400);
    expect(B.evalDurations("1d 2h")).toBe(93600);
    expect(B.evalDurations("30m - 1h")).toBe(-1800);
    expect(B.fmtIsoDuration(93600)).toBe("P1DT2H");
    expect(B.fmtIsoDuration(0)).toBe("PT0S");
  });
  it("rejects nonsense", async () => {
    await fails("duration-calculator", "");
    await fails("duration-calculator", "5 parsecs");
    await fails("duration-calculator", "1:75:00");
    await fails("duration-calculator", "P1Y");
    await fails("duration-calculator", "hello");
  });
});

describe("randomness", () => {
  it("randomBelow is bounded and unbiased-looking with a fixed source", () => {
    expect(B.randomBelow(10, seq(0, 9, 15))).toBe(0);
    expect(B.randomBelow(6, seq(4294967295, 4294967292, 7))).toBe(1); // values at/over the limit are rejected
    expect(() => B.randomBelow(0)).toThrow(ToolError);
    for (let i = 0; i < 200; i++) { const v = B.randomBelow(2 ** 40); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(2 ** 40); }
  });
  it("random numbers: range, unique, sorted, decimals", async () => {
    const r = (await run("random-number-generator", "", { min: 1, max: 10, count: 10, unique: true, sorted: true })).text!.split("\n").map(Number);
    expect(r).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const d = (await run("random-number-generator", "", { min: 0, max: 1, count: 50, decimals: 2 })).text!.split("\n").map(Number);
    d.forEach((x) => { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1); expect(Math.round(x * 100)).toBeCloseTo(x * 100, 6); });
    expect(B.randomNumbers({ min: 5, max: 5, count: 3, unique: false, sorted: false, decimals: 0 })).toEqual([5, 5, 5]);
    await fails("random-number-generator", "", { min: 10, max: 1 });
    await fails("random-number-generator", "", { min: 1, max: 3, count: 4, unique: true });
    await fails("random-number-generator", "", { count: 0 });
  });
  it("random colors have the right shape", async () => {
    (await run("random-color-generator", "", { count: 20 })).text!.split("\n").forEach((l) => expect(l).toMatch(/^#[0-9a-f]{6}$/));
    (await run("random-color-generator", "", { count: 5, format: "rgb" })).text!.split("\n").forEach((l) => expect(l).toMatch(/^rgb\(\d+, \d+, \d+\)$/));
    (await run("random-color-generator", "", { count: 5, format: "hsl" })).text!.split("\n").forEach((l) => expect(l).toMatch(/^hsl\(\d+, \d+%, \d+%\)$/));
    expect(B.randomColors(1, "hex", () => 0)).toEqual(["#000000"]);
    await fails("random-color-generator", "", { count: 0 });
  });
  it("random names have the right shape", async () => {
    const full = (await run("random-name-generator", "", { count: 30 })).text!.split("\n");
    expect(full).toHaveLength(30);
    full.forEach((n) => expect(n).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/));
    (await run("random-name-generator", "", { kind: "username", count: 30 })).text!.split("\n").forEach((n) => expect(n).toMatch(/^[a-z][a-z0-9_.]*$/));
    await fails("random-name-generator", "", { count: 500 });
  });
  it("random picker picks, shuffles and complains", async () => {
    const items = "a\nb\nc\nd";
    const p = (await run("random-picker", items, { count: 2 })).text!.split("\n").map((l) => l.replace(/^\d+\. /, ""));
    expect(p).toHaveLength(2); expect(new Set(p).size).toBe(2);
    p.forEach((x) => expect("abcd").toContain(x));
    const s = (await run("random-picker", items, { mode: "shuffle" })).text!.split("\n").map((l) => l.replace(/^\d+\. /, ""));
    expect([...s].sort()).toEqual(["a", "b", "c", "d"]);
    expect(B.shuffle([1, 2, 3, 4, 5]).sort()).toEqual([1, 2, 3, 4, 5]);
    await fails("random-picker", items, { count: 5 });
    await fails("random-picker", "  ");
  });
  it("dice and coins", async () => {
    expect(B.rollDice("2d6+3", seq(0, 5)).total).toBe(1 + 6 + 3);
    expect(B.formatRoll(B.rollDice("2d6+3", seq(0, 5)))).toBe("2d6+3: [1, 6] + 3 = 10");
    expect(B.rollDice("3coin", seq(0, 1, 1)).total).toBe(2);
    for (let i = 0; i < 100; i++) { const t = B.rollDice("d20").total; expect(t).toBeGreaterThanOrEqual(1); expect(t).toBeLessThanOrEqual(20); }
    const r = await run("dice-roller-coin-flip", "d20, coin, 4d6-1");
    expect(r.text!.split("\n")).toHaveLength(3);
    expect((await run("dice-roller-coin-flip", "")).text).toMatch(/^2d6: \[\d, \d\] = \d+$/);
    await fails("dice-roller-coin-flip", "d1");
    await fails("dice-roller-coin-flip", "banana");
    await fails("dice-roller-coin-flip", "500d6");
  });
});
