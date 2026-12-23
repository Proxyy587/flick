import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync, strFromU8, strToU8 } from "fflate";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { FileInput } from "@flick/core";
import { noopCtx } from "../util";
import { docxToBlocks } from "./pdf-b-parse";
import { writeXlsx } from "./tranche2-lib";
import { aesCtrLe, aesEncryptor, blocksToText, columnWidths, linesToParas, writeDocx, zipLocked } from "./docs-more-lib";
import { documentSummarizer, documentToText, officeToPdf, pdfToWord, zipWithPassword } from "./docs-more";

const hex = (s: string) => Uint8Array.from(s.match(/../g)!.map((x) => parseInt(x, 16))), toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const file = (name: string, bytes: Uint8Array | string, type = ""): FileInput => { const b = typeof bytes === "string" ? strToU8(bytes) : bytes; return { name, type, size: b.length, bytes: b }; };
const pdf = async () => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (const t of ["Quarterly report", "Second page"]) { const p = d.addPage([400, 500]); p.drawText(t, { x: 40, y: 440, size: 24, font: f }); p.drawText("Sales grew in every region this year, helped by", { x: 40, y: 400, size: 11, font: f }); p.drawText("the new store in Lisbon.", { x: 40, y: 386, size: 11, font: f }); p.drawText("• First point", { x: 40, y: 350, size: 11, font: f }); } return d.save(); };

describe("AES", () => {
  it("matches the FIPS-197 vectors", () => {
    const pt = hex("00112233445566778899aabbccddeeff"), out = new Uint8Array(16);
    aesEncryptor(hex("000102030405060708090a0b0c0d0e0f"))(pt, out); expect(toHex(out)).toBe("69c4e0d86a7b0430d8cdb78070b4c55a");
    aesEncryptor(hex("000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"))(pt, out); expect(toHex(out)).toBe("8ea2b7ca516745bfeafc49904b496089");
  });
  it("counter mode undoes itself and carries past 255 blocks", () => { const k = new Uint8Array(32).fill(7), d = Uint8Array.from({ length: 5000 }, (_, i) => i & 255), e = aesCtrLe(k, d); expect(e).not.toEqual(d); expect(aesCtrLe(k, e)).toEqual(d); });
});

describe("ZIP with password", () => {
  const dir = mkdtempSync(join(tmpdir(), "flick-zip-"));
  it("the basic kind opens with unzip, and only with the right password", async () => {
    const z = await zipLocked([{ name: "naïve.txt", bytes: strToU8("hello ".repeat(400)) }, { name: "b.bin", bytes: Uint8Array.of(1, 2, 3) }], "pässword", "classic"), p = join(dir, "c.zip"); writeFileSync(p, z);
    let has = true; try { execFileSync("unzip", ["-v"], { stdio: "ignore" }); } catch { has = false; } if (!has) return;
    expect(execFileSync("unzip", ["-P", "pässword", "-t", p]).toString()).toContain("No errors");
    expect(() => execFileSync("unzip", ["-P", "wrong", "-t", p], { stdio: "ignore" })).toThrow();
  });
  it("the strong kind is what other AES zip readers expect", async () => {
    const z = await zipLocked([{ name: "a.txt", bytes: strToU8("secret ".repeat(3000)) }], "pw", "aes"), p = join(dir, "a.zip"); writeFileSync(p, z); expect(strFromU8(z, true)).not.toContain("secret");
    let has = true; try { execFileSync("bsdtar", ["--version"], { stdio: "ignore" }); } catch { has = false; } if (!has) return;
    execFileSync("bsdtar", ["-xf", p, "-C", dir, "--passphrase", "pw"]); expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe("secret ".repeat(3000));
  });
  it("asks for a password and a file", async () => {
    await expect(zipWithPassword.run({ files: [file("a.txt", "x")] }, { password: "", mode: "aes" }, noopCtx())).rejects.toThrow("Type a password");
    await expect(zipWithPassword.run({ files: [] }, { password: "x", mode: "aes" }, noopCtx())).rejects.toThrow("Add at least one");
    const r = await zipWithPassword.run({ files: [file("a.txt", "x"), file("a.txt", "y")] }, { password: "x", mode: "classic" }, noopCtx()); expect(r.files![0]!.name).toBe("locked.zip"); expect(Object.keys(r.meta!)).toContain("files");
  });
});

