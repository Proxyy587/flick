import { describe, expect, it } from "vitest";
import { ToolError } from "@flick/core";
import { registry, noopCtx } from "../index";
import { parseCsv } from "../developer";
import { makePassphrase, redactText, stripJpegMetadata, parseOtpauth } from "./security";
import { WORDS } from "./security-words";

const run = (id: string, text: string | undefined, opts: Record<string, string | number | boolean> = {}) => {
  const t = registry.get(id)!;
  const o = Object.fromEntries(t.options.map((f) => [f.key, f.default]));
  return t.run({ text }, { ...o, ...opts }, noopCtx());
};
const txt = async (id: string, text: string, opts = {}) => (await run(id, text, opts)).text!;
const fails = (id: string, text: string, opts = {}, msg?: RegExp) =>
  expect(run(id, text, opts)).rejects.toSatisfy((e: unknown) => e instanceof ToolError && (!msg || msg.test(e.message)));
const BIG = "12345678901234567890";

describe("data converters", () => {
  it("keeps quotes that are part of a CSV value", () => {
    expect(parseCsv('"a" b,c\n"x" ,"y""z"\n"q "w" e",2')).toEqual([['"a" b', "c"], ["x", 'y"z'], ['"q "w" e"', "2"]]);
  });
  it("does not lose CSV cells, ignores a BOM and keeps __proto__ and long digits", async () => {
    expect(JSON.parse(await txt("csv-to-json", "\uFEFFa,a,\n1,2,3,4"))).toEqual([{ a: "1", a_2: "2", column_3: "3", column_4: "4" }]);
    expect(await txt("csv-to-json", `__proto__,id\n1,${BIG}`)).toContain(`"__proto__": "1",\n    "id": "${BIG}"`);
  });
  it("keeps long integers and __proto__ through JSON tools", async () => {
    const src = `{"__proto__":1,"id":${BIG}}`;
    expect(await txt("json-formatter", src, { mode: "minify", sort: true })).toBe(src);
    expect((await run("json-formatter", BIG)).meta!.type).toBe("number");
    expect(await txt("json-to-csv", `[{"id":${BIG},"n":{"v":${BIG}}}]`)).toBe(`id,n\n${BIG},"{""v"":${BIG}}"`);
    expect(await txt("yaml-json", `id: ${BIG}`)).toContain(`"id": ${BIG}`);
    expect(await txt("yaml-json", src, { mode: "j2y" })).toContain(`id: ${BIG}`);
  });
  it("does not read inherited keys and survives deep nesting", async () => {
    expect(await txt("json-to-csv", '[{"constructor":1},{"a":2}]')).toBe("constructor,a\n1,\n,2");
    await fails("json-to-csv", "[]");
    await fails("json-formatter", "[".repeat(200000) + "]".repeat(200000), { sort: true });
  });
});

describe("encodings", () => {
  it("leaves prototype names alone", async () => {
    expect(await txt("html-decoder", "&constructor; &toString; &amp;")).toBe("&constructor; &toString; &");
    expect(await txt("html-entities", "&constructor; &amp;", { mode: "decode" })).toBe("&constructor; &");
    await fails("morse-code-translator", "constructor", { mode: "decode" });
    await fails("mime-type-lookup", "constructor");
  });
  it("says when Base64 holds a file", async () => {
    await fails("base64", "iVBORw0KGgo=", { mode: "decode" }, /file/);
    await fails("base64-decoder", "iVBORw0KGgo=", {}, /PNG/);
  });
});

describe("urls", () => {
  it("reads host:port as a web address", async () => {
    expect(await txt("url-parser", "localhost:3000/a")).toContain("Hostname : localhost");
    expect(await txt("url-parser", "example.com:8080")).toContain("Port     : 8080");
  });
  it("keeps a ? inside a bare query and handles __proto__", async () => {
    expect(await txt("query-string-parser", "q=why?&n=1")).toBe("q = why?\nn = 1");
    expect(await txt("query-string-parser", "constructor=1&__proto__=2", { format: "json" })).toBe('{\n  "constructor": "1",\n  "__proto__": "2"\n}');
  });
});

describe("cron", () => {
  const days = async (expr: string) => new Set((await txt("cron-expression-helper", expr, { utc: true, count: 40 })).split("\n").slice(3).map((l) => new Date(l.slice(0, 10) + "T00:00Z").getUTCDay()));
  it("treats 7 as Sunday in ranges and steps", async () => {
    expect(await days("0 0 * * 5-7")).toEqual(new Set([5, 6, 0]));
    expect(await days("0 0 * * FRI-SUN")).toEqual(new Set([5, 6, 0]));
    expect(await days("0 0 * * 0-7")).toEqual(new Set([0, 1, 2, 3, 4, 5, 6]));
    expect(await days("0 0 * * */2")).toEqual(new Set([0, 2, 4, 6]));
    expect(await days("0 0 * * 7")).toEqual(new Set([0]));
  });
  it("ANDs day fields when one starts with *", async () => {
    expect(await days("0 0 */2 * 1")).toEqual(new Set([1]));
    expect(await txt("cron-expression-helper", "*/5 * * * * *")).toMatch(/^Every 5 seconds, every minute/);
  });
});

