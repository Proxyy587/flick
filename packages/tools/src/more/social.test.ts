import { describe, expect, it } from "vitest";
import { noopCtx } from "../util";
import { socialTools, captionFormatter, hashtagFormatter, lineBreakFormatter, socialCharacterCounter, threadSplitter, codeToImage, socialImageMaker } from "./social";
import { containRect, contrastColor, coverRect, fitText, parseHex, sizeByKey, wrapText } from "./social-draw";
import { detectLang, tokenize } from "./social-code";
import { characterTable, formatHashtags, smsInfo, splitThread, xWeightedLen, mastodonLen } from "./social-text";

const run = (t: { run: Function }, text: string, o: Record<string, string | number | boolean> = {}) => t.run({ text }, o, noopCtx());
const defaults = (t: { options: { key: string; default: string | number | boolean }[] }) => Object.fromEntries(t.options.map((x) => [x.key, x.default])) as Record<string, string | number | boolean>;

describe("catalog shape", () => {
  it("has unique ids and required fields", () => {
    const ids = socialTools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of socialTools) { expect(t.keywords.length).toBeGreaterThanOrEqual(3); expect(t.description.length).toBeLessThan(100); }
  });
});

describe("draw maths", () => {
  it("coverRect crops the long side centred", () => {
    expect(coverRect(2000, 1000, 100, 100)).toEqual({ x: 500, y: 0, w: 1000, h: 1000 });
    expect(coverRect(1000, 2000, 100, 100)).toEqual({ x: 0, y: 500, w: 1000, h: 1000 });
  });
  it("containRect letterboxes", () => {
    expect(containRect(2000, 1000, 100, 100)).toEqual({ x: 0, y: 25, w: 100, h: 50 });
  });
  it("fitText shrinks rather than cutting a word in two", () => { const r = fitText("Your headline here", 80, 400, (x, size) => x.length * size, 40, 5); expect(r.lines.join(" ")).toBe("Your headline here"); expect(r.size).toBeLessThanOrEqual(10); });
  it("wrapText wraps with a fake measure, keeps breaks, breaks long words", () => {
    const m = (s: string) => s.length;
    expect(wrapText("aa bb cc dd", 5, m)).toEqual(["aa bb", "cc dd"]);
    expect(wrapText("a\n\nb", 5, m)).toEqual(["a", "", "b"]);
    expect(wrapText("abcdefghij", 4, m)).toEqual(["abcd", "efgh", "ij"]);
  });
  it("fitText shrinks until the text fits", () => {
    const r = fitText("aaaa bbbb cccc dddd", 40, 40, (s, size) => s.length * size / 2, 40, 10, 1);
    expect(r.size).toBeLessThan(40);
    expect(r.lines.length * r.size).toBeLessThanOrEqual(40);
  });
  it("colours", () => {
    expect(parseHex("#fff")).toEqual([255, 255, 255]);
    expect(() => parseHex("blue")).toThrow(/hex/);
    expect(contrastColor("#ffffff")).toBe("#000000");
    expect(contrastColor("#000")).toBe("#ffffff");
  });
  it("sizes", () => {
    expect(sizeByKey("youtube-thumbnail")).toMatchObject({ w: 1280, h: 720 });
    expect(sizeByKey("youtube-banner").guides!(2560, 1440)[0]).toMatchObject({ w: 1546, h: 423, x: 507 });
    expect(() => sizeByKey("nope")).toThrow();
  });
});

describe("card tools (error paths; canvas parts are browser only)", () => {
  it("asks for a headline or photo", async () => {
    await expect(run(socialImageMaker, "  ", defaults(socialImageMaker))).rejects.toThrow(/headline or add a photo/);
  });
  it("rejects a bad colour before drawing", async () => {
    const t = socialTools.find((x) => x.id === "open-graph-image-maker")!;
    await expect(run(t, "Hi", { ...defaults(t), bg: "nope" })).rejects.toThrow(/colour/);
  });
});

