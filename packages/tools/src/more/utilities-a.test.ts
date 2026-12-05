import { describe, expect, it } from "vitest";
import { ToolError } from "@gizmobit/core";
import { noopCtx } from "../util";
import { utilitiesATools } from "./utilities-a";

const byId = new Map(utilitiesATools.map((t) => [t.id, t]));
const run = (id: string, text?: string, opts: Record<string, string | number | boolean> = {}) => {
  const t = byId.get(id);
  if (!t) throw new Error("missing tool " + id);
  const o = Object.fromEntries(t.options.map((f) => [f.key, f.default]));
  return t.run({ text }, { ...o, ...opts }, noopCtx());
};
const text = async (id: string, t?: string, o = {}) => (await run(id, t, o)).text!;
const fails = (id: string, t?: string, o = {}) => expect(run(id, t, o)).rejects.toBeInstanceOf(ToolError);

describe("registry", () => {
  it("has unique ids and honest metadata", () => {
    expect(byId.size).toBe(utilitiesATools.length);
    for (const t of utilitiesATools) {
      expect(t.description.length).toBeLessThan(100);
      expect(t.keywords.length).toBeGreaterThanOrEqual(3);
      expect(t.category).toBe("utilities");
      expect(t.processing).toBe("local");
    }
  });
});

describe("scientific calculators", () => {
  it("evaluates with precedence, functions and constants", async () => {
    expect(await text("scientific-calculator", "2+3*4^2")).toBe("50");
    expect(await text("scientific-calculator", "-2^2")).toBe("-4");
    expect(await text("scientific-calculator", "sin(30)")).toBe("0.5");
    expect(await text("scientific-calculator", "sin(pi/2)", { angle: "rad" })).toBe("1");
    expect(await text("scientific-calculator", "5!")).toBe("120");
    expect(await text("scientific-calculator", "ncr(5,2)+npr(5,2)")).toBe("30");
    expect(await text("scientific-calculator", "log(1000)+ln(e)")).toBe("4");
    expect(await text("scientific-calculator", "0.1+0.2")).toBe("0.3");
  });
  it("rejects bad input and never evals", async () => {
    await fails("scientific-calculator", "1/0");
    await fails("scientific-calculator", "sqrt(-1)");
    await fails("scientific-calculator", "2+");
    await fails("scientific-calculator", "process.exit()");
    await fails("scientific-calculator", "(1+2");
    await fails("scientific-calculator", "");
  });
  it("pro keeps a history with ans and variables", async () => {
    const r = await text("scientific-calculator-pro", "x = 6\nx * 7\nans / 2\n1/0");
    const l = r.split("\n");
    expect(l[0]).toBe("1: x = 6 = 6");
    expect(l[1]).toBe("2: x * 7 = 42");
    expect(l[2]).toBe("3: ans / 2 = 21");
    expect(l[3]).toContain("error");
    await fails("scientific-calculator-pro", "   ");
  });
});

describe("unit converters", () => {
  it("length, weight, speed, area, volume", async () => {
    expect(await text("length-converter", "1", { from: "km", to: "mi" })).toBe("1 km = 0.6213711922 mi");
    expect(await text("weight-converter", "1", { from: "kg", to: "lb" })).toBe("1 kg = 2.204622622 lb");
    expect(await text("speed-converter", "100", { from: "kmh", to: "mph" })).toContain("62.13711922 mph");
    expect(await text("area-converter", "1", { from: "acre", to: "m2" })).toBe("1 ac = 4046.856422 m²");
    expect(await text("volume-converter", "1", { from: "gal", to: "l" })).toBe("1 gal = 3.785411784 L");
    expect((await text("length-converter", "1", { to: "all" })).split("\n").length).toBeGreaterThan(8);
  });
  it("bytes handles decimal and binary", async () => {
    expect(await text("bytes-converter", "1", { from: "GiB", to: "GB" })).toBe("1 GiB = 1.073741824 GB");
    expect(await text("bytes-converter", "1", { from: "B", to: "bit" })).toBe("1 B = 8 bit");
  });
  it("converters reject non-numbers", async () => {
    await fails("length-converter", "abc");
    await fails("bytes-converter", "");
  });
  it("temperature", async () => {
    expect(await text("temperature-converter", "100", { from: "C", to: "F" })).toBe("100 °C = 212 °F");
    expect(await text("temperature-converter", "0", { from: "K", to: "C" })).toBe("0 K = -273.15 °C");
    await fails("temperature-converter", "-300", { from: "C", to: "F" });
  });
});

