import { describe, expect, it } from "vitest";
import { CATEGORIES, ToolError } from "@gizmobit/core";
import { noopCtx } from "../util";
import { textMoreTools, STYLES, applyStyle, toPlainText, diffLines, readability, countSyllables } from "./text";
import { parseMarkdown, htmlToMarkdown, formatMarkdown, markdownToc, extractMarkdownLinks, stripHtml } from "./text-md";

const go = (id: string, text: string | undefined, opts: Record<string, string | number | boolean> = {}) => {
  const t = textMoreTools.find((x) => x.id === id);
  if (!t) throw new Error(`no tool ${id}`);
  const o = Object.fromEntries(t.options.map((f) => [f.key, f.default]));
  return t.run({ text }, { ...o, ...opts }, noopCtx());
};
const out = async (id: string, text: string, opts = {}) => (await go(id, text, opts)).text ?? "";

describe("catalog shape", () => {
  it("has unique ids, valid categories and sane metadata", () => {
    const ids = textMoreTools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of textMoreTools) {
      expect(CATEGORIES).toContain(t.category);
      expect(t.description.length).toBeLessThan(100);
      expect(t.keywords.length).toBeGreaterThanOrEqual(3);
      expect(t.processing).toBe("local");
    }
  });
  it("rejects empty input for every tool that needs text", async () => {
    for (const t of textMoreTools.filter((x) => x.accepts.text && x.id !== "lorem-ipsum-generator"))
      await expect(go(t.id, "   ")).rejects.toBeInstanceOf(ToolError);
  });
});

describe("markdown parser", () => {
  it("renders common syntax", () => {
    const { html, headings } = parseMarkdown("# Hi *there*\n\nSome **bold** and `code` and [a](https://x.com).\n\n- one\n- two\n  - nested\n\n1. a\n2. b\n\n> quote\n\n```js\n<b>\n```\n\n| A | B |\n|---|:-:|\n| 1 | 2 |");
    expect(html).toContain('<h1 id="hi-there">Hi <em>there</em></h1>');
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<code>code</code>");
    expect(html).toContain('<a href="https://x.com" rel="noopener noreferrer">a</a>');
    expect(html).toContain("<li>one</li>");
    expect(html).toMatch(/<li>two\n<ul>\n<li>nested<\/li>\n<\/ul><\/li>/);
    expect(html).toContain("<ol>");
    expect(html).toContain("<blockquote>");
    expect(html).toContain('<code class="language-js">&lt;b&gt;</code>');
    expect(html).toContain('<th style="text-align:center">B</th>');
    expect(headings[0]?.id).toBe("hi-there");
  });
  it("sanitizes scripts, raw html and unsafe links", () => {
    const { html } = parseMarkdown('<script>alert(1)</script>\n\n[x](javascript:alert(1)) ![i](data:text/html;base64,AA) [ok](mailto:a@b.co)\n\n<img src=x onerror=alert(1)>');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('href="mailto:a@b.co"');
  });
  it("de-duplicates heading ids like GitHub", () => {
    const { headings } = parseMarkdown("# A b\n\n# A b\n\nSetext\n---");
    expect(headings.map((h) => h.id)).toEqual(["a-b", "a-b-1", "setext"]);
  });
});

