import { ToolError, throwIfAborted, type OptionField, type Options, type ToolDefinition, type ToolInput, type ToolOutput } from "@flick/core";
import { defineTool, formatBytes, needText, optB, optN, optS } from "../util";
import { decode, draw, encode } from "../image";
import { PHOTO_PRESETS, cardBrand, checkGstin, checkPan, coverRect, fitToBytes, gst, hraExemption, luhnValid, mmToPx, removeLineBreaks, repeatText, reverseText, type BreakMode, type ReverseMode } from "./longtail-math";

const N = (key: string, label: string, def: number, min?: number, max?: number, step?: number): OptionField => ({ kind: "number", key, label, default: def, min, max, step });
const SEL = (key: string, label: string, def: string, opts: [string, string][]): OptionField => ({ kind: "select", key, label, default: def, options: opts.map(([value, label]) => ({ value, label })) });
const BOOL = (key: string, label: string, def: boolean): OptionField => ({ kind: "boolean", key, label, default: def });
const inr = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kv = (rows: [string, string][]) => { const w = Math.max(...rows.map((r) => r[0].length)); return rows.map(([a, b]) => `${a.padEnd(w)}  ${b}`).join("\n"); };
const stem = (n: string) => n.replace(/\.[^.]+$/, "");
const num = (o: Options, k: string, label: string) => { const v = Number(String(o[k] ?? "").replace(/,/g, "")); if (!Number.isFinite(v)) throw new ToolError(`${label} must be a number.`); return v; };
const lines = (input: ToolInput) => needText(input).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

const textTool = (id: string, name: string, description: string, keywords: string[], options: OptionField[], fn: (t: string, o: Options) => string, category: ToolDefinition["category"] = "text", alsoIn?: ToolDefinition["category"][]) =>
  defineTool({ id, name, description, category, alsoIn, keywords, accepts: { text: true }, processing: "local", options, async run(input, o) { return { text: fn(needText(input), o) }; } });

export const removeLineBreaksTool = textTool("remove-line-breaks", "Remove Line Breaks", "Join lines into one line, or one paragraph per block, with a space, a comma or nothing between.",
  ["remove line breaks", "remove new lines", "join lines", "strip newlines", "merge lines", "paste from pdf"],
  [SEL("join", "Join lines with", "space", [["space", "A space"], ["comma", "A comma and space"], ["none", "Nothing"]]), BOOL("paragraphs", "Keep blank lines between paragraphs", true), BOOL("collapse", "Collapse repeated spaces", true)],
  (t, o) => removeLineBreaks(t, optS(o, "join") as BreakMode, optB(o, "paragraphs"), optB(o, "collapse")));

export const reverseTextTool = textTool("reverse-text", "Reverse Text", "Flip text letter by letter, word order, or each word on its own. Emoji stay whole.",
  ["reverse text", "backwards text", "mirror text", "reverse string", "reverse words", "text reverser"],
  [SEL("mode", "Reverse", "chars", [["chars", "Every letter (hello world → dlrow olleh)"], ["words", "Word order (hello world → world hello)"], ["each-word", "Letters inside each word (hello world → olleh dlrow)"]])],
  (t, o) => reverseText(t, optS(o, "mode") as ReverseMode));

export const textRepeaterTool = textTool("text-repeater", "Text Repeater", "Repeat a word, line or emoji any number of times with a separator.",
  ["repeat text", "text repeater", "duplicate text", "repeat string", "copy paste many times"],
  [N("times", "Times to repeat", 10, 1, 100000, 1), SEL("sep", "Separator", "newline", [["newline", "New line"], ["space", "Space"], ["comma", "Comma"], ["none", "None"]])],
  (t, o) => { try { return repeatText(t, optN(o, "times"), optS(o, "sep") as "none"); } catch (e) { throw new ToolError((e as Error).message); } });

export const panValidator = defineTool({
  id: "pan-validator", name: "PAN Card Validator", description: "Check that PAN numbers have the right format and holder type. One per line.", category: "business", alsoIn: ["utilities"],
  keywords: ["pan card validator", "validate pan", "pan format check", "pan number check", "income tax pan"], accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const ls = lines(input).slice(0, 500);
    const rows = ls.map((l) => { const r = checkPan(l); return r.valid ? `OK       ${l.toUpperCase()}  ${r.holder}` : `INVALID  ${l.toUpperCase()}  ${r.reason}`; });
    return { text: rows.join("\n") + "\n\nThis checks the format only. A PAN has no checksum, so it cannot confirm the number was ever issued; verify on the Income Tax e-filing site.", meta: { checked: ls.length, valid: rows.filter((r) => r.startsWith("OK")).length } };
  },
});

