import { describe, expect, it } from "vitest";
import { PDFDocument, rgb } from "pdf-lib";
import { noopCtx } from "../util";
import { parseAnyColor, toHex } from "./design-color";
import { optimizeSvg, roundPathNumbers, sanitizeSvg } from "./design-svg";
import { gradientGenerator, patternGen } from "./design";
import { encodeGif } from "./media-b-gif";
import { generateCode, scanPiiSpans } from "./tranche1-lib";
import { readXlsx, writeXlsx } from "./tranche2-lib";
import { csvToExcel, removeBlankPages } from "./tranche2";
import { groupPictures, type Pic } from "./tranche3-lib";
import { salarySlipTool, rentReceiptTool } from "./tranche4";
import { groupBy, jsonToXml, xmlToJson } from "./tranche5-lib";
import { buildCsp, svgToJsx, tenure, tidyEnv } from "./tranche6-lib";
import type { ToolDefinition } from "@flick/core";

const run = (t: ToolDefinition, text: string, options: Record<string, string | number | boolean> = {}) =>
  t.run({ text }, { ...Object.fromEntries(t.options.map((o) => [o.key, o.default])), ...options }, noopCtx());

describe("colour and CSS", () => {
  it("unitless hsl percentages are not clamped to white; odd names fail politely", () => {
    expect(toHex(parseAnyColor("hsl(0 100 50)"))).toBe("#ff0000");
    expect(() => parseAnyColor("constructor")).toThrow(/Use a colour/);
  });
  it("gradient stops may have two positions; zigzag is valid CSS", async () => {
    const g = (await run(gradientGenerator, "red 10% 20%, blue")).text!;
    expect(g).toContain("background-color: red;");
    const z = (await run(patternGen, "", { kind: "zigzag" })).text!;
    expect(z).toContain("background-position:");
    expect(z).not.toContain(" / ");
  });
});

describe("SVG safety and optimising", () => {
  it("keeps quoted local url() and drops external ones", () => {
    const r = sanitizeSvg(`<svg><rect fill='url("#a")' style="fill:url(&quot;#b&quot;)"/><rect fill="url(http://x.test/p)"/></svg>`);
    expect(r.svg).toContain("#a");
    expect(r.svg).toContain("#b");
    expect(r.svg).not.toContain("x.test");
  });
  it("catches prefixed scripts, aliased hrefs and escaped CSS", () => {
    const r = sanitizeSvg(`<svg xmlns:x="http://www.w3.org/2000/svg" xmlns:y="http://www.w3.org/1999/xlink"><x:script>alert(1)</x:script><image y:href="http://x.test/a.png"/><style>@\\69mport "http://x.test/c.css";</style></svg>`);
    expect(r.svg).not.toContain("alert");
    expect(r.svg).not.toContain("x.test");
  });
  it("never merges rounded numbers or breaks arc flags", () => {
    expect(roundPathNumbers("M10.004.5", 2)).toBe("M10 .5");
    expect(roundPathNumbers("M1-0.001", 2)).toBe("M1 0");
    expect(roundPathNumbers("a1 1 0 011.5.25", 2)).toBe("a1 1 0 0 1 1.5.25");
  });
  it("keeps ids that the stylesheet uses", () => {
    expect(optimizeSvg(`<svg><style>#logo{fill:red}</style><path id="logo" d="M0 0"/></svg>`, { precision: 2, keepTitle: true, removeIds: true })).toContain('id="logo"');
  });
});

describe("GIF", () => {
  const px = (v: number) => new Uint8ClampedArray([v, v, v, 255]);
  it("plays once with no loop block, keeps white white and does not drift", () => {
    const g = encodeGif(1, 1, [{ rgba: px(255), delayMs: 1000 / 15 }, { rgba: px(0), delayMs: 1000 / 15 }, { rgba: px(255), delayMs: 1000 / 15 }], { loop: -1 });
    const s = [...g].join(",");
    expect(String.fromCharCode(...g)).not.toContain("NETSCAPE");
    expect(s).toContain("255,255,255");
    const delays: number[] = [];
    for (let i = 0; i < g.length - 5; i++) if (g[i] === 0x21 && g[i + 1] === 0xf9) delays.push(g[i + 4]!);
    expect(delays.reduce((a, b) => a + b, 0)).toBe(20);
  });
});

