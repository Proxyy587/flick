import { describe, expect, it } from "vitest";
import { noopCtx } from "../util";
import { dataMoreTools } from "./data";
import { jsonPathQuery } from "./data-jsonpath";
import { niceTicks } from "./data-charts";
import { makeRng } from "./data-mock";

const tool = (id: string) => dataMoreTools.find((t) => t.id === id)!;
const defaults = (id: string) => Object.fromEntries(tool(id).options.map((o) => [o.key, o.default]));
async function run(id: string, text: string, opts: Record<string, string | number | boolean> = {}) {
  const r = await tool(id).run({ text }, { ...defaults(id), ...opts }, noopCtx());
  return { ...r, text: r.text ?? "", files: r.files ?? [], meta: r.meta ?? {} };
}
const fails = async (id: string, text: string, opts = {}) => {
  await expect(run(id, text, opts)).rejects.toThrow();
};

const CSV = "name,age,city\nAnn,30,Lisbon\nBob,25,Oslo\nAnn,30,Lisbon\nCy,,Rome\n";
const BOOKS = JSON.stringify({ store: { book: [{ title: "A", price: 8, cat: "x" }, { title: "B", price: 12, cat: "y" }, { title: "C", price: 5, cat: "x" }] } });

describe("catalog", () => {
  it("has unique ids and valid metadata", () => {
    const ids = dataMoreTools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(35);
    for (const t of dataMoreTools) { expect(t.description.length).toBeLessThan(100); expect(t.keywords.length).toBeGreaterThanOrEqual(3); }
  });
});

