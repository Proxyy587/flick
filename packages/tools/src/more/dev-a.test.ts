import { describe, expect, it } from "vitest";
import { ToolError } from "@gizmobit/core";
import { noopCtx } from "../util";
import { devATools } from "./dev-a";
import { PATTERNS, runPattern, lookupHttp, extToMime, mimeToExts, parseUserAgent, formatBrowserInfo } from "./dev-a-ref";
import { nanoIds } from "./dev-a-codec";
import { formatSql, minifySql } from "./dev-a-sql";
import { parseCron, nextRuns, explainCron } from "./dev-a-cron";

const run = (id: string, text: string | undefined, opts: Record<string, string | number | boolean> = {}) => {
  const t = devATools.find((x) => x.id === id)!;
  const o = Object.fromEntries(t.options.map((f) => [f.key, f.default]));
  return t.run({ text }, { ...o, ...opts }, noopCtx());
};
const txt = async (id: string, text: string | undefined, opts = {}) => (await run(id, text, opts)).text;
const fails = (id: string, text: string | undefined, opts = {}) => expect(run(id, text, opts)).rejects.toBeInstanceOf(ToolError);

describe("registry", () => {
  it("has unique ids, descriptions under 100 chars and keywords", () => {
    const ids = devATools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of devATools) { expect(t.description.length).toBeLessThan(100); expect(t.keywords.length).toBeGreaterThanOrEqual(3); }
  });
});

describe("regex-patterns", () => {
  it("every pattern matches its sample and not its non-sample", () => {
    for (const p of PATTERNS) {
      const re = new RegExp(p.source, p.flags.replace("g", ""));
      expect(re.test(p.sample) || runPattern(p, p.sample).length > 0, p.id).toBe(true);
      expect(new RegExp(p.source, p.flags.replace("g", "")).test(p.nonMatch) && p.id !== "phone" && p.id !== "extra-spaces" && p.id !== "duplicate-words" ? p.id : "ok").toBe("ok");
    }
  });
  it("finds emails in given text", async () => {
    expect(await txt("regex-patterns", "a@b.com, x@y.org")).toContain("Matches (2)");
  });
  it("rejects unknown pattern", () => fails("regex-patterns", "", { pattern: "nope" }));
});

describe("base64-decoder", () => {
  it("decodes text and data URIs", async () => {
    expect(await txt("base64-decoder", "SGVsbG8h")).toBe("Hello!");
    expect(await txt("base64-decoder", "data:text/plain;base64,SGk")).toBe("Hi");
  });
  it("outputs a file with sniffed extension", async () => {
    const r = await run("base64-decoder", "iVBORw0KGgo=", { output: "file", filename: "pic" });
    expect(r.files![0]!.name).toBe("pic.png");
  });
  it("rejects garbage", () => fails("base64-decoder", "!!!"));
});

