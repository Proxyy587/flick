import { describe, expect, it } from "vitest";
import { noopCtx } from "../util";
import { carouselSlices, coveredByDark, groupBy, harmony, hexToHsl, hslToHex, joinTables, jsonToXml, parseAggs, parseXml, removeAccents, slugify, squareBox, xmlToJson, keyBytes } from "./tranche5-lib";
import { csvGroupBy, csvJoin, hmacTool, jsonToXmlTool, removeAccentsTool, xmlToJsonTool, colourHarmony } from "./tranche5";

const run = (t: { run: unknown }, input: object, o: object = {}) => (t.run as (i: object, o: object, c: unknown) => Promise<any>)(input, o, noopCtx());
const file = (name: string, s: string) => ({ name, type: "text/csv", size: s.length, bytes: new TextEncoder().encode(s) });
const J = { attrPrefix: "@", typed: true };

describe("XML to JSON", () => {
  const xml = `<?xml version="1.0"?><!-- c --><order id="1042" paid="true"><customer>Asha</customer><item sku="A1"><qty>2</qty></item><item sku="B7"><qty>1</qty></item><note>Gift &amp; &lt;wrap&gt; &#65;</note><empty/><raw><![CDATA[a < b]]></raw></order>`;
  it("attributes, repeated elements, entities, CDATA, numbers", () => {
    expect(xmlToJson(xml, J)).toEqual({ order: { "@id": 1042, "@paid": true, customer: "Asha", item: [{ "@sku": "A1", qty: 2 }, { "@sku": "B7", qty: 1 }], note: "Gift & <wrap> A", empty: null, raw: "a < b" } });
  });
  it("typed off keeps strings; leading zeros and big numbers stay text", () => {
    expect(xmlToJson("<a><z>007</z><b>12345678901234567890</b><c>1.50</c><d>1.5</d></a>", J)).toEqual({ a: { z: "007", b: "12345678901234567890", c: "1.50", d: 1.5 } });
    expect(xmlToJson("<a>5</a>", { ...J, typed: false })).toEqual({ a: "5" });
  });
  it("text next to attributes goes to #text", () => { expect(xmlToJson('<p lang="en">Hello</p>', J)).toEqual({ p: { "@lang": "en", "#text": "Hello" } }); });
  it("three repeats make a three-item array", () => { expect((xmlToJson("<r><i>1</i><i>2</i><i>3</i></r>", J) as any).r.i).toEqual([1, 2, 3]); });
  it("errors name the line", () => {
    expect(() => parseXml("<a>\n<b>\n</a>")).toThrow(/Line 3: expected <\/b> but found <\/a>/); expect(() => parseXml("<a><b></a>")).toThrow(/expected <\/b>/);
    expect(() => parseXml("<a></a><b></b>")).toThrow(/more than one root/); expect(() => parseXml("<a>")).toThrow(/never closed/); expect(() => parseXml("hello")).toThrow(/Text outside|No XML/); expect(() => parseXml('<a x="1" x="2"/>')).toThrow(/appears twice/);
  });
  it("tool", async () => { const r = await run(xmlToJsonTool, { text: "<a id='1'><b>x</b></a>" }, { typed: true, attrPrefix: "@", indent: "2" }); expect(JSON.parse(r.text)).toEqual({ a: { "@id": 1, b: "x" } }); });
});
describe("JSON to XML", () => {
  it("round trip", () => {
    const x = jsonToXml('{"order":{"@id":1042,"customer":"Asha & Co","item":[{"@sku":"A1","name":"Pen"},{"@sku":"B7","name":"Ink"}],"note":null}}', "root", "@", true);
    expect(x).toBe('<?xml version="1.0" encoding="UTF-8"?>\n<order id="1042">\n  <customer>Asha &amp; Co</customer>\n  <item sku="A1">\n    <name>Pen</name>\n  </item>\n  <item sku="B7">\n    <name>Ink</name>\n  </item>\n  <note/>\n</order>\n');
    expect(xmlToJson(x, J)).toEqual({ order: { "@id": 1042, customer: "Asha & Co", item: [{ "@sku": "A1", name: "Pen" }, { "@sku": "B7", name: "Ink" }], note: null } });
  });
  it("wraps a multi-key object or array in the root name", () => { expect(jsonToXml('{"a":1,"b":2}', "data", "@", false)).toBe("<data>\n  <a>1</a>\n  <b>2</b>\n</data>\n"); expect(jsonToXml("[1,2]", "list", "@", false)).toContain("<list>"); });
  it("refuses bad names and bad JSON in plain words", () => { expect(() => jsonToXml('{"1bad":1,"b":2}', "r", "@", false)).toThrow(/cannot be an XML element name/); expect(() => jsonToXml("{oops", "r", "@", false)).toThrow(/not valid JSON/); });
  it("tool", async () => { expect((await run(jsonToXmlTool, { text: '{"a":{"#text":"hi","@x":"1"}}' }, { root: "root", attrPrefix: "@", declaration: false })).text).toBe('<a x="1">hi</a>\n'); });
});