describe("percentages and ratios", () => {
  it("percentage calculator modes", async () => {
    expect(await text("percentage-calculator", "", { mode: "of", a: 15, b: 200 })).toBe("15% of 200 = 30");
    expect(await text("percentage-calculator", "", { mode: "what", a: 30, b: 200 })).toBe("30 is 15% of 200");
    expect(await text("percentage-calculator", "", { mode: "increase", a: 10, b: 50 })).toContain("= 55");
    expect(await text("percentage-calculator", "", { mode: "diff", a: 50, b: 75 })).toContain("40%");
    await fails("percentage-calculator", "", { mode: "what", a: 1, b: 0 });
  });
  it("percentage change", async () => {
    const r = await text("percentage-change-calculator", "", { from: 50, to: 75 });
    expect(r).toContain("increase of 50%");
    expect(r).toContain("-33.333333%");
    await fails("percentage-change-calculator", "", { from: 0, to: 5 });
  });
  it("ratio simplify and solve", async () => {
    expect(await text("ratio-calculator", "8:12")).toContain("simplifies to  2 : 3");
    expect(await text("ratio-calculator", "1.5:4.5")).toContain("1 : 3");
    expect(await text("ratio-calculator", "16:9:4")).toContain("16 : 9 : 4");
    expect(await text("ratio-calculator", "", { mode: "solve", a: 2, b: 3, c: 10 })).toContain("X = 15");
    await fails("ratio-calculator", "5");
    await fails("ratio-calculator", "", { mode: "simplify" });
  });
  it("proportion", async () => {
    expect(await text("proportion-calculator", "", { a: "2", b: "3", c: "4", d: "x" })).toContain("x = 6");
    expect(await text("proportion-calculator", "", { a: "x", b: "3", c: "4", d: "6" })).toContain("x = 2");
    await fails("proportion-calculator", "", { a: "1", b: "2", c: "3", d: "4" });
  });
});

