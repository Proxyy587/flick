import { describe, expect, it } from "vitest";
import { cleanLangs, combine, confidenceLabel, countWords, langByCode, MAX_LANGS, OCR_LANGS, otsu, prepare, stemOf, stretchLevels, targetScale, tidyText, toGray, wordBoxes } from "./ocr-lib";

describe("languages", () => {
  it("has unique codes and every code is a simple Tesseract code", () => {
    expect(new Set(OCR_LANGS.map((l) => l.code)).size).toBe(OCR_LANGS.length);
    for (const l of OCR_LANGS) expect(l.code).toMatch(/^[a-z_]{3,7}$/);
    expect(OCR_LANGS[0]!.code).toBe("eng");
  });
  it("cleanLangs drops unknown and duplicate codes, caps the count and never returns empty", () => {
    expect(cleanLangs(["hin", "xx", "hin", "eng"])).toEqual(["hin", "eng"]);
    expect(cleanLangs([])).toEqual(["eng"]);
    expect(cleanLangs(["xx"])).toEqual(["eng"]);
    expect(cleanLangs(["eng", "hin", "spa", "fra", "deu"])).toHaveLength(MAX_LANGS);
    expect(langByCode("hin")?.name).toBe("Hindi");
  });
});

describe("targetScale", () => {
  it("enlarges small pictures, keeps normal ones and shrinks huge ones", () => {
    expect(targetScale(500, 300)).toBeCloseTo(3, 5);            // capped at 3x
    expect(targetScale(1000, 800)).toBeCloseTo(2, 5);
    expect(targetScale(2400, 1600)).toBe(1);
    expect(targetScale(8000, 6000)).toBeCloseTo(0.5, 5);
    expect(targetScale(0, 0)).toBe(1);
  });
});

describe("picture clean-up", () => {
  const px = (...v: [number, number, number, number][]) => new Uint8ClampedArray(v.flat());
  it("toGray uses luma and treats transparent as white", () => {
    expect([...toGray(px([255, 0, 0, 255], [0, 0, 0, 255], [10, 10, 10, 0]))]).toEqual([76, 0, 255]);
  });
  it("stretchLevels spreads a dim picture over the full range and leaves a flat one alone", () => {
    const dim = new Uint8Array(1000).map((_, i) => (i % 2 ? 120 : 80)), out = stretchLevels(dim);
    expect(Math.min(...out)).toBe(0); expect(Math.max(...out)).toBe(255);
    const flat = new Uint8Array(100).fill(130); expect([...stretchLevels(flat)]).toEqual([...flat]);
  });
  it("otsu finds a threshold between ink and paper", () => {
    const g = new Uint8Array(200).map((_, i) => (i < 100 ? 30 : 220)), t = otsu(g);
    expect(t).toBeGreaterThanOrEqual(30); expect(t).toBeLessThan(220);
  });
  it("prepare does nothing when every option is off, and makes pure black and white when asked", () => {
    const a = px([200, 10, 10, 255], [250, 250, 250, 255]), keep = a.slice();
    prepare(a, { grayscale: false, levels: false, blackWhite: false }); expect([...a]).toEqual([...keep]);
    const b = px([20, 20, 20, 255], [240, 240, 240, 255], [30, 30, 30, 255], [250, 250, 250, 255]);
    prepare(b, { grayscale: true, levels: true, blackWhite: true });
    for (let i = 0; i < 4; i++) { const v = b[i * 4]!; expect([0, 255]).toContain(v); expect(b[i * 4 + 3]).toBe(255); }
    expect(b[0]).toBe(0); expect(b[4]).toBe(255);
  });
});

describe("tidyText", () => {
  it("normalises newlines, trailing spaces and blank runs", () => { expect(tidyText("a  \r\nb\n\n\n\nc\f", { joinLines: false, fixHyphens: false })).toBe("a\nb\n\nc"); });
  it("joins wrapped lines inside paragraphs only", () => { expect(tidyText("one\ntwo\n\nthree\nfour", { joinLines: true, fixHyphens: false })).toBe("one two\n\nthree four"); });
  it("removes a hyphen at a line break only before a lower-case letter", () => {
    expect(tidyText("exam-\nple and Anglo-\nSaxon", { joinLines: false, fixHyphens: true })).toBe("example and Anglo-\nSaxon");
  });
  it("joins CJK lines without spaces", () => { expect(tidyText("你好\n世界", { joinLines: true, fixHyphens: false, cjk: true })).toBe("你好世界"); });
  it("handles empty input", () => { expect(tidyText("", { joinLines: true, fixHyphens: true })).toBe(""); });
});

describe("combine, labels and words", () => {
  it("combines pages with or without markers and skips empty pages", () => {
    const p = [{ name: "a.png", text: "one" }, { name: "b.png", text: " " }, { name: "c.png", text: "three" }];
    expect(combine(p, false)).toBe("one\n\nthree");
    expect(combine(p, true)).toBe("--- a.png ---\none\n\n--- c.png ---\nthree");
    expect(combine([{ name: "a", text: "solo" }], false)).toBe("solo");
  });
  it("labels confidence", () => { expect([confidenceLabel(95), confidenceLabel(70), confidenceLabel(40)]).toEqual(["High", "Medium", "Low"]); });
  it("counts words and finds stems", () => { expect(countWords("  a b\n c ")).toBe(3); expect(countWords("")).toBe(0); expect(stemOf("scan.final.PNG")).toBe("scan.final"); expect(stemOf(".png")).toBe("text"); });
  it("wordBoxes flattens blocks and skips empty words", () => {
    const b = [{ paragraphs: [{ lines: [{ words: [{ text: "Hi", confidence: 90, bbox: { x0: 1, y0: 2, x1: 3, y1: 4 } }, { text: " ", confidence: 10, bbox: { x0: 0, y0: 0, x1: 0, y1: 0 } }] }] }] }];
    expect(wordBoxes(b)).toEqual([{ text: "Hi", conf: 90, x0: 1, y0: 2, x1: 3, y1: 4 }]);
    expect(wordBoxes(null)).toEqual([]);
  });
});