describe("group by and pivot", () => {
  const H = ["Region", "Month", "Sales"], R = [["North", "Jan", "100"], ["North", "Feb", "150"], ["South", "Jan", "80"], ["south ", "Feb", "1,000.50"], ["North", "Jan", "20"]];
  it("sum, avg, count, min, max", () => {
    const r = groupBy(H, R, ["Region"], parseAggs("Sales:sum, Sales:avg, count"));
    expect(r.header).toEqual(["Region", "Sales (sum)", "Sales (avg)", "Count"]); expect(r.rows[0]).toEqual(["North", "270", "90", "3"]); expect(r.rows[1]![0]).toBe("South");
    expect(groupBy(H, R, ["Region"], parseAggs("Sales:max, Sales:min")).rows[0]).toEqual(["North", "150", "20"]);
  });
  it("pivot spreads a column, empty cells for missing combos", () => {
    const r = groupBy(H, [...R, ["East", "Jan", "5"]], ["Region"], parseAggs("Sales:sum"), "Month");
    expect(r.header).toEqual(["Region", "Feb", "Jan"]); expect(r.rows.find((x) => x[0] === "East")).toEqual(["East", "", "5"]); expect(r.rows.find((x) => x[0] === "North")).toEqual(["North", "150", "120"]);
  });
  it("counts non-numbers it ignored, defaults to count, names bad columns", () => {
    expect(groupBy(["a", "v"], [["x", "5"], ["x", "oops"]], ["a"], parseAggs("v:sum")).skippedNonNumeric).toBe(1); expect(groupBy(["a"], [["x"], ["x"]], ["a"], []).rows).toEqual([["x", "2"]]);
    expect(() => groupBy(H, R, ["Reigon"], [])).toThrow(/no column "Reigon"/); expect(() => parseAggs("Sales:total")).toThrow(/column:function/); expect(() => groupBy(H, R, [], [])).toThrow(/at least one/);
  });
  it("tool gives CSV text and a file", async () => { const r = await run(csvGroupBy, { text: "Region,Sales\nN,1\nN,2\nS,5" }, { by: "Region", calc: "Sales:sum", pivot: "", delimiter: "auto" }); expect(r.text).toBe("Region,Sales (sum)\nN,3\nS,5"); expect(r.files[0].name).toBe("summary.csv"); });
});