describe("csv-studio", () => {
  it("cleans, filters and sorts", async () => {
    const r = await run("csv-studio", CSV, { sort: "age", filter: "age notempty", dedupe: true, dropEmptyRows: true });
    expect(r.text).toContain("Removed: 0 empty, 1 duplicate, 1 filtered out");
    expect(r.files[0]!.name).toBe("cleaned.csv");
    expect(new TextDecoder().decode(r.files[0]!.bytes)).toBe("name,age,city\nBob,25,Oslo\nAnn,30,Lisbon\n");
  });
  it("rejects bad sort column", async () => fails("csv-studio", CSV, { sort: "nope" }));
});
describe("csv-analyzer", () => {
  it("reports types and stats", async () => {
    const r = await run("csv-analyzer", "n\n1\n2\n3\n4\n100\n");
    expect(r.text).toContain("[integer]");
    expect(r.text).toContain("outliers: 1 (100)");
  });
  it("needs input", async () => fails("csv-analyzer", " "));
});
describe("csv-cleaner", () => {
  it("renames, dedupes, drops empty columns", async () => {
    const r = await run("csv-cleaner", "a,b,c\n1, x ,\n1,x,\n", { rename: "a=id" });
    expect(r.text).toBe("id,b\n1,x");
  });
  it("rejects bad rename", async () => fails("csv-cleaner", CSV, { rename: "oops" }));
});
describe("csv-charts", () => {
  it("draws a bar chart and escapes labels", async () => {
    const r = await run("csv-charts", "label,v\n<b>&x,5\ny,10\n");
    const svg = new TextDecoder().decode(r.files[0]!.bytes);
    expect(svg).toContain("&lt;b&gt;&amp;x");
    expect(svg).not.toContain("<b>");
    expect(svg.startsWith("<svg")).toBe(true);
  });
  it("draws every type", async () => {
    const csv = "x,y\n1,2\n2,4\n3,9\n";
    for (const type of ["line", "pie", "histogram", "scatter"]) expect((await run("csv-charts", csv, { type })).files[0]!.bytes.length).toBeGreaterThan(200);
  });
  it("rejects non-numbers and negative pie", async () => {
    await fails("csv-charts", "a,b\nx,y\n");
    await fails("csv-charts", "a,b\nx,-1\ny,2\n", { type: "pie" });
  });
  it("niceTicks", () => expect(niceTicks(0, 97).ticks).toEqual([0, 20, 40, 60, 80, 100]));
});
describe("duplicate-row-finder", () => {
  it("counts and removes", async () => {
    expect((await run("duplicate-row-finder", CSV)).text).toContain("1 extra copy");
    expect((await run("duplicate-row-finder", CSV, { action: "remove" })).text).toBe("name,age,city\nAnn,30,Lisbon\nBob,25,Oslo\nCy,,Rome");
  });
  it("reports none", async () => expect((await run("duplicate-row-finder", "a\n1\n2\n")).text).toContain("No duplicate"));
});
describe("missing-value-analyzer", () => {
  it("counts empties", async () => {
    const r = await run("missing-value-analyzer", "a,b\n1,\n,NA\n3,4\n");
    expect(r.meta).toMatchObject({ missing: 3, rowsWithMissing: 2 });
  });
  it("needs input", async () => fails("missing-value-analyzer", ""));
});
describe("column-splitter / merger", () => {
  it("splits", async () => expect((await run("column-splitter", "full,id\nAnn Lee,1\nBo,2\n", { column: "full" })).text).toBe("full 1,full 2,id\nAnn,Lee,1\nBo,,2"));
  it("splitter bad column", async () => fails("column-splitter", CSV, { column: "zzz" }));
  it("merges", async () => expect((await run("column-merger", "a,b,c\n1,2,3\n", { columns: "a,c", sep: "-", name: "ac" })).text).toBe("ac,b\n1-3,2"));
  it("merger needs two", async () => fails("column-merger", CSV, { columns: "1" }));
});
describe("sort-filter-data", () => {
  it("filters and sorts numerically", async () => {
    const r = await run("sort-filter-data", "n,v\na,10\nb,9\nc,100\n", { sort: "v", desc: true, filter: "v >= 10" });
    expect(r.text).toBe("n,v\nc,100\na,10");
  });
  it("contains filter", async () => expect((await run("sort-filter-data", CSV, { filter: "city contains lis" })).meta.rowsOut).toBe(2));
  it("bad filter", async () => fails("sort-filter-data", CSV, { filter: "age ~~ 3" }));
});
describe("delimiter tools", () => {
  it("tsv to csv quotes", async () => expect((await run("tsv-to-csv", "a\tb\nx,y\t\"q\"\n")).text).toBe('a,b\n"x,y",q'));
  it("csv to tsv", async () => expect((await run("csv-to-tsv", 'a,b\n"x,y",2\n')).text).toBe("a\tb\nx,y\t2"));
  it("converter detects", async () => expect((await run("csv-delimiter-converter", "a;b\n1;2\n", { outDelimiter: "|" })).text).toBe("a|b\n1|2"));
  it("unclosed quote fails", async () => fails("tsv-to-csv", 'a\t"b\n'));
});
describe("csv-validator", () => {
  it("passes good csv", async () => expect((await run("csv-validator", "a,b\n1,2\n")).meta.valid).toBe("yes"));
  it("flags ragged and duplicate headers", async () => {
    const r = await run("csv-validator", "a,A\n1\n1,2,3\n");
    expect(r.text).toContain("appears in columns 1 and 2");
    expect(r.text).toContain("Record 2: has 1 value, expected 2");
  });
  it("reports parse errors", async () => expect((await run("csv-validator", 'a,b\n"x,2\n')).meta.valid).toBe("no"));
});
describe("csv-formatter", () => {
  it("quotes all with CRLF", async () => expect((await run("csv-formatter", "a, b\n1 ,2\n", { quote: "all", eol: "crlf" })).text).toBe('"a","b"\r\n"1","2"'));
  it("needs input", async () => fails("csv-formatter", ""));
});
describe("statistics", () => {
  it("statistics-calculator", async () => {
    const r = await run("statistics-calculator", "2 4 4 4 5 5 7 9");
    expect(r.text).toContain("Mean: 5");
    expect(r.text).toContain("Median: 4.5");
    expect(r.text).toContain("Mode: 4 (x3)");
    expect(r.text).toContain("Std deviation (population): 2");
  });
  it("outliers", async () => expect((await run("statistics-calculator", "1,2,3,4,5,100")).text).toContain("above 8.5): 100"));
  it("rejects words", async () => fails("statistics-calculator", "1 two 3"));
  it("std dev", async () => {
    const r = await run("standard-deviation-calculator", "2,4,4,4,5,5,7,9");
    expect(r.meta).toMatchObject({ population: "2" });
    expect(r.meta.sample).toBe("2.13809");
  });
  it("std dev single value", async () => expect((await run("standard-deviation-calculator", "5")).text).toContain("needs at least 2"));
  it("percentiles", async () => {
    const r = await run("percentile-calculator", "1 2 3 4 5", { percentiles: "25, 90" });
    expect(r.text).toContain("P25: 2");
    expect(r.text).toContain("P90: 4.6");
    expect(r.text).toContain("IQR (Q3 - Q1): 2");
  });
  it("bad percentile", async () => fails("percentile-calculator", "1 2", { percentiles: "150" }));
});
describe("json-validator", () => {
  it("valid", async () => expect((await run("json-validator", '{"a":[1]}')).meta.valid).toBe("yes"));
  it("exact line and column", async () => {
    const r = await run("json-validator", '{\n  "a": 1,\n  "b": ,\n}');
    expect(r.meta).toMatchObject({ valid: "no", line: 3, column: 8 });
  });
  it("trailing comma", async () => expect((await run("json-validator", '{"a":1,}')).meta).toMatchObject({ line: 1, column: 8 }));
  it("single quotes", async () => expect((await run("json-validator", "{'a':1}")).text).toContain("double quotes"));
});
describe("json-studio / viewer / schema", () => {
  it("formats", async () => expect((await run("json-studio", '{"a":1}')).text).toBe('{\n  "a": 1\n}'));
  it("csv and yaml", async () => {
    expect((await run("json-studio", '[{"a":1,"b":"x,y"}]', { mode: "csv" })).text).toBe('a,b\n1,"x,y"');
    expect((await run("json-studio", '{"a":[1]}', { mode: "yaml" })).text).toBe("a:\n  - 1\n");
  });
  it("summary", async () => expect((await run("json-studio", '{"a":[1,2],"b":null}', { mode: "summary" })).text).toContain("2 numbers"));
  it("invalid json errors with position", async () => fails("json-studio", '{"a":'));
  it("viewer tree", async () => expect((await run("json-viewer", '{"a":1,"b":[true]}')).text).toBe("$ {object, 2 keys}\n├─ a: 1\n└─ b [array, 1 item]\n   └─ [0]: true"));
  it("viewer depth limit", async () => expect((await run("json-viewer", '{"a":{"b":1}}', { depth: 1 })).text).toContain("a {object, 1 key} …"));
  it("schema", async () => {
    const s = JSON.parse((await run("json-schema-generator", '[{"id":1,"t":"x"},{"id":2.5}]')).text);
    expect(s.items.properties.id.type).toBe("number");
    expect(s.items.required).toEqual(["id"]);
    expect(s.$schema).toContain("draft-07");
  });
});
describe("json-diff", () => {
  it("ignores key order and lists changes", async () => {
    const r = await run("json-diff", '{"a":1,"b":{"x":1,"y":2}}\n---\n{"b":{"y":3,"x":1},"c":true,"a":1}');
    expect(r.text).toContain("~ $.b.y: 2 -> 3");
    expect(r.text).toContain("+ $.c: true");
    expect(r.meta).toMatchObject({ added: 1, changed: 1, removed: 0 });
  });
  it("identical", async () => expect((await run("json-diff", '{"a":1,"b":2}\n---\n{"b":2,"a":1}')).text).toContain("No differences"));
  it("two files", async () => {
    const f = (s: string) => ({ name: "x.json", type: "application/json", size: s.length, bytes: new TextEncoder().encode(s) });
    const r = await tool("json-diff").run({ files: [f('{"a":1}'), f('{"a":2}')] }, {}, noopCtx());
    expect(r.meta?.changed).toBe(1);
  });
  it("missing separator", async () => fails("json-diff", '{"a":1}'));
});
describe("json small tools", () => {
  it("minifier", async () => { const r = await run("json-minifier", '{\n  "a": 1\n}'); expect(r.text).toBe('{"a":1}'); expect(r.meta.saved).toBe("41.7%"); });
  it("minifier bad", async () => fails("json-minifier", "{a:1}"));
  it("sort keys deep", async () => expect((await run("json-sort-keys", '{"b":{"z":1,"a":2},"a":0}', { indent: "2" })).text).toBe('{\n  "a": 0,\n  "b": {\n    "a": 2,\n    "z": 1\n  }\n}'));
  it("sort keys shallow desc", async () => expect(Object.keys(JSON.parse((await run("json-sort-keys", '{"a":{"y":1,"x":1},"b":2}', { deep: false, desc: true })).text))).toEqual(["b", "a"]));
  it("flatten", async () => expect(JSON.parse((await run("json-flatten", '{"a":{"b":[1,{"c":2}]},"e":{}}')).text)).toEqual({ "a.b.0": 1, "a.b.1.c": 2, e: {} }));
  it("flatten brackets", async () => expect(Object.keys(JSON.parse((await run("json-flatten", '{"a":[1]}', { arrays: "bracket" })).text))).toEqual(["a[0]"]));
  it("flatten scalar fails", async () => fails("json-flatten", "5"));
  it("unflatten", async () => expect(JSON.parse((await run("json-unflatten", '{"a.b.0":1,"a.b.1":2,"c":3}')).text)).toEqual({ a: { b: [1, 2] }, c: 3 }));
  it("unflatten clash", async () => fails("json-unflatten", '{"a":1,"a.b":2}'));
  it("escape", async () => expect((await run("json-escape", 'say "hi"\nok')).text).toBe('"say \\"hi\\"\\nok"'));
  it("escape ascii no quotes", async () => expect((await run("json-escape", "é", { ascii: true, quotes: false })).text).toBe("\\u00e9"));
  it("unescape", async () => expect((await run("json-unescape", '"a\\nb \\"q\\" \\u00e9"')).text).toBe('a\nb "q" é'));
  it("unescape without quotes", async () => expect((await run("json-unescape", "a\\tb")).text).toBe("a\tb"));
  it("unescape bad", async () => fails("json-unescape", 'a\\qb'));
});
describe("jsonpath-tester", () => {
  const doc = JSON.parse(BOOKS);
  const vals = (p: string) => jsonPathQuery(doc, p).map((m) => m.value);
  it("wildcard", () => expect(vals("$.store.book[*].title")).toEqual(["A", "B", "C"]));
  it("filter", () => expect(vals("$.store.book[?(@.price<10)].title")).toEqual(["A", "C"]));
  it("filter and/or", () => {
    expect(vals("$.store.book[?(@.price<10 && @.cat=='x')].title")).toEqual(["A", "C"]);
    expect(vals("$.store.book[?(@.price>10 || @.title=='A')].title")).toEqual(["A", "B"]);
  });
  it("slice and negative index", () => {
    expect(vals("$.store.book[0:2].title")).toEqual(["A", "B"]);
    expect(vals("$.store.book[-1].title")).toEqual(["C"]);
    expect(vals("$.store.book[::2].title")).toEqual(["A", "C"]);
  });
  it("recursive descent and union", () => {
    expect(vals("$..price")).toEqual([8, 12, 5]);
    expect(vals("$.store.book[0,2].title")).toEqual(["A", "C"]);
    expect(vals("$.store['book'][0]['title']")).toEqual(["A"]);
  });
  it("tool output", async () => {
    const r = await run("jsonpath-tester", BOOKS, { path: "$..title" });
    expect(r.text).toContain("$['store']['book'][1]['title'] = \"B\"");
    expect(r.meta.matches).toBe(3);
  });
  it("no match and bad path", async () => {
    expect((await run("jsonpath-tester", BOOKS, { path: "$.nope" })).text).toBe("No matches.");
    await fails("jsonpath-tester", BOOKS, { path: "store" });
    await fails("jsonpath-tester", BOOKS, { path: "$.store.book[?(@.price ==)]" });
  });
});
describe("json-to-typescript", () => {
  it("makes interfaces", async () => {
    const r = await run("json-to-typescript", '{"id":1,"tags":["a"],"owner":{"name":"x"},"items":[{"n":1},{"n":2,"m":null}]}');
    expect(r.text).toContain("export interface Root {");
    expect(r.text).toContain("tags: string[];");
    expect(r.text).toContain("owner: Owner;");
    expect(r.text).toContain("items: Item[];");
    expect(r.text).toContain("m?: null;");
  });
  it("array root", async () => expect((await run("json-to-typescript", '[1,"a"]')).text).toBe("export type Root = (number | string)[];"));
  it("bad json", async () => fails("json-to-typescript", "[1,"));
});
describe("sql tools", () => {
  it("csv to sql", async () => {
    const r = await run("csv-to-sql-insert", "id,name,ok\n1,O'Neil,true\n2,,false\n", { table: "t" });
    expect(r.text).toBe(`CREATE TABLE "t" (\n  "id" BIGINT,\n  "name" TEXT,\n  "ok" BOOLEAN\n);\n\nINSERT INTO "t" ("id", "name", "ok") VALUES\n  (1, 'O''Neil', TRUE),\n  (2, NULL, FALSE);`);
  });
  it("csv mysql no create", async () => expect((await run("csv-to-sql-insert", "a\nx\\y\n", { dialect: "mysql", create: false })).text).toBe("INSERT INTO `my_table` (`a`) VALUES\n  ('x\\\\y');"));
  it("leading zeros stay text", async () => expect((await run("csv-to-sql-insert", "z\n02134\n", { dialect: "sqlite" })).text).toContain("'02134'"));
  it("csv to sql no rows", async () => fails("csv-to-sql-insert", "a,b\n"));
  it("blank table name", async () => fails("csv-to-sql-insert", "a\n1\n", { table: " " }));
  it("json to sql", async () => {
    const r = await run("json-to-sql-insert", '[{"a":1,"b":"x","c":1.5},{"a":2,"d":{"k":1}}]', { dialect: "sqlite", batch: 1 });
    expect(r.text).toContain('"a" INTEGER');
    expect(r.text).toContain('"c" REAL');
    expect(r.text).toContain(`INSERT INTO "my_table" ("a", "b", "c", "d") VALUES\n  (1, 'x', 1.5, NULL);`);
    expect(r.text).toContain(`'{"k":1}'`);
  });
  it("json to sql rejects non-objects", async () => fails("json-to-sql-insert", "[1,2]"));
});
describe("mock generators", () => {
  it("seeded rng is deterministic", () => { const a = makeRng(7), b = makeRng(7); expect([a.next(), a.next()]).toEqual([b.next(), b.next()]); });
  it("mock json shape, bounds, seed", async () => {
    const o = { schema: "id:id\nage:int(18,20)\nst:enum(a|b)\nmail:email\nok:bool", count: 25, seed: 5 };
    const rows = JSON.parse((await run("mock-json-generator", "", o)).text);
    expect(rows).toHaveLength(25);
    expect(rows[24].id).toBe(25);
    for (const r of rows) { expect(r.age).toBeGreaterThanOrEqual(18); expect(r.age).toBeLessThanOrEqual(20); expect(["a", "b"]).toContain(r.st); expect(r.mail).toMatch(/^[a-z]+\.[a-z]+\d+@example\.(com|org|net)$/); }
    expect((await run("mock-json-generator", "", o)).text).toBe(JSON.stringify(rows, null, 2));
  });
  it("mock json bad schema", async () => {
    await fails("mock-json-generator", "", { schema: "age:wat" });
    await fails("mock-json-generator", "", { schema: "justaname" });
    await fails("mock-json-generator", "", { schema: "a:id\na:id" });
    await fails("mock-json-generator", "", { count: 0 });
  });
  it("mock csv", async () => {
    const lines = (await run("mock-csv-generator", "", { schema: "n:name\nq:int(1,1)", count: 3 })).text.split("\n");
    expect(lines[0]).toBe("n,q");
    expect(lines).toHaveLength(4);
    expect(lines[1]!.endsWith(",1")).toBe(true);
  });
  it("mock data generator formats", async () => {
    const json = JSON.parse((await run("mock-data-generator", "", { count: 3 })).text);
    expect(json).toHaveLength(3);
    expect(Object.keys(json[0])).toContain("email");
    expect((await run("mock-data-generator", "", { dataset: "orders", format: "csv", count: 2 })).text.split("\n")[0]).toBe("id,customerId,product,quantity,price,status,orderedAt");
    expect((await run("mock-data-generator", "", { dataset: "products", format: "sql", count: 2 })).text).toContain('INSERT INTO "products"');
    const ts = (await run("mock-data-generator", "", { dataset: "users", format: "typescript", count: 2 })).text;
    expect(ts).toContain("export interface User {");
    expect(ts).toContain("export const users: User[] = [");
  });
  it("mock data generator unknown dataset", async () => fails("mock-data-generator", "", { dataset: "nope" }));
});