describe("sql, curl, markup", () => {
  it("never splits literals", async () => {
    expect(await txt("sql-minifier", "select N'é', 0xFF, \"a\" \"b\"")).toBe("select N'é',0xFF,\"a\" \"b\"");
    expect(await txt("sql-formatter", "select * from #tmp")).toContain("#tmp");
    expect(await txt("sql-minifier", "# note\nselect $fn$ a  b $fn$")).toBe("select $fn$ a  b $fn$");
    const long = "a".repeat(500);
    expect(await txt("sql-minifier", `select ${long}`)).toBe(`select ${long}`);
  });
  it("curl refuses @file and keeps long ids", async () => {
    await fails("curl-converter", "curl -d @body.json https://a.dev", {}, /file/);
    expect(await txt("curl-converter", `curl https://a.dev --json '{"id":${BIG}}'`)).toContain(BIG);
    expect(await txt("curl-converter", "$ curl https://a.dev")).toContain("a.dev");
  });
  it("minifiers keep meaningful spaces", async () => {
    expect(await txt("xml-formatter", "<p>Hello <b>w</b> there</p>", { mode: "minify" })).toBe("<p>Hello <b>w</b> there</p>");
    expect(await txt("html-minifier", "<p>10\u00a0\u00a0km</p>")).toBe("<p>10\u00a0\u00a0km</p>");
    expect(await txt("html-formatter", "<div><constructor>x</constructor></div>")).toContain("<constructor>");
  });
  it("yaml sort keeps comments", async () => {
    expect(await txt("yaml-formatter", "b: 1 # bee\na: 2", { sort: true })).toBe("a: 2\nb: 1 # bee");
  });
});

describe("reference, git, time, tokens", () => {
  it("finds dotted MIME types", async () => {
    expect(await txt("mime-type-lookup", "application/vnd.ms-excel")).toContain(".xls");
  });
  it("parses tag raw links and chmod specials", async () => {
    expect(await txt("github-url-parser", "https://raw.githubusercontent.com/a/b/refs/tags/v1/src/x.ts")).toContain("Path: src/x.ts");
    expect(await txt("chmod-calculator", "4755")).toContain("u=rwxs,g=rx,o=rx");
    await fails("chmod-calculator", "rwxrwxrws");
  });
  it("reads microseconds and rejects impossible dates", async () => {
    expect(await txt("timestamp-converter", "1700000000000000")).toContain("2023-11-14T22:13:20.000Z");
    await fails("timestamp-converter", "2024-02-30");
  });
  it("jwt signer refuses rounding and warns on short secrets", async () => {
    await fails("jwt-signer", `{"id":${BIG}}`, { key: "k" });
    expect((await run("jwt-signer", "{}", { key: "k" })).meta!.warning).toMatch(/Short/);
  });
  it("token tools survive huge dates and keep long ids", async () => {
    const p = (s: string) => btoa(s).replace(/=/g, "");
    const t = `${p('{"alg":"HS256"}')}.${p(`{"exp":1e20,"constructor":1,"id":${BIG}}`)}.x`;
    const r = await run("jwt-decoder", t);
    expect(r.meta!.exp).toBe("not a readable date");
    expect(r.text).toContain(`"id": ${BIG}`);
    expect(await txt("token-inspector", t)).toContain("  constructor: 1");
  });
});

describe("security", () => {
  it("word list is large and unique", () => {
    expect(WORDS.length).toBeGreaterThan(1000);
    expect(new Set(WORDS).size).toBe(WORDS.length);
    expect(makePassphrase({ words: 4, separator: "-", capitalize: false, addNumber: false }).text.split("-")).toHaveLength(4);
  });
  const all = { emails: true, phones: true, cards: true, names: [] };
  it("redacts a card next to another number and unicode emails", () => {
    expect(redactText("order 12 4111 1111 1111 1111 ok", all, "label").text).toBe("order 12 [CARD] ok");
    expect(redactText("josé@exämple.com", all, "label").text).toBe("[EMAIL]");
    expect(redactText("host 192.168.100.200 on 2024-01-15 10:30", all, "label").text).toBe("host 192.168.100.200 on 2024-01-15 10:30");
  });
  it("cuts trailing pictures and every APP1 from a JPEG", () => {
    const seg = (m: number, s: string) => [0xff, m, 0, s.length + 2, ...[...s].map((c) => c.charCodeAt(0))];
    const main = [0xff, 0xd8, ...seg(0xe1, "other GPS"), 0xff, 0xda, 0, 2, 1, 0xff, 0, 2, 0xff, 0xd9];
    const r = stripJpegMetadata(Uint8Array.from([...main, 0xff, 0xd8, ...seg(0xe1, "Exif secret"), 0xff, 0xd9]), { keepOrientation: true, removeAll: true });
    expect([...r.bytes]).toEqual([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 0xff, 0, 2, 0xff, 0xd9]);
  });
  it("rejects unsupported otpauth settings", () => {
    expect(() => parseOtpauth("otpauth://totp/a?secret=ABC&algorithm=MD5")).toThrow(ToolError);
  });
});

describe("every audited tool", () => {
  it("fails in plain English on hostile text", async () => {
    const ids = registry.all().filter((t) => (t.category === "developer" || t.category === "security") && t.accepts.text && !t.needsBrowser && !t.studio).map((t) => t.id);
    const nasty = ["__proto__", "constructor", "\ud800", "%", "{", "<", "'", "😀\u0000", "=&=", "a".repeat(20000)];
    const bad: string[] = [];
    for (const id of ids) for (const s of nasty) {
      try { await run(id, s); } catch (e) { if (!(e instanceof ToolError)) bad.push(`${id} ${JSON.stringify(s.slice(0, 12))}: ${(e as Error).message}`); }
    }
    expect(bad).toEqual([]);
  }, 60_000);
});