describe("join", () => {
  const A = { header: ["Email", "Name"], rows: [["A@x.com", "Asha"], ["b@x.com ", "Ben"], ["c@x.com", "Cy"]] }, B = { header: ["email", "Plan", "Name"], rows: [["a@x.com", "Pro", "Asha V"], ["B@X.COM", "Free", "Ben"], ["a@x.com", "Dup", "x"]] };
  it("left join, loose matching, first duplicate wins, name clash renamed", () => {
    const r = joinTables(A, B, "Email", "email", "left", true, []);
    expect(r.header).toEqual(["Email", "Name", "Plan", "Name (2)"]); expect(r.rows).toEqual([["A@x.com", "Asha", "Pro", "Asha V"], ["b@x.com ", "Ben", "Free", "Ben"], ["c@x.com", "Cy", "", ""]]); expect([r.matched, r.unmatched, r.duplicateKeys]).toEqual([2, 1, 1]);
  });
  it("strict matching misses differences in case and space", () => { expect(joinTables(A, B, "Email", "email", "left", false, ["Plan"]).matched).toBe(0); });
  it("inner and unmatched-only", () => { expect(joinTables(A, B, "1", "1", "inner", true, ["Plan"]).rows).toHaveLength(2); const u = joinTables(A, B, "Email", "email", "unmatched", true, []); expect(u.header).toEqual(["Email", "Name"]); expect(u.rows).toEqual([["c@x.com", "Cy"]]); });
  it("names a missing key column", () => { expect(() => joinTables(A, B, "Mail", "email", "left", true, [])).toThrow(/no column "Mail" for the key in the first file/); });
  it("tool joins two files and reports counts", async () => {
    const r = await run(csvJoin, { files: [file("people.csv", "id,name\n1,Asha\n2,Ben\n3,Cy"), file("plans.csv", "id,plan\n1,Pro\n3,Free")] }, { key: "id", lookupKey: "", bring: "", kind: "left", loose: true });
    expect(r.text).toMatch(/2 of 3 rows matched, 1 did not/); expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(r.files[0].bytes)).toBe("\uFEFFid,name,plan\n1,Asha,Pro\n2,Ben,\n3,Cy,Free"); expect(r.files[0].name).toBe("people-joined.csv");
    await expect(run(csvJoin, { files: [file("a.csv", "x")] }, {})).rejects.toThrow(/two CSV files/);
  });
});

describe("accents", () => {
  it("latin accents go, specials convert, other scripts untouched", () => {
    expect(removeAccents("Crème brûlée, Zażółć gęślą jaźń")).toBe("Creme brulee, Zazolc gesla jazn"); expect(removeAccents("Straße Ærø Œuvre Đà")).toBe("Strasse AEro OEuvre Da"); expect(removeAccents("नमस्ते मराठी")).toBe("नमस्ते मराठी"); expect(removeAccents("Straße", false)).toBe("Straße"); expect(removeAccents("e\u0301")).toBe("e");
  });
  it("slug", () => { expect(slugify("  Café del Mar — Ibiza! ")).toBe("cafe-del-mar-ibiza"); });
  it("tool", async () => { expect((await run(removeAccentsTool, { text: "naïve façade" }, { specials: true })).text).toBe("naive facade"); });
});

describe("HMAC", () => {
  it("RFC 4231 test case 1 (SHA-256 and SHA-512)", async () => {
    const o = { key: "0b".repeat(20), keyEnc: "hex", algo: "SHA-256", out: "hex", expected: "" };
    expect((await run(hmacTool, { text: "Hi There" }, o)).text).toBe("b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7");
    expect((await run(hmacTool, { text: "Hi There" }, { ...o, algo: "SHA-512" })).text).toBe("87aa7cdea5ef619d4ff0b4241a1d6cb02379f4e2ce4ec2787ad0b30545e17cdedaa833b7d6b8a702038b274eaea3f4e4be9d914eeb61f1702e696c203a126854");
  });
  it("text key, base64 output, verify with the sha256= prefix GitHub uses", async () => {
    const base = { key: "secret", keyEnc: "text", algo: "SHA-256", out: "hex", expected: "" }, hex = (await run(hmacTool, { text: "payload" }, base)).text;
    expect(hex).toMatch(/^[0-9a-f]{64}$/); expect((await run(hmacTool, { text: "payload" }, { ...base, expected: "sha256=" + hex.toUpperCase() })).text).toMatch(/Match: the signature is valid/);
    expect((await run(hmacTool, { text: "payload!" }, { ...base, expected: hex })).text).toMatch(/NOT valid/); expect((await run(hmacTool, { text: "payload" }, { ...base, out: "base64" })).text).toMatch(/^[A-Za-z0-9+/]{43}=$/);
  });
  it("plain errors", async () => { await expect(run(hmacTool, { text: "x" }, { key: "", keyEnc: "text" })).rejects.toThrow(/secret key/); await expect(run(hmacTool, { text: "x" }, { key: "zz", keyEnc: "hex" })).rejects.toThrow(/pairs/); await expect(run(hmacTool, { text: "" }, { key: "k", keyEnc: "text" })).rejects.toThrow(/message/); expect(keyBytes("QUJD", "base64")).toEqual(new Uint8Array([65, 66, 67])); });
});

