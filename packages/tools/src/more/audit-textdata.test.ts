import { describe, expect, it } from "vitest";
import { noopCtx } from "../util";
import { textTools } from "../text";
import { textMoreTools } from "./text";
import { dataMoreTools } from "./data";

const all = [...textTools, ...textMoreTools, ...dataMoreTools];
async function run(id: string, text: string, opts: Record<string, string | number | boolean> = {}) {
  const t = all.find((x) => x.id === id)!;
  const defaults = Object.fromEntries(t.options.map((o) => [o.key, o.default]));
  const r = await t.run({ text }, { ...defaults, ...opts }, noopCtx());
  return { text: r.text ?? "", meta: r.meta ?? {} };
}
const out = async (id: string, text: string, opts = {}) => (await run(id, text, opts)).text;

describe("text tools", () => {
  it("builds identifiers without punctuation, and slugs for any script", async () => {
    expect(await out("case-converter", "Hello, World! don't HTTPServer")).toBe("helloWorldDontHttpServer");
    expect(await out("slug-generator", "Don't Stop: Straße")).toBe("dont-stop-strasse");
    expect(await out("slug-generator", "नमस्ते दुनिया")).toBe("नमस्ते-दुनिया");
  });
  it("does not treat ALL CAPS words as acronyms", async () => {
    expect(await out("title-case-converter", "THE QUICK FOX")).toBe("The Quick Fox");
    expect(await out("title-case-converter", "the NASA files")).toBe("The NASA Files");
  });
  it("counts sentences and lines sensibly, quickly on huge input", async () => {
    expect((await run("word-counter", "Pi is 3.14 - yes\n")).meta).toMatchObject({ words: 4, sentences: 1, lines: 1 });
    const t0 = Date.now();
    await run("word-counter", "a ".repeat(500_000));
    await run("extract-emails", "a".repeat(500_000));
    await run("smart-quotes-to-straight", "“a” ".repeat(100_000));
    expect(Date.now() - t0).toBeLessThan(5000);
  });
  it("keeps the final newline out of line operations", async () => {
    expect(await out("sort-lines", "b\na\n")).toBe("a\nb\n");
    expect(await out("reverse-lines", "a\r\nb\r\n")).toBe("b\na\n");
    expect(await out("line-numbers", "a\nb\n")).toBe("1. a\n2. b\n");
  });
  it("handles regex replacements and per-line anchors", async () => {
    expect(await out("find-replace", "abc", { find: "b", replace: "$1", regex: true })).toBe("a$1c");
    expect(await out("find-replace", "a\nb", { find: "^", replace: "- ", regex: true })).toBe("- a\n- b");
    expect(await out("find-replace", "ab", { find: "(a)", replace: "$12\\t$$", regex: true })).toBe("a2\t$b");
  });
  it("extracts clean URLs and numbers", async () => {
    expect(await out("extract-urls", "See http://x.com/a. (http://en.org/F_(b)).")).toBe("http://x.com/a\nhttp://en.org/F_(b)");
    expect(await out("extract-numbers", "2023-01-05 -3 .5")).toBe("2023\n01\n05\n-3\n.5");
  });
  it("leaves decimals, accents and entity-like names alone", async () => {
    expect(await out("line-numbers", "3.14 is pi\n2. two", { mode: "remove" })).toBe("3.14 is pi\ntwo");
    expect(await out("fancy-text-to-plain-text", "café")).toBe("café");
    expect(await out("fancy-text-to-plain-text", await out("bold-text-generator", "café"))).toBe("café");
    expect(await out("strip-html-tags", "<p>&constructor; caf&eacute;</p>")).toBe("&constructor; café");
    expect((await run("duplicate-word-finder", "At the end. End now.")).meta.doubles).toBe(0);
  });
  it("diffs documents that start with front matter", async () => {
    expect((await run("markdown-diff", "---\nt: 1\n---\nold\n---\n---\nt: 1\n---\nnew")).meta).toMatchObject({ added: 1, removed: 1 });
  });
});

describe("data tools", () => {
  const big = '{"id":9007199254740993,"s":"12345678901234567890"}';
  it("keeps every digit of long numbers", async () => {
    expect(await out("json-minifier", big)).toBe(big);
    expect(await out("json-sort-keys", big)).toContain('"id": 9007199254740993,');
    expect(await out("json-studio", big, { mode: "yaml" })).toContain("id: 9007199254740993\n");
    expect(await out("json-studio", big, { mode: "csv" })).toContain("9007199254740993,");
    const sql = await out("json-to-sql-insert", big);
    expect(sql).toContain('"id" BIGINT');
    expect(sql).toContain("(9007199254740993, '12345678901234567890')");
    expect((await run("sort-filter-data", "id\n9007199254740993\n9007199254740992\n", { filter: "id = 9007199254740993" })).meta.rowsOut).toBe(1);
  });
  it("treats prototype names as ordinary keys", async () => {
    expect(await out("json-unflatten", '{"__proto__.polluted":1,"constructor.x":2}')).toContain('"__proto__"');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(await out("json-flatten", '{"__proto__":{"a":1}}')).toContain('"__proto__.a": 1');
    expect(await out("json-flatten", "{}")).toBe("{}");
    await expect(run("json-flatten", '{"a.b":1,"a":{"b":2}}')).rejects.toThrow(/both get the key/);
    expect((await run("json-diff", '{}\n---\n{"constructor":1}')).meta).toMatchObject({ added: 1 });
    expect(await out("json-studio", '[{"a":1},{"constructor":2}]', { mode: "csv" })).toBe("a,constructor\n1,\n,2");
  });
  it("survives very large inputs", async () => {
    const csv = "n\n" + "1\n".repeat(300_000);
    expect((await run("csv-analyzer", csv)).meta.rows).toBe(300_000);
    expect((await run("statistics-calculator", "1 ".repeat(300_000))).meta.count).toBe(300_000);
    expect((await run("jsonpath-tester", JSON.stringify(Array(200_000).fill(1)), { path: "$..*", show: "values" })).meta.matches).toBe(200_000);
  });
  it("converts without editing the data", async () => {
    expect(await out("tsv-to-csv", "a\t\tc\n1\n")).toBe("a,,c\n1");
  });
  it("does not match empty or text cells with > or <", async () => {
    expect((await run("sort-filter-data", "age,x\n,1\nabc,2\n40,3\n", { filter: "age > 30" })).meta.rowsOut).toBe(1);
  });
  it("charts the first numeric column and skips blanks", async () => {
    const r = await run("csv-charts", 'name,city,sales\nA,x,"$1,200"\nB,y,\n');
    expect(r.text).toContain('"sales by name"');
    expect(r.text).toContain("Skipped 1 row");
  });
  it("words things properly", async () => {
    expect(await out("jsonpath-tester", "[1,2]")).toMatch(/^2 matches/);
    expect(await out("statistics-calculator", "5")).not.toContain("NaN");
    expect(await out("json-unescape", "  hi\\n")).toBe("  hi\n");
  });
});