export const gstinValidator = defineTool({
  id: "gstin-validator", name: "GSTIN Validator", description: "Check a GST number: format, state, embedded PAN and the check character. One per line.", category: "business", alsoIn: ["utilities"],
  keywords: ["gstin validator", "gst number check", "validate gstin", "gst number verification", "gstin checksum", "gst state code"], accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const ls = lines(input).slice(0, 500);
    const rows = ls.map((l) => { const r = checkGstin(l); return r.valid ? `OK       ${l.toUpperCase()}  ${r.state}, PAN ${r.pan}` : `INVALID  ${l.toUpperCase()}  ${r.reason}`; });
    return { text: rows.join("\n") + "\n\nThis proves the number is well formed (the check character matches). It does not prove it is registered or active; look it up on the GST portal.", meta: { checked: ls.length, valid: rows.filter((r) => r.startsWith("OK")).length } };
  },
});

export const luhnChecker = defineTool({
  id: "luhn-checker", name: "Card Number Validator (Luhn)", description: "Check whether a card or ID number passes the Luhn check, and guess the card network.", category: "developer", alsoIn: ["business", "security"],
  keywords: ["luhn", "credit card validator", "card number check", "luhn algorithm", "validate card number", "test card numbers"], accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const ls = lines(input).slice(0, 200);
    const rows = ls.map((l) => { const d = l.replace(/[\s-]/g, ""); if (!/^\d+$/.test(d)) return `INVALID  ${"•".repeat(Math.min(d.length, 19))}  Use digits only.`; const ok = luhnValid(d); return `${ok ? "PASS   " : "FAIL   "}  ${"•".repeat(Math.max(0, d.length - 4))}${d.slice(-4)}  ${ok ? cardBrand(d) : d.length < 12 || d.length > 19 ? "Card numbers have 12 to 19 digits." : "The check digit does not match."}`; });
    return { text: rows.join("\n") + "\n\nA pass means the digits are consistent, not that the card exists or has funds. Nothing leaves your device, and numbers are masked in this output.", meta: { checked: ls.length } };
  },
});

export const gstCalculatorIndia = defineTool({
  id: "gst-calculator", name: "GST Calculator (India)", description: "Add GST to a price or take it out of one, with the CGST, SGST and IGST split.", category: "business", alsoIn: ["utilities"],
  keywords: ["gst calculator", "gst calculation", "add gst", "remove gst", "cgst sgst", "igst", "inclusive exclusive gst", "gst 18%"], accepts: {}, processing: "local",
  options: [N("amount", "Amount (₹)", 1000, 0, undefined, 0.01), SEL("rate", "GST rate", "18", [["0", "0%"], ["0.25", "0.25%"], ["3", "3%"], ["5", "5%"], ["18", "18%"], ["40", "40% (luxury and sin goods)"], ["12", "12% (before 22 Sep 2025)"], ["28", "28% (before 22 Sep 2025)"]]), SEL("mode", "The amount is", "add", [["add", "Before GST (add GST)"], ["remove", "Including GST (take GST out)"]]), BOOL("interstate", "Sale to another state (IGST)", false)],
  async run(_i, o) {
    const amount = num(o, "amount", "Amount"); if (amount < 0) throw new ToolError("Amount cannot be negative.");
    const rate = Number(optS(o, "rate")), r = gst(amount, rate, optS(o, "mode") as "add", optB(o, "interstate"));
    const rows: [string, string][] = [["Price before GST", `₹ ${inr(r.net)}`]];
    if (optB(o, "interstate")) rows.push([`IGST @ ${rate}%`, `₹ ${inr(r.igst)}`]); else rows.push([`CGST @ ${rate / 2}%`, `₹ ${inr(r.cgst)}`], [`SGST @ ${rate / 2}%`, `₹ ${inr(r.sgst)}`]);
    rows.push(["Total GST", `₹ ${inr(r.gst)}`], ["Price with GST", `₹ ${inr(r.gross)}`]);
    return { text: kv(rows), meta: { rate: `${rate}%`, gst: inr(r.gst), total: inr(r.gross) } };
  },
});

