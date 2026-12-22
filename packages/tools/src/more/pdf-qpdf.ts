/** Password, repair and permission tools, built on qpdf (Apache-2.0) compiled to WebAssembly. Runs on the device like every other tool. */
import { ToolError, type ToolDefinition, type ToolInput } from "@flick/core";
import { defineTool, formatBytes, optB, optS } from "../util";
import { PDFDocument } from "pdf-lib";
import { onePdf, pdfOut } from "./pdf-a-core";

export interface QpdfResult { code: number; out: Uint8Array | null; log: string[] }
type Mod = { callMain(a: string[]): number; FS: { writeFile(p: string, d: Uint8Array): void; readFile(p: string): Uint8Array; unlink(p: string): void } };
const inBrowserish = () => typeof window !== "undefined" || typeof (globalThis as { importScripts?: unknown }).importScripts === "function";
const pwArg = (p: string) => (p ? [`--password=${p}`] : []);
export const MAX_QPDF_BYTES = 150 * 1024 * 1024;

/** Runs qpdf once on `input`. A fresh module per call: qpdf may leave state behind when it exits with an error. */
export async function qpdf(input: Uint8Array, args: (inPath: string, outPath: string) => string[]): Promise<QpdfResult> {
  const mod = await import("@neslinesli93/qpdf-wasm");
  const log: string[] = [];
  const opts: Record<string, unknown> = { noInitialRun: true, print: (s: string) => log.push(s), printErr: (s: string) => log.push(s) };
  if (inBrowserish()) opts.locateFile = () => new URL("@neslinesli93/qpdf-wasm/dist/qpdf.wasm", import.meta.url).toString();
  const m = (await (mod.default as unknown as (o: unknown) => Promise<Mod>)(opts));
  m.FS.writeFile("/in.pdf", input);
  let code: number;
  try { code = m.callMain(args("/in.pdf", "/out.pdf")); } catch (e) { code = typeof (e as { status?: unknown })?.status === "number" ? (e as { status: number }).status : 2; }
  let out: Uint8Array | null = null;
  try { const b = m.FS.readFile("/out.pdf"); if (b.length > 8) out = new Uint8Array(b); } catch { /* qpdf wrote nothing */ }
  return { code, out, log: log.map((l) => l.replace(/^.*?(\/in\.pdf|\/out\.pdf)/, "$1").replace(/\/in\.pdf/g, "the PDF")) };
}

/** Does the file's trailer (or cross-reference stream header) name an /Encrypt dictionary? Without the password qpdf cannot even say that, so look at the bytes. */
export function hasEncryptEntry(bytes: Uint8Array): boolean {
  const tail = new TextDecoder("latin1").decode(bytes.subarray(Math.max(0, bytes.length - 1_500_000)));
  return /\/Encrypt\s*(?:\d+\s+\d+\s+R|<<)/.test(tail);
}
/** Is this PDF encrypted, and does opening it need a password? */
export async function isEncrypted(bytes: Uint8Array, password = ""): Promise<{ encrypted: boolean; needsPassword: boolean; broken: boolean }> {
  const enc = hasEncryptEntry(bytes), open = (await qpdf(bytes, (i) => [...pwArg(password), "--check", i])).code !== 2;
  return { encrypted: enc, needsPassword: enc && !open, broken: !enc && !open };
}

/** Removes the password (if you know it) or the usage restrictions. Throws a plain ToolError for a wrong password. */
export async function unlock(bytes: Uint8Array, password: string): Promise<{ bytes: Uint8Array; warnings: number }> {
  if (bytes.length > MAX_QPDF_BYTES) throw new ToolError("That PDF is larger than 150 MB, which is more than this tool handles safely.");
  const r = await qpdf(bytes, (i, o) => [...pwArg(password), "--decrypt", i, o]);
  if (r.out && (r.code === 0 || r.code === 3)) return { bytes: r.out, warnings: r.code === 3 ? Math.max(1, r.log.length) : 0 };
  const probe = await isEncrypted(bytes, password);
  if (probe.broken) throw new ToolError("That file could not be read as a PDF. It may be damaged. Try Repair PDF.");
  if (probe.needsPassword) throw new ToolError(password ? "That password is not right." : "This PDF needs a password to open. Type it in the Password box.");
  throw new ToolError("The PDF could not be unlocked.");
}

const need = (input: ToolInput) => { const f = onePdf(input); if (f.bytes.length > MAX_QPDF_BYTES) throw new ToolError(`${f.name} is larger than 150 MB, which is more than this tool handles safely.`); return f; };

