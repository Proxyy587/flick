import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { registry } from "../index";
import { noopCtx } from "../index";
import { isEncrypted, qpdf, unlock } from "./pdf-qpdf";

async function pdf(pages = 2) { const d = await PDFDocument.create(); for (let i = 0; i < pages; i++) d.addPage([200, 300]).drawText(`Page ${i + 1}`, { x: 20, y: 250 }); return d.save(); }
const run = (id: string, bytes: Uint8Array, options: Record<string, string | number | boolean> = {}) =>
  registry.get(id)!.run({ files: [{ name: "doc.pdf", type: "application/pdf", size: bytes.length, bytes }] }, options, noopCtx());

describe("password and repair tools", () => {
  it("protects a PDF so it cannot be opened without the password, and unlocks it again", async () => {
    const src = await pdf(3), prot = await run("pdf-protect", src, { password: "secret", strength: "256" });
    const enc = prot.files![0]!.bytes;
    expect(prot.files![0]!.name).toBe("doc-protected.pdf");
    await expect(PDFDocument.load(enc)).rejects.toThrow(/encrypted/i);
    expect((await isEncrypted(enc)).needsPassword).toBe(true);
    expect((await isEncrypted(src)).needsPassword).toBe(false);
    const un = await run("pdf-unlock", enc, { password: "secret" });
    expect((await PDFDocument.load(un.files![0]!.bytes)).getPageCount()).toBe(3);
  }, 60000);
  it("says the password is wrong, or missing, in plain words", async () => {
    const enc = (await run("pdf-protect", await pdf(), { password: "right" })).files![0]!.bytes;
    await expect(run("pdf-unlock", enc, { password: "wrong" })).rejects.toThrow("That password is not right.");
    await expect(run("pdf-unlock", enc, { password: "" })).rejects.toThrow(/needs a password/);
  }, 60000);
  it("honours the restrictions and the 128-bit option", async () => {
    const r = await run("pdf-protect", await pdf(), { password: "p", owner: "o", strength: "128", print: false, copy: false });
    expect(r.meta!.encryption).toBe("AES-128");
    expect((await unlock(r.files![0]!.bytes, "p")).bytes.length).toBeGreaterThan(100);
    // the owner password also opens it
    expect((await unlock(r.files![0]!.bytes, "o")).bytes.length).toBeGreaterThan(100);
  }, 60000);
  it("refuses an empty password and a PDF that is already protected", async () => {
    await expect(run("pdf-protect", await pdf(), { password: "" })).rejects.toThrow("Type a password first.");
    const enc = (await run("pdf-protect", await pdf(), { password: "x" })).files![0]!.bytes;
    await expect(run("pdf-protect", enc, { password: "y" })).rejects.toThrow(/already protected/);
  }, 60000);
  it("unlocks a PDF that has only restrictions (no open password)", async () => {
    const restricted = (await qpdf(await pdf(), (i, o) => ["--encrypt", "", "owner", "256", "--print=none", "--", i, o])).out!;
    expect((await isEncrypted(restricted)).needsPassword).toBe(false);
    const r = await run("pdf-unlock", restricted, {});
    expect((await PDFDocument.load(r.files![0]!.bytes)).getPageCount()).toBe(2);
  }, 60000);
  it("repairs PDFs with a broken cross-reference table or garbage in front", async () => {
    const good = Buffer.from(await pdf(2)), text = good.toString("latin1");
    const cases = { shifted: Buffer.concat([Buffer.from("junkjunk\n"), good]), badOffset: Buffer.from(text.replace(/startxref\s+\d+/, "startxref\n99999"), "latin1") };
    for (const [name, damaged] of Object.entries(cases)) {
      const r = await run("pdf-repair", new Uint8Array(damaged));
      expect((await PDFDocument.load(r.files![0]!.bytes)).getPageCount(), name).toBe(2);
    }
  }, 60000);
  it("tells you when a file is beyond repair", async () => {
    await expect(run("pdf-repair", new Uint8Array(Buffer.from("%PDF-1.4\n1 0 obj\n<< /Broken"))) ).rejects.toThrow(/Nothing could be recovered/);
  }, 60000);
  it("reports a file that is not a PDF at all", async () => {
    await expect(run("pdf-repair", new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))).rejects.toThrow(/Nothing could be recovered/);
  }, 60000);
});