describe("code, privacy and files", () => {
  it("generated code stays compilable for awkward keys", () => {
    const j = JSON.stringify({ class: 1, user_id: 1, userId: 2, "1st": true, empty: {} });
    expect(generateCode(j, "python", { root: "R" })).toContain("class_: int");
    expect(generateCode(j, "python", { root: "R" })).toContain("    pass");
    expect(generateCode(j, "go", { root: "R" })).toMatch(/UserId2/);
    expect(generateCode(j, "go", { root: "R" })).toMatch(/X1st/);
    expect(generateCode(j, "kotlin", { root: "R" })).toContain("`class`");
    expect(generateCode('[{"a":null},{"a":3}]', "swift", { root: "R" })).toContain("let a: Int?");
  });
  it("finds a card followed by its expiry date", () => {
    expect(scanPiiSpans("Card 4111 1111 1111 1111 12/27").map((h) => h.kind)).toContain("Card number");
  });
  it("headerless CSV gets no invented names, and quotes in the sheet name stay valid XML", async () => {
    const r = await csvToExcel.run({ text: "a,\n1,2" }, { delimiter: "auto", header: false }, noopCtx());
    expect(readXlsx(r.files![0]!.bytes)[0]!.rows[0]).toEqual(["a", ""]);
    expect(readXlsx(writeXlsx([["x"]], 'a"b'))[0]!.rows).toEqual([["x"]]);
  });
  it("keeps a page that only has vector drawings", async () => {
    const d = await PDFDocument.create();
    d.addPage().drawLine({ start: { x: 10, y: 10 }, end: { x: 200, y: 200 }, color: rgb(0, 0, 0) });
    d.addPage();
    d.addPage().drawRectangle({ x: 10, y: 10, width: 50, height: 50 });
    const bytes = await d.save();
    const r = await removeBlankPages.run({ files: [{ name: "a.pdf", type: "application/pdf", size: bytes.length, bytes }] }, { report: true }, noopCtx());
    expect(r.text).toBe("Blank pages: 2");
  });
  it("plain pictures of different colour or shape are not duplicates", () => {
    const p = (name: string, o: Partial<Pic>): Pic => ({ name, size: 1, width: 100, height: 100, sha: name, hash: "0".repeat(16), ...o });
    expect(groupPictures([p("red", {}), p("blue", {})], 5)).toEqual([]);
    const h = "f0f0f0f0f0f0f0f0";
    expect(groupPictures([p("a", { hash: h, mean: [200, 0, 0] }), p("b", { hash: h, mean: [0, 0, 200] })], 5)).toEqual([]);
    expect(groupPictures([p("a", { hash: h }), p("b", { hash: h, width: 50, height: 50 })], 5)).toEqual([[0, 1]]);
  });
  it("business dates: blank means now, impossible dates are refused", async () => {
    expect(salarySlipTool.options.find((o) => o.key === "month")!.default).toBe("");
    expect(rentReceiptTool.options.find((o) => o.key === "startMonth")!.default).toBe("");
    await expect(run(salarySlipTool, "", { payDate: "2026-02-31" })).rejects.toThrow(/pay date/);
  });
});

describe("XML, tables, env, CSP, JSX", () => {
  it("handles reserved tag names, long tags, namespaces and top-level lists", () => {
    expect(xmlToJson("<a><constructor>1</constructor></a>", { attrPrefix: "@", typed: false })).toEqual({ a: { constructor: "1" } });
    expect(xmlToJson(`<a d="${"1 ".repeat(20000)}"/>`, { attrPrefix: "@", typed: false })).toBeTruthy();
    expect(jsonToXml('{"r":{"@xmlns:s":"u","s:b":1}}', "root", "@", false)).toContain('xmlns:s="u"');
    expect(jsonToXml('{"item":[1,2]}', "root", "@", false)).toMatch(/^<root>/);
  });
  it("max of a very large column", () => {
    const rows = Array.from({ length: 200_000 }, (_, i) => ["a", String(i)]);
    expect(groupBy(["k", "v"], rows, ["k"], [{ col: "v", fn: "max" }]).rows[0]).toEqual(["a", "199999"]);
  });
  it("masked .env never echoes secrets", () => {
    const src = '# OLD=sk_old_secret\nKEY="-----BEGIN KEY-----\nMIIEsecretbody==\n-----END KEY-----"\nexport P=hunter2 secret\nsomesecretline';
    for (const mode of ["mask", "example"] as const) {
      const r = tidyEnv(src, { sort: false, dedupe: true, mode });
      expect(r.text + r.problems.join()).not.toMatch(/sk_old|secret|MIIE|hunter2/);
      expect(r.keys).toBe(2);
      expect(r.text).toContain("export P=");
    }
  });
  it("an empty CSP is refused even with upgrade on; month ends are sane", () => {
    expect(() => buildCsp({}, true)).toThrow(/at least one/);
    expect(tenure("2024-01-31", "2024-03-01")).toEqual({ years: 0, months: 1, days: 1 });
  });
  it("JSX drops handlers and editor tags", () => {
    const j = svgToJsx('<svg xmlns:inkscape="x" inkscape:version="1" onload="a()"><sodipodi:namedview/><script>a()</script><path d="M0 0"/></svg>', { name: "A", typescript: true, rootProps: true, size1em: false });
    expect(j).not.toMatch(/inkscape|sodipodi|onload|script/i);
  });
});