describe("finance", () => {
  it("compound interest textbook value", async () => {
    const r = await text("compound-interest-calculator", "", { principal: 1000, rate: 5, years: 10, freq: "1", contrib: 0 });
    expect(r).toContain("1,628.89");
    expect(r).toContain("Year");
    const c = await text("compound-interest-calculator", "", { principal: 0, rate: 0, years: 2, freq: "12", contrib: 100 });
    expect(c).toContain("2,400.00");
    await fails("compound-interest-calculator", "", { years: 0 });
  });
  it("CAGR", async () => {
    expect(await text("cagr-calculator", "", { start: 100, end: 200, years: 10 })).toContain("7.18%");
    await fails("cagr-calculator", "", { start: 0 });
  });
  it("loan, EMI and mortgage", async () => {
    const l = await text("loan-calculator", "", { amount: 200000, rate: 6, term: 30, unit: "years", sched: "monthly" });
    expect(l).toContain("1,199.10");
    expect(l.split("\n").filter((x) => /^\d+\s/.test(x))).toHaveLength(360);
    expect(l.trim().split("\n").pop()).toMatch(/0\.00$/);
    expect(await text("emi-calculator", "", { amount: 100000, rate: 12, term: 12, unit: "months" })).toContain("8,884.88");
    expect(await text("mortgage-calculator", "", { price: 300000, down: 60000, rate: 6, years: 30, tax: 3600 })).toContain("1,438.92");
    await fails("loan-calculator", "", { amount: 0 });
    await fails("mortgage-calculator", "", { price: 100, down: 100 });
  });
  it("discount, tip, split bill", async () => {
    const d = await text("discount-calculator", "", { price: 100, discounts: "20, 10" });
    expect(d).toContain("72.00");
    expect(d).toContain("28.00%");
    await fails("discount-calculator", "", { discounts: "150" });
    const t = await text("tip-calculator", "", { bill: 80, pct: 15, people: 4 });
    expect(t).toContain("12.00");
    expect(t).toContain("23.00");
    await fails("tip-calculator", "", { people: 0 });
    const s = await text("split-bill-calculator", "", { subtotal: 100, tax: 10, tip: 20, people: 3 });
    expect(s).toContain("130.00");
    expect(s).toContain("Person 1  43.34");
    expect(s).toContain("Person 3  43.33");
    await fails("split-bill-calculator", "", { people: 0 });
  });
  it("simple interest, SIP, inflation, savings goal, rule of 72", async () => {
    expect(await text("simple-interest-calculator", "", { principal: 5000, rate: 6, years: 3 })).toContain("5,900.00");
    expect(await text("simple-interest-calculator", "", { rate: -1 }).catch((e) => e)).toBeInstanceOf(ToolError);
    expect(await text("sip-calculator", "", { monthly: 5000, rate: 12, years: 10 })).toMatch(/1,161,69\d\.\d\d/);
    await fails("sip-calculator", "", { monthly: 0 });
    expect(await text("inflation-calculator", "", { amount: 100, rate: 3, years: 10 })).toContain("134.39");
    expect(await text("inflation-calculator", "", { amount: 100, rate: 3, years: 10, mode: "power" })).toContain("74.41");
    expect(await text("savings-goal-calculator", "", { goal: 12000, current: 0, rate: 0, years: 1 })).toContain("1,000.00");
    expect(await text("savings-goal-calculator", "", { goal: 100000, current: 0, rate: 5, years: 10 })).toMatch(/64[34]\.\d\d/);
    await fails("savings-goal-calculator", "", { goal: 0 });
    expect(await text("rule-of-72-calculator", "", { mode: "years", value: 8 })).toContain("9.00 years");
    expect(await text("rule-of-72-calculator", "", { mode: "rate", value: 6 })).toContain("12.00%");
    await fails("rule-of-72-calculator", "", { value: 0 });
  });
  it("unit price comparison", async () => {
    const r = await text("unit-price-comparison", "Big, 3.00, 1kg\nSmall, 1.00, 250 g");
    expect(r).toContain("Best value: Big");
    expect(r).toContain("0.3");
    await fails("unit-price-comparison", "Only, 1, 1kg");
    await fails("unit-price-comparison", "A, 1, 1kg\nB, 1, 1l");
  });
  it("VAT add and remove", async () => {
    expect(await text("vat-gst-sales-tax-calculator", "", { amount: 100, rate: 18, mode: "add" })).toContain("118.00");
    const r = await text("vat-gst-sales-tax-calculator", "", { amount: 118, rate: 18, mode: "remove" });
    expect(r).toMatch(/without tax\s+100\.00/);
    expect(r).toMatch(/\(18%\)\s+18\.00/);
    await fails("vat-gst-sales-tax-calculator", "", { amount: -5 });
  });
});

describe("resolution and statistics", () => {
  it("resolution", async () => {
    const r = await text("resolution-calculator", "", { w: 1920, h: 1080, diag: 24 });
    expect(r).toContain("2.07");
    expect(r).toContain("16:9");
    expect(r).toContain("91.79 PPI");
    await fails("resolution-calculator", "", { w: 0 });
  });
  it("average and weighted average", async () => {
    const r = await text("average-calculator", "1, 2, 2, 3, 4");
    expect(r).toMatch(/Mean\s+2\.4/);
    expect(r).toMatch(/Median\s+2\n/);
    expect(r).toMatch(/Mode\s+2\n/);
    await fails("average-calculator", "1, x");
    await fails("average-calculator", "");
    expect(await text("weighted-average-calculator", "90, 3\n80, 2")).toMatch(/Weighted average\s+86/);
    await fails("weighted-average-calculator", "90");
    await fails("weighted-average-calculator", "90, 0");
  });
});

