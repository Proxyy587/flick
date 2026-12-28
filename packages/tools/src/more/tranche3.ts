import { PDFDocument } from "pdf-lib";
import { zipSync } from "fflate";
import { ToolError, throwIfAborted, type FileInput, type OptionField, type OutputFile, type ToolDefinition, type ToolInput, type ToolOutput } from "@flick/core";
import { defineTool, formatBytes, optB, optN, optS } from "../util";
import { openPdf } from "../pdfjs";
import { MAX_PDF_BYTES } from "../pdf";
import { decode, draw, encode } from "../image";
import { readImageFacts } from "../image-math";
import { uniqueName } from "../files";
import { browserCodec, compressToSize } from "./pdf-compress";
import { burnRedactions } from "./pdf-a";
import { formatDecimal, parseSize } from "./tranche2-lib";
import type { TextItem } from "./pdf-a-core";
import type { PiiKind } from "./tranche1-lib";
import { bestOf, cropBox, dhash, groupPictures, piiBoxes, sizeHint, type Focus, type Pic } from "./tranche3-lib";

const SEL = (key: string, label: string, def: string, opts: [string, string][]): OptionField => ({ kind: "select", key, label, default: def, options: opts.map(([value, label]) => ({ value, label })) });
const N = (key: string, label: string, def: number, min?: number, max?: number, step?: number): OptionField => ({ kind: "number", key, label, default: def, min, max, step });
const BOOL = (key: string, label: string, def: boolean): OptionField => ({ kind: "boolean", key, label, default: def });
const stem = (n: string) => n.replace(/\.[^.]+$/, "");
const PDF = { mime: ["application/pdf"] };
const pdfFile = (i: ToolInput): FileInput => {
  const f = i.files?.[0];
  if (!f) throw new ToolError("Add a PDF first.");
  if (f.size > MAX_PDF_BYTES) throw new ToolError(`${f.name} is larger than 200 MB, which is more than this tool handles safely.`);
  return f;
};
const pdfOut = (name: string, suffix: string, bytes: Uint8Array): OutputFile => ({ name: `${stem(name)}${suffix}.pdf`, mime: "application/pdf", bytes });
async function loadLib(f: FileInput): Promise<PDFDocument> {
  try { return await PDFDocument.load(f.bytes, { updateMetadata: false }); }
  catch (e) { throw new ToolError(/encrypted/i.test((e as Error).message) ? `${f.name} is password-protected. Remove the password first.` : `${f.name} could not be read as a PDF. It may be damaged.`); }
}

