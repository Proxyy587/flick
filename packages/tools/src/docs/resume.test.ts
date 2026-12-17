import { describe, expect, it } from "vitest";
import { testFonts } from "./testfonts";
import { runs, tint, lowContrast, wrap, fit, type Cmd, type Page } from "./layout";
import { DEFAULT_STYLE, completeness, emptyResume, fitOnePage, layoutResume, sampleResume, dates, normUrl, type ResumeStyle } from "./resume";
import { renderPdf } from "./pdf";
import { openPdf } from "../pdfjs";

const texts = (pages: Page[]) => pages.flatMap((p) => p.cmds.filter((c): c is Extract<Cmd, { k: "text" }> => c.k === "text").map((c) => c.s));
const style = (o: Partial<ResumeStyle> = {}): ResumeStyle => ({ ...DEFAULT_STYLE, ...o });

describe("layout helpers", () => {
  it("splits Devanagari into its own runs and keeps spaces with the run before", () => {
    expect(runs("Hi नमस्ते all").map((r) => [r.s, r.deva])).toEqual([["Hi ", false], ["नमस्ते ", true], ["all", false]]);
    expect(runs("")).toEqual([]);
  });
  it("wraps words, honours newlines, splits a word that is too wide, and truncates with an ellipsis", async () => {
    const { measure } = await testFonts();
    const lines = wrap(measure, "r", 10, "alpha beta gamma delta epsilon", 80); expect(lines.length).toBeGreaterThan(1); for (const l of lines) expect(measure("r", 10, l)).toBeLessThanOrEqual(80);
    expect(wrap(measure, "r", 10, "a\n\nb", 200)).toEqual(["a", "", "b"]);
    const long = wrap(measure, "r", 10, "x".repeat(200), 100); expect(long.length).toBeGreaterThan(1); for (const l of long) expect(measure("r", 10, l)).toBeLessThanOrEqual(100);
    expect(fit(measure, "r", 10, "short", 200)).toBe("short"); const cut = fit(measure, "r", 10, "a very long title indeed", 60); expect(cut.endsWith("…")).toBe(true); expect(measure("r", 10, cut)).toBeLessThanOrEqual(60);
  });
  it("measures bold wider than regular and the rupee sign is covered", async () => {
    const f = await testFonts(); expect(f.measure("b", 10, "Invoice total")).toBeGreaterThan(f.measure("r", 10, "Invoice total")); expect(f.cover("r", "₹")).toBe(true); expect(f.cover("r", "你")).toBe(false); expect(f.cover("r", "न")).toBe(true);
  });
  it("tint and contrast", () => { expect(tint("#000000", 1)).toBe("#ffffff"); expect(tint("#000000", 0)).toBe("#000000"); expect(lowContrast("#fafafa", "#ffffff")).toBe(true); expect(lowContrast("#1a1a1a", "#ffffff")).toBe(false); });
});

describe("resume helpers", () => {
  it("formats dates and links", () => { expect(dates("Jan 2020", "Mar 2022")).toBe("Jan 2020 – Mar 2022"); expect(dates("Jan 2020", "", true)).toBe("Jan 2020 – Present"); expect(dates("", "")).toBe(""); expect(normUrl("github.com/a")).toBe("https://github.com/a"); expect(normUrl("mailto:a@b.c")).toBe("mailto:a@b.c"); expect(normUrl(" ")).toBe(""); });
});