describe("number theory", () => {
  it("prime checker", async () => {
    const r = await text("prime-number-checker", "100");
    expect(r).toContain("2^2 x 5^2");
    expect(r).toContain("Next prime: 101");
    expect(await text("prime-number-checker", "97")).toContain("97 is a prime number");
    expect(await text("prime-number-checker", "600851475143")).toContain("71 x 839 x 1471 x 6857");
    expect(await text("prime-number-checker", "170141183460469231731687303715884105727")).toContain("prime");
    await fails("prime-number-checker", "1");
    await fails("prime-number-checker", "12.5");
  });
  it("gcd and lcm", async () => {
    const r = await text("gcd-lcm-calculator", "12 18");
    expect(r).toMatch(/GCD \(HCF\)\s+6/);
    expect(r).toMatch(/LCM\s+36/);
    await fails("gcd-lcm-calculator", "5");
    await fails("gcd-lcm-calculator", "0 5");
  });
  it("factorial is exact", async () => {
    expect((await run("factorial-calculator", "20")).text).toBe("2432902008176640000");
    expect((await run("factorial-calculator", "0")).text).toBe("1");
    expect((await run("factorial-calculator", "9", { kind: "double" })).text).toBe("945");
    expect((await run("factorial-calculator", "100")).meta?.digits).toBe(158);
    await fails("factorial-calculator", "-1");
    await fails("factorial-calculator", "5001");
  });
  it("exponent and root", async () => {
    expect(await text("exponent-root-calculator", "", { a: "2", b: "100" })).toBe("2 ^ 100 = 1267650600228229401496703205376");
    expect(await text("exponent-root-calculator", "", { a: "27", b: "3", mode: "root" })).toBe("The 3-th root of 27 = 3");
    await fails("exponent-root-calculator", "", { a: "-4", b: "2", mode: "root" });
    await fails("exponent-root-calculator", "", { a: "x" });
  });
  it("logarithm", async () => {
    expect(await text("logarithm-calculator", "", { x: 8, base: "2" })).toContain("= 3\n");
    expect(await text("logarithm-calculator", "", { x: 1000, base: "10" })).toContain("= 3\n");
    await fails("logarithm-calculator", "", { x: 0 });
    await fails("logarithm-calculator", "", { x: 5, base: "1" });
  });
  it("modulo", async () => {
    const r = await text("modulo-calculator", "", { a: "-7", n: "3" });
    expect(r).toContain("-7 mod 3 = 2");
    expect(r).toContain("remainder (like % in code): -1");
    expect(await text("modulo-calculator", "", { a: "5.5", n: "2" })).toContain("= 1.5");
    await fails("modulo-calculator", "", { a: "5", n: "0" });
  });
  it("quadratic", async () => {
    const r = await text("quadratic-equation-solver", "", { a: 1, b: -3, c: 2 });
    expect(r).toMatch(/x1\s+2/);
    expect(r).toMatch(/x2\s+1/);
    const c = await text("quadratic-equation-solver", "", { a: 1, b: 0, c: 1 });
    expect(c).toContain("1i");
    expect(c).toContain("-1i");
    await fails("quadratic-equation-solver", "", { a: 0 });
  });
  it("fractions", async () => {
    const r = await text("fraction-calculator", "", { a: "1/2", op: "+", b: "3/4" });
    expect(r).toContain("= 5/4");
    expect(r).toContain("Mixed number: 1 1/4");
    expect(r).toContain("Decimal: 1.25");
    expect(await text("fraction-calculator", "", { a: "1 1/2", op: "*", b: "0.5" })).toContain("= 3/4");
    expect(await text("fraction-calculator", "", { a: "1/3", op: "-", b: "1/2" })).toContain("= -1/6");
    await fails("fraction-calculator", "", { a: "1/2", op: "/", b: "0" });
    await fails("fraction-calculator", "", { a: "1/0", op: "+", b: "1" });
    await fails("fraction-calculator", "", { a: "abc" });
  });
});

describe("words and numerals", () => {
  it("roman numerals both ways", async () => {
    expect(await text("roman-numeral-converter", "1994")).toBe("MCMXCIV");
    expect(await text("roman-numeral-converter", "MMXXIV")).toBe("2024");
    expect(await text("roman-numeral-converter", "3999\nIV")).toBe("MMMCMXCIX\n4");
    await fails("roman-numeral-converter", "4000");
    await fails("roman-numeral-converter", "IIII");
    await fails("roman-numeral-converter", "hello");
  });
  it("number to words", async () => {
    expect(await text("number-to-words-converter", "1234567")).toBe("one million two hundred thirty-four thousand five hundred sixty-seven");
    expect(await text("number-to-words-converter", "101", { british: true })).toBe("one hundred and one");
    expect(await text("number-to-words-converter", "1001", { british: true })).toBe("one thousand and one");
    expect(await text("number-to-words-converter", "-0.25")).toBe("minus zero point two five");
    expect(await text("number-to-words-converter", "1000000000000")).toBe("one trillion");
    expect(await text("number-to-words-converter", "0")).toBe("zero");
    await fails("number-to-words-converter", "12abc");
    await fails("number-to-words-converter", "1" + "0".repeat(70));
  });
  it("amount in words", async () => {
    expect(await text("amount-in-words-cheque-writer", "1234.56")).toBe("One Thousand Two Hundred Thirty-Four Dollars And Fifty-Six Cents Only");
    expect(await text("amount-in-words-cheque-writer", "$1,234.56", { style: "cheque", only: false, title: false })).toBe("One thousand two hundred thirty-four and 56/100 dollars");
    expect(await text("amount-in-words-cheque-writer", "1", { only: false, title: false })).toBe("One dollar");
    expect(await text("amount-in-words-cheque-writer", "0.5", { only: false, title: false })).toBe("Fifty cents");
    expect(await text("amount-in-words-cheque-writer", "10.005", { style: "cheque", title: false, only: false })).toBe("Ten and 01/100 dollars");
    expect(await text("amount-in-words-cheque-writer", "12500000", { currency: "INR", indian: true, only: false, title: false })).toBe("One crore twenty-five lakh rupees");
    await fails("amount-in-words-cheque-writer", "abc");
    await fails("amount-in-words-cheque-writer", "-5");
  });
});

