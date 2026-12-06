import { describe, expect, it } from "vitest";
import { registry, noopCtx, exampleFile } from "./index";

/** Every tool with an `example` must run it successfully and produce something. Tools that need a browser are skipped here and covered by the browser smoke test. */
const withExample = registry.all().filter((t) => t.example && !t.needsBrowser);
describe("tool examples", () => {
  it("reports coverage", () => { console.log(`EXAMPLES ${registry.all().filter((t) => t.example).length}/${registry.all().length}; node-runnable ${withExample.length}`); });
  for (const t of withExample) {
    it(`${t.id} runs its example`, async () => {
      const ex = t.example!, kinds = ex.file ? [ex.file].flat() : [];
      const files = await Promise.all(kinds.map(exampleFile));
      const o = { ...Object.fromEntries(t.options.map((f) => [f.key, f.default])), ...ex.options };
      const out = await t.run({ text: ex.text, files: files.length ? files : undefined }, o, noopCtx());
      expect(Boolean(out.text?.length) || Boolean(out.files?.length), "produced no output").toBe(true);
      for (const f of out.files ?? []) { expect(f.bytes.length, f.name).toBeGreaterThan(0); expect(f.name).not.toMatch(/[\\/:*?"<>|]/); }
    }, 30000);
  }
});