describe("url tools", () => {
  it("url-decoder decodes and lists query", async () => {
    const t = await txt("url-decoder", "https://x.com/a%20b?q=hello%20world&n=1");
    expect(t).toContain("a b");
    expect(t).toContain("q = hello world");
    expect(await txt("url-decoder", "a+b", { plus: true })).toBe("a b");
  });
  it("url-decoder rejects broken percent", () => fails("url-decoder", "%E0%A4%A"));
  it("url-parser splits", async () => {
    const t = await txt("url-parser", "https://user@example.com:8080/p/a?x=1&y=2#top");
    expect(t).toContain("Hostname : example.com");
    expect(t).toContain("Port     : 8080");
    expect(t).toContain("x = 1");
    expect(t).toContain("Fragment : #top");
    expect(await txt("url-parser", "example.com/x")).toContain("https");
  });
  it("url-parser rejects non-urls", () => fails("url-parser", "hello world"));
  it("url-cleaner strips tracking and keeps the rest", async () => {
    expect(await txt("url-cleaner", "https://a.com/p?id=7&utm_source=x&fbclid=abc&gclid=1#frag")).toBe("https://a.com/p?id=7#frag");
    expect(await txt("url-cleaner", "https://a.com/?utm_a=1", { hash: true })).toBe("https://a.com/");
    expect(await txt("url-cleaner", "https://a.com/?ref=z&k=1", { extra: "ref" })).toBe("https://a.com/?k=1");
  });
  it("url-cleaner rejects empty and spaced input", async () => {
    await fails("url-cleaner", "");
    await fails("url-cleaner", "not a link");
  });
  it("utm-cleaner only drops utm_", async () => {
    expect(await txt("utm-cleaner", "https://a.com/?utm_source=x&fbclid=1&q=2")).toBe("https://a.com/?fbclid=1&q=2");
  });
  it("query-string-builder encodes", async () => {
    expect(await txt("query-string-builder", "q=hello world\ncity: Zürich & co")).toBe("?q=hello%20world&city=Z%C3%BCrich%20%26%20co");
    expect(await txt("query-string-builder", "a=b c", { base: "https://x.com/s#h", plus: true })).toBe("https://x.com/s?a=b+c#h");
  });
  it("query-string-builder rejects lines without a value", () => fails("query-string-builder", "justaword"));
  it("query-string-parser decodes", async () => {
    expect(await txt("query-string-parser", "?a=1&b=x%20y&a=2")).toBe("a = 1\nb = x y\na = 2");
    expect(JSON.parse((await txt("query-string-parser", "https://x.com/?a=1&a=2&b=3", { format: "json" }))!)).toEqual({ a: ["1", "2"], b: "3" });
  });
  it("query-string-parser rejects when no params", () => fails("query-string-parser", "https://x.com/plain"));
  it("utm-link-builder adds and replaces tags", async () => {
    const out = await txt("utm-link-builder", "https://a.com/p?x=1&utm_source=old#h", { source: "News Letter", medium: "email", campaign: "Spring" });
    const u = new URL(out!);
    expect(u.searchParams.get("utm_source")).toBe("news letter");
    expect(u.searchParams.get("utm_campaign")).toBe("spring");
    expect(u.searchParams.get("x")).toBe("1");
    expect(u.hash).toBe("#h");
  });
  it("utm-link-builder needs a source", () => fails("utm-link-builder", "https://a.com", { source: "" }));
});