describe("health, dates and travel", () => {
  it("BMI", async () => {
    const r = await text("bmi-calculator", "", { weight: 70, height: 175 });
    expect(r).toContain("BMI 22.9: Healthy weight");
    expect(await text("bmi-calculator", "", { units: "imperial", weight: 200, height: 70 })).toContain("BMI 28.7: Overweight");
    await fails("bmi-calculator", "", { weight: 0 });
    await fails("bmi-calculator", "", { height: 5 });
  });
  it("TDEE (Mifflin-St Jeor)", async () => {
    const r = await text("calorie-calculator-tdee", "", { sex: "male", age: 30, weight: 80, height: 180, activity: "1.375" });
    expect(r).toMatch(/BMR\)\s+1780 kcal/);
    expect(r).toMatch(/TDEE\)\s+2448 kcal/);
    const f = await text("calorie-calculator-tdee", "", { sex: "female", age: 30, weight: 60, height: 165, activity: "1.2" });
    expect(f).toMatch(/BMR\)\s+1320 kcal/);
    await fails("calorie-calculator-tdee", "", { weight: -1 });
  });
  it("age calculator with a fixed date", async () => {
    const r = await text("age-calculator", "", { birth: "1990-05-15", asOf: "2024-03-10" });
    expect(r).toContain("33 years, 9 months, 24 days");
    expect(r).toContain("Wednesday");
    expect(r).toContain("15 May 2024, in 66 days (turning 34)");
    expect(await text("age-calculator", "", { birth: "2000-03-10", asOf: "2024-03-10" })).toContain("Today (turning 24)");
    await fails("age-calculator", "", { birth: "2030-01-01", asOf: "2024-01-01" });
    await fails("age-calculator", "", { birth: "2023-02-30" });
    await fails("age-calculator", "", { birth: "yesterday" });
  });
  it("fuel cost", async () => {
    const r = await text("fuel-cost-calculator", "", { mode: "l100", distance: 500, eff: 8, price: 1.5 });
    expect(r).toContain("40.00 L");
    expect(r).toContain("60.00");
    expect(await text("fuel-cost-calculator", "", { mode: "mpgus", distance: 300, eff: 30, price: 4 })).toContain("40.00");
    expect(await text("fuel-cost-calculator", "", { mode: "kml", distance: 100, eff: 10, price: 2, round: true })).toContain("40.00");
    await fails("fuel-cost-calculator", "", { eff: 0 });
  });
  it("electricity cost", async () => {
    const r = await text("electricity-cost-calculator", "", { watts: 100, hours: 10, rate: 0.15 });
    expect(r).toMatch(/30 days\s+30\s+4\.50/);
    expect(r).toMatch(/365 days\s+365\s+54\.75/);
    await fails("electricity-cost-calculator", "", { watts: 0 });
  });
  it("running pace", async () => {
    const r = await text("running-pace-calculator", "", { distance: 10, unit: "km", time: "50:00" });
    expect(r).toMatch(/Pace per km\s+5:00/);
    expect(r).toMatch(/Pace per mile\s+8:03/);
    expect(r).toContain("12.00 km/h");
    expect(r).toMatch(/Marathon\s+3:(49|50)/);
    await fails("running-pace-calculator", "", { time: "fast" });
    await fails("running-pace-calculator", "", { distance: 0 });
  });
});