// ---------- Compress PDF to size ----------
export const compressToSizeTool = defineTool({
  id: "pdf-compress-to-size", name: "Compress PDF to Size", category: "pdf", alsoIn: ["business"],
  description: "Name a size, get the best-quality PDF that fits under it. Tries a gentle tidy first, then shrinks pictures only as far as needed.",
  keywords: ["compress pdf to 100kb", "pdf under 200kb", "reduce pdf to size", "pdf size limit", "upload limit", "compress to kb", "resume under 1mb"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local", needsBrowser: true,
  options: [N("size", "Largest size", 200, 1, 100000, 10), SEL("unit", "Unit", "kb", [["kb", "KB"], ["mb", "MB"]]), BOOL("strip", "Remove metadata (title, author, XMP)", true)],
  example: { file: "pdf", options: { size: 500, unit: "kb" } },
  async run(input, o, ctx): Promise<ToolOutput> {
    const f = pdfFile(input), target = parseSize(optN(o, "size"), optS(o, "unit"));
    if (!(target >= 1000)) throw new ToolError("Pick a size of at least 1 KB.");
    await loadLib(f);
    if (f.size <= target) return { text: `This PDF is already ${formatDecimal(f.size)}, under your ${formatDecimal(target)} limit. Nothing to do.`, meta: { size: formatDecimal(f.size) } };
    const codec = browserCodec(), r = await compressToSize(f.bytes, target, { codec, strip: optB(o, "strip"), signal: ctx.signal, onProgress: (p, m) => ctx.onProgress(p, m) });
    const meta = { before: formatDecimal(f.size), after: formatDecimal(r.bytes.length), target: formatDecimal(target), fits: r.fits ? "Yes" : "No" };
    if (r.fits) {
      const how = r.rung === 0 ? "by tidying the file alone, so every picture is untouched" : `by shrinking pictures (step ${r.rung} of ${r.rungs}, the gentlest that fits)`;
      return { text: `Done: ${formatDecimal(f.size)} down to ${formatDecimal(r.bytes.length)}, under your ${formatDecimal(target)} limit, ${how}.`, files: [pdfOut(f.name, "-compressed", r.bytes)], meta, view: { kind: "headline", title: `${formatDecimal(r.bytes.length)}, under your limit`, detail: `It was ${formatDecimal(f.size)}. Done ${how}.` } };
    }
    const why = !codec ? "This environment cannot re-encode pictures, so only the file structure was tidied." : r.stats.images === 0 ? "This PDF has no pictures to shrink: its size comes from text, fonts and page content." : r.stats.recompressed === 0 ? `Its ${r.stats.images} picture${r.stats.images === 1 ? " is" : "s are"} already compact, so re-encoding them would not save space.` : "Even the smallest picture setting is above your limit.";
    return { text: `Could not reach ${formatDecimal(target)}. The smallest version is ${formatDecimal(r.bytes.length)} (from ${formatDecimal(f.size)}). ${why}\nTry a higher limit, or split the PDF with Split PDF by Size.`, files: [pdfOut(f.name, "-smallest", r.bytes)], meta, view: { kind: "headline", title: `Could not reach ${formatDecimal(target)}`, detail: `The smallest it gets is ${formatDecimal(r.bytes.length)}, from ${formatDecimal(f.size)}. ${why} Try a higher limit, or split it with Split PDF by Size.` } };
  },
});

// ---------- Auto-redact PII ----------
const KINDS: [PiiKind, string, string][] = [["Aadhaar", "aadhaar", "Aadhaar numbers"], ["PAN", "pan", "PAN numbers"], ["Card number", "card", "Card numbers"], ["GSTIN", "gstin", "GSTIN"], ["IFSC", "ifsc", "IFSC codes"], ["Email", "email", "Email addresses"], ["Phone", "phone", "Phone numbers"]];
export const autoRedactPii = defineTool({
  id: "pdf-auto-redact-pii", name: "Auto-Redact PII in PDF", category: "pdf", alsoIn: ["security"],
  description: "Finds Aadhaar, PAN, cards, GSTIN, IFSC, emails and phones in a PDF and blacks them out for good. Affected pages become pictures.",
  keywords: ["auto redact", "redact aadhaar", "redact pan", "hide personal data", "remove sensitive data from pdf", "redact email phone", "pii", "black out numbers"],
  accepts: { ...PDF, min: 1, max: 1 }, processing: "local", needsBrowser: true,
  options: [...KINDS.map(([, key, label]) => BOOL(key, label, true)), BOOL("reportOnly", "Only list what was found, do not change the PDF", false), N("padding", "Extra space around each box (points)", 1.5, 0, 20, 0.5), N("scale", "Sharpness of redacted pages (2.5 is about 180 dpi)", 2.5, 1, 4, 0.5)],
  example: { file: "pdf" },
  async run(input, o, ctx): Promise<ToolOutput> {
    const f = pdfFile(input), kinds = new Set(KINDS.filter(([, key]) => optB(o, key)).map(([k]) => k));
    if (!kinds.size) throw new ToolError("Tick at least one kind of data to look for.");
    const doc = await openPdf(f.bytes, f.name), hits = new Map<number, ReturnType<typeof piiBoxes>["boxes"]>(), found: Record<string, string[]> = {};
    let chars = 0;
    for (let i = 1; i <= doc.numPages; i++) {
      throwIfAborted(ctx);
      const tc = await (await doc.getPage(i)).getTextContent(), items = (tc.items as Partial<TextItem>[]).filter((x): x is TextItem => typeof x.str === "string" && Array.isArray(x.transform));
      chars += items.reduce((a, x) => a + x.str.trim().length, 0);
      const r = piiBoxes(items, kinds, optN(o, "padding"));
      if (r.boxes.length) hits.set(i - 1, r.boxes);
      for (const s of r.spans) (found[s.kind] ??= []).push(`${s.masked}  (page ${i})`);
      ctx.onProgress(i / doc.numPages / 2, `Searching page ${i} of ${doc.numPages}`);
    }
    if (!chars) throw new ToolError("This PDF has no text layer, so there is nothing to search. It is probably a scan: run Image to Text (OCR) first, then redact the searchable copy.");
    const total = Object.values(found).reduce((a, v) => a + v.length, 0);
    const list = Object.entries(found).map(([k, v]) => `${k} (${v.length})\n${v.slice(0, 40).map((x) => `  ${x}`).join("\n")}${v.length > 40 ? `\n  and ${v.length - 40} more` : ""}`).join("\n\n");
    if (!total) return { text: "No Aadhaar, PAN, card, GSTIN, IFSC, email or phone numbers found in the text of this PDF, so nothing was changed.\nNames, addresses, signatures and text inside pictures are not detected.", meta: { found: 0 } };
    if (optB(o, "reportOnly")) return { text: `${total} found. Values are masked here.\n\n${list}`, meta: { found: total, pages: hits.size } };
    if (typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't draw PDF pages here. Try a recent Chrome, Edge, Firefox or Safari.");
    const src = await loadLib(f), render = await openPdf(f.bytes, f.name, true), burned = await burnRedactions(src, render, hits, Math.min(4, Math.max(1, optN(o, "scale") || 2.5)), ctx);
    const text = [`Blacked out ${total} item${total === 1 ? "" : "s"} on ${hits.size} page${hits.size === 1 ? "" : "s"} (${[...hits.keys()].map((p) => p + 1).join(", ")}). Values are masked here.`, "", list, "",
      "What this does: each affected page was drawn to a picture with black boxes burned in, then rebuilt as a picture-only page, so the hidden values cannot be copied out. Other pages are copied unchanged, and the new file has no document properties.",
      "Not covered: names, addresses, signatures, and anything inside pictures. Check the result by eye before you share it."].join("\n");
    return { text, files: [pdfOut(f.name, "-redacted", burned.bytes)], meta: { found: total, "pages redacted": burned.pages } };
  },
});

// ---------- Find duplicate images ----------
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function grayHash(f: FileInput): Promise<{ hash: string; width: number; height: number; mean: [number, number, number] }> {
  const bmp = await decode(f);
  try {
    const g = draw(bmp, 9, 8, "#ffffff").getContext("2d")!.getImageData(0, 0, 9, 8).data, gray = new Uint8Array(72);
    for (let i = 0; i < 72; i++) gray[i] = Math.round(0.299 * g[i * 4]! + 0.587 * g[i * 4 + 1]! + 0.114 * g[i * 4 + 2]!);
    const mean = [0, 1, 2].map((c) => { let s = 0; for (let i = 0; i < 72; i++) s += g[i * 4 + c]!; return s / 72; }) as [number, number, number];
    return { hash: dhash(gray), width: bmp.width, height: bmp.height, mean };
  } finally { bmp.close(); }
}
export const findDuplicateImages = defineTool({
  id: "find-duplicate-images", name: "Find Duplicate Images", category: "images", alsoIn: ["files"],
  description: "The same picture saved twice, even resized or recompressed: grouped, with the best copy named. Optionally a ZIP with one of each.",
  keywords: ["duplicate photos", "find duplicate images", "similar images", "remove duplicate pictures", "clean photo library", "same photo", "perceptual hash"],
  accepts: { mime: ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"], min: 2, max: 500 }, processing: "local", needsBrowser: true,
  options: [SEL("match", "Count as a duplicate when", "same", [["exact", "The files are byte-for-byte identical"], ["same", "It is the same picture, even resized or recompressed (recommended)"], ["similar", "It looks similar (edits, crops of the same shot may match)"]]), BOOL("zip", "Also give me a ZIP with one best copy of each picture", true)],
  example: { file: ["png", "png"] },
  async run(input, o, ctx): Promise<ToolOutput> {
    const fs = input.files ?? [];
    if (fs.length < 2) throw new ToolError("Add at least two pictures to compare.");
    const mode = optS(o, "match"), maxDist = mode === "exact" ? 0 : mode === "similar" ? 10 : 5, pics: Pic[] = [], used: FileInput[] = [], skipped: string[] = [];
    for (const [i, f] of fs.entries()) {
      throwIfAborted(ctx);
      try {
        const sha = hex(await crypto.subtle.digest("SHA-256", f.bytes as BufferSource));
        if (maxDist === 0) { const facts = readImageFacts(f.bytes); pics.push({ name: f.name, size: f.size, width: facts.width ?? 0, height: facts.height ?? 0, sha, hash: "0".repeat(16) }); }
        else { const h = await grayHash(f); pics.push({ name: f.name, size: f.size, width: h.width, height: h.height, sha, hash: h.hash, mean: h.mean }); }
        used.push(f);
      } catch (e) { if ((e as Error).name === "AbortError") throw e; skipped.push(`${f.name}: ${(e as Error).message}`); }
      ctx.onProgress((i + 1) / fs.length, `Looked at ${i + 1} of ${fs.length}`);
    }
    if (pics.length < 2) throw new ToolError(skipped.join("\n") || "Need at least two readable pictures.");
    const groups = groupPictures(pics, maxDist), dropped = new Set<number>();
    const lines = groups.map((g, k) => {
      const keep = bestOf(pics, g), p = pics[keep]!;
      g.forEach((i) => { if (i !== keep) dropped.add(i); });
      return `Group ${k + 1} (${g.length} files)\n  keep  ${p.name}  ${p.width} × ${p.height}, ${formatBytes(p.size)}\n${g.filter((i) => i !== keep).map((i) => `  same  ${pics[i]!.name}  ${pics[i]!.width} × ${pics[i]!.height}, ${formatBytes(pics[i]!.size)}${pics[i]!.sha === p.sha ? "  (identical file)" : ""}`).join("\n")}`;
    });
    const wasted = [...dropped].reduce((a, i) => a + pics[i]!.size, 0);
    const head = groups.length ? `${groups.length} group${groups.length === 1 ? "" : "s"} of ${sizeHint(maxDist)} in ${pics.length} pictures. Removing the extra copies frees ${formatBytes(wasted)}.` : `No ${sizeHint(maxDist)} found among ${pics.length} pictures.`;
    const text = [head, ...(lines.length ? ["", lines.join("\n\n")] : []), ...(skipped.length ? ["", "Skipped:", ...skipped] : []), "", "Nothing is deleted. Flick only reports; you decide which copies to remove."].join("\n");
    const out: OutputFile[] = [];
    if (optB(o, "zip") && groups.length) {
      const names = new Set<string>(), entries: Record<string, Uint8Array> = {};
      used.forEach((f, i) => { if (!dropped.has(i)) entries[uniqueName(f.name, names)] = f.bytes; });
      out.push({ name: "unique-pictures.zip", mime: "application/zip", bytes: zipSync(entries, { level: 0 }) });
    }
    return { text, files: out.length ? out : undefined, meta: { pictures: pics.length, groups: groups.length, "extra copies": dropped.size, "space freed": formatBytes(wasted) } };
  },
});

// ---------- Crop presets ----------
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const cropTool = (id: string, name: string, suffix: string, rw: number, rh: number, description: string, keywords: string[], widths: [string, string][], defWidth: string, alsoIn: ToolDefinition["category"][]) =>
  defineTool({
    id, name, category: "images", alsoIn, description, keywords: [...keywords, "crop", "focus", "batch crop"],
    accepts: { mime: ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"], min: 1, max: 100 }, processing: "local", needsBrowser: true,
    options: [SEL("focus", "Keep this part of the picture", "center", [["center", "The middle"], ["top", "The top (faces, titles)"], ["bottom", "The bottom"], ["left", "The left"], ["right", "The right"]]), SEL("width", "Output width", defWidth, [["keep", "Keep full resolution"], ...widths])],
    example: { file: "png" },
    async run(input, o, ctx): Promise<ToolOutput> {
      const fs = input.files ?? [];
      if (!fs.length) throw new ToolError("Add a picture first.");
      const files: OutputFile[] = [], errors: string[] = [];
      for (const [i, f] of fs.entries()) {
        throwIfAborted(ctx);
        try {
          const bmp = await decode(f);
          try {
            const b = cropBox(bmp.width, bmp.height, rw, rh, optS(o, "focus") as Focus), want = optS(o, "width") === "keep" ? b.w : Math.min(b.w, Number(optS(o, "width"))), ow = Math.max(1, want), oh = Math.max(1, Math.round((ow * b.h) / b.w));
            const mime = f.type === "image/jpeg" ? "image/jpeg" : f.type === "image/webp" ? "image/webp" : "image/png";
            files.push({ name: `${stem(f.name)}-${suffix}.${EXT[mime]}`, mime, bytes: await encode(draw(bmp, ow, oh, mime === "image/jpeg" ? "#ffffff" : undefined, b.x, b.y, b.w, b.h), mime, 0.92) });
          } finally { bmp.close(); }
        } catch (e) { if ((e as Error).name === "AbortError") throw e; errors.push(`${f.name}: ${(e as Error).message}`); }
        ctx.onProgress((i + 1) / fs.length, f.name);
      }
      if (!files.length) throw new ToolError(errors.join("\n") || "Nothing was produced.");
      return { files, text: errors.length ? `Some files were skipped:\n${errors.join("\n")}` : undefined, meta: { done: files.length, ...(errors.length ? { skipped: errors.length } : {}) } };
    },
  });
const W: [string, string][] = [["2160", "2160 px"], ["1080", "1080 px"], ["720", "720 px"], ["512", "512 px"]];
export const cropSquare = cropTool("crop-to-square", "Crop to Square", "square", 1, 1, "A square crop for avatars and grids. You choose which part survives.", ["square crop", "crop to 1:1", "profile picture crop", "instagram square", "avatar"], W, "1080", ["social"]);
export const cropStory = cropTool("crop-to-story", "Crop to Story", "story", 9, 16, "A 9:16 crop, the upright shape Reels, Stories and Shorts want. You choose which part survives.", ["9:16", "instagram story crop", "reels crop", "vertical crop", "tiktok crop", "shorts"], [["1080", "1080 px (1080 × 1920)"], ["720", "720 px"]], "1080", ["social"]);
export const cropPortrait = cropTool("crop-to-portrait", "Crop to 4:5 Portrait", "portrait", 4, 5, "A 4:5 crop, the tallest shape an Instagram feed post shows in full.", ["4:5", "instagram portrait", "feed post crop", "portrait crop"], [["1080", "1080 px (1080 × 1350)"], ["720", "720 px"]], "1080", ["social"]);
export const cropWide = cropTool("crop-to-widescreen", "Crop to 16:9 Widescreen", "16x9", 16, 9, "A 16:9 crop for YouTube thumbnails, slides and video covers.", ["16:9", "youtube thumbnail crop", "widescreen", "slide crop", "landscape crop"], [["1920", "1920 px (1920 × 1080)"], ["1280", "1280 px (1280 × 720)"], ["854", "854 px"]], "1280", ["social", "design"]);

export const tranche3Tools: ToolDefinition[] = [compressToSizeTool, autoRedactPii, findDuplicateImages, cropSquare, cropStory, cropPortrait, cropWide];
