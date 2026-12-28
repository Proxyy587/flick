import { unzipSync, zipSync } from "fflate";
import { ToolError, detectFile, type FileInput, type OptionField, type ToolDefinition, type ToolOutput } from "@flick/core";
import { defineTool, formatBytes, getText, optN, optS, toHex } from "../util";
import { uniqueName } from "../files";
import { createHasher } from "../stream-hash";
import { readRange, slices } from "../stream-read";
import { docTool, type DocSpec } from "./files-business-docs";

/* ------------------------------------------------------------------ files */

export const MAX_ENTRIES = 5000;
export const MAX_UNPACKED = 500 * 1024 * 1024;
export const MAX_RATIO = 1000;

export interface ZipEntry { name: string; size: number; packed: number; dir: boolean }

/** Read the entry list without inflating anything. */
export function listZip(bytes: Uint8Array): ZipEntry[] {
  const out: ZipEntry[] = [];
  try {
    unzipSync(bytes, { filter: (f) => { out.push({ name: f.name, size: f.originalSize, packed: f.size, dir: f.name.endsWith("/") }); return false; } });
  } catch { throw new ToolError("That does not look like a readable ZIP file. It may be damaged or not a ZIP."); }
  if (out.length > MAX_ENTRIES) throw new ToolError(`This ZIP has ${out.length} entries, more than the ${MAX_ENTRIES} this tool handles safely.`);
  return out;
}
export function guardBomb(entries: ZipEntry[]) {
  const total = entries.reduce((s, e) => s + e.size, 0), packed = entries.reduce((s, e) => s + e.packed, 0);
  if (total > MAX_UNPACKED) throw new ToolError(`Unpacking would produce ${formatBytes(total)}, over the ${formatBytes(MAX_UNPACKED)} safety limit.`);
  if (packed > 0 && total / packed > MAX_RATIO && total > 50 * 1024 * 1024) throw new ToolError("This ZIP expands by a suspiciously large factor (possible zip bomb), so it was not opened.");
}
/** Makes an entry name safe to write anywhere: no "..", no drive letters, no characters a file system refuses. */
export const cleanPath = (n: string) => n.split(/[/\\]/).filter((p) => p && !/^[. ]+$/.test(p)).map((p) => (p === "__proto__" ? "_proto_" : p.replace(/[:*?"<>|\u0000-\u001f]/g, "_"))).join("/");

/** True if any entry is password-protected. fflate would otherwise hand back the scrambled bytes as if they were the file. */
export function isEncryptedZip(b: Uint8Array): boolean {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let end = b.length - 22; end >= 0 && end >= b.length - 65557; end--) {
    if (v.getUint32(end, true) !== 0x06054b50) continue;
    let at = v.getUint32(end + 16, true);
    for (let i = v.getUint16(end + 10, true); i > 0 && at + 46 <= b.length && v.getUint32(at, true) === 0x02014b50; i--) {
      if (v.getUint16(at + 8, true) & 1) return true;
      at += 46 + v.getUint16(at + 28, true) + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    return false;
  }
  return false;
}

/** Matches names against lines: plain text is a substring, * and ? are wildcards. */
export function matchSelector(name: string, selectors: string[]): boolean {
  if (!selectors.length) return true;
  const low = name.toLowerCase();
  return selectors.some((s) => {
    const q = s.toLowerCase();
    if (!/[*?]/.test(q)) return low.includes(q);
    const re = new RegExp("^" + q.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
    return re.test(low) || re.test(low.split("/").pop() ?? "");
  });
}
const oneFile = (input: { files?: FileInput[] }, what = "a ZIP file"): FileInput => {
  const f = input.files ?? [];
  if (f.length !== 1) throw new ToolError(`Add ${what} first (just one).`);
  return f[0]!;
};
const ratioText = (e: ZipEntry) => (e.size ? `${Math.max(0, Math.round((1 - e.packed / e.size) * 100))}%` : "-");

export function formatArchiveListing(entries: ZipEntry[]): string {
  const files = entries.filter((e) => !e.dir), total = files.reduce((s, e) => s + e.size, 0);
  const w = Math.max(4, ...entries.map((e) => e.name.length));
  const rows = entries.map((e) => `${e.name.padEnd(w)}  ${(e.dir ? "folder" : formatBytes(e.size)).padStart(10)}  ${(e.dir ? "" : ratioText(e)).padStart(5)}`);
  return [`${"Name".padEnd(w)}  ${"Size".padStart(10)}  ${"Saved".padStart(5)}`, ...rows, "", `${files.length} files, ${entries.length - files.length} folders, ${formatBytes(total)} unpacked`].join("\n");
}

export const archiveBrowser = defineTool({
  id: "archive-browser", name: "Archive Browser", category: "files",
  description: "Look inside a ZIP and see every file, its size and how well it packed.", keywords: ["zip", "archive", "list", "contents", "browse", "inside"],
  accepts: { mime: ["application/zip", "application/x-zip-compressed", "*/*"], min: 1, max: 1 }, processing: "local", options: [],
  async run(input) {
    const f = oneFile(input), e = listZip(f.bytes);
    if (!e.length) throw new ToolError("This ZIP is empty.");
    return { text: formatArchiveListing(e), meta: { entries: e.length, size: formatBytes(f.size) } };
  },
});

export const zipExtractor = defineTool({
  id: "zip-extractor", name: "ZIP Extractor", category: "files",
  description: "Open a ZIP and pull out all files or just the ones you pick.", keywords: ["unzip", "extract", "zip", "decompress", "unpack", "open zip"],
  accepts: { mime: ["application/zip", "application/x-zip-compressed", "*/*"], min: 1, max: 1 }, processing: "local",
  options: [
    { kind: "textarea", key: "pick", label: "Only extract these (one per line, * allowed; blank for all)", default: "", placeholder: "*.png\nreport" },
    { kind: "select", key: "output", label: "Give me", default: "files", options: [{ value: "files", label: "Separate files" }, { value: "zip", label: "One new ZIP of the selection" }] },
  ],
  async run(input, o) {
    const f = oneFile(input), entries = listZip(f.bytes);
    const sel = optS(o, "pick").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const chosen = entries.filter((e) => !e.dir && matchSelector(e.name, sel));
    if (!chosen.length) throw new ToolError(sel.length ? "No files in the ZIP match what you typed." : "This ZIP has no files in it.");
    guardBomb(chosen);
    if (isEncryptedZip(f.bytes)) throw new ToolError("This ZIP is password-protected, which this tool cannot open.");
    const names = new Set(chosen.map((e) => e.name));
    let data: Record<string, Uint8Array>;
    try { data = unzipSync(f.bytes, { filter: (x) => names.has(x.name) }); }
    catch { throw new ToolError("A file inside could not be read. The ZIP may be damaged or password-protected."); }
    const used = new Set<string>(), list = chosen.map((e) => ({ path: cleanPath(e.name) || "file", bytes: data[e.name] ?? new Uint8Array() }));
    const text = formatArchiveListing(chosen);
    if (optS(o, "output") === "zip") {
      const z: Record<string, Uint8Array> = {};
      for (const it of list) z[uniqueName(it.path, used)] = it.bytes;
      return { files: [{ name: "extracted.zip", mime: "application/zip", bytes: zipSync(z) }], text, meta: { files: list.length } };
    }
    if (list.length > 200) throw new ToolError(`${list.length} files is too many to hand over one by one. Choose "One new ZIP" or narrow the selection.`);
    return { files: list.map((it) => ({ name: uniqueName(it.path.split("/").pop() ?? "file", used), mime: "application/octet-stream", bytes: it.bytes })), text, meta: { files: list.length } };
  },
});

export interface SizeRow { name: string; size: number }
/** Accepts "bytes path" lines (e.g. from a folder listing). */
export function parseSizeListing(text: string): SizeRow[] {
  const rows: SizeRow[] = [];
  for (const l of text.split(/\r?\n/)) {
    const m = l.trim().match(/^(\d+)\s+(.+)$/);
    if (m) rows.push({ name: m[2]!, size: Number(m[1]) });
  }
  return rows;
}
const extOf = (n: string) => { const b = n.split("/").pop() ?? n, i = b.lastIndexOf("."); return i > 0 ? b.slice(i + 1).toLowerCase() : "(none)"; };
const bar = (frac: number) => "█".repeat(Math.max(frac > 0 ? 1 : 0, Math.round(frac * 20)));

export function analyzeSizes(rows: SizeRow[], top: number): string {
  const total = rows.reduce((s, r) => s + r.size, 0);
  const byExt = new Map<string, { n: number; size: number }>();
  for (const r of rows) { const e = extOf(r.name), c = byExt.get(e) ?? { n: 0, size: 0 }; c.n++; c.size += r.size; byExt.set(e, c); }
  const pct = (n: number) => (total ? ((n / total) * 100).toFixed(1) : "0.0") + "%";
  const types = [...byExt].sort((a, b) => b[1].size - a[1].size).map(([e, c]) => `  ${e.padEnd(10)} ${String(c.n).padStart(5)} files  ${formatBytes(c.size).padStart(10)}  ${pct(c.size).padStart(6)}  ${bar(total ? c.size / total : 0)}`);
  const big = [...rows].sort((a, b) => b.size - a.size).slice(0, top).map((r) => `  ${formatBytes(r.size).padStart(10)}  ${pct(r.size).padStart(6)}  ${r.name}`);
  return [`Total: ${formatBytes(total)} in ${rows.length} files`, "", "By type", ...types, "", `Largest ${Math.min(top, rows.length)}`, ...big].join("\n");
}

export const fileSizeAnalyzer = defineTool({
  id: "file-size-analyzer", name: "File Size Analyzer", category: "files",
  description: "See which files and file types take the most space in what you drop.", keywords: ["size", "disk usage", "space", "largest files", "storage", "analyzer"],
  accepts: { mime: ["*/*"], min: 0, max: 5000, text: true, stream: true }, processing: "local",
  options: [{ kind: "number", key: "top", label: "How many biggest files to list", default: 10, min: 1, max: 200 }],
  async run(input, o) {
    const rows: SizeRow[] = (input.files ?? []).map((f) => ({ name: f.path ?? f.name, size: f.size }));
    rows.push(...parseSizeListing(getText(input)));
    if (!rows.length) throw new ToolError('Drop some files, or paste a listing with lines like "2048 photos/a.jpg".');
    return { text: analyzeSizes(rows, Math.max(1, Math.floor(optN(o, "top")))), meta: { files: rows.length, total: formatBytes(rows.reduce((s, r) => s + r.size, 0)) } };
  },
});

async function sha256(b: Uint8Array) { return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", b as BufferSource))); }

export async function findDuplicates(files: { name: string; bytes: Uint8Array }[]): Promise<{ hash: string; size: number; names: string[] }[]> {
  const bySize = new Map<number, typeof files>();
  for (const f of files) bySize.set(f.bytes.length, [...(bySize.get(f.bytes.length) ?? []), f]);
  const groups: { hash: string; size: number; names: string[] }[] = [];
  for (const [size, same] of bySize) {
    if (same.length < 2) continue;
    const byHash = new Map<string, string[]>();
    for (const f of same) { const h = await sha256(f.bytes); byHash.set(h, [...(byHash.get(h) ?? []), f.name]); }
    for (const [hash, names] of byHash) if (names.length > 1) groups.push({ hash, size, names });
  }
  return groups.sort((a, b) => b.size * (b.names.length - 1) - a.size * (a.names.length - 1));
}
export const duplicateFileFinder = defineTool({
  id: "duplicate-file-finder", name: "Duplicate File Finder", category: "files",
  description: "Find files with identical contents, whatever they are named.", keywords: ["duplicate", "duplicates", "identical", "same files", "dedupe", "hash"],
  accepts: { mime: ["*/*"], min: 2, max: 2000, stream: true }, processing: "local", options: [],
  async run(input, _o, ctx): Promise<ToolOutput> {
    const fs = input.files ?? [];
    if (fs.length < 2) throw new ToolError("Add at least two files to compare.");
    // Only files that share a size can be identical, so only those are hashed, slice by slice.
    const bySize = new Map<number, typeof fs>();
    for (const f of fs) bySize.set(f.size, [...(bySize.get(f.size) ?? []), f]);
    const todo = [...bySize.values()].filter((g) => g.length > 1), count = todo.reduce((n, g) => n + g.length, 0); let done = 0;
    const groups: { hash: string; size: number; names: string[] }[] = [];
    for (const same of todo) {
      const byHash = new Map<string, string[]>();
      for (const f of same) {
        const h = createHasher("SHA-256");
        for await (const c of slices(f, undefined, ctx.signal)) h.update(c);
        const hex = toHex(h.digest()); byHash.set(hex, [...(byHash.get(hex) ?? []), f.path ?? f.name]); ctx.onProgress(++done / count);
      }
      for (const [hash, names] of byHash) if (names.length > 1) groups.push({ hash, size: same[0]!.size, names });
    }
    groups.sort((a, b) => b.size * (b.names.length - 1) - a.size * (a.names.length - 1));
    ctx.onProgress(1);
    if (!groups.length) return { text: `No duplicates among ${fs.length} files.`, meta: { duplicates: 0 } };
    const wasted = groups.reduce((s, g) => s + g.size * (g.names.length - 1), 0);
    const text = groups.map((g, i) => `Group ${i + 1}  (${formatBytes(g.size)} each, SHA-256 ${g.hash.slice(0, 12)}…)\n${g.names.map((n) => "  " + n).join("\n")}`).join("\n\n");
    return { text: `${text}\n\nSpace wasted by copies: ${formatBytes(wasted)}`, meta: { groups: groups.length, wasted: formatBytes(wasted) } };
  },
});

export function compareBytes(a: Uint8Array, b: Uint8Array): { identical: boolean; offset: number; sameLength: boolean } {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return { identical: false, offset: i, sameLength: a.length === b.length };
  return { identical: a.length === b.length, offset: a.length === b.length ? -1 : n, sameLength: a.length === b.length };
}
export const fileCompare = defineTool({
  id: "file-compare", name: "File Compare", category: "files",
  description: "Check if two files are byte-for-byte identical and where they first differ.", keywords: ["compare", "diff", "identical", "same", "binary", "differ"],
  accepts: { mime: ["*/*"], min: 2, max: 2, stream: true }, processing: "local", options: [],
  async run(input, _o, ctx): Promise<ToolOutput> {
    const fs = input.files ?? [];
    if (fs.length !== 2) throw new ToolError("Add exactly two files to compare.");
    const a = fs[0]!, b = fs[1]!, step = 4 * 1024 * 1024, n = Math.min(a.size, b.size);
    let offset = -1;
    for (let at = 0; at < n && offset < 0; at += step) {
      if (ctx.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const [x, y] = await Promise.all([readRange(a, at, Math.min(n, at + step)), readRange(b, at, Math.min(n, at + step))]);
      const r = compareBytes(x, y); if (!r.identical) offset = at + r.offset;
      ctx.onProgress(Math.min(1, (at + step) / Math.max(1, n)));
    }
    const sameLength = a.size === b.size;
    if (offset < 0 && sameLength) return { text: `Identical. Both files are ${a.size} bytes with the same contents.`, meta: { identical: "yes" } };
    if (offset < 0) offset = n;
    const at = async (f: typeof a) => { const x = await readRange(f, offset, offset + 1); return x.length ? x[0]!.toString(16).padStart(2, "0") : "end of file"; };
    const why = sameLength ? "" : `\nSizes differ: ${a.name} is ${a.size} bytes, ${b.name} is ${b.size} bytes.`;
    return { text: `Different. First difference at byte offset ${offset} (0x${offset.toString(16)}).\n  ${a.name}: ${await at(a)}\n  ${b.name}: ${await at(b)}${why}`, meta: { identical: "no", offset } };
  },
});

export const folderOverview = defineTool({
  id: "folder-overview", name: "Folder Overview", category: "files",
  description: "Count the files you drop by type, with total sizes.", keywords: ["folder", "overview", "count files", "file types", "summary", "inventory"],
  accepts: { mime: ["*/*"], min: 1, max: 5000, stream: true }, processing: "local", options: [],
  async run(input) {
    const fs = input.files ?? [];
    if (!fs.length) throw new ToolError("Drop some files or a folder first.");
    const kinds = new Map<string, { n: number; size: number; exts: Set<string> }>();
    for (const f of fs) {
      const k = detectFile(f.name, f.type, await readRange(f, 0, 4096)).kind, c = kinds.get(k) ?? { n: 0, size: 0, exts: new Set() };
      c.n++; c.size += f.size; c.exts.add(extOf(f.name)); kinds.set(k, c);
    }
    const lines = [...kinds].sort((a, b) => b[1].n - a[1].n).map(([k, c]) => `  ${k.padEnd(12)} ${String(c.n).padStart(5)}  ${formatBytes(c.size).padStart(10)}   ${[...c.exts].sort().join(", ")}`);
    return { text: [`${fs.length} files, ${formatBytes(fs.reduce((s, f) => s + f.size, 0))}`, "", "  Type          Files        Size   Extensions", ...lines].join("\n"), meta: { files: fs.length, types: kinds.size } };
  },
});

export function hexDump(bytes: Uint8Array, offset: number, length: number, width: number, shift = 0): string {
  const lines: string[] = [];
  const end = Math.min(bytes.length, offset + length);
  for (let p = offset; p < end; p += width) {
    const chunk = bytes.subarray(p, Math.min(end, p + width));
    const hex = [...chunk].map((b) => b.toString(16).padStart(2, "0")).join(" ").padEnd(width * 3 - 1);
    const asc = [...chunk].map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join("");
    lines.push(`${(p + shift).toString(16).padStart(8, "0")}  ${hex}  |${asc}|`);
  }
  return lines.join("\n");
}
export function findBytes(hay: Uint8Array, needle: Uint8Array, max = 50): number[] {
  const hits: number[] = [];
  if (!needle.length) return hits;
  outer: for (let i = 0; i + needle.length <= hay.length && hits.length < max; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    hits.push(i);
  }
  return hits;
}
export function parseSearch(q: string): Uint8Array {
  const m = q.match(/^hex:\s*(.*)$/i);
  if (!m) return new TextEncoder().encode(q);
  const h = (m[1] ?? "").replace(/[\s,]|0x/gi, "");
  if (!h || h.length % 2 || /[^0-9a-f]/i.test(h)) throw new ToolError("Hex search needs pairs of hex digits, like hex: 89 50 4e 47.");
  return Uint8Array.from(h.match(/../g)!.map((x) => parseInt(x, 16)));
}
export const hexViewer = defineTool({
  id: "hex-viewer", name: "Hex Viewer", category: "files", alsoIn: ["developer"],
  description: "Show the raw bytes of a file or text in hex and ASCII, with search and paging.", keywords: ["hex", "hexdump", "bytes", "binary", "ascii", "xxd"],
  accepts: { mime: ["*/*"], min: 0, max: 1, text: true, stream: true }, processing: "local",
  options: [
    { kind: "number", key: "offset", label: "Start at byte", default: 0, min: 0 },
    { kind: "number", key: "length", label: "How many bytes to show", default: 512, min: 1, max: 65536 },
    { kind: "select", key: "width", label: "Bytes per line", default: "16", options: [{ value: "8", label: "8" }, { value: "16", label: "16" }, { value: "32", label: "32" }] },
    { kind: "text", key: "search", label: "Search for (text, or hex: 89 50 4e 47)", default: "" },
  ],
  async run(input, o, ctx) {
    const f = input.files?.[0];
    const text = f ? null : new TextEncoder().encode(getText(input));
    const total = f ? f.size : text!.length;
    if (!total) throw new ToolError("Add a file or some text first.");
    const offset = Math.max(0, Math.floor(optN(o, "offset")) || 0), length = Math.min(65536, Math.max(1, Math.floor(optN(o, "length")) || 512));
    if (offset >= total) throw new ToolError(`That start is past the end. The data is ${total} bytes long.`);
    // Only the window on screen is read, so the file can be any size.
    const bytes = f ? await readRange(f, offset, offset + length) : text!;
    const base = f ? offset : 0;
    const head = `Showing ${offset} to ${Math.min(total, offset + length) - 1} of ${total} bytes${offset + length < total ? `. Next page: start at ${offset + length}.` : "."}`;
    let search = "";
    if (optS(o, "search")) {
      const needle = parseSearch(optS(o, "search")); let hits: number[] = [];
      if (!f) hits = findBytes(text!, needle);
      else { // scan in slices, overlapping by the needle length so a match across a seam is not missed
        let at = 0, tail: Uint8Array = new Uint8Array(0);
        for await (const c of slices(f, undefined, ctx.signal)) {
          const hay = new Uint8Array(tail.length + c.length); hay.set(tail); hay.set(c, tail.length);
          const lead = at - tail.length;
          for (const h of findBytes(hay, needle, 50)) if (h + needle.length > tail.length && hits.length < 50) hits.push(h + lead);
          at += c.length; tail = hay.subarray(Math.max(0, hay.length - (needle.length - 1))); ctx.onProgress(at / f.size);
          if (hits.length >= 50) break;
        }
      }
      search = hits.length ? `\n\nFound ${hits.length >= 50 ? "50+" : hits.length} match(es) at offsets: ${hits.map((h) => `${h} (0x${h.toString(16)})`).join(", ")}` : "\n\nNo matches for that search.";
    }
    return { text: `${head}\n\n${hexDump(bytes, f ? 0 : offset, length, Number(optS(o, "width")) || 16, base)}${search}`, meta: { size: total } };
  },
});

/* -------------------------------------------------------------- documents */

const common = (e: string) => e;
const ITEMS = "# description | quantity | unit price\nWebsite design | 1 | 1200.00\nHosting (12 months) | 12 | 15.00\nLogo revision | 2 | 75.50";
const specs: DocSpec[] = [
  { id: "receipt-generator", name: "Receipt Generator", description: "Make a printable PDF receipt marked as paid.", keywords: ["receipt", "paid", "payment", "proof of payment", "pdf"],
    title: "Receipt", mode: "priced", totals: "full", numberLabel: "Receipt #", meta: [["Paid by", "paidby"]], parties: [["From", "from"], ["Received from", "to"]], stamp: "PAID",
    example: `number: R-1001\ndate: 2026-01-15\npaidby: Card\nfrom: Corner Cafe; 4 Market Square\nto: A. Customer\ntax: 8\nnotes: Thank you!\nFlat white | 2 | 3.50\nCroissant | 1 | 2.80` },
  { id: "quote-generator", name: "Quote / Estimate Generator", description: "Make a PDF quote or estimate with a valid-until date.", keywords: ["quote", "estimate", "quotation", "proposal", "pdf", "valid until"],
    title: "Quote", mode: "priced", totals: "full", numberLabel: "Quote #", meta: [["Valid until", "validuntil"]], parties: [["From", "from"], ["Prepared for", "to"]], validDays: 30,
    example: `number: Q-042\ndate: 2026-01-15\nfrom: Your Studio; 1 High Street\nto: Client Ltd\ntax: 10\nterms: Prices are an estimate and may change if the scope changes.\n${ITEMS}` },
  { id: "simple-bill-generator", name: "Simple Bill Generator", description: "Make a plain PDF bill for goods or services.", keywords: ["bill", "billing", "simple bill", "pdf", "charges"],
    title: "Bill", mode: "priced", totals: "full", numberLabel: "Bill #", meta: [["Due date", "duedate"]], parties: [["From", "from"], ["Billed to", "to"]],
    example: `number: B-17\ndate: 2026-01-15\nfrom: Green Gardens\nto: Mr. Smith; 22 Elm Street\nLawn mowing | 4 | 30.00\nHedge trimming | 1 | 45.00` },
  { id: "expense-report-generator", name: "Expense Report", description: "Make an itemised PDF expense report for reimbursement.", keywords: ["expense", "expenses", "reimbursement", "report", "claim", "pdf"],
    title: "Expense report", mode: "expense", totals: "total", numberLabel: "Report #", meta: [["Period", "period"], ["Department", "department"]], parties: [["Employee", "employee"], ["Submit to", "to"]], totalLabel: "Total to reimburse",
    example: `number: EX-7\nemployee: Jordan Lee\nperiod: January 2026\nto: Finance\nnotes: Receipts attached.\n# date | description | amount\n2026-01-03 | Train to client meeting | 48.20\n2026-01-03 | Lunch | 14.75\n2026-01-09 | Hotel, one night | 112.00` },
  { id: "packing-slip-generator", name: "Packing Slip", description: "Make a PDF packing slip listing contents without prices.", keywords: ["packing slip", "shipping", "delivery note", "contents", "order", "pdf"],
    title: "Packing slip", mode: "unpriced", totals: "none", numberLabel: "Order #", meta: [["Carrier", "carrier"]], parties: [["From", "from"], ["Ship to", "to"]],
    example: `number: SO-3301\ndate: 2026-01-15\ncarrier: Standard post\nfrom: Your Shop; 1 High Street\nto: A. Customer; 5 Oak Lane\nnotes: Handle with care.\n# description | quantity\nCeramic mug, blue | 2\nTea sampler | 1` },
  { id: "timesheet-to-invoice", name: "Timesheet to Invoice", description: "Turn hours and an hourly rate into a PDF invoice.", keywords: ["timesheet", "hours", "invoice", "hourly", "freelance", "billable"],
    title: "Invoice", subtitle: "Time and materials", mode: "priced", totals: "full", numberLabel: "Invoice #", meta: [["Due date", "duedate"]], parties: [["From", "from"], ["Bill to", "to"]], qtyLabel: "Hours", priceLabel: "Rate",
    example: `number: INV-TS-12\ndate: 2026-01-31\nfrom: Your Name\nto: Client Ltd\ntax: 0\n# task | hours | hourly rate\nDevelopment, week 1 | 32.5 | 85\nCode review | 4 | 85\nMeetings | 3.25 | 60` },
  { id: "purchase-order-generator", name: "Purchase Order Generator", description: "Make a PDF purchase order to send to a supplier.", keywords: ["purchase order", "po", "supplier", "vendor", "procurement", "pdf"],
    title: "Purchase order", mode: "priced", totals: "full", numberLabel: "PO #", meta: [["Delivery by", "deliveryby"]], parties: [["Buyer", "from"], ["Vendor", "to"], ["Ship to", "shipto"]],
    example: `number: PO-2026-5\ndate: 2026-01-15\ndeliveryby: 2026-02-01\nfrom: Your Company; 1 High Street\nto: Supplier Inc; 8 Dock Road\nshipto: Warehouse; 3 Depot Lane\nterms: Net 30.\nOffice chairs | 10 | 89.00\nStanding desks | 4 | 240.00` },
  { id: "proforma-invoice-generator", name: "Proforma Invoice", description: "Make a PDF proforma invoice for a sale not yet completed.", keywords: ["proforma", "pro forma", "invoice", "customs", "advance payment", "pdf"],
    title: "Proforma invoice", subtitle: "Not a tax invoice. Issued in advance of supply.", mode: "priced", totals: "full", numberLabel: "Proforma #", meta: [["Valid until", "validuntil"]], parties: [["From", "from"], ["Bill to", "to"]],
    example: `number: PF-009\ndate: 2026-01-15\nvaliduntil: 2026-02-15\nfrom: Your Company\nto: Overseas Buyer GmbH\ntax: 0\n${ITEMS}` },
  { id: "credit-note-generator", name: "Credit Note", description: "Make a PDF credit note that reduces an earlier invoice.", keywords: ["credit note", "refund", "credit memo", "invoice correction", "pdf"],
    title: "Credit note", mode: "priced", totals: "full", numberLabel: "Credit note #", meta: [["Against invoice", "invoice"]], parties: [["From", "from"], ["Credit to", "to"]], totalLabel: "Total credit",
    example: `number: CN-004\ndate: 2026-02-01\ninvoice: INV-001\nfrom: Your Studio\nto: Client Ltd\ntax: 20\nnotes: Credit for the returned items.\nLogo revision | 1 | 75.50` },
];
export const documentTools: ToolDefinition[] = specs.map(docTool);

/* ------------------------------------------------------------ calculators */

const num = (key: string, label: string, def: number, min?: number, step?: number): OptionField => ({ kind: "number", key, label, default: def, min, step });
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number) => `${(Math.round(n * 100) / 100).toLocaleString("en-US")}%`;
const need = (cond: boolean, msg: string) => { if (!cond) throw new ToolError(msg); };

export const calc = {
  profitMargin(cost: number, revenue: number) {
    need(revenue > 0, "Revenue must be above zero."); need(cost >= 0, "Cost cannot be negative.");
    const profit = revenue - cost;
    return { profit, margin: (profit / revenue) * 100, markup: cost > 0 ? (profit / cost) * 100 : NaN };
  },
  markup(cost: number, markupPct: number) {
    need(cost >= 0, "Cost cannot be negative.");
    const price = cost * (1 + markupPct / 100); need(price > 0, "The selling price must be above zero.");
    return { price, profit: price - cost, margin: ((price - cost) / price) * 100 };
  },
  breakEven(fixed: number, price: number, variable: number) {
    need(fixed >= 0 && variable >= 0, "Costs cannot be negative.");
    need(price > variable, "The price per unit must be higher than the cost per unit, or you can never break even.");
    const contribution = price - variable, units = fixed / contribution;
    return { units: Math.ceil(units - 1e-9), exact: units, revenue: Math.ceil(units - 1e-9) * price, contribution, contributionMargin: (contribution / price) * 100 };
  },
  revenue(start: number, growthPct: number, months: number) {
    need(start >= 0, "Starting revenue cannot be negative."); need(growthPct >= -100, "Revenue cannot fall by more than 100% in a month."); need(months >= 1 && months <= 120, "Months must be between 1 and 120.");
    const list: number[] = []; let v = start;
    for (let i = 0; i < months; i++) { list.push(v); v *= 1 + growthPct / 100; }
    return { list, total: list.reduce((a, b) => a + b, 0), last: list[list.length - 1] };
  },
  commission(sales: number, rate: number, base: number, bonusOver: number, bonusRate: number) {
    need(sales >= 0 && rate >= 0, "Sales and rate cannot be negative.");
    const basic = (sales * rate) / 100, bonus = bonusOver > 0 && sales > bonusOver ? ((sales - bonusOver) * bonusRate) / 100 : 0;
    return { basic, bonus, commission: basic + bonus, total: base + basic + bonus };
  },
  salary(value: number, dir: string, hoursWeek: number, weeks: number) {
    need(value >= 0, "Enter an amount above zero."); need(hoursWeek > 0 && weeks > 0, "Hours and weeks must be above zero.");
    need(hoursWeek <= 168 && weeks <= 53, "A week has 168 hours and a year has at most 53 weeks.");
    const hours = hoursWeek * weeks;
    return dir === "annual" ? { hourly: value / hours, annual: value, hours } : { hourly: value, annual: value * hours, hours };
  },
  roi(invested: number, final: number, years: number) {
    need(invested > 0, "The amount invested must be above zero.");
    const roi = ((final - invested) / invested) * 100;
    const annual = years > 0 && final > 0 ? (Math.pow(final / invested, 1 / years) - 1) * 100 : NaN;
    return { gain: final - invested, roi, annual };
  },
  ratio(a: number, b: number, what: string) { need(b > 0, `${what} must be above zero.`); need(a >= 0, "The numbers cannot be negative."); return a / b; },
  freelance(income: number, expenses: number, hoursWeek: number, weeksOff: number, taxPct: number, billablePct: number, profitPct: number) {
    need(hoursWeek > 0 && billablePct > 0 && billablePct <= 100, "Hours and billable share must make sense (billable 1 to 100%).");
    need(weeksOff >= 0 && weeksOff < 52, "Weeks off must be between 0 and 51."); need(taxPct >= 0 && taxPct < 100, "Tax must be between 0 and 99%.");
    need(income >= 0 && expenses >= 0 && profitPct >= 0, "Income, costs and buffer cannot be negative.");
    // Business costs come out before tax, so only the take-home income is grossed up.
    const gross = (income / (1 - taxPct / 100) + expenses) * (1 + profitPct / 100);
    const hours = hoursWeek * (52 - weeksOff) * (billablePct / 100);
    return { rate: gross / hours, gross, hours };
  },
};

const calcTool = (id: string, name: string, description: string, keywords: string[], options: OptionField[], run: (o: (k: string) => number, s: (k: string) => string) => { text: string; meta?: Record<string, string | number> }, alsoIn?: ToolDefinition["alsoIn"]) =>
  defineTool({ id, name, description, category: "business", alsoIn, keywords, accepts: { text: true }, options, processing: "local", async run(_i, o) { return run((k) => optN(o, k), (k) => optS(o, k)); } });

export const calculatorTools: ToolDefinition[] = [
  calcTool("profit-margin-calculator", "Profit Margin Calculator", "Work out profit, margin and markup from cost and selling price.", ["profit", "margin", "gross margin", "markup", "pricing"],
    [num("cost", "Cost", 60, 0), num("revenue", "Selling price (revenue)", 100, 0)],
    (n) => { const r = calc.profitMargin(n("cost"), n("revenue")); return { text: `Profit  ${money(r.profit)}\nProfit margin  ${pct(r.margin)}\nMarkup  ${Number.isNaN(r.markup) ? "n/a" : pct(r.markup)}`, meta: { margin: pct(r.margin) } }; }),
  calcTool("markup-calculator", "Markup Calculator", "Find the selling price for a cost and markup percentage.", ["markup", "price", "margin", "retail", "pricing"],
    [num("cost", "Cost", 40, 0), num("markup", "Markup (%)", 50)],
    (n) => { const r = calc.markup(n("cost"), n("markup")); return { text: `Selling price  ${money(r.price)}\nProfit  ${money(r.profit)}\nMargin on price  ${pct(r.margin)}`, meta: { price: money(r.price) } }; }),
  calcTool("break-even-calculator", "Break-even Calculator", "Find how many units you must sell to cover your fixed costs.", ["break even", "breakeven", "fixed costs", "units", "contribution margin"],
    [num("fixed", "Fixed costs", 5000, 0), num("price", "Price per unit", 25, 0), num("variable", "Variable cost per unit", 10, 0)],
    (n) => { const r = calc.breakEven(n("fixed"), n("price"), n("variable")); return { text: `Break-even units  ${r.units}\nBreak-even revenue  ${money(r.revenue)}\nProfit per unit  ${money(r.contribution)} (${pct(r.contributionMargin)} of price)`, meta: { units: r.units } }; }),
  calcTool("revenue-calculator", "Revenue Calculator", "Project revenue month by month with steady monthly growth.", ["revenue", "projection", "growth", "forecast", "monthly"],
    [num("start", "Revenue this month", 10000, 0), num("growth", "Monthly growth (%)", 5), num("months", "Months to project", 12, 1, 1)],
    (n) => { const m = Math.floor(n("months")), r = calc.revenue(n("start"), n("growth"), m); return { text: `Month 1 is this month.\n${r.list.map((v, i) => `${`Month ${i + 1}`.padEnd(10)}${money(v).padStart(14)}`).join("\n")}\n\nTotal over ${m} months  ${money(r.total)}\nFinal month  ${money(r.last ?? 0)}`, meta: { total: money(r.total) } }; }),
  calcTool("commission-calculator", "Commission Calculator", "Calculate sales commission, with an optional bonus above a target.", ["commission", "sales", "bonus", "earnings", "rate"],
    [num("sales", "Sales made", 50000, 0), num("rate", "Commission rate (%)", 5, 0, 0.1), num("base", "Base pay (optional)", 0, 0), num("target", "Bonus above sales of (0 for none)", 0, 0), num("bonusRate", "Rate above target (%)", 8, 0, 0.1)],
    (n) => { const r = calc.commission(n("sales"), n("rate"), n("base"), n("target"), n("bonusRate")); return { text: `Commission  ${money(r.basic)}${r.bonus ? `\nBonus above target  ${money(r.bonus)}` : ""}\nTotal commission  ${money(r.commission)}\nTotal with base pay  ${money(r.total)}`, meta: { commission: money(r.commission) } }; }),
  calcTool("hourly-annual-salary", "Hourly to Annual Salary", "Convert an hourly wage to a yearly salary, or the other way round.", ["hourly", "annual", "salary", "wage", "convert", "yearly pay"],
    [{ kind: "select", key: "dir", label: "I have a", default: "hourly", options: [{ value: "hourly", label: "Hourly rate" }, { value: "annual", label: "Annual salary" }] }, num("value", "Amount", 25, 0), num("hours", "Hours per week", 40, 0), num("weeks", "Weeks per year", 52, 0)],
    (n, s) => { const r = calc.salary(n("value"), s("dir"), n("hours"), n("weeks")); return { text: `Hourly  ${money(r.hourly)}\nAnnual  ${money(r.annual)}\nMonthly  ${money(r.annual / 12)}\nWeekly  ${money(r.annual / n("weeks"))}\nBased on ${r.hours} hours a year`, meta: { annual: money(r.annual) } }; }, ["utilities"]),
  calcTool("roi-calculator", "ROI Calculator", "Work out return on investment and the annualised return.", ["roi", "return on investment", "annualised", "investment", "cagr", "gain"],
    [num("invested", "Amount invested", 10000, 0), num("final", "Final value", 13500, 0), num("years", "Years held", 3, 0, 0.1)],
    (n) => { const r = calc.roi(n("invested"), n("final"), n("years")); return { text: `Gain  ${money(r.gain)}\nROI  ${pct(r.roi)}\nAnnualised return  ${Number.isNaN(r.annual) ? "n/a (enter the years held)" : pct(r.annual)}`, meta: { roi: pct(r.roi) } }; }, ["utilities"]),
  calcTool("roas-calculator", "ROAS Calculator", "Find return on ad spend from revenue and what you spent.", ["roas", "ad spend", "advertising", "return", "marketing"],
    [num("spend", "Ad spend", 2000, 0), num("revenue", "Revenue from ads", 9000, 0)],
    (n) => { const r = calc.ratio(n("revenue"), n("spend"), "Ad spend"); return { text: `ROAS  ${r.toFixed(2)}x\nAs a percentage  ${pct(r * 100)}\nReturned for every 1 spent  ${r.toFixed(2)}`, meta: { roas: `${r.toFixed(2)}x` } }; }),
  calcTool("conversion-rate-calculator", "Conversion Rate Calculator", "Find the share of visitors who convert.", ["conversion rate", "visitors", "conversions", "funnel", "cro"],
    [num("visitors", "Visitors", 5000, 0), num("conversions", "Conversions", 150, 0)],
    (n) => { const r = calc.ratio(n("conversions"), n("visitors"), "Visitors") * 100; return { text: `Conversion rate  ${pct(r)}\nOne conversion in every  ${r > 0 ? `${Math.round(100 / r)} visitors` : "n/a"}`, meta: { rate: pct(r) } }; }),
  calcTool("ctr-calculator", "CTR Calculator", "Find click-through rate from clicks and impressions.", ["ctr", "click through rate", "clicks", "impressions", "ads"],
    [num("clicks", "Clicks", 320, 0), num("impressions", "Impressions", 25000, 0)],
    (n) => { const r = calc.ratio(n("clicks"), n("impressions"), "Impressions") * 100; return { text: `CTR  ${pct(r)}`, meta: { ctr: pct(r) } }; }),
  calcTool("cpm-calculator", "CPM Calculator", "Find the cost per thousand impressions.", ["cpm", "cost per mille", "impressions", "advertising", "ads"],
    [num("spend", "Ad spend", 500, 0), num("impressions", "Impressions", 200000, 0)],
    (n) => { const r = (calc.ratio(n("spend"), n("impressions"), "Impressions")) * 1000; return { text: `CPM  ${money(r)} per 1,000 impressions`, meta: { cpm: money(r) } }; }),
  calcTool("cpc-calculator", "CPC Calculator", "Find the cost per click.", ["cpc", "cost per click", "clicks", "advertising", "ppc"],
    [num("spend", "Ad spend", 500, 0), num("clicks", "Clicks", 400, 0)],
    (n) => { const r = calc.ratio(n("spend"), n("clicks"), "Clicks"); return { text: `CPC  ${money(r)} per click`, meta: { cpc: money(r) } }; }),
  calcTool("freelance-rate-calculator", "Freelance Rate Calculator", "Find the hourly rate you need to hit your income goal.", ["freelance", "hourly rate", "rate", "consultant", "pricing", "income goal"],
    [num("income", "Take-home income you want per year", 60000, 0), num("expenses", "Business costs per year", 6000, 0), num("hours", "Working hours per week", 40, 1), num("billable", "Share of hours you can bill (%)", 60, 1), num("weeksOff", "Weeks off per year", 5, 0), num("tax", "Tax rate (%)", 25, 0), num("profit", "Profit buffer (%)", 10, 0)],
    (n) => { const r = calc.freelance(n("income"), n("expenses"), n("hours"), n("weeksOff"), n("tax"), n("billable"), n("profit")); return { text: `Hourly rate needed  ${money(r.rate)}\nDay rate (8 hours)  ${money(r.rate * 8)}\nYou need to earn  ${money(r.gross)} a year before tax\nBillable hours a year  ${Math.round(r.hours)}`, meta: { rate: money(r.rate) } }; }, ["utilities"]),
];

export const filesBusinessTools: ToolDefinition[] = [
  zipExtractor, archiveBrowser, fileSizeAnalyzer, duplicateFileFinder, fileCompare, folderOverview, hexViewer,
  ...documentTools, ...calculatorTools,
];
