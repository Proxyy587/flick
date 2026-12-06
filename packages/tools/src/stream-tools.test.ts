import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { allTools } from "./index";

const tool = (id: string) => allTools.find((t) => t.id === id)!;
const file = (blob: Blob, name = "f.bin") => ({ name, type: "application/octet-stream", size: blob.size, bytes: new Uint8Array(0), blob });
const ctx = () => ({ signal: new AbortController().signal, onProgress: () => {} });
const piece = new Uint8Array(1024 * 1024).map((_, i) => (i * 31 + 7) & 255);
const big = (n: number, tweakAt?: number) => { const parts: BlobPart[] = Array.from({ length: n }, () => piece); if (tweakAt !== undefined) parts[tweakAt] = new Uint8Array(piece).fill(9); return new Blob(parts); };

describe("tools that stream big files", () => {
  it("file-checksum on a 200 MB blob equals node:crypto", async () => {
    const r = await tool("file-checksum").run({ files: [file(big(200))] }, {}, ctx());
    const h = createHash("sha256"); for (let i = 0; i < 200; i++) h.update(piece);
    expect((r as { text: string }).text).toContain(h.digest("hex"));
  }, 120000);
  it("file-compare finds the first differing offset deep in two 100 MB files", async () => {
    const r = await tool("file-compare").run({ files: [file(big(100), "a"), file(big(100, 60), "b")] }, {}, ctx());
    expect((r as { text: string }).text).toContain(`offset ${60 * 1024 * 1024 + 0}`.replace(/\d+$/, (m) => m)); // piece[0] is 7, fill is 9
    const same = await tool("file-compare").run({ files: [file(big(30), "a"), file(big(30), "b")] }, {}, ctx());
    expect((same as { text: string }).text).toMatch(/^Identical/);
  }, 120000);
  it("hex-viewer reads only its window and finds a needle across slices", async () => {
    const r = await tool("hex-viewer").run({ files: [file(big(40))] }, { offset: 39 * 1024 * 1024, length: 32, width: "16", search: "hex: 07 26 45" }, ctx());
    expect((r as { text: string }).text).toContain("02700000");
    expect((r as { text: string }).text).toContain("Found");
  }, 60000);
  it("duplicate-file-finder hashes only same-size files", async () => {
    const r = await tool("duplicate-file-finder").run({ files: [file(big(20), "a"), file(big(20), "b"), file(big(21), "c")] }, {}, ctx());
    expect((r as { text: string }).text).toContain("Group 1");
  }, 60000);
  it("cancel stops a checksum", async () => {
    const ac = new AbortController(); ac.abort();
    await expect(tool("file-checksum").run({ files: [file(big(50))] }, {}, { signal: ac.signal, onProgress: () => {} })).rejects.toMatchObject({ name: "AbortError" });
  });
});