export const pdfUnlock = defineTool({
  id: "pdf-unlock", name: "Unlock PDF", description: "Remove a PDF's password or its print and copy restrictions.", category: "pdf",
  keywords: ["unlock pdf", "remove pdf password", "decrypt pdf", "remove restrictions", "password protected pdf", "ilovepdf unlock"], accepts: { mime: ["application/pdf"], min: 1, max: 1 }, processing: "local",
  options: [{ kind: "text", key: "password", label: "Password (leave empty if the PDF opens without one)", default: "" }],
  async run(input, o) {
    const f = need(input), r = await unlock(f.bytes, optS(o, "password"));
    return { files: [pdfOut(f.name, "-unlocked", r.bytes)], meta: { size: formatBytes(r.bytes.length), warnings: r.warnings } };
  },
});

export const pdfProtect = defineTool({
  id: "pdf-protect", name: "Protect PDF", description: "Lock a PDF with a password using AES encryption.", category: "pdf",
  keywords: ["protect pdf", "password protect pdf", "encrypt pdf", "lock pdf", "add password to pdf", "ilovepdf protect"], accepts: { mime: ["application/pdf"], min: 1, max: 1 }, processing: "local",
  options: [
    { kind: "text", key: "password", label: "Password to open the PDF", default: "" },
    { kind: "text", key: "owner", label: "Owner password for changing the restrictions (blank = random)", default: "" },
    { kind: "select", key: "strength", label: "Encryption", default: "256", options: [{ value: "256", label: "AES 256-bit (recommended)" }, { value: "128", label: "AES 128-bit (older readers)" }] },
    { kind: "boolean", key: "print", label: "Allow printing", default: true },
    { kind: "boolean", key: "copy", label: "Allow copying text and images", default: true },
    { kind: "boolean", key: "edit", label: "Allow editing and filling forms", default: false },
  ],
  async run(input, o) {
    const f = need(input), pw = optS(o, "password");
    if (!pw) throw new ToolError("Type a password first.");
    // A blank owner password gets a random one: if it matched the open password, opening the file would grant full rights and the restrictions below would do nothing.
    const owner = optS(o, "owner") || Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join(""), strength = optS(o, "strength") === "128" ? "128" : "256";
    const probe = await isEncrypted(f.bytes);
    if (probe.broken) throw new ToolError(`${f.name} could not be read as a PDF. Try Repair PDF first.`);
    if (probe.needsPassword) throw new ToolError("This PDF is already protected. Unlock it first, then protect it again.");
    const r = await qpdf(f.bytes, (i, out) => ["--encrypt", `--user-password=${pw}`, `--owner-password=${owner}`, `--bits=${strength}`, `--print=${optB(o, "print") ? "full" : "none"}`, `--extract=${optB(o, "copy") ? "y" : "n"}`, `--modify=${optB(o, "edit") ? "all" : "none"}`, ...(strength === "128" ? ["--use-aes=y"] : []), "--", i, out]);
    if (!r.out || (r.code !== 0 && r.code !== 3)) throw new ToolError(`The PDF could not be protected${r.log.length ? `: ${r.log.join(" ").slice(0, 160)}` : "."}`);
    return { files: [pdfOut(f.name, "-protected", r.out)], meta: { encryption: `AES-${strength}`, size: formatBytes(r.out.length) } };
  },
});

/** Second chance for damage qpdf gives up on: pdf-lib reads objects in file order and ignores the cross-reference table, then writes a fresh one. */
async function rebuildWithPdfLib(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const doc = await PDFDocument.load(bytes, { throwOnInvalidObject: false, ignoreEncryption: false, updateMetadata: false });
    if (doc.getPageCount() < 1) return null;
    return await doc.save({ useObjectStreams: false });
  } catch { return null; }
}

export const pdfRepair = defineTool({
  id: "pdf-repair", name: "Repair PDF", description: "Rebuild a damaged PDF so it opens again.", category: "pdf",
  keywords: ["repair pdf", "fix pdf", "corrupt pdf", "damaged pdf", "recover pdf", "pdf won't open", "ilovepdf repair"], accepts: { mime: ["application/pdf"], min: 1, max: 1 }, processing: "local",
  options: [],
  async run(input) {
    const f = need(input), probe = await isEncrypted(f.bytes);
    if (probe.needsPassword) throw new ToolError("This PDF is password-protected. Use Unlock PDF first.");
    const r = await qpdf(f.bytes, (i, o) => [i, o]);
    if (r.out) return { files: [pdfOut(f.name, "-repaired", r.out)], meta: { size: formatBytes(r.out.length), result: r.code === 3 ? "repaired, with warnings" : "no problems found" } };
    const rebuilt = await rebuildWithPdfLib(f.bytes);
    if (rebuilt) return { files: [pdfOut(f.name, "-repaired", rebuilt)], meta: { size: formatBytes(rebuilt.length), result: "rebuilt from the readable pages" } };
    throw new ToolError(`Nothing could be recovered from ${f.name}. The file is too badly damaged, or it is not a PDF.`);
  },
});

export const pdfQpdfTools: ToolDefinition[] = [pdfUnlock, pdfProtect, pdfRepair];
