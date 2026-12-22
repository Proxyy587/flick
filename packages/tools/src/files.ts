import { zipSync } from "fflate";
import { ToolError, detectFile, type OutputFile } from "@flick/core";
import { defineTool, formatBytes, optB, optN, optS, toHex } from "./util";
import { createHasher, type HashAlg } from "./stream-hash";
import { readRange, slices } from "./stream-read";

export function zipOutputs(files: OutputFile[]): Uint8Array {
  const used = new Set<string>(), entries: Record<string, Uint8Array> = {};
  for (const f of files) { entries[uniqueName(f.name, used)] = f.bytes; }
  return zipSync(entries, { level: 6 });
}
/** Collision-safe: a.txt, a (2).txt, a (3).txt … */
export function uniqueName(name: string, used: Set<string>): string {
  const dot = name.lastIndexOf("."), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
  let n = name, i = 2;
  while (used.has(n.toLowerCase())) n = `${base} (${i++})${ext}`;
  used.add(n.toLowerCase());
  return n;
}

export const fileChecksum = defineTool({
  id: "file-checksum", name: "File Checksum", category: "files", alsoIn: ["security", "developer"],
  description: "SHA-256, SHA-1 and SHA-512 of any file, to check a download is intact. Big files are read in slices, so even many gigabytes will not fill your memory; above 1 GB only SHA-256 is computed, to keep it fast.", keywords: ["checksum", "hash", "sha256", "verify", "integrity", "file hash"],
  accepts: { mime: ["*/*"], min: 1, max: 20, stream: true }, processing: "local",
  options: [{ kind: "text", key: "expected", label: "Expected hash (optional)", default: "", placeholder: "paste a hash to compare" }],
  async run(input, o, ctx) {
    const fs = input.files ?? [];
    if (!fs.length) throw new ToolError("Add a file first.");
    // Accept "sha256:abc…", spaces and a trailing file name, as download pages print them.
    const pasted = optS(o, "expected").trim().toLowerCase().replace(/^sha-?(1|256|512)\s*[:=]\s*/, "");
    const exp = pasted.match(/^[0-9a-f]{40,128}(?=\s|$)/)?.[0] ?? pasted.replace(/\s+/g, "");
    const wanted: HashAlg | null = exp.length === 40 ? "SHA-1" : exp.length === 128 ? "SHA-512" : null;
    const blocks: string[] = []; let matched: string | null = null;
    for (const [i, f] of fs.entries()) {
      if (ctx.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const h: Record<string, string> = {};
      const algs: HashAlg[] = f.size > 2 ** 30 ? (wanted ? ["SHA-256", wanted] : ["SHA-256"]) : ["SHA-1", "SHA-256", "SHA-512"], hs = algs.map((a) => createHasher(a)); let read = 0;
      for await (const c of slices(f, undefined, ctx.signal)) { for (const x of hs) x.update(c); read += c.length; ctx.onProgress((i + read / Math.max(1, f.size)) / fs.length); }
      algs.forEach((a, k) => { h[a] = toHex(hs[k]!.digest()); });
      if (exp && Object.values(h).includes(exp)) matched = f.name;
      blocks.push(`${f.name}  (${formatBytes(f.size)})\n${Object.entries(h).map(([k, v]) => `  ${k.padEnd(8)}${v}`).join("\n")}`);
      ctx.onProgress((i + 1) / fs.length);
    }
    const verdict = !exp ? "" : matched ? `\n\n✓ Matches ${matched}` : "\n\n✗ The hash you pasted does not match.";
    return { text: blocks.join("\n\n") + verdict, meta: (exp ? { match: matched ? "yes" : "no" } : { files: fs.length }) as Record<string, string | number> };
  },
});

export const fileInspector = defineTool({
  id: "file-inspector", name: "File Inspector", category: "files",
  description: "Find out what a file really is by reading its contents, not its name.", keywords: ["type", "detect", "mime", "format", "magic bytes", "identify", "inspect"],
  accepts: { mime: ["*/*"], min: 1, max: 20, stream: true }, processing: "local", options: [],
  async run(input) {
    const fs = input.files ?? [];
    if (!fs.length) throw new ToolError("Add a file first.");
    const lines = await Promise.all(fs.map(async (f) => {
      const bytes = await readRange(f, 0, 65536);
      const d = detectFile(f.name, f.type, bytes);
      const head = [...bytes.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join(" ");
      return `${f.name}\n  detected   ${d.kind} (${d.mime})\n  declared   ${f.type || "none"}${d.mismatch ? "   ← does not match the contents" : ""}\n  size       ${formatBytes(f.size)}\n  first bytes ${head}`;
    }));
    return { text: lines.join("\n\n"), meta: { files: fs.length } };
  },
});

export function applyRename(names: string[], o: { find: string; replace: string; prefix: string; suffix: string; numbering: boolean; start: number; lower: boolean }): string[] {
  const used = new Set<string>();
  return names.map((full, i) => {
    const dot = full.lastIndexOf("."), ext = dot > 0 ? full.slice(dot) : "";
    let base = dot > 0 ? full.slice(0, dot) : full;
    if (o.find) base = base.split(o.find).join(o.replace);
    if (o.lower) base = base.toLowerCase();
    base = o.prefix + base + o.suffix;
    if (o.numbering) base += `-${String(o.start + i).padStart(3, "0")}`;
    base = base.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim() || "file";
    return uniqueName(base + ext, used);
  });
}
export const batchRenamer = defineTool({
  id: "batch-file-renamer", name: "Batch File Renamer", category: "files",
  description: "Rename many files at once: find and replace, prefix, suffix and numbering. Download them as a ZIP.", keywords: ["rename", "batch", "bulk", "files", "numbering", "prefix"],
  accepts: { mime: ["*/*"], min: 1, max: 500 }, processing: "local",
  options: [
    { kind: "text", key: "find", label: "Find in name", default: "" },
    { kind: "text", key: "replace", label: "Replace with", default: "" },
    { kind: "text", key: "prefix", label: "Prefix", default: "" },
    { kind: "text", key: "suffix", label: "Suffix", default: "" },
    { kind: "boolean", key: "lower", label: "Lowercase names", default: false },
    { kind: "boolean", key: "numbering", label: "Add numbers", default: false },
    { kind: "number", key: "start", label: "Start at", default: 1, min: 0 },
  ],
  async run(input, o) {
    const fs = input.files ?? [];
    if (!fs.length) throw new ToolError("Add some files first.");
    const names = applyRename(fs.map((f) => f.name), { find: optS(o, "find"), replace: optS(o, "replace"), prefix: optS(o, "prefix"), suffix: optS(o, "suffix"), numbering: optB(o, "numbering"), start: optN(o, "start"), lower: optB(o, "lower") });
    return {
      text: fs.map((f, i) => `${f.name}  →  ${names[i]}`).join("\n"),
      files: fs.map((f, i) => ({ name: names[i]!, mime: f.type || "application/octet-stream", bytes: f.bytes })),
      meta: { renamed: fs.filter((f, i) => f.name !== names[i]).length, total: fs.length },
    };
  },
});

export const zipCreator = defineTool({
  id: "zip-creator", name: "ZIP Creator", category: "files",
  description: "Put any files into one ZIP archive.", keywords: ["zip", "archive", "compress", "bundle"],
  accepts: { mime: ["*/*"], min: 1, max: 500 }, processing: "local", options: [],
  async run(input, _o, ctx) {
    const fs = input.files ?? [];
    if (!fs.length) throw new ToolError("Add some files first.");
    if (ctx.signal.aborted) throw new DOMException("Cancelled", "AbortError");
    const bytes = zipOutputs(fs.map((f) => ({ name: f.name, mime: f.type, bytes: f.bytes })));
    return { files: [{ name: "archive.zip", mime: "application/zip", bytes }], meta: { files: fs.length, size: formatBytes(bytes.length) } };
  },
});

export const fileTools = [fileChecksum, fileInspector, batchRenamer, zipCreator];