describe("social-character-counter", () => {
  it("counts X links as 23 and emoji as 2", () => {
    expect(xWeightedLen("hi https://example.com/very/long/path")).toBe(3 + 23);
    expect(xWeightedLen("a😀")).toBe(3);
    expect(mastodonLen("a https://x.co/abcdef")).toBe(2 + 23);
  });
  it("sms segments", () => {
    expect(smsInfo("a".repeat(160))).toMatchObject({ encoding: "GSM-7", segments: 1 });
    expect(smsInfo("a".repeat(161))).toMatchObject({ segments: 2 });
    expect(smsInfo("€".repeat(81)).units).toBe(162);
    expect(smsInfo("日本")).toMatchObject({ encoding: "Unicode", units: 2, segments: 1 });
  });
  it("flags what is over", async () => {
    const r = characterTable("x".repeat(300));
    expect(r.over).toContain("X post");
    expect(r.over).not.toContain("LinkedIn post");
    const out = await run(socialCharacterCounter, "hello");
    expect(out.text).toMatch(/X post\s+5\s+280\s+275/);
  });
  it("fails on empty input", async () => { await expect(run(socialCharacterCounter, "")).rejects.toThrow(); });
});

describe("hashtag-formatter", () => {
  it("camel-cases, dedupes, skips numbers", () => {
    const r = formatHashtags("summer vibes, #SUMMERvibes, 2024, travel-photo", { style: "camel", stripAccents: false, max: 0 });
    expect(r.tags).toEqual(["#SummerVibes", "#TravelPhoto"]);
    expect(r.skipped[0]).toMatch(/2024/);
  });
  it("handles space separated hashtags, lowercase, accents and max", () => {
    expect(formatHashtags("#Café #Dog #cat", { style: "lower", stripAccents: true, max: 2 }).tags).toEqual(["#cafe", "#dog"]);
  });
  it("tool errors when nothing usable", async () => {
    await expect(run(hashtagFormatter, "!!! ???", defaults(hashtagFormatter))).rejects.toThrow(/No usable/);
    expect((await run(hashtagFormatter, "one two", defaults(hashtagFormatter))).text).toBe("#One #Two");
  });
});

describe("line-break-formatter", () => {
  it("fills empty lines with U+2800", async () => {
    const r = await run(lineBreakFormatter, "a\n\nb", defaults(lineBreakFormatter));
    expect(r.text).toBe("a\n⠀\nb");
  });
  it("collapses and supports a dot", async () => {
    const r = await run(lineBreakFormatter, "a\n\n\n\nb", { char: "dot", collapse: true });
    expect(r.text).toBe("a\n.\nb");
  });
});

describe("caption-formatter", () => {
  it("moves unique hashtags to the end and keeps blank lines", async () => {
    const r = await run(captionFormatter, "Hello #Fun world\n\nSecond #fun #Travel", defaults(captionFormatter));
    expect(r.text).toBe("Hello world\n⠀\nSecond\n⠀\n#Fun #Travel");
    expect(r.meta.hashtags).toBe(2);
  });
  it("warns over the hashtag limit", async () => {
    const tags = Array.from({ length: 32 }, (_, i) => `#t${i}`).join(" ");
    const r = await run(captionFormatter, `hi ${tags}`, { ...defaults(captionFormatter), maxTags: 30 });
    expect(r.meta.warning).toMatch(/32 hashtags/);
  });
});