describe("markdown tools", () => {
  it("markdown-editor and markdown-to-html", async () => {
    const r = await out("markdown-editor", "# T\n\n## Sub\n\ntext");
    expect(r).toContain("<!-- Outline\nT\n  Sub\n-->");
    expect(r).toContain("<h2");
    expect(await out("markdown-to-html", "# T", { ids: false })).toBe("<h1>T</h1>");
    await expect(go("markdown-to-html", "")).rejects.toBeInstanceOf(ToolError);
  });
  it("markdown-preview makes an escaped html file", async () => {
    const r = await go("markdown-preview", "# A & B \"q\"\n\nhello");
    const f = r.files?.[0];
    expect(f?.name).toBe("preview.html");
    const html = new TextDecoder().decode(f?.bytes);
    expect(html).toContain("<title>A &amp; B &quot;q&quot;</title>");
    expect(html).not.toMatch(/<script/i);
    expect(html.startsWith("<!doctype html>")).toBe(true);
  });
  it("html-to-markdown", async () => {
    const md = htmlToMarkdown('<h2>Hi</h2><p>A <strong>b</strong> <a href="https://x.com">link</a> <a href="javascript:x">bad</a></p><ul><li>one</li><li>two</li></ul><script>evil()</script><pre><code class="language-js">a &lt; b</code></pre>');
    expect(md).toBe("## Hi\n\nA **b** [link](https://x.com) bad\n\n- one\n- two\n\n```js\na < b\n```");
    expect(htmlToMarkdown("<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>")).toBe("| A | B |\n| --- | --- |\n| 1 | 2 |");
    await expect(go("html-to-markdown", "")).rejects.toBeInstanceOf(ToolError);
  });
  it("markdown-toc-generator", async () => {
    const md = "# Title\n\n## Part One\n\n### Deep\n\n## Part One\n\n```\n# not heading\n```";
    expect(markdownToc(md, 1, 3)).toBe("- [Title](#title)\n  - [Part One](#part-one)\n    - [Deep](#deep)\n  - [Part One](#part-one-1)");
    expect(await out("markdown-toc-generator", md, { min: 2, max: 2 })).toBe("- [Part One](#part-one)\n- [Part One](#part-one-1)");
    await expect(go("markdown-toc-generator", "no headings here")).rejects.toBeInstanceOf(ToolError);
  });
  it("markdown-link-extractor", async () => {
    const md = "See [a](https://a.com) and ![pic](https://i.com/p.png) and [ref][r] and <https://auto.com>.\n\n[r]: https://ref.com\n\n`[x](https://code.com)`";
    const links = extractMarkdownLinks(md);
    expect(links.map((l) => l.url).sort()).toEqual(["https://a.com", "https://auto.com", "https://i.com/p.png", "https://ref.com", "https://ref.com"]);
    expect(await out("markdown-link-extractor", md, { urlsOnly: true })).toContain("https://i.com/p.png");
    expect(await out("markdown-link-extractor", "nothing")).toBe("No links found.");
  });
  it("markdown-formatter", async () => {
    expect(formatMarkdown("Title\n=====\n* a\n+ b\n\n\n\n#Not\n##   Two ##\ntext   \n")).toBe("# Title\n\n- a\n- b\n\n#Not\n\n## Two\n\ntext\n");
    expect(formatMarkdown("```\n* keep   \n\n\n```")).toBe("```\n* keep   \n\n\n```\n");
    await expect(go("markdown-formatter", "")).rejects.toBeInstanceOf(ToolError);
  });
  it("markdown-diff", async () => {
    const r = await go("markdown-diff", "a\nb\nc\n---\na\nB\nc");
    expect(r.text).toBe("  a\n- b\n+ B\n  c");
    expect(r.meta).toMatchObject({ added: 1, removed: 1 });
    expect((await go("markdown-diff", "x\n---\nx")).text).toBe("No differences.");
    await expect(go("markdown-diff", "no separator")).rejects.toBeInstanceOf(ToolError);
    expect(diffLines(["a"], []).map((d) => d.op)).toEqual(["-"]);
  });
});

describe("statistics tools", () => {
  it("text-analyzer", async () => {
    const r = await go("text-analyzer", "The cat sat. The dog ran.\n\nNew paragraph here.");
    expect(r.meta).toMatchObject({ Words: 9, Sentences: 3, Paragraphs: 2 });
    expect(readability("The cat sat on the mat.").flesch).toBeGreaterThan(90);
    expect(countSyllables("banana")).toBe(3);
  });
  it("character-counter", async () => {
    const r = await go("character-counter", "héllo wörld");
    expect(r.meta).toMatchObject({ "With spaces": 11, "Without spaces": 10, "Bytes (UTF-8)": 13 });
  });
  it("reading-time-calculator", async () => {
    const r = await go("reading-time-calculator", Array(238).fill("word").join(" "));
    expect(r.meta).toMatchObject({ Words: 238, "Reading time": "1 min", "Speaking time": "1 min 35 sec" });
  });
  it("sentence-counter, paragraph-counter, line-counter", async () => {
    expect((await go("sentence-counter", "One. Two! Three?")).meta).toMatchObject({ Sentences: 3 });
    expect((await go("paragraph-counter", "a\n\nb\n\n\nc")).meta).toMatchObject({ Paragraphs: 3 });
    const l = await go("line-counter", "ab\n\nlonger line\nx");
    expect(l.meta).toMatchObject({ Lines: 4, "Blank lines": 1, "Longest line": "11 chars (line 3)" });
  });
});