describe("documents", () => {
  it("PDF to Word keeps headings, joins wrapped lines and makes lists", async () => {
    const r = await pdfToWord.run({ files: [file("report.pdf", await pdf(), "application/pdf")] }, { pageBreaks: true }, noopCtx()), out = r.files![0]!; expect(out.name).toBe("report.docx");
    const xml = strFromU8(unzipSync(out.bytes)["word/document.xml"]!); expect(xml).toContain('w:val="Heading1"'); expect(xml).toContain("helped by the new store in Lisbon."); expect(xml).toContain("<w:numPr>"); expect(xml).toContain('w:type="page"');
    expect(blocksToText(docxToBlocks(out.bytes))).toContain("Quarterly report");   // our own reader opens it again
  });
  it("mends words split at a line end", () => { const l = (text: string, y: number) => ({ text, size: 10, y, x: 0 }); expect(linesToParas([[l("an exam-", 100), l("ple of it", 88), l("New one", 40)]], false).map((p) => p.runs[0]!.text)).toEqual(["an example of it", "New one"]); });
  it("escapes text in the Word file", () => { expect(strFromU8(unzipSync(writeDocx([{ kind: "p", runs: [{ text: "a < b & c\u0001" }] }], "T & T"))["word/document.xml"]!)).toContain("a &lt; b &amp; c<"); });
  it("reads text from every kind", async () => {
    const t = async (f: FileInput) => (await documentToText.run({ files: [f] }, {}, noopCtx())).text!;
    expect(await t(file("a.docx", writeDocx([{ kind: "h1", runs: [{ text: "Title" }] }, { kind: "p", runs: [{ text: "Body" }] }], "x")))).toContain("Body");
    expect(await t(file("a.xlsx", writeXlsx([["Name", "Qty"], ["Pen", "3"]])))).toContain("Pen\t3");
    expect(await t(file("a.html", "<h1>Hi</h1><script>bad()</script><p>a &amp; b</p>"))).toBe("Hi\na & b"); expect(await t(file("a.pdf", await pdf()))).toContain("Quarterly report");
    await expect(t(file("a.doc", Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0)))).rejects.toThrow("old Office"); await expect(t(file("a.bin", Uint8Array.of(1, 0, 2, 0)))).rejects.toThrow("not a document"); await expect(t(file("a.docx", "nope"))).rejects.toThrow();
  });
  it("summarises a document", async () => {
    const text = "Solar power is growing fast. Solar panels are cheaper than ever. Many countries build solar farms. The weather was nice. Batteries store solar power for the night. Someone ate lunch.";
    const r = await documentSummarizer.run({ files: [file("a.txt", text)] }, { sentences: 2, format: "bullets" }, noopCtx()); expect(r.meta!.kept).toBe(2); expect(r.text!.match(/^• /gm)).toHaveLength(2);
    await expect(documentSummarizer.run({ files: [] }, { sentences: 2 }, noopCtx())).rejects.toThrow("Add a document");
  });
  it("Excel to PDF: many rows, many columns, long cells", async () => {
    const rows = [Array.from({ length: 15 }, (_, i) => `Column ${i + 1}`), ...Array.from({ length: 120 }, (_, r) => Array.from({ length: 15 }, (_, c) => (c === 2 ? "a long cell that has to wrap onto several lines to fit" : `${r}.${c}`)))];
    const r = await officeToPdf.run({ files: [file("big.xlsx", writeXlsx(rows)), file("x.docx", writeDocx([{ kind: "p", runs: [{ text: "Hi" }] }], "x")), file("bad.xlsx", "zzz")] }, { page: "a4" }, noopCtx());
    expect(r.files!.map((f) => f.name)).toEqual(["big.pdf", "x.pdf"]); expect(r.text).toContain("bad.xlsx"); const d = await PDFDocument.load(r.files![0]!.bytes); expect(d.getPageCount()).toBeGreaterThan(4); expect(d.getPage(0).getWidth()).toBeGreaterThan(d.getPage(0).getHeight());
  });
  it("columns never exceed the page", () => { const w = columnWidths([["x".repeat(500), "a", "b"]], (s) => s.length * 5, 500, 4); expect(w.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(500.01); expect(Math.min(...w)).toBeGreaterThanOrEqual(26); });
});
