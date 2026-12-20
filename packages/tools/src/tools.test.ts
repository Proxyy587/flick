import { describe, expect, it } from "vitest";
import { ToolError } from "@flick/core";
import { registry, noopCtx } from "./index";
import { parseCsv, lineDiff } from "./developer";
import { convertCase, slug } from "./text";
import { convertUnit, parseColor } from "./utilities";
import { encryptText, decryptText } from "./security";

const run = (id: string, text: string | undefined, opts: Record<string, string | number | boolean> = {}) => {
  const t = registry.get(id)!;
  const o = Object.fromEntries(t.options.map((f) => [f.key, f.default]));
  return t.run({ text }, { ...o, ...opts }, noopCtx());
};
const fails = (id: string, text: string | undefined, opts = {}) => expect(run(id, text, opts)).rejects.toBeInstanceOf(ToolError);

describe("registry", () => {
  it("has unique, valid tools with descriptions and a category", () => {
    expect(registry.all().length).toBeGreaterThanOrEqual(31);
    for (const t of registry.all()) { expect(t.description.length).toBeGreaterThan(10); expect(t.keywords.length).toBeGreaterThan(0); }
  });
});

describe("developer tools", () => {
  it("json formatter formats, minifies, sorts, validates and rejects bad JSON", async () => {
    expect((await run("json-formatter", '{"b":1,"a":[1,2]}', { sort: true })).text).toBe('{\n  "a": [\n    1,\n    2\n  ],\n  "b": 1\n}');
    expect((await run("json-formatter", '{ "a": 1 }', { mode: "minify" })).text).toBe('{"a":1}');
    expect((await run("json-formatter", "[1]", { mode: "validate" })).text).toBe("Valid JSON.");
    await fails("json-formatter", "{oops");
    await fails("json-formatter", "   ");
    await fails("json-formatter", undefined);
  });
  it("json to csv escapes quotes, commas and nested values", async () => {
    const r = await run("json-to-csv", JSON.stringify([{ a: 1, b: 'x,"y"' }, { a: 2, c: { z: 1 } }]));
    expect(r.text).toBe('a,b,c\n1,"x,""y""",\n2,,"{""z"":1}"');
    await fails("json-to-csv", "[1,2]");
  });
  it("csv round-trips with quoted newlines and detects unclosed quotes", async () => {
    expect(parseCsv('a,b\n"x\ny",2\r\n3,4\n')).toEqual([["a", "b"], ["x\ny", "2"], ["3", "4"]]);
    expect(JSON.parse((await run("csv-to-json", "n,v\na,1\nb,2")).text!)).toEqual([{ n: "a", v: "1" }, { n: "b", v: "2" }]);
    await fails("csv-to-json", 'a,b\n"oops,1');
  });
  it("base64 handles unicode, url-safe and invalid input", async () => {
    const enc = (await run("base64", "héllo ✓")).text!;
    expect(enc).toBe("aMOpbGxvIOKckw==");
    expect((await run("base64", enc, { mode: "decode" })).text).toBe("héllo ✓");
    expect((await run("base64", "??>>", { urlsafe: true })).text).toBe("Pz8-Pg");
    expect((await run("base64", "Pz8-Pg", { mode: "decode" })).text).toBe("??>>");
    await fails("base64", "@@@", { mode: "decode" });
  });
  it("url encoder encodes, decodes and catches broken sequences", async () => {
    expect((await run("url-encoder", "a b&c=d/é")).text).toBe("a%20b%26c%3Dd%2F%C3%A9");
    expect((await run("url-encoder", "a%20b", { mode: "decode" })).text).toBe("a b");
    await fails("url-encoder", "%E0%A4%A", { mode: "decode" });
  });
  it("html entities both ways, numeric and unknown entities left alone", async () => {
    expect((await run("html-entities", `<a href="x">&'</a>`)).text).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
    expect((await run("html-entities", "&lt;b&gt; &#169; &#x1F600; &bogus; &amp;", { mode: "decode" })).text).toBe("<b> © 😀 &bogus; &");
  });
  it("uuid v4 and v7 have correct version bits and options apply", async () => {
    const v4 = (await run("uuid-generator", undefined, { count: 3 })).text!.split("\n");
    expect(v4).toHaveLength(3);
    for (const u of v4) expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const v7 = (await run("uuid-generator", undefined, { version: "7", count: 1, hyphens: false, upper: true })).text!;
    expect(v7).toMatch(/^[0-9A-F]{12}7[0-9A-F]{3}[89AB][0-9A-F]{15}$/);
    expect((await run("uuid-generator", undefined, { count: 2, wrap: "single", sep: "comma" })).text!).toMatch(/^'[0-9a-f-]{36}', '[0-9a-f-]{36}'$/);
    expect((await run("uuid-generator", undefined, { count: 1, wrap: "braces" })).text!).toMatch(/^\{[0-9a-f-]{36}\}$/);
    expect((await run("uuid-generator", undefined, { count: 99999 })).text!.split("\n")).toHaveLength(5000);
  });
  it("hash generator matches known vectors", async () => {
    const t = (await run("hash-generator", "abc")).text!;
    expect(t).toContain("a9993e364706816aba3e25717850c26c9cd0d89d");
    expect(t).toContain("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect((await run("hash-generator", "")).text).toContain("da39a3ee5e6b4b0d3255bfef95601890afd80709");
  });
  it("jwt decoder reads claims, flags expiry, rejects junk", async () => {
    const part = (o: object) => btoa(JSON.stringify(o)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
    const jwt = `${part({ alg: "HS256" })}.${part({ sub: "1", exp: 1000 })}.sig`;
    const r = await run("jwt-decoder", `Bearer ${jwt}`);
    expect(r.text).toContain('"sub": "1"');
    expect(r.meta).toMatchObject({ alg: "HS256", expired: "yes", signature: "not verified" });
    await fails("jwt-decoder", "abc.def");
    await fails("jwt-decoder", "a.b.c");
  });
  it("regex tester lists matches and groups, rejects bad patterns", async () => {
    const r = await run("regex-tester", "a1 b22 c333", { pattern: "([a-z])(\\d+)" });
    expect(r.meta).toEqual({ matches: 3 });
    expect(r.text).toContain('groups: ["b","22"]');
    expect((await run("regex-tester", "xyz", { pattern: "\\d" })).text).toBe("No matches.");
    await fails("regex-tester", "x", { pattern: "(" });
    await fails("regex-tester", "x", { pattern: "" });
    expect((await run("regex-tester", "aaa", { pattern: "a*?", flags: "g" })).meta!.matches).toBeGreaterThan(0);
  });
  it("timestamp converter reads seconds, ms and ISO", async () => {
    expect((await run("timestamp-converter", "1700000000")).text).toContain("2023-11-14T22:13:20.000Z");
    expect((await run("timestamp-converter", "1700000000000")).text).toContain("2023-11-14T22:13:20.000Z");
    expect((await run("timestamp-converter", "2023-11-14T22:13:20Z")).text).toContain("Seconds       1700000000");
    await fails("timestamp-converter", "not a date");
  });
  it("text diff finds additions and removals", async () => {
    expect(lineDiff(["a", "b", "c"], ["a", "c", "d"])).toEqual(["  a", "- b", "  c", "+ d"]);
    const r = await run("text-diff", "one\ntwo\n===\none\nthree");
    expect(r.meta).toEqual({ added: 1, removed: 1 });
    await fails("text-diff", "no separator here");
  });
  it("yaml and json convert both ways", async () => {
    expect(JSON.parse((await run("yaml-json", "a: 1\nb:\n  - x\n  - y")).text!)).toEqual({ a: 1, b: ["x", "y"] });
    expect((await run("yaml-json", '{"a":[1,2]}', { mode: "j2y" })).text).toBe("a:\n  - 1\n  - 2");
    await fails("yaml-json", "a: [unclosed");
  });
});

describe("text tools", () => {
  it("converts case styles", () => {
    expect(convertCase("hello big-World_foo", "camel")).toBe("helloBigWorldFoo");
    expect(convertCase("helloWorld", "snake")).toBe("hello_world");
    expect(convertCase("Hello World", "kebab")).toBe("hello-world");
    expect(convertCase("hello world. new one", "sentence")).toBe("Hello world. New one");
    expect(convertCase("the quick fox", "title")).toBe("The Quick Fox");
    expect(convertCase("hello world", "constant")).toBe("HELLO_WORLD");
  });
  it("slugs strip accents and symbols", async () => {
    expect(slug("  Crème Brûlée & Co! ")).toBe("creme-brulee-co");
    expect((await run("slug-generator", "A B\nC D", { sep: "_" })).text).toBe("a_b\nc_d");
  });
  it("word counter counts correctly, including empty", async () => {
    const r = await run("word-counter", "Hello world. This is Flick!");
    expect(r.meta).toMatchObject({ words: 5, sentences: 2, lines: 1 });
    expect((await run("word-counter", "")).meta).toMatchObject({ words: 0, lines: 0 });
  });
  it("line tools sort, dedupe, clean, reverse", async () => {
    expect((await run("sort-lines", "b\na\nc")).text).toBe("a\nb\nc");
    expect((await run("sort-lines", "file10\nfile2")).text).toBe("file2\nfile10");
    expect((await run("sort-lines", "b\na", { dir: "desc" })).text).toBe("b\na");
    expect((await run("remove-duplicate-lines", "a\nA\na\nb", { ci: true })).text).toBe("a\nb");
    expect((await run("remove-empty-lines", "a\n\n  \nb")).text).toBe("a\nb");
    expect((await run("reverse-lines", "1\n2\n3")).text).toBe("3\n2\n1");
    await fails("sort-lines", "");
  });
  it("find and replace supports plain, regex, groups, and bad patterns", async () => {
    expect((await run("find-replace", "a.b a.b", { find: ".", replace: "-" })).text).toBe("a-b a-b");
    expect((await run("find-replace", "John Smith", { find: "(\\w+) (\\w+)", replace: "$2, $1", regex: true })).text).toBe("Smith, John");
    await fails("find-replace", "x", { find: "(", regex: true });
    await fails("find-replace", "x", { find: "" });
  });
  it("extractors find emails and urls", async () => {
    expect((await run("extract-emails", "a@b.co, c.d+e@f.org a@b.co")).text).toBe("a@b.co\nc.d+e@f.org");
    expect((await run("extract-urls", "see https://x.dev/a?b=1) and http://y.io")).text).toBe("https://x.dev/a?b=1\nhttp://y.io");
    expect((await run("extract-emails", "nothing")).text).toBe("Nothing found.");
  });
});

describe("security tools", () => {
  it("password generator honours length, sets and count", async () => {
    const r = await run("password-generator", undefined, { length: 24, count: 4, symbols: false });
    const pws = r.text!.split("\n");
    expect(pws).toHaveLength(4);
    for (const p of pws) { expect(p).toHaveLength(24); expect(p).toMatch(/[a-z]/); expect(p).toMatch(/[A-Z]/); expect(p).toMatch(/\d/); expect(p).not.toMatch(/[^A-Za-z0-9]/); expect(p).not.toMatch(/[0O1lI]/); }
  });
  it("secret keys have the right size and format", async () => {
    expect((await run("secret-key-generator", undefined, { bytes: 16 })).text).toMatch(/^[0-9a-f]{32}$/);
    expect((await run("secret-key-generator", undefined, { bytes: 32, format: "base64url" })).text).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
  it("encrypt/decrypt round-trips, differs each time, fails on wrong password or tampering", async () => {
    const a = await encryptText("secret ✓", "pw"), b = await encryptText("secret ✓", "pw");
    expect(a).not.toBe(b);
    expect(await decryptText(a, "pw")).toBe("secret ✓");
    await expect(decryptText(a, "nope")).rejects.toBeInstanceOf(ToolError);
    await expect(decryptText(a.slice(0, -4) + "AAAA", "pw")).rejects.toBeInstanceOf(ToolError);
    await expect(decryptText("not base64 !!", "pw")).rejects.toBeInstanceOf(ToolError);
    await fails("encrypt-text", "hi", { password: "" });
    expect((await run("decrypt-text", (await run("encrypt-text", "hi", { password: "x" })).text!, { password: "x" })).text).toBe("hi");
  }, 20000);
});

describe("utility tools", () => {
  it("converts units across groups", () => {
    expect(convertUnit(1, "km", "mi", "length")).toBeCloseTo(0.621371, 5);
    expect(convertUnit(100, "C", "F", "temperature")).toBe(212);
    expect(convertUnit(1, "GiB", "MiB", "data")).toBe(1024);
    expect(() => convertUnit(1, "kg", "m", "length")).toThrow(ToolError);
  });
  it("unit converter validates input", async () => {
    expect((await run("unit-converter", "5", { kind: "weight", from: "kg", to: "lb" })).text).toBe("5 kg = 11.02311311 lb");
    await fails("unit-converter", "abc");
  });
  it("number base converts large values exactly and validates digits", async () => {
    const r = await run("number-base-converter", "ff", { from: "16" });
    expect(r.text).toContain("Decimal  255");
    expect((await run("number-base-converter", "18446744073709551616", { from: "10" })).text).toContain("Hex      10000000000000000");
    await fails("number-base-converter", "12", { from: "2" });
  });
  it("color converter parses hex, rgb, hsl", async () => {
    expect(parseColor("#f60")).toEqual([255, 102, 0]);
    expect(parseColor("hsl(24, 100%, 50%)")).toEqual([255, 102, 0]);
    expect((await run("color-converter", "rgb(255, 102, 0)")).text).toBe("HEX  #ff6600\nRGB  rgb(255, 102, 0)\nHSL  hsl(24, 100%, 50%)");
    await fails("color-converter", "banana");
    await fails("color-converter", "rgb(300,0,0)");
  });
  it("aspect ratio simplifies and scales", async () => {
    const r = await run("aspect-ratio-calculator", "1920x1080", { newWidth: 1280 });
    expect(r.text).toContain("Ratio  16:9");
    expect(r.text).toContain("720 high");
    await fails("aspect-ratio-calculator", "wide");
    await fails("aspect-ratio-calculator", "0x10");
  });
});
