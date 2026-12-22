/** A move on several files with a one-file tool: run it once per file and gather everything that comes out. */
import type { FileInput, OutputFile, ToolOutput } from "@flick/core";

export async function runEach(files: FileInput[], ext: string, one: (f: FileInput, i: number) => Promise<ToolOutput>): Promise<ToolOutput> {
  const out: OutputFile[] = [], used = new Set<string>(), failed: string[] = [];
  const unique = (name: string) => { const dot = name.lastIndexOf("."), stem = dot > 0 ? name.slice(0, dot) : name, e = dot > 0 ? name.slice(dot) : ""; let n = name; for (let i = 2; used.has(n); i++) n = `${stem} (${i})${e}`; used.add(n); return n; };
  for (const [i, f] of files.entries()) {
    try {
      const r = await one(f, i);
      if (r.files?.length) out.push(...r.files.map((x) => ({ ...x, name: unique(x.name) })));
      else if (r.text !== undefined) out.push({ name: unique(`${f.name.replace(/\.[^.]+$/, "")}${ext}`), mime: "text/plain", bytes: new TextEncoder().encode(r.text) });
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      failed.push(`${f.name}: ${(e as Error).message}`);
    }
  }
  if (!out.length) throw new Error(failed.join("\n") || "Nothing came out.");
  return { files: out, meta: failed.length ? { "could not process": failed.map((x) => x.split(":")[0]).join(", ") } : { files: files.length } };
}