describe("thread-splitter", () => {
  const long = Array.from({ length: 20 }, (_, i) => `This is sentence number ${i + 1} of the thread.`).join(" ");
  it("splits on sentences, numbers, stays within limit", () => {
    const posts = splitThread(long, "x", "suffix");
    expect(posts.length).toBeGreaterThan(2);
    posts.forEach((p, i) => { expect(xWeightedLen(p)).toBeLessThanOrEqual(280); expect(p.endsWith(` ${i + 1}/${posts.length}`)).toBe(true); });
    expect(posts[0]).toMatch(/^This is sentence number 1 /);
  });
  it("bluesky uses 300 and prefix numbering", () => {
    const posts = splitThread(long, "bluesky", "prefix");
    expect(posts[0]!.startsWith(`1/${posts.length} `)).toBe(true);
    posts.forEach((p) => expect([...p].length).toBeLessThanOrEqual(300));
  });
  it("short text stays one post, huge word is hard split, empty fails", () => {
    expect(splitThread("hello", "x", "suffix")).toEqual(["hello"]);
    const posts = splitThread("a".repeat(700), "x", "none");
    expect(posts.map((p) => p.length)).toEqual([280, 280, 140]);
    expect(() => splitThread("  ", "x", "none")).toThrow();
  });
  it("tool joins with separators", async () => {
    const r = await run(threadSplitter, long, defaults(threadSplitter));
    expect(r.text).toContain("\n\n---\n\n");
  });
});

describe("code tokenizer", () => {
  const flat = (code: string, lang: Parameters<typeof tokenize>[1]) => tokenize(code, lang).flat();
  it("js", () => {
    const t = flat('const x = foo("a", 1); // hi', "js");
    expect(t.find((k) => k.text === "const")?.kind).toBe("keyword");
    expect(t.find((k) => k.text === "foo")?.kind).toBe("fn");
    expect(t.find((k) => k.text === '"a"')?.kind).toBe("string");
    expect(t.find((k) => k.text === "1")?.kind).toBe("number");
    expect(t.at(-1)).toEqual({ text: "// hi", kind: "comment" });
  });
  it("python, with multi-line strings split into lines", () => {
    const l = tokenize('def f():\n    """doc\n    more"""\n    return 1', "python");
    expect(l).toHaveLength(4);
    expect(l[0]![0]).toEqual({ text: "def", kind: "keyword" });
    expect(l[1]![1]!.kind).toBe("string");
    expect(l[2]!.at(-1)!.kind).toBe("string");
  });
  it("json keys vs values", () => {
    const t = flat('{"a": "b", "n": -1.5, "t": true}', "json");
    expect(t.find((k) => k.text === '"a"')?.kind).toBe("prop");
    expect(t.find((k) => k.text === '"b"')?.kind).toBe("string");
    expect(t.find((k) => k.text === "-1.5")?.kind).toBe("number");
    expect(t.find((k) => k.text === "true")?.kind).toBe("keyword");
  });
  it("css", () => {
    const t = flat(".a:hover { color: #fff; margin: 4px }", "css");
    expect(t.find((k) => k.text === "color")?.kind).toBe("prop");
    expect(t.find((k) => k.text === "#fff")?.kind).toBe("number");
    expect(t.find((k) => k.text === ".a")?.kind).toBe("type");
  });
  it("html", () => {
    const t = flat('<a href="x">hi</a>', "html");
    expect(t[0]).toEqual({ text: "<a", kind: "tag" });
    expect(t.find((k) => k.text === "href")?.kind).toBe("attr");
    expect(t.find((k) => k.text === '"x"')?.kind).toBe("string");
  });
  it("shell", () => {
    const t = flat('git commit -m "x" # note', "shell");
    expect(t.find((k) => k.text.includes("-m"))?.kind).toBe("attr");
    expect(t.at(-1)!.kind).toBe("comment");
  });
  it("detects languages", () => {
    expect(detectLang('{"a":1}')).toBe("json");
    expect(detectLang("<div>x</div>")).toBe("html");
    expect(detectLang("def a():\n  pass")).toBe("python");
    expect(detectLang("npm install foo")).toBe("shell");
    expect(detectLang("const a = 1;")).toBe("js");
  });
  it("tool rejects empty and oversized code", async () => {
    await expect(run(codeToImage, "", defaults(codeToImage))).rejects.toThrow();
    await expect(run(codeToImage, "x\n".repeat(400), defaults(codeToImage))).rejects.toThrow();
  });
});