describe("cleaning tools", () => {
  it("text-cleaner", async () => {
    expect(await out("text-cleaner", "  b \n\n\n a\nb\n b ", { dedupe: true, sort: "az" })).toBe("\na\nb".replace(/^\n/, "") );
  });
  it("text-cleaner collapses blanks by default", async () => {
    expect(await out("text-cleaner", "a\n\n\n\nb")).toBe("a\n\nb");
    expect(await out("text-cleaner", "a\n\n\nb", { blanks: "remove" })).toBe("a\nb");
  });
  it("trim-whitespace", async () => {
    expect(await out("trim-whitespace", "  a  \n\tb ")).toBe("a\nb");
    expect(await out("trim-whitespace", "  a  ", { mode: "start" })).toBe("a  ");
  });
  it("remove-extra-spaces", async () => {
    expect(await out("remove-extra-spaces", "a    b \t c  ")).toBe("a b c");
    expect(await out("remove-extra-spaces", "  a   b", { keepIndent: true })).toBe("  a b");
  });
  it("strip-html-tags", async () => {
    expect(await out("strip-html-tags", "<p>Hi &amp; <b>bye</b></p><script>x()</script><p>Two</p>")).toBe("Hi & bye\nTwo");
    expect(stripHtml("<i>a</i> &lt;b&gt;", false)).toBe("a <b>");
  });
  it("smart-quotes-to-straight", async () => {
    expect(await out("smart-quotes-to-straight", "“Hi,” she said — it’s ok…")).toBe('"Hi," she said — it\'s ok…');
    expect(await out("smart-quotes-to-straight", "a—b…", { dashes: true })).toBe("a--b...");
  });
  it("shuffle-lines is seedable and keeps the lines", async () => {
    const text = Array.from({ length: 20 }, (_x, i) => `line${i}`).join("\n");
    const a = await out("shuffle-lines", text, { seed: "x" }), b = await out("shuffle-lines", text, { seed: "x" });
    expect(a).toBe(b);
    expect(a.split("\n").sort()).toEqual(text.split("\n").sort());
    expect(a).not.toBe(text);
  });
  it("line-numbers round trip", async () => {
    const added = await out("line-numbers", "a\nb\nc", { start: 8 });
    expect(added).toBe(" 8. a\n 9. b\n10. c");
    expect(await out("line-numbers", added, { mode: "remove" })).toBe("a\nb\nc");
    expect(await out("line-numbers", "a\nb", { sep: " | ", pad: false })).toBe("1 | a\n2 | b");
  });
  it("whitespace-visualizer", async () => {
    const r = await go("whitespace-visualizer", "a b\tc d​e\n");
    expect(r.text).toBe("a·b→\tc⍽d[ZWSP]e¶\n");
    expect(r.meta).toMatchObject({ spaces: 1, tabs: 1, nbsp: 1, "zero-width": 1, newlines: 1 });
  });
});

describe("finders and extractors", () => {
  it("duplicate-word-finder", async () => {
    const r = await out("duplicate-word-finder", "This is the the best. Coffee coffee? Apple apple apple pie apple.", { min: 3 });
    expect(r).toContain("the the  (x1)");
    expect(r).toContain("coffee coffee");
    expect(r).toContain("apple  4");
    expect(await out("duplicate-word-finder", "all words differ here")).toContain("Doubled words: none");
  });
  it("repeated-phrase-finder", async () => {
    const r = await out("repeated-phrase-finder", "open the red door then open the red window", { size: 3 });
    expect(r).toContain("open the red  (x2)");
    expect(await out("repeated-phrase-finder", "nothing repeats here at all")).toBe("No repeated phrases found.");
  });
  it("extract-hashtags and mentions", async () => {
    expect(await out("extract-hashtags", "Love #Rust and #rust_lang! issue #123 a#b #Rust")).toBe("#Rust\n#rust_lang");
    expect(await out("extract-mentions", "hi @alice and @bob_1, mail me@x.com @alice")).toBe("@alice\n@bob_1");
    expect(await out("extract-hashtags", "none")).toBe("Nothing found.");
  });
  it("extract-numbers", async () => {
    expect(await out("extract-numbers", "I paid 1,234.50 for 3 items, -7 left, .5 extra", { unique: false })).toBe("1,234.50\n3\n-7\n.5");
  });
  it("extract-phone-numbers", async () => {
    const r = await out("extract-phone-numbers", "Call +1 (555) 123-4567 or 555-123-4567 or 5551234567. Date 2024-01-15.");
    expect(r.split("\n")).toEqual(["+1 (555) 123-4567", "555-123-4567", "5551234567"]);
  });
});