describe("layoutResume", () => {
  it("lays out the sample in every template within the margins, on one or two pages", async () => {
    const { measure } = await testFonts();
    for (const template of ["classic", "modern", "compact", "bold", "minimal"] as const) for (const page of ["a4", "letter"] as const) {
      const { pages, sectionsShown } = layoutResume(sampleResume(), style({ template, page }), measure);
      expect(pages.length, `${template}/${page}`).toBeLessThanOrEqual(2); expect(sectionsShown).toEqual(["summary", "experience", "projects", "education", "skills", "certifications", "languages"]);
      for (const p of pages) for (const c of p.cmds) {
        if (c.k === "text") { const w = measure(c.font, c.size, c.s), x0 = c.align === "r" ? c.x - w : c.align === "c" ? c.x - w / 2 : c.x; expect(x0, c.s).toBeGreaterThanOrEqual(30); expect(x0 + w, c.s).toBeLessThanOrEqual(p.w - 30); expect(c.y).toBeLessThanOrEqual(p.h - 30); expect(c.y).toBeGreaterThan(20); }
      }
      const all = texts(pages).join("\n"); for (const must of ["Aarav Sharma", "Northwind Labs", "Present", "Vellore Institute of Technology", "TypeScript, JavaScript"]) expect(all).toContain(must);
    }
  });
  it("skips empty sections and entries, and honours the section order and switches", async () => {
    const { measure } = await testFonts(), r = emptyResume(); r.name = "Only Name";
    expect(layoutResume(r, style(), measure).sectionsShown).toEqual([]);
    const s = sampleResume(), st = style({ sections: [{ id: "skills", title: "Tools", on: true }, { id: "experience", title: "Work", on: false }, { id: "summary", title: "About me", on: true }] });
    const out = layoutResume(s, st, measure); expect(out.sectionsShown).toEqual(["skills", "summary"]);
    const all = texts(out.pages); expect(all).toContain("TOOLS"); expect(all).toContain("ABOUT ME"); expect(all.join(" ")).not.toContain("Northwind");
  });
  it("breaks across pages for a long resume and never splits a heading from its content", async () => {
    const { measure } = await testFonts(), r = sampleResume(); r.experience = Array.from({ length: 20 }, (_, i) => ({ ...r.experience[0]!, company: `Company ${i}`, bullets: r.experience[0]!.bullets }));
    const { pages } = layoutResume(r, style(), measure); expect(pages.length).toBeGreaterThanOrEqual(3);
    for (const p of pages.slice(1)) { const first = p.cmds.find((c) => c.k === "text") as Extract<Cmd, { k: "text" }>; expect(first.y).toBeLessThan(120); }   // every page starts near the top
  });
  it("wraps a very long bullet and a very long URL without leaving the page", async () => {
    const { measure } = await testFonts(), r = sampleResume(); r.experience[0]!.bullets = "word ".repeat(120) + "\nhttps://example.com/" + "a".repeat(150);
    for (const p of layoutResume(r, style(), measure).pages) for (const c of p.cmds) if (c.k === "text" && c.align !== "r" && c.align !== "c") expect(c.x + measure(c.font, c.size, c.s)).toBeLessThanOrEqual(p.w - 40);
  });
  it("marks email and links as clickable", async () => {
    const { measure } = await testFonts(), links = layoutResume(sampleResume(), style(), measure).pages[0]!.cmds.filter((c) => c.k === "text" && c.link).map((c) => (c as Extract<Cmd, { k: "text" }>).link);
    expect(links).toContain("mailto:aarav.sharma@example.com"); expect(links).toContain("https://github.com/aaravsharma");
  });
});

describe("renderPdf", () => {
  it("makes a PDF whose text can be read back, with working links and a Devanagari name", async () => {
    const fonts = await testFonts(), r = sampleResume(); r.name = "आरव शर्मा Sharma"; r.headline = "Price ₹1,00,000 – “quoted”";
    const { pages } = layoutResume(r, style(), fonts.measure), { bytes, missing } = await renderPdf(pages, fonts, { title: "Resume", author: r.name });
    expect(missing).toEqual([]); expect(new TextDecoder("latin1").decode(bytes.subarray(0, 5))).toBe("%PDF-");
    const doc = await openPdf(bytes, "r.pdf"), tc = await (await doc.getPage(1)).getTextContent(), text = (tc.items as { str: string }[]).map((i) => i.str).join(" ");
    expect(text).toContain("Northwind Labs"); expect(text).toContain("₹1,00,000"); expect(text).toContain("Sharma");
    expect(doc.numPages).toBe(pages.length); const ann = await (await doc.getPage(1)).getAnnotations(); expect(ann.some((a: { url?: string }) => a.url === "https://github.com/aaravsharma")).toBe(true);
  });
  it("reports characters no font has instead of dropping them silently", async () => {
    const fonts = await testFonts(), r = sampleResume(); r.summary = "I speak 日本語 too";
    const { pages } = layoutResume(r, style(), fonts.measure), out = await renderPdf(pages, fonts, { title: "t" }); expect(out.missing).toContain("日");
  });
});