describe("colour harmony", () => {
  it("hsl round trip and known values", () => { expect(hexToHsl("#ff0000")).toEqual([0, 100, 50]); expect(hslToHex(120, 100, 50)).toBe("#00ff00"); expect(hexToHsl("#abc")[2]).toBeCloseTo(73.5, 0); });
  it("complementary of red is cyan; triadic of red is red, green, blue; analogous wraps", () => {
    expect(harmony("#ff0000", "complementary")).toEqual(["#ff0000", "#00ffff"]); expect(harmony("#ff0000", "triadic")).toEqual(["#ff0000", "#00ff00", "#0000ff"]); expect(harmony("#ff0000", "analogous")[0]).toBe("#ff0080");
  });
  it("grey stays grey; bad colour is explained", () => { expect(harmony("#808080", "complementary")).toEqual(["#808080", "#808080"]); expect(() => hexToHsl("blue")).toThrow(/not a colour/); });
  it("tool lists every scheme and CSS variables", async () => { const r = await run(colourHarmony, {}, { color: "#2f54ff", scheme: "all" }); expect(r.text).toContain("Triadic:"); expect(r.text).toContain("--complementary-2:"); expect(r.meta.schemes).toBe(6); });
});

describe("image boxes", () => {
  it("square box centres the picture", () => { expect(squareBox(800, 600, 0)).toEqual({ side: 800, x: 0, y: 100 }); expect(squareBox(600, 800, 10)).toEqual({ side: 960, x: 180, y: 80 }); });
  it("carousel slices tile the crop exactly, no gaps", () => {
    const { slices, cropped } = carouselSlices(3000, 1350, 3, 4, 5); // strip aspect 2.4, so crop width to 3240?? no: height limits
    expect(cropped).toBe(true); expect(slices).toHaveLength(3); for (let i = 1; i < 3; i++) expect(slices[i]!.x).toBe(slices[i - 1]!.x + slices[i - 1]!.w); expect(slices[0]!.w / slices[0]!.h).toBeCloseTo(0.8, 1);
    const exact = carouselSlices(3240, 1350, 3, 4, 5); expect(exact.cropped).toBe(false); expect(exact.slices.map((s) => s.w)).toEqual([1080, 1080, 1080]);
  });
  it("odd widths still cover every pixel of the crop", () => { const { slices } = carouselSlices(1000, 400, 3, 1, 1); expect(slices.reduce((a, s) => a + s.w, 0)).toBe(slices[2]!.x + slices[2]!.w - slices[0]!.x); expect(slices.every((s) => s.w >= 1)).toBe(true); });
});

describe("hidden text detection", () => {
  const img = (w: number, h: number, f: (x: number, y: number) => number) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = f(x, y); d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } return d; };
  it("solid black box is covered; white page is not; white text on black is not", () => {
    const box = { x: 10, y: 10, w: 40, h: 12 };
    expect(coveredByDark(img(100, 50, (x, y) => (x >= 5 && x < 60 && y >= 5 && y < 30 ? 0 : 255)), 100, 50, box)).toBe(true);
    expect(coveredByDark(img(100, 50, () => 255), 100, 50, box)).toBe(false);
    expect(coveredByDark(img(100, 50, (x) => (x % 4 < 2 ? 255 : 0)), 100, 50, box)).toBe(false);
  });
  it("a box that only half covers the text does not count; tiny boxes never do", () => {
    expect(coveredByDark(img(100, 50, (x) => (x < 30 ? 0 : 255)), 100, 50, { x: 10, y: 10, w: 40, h: 12 })).toBe(false); expect(coveredByDark(img(10, 10, () => 0), 10, 10, { x: 0, y: 0, w: 2, h: 2 })).toBe(false);
  });
});
