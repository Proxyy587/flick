import { describe, expect, it } from "vitest";
import { noopCtx } from "../util";
import { generateCode, inferType, parseSubtitles, scanPii, shiftCues, toSrt, toVtt, robotsTxt, openGraphTags, metaTags } from "./tranche1-lib";
import { jsonToGo, subtitleConverter, robotsGenerator, privacyScanner, subtitleResync } from "./tranche1";

const SRT = "1\r\n00:00:01,000 --> 00:00:03,500\r\nHello\r\nworld\r\n\r\n2\r\n01:02:03,004 --> 01:02:05,000\r\nBye\r\n";
describe("subtitles", () => {
  it("parses SRT with CRLF", () => { const c = parseSubtitles(SRT); expect(c).toHaveLength(2); expect(c[0]).toEqual({ start: 1000, end: 3500, text: "Hello\nworld" }); expect(c[1]!.start).toBe(3723004); });
  it("SRT to VTT and back keeps timings", () => { const v = toVtt(parseSubtitles(SRT)); expect(v).toContain("WEBVTT"); expect(v).toContain("00:00:01.000 --> 00:00:03.500"); expect(toSrt(parseSubtitles(v))).toContain("00:00:01,000 --> 00:00:03,500"); });
  it("reads short VTT times and ignores cue settings", () => { const c = parseSubtitles("WEBVTT\n\nNOTE x\n\n01:02.500 --> 01:04.000 align:start\nHi"); expect(c[0]).toMatchObject({ start: 62500, end: 64000 }); });
  it("rejects a file with no captions", () => { expect(() => parseSubtitles("hello")).toThrow(/No captions/); });
  it("shifts, clamps and drops", () => { const c = shiftCues(parseSubtitles(SRT), -2); expect(c).toHaveLength(2); expect(c[0]).toMatchObject({ start: 0, end: 1500 }); expect(shiftCues(parseSubtitles(SRT), -10)).toHaveLength(1); });
  it("stretches", () => { expect(shiftCues([{ start: 1000, end: 2000, text: "a" }], 0, 2)[0]).toMatchObject({ start: 2000, end: 4000 }); });
  it("tools run", async () => {
    const r = await subtitleConverter.run({ text: SRT }, { to: "auto" }, noopCtx()); expect(r.files![0]!.name).toBe("subtitles.vtt");
    await expect(subtitleConverter.run({ text: "" }, { to: "auto" }, noopCtx())).rejects.toThrow();
    await expect(subtitleResync.run({ text: SRT }, { seconds: -5000, factor: 1 }, noopCtx())).rejects.toThrow(/before the start/);
  });
});

const J = { id: 7, user_name: "Ada", email: null, score: 91.5, tags: ["a"], address: { city: "x" }, orders: [{ id: 1, total: 9.5 }, { id: 2, total: 12, coupon: "NEW" }] };
describe("json to code", () => {
  it("infers int/float merge and optional", () => { const t = inferType([{ a: 1 }, { a: 1.5, b: "x" }]); expect(JSON.stringify(t)).toContain('"k":"float"'); expect(JSON.stringify(t)).toContain('"optional":true'); });
  it("go", () => { const g = generateCode(JSON.stringify(J), "go", { root: "User" }); expect(g).toContain("type User struct"); expect(g).toContain("type Order struct"); expect(g).toContain('`json:"coupon,omitempty"`'); expect(g).toMatch(/Email\s+any/); expect(g).toMatch(/Orders\s+\[\]Order/); expect(g).toContain("*string"); });
  it("python puts optional last", () => { const g = generateCode(JSON.stringify(J), "python", { root: "User" }); expect(g).toContain("@dataclass"); expect(g.indexOf("total: float")).toBeLessThan(g.indexOf("coupon: Optional[str] = None")); expect(g).toContain("user_name: str"); expect(g).not.toContain("JSON key"); });
  it("swift adds CodingKeys only when needed", () => { const g = generateCode(JSON.stringify(J), "swift", { root: "User" }); expect(g).toContain('case userName = "user_name"'); expect(g).toContain("let coupon: String?"); expect(g.match(/CodingKeys/g)!.length).toBe(1); });
  it("kotlin modes", () => { expect(generateCode(JSON.stringify(J), "kotlin", { root: "User" })).toContain('@SerialName("user_name") val userName: String'); expect(generateCode(JSON.stringify(J), "kotlin", { root: "User", kotlin: "gson" })).toContain("@SerializedName"); expect(generateCode(JSON.stringify(J), "kotlin", { root: "User", kotlin: "plain" })).not.toContain("@Serial"); });
  it("Gson code imports the JsonElement it uses", () => { expect(generateCode(`{"a":null}`, "kotlin", { root: "X", kotlin: "gson" })).toContain("import com.google.gson.JsonElement\n"); });
  it("fails clearly", () => { expect(() => generateCode("{bad", "go", { root: "R" })).toThrow(/not valid JSON/); expect(() => generateCode("{\n  bad\n}", "go", { root: "R" })).toThrow(/Line 2, column 3/); expect(() => generateCode("[1,2]", "go", { root: "R" })).toThrow(/list of plain/); expect(() => generateCode("5", "go", { root: "R" })).toThrow(); });
  it("tool names the file", async () => { const r = await jsonToGo.run({ text: JSON.stringify(J) }, { root: "User" }, noopCtx()); expect(r.files![0]!.name).toBe("User.go"); });
});