export const hraCalculator = defineTool({
  id: "hra-calculator", name: "HRA Exemption Calculator", description: "Work out the tax-free part of your House Rent Allowance under the old tax regime.", category: "business", alsoIn: ["utilities"],
  keywords: ["hra calculator", "hra exemption", "house rent allowance", "hra tax", "section 10 13a", "hra 50% cities", "rent exemption calculator"], accepts: {}, processing: "local",
  options: [N("basic", "Basic salary + DA, per year (₹)", 600000, 0), N("hra", "HRA received, per year (₹)", 240000, 0), N("rent", "Rent paid, per year (₹)", 180000, 0), BOOL("metro", "50% city (Mumbai, Delhi, Kolkata, Chennai, Bengaluru, Hyderabad, Pune, Ahmedabad)", true)],
  async run(_i, o) {
    const basic = num(o, "basic", "Basic salary"), hra = num(o, "hra", "HRA received"), rent = num(o, "rent", "Rent paid");
    if (basic < 0 || hra < 0 || rent < 0) throw new ToolError("Amounts cannot be negative.");
    const metro = optB(o, "metro"), r = hraExemption(basic, hra, rent, metro);
    return { text: kv([["1. HRA received", `₹ ${inr(r.received)}`], ["2. Rent paid minus 10% of basic + DA", `₹ ${inr(r.rentMinus10)}`], [`3. ${metro ? "50%" : "40%"} of basic + DA`, `₹ ${inr(r.percentOfSalary)}`], ["", ""], ["Tax-free (least of the three)", `₹ ${inr(r.exempt)}`], ["Taxable HRA", `₹ ${inr(r.taxable)}`]]) + "\n\nApplies to the old tax regime only. The eight-city 50% list is for rent from 1 April 2026; before that it was Mumbai, Delhi, Kolkata and Chennai only. Confirm the rules for your year with your employer or a tax adviser.", meta: { exempt: inr(r.exempt), taxable: inr(r.taxable) } };
  },
});

