import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createHasher, type HashAlg } from "./stream-hash";
import { slices } from "./stream-read";

const ref = (alg: string, b: Uint8Array) => createHash(alg.replace("-", "").toLowerCase()).update(b).digest("hex");
const hex = (u: Uint8Array) => Buffer.from(u).toString("hex");
const ALGS: HashAlg[] = ["SHA-1", "SHA-256", "SHA-512"];

describe("incremental hashes match node:crypto", () => {
  for (const alg of ALGS) {
    it(`${alg}: every length around block edges, split every way`, () => {
      for (const n of [0, 1, 2, 54, 55, 56, 57, 63, 64, 65, 111, 112, 113, 127, 128, 129, 255, 256, 1000, 4097]) {
        const data = randomBytes(n);
        for (const chunk of [1, 7, 55, 64, 65, 1000, n || 1]) {
          const h = createHasher(alg);
          for (let i = 0; i < n; i += chunk) h.update(data.subarray(i, i + chunk));
          expect(hex(h.digest()), `${alg} n=${n} chunk=${chunk}`).toBe(ref(alg, data));
        }
      }
    });
  }
  it("a 300 MB Blob is hashed in slices and matches node:crypto", async () => {
    const piece = randomBytes(1024 * 1024), parts = Array.from({ length: 300 }, () => piece);
    const blob = new Blob(parts as BlobPart[]);
    const h = createHasher("SHA-256"); let seen = 0;
    for await (const c of slices({ name: "x", type: "", size: blob.size, bytes: new Uint8Array(0), blob })) { h.update(c); seen += c.length; }
    const want = createHash("sha256"); for (let i = 0; i < 300; i++) want.update(piece);
    expect(seen).toBe(blob.size); expect(hex(h.digest())).toBe(want.digest("hex"));
  }, 60000);
  it("cancelling stops the read", async () => {
    const ac = new AbortController(); const f = { name: "x", type: "", size: 40e6, bytes: new Uint8Array(40e6) };
    await expect((async () => { for await (const _ of slices(f, 1e6, ac.signal)) ac.abort(); })()).rejects.toMatchObject({ name: "AbortError" });
  });
});
