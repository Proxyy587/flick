import { describe, expect, it } from "vitest";
import { exampleFile, noopCtx, registry } from "../index";
import { LAYOUT_OF } from "./layouts";
import { leadOf, looksLikeCode, readReport, type Block } from "./report";

const flat = (b: Block): string => [b.title ?? "", ...(b.kind === "rows" ? b.rows.flat() : b.kind === "marks" ? b.marks.flatMap((m) => [m.word, m.text, m.detail ?? ""]) : b.kind === "table" ? [...(b.head ?? []), ...b.rows.flat()] : b.lines)].join(" ");
const bare = (s: string) => s.replace(/[\s:=]/g, "");
describe("reading a text answer back", () => {
  it("finds the answer, its label and the details", () => {
    const { lead, rest } = leadOf(readReport("Monthly payment     396.02\nTotal interest      3,761.48\n\nPayments are rounded to the cent."));
    expect(lead).toEqual({ label: "Monthly payment", value: "396.02" }); expect(rest).toEqual([{ kind: "rows", rows: [["Total interest", "3,761.48"]] }, { kind: "lines", lines: ["Payments are rounded to the cent."] }]);
  });
  it("takes the row a tool names instead of the first", () => { const { lead, rest } = leadOf(readReport("Count: 10\nSum: 166\nMean: 16.6"), "mean"); expect(lead).toEqual({ label: "Mean", value: "16.6" }); expect(rest).toEqual([{ kind: "rows", rows: [["Count", "10"], ["Sum", "166"]] }]); });
  it("reads pass and fail lists, tables and conversions", () => {
    expect(readReport("OK       ABCPE1234F  Individual\nINVALID  ABCDE12345  Wrong shape")).toEqual([{ kind: "marks", marks: [{ tone: "good", word: "OK", text: "ABCPE1234F", detail: "Individual" }, { tone: "bad", word: "INVALID", text: "ABCDE12345", detail: "Wrong shape" }] }]);
    expect(readReport("Period    Energy   Cost\nDay            1   0.15\n30 days       30   4.50")[0]).toMatchObject({ kind: "table", head: ["Period", "Energy", "Cost"] });
    expect(readReport("5 km = 3.1 mi\n10 km = 6.2 mi")).toEqual([{ kind: "rows", rows: [["5 km", "3.1 mi"], ["10 km", "6.2 mi"]] }]);
  });
  it("loses no word of any example", async () => {
    let seen = 0;
    for (const t of registry.all()) {
      if (LAYOUT_OF[t.id] !== "calculator" && LAYOUT_OF[t.id] !== "check") continue; const ex = t.example ?? {};
      try {
        const files = await Promise.all((ex.file ? [ex.file].flat() : []).map(exampleFile)), out = await t.run({ text: ex.text, files: files.length ? files : undefined }, { ...Object.fromEntries(t.options.map((f) => [f.key, f.default])), ...ex.options }, noopCtx());
        if (!out.text || looksLikeCode(out.text)) continue; seen++; expect(bare(readReport(out.text).map(flat).join(" ")), t.id).toBe(bare(out.text));
      } catch (e) { if (/expected/.test((e as Error).message)) throw e; /* needs a browser */ }
    }
    expect(seen).toBeGreaterThan(120);
  }, 60_000);
  it("reads figures lined up in columns, with a long label and a closing sentence", () => {
    const b = readReport("Resting burn (BMR)       1780 kcal/day\nLose about 0.5 kg (1 lb) 1948 kcal/day\nMaintenance              2448 kcal/day\nThis is an estimate."); expect(b.map((x) => x.kind)).toEqual(["rows", "lines"]); expect((b[0] as { rows: string[][] }).rows[1]).toEqual(["Lose about 0.5 kg (1 lb)", "1948 kcal/day"]);
  });
});