import { reviewResume } from "./resume";
describe("reviewResume", () => {
  it("is quiet about a good resume and points out specific gaps in a poor one", () => {
    expect(reviewResume(sampleResume(), 1).filter((x) => x.level === "warn")).toEqual([]);
    const r = emptyResume(); const msgs = reviewResume(r, 3).map((x) => x.text).join("\n");
    for (const must of ["Add your name", "Add an email", "phone number", "summary", "experience or education", "skills section", "3 pages"]) expect(msgs).toContain(must);
    r.email = "nope"; expect(reviewResume(r, 1).some((x) => x.text.includes("does not look right"))).toBe(true);
  });
  it("flags bullets without numbers, long bullets and too many bullets", () => {
    const r = sampleResume(); r.experience = [{ ...r.experience[0]!, bullets: ["Did work", "Did more work", "Handled tasks", "x".repeat(260), "a", "b", "c", "d"].join("\n") }];
    const msgs = reviewResume(r, 1).map((x) => x.text).join("\n"); expect(msgs).toContain("no numbers"); expect(msgs).toContain("very long"); expect(msgs).toContain("8 bullets");
  });
});

describe("bold and minimal templates, completeness and fit to one page", () => {
  it("the bold template draws a band first, and falls back to a dark band for a pale accent", async () => {
    const { measure } = await testFonts();
    const l = layoutResume(sampleResume(), style({ template: "bold", accent: "#2f54ff" }), measure);
    const first = l.pages[0]!.cmds[0]!; expect(first).toMatchObject({ k: "rect", x: 0, y: 0, fill: "#2f54ff" });
    const pale = layoutResume(sampleResume(), style({ template: "bold", accent: "#fff3b0" }), measure).pages[0]!.cmds[0]!; expect(pale).toMatchObject({ k: "rect", fill: "#1c1b19" });
    const name = texts(l.pages).indexOf("Aarav Sharma"); expect(name).toBeGreaterThanOrEqual(0);
  });
  it("counts the basics", () => {
    expect(completeness(emptyResume())).toEqual({ done: 0, total: 6, missing: ["your name", "an email", "a summary", "a job or project", "education", "skills"] });
    expect(completeness(sampleResume())).toMatchObject({ done: 6, missing: [] });
    expect(completeness({ ...sampleResume(), email: "nope" }).missing).toEqual(["an email"]);
  });
  it("fits a long resume to one page by tightening, or says it cannot", async () => {
    const { measure } = await testFonts(), r = sampleResume();
    const loose = style({ spacing: "relaxed", margin: "wide", size: "l" });
    expect(layoutResume(r, loose, measure).pages.length).toBeGreaterThan(1);
    const fit = fitOnePage(r, loose, measure); expect(fit).not.toBeNull(); expect(layoutResume(r, fit!.style, measure).pages.length).toBe(1); expect(fit!.changed.length).toBeGreaterThan(0);
    expect(fitOnePage(r, style(), measure)?.changed).toEqual([]);                    // already one page: nothing changed
    const huge = { ...r, experience: Array.from({ length: 12 }, () => ({ ...r.experience[0]! })) };
    expect(fitOnePage(huge, loose, measure)).toBeNull();
  });
});