/* ---------- images ---------- */
const IMGS = { mime: ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"], min: 1, max: 20 };
const FMT: [string, string][] = [["image/jpeg", "JPEG (works on every form)"], ["image/webp", "WebP (smaller, not accepted everywhere)"]];
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/webp": "webp" };

async function fitImage(bmp: ImageBitmap, mime: string, targetBytes: number, w: number, h: number, crop?: { sx: number; sy: number; sw: number; sh: number }, keepSize = false) {
  return fitToBytes(async (scale, q) => {
    const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
    const c = crop ? draw(bmp, cw, ch, "#ffffff", crop.sx, crop.sy, crop.sw, crop.sh) : draw(bmp, cw, ch, "#ffffff");
    return encode(c, mime, q);
  }, targetBytes, keepSize ? { minScale: 1 } : {});
}

export const compressToKb = defineTool({
  id: "compress-image-to-kb", name: "Compress Image to Exact KB", description: "Shrink a photo to under a size you set, like 20 KB, 50 KB or 100 KB, for forms and uploads.", category: "images",
  keywords: ["compress image to 50kb", "reduce image size to 100kb", "image under 20kb", "photo size in kb", "resize image to kb", "compress jpg to kb", "exam form photo size"],
  accepts: IMGS, processing: "local", needsBrowser: true,
  options: [N("kb", "Largest file size (KB)", 100, 5, 20000, 1), SEL("format", "Save as", "image/jpeg", FMT)],
  async run(input, o, ctx) {
    const files = input.files ?? []; if (!files.length) throw new ToolError("Add an image first.");
    const target = Math.round(optN(o, "kb") * 1024), mime = optS(o, "format") || "image/jpeg";
    if (!(target >= 1024)) throw new ToolError("Pick at least 1 KB.");
    const out: ToolOutput = { files: [], meta: {} }, notes: string[] = [];
    for (const [i, f] of files.entries()) {
      throwIfAborted(ctx);
      const bmp = await decode(f);
      try {
        const r = await fitImage(bmp, mime, target, bmp.width, bmp.height);
        out.files!.push({ name: `${stem(f.name)}-${Math.round(optN(o, "kb"))}kb.${EXT[mime]}`, mime, bytes: r.bytes });
        notes.push(`${f.name}: ${formatBytes(f.size)} → ${formatBytes(r.bytes.length)}${r.scale < 1 ? `, resized to ${Math.round(bmp.width * r.scale)}×${Math.round(bmp.height * r.scale)}` : ""}${r.hit ? "" : ` (could not get under ${optN(o, "kb")} KB; this is the smallest it can be)`}`);
      } finally { bmp.close(); }
      ctx.onProgress((i + 1) / files.length, f.name);
    }
    out.text = notes.join("\n"); out.meta = { files: files.length };
    return out;
  },
});

export const passportPhoto = defineTool({
  id: "passport-photo-maker", name: "Passport Photo Resizer", description: "Crop and resize a photo to passport, visa or ID size in mm at 300 DPI, with an optional KB limit.", category: "images", alsoIn: ["business"],
  keywords: ["passport size photo", "passport photo maker", "35x45 mm photo", "visa photo size", "id photo resizer", "photo size in cm", "2x2 inch photo"],
  accepts: { mime: IMGS.mime, min: 1, max: 1 }, processing: "local", needsBrowser: true,
  options: [
    SEL("preset", "Size", "india-35x45", [...Object.entries(PHOTO_PRESETS).map(([k, v]) => [k, v.label] as [string, string]), ["custom", "Custom size (mm)"]]),
    N("w", "Custom width (mm)", 35, 5, 300, 0.1), N("h", "Custom height (mm)", 45, 5, 300, 0.1), N("dpi", "Resolution (DPI)", 300, 72, 600, 1),
    SEL("focus", "Keep more of the", "upper", [["upper", "Top (faces sit high in a portrait)"], ["middle", "Middle"]]), N("maxKb", "Largest file size in KB (0 = no limit)", 0, 0, 20000, 1),
  ],
  async run(input, o, ctx) {
    const f = input.files?.[0]; if (!f) throw new ToolError("Add a photo first.");
    const p = optS(o, "preset"), mmW = p === "custom" ? optN(o, "w") : PHOTO_PRESETS[p]?.w, mmH = p === "custom" ? optN(o, "h") : PHOTO_PRESETS[p]?.h;
    if (!mmW || !mmH) throw new ToolError("Pick a size.");
    const dpi = Math.min(600, Math.max(72, optN(o, "dpi") || 300)), tw = mmToPx(mmW, dpi), th = mmToPx(mmH, dpi);
    if (tw * th > 40_000_000) throw new ToolError("That size is too large. Lower the DPI or the size.");
    const bmp = await decode(f);
    try {
      const crop = coverRect(bmp.width, bmp.height, tw, th, optS(o, "focus") === "upper" ? 0.2 : 0.5), limit = Math.round(optN(o, "maxKb") * 1024);
      throwIfAborted(ctx);
      let bytes: Uint8Array, note = "";
      if (limit > 0) { const r = await fitImage(bmp, "image/jpeg", limit, tw, th, crop, true); bytes = r.bytes; if (!r.hit) note = ` Could not reach ${optN(o, "maxKb")} KB at this size; try a lower DPI or a bigger limit. The size in mm is never changed to fit a limit.`; }
      else bytes = await encode(draw(bmp, tw, th, "#ffffff", crop.sx, crop.sy, crop.sw, crop.sh), "image/jpeg", 0.95);
      return { files: [{ name: `${stem(f.name)}-${mmW}x${mmH}mm.jpg`, mime: "image/jpeg", bytes }], text: `${mmW} × ${mmH} mm at ${dpi} DPI = ${tw} × ${th} px, ${formatBytes(bytes.length)}.${note}\nThis only crops and resizes. Check the background, pose and size against the rules of the office you apply to.`, meta: { pixels: `${tw}×${th}`, size: formatBytes(bytes.length) } };
    } finally { bmp.close(); }
  },
});

export const longtailTools: ToolDefinition[] = [removeLineBreaksTool, reverseTextTool, textRepeaterTool, panValidator, gstinValidator, luhnChecker, gstCalculatorIndia, hraCalculator, compressToKb, passportPhoto];