describe("case tools", () => {
  const cases: [string, string, string][] = [
    ["camelcase-converter", "hello World_foo-bar", "helloWorldFooBar"],
    ["pascalcase-converter", "hello world", "HelloWorld"],
    ["snakecase-converter", "helloWorld Foo", "hello_world_foo"],
    ["kebabcase-converter", "Hello World", "hello-world"],
    ["constant-case-converter", "max retry count", "MAX_RETRY_COUNT"],
    ["dotcase-converter", "Server Port", "server.port"],
    ["pathcase-converter", "user profile id", "user/profile/id"],
    ["lowercase-converter", "ABC Def", "abc def"],
    ["uppercase-converter", "abc Def", "ABC DEF"],
    ["title-case-converter", "hello wORLD", "Hello World"],
    ["sentence-case-converter", "HELLO there. how are you?", "Hello there. How are you?"],
  ];
  for (const [id, input, want] of cases) it(`${id}`, async () => { expect(await out(id, input)).toBe(want); });
  it("works line by line", async () => { expect(await out("snakecase-converter", "Foo Bar\nBaz Qux")).toBe("foo_bar\nbaz_qux"); });
});

describe("lorem-ipsum-generator", () => {
  it("is seedable and respects counts", async () => {
    const a = await out("lorem-ipsum-generator", "", { unit: "words", count: 12, seed: "s" });
    expect(a.split(" ")).toHaveLength(12);
    expect(a.startsWith("Lorem ipsum dolor sit amet")).toBe(true);
    expect(await out("lorem-ipsum-generator", "", { unit: "paragraphs", count: 3, seed: "s" })).toBe(await out("lorem-ipsum-generator", "", { unit: "paragraphs", count: 3, seed: "s" }));
    expect((await out("lorem-ipsum-generator", "", { unit: "paragraphs", count: 4 })).split("\n\n")).toHaveLength(4);
    const s = await out("lorem-ipsum-generator", "", { unit: "sentences", count: 5, classic: false, seed: "q" });
    expect(s.match(/\./g)).toHaveLength(5);
  });
  it("rejects bad counts", async () => {
    await expect(go("lorem-ipsum-generator", "", { count: 0 })).rejects.toBeInstanceOf(ToolError);
    await expect(go("lorem-ipsum-generator", "", { count: 5000 })).rejects.toBeInstanceOf(ToolError);
  });
});

describe("unicode text styles", () => {
  it("offers at least 30 styles with unique ids", () => {
    expect(STYLES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(STYLES.map((s) => s.id)).size).toBe(STYLES.length);
  });
  it("bold, italic, cursive", async () => {
    expect(await out("bold-text-generator", "Hi 1")).toBe("𝐇𝐢 𝟏");
    expect(await out("italic-text-generator", "hi")).toBe("ℎ𝑖");
    expect(await out("cursive-text-generator", "Be")).toBe("ℬℯ");
  });
  it("strikethrough, small caps, upside down, bubble", async () => {
    expect(await out("strikethrough-text", "a b")).toBe("a̶ b̶");
    expect(await out("small-caps-text", "Hello")).toBe("ʜᴇʟʟᴏ");
    expect(await out("upside-down-text", "hello")).toBe("ollǝɥ");
    expect(await out("bubble-text", "Ab1")).toBe("Ⓐⓑ①");
    expect(await out("bubble-text", "A", { style: "squared-filled" })).toBe("🅰");
  });
  it("fancy-text-generator lists every style", async () => {
    const r = await go("fancy-text-generator", "Hi");
    expect(r.text?.split("\n")).toHaveLength(STYLES.length);
  });
  it("fancy-text-to-plain-text reverses styles", async () => {
    for (const s of STYLES.filter((x) => x.id !== "small-caps" && x.id !== "upside-down" && x.id !== "wide" && x.id !== "circled-filled" && x.id !== "squared" && x.id !== "squared-filled" && x.id !== "regional" && x.id !== "superscript")) {
      expect(toPlainText(applyStyle("Hello 123", s)).replace(/\s/g, "")).toBe(s.id === "parenthesized" || s.id === "circled" ? "Hello123" : "Hello123");
    }
    expect(toPlainText(applyStyle("Hello", styleOf("upside-down")), true)).toBe("Hello");
    expect(await out("fancy-text-to-plain-text", "𝐇𝐢 s̶t̶r̶i̶k̶e̶")).toBe("Hi strike");
  });
});

const styleOf = (id: string) => STYLES.find((s) => s.id === id)!;
