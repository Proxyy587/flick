import { describe, expect, it } from "vitest";
import { autoCols, buildBioPage, collageLayout, compareTables, coverRect, parseBioLinks, readability, syllables, transpose, unpivot } from "./tranche7-lib";

const T = (h: string, ...rows: string[]) => ({ header: h.split(","), rows: rows.map((r) => r.split(",")) });

describe("compareTables", () => {
  it("matches by key, not position, and reports each kind of change", () => {
    const a = T("id,name,qty", "1,Ann,5", "2,Bob,6", "3,Cy,7"), b = T("id,name,qty", "3,Cy,7", "1,Ann,9", "4,Di,1");
    const r = compareTables(a, b, ["id"], true);
    expect([r.added, r.removed, r.changed, r.same]).toEqual([1, 1, 1, 1]);
    expect(r.rows.map((x) => x[0])).toEqual(["added", "changed", "removed"]);
    expect(r.rows[1]![1]).toBe("qty: 5 → 9");
  });
  it("loose mode ignores case and spacing, strict does not", () => {
    const a = T("id,n", "1,Ann  Lee"), b = T("id,n", "1,ann lee");
    expect(compareTables(a, b, ["id"], true).changed).toBe(0);
    expect(compareTables(a, b, ["id"], false).changed).toBe(1);
  });
  it("supports a composite key and a numeric column reference, and reports repeats", () => {
    const a = T("a,b,v", "1,x,1", "1,y,2", "1,y,3"), b = T("a,b,v", "1,x,1", "1,y,9");
    const r = compareTables(a, b, ["1", "b"], true);
    expect(r.dupKeys).toBe(1); expect(r.changed).toBe(1);
  });
  it("explains a missing key column", () => { expect(() => compareTables(T("id"), T("id"), ["zip"], true)).toThrow(/no column "zip"/); expect(() => compareTables(T("id"), T("id"), [], true)).toThrow(/identify a row/); });
  it("notes columns present in only one file", () => { const r = compareTables(T("id,old", "1,a"), T("id,new", "1,a"), ["id"], true); expect(r.onlyInOld).toEqual(["old"]); expect(r.onlyInNew).toEqual(["new"]); });
});

describe("transpose and unpivot", () => {
  it("transposes a ragged table", () => expect(transpose([["a", "b", "c"], ["d"]])).toEqual([["a", "d"], ["b", ""], ["c", ""]]));
  it("unpivots the other columns and can skip empties", () => {
    const r = unpivot(T("Name,Jan,Feb", "N,1,", "S,3,4"), ["Name"], [], "M", "V", true);
    expect(r.header).toEqual(["Name", "M", "V"]); expect(r.rows).toEqual([["N", "Jan", "1"], ["S", "Jan", "3"], ["S", "Feb", "4"]]);
    expect(unpivot(T("Name,Jan,Feb", "N,1,"), ["Name"], [], "", "", false).cells).toBe(2);
  });
  it("rejects bad choices", () => {
    expect(() => unpivot(T("a,b"), [], [], "", "", true)).toThrow(/keep/);
    expect(() => unpivot(T("a,b"), ["a"], ["a"], "", "", true)).toThrow(/both/);
    expect(() => unpivot(T("a"), ["a"], [], "", "", true)).toThrow(/no other columns/);
  });
});

describe("readability", () => {
  const easy = "The cat sat on the mat. It was a warm day. The dog ran to the park and played with a ball. Then they all went home to eat. The sun was low and the sky was red. We had a good day and we were glad. The cat slept on the bed. The dog slept on the rug.";
  const hard = "Notwithstanding considerable institutional resistance, the committee's comprehensive recommendations regarding organizational restructuring necessitate unprecedented interdepartmental collaboration, particularly concerning administrative responsibilities, regulatory compliance, and technological infrastructure modernization throughout the organization's international operations.";
  it("scores plain text easier than dense text", () => { const a = readability(easy), b = readability(hard + " " + hard); expect(a.flesch).toBeGreaterThan(80); expect(b.flesch).toBeLessThan(10); expect(b.grade).toBeGreaterThan(a.grade + 8); });
  it("flags long sentences and refuses tiny inputs", () => { expect(readability(hard + " " + hard).long.length).toBeGreaterThan(0); expect(() => readability("Too short.")).toThrow(/30 words/); });
  it("counts syllables sensibly", () => { expect(syllables("cat")).toBe(1); expect(syllables("table")).toBe(2); expect(syllables("banana")).toBe(3); expect(syllables("make")).toBe(1); });
  it("does not split sentences at abbreviations", () => { expect(readability("Dr. Smith went home. " + easy).sentences).toBe(readability("Dr Smith went home. " + easy).sentences); });
});

describe("collage geometry", () => {
  it("lays out a grid inside the canvas with no overlaps", () => {
    const l = collageLayout(5, 3, 1, 10, 20, 1000);
    expect(l.cells).toHaveLength(5); expect(l.cells[0]!.x).toBe(20);
    for (const c of l.cells) { expect(c.x + c.w).toBeLessThanOrEqual(1000 - 20 + 1); expect(c.y + c.h).toBeLessThanOrEqual(l.height - 20 + 1); }
    expect(l.cells[3]!.x).toBeGreaterThan(20); // short last row is centred
    expect(l.cells[3]!.y).toBeGreaterThan(l.cells[0]!.y);
  });
  it("rejects impossible layouts", () => { expect(() => collageLayout(0, 2, 1, 0, 0, 1000)).toThrow(); expect(() => collageLayout(4, 4, 1, 200, 100, 600)).toThrow(/no room/); });
  it("crops to cover without distortion", () => { const r = coverRect(400, 200, 100, 100); expect(r.w / r.h).toBeCloseTo(1); expect(r.x).toBe(100); expect(autoCols(7)).toBe(3); });
});

describe("link-in-bio", () => {
  it("parses links and adds https to bare domains", () => {
    expect(parseBioLinks("# c\nSite | example.com/a\nMail | mailto:a@b.co\nA | B | https://x.io")).toEqual([{ label: "Site", url: "https://example.com/a" }, { label: "Mail", url: "mailto:a@b.co" }, { label: "A | B", url: "https://x.io" }]);
  });
  it("refuses script links and bad lines", () => { expect(() => parseBioLinks("x | javascript:alert(1)")).toThrow(/not allowed/); expect(() => parseBioLinks("nolabel")).toThrow(/Label \| address/); expect(() => parseBioLinks("x | hello")).toThrow(/not a web address/); expect(() => parseBioLinks("")).toThrow(/at least one/); });
  it("builds a page that escapes input, has no script and a strict CSP", () => {
    const h = buildBioPage({ name: `Tom <b>"T"</b>`, bio: "", links: [{ label: "<img onerror=x>", url: `https://a.co/?q="x"` }], theme: "dark", accent: "#2f54ff", style: "outline" });
    expect(h).not.toMatch(/<script/i); expect(h).not.toContain("<img onerror"); expect(h).toContain("&lt;img onerror=x&gt;"); expect(h).toContain("default-src 'none'"); expect(h).toContain("&quot;x&quot;"); expect(h).toContain('rel="noopener noreferrer"');
  });
  it("validates name and accent", () => { expect(() => buildBioPage({ name: " ", bio: "", links: [], theme: "light", accent: "#000000", style: "filled" })).toThrow(/name/); expect(() => buildBioPage({ name: "A", bio: "", links: [], theme: "light", accent: "red", style: "filled" })).toThrow(/accent/); });
});