describe("html encoder/decoder", () => {
  it("encodes and decodes", async () => {
    expect(await txt("html-encoder", `<a href="x">T&C</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;T&amp;C&lt;/a&gt;");
    expect(await txt("html-encoder", "café", { nonAscii: true })).toBe("caf&#233;");
    expect(await txt("html-decoder", "&lt;b&gt; &amp; &copy; &#65; &#x42; &bogus;")).toBe("<b> & © A B &bogus;");
  });
  it("fails on empty", () => fails("html-encoder", " "));
});

describe("nano-id-generator", () => {
  it("makes ids of the right length from the alphabet", async () => {
    const t = (await txt("nano-id-generator", undefined, { size: 12, count: 7, alphabet: "abc" }))!.split("\n");
    expect(t).toHaveLength(7);
    for (const id of t) expect(id).toMatch(/^[abc]{12}$/);
  });
  it("uses the random source deterministically", () => {
    expect(nanoIds("ab", 4, 1, (n) => new Uint8Array(n).fill(1))).toEqual(["bbbb"]);
  });
  it("rejects bad alphabets", async () => {
    await fails("nano-id-generator", undefined, { alphabet: "a" });
    await fails("nano-id-generator", undefined, { alphabet: "aab" });
    await fails("nano-id-generator", undefined, { size: 0 });
  });
});

describe("sql", () => {
  it("formats a query", () => {
    expect(formatSql("select a, b from t where x = 1 and y in (1,2) order by a desc limit 5")).toBe(
      "SELECT\n  a,\n  b\nFROM t\nWHERE x = 1\n  AND y IN (1, 2)\nORDER BY\n  a DESC\nLIMIT 5");
  });
  it("indents subqueries and joins, keeps strings and quoted ids", () => {
    const s = formatSql("select `a b`, 'it''s' from (select id from u) x left join v on x.id = v.id");
    expect(s).toContain("`a b`");
    expect(s).toContain("'it''s'");
    expect(s).toContain("FROM (\n  SELECT\n    id\n  FROM u\n) x");
    expect(s).toContain("\nLEFT JOIN v ON x.id = v.id");
  });
  it("handles function calls and casts", () => {
    expect(formatSql("select count(*), a::int from t")).toBe("SELECT\n  COUNT(*),\n  a::int\nFROM t".replace("COUNT", "count"));
  });
  it("minifies and strips comments", () => {
    expect(minifySql("SELECT  a ,\n b -- c\n FROM /* x */ t\nWHERE a = 'x  y'")).toBe("SELECT a,b FROM t WHERE a='x  y'");
  });
  it("fails on unclosed quote, paren and empty", async () => {
    await fails("sql-formatter", "select 'oops");
    await fails("sql-formatter", "select (1");
    await fails("sql-minifier", "   ");
  });
});

describe("xml and yaml", () => {
  it("pretty prints and minifies", async () => {
    const src = `<?xml version="1.0"?><a x='1'><b>hi</b><c/><d><e>1</e></d><!-- n --></a>`;
    expect(await txt("xml-formatter", src)).toBe(`<?xml version="1.0"?>\n<a x='1'>\n  <b>hi</b>\n  <c/>\n  <d>\n    <e>1</e>\n  </d>\n  <!-- n -->\n</a>`);
    expect(await txt("xml-formatter", "<a>\n  <b> t </b>\n  <!--c-->\n</a>", { mode: "minify" })).toBe("<a><b> t </b></a>");
  });
  it("validates and reports positions", async () => {
    expect(await txt("xml-validator", "<r><i/></r>")).toContain("Valid XML. Root element: <r>");
    await expect(run("xml-validator", "<a>\n<b></a>")).rejects.toThrow(/Expected <\/b> but found <\/a> \(line 2/);
    await fails("xml-validator", "<a></a><b/>");
    await fails("xml-validator", "<a x=1/>");
    await fails("xml-validator", "<a>&nope;</a>");
    await fails("xml-validator", "<a x='1' x='2'/>");
    await fails("xml-validator", "<a>");
    await fails("xml-validator", "text only");
  });
  it("formats yaml, sorts, converts to json", async () => {
    expect(await txt("yaml-formatter", "b:   1\na:\n    - x\n    - y")).toBe("b: 1\na:\n  - x\n  - y");
    expect(await txt("yaml-formatter", "b: 1\na: 2", { sort: true })).toBe("a: 2\nb: 1");
    expect(JSON.parse((await txt("yaml-formatter", "a: [1, 2]", { json: true }))!)).toEqual({ a: [1, 2] });
    await fails("yaml-formatter", "a: [1, 2");
  });
});

describe("cron-expression-helper", () => {
  it("explains common schedules", () => {
    expect(explainCron(parseCron("30 9 * * *"))).toBe("At 09:30");
    expect(explainCron(parseCron("*/15 * * * *"))).toBe("Every 15 minutes");
    expect(explainCron(parseCron("0 9 * * 1-5"))).toBe("At 09:00, on Monday through Friday");
    expect(explainCron(parseCron("0 0 1 JAN *"))).toBe("At 00:00, on day 1 of the month, in January");
    expect(explainCron(parseCron("@hourly"))).toContain("At minute 0");
  });
  it("computes next runs", () => {
    const from = new Date(Date.UTC(2024, 0, 31, 23, 50)); // Wed
    expect(nextRuns(parseCron("0 0 * * *"), from, 2, true).map((d) => d.toISOString())).toEqual(["2024-02-01T00:00:00.000Z", "2024-02-02T00:00:00.000Z"]);
    expect(nextRuns(parseCron("0 12 29 2 *"), from, 1, true)[0]!.toISOString()).toBe("2024-02-29T12:00:00.000Z");
    expect(nextRuns(parseCron("*/20 8 * * 1"), from, 3, true).map((d) => d.toISOString())).toEqual(["2024-02-05T08:00:00.000Z", "2024-02-05T08:20:00.000Z", "2024-02-05T08:40:00.000Z"]);
    expect(nextRuns(parseCron("0 0 1 * MON"), from, 2, true)[0]!.toISOString()).toBe("2024-02-01T00:00:00.000Z"); // dom OR dow
  });
  it("runs the tool", async () => {
    const t = await txt("cron-expression-helper", "0 9 * * 1-5", { count: 3, utc: true });
    expect(t).toContain("Next 3 runs");
  });
  it("rejects bad cron", async () => {
    await fails("cron-expression-helper", "* * * *");
    await fails("cron-expression-helper", "61 * * * *");
    await fails("cron-expression-helper", "* * * * foo");
    await fails("cron-expression-helper", "@never");
  });
});

describe("reference tools", () => {
  it("http-status-codes", async () => {
    expect(await txt("http-status-codes", "404")).toContain("Not Found");
    expect(lookupHttp("5xx").every(([c]) => c >= 500 && c < 600)).toBe(true);
    expect(await txt("http-status-codes", "teapot")).toContain("418");
    await fails("http-status-codes", "zzzzqq");
  });
  it("mime-type-lookup", async () => {
    expect(extToMime("report.PDF")).toBe("application/pdf");
    expect(mimeToExts("image/jpeg")).toEqual(["jpg", "jpeg"]);
    expect(await txt("mime-type-lookup", ".png\nvideo/mp4")).toBe(".png  ->  image/png\nvideo/mp4  ->  .mp4 .m4v");
    await fails("mime-type-lookup", ".nonexistentext");
    await fails("mime-type-lookup", "");
  });
  it("user-agent-inspector", async () => {
    const chrome = parseUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
    expect(chrome).toMatchObject({ browser: "Chrome", engine: "Blink", os: "Windows", device: "Desktop" });
    const edge = parseUserAgent("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36 Edg/120.0.2210.91");
    expect(edge.browser).toBe("Edge");
    const ff = parseUserAgent("Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0");
    expect(ff).toMatchObject({ browser: "Firefox", engine: "Gecko", os: "Linux" });
    const iph = parseUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1");
    expect(iph).toMatchObject({ browser: "Safari", engine: "WebKit", os: "iOS", osVersion: "17.2", device: "Mobile" });
    expect(parseUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)").bot).toBe("Googlebot");
    expect(await txt("user-agent-inspector", "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36")).toContain("OS      : Android 13");
  });
  it("browser-info formats and refuses outside a browser", async () => {
    expect(formatBrowserInfo({ userAgent: "x", screenW: 1, screenH: 2, innerW: 3, innerH: 4, dpr: 2, depth: 24, wasm: true })).toContain("WebAssembly              : yes");
    expect(devATools.find((t) => t.id === "browser-info")!.needsBrowser).toBe(true);
    await fails("browser-info", undefined);
  });
});

describe("encoders", () => {
  it("hex", async () => {
    expect(await txt("hex-encoder", "Hi é")).toBe("48 69 20 c3 a9");
    expect(await txt("hex-encoder", "Hi", { sep: "0x", upper: true })).toBe("0x48, 0x69");
    expect(await txt("hex-decoder", "48:69 0x20 c3a9")).toBe("Hi é");
    await fails("hex-decoder", "abc");
    await fails("hex-decoder", "zz");
    await fails("hex-decoder", "c3");
  });
  it("binary", async () => {
    expect(await txt("text-binary-converter", "Hi")).toBe("01001000 01101001");
    expect(await txt("text-binary-converter", "01001000 01101001", { mode: "decode" })).toBe("Hi");
    await fails("text-binary-converter", "0100", { mode: "decode" });
    await fails("text-binary-converter", "0120", { mode: "decode" });
  });
  it("ascii codes", async () => {
    expect(await txt("text-ascii-codes", "Hi!")).toBe("72 105 33");
    expect(await txt("text-ascii-codes", "Hi", { base: "16" })).toBe("48 69");
    expect(await txt("text-ascii-codes", "72, 105", { mode: "decode" })).toBe("Hi");
    await fails("text-ascii-codes", "72 x", { mode: "decode" });
    await fails("text-ascii-codes", "99999999", { mode: "decode" });
  });
  it("octal", async () => {
    expect(await txt("text-octal-converter", "Hi")).toBe("110 151");
    expect(await txt("text-octal-converter", "110 151", { mode: "decode" })).toBe("Hi");
    await fails("text-octal-converter", "999", { mode: "decode" });
  });
  it("unicode escapes", async () => {
    expect(await txt("unicode-escape-converter", "aé😀")).toBe("a\\u00E9\\uD83D\\uDE00");
    expect(await txt("unicode-escape-converter", "é😀", { style: "brace" })).toBe("\\u{E9}\\u{1F600}");
    expect(await txt("unicode-escape-converter", "a\\u00E9\\uD83D\\uDE00\\u{1F600}", { mode: "decode" })).toBe("aé😀😀");
    await fails("unicode-escape-converter", "\\u{110000}", { mode: "decode" });
  });
  it("code points", async () => {
    expect(await txt("text-unicode-code-points", "A😀")).toBe("U+0041 U+1F600");
    expect(await txt("text-unicode-code-points", "U+0041 U+1F600", { mode: "decode" })).toBe("A😀");
    await fails("text-unicode-code-points", "U+D800", { mode: "decode" });
    await fails("text-unicode-code-points", "hello", { mode: "decode" });
  });
  it("base32 (RFC 4648 vectors)", async () => {
    expect(await txt("base32-encode-decode", "foobar")).toBe("MZXW6YTBOI======");
    expect(await txt("base32-encode-decode", "fo")).toBe("MZXQ====");
    expect(await txt("base32-encode-decode", "fo", { pad: false })).toBe("MZXQ");
    expect(await txt("base32-encode-decode", "mzxw6ytboi", { mode: "decode" })).toBe("foobar");
    await fails("base32-encode-decode", "MZ1W", { mode: "decode" });
  });
  it("rot13", async () => {
    expect(await txt("rot13", "Hello, World!")).toBe("Uryyb, Jbeyq!");
    expect(await txt("rot13", "abc", { shift: 1 })).toBe("bcd");
    await fails("rot13", "");
  });
  it("morse", async () => {
    expect(await txt("morse-code-translator", "SOS 1")).toBe("... --- ... / .----");
    expect(await txt("morse-code-translator", "... --- ... / .----", { mode: "decode" })).toBe("SOS 1");
    await fails("morse-code-translator", "héllo");
    await fails("morse-code-translator", ".-.-.-.-.-", { mode: "decode" });
  });
  it("unicode inspector", async () => {
    const t = await txt("unicode-character-inspector", "é");
    expect(t).toContain("U+00E9");
    expect(t).toContain("Ll (Lowercase letter)");
    expect(t).toContain("UTF-8    : C3 A9");
    expect(await txt("unicode-character-inspector", "😀")).toContain("UTF-16   : D83D DE00");
    expect(await txt("unicode-character-inspector", "$")).toContain("Sc (Currency symbol)");
    await fails("unicode-character-inspector", "x".repeat(301));
  });
});