describe("site files", () => {
  it("robots", () => { const t = robotsTxt({ blockAll: false, disallow: ["/admin/"], allow: [], sitemaps: ["https://a.com/s.xml"], crawlDelay: 0, blockAi: true }); expect(t).toContain("User-agent: GPTBot"); expect(t).toContain("User-agent: *\nDisallow: /admin/"); expect(t.trim().endsWith("Sitemap: https://a.com/s.xml")).toBe(true); });
  it("robots rejects bad paths and sitemaps", () => { expect(() => robotsTxt({ blockAll: false, disallow: ["admin"], allow: [], sitemaps: [], crawlDelay: 0, blockAi: false })).toThrow(/must start with/); expect(() => robotsTxt({ blockAll: false, disallow: [], allow: [], sitemaps: ["a.com"], crawlDelay: 0, blockAi: false })).toThrow(/full URL/); });
  it("robots tool", async () => { const r = await robotsGenerator.run({}, { blockAll: true, disallow: "", allow: "", sitemaps: "", crawlDelay: 0, blockAi: false }, noopCtx()); expect(r.text).toBe("User-agent: *\nDisallow: /\n"); });
  const og = { title: 'A "quoted" <title>', description: "d", url: "https://a.com", image: "https://a.com/i.png", siteName: "S", type: "website", locale: "en_US", card: "summary_large_image", handle: "me", imageAlt: "alt" };
  it("og escapes and warns", () => { const r = openGraphTags(og); expect(r.html).toContain('content="A &quot;quoted&quot; &lt;title&gt;"'); expect(r.html).toContain('twitter:site" content="@me"'); expect(openGraphTags({ ...og, title: "x".repeat(70) }).warnings[0]).toMatch(/70/); expect(() => openGraphTags({ ...og, image: "/i.png" })).toThrow(/full URL/); expect(() => openGraphTags({ ...og, title: " " })).toThrow(); });
  it("meta", () => { const r = metaTags({ title: "T", description: "", canonical: "https://a.com", index: false, follow: true, author: "", keywords: "", themeColor: "#fff", lang: "en" }); expect(r.html).toContain('content="noindex, follow"'); expect(r.warnings.length).toBe(2); expect(() => metaTags({ title: "T", description: "", canonical: "", index: true, follow: true, author: "", keywords: "", themeColor: "red", lang: "en" })).toThrow(/hex/); });
});

describe("privacy scan", () => {
  const t = "mail ada@example.com call 98765 43210 PAN ABCPE1234F card 4111 1111 1111 1111 order 1234567890123 aadhaar 2345 6789 0124";
  it("finds valid identifiers only", () => { const k = scanPii(t).map((h) => h.kind); expect(k).toContain("Email"); expect(k).toContain("Phone"); expect(k).toContain("PAN"); expect(k).toContain("Card number"); expect(k.filter((x) => x === "Card number")).toHaveLength(1); });
  it("masks values", () => { const h = scanPii("4111 1111 1111 1111")[0]!; expect(h.masked).toBe("••••••••••••1111"); });
  it("clean text", async () => { const r = await privacyScanner.run({ text: "Nothing to see here, 42 apples." }, {}, noopCtx()); expect(r.meta!.found).toBe(0); });
  it("empty fails", async () => { await expect(privacyScanner.run({ text: "" }, {}, noopCtx())).rejects.toThrow(); });
});

describe("privacy scan speed", () => {
  it("handles a very long unbroken line quickly", () => { const t = Date.now(); expect(scanPii("a".repeat(100000) + " ada@example.com")).toHaveLength(1); expect(Date.now() - t).toBeLessThan(2000); });
});
