import { zipSync } from "fflate";
import { ToolError, throwIfAborted, type FileInput, type OptionField, type OutputFile, type ToolDefinition, type ToolOutput } from "@flick/core";
import { defineTool, formatBytes, needText, optB, optN, optS } from "../util";
import { openPdf } from "../pdfjs";
import { MAX_PDF_BYTES } from "../pdf";
import { decode, encode } from "../image";
import { inputText, readCsv, writeCsv, DELIM_NAMES } from "./data-lib";
import {
  HARMONIES, carouselSlices, coveredByDark, groupBy, harmony, hexToHsl, jsonToXml, joinTables, keyBytes, parseAggs, removeAccents, sameBytes, squareBox, toBase64, toHex, xmlToJson, type JoinKind,
} from "./tranche5-lib";

const SEL = (key: string, label: string, def: string, opts: [string, string][]): OptionField => ({ kind: "select", key, label, default: def, options: opts.map(([value, label]) => ({ value, label })) });
const N = (key: string, label: string, def: number, min?: number, max?: number, step?: number): OptionField => ({ kind: "number", key, label, default: def, min, max, step });
const T = (key: string, label: string, def = "", placeholder?: string): OptionField => ({ kind: "text", key, label, default: def, placeholder });
const BOOL = (key: string, label: string, def: boolean): OptionField => ({ kind: "boolean", key, label, default: def });
const guard = async <R,>(fn: () => Promise<R> | R): Promise<R> => { try { return await fn(); } catch (e) { if (e instanceof ToolError || (e as Error).name === "AbortError") throw e; throw new ToolError((e as Error).message); } };
const stem = (n: string) => n.replace(/\.[^.]+$/, "");
const TEXTISH = { text: true, mime: ["text/plain", "application/json", "text/xml", "application/xml", "text/csv"], min: 0, max: 1 };

// ---------- XML <-> JSON ----------
const XML_EX = `<?xml version="1.0"?>\n<order id="1042" paid="true">\n  <customer>Asha Verma</customer>\n  <item sku="A1"><name>Notebook</name><qty>2</qty></item>\n  <item sku="B7"><name>Pen set</name><qty>1</qty></item>\n  <note>Gift &amp; wrap</note>\n</order>`;
export const xmlToJsonTool = defineTool({
  id: "xml-to-json", name: "XML to JSON", category: "developer", alsoIn: ["data"],
  description: "Convert XML to clean JSON. Attributes, repeated elements, CDATA and entities are handled, and a mistake is pointed out by line.",
  keywords: ["xml to json", "convert xml", "xml converter", "parse xml", "soap to json", "rss to json", "sitemap to json"],
  accepts: TEXTISH, processing: "local",
  options: [BOOL("typed", "Turn 42 and true into numbers and booleans", true), SEL("attrPrefix", "Attributes become keys starting with", "@", [["@", "@ (the usual)"], ["_", "_ (underscore)"], ["", "Nothing"]]), SEL("indent", "Indent", "2", [["2", "2 spaces"], ["4", "4 spaces"], ["0", "Compact"]])],
  example: { text: XML_EX },
  async run(input, o): Promise<ToolOutput> {
    return guard(() => {
      const raw = inputText(input, "some XML"), v = xmlToJson(raw, { attrPrefix: optS(o, "attrPrefix"), typed: optB(o, "typed") }), n = Number(optS(o, "indent") || 2);
      const text = JSON.stringify(v, null, n || undefined);
      return { text, meta: { size: formatBytes(text.length) } };
    });
  },
});
export const jsonToXmlTool = defineTool({
  id: "json-to-xml", name: "JSON to XML", category: "developer", alsoIn: ["data"],
  description: "Convert JSON to indented XML. Keys starting with @ become attributes, #text is the element's text, arrays repeat the element.",
  keywords: ["json to xml", "convert json", "json xml converter", "json to soap", "generate xml"],
  accepts: TEXTISH, processing: "local",
  options: [T("root", "Root element name (when the JSON has no single top-level key)", "root"), SEL("attrPrefix", "Keys starting with this are attributes", "@", [["@", "@"], ["_", "_"], ["", "None: no attributes"]]), BOOL("declaration", "Add the <?xml ?> line", true)],
  example: { text: '{"order":{"@id":1042,"customer":"Asha Verma","item":[{"@sku":"A1","name":"Notebook"},{"@sku":"B7","name":"Pen set"}],"note":"Gift & wrap"}}' },
  async run(input, o): Promise<ToolOutput> {
    return guard(() => ({ text: jsonToXml(inputText(input, "some JSON"), optS(o, "root").trim() || "root", optS(o, "attrPrefix"), optB(o, "declaration")) }));
  },
});

// ---------- Group by / pivot ----------
const table = (input: Parameters<typeof inputText>[0], o: Record<string, unknown>) => { const raw = inputText(input, "a CSV"), t = readCsv(raw, optS(o as never, "delimiter") || "auto", true); if (!t.header.length) throw new Error("The CSV is empty."); return t; };
export const csvGroupBy = defineTool({
  id: "csv-group-by", name: "CSV Group By and Pivot", category: "data", alsoIn: ["business"],
  description: "Total, count or average a column by category, optionally spread across another column as a pivot table.",
  keywords: ["pivot table", "group by", "csv pivot", "sum by category", "summarize csv", "aggregate csv", "sales by region", "subtotals"],
  accepts: { text: true, mime: ["text/csv", "text/plain", "text/tab-separated-values"], min: 0, max: 1 }, processing: "local",
  options: [T("by", "Group by (column names, comma-separated)", "", "Region"), T("calc", "Calculate (column:function, comma-separated)", "", "Sales:sum, Sales:avg"), T("pivot", "Pivot: spread across this column (optional)", "", "Month"), SEL("delimiter", "Separator", "auto", [["auto", "Detect"], [",", "Comma"], [";", "Semicolon"], ["\t", "Tab"], ["|", "Pipe"]])],
  example: { text: "Region,Month,Sales\nNorth,Jan,100\nNorth,Feb,150\nSouth,Jan,80\nSouth,Feb,95\nNorth,Jan,20", options: { by: "Region", calc: "Sales:sum", pivot: "Month" } },
  async run(input, o): Promise<ToolOutput> {
    return guard(() => {
      const t = table(input, o), r = groupBy(t.header, t.rows, optS(o, "by").split(",").map((s) => s.trim()).filter(Boolean), parseAggs(optS(o, "calc")), optS(o, "pivot"));
      const csv = writeCsv(r.header, r.rows, ",");
      return { text: csv, files: [{ name: "summary.csv", mime: "text/csv", bytes: new TextEncoder().encode("\uFEFF" + csv) }], meta: { groups: r.groups, rows: t.rows.length, ...(r.skippedNonNumeric ? { "ignored non-numbers": r.skippedNonNumeric } : {}) } };
    });
  },
});

// ---------- Join (VLOOKUP) ----------
export const csvJoin = defineTool({
  id: "csv-join", name: "Join Two CSVs (VLOOKUP)", category: "data", alsoIn: ["business"],
  description: "Pull columns from a second CSV into the first by matching a key, like VLOOKUP, with a count of what matched and what did not.",
  keywords: ["vlookup", "join csv", "merge csv", "lookup", "match two spreadsheets", "csv merge by column", "inner join", "left join"],
  accepts: { mime: ["text/csv", "text/plain", "text/tab-separated-values"], min: 2, max: 2 }, processing: "local",
  options: [T("key", "Key column in the first file (name or number)", "", "Email"), T("lookupKey", "Key column in the second file (blank = same name)", ""), T("bring", "Columns to bring in from the second file (blank = all)", "", "Plan, Region"),
    SEL("kind", "Rows to keep", "left", [["left", "Every row of the first file (blanks where nothing matched)"], ["inner", "Only rows that matched"], ["unmatched", "Only rows that did NOT match"]]), BOOL("loose", "Ignore capitals and extra spaces when matching", true)],
  example: { file: ["csv", "csv"], options: { key: "1" } },
  async run(input, o): Promise<ToolOutput> {
    return guard(() => {
      const [a, b] = input.files ?? []; if (!a || !b) throw new ToolError("Add two CSV files: your table first, the lookup table second.");
      const rd = (f: FileInput) => readCsv(new TextDecoder().decode(f.bytes).replace(/^\uFEFF/, ""), "auto", true);
      const A = rd(a), B = rd(b), r = joinTables(A, B, optS(o, "key"), optS(o, "lookupKey"), optS(o, "kind") as JoinKind, optB(o, "loose"), optS(o, "bring").split(",").map((s) => s.trim()).filter(Boolean));
      const csv = writeCsv(r.header, r.rows, A.delim === "\t" ? "\t" : ",");
      const lines = [`${r.matched} of ${A.rows.length} rows matched, ${r.unmatched} did not.`, ...(r.added.length && optS(o, "kind") !== "unmatched" ? [`Added: ${r.added.join(", ")}.`] : []), ...(r.duplicateKeys ? [`The second file repeats ${r.duplicateKeys} key${r.duplicateKeys === 1 ? "" : "s"}; the first occurrence was used.`] : [])];
      return { text: lines.join("\n"), files: [{ name: `${stem(a.name)}-joined.csv`, mime: "text/csv", bytes: new TextEncoder().encode("\uFEFF" + csv) }], meta: { matched: r.matched, unmatched: r.unmatched, rows: r.rows.length } };
    });
  },
});

// ---------- HMAC ----------
export const hmacTool = defineTool({
  id: "hmac-generator", name: "HMAC Generator", category: "security", alsoIn: ["developer"],
  description: "Sign a message with a secret key (HMAC-SHA256 and friends) and check a signature, for webhooks and API requests. Runs in your browser.",
  keywords: ["hmac", "hmac sha256", "webhook signature", "verify signature", "api signing", "hmac online", "message authentication"],
  accepts: { text: true, min: 0, max: 0 }, processing: "local",
  options: [T("key", "Secret key", "", "whsec_..."), SEL("algo", "Algorithm", "SHA-256", [["SHA-256", "SHA-256 (most common)"], ["SHA-512", "SHA-512"], ["SHA-384", "SHA-384"], ["SHA-1", "SHA-1 (legacy)"]]), SEL("keyEnc", "The key is written as", "text", [["text", "Text"], ["hex", "Hex"], ["base64", "Base64"]]), SEL("out", "Show result as", "hex", [["hex", "Hex"], ["base64", "Base64"]]), T("expected", "Signature to check (optional)", "")],
  example: { text: "Hi There", options: { key: "0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b", keyEnc: "hex", algo: "SHA-256" } },
  async run(input, o): Promise<ToolOutput> {
    return guard(async () => {
      const msg = needText(input, "the message to sign"), keyStr = optS(o, "key");
      if (!keyStr) throw new ToolError("Enter the secret key.");
      const kb = keyBytes(keyStr, optS(o, "keyEnc") as "text"), algo = optS(o, "algo") || "SHA-256";
      const key = await crypto.subtle.importKey("raw", kb as BufferSource, { name: "HMAC", hash: algo }, false, ["sign"]);
      const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg))), hex = toHex(sig), b64 = toBase64(sig), want = optS(o, "expected").trim();
      let verdict = "";
      if (want) { const ok = sameBytes(want.toLowerCase().replace(/^sha\d+=/, ""), hex) || sameBytes(want.replace(/^sha\d+=/, ""), b64); verdict = ok ? "\n\nMatch: the signature is valid." : "\n\nNo match: the signature is NOT valid for this message and key. Check for a trailing newline or different encoding of the message."; }
      return { text: (optS(o, "out") === "base64" ? b64 : hex) + verdict, meta: { algorithm: `HMAC-${algo}`, bytes: sig.length, ...(want ? { check: verdict.includes("Match:") ? "valid" : "invalid" } : {}) } };
    });
  },
});

// ---------- Remove accents ----------
export const removeAccentsTool = defineTool({
  id: "remove-accents", name: "Remove Accents", category: "text", alsoIn: ["developer"],
  description: "Turn café into cafe and Zażółć into Zazolc. Only Latin letters change; Hindi, Arabic and other scripts are left alone.",
  keywords: ["remove accents", "remove diacritics", "strip accents", "normalize text", "ascii text", "accent remover", "latinize"],
  accepts: TEXTISH, processing: "local",
  options: [BOOL("specials", "Also change ß æ œ ø đ ł þ into letters", true)],
  example: { text: "Crème brûlée, Zażółć gęślą jaźń, Straße, Ærø, नमस्ते" },
  async run(input, o): Promise<ToolOutput> {
    const raw = inputText(input, "some text"), text = removeAccents(raw, optB(o, "specials")), changed = [...raw].filter((c, i) => c !== [...text][i]).length;
    return { text, meta: { characters: text.length, changed: raw === text ? 0 : changed || "some" } };
  },
});

// ---------- Colour harmony ----------
export const colourHarmony = defineTool({
  id: "colour-harmony", name: "Colour Harmony Finder", category: "design",
  description: "Give one colour and get its complementary, triadic, analogous and other matching colours, with CSS variables to paste.",
  keywords: ["color harmony", "colour harmony", "complementary color", "triadic colors", "color wheel", "matching colors", "analogous colors", "color scheme generator"],
  accepts: { text: true, min: 0, max: 0 }, processing: "local",
  options: [T("color", "Colour", "#2f54ff", "#2f54ff"), SEL("scheme", "Scheme", "all", [["all", "Show all"], ...Object.entries(HARMONIES).map(([k, v]) => [k, v.name] as [string, string])])],
  example: { options: { color: "#2f54ff", scheme: "all" } },
  async run(input, o): Promise<ToolOutput> {
    return guard(() => {
      const c = (input.text?.trim() || optS(o, "color")).trim(), [h, s, l] = hexToHsl(c), which = optS(o, "scheme"), kinds = which === "all" || !HARMONIES[which] ? Object.keys(HARMONIES) : [which];
      const lines = [`Starting colour ${c.startsWith("#") ? c : "#" + c}: hue ${Math.round(h)}°, saturation ${Math.round(s)}%, lightness ${Math.round(l)}%`, ""], css: string[] = [":root {"];
      for (const k of kinds) { const cols = harmony(c, k); lines.push(`${HARMONIES[k]!.name}: ${cols.join("  ")}`, `  ${HARMONIES[k]!.note}`, ""); cols.forEach((x, i) => css.push(`  --${k}-${i + 1}: ${x};`)); }
      css.push("}");
      return { text: [...lines, ...css].join("\n"), meta: { schemes: kinds.length } };
    });
  },
});

// ---------- Pad to square ----------
const IMG = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"];
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const padToSquare = defineTool({
  id: "pad-to-square", name: "Pad Image to Square", category: "images", alsoIn: ["social"],
  description: "Fit a whole picture inside a square without cropping, with white, black, transparent or matching-colour bars. For profile pictures and grid posts.",
  keywords: ["pad to square", "make image square", "add bars", "instagram square no crop", "fit image in square", "letterbox", "square canvas"],
  accepts: { mime: IMG, min: 1, max: 100 }, processing: "local", needsBrowser: true,
  options: [SEL("bg", "Bars are", "white", [["white", "White"], ["black", "Black"], ["transparent", "Transparent (PNG)"], ["average", "The picture's average colour"]]), N("margin", "Extra margin around the picture (%)", 0, 0, 40, 1), SEL("size", "Output size", "keep", [["keep", "Keep (the longer side)"], ["1080", "1080 px"], ["2048", "2048 px"]])],
  example: { file: "png" },
  async run(input, o, ctx): Promise<ToolOutput> {
    const fs = input.files ?? []; if (!fs.length) throw new ToolError("Add a picture first.");
    const files: OutputFile[] = [], errors: string[] = [], bg = optS(o, "bg");
    for (const [i, f] of fs.entries()) {
      throwIfAborted(ctx);
      try {
        const bmp = await decode(f);
        try {
          const sq = squareBox(bmp.width, bmp.height, optN(o, "margin")), out = optS(o, "size") === "keep" ? sq.side : Number(optS(o, "size")), k = out / sq.side, c = new OffscreenCanvas(out, out), g = c.getContext("2d", { willReadFrequently: true })!;
          g.imageSmoothingQuality = "high";
          let mime = bg === "transparent" ? "image/png" : f.type === "image/jpeg" ? "image/jpeg" : f.type === "image/webp" ? "image/webp" : "image/png";
          if (bg !== "transparent") {
            let fill = bg === "black" ? "#000000" : "#ffffff";
            if (bg === "average") { const t = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!; t.drawImage(bmp, 0, 0, 1, 1); const [r, gg, b] = t.getImageData(0, 0, 1, 1).data; fill = `rgb(${r},${gg},${b})`; }
            g.fillStyle = fill; g.fillRect(0, 0, out, out);
          }
          g.drawImage(bmp, Math.round(sq.x * k), Math.round(sq.y * k), Math.round(bmp.width * k), Math.round(bmp.height * k));
          files.push({ name: `${stem(f.name)}-square.${EXT[mime]}`, mime, bytes: await encode(c, mime, 0.92) });
        } finally { bmp.close(); }
      } catch (e) { if ((e as Error).name === "AbortError") throw e; errors.push(`${f.name}: ${(e as Error).message}`); }
      ctx.onProgress((i + 1) / fs.length, f.name);
    }
    if (!files.length) throw new ToolError(errors.join("\n") || "Nothing was produced.");
    return { files, text: errors.length ? `Some files were skipped:\n${errors.join("\n")}` : undefined, meta: { done: files.length } };
  },
});

// ---------- Carousel ----------
const SHAPES: Record<string, [number, number, string]> = { "4:5": [4, 5, "4:5 portrait (Instagram, the tallest feed shape)"], "1:1": [1, 1, "1:1 square"], "9:16": [9, 16, "9:16 (Stories and Reels)"] };
export const carouselSplitter = defineTool({
  id: "carousel-splitter", name: "Carousel Splitter", category: "social", alsoIn: ["images"],
  description: "Cut one wide picture into 2 to 10 slides that line up when swiped: the seamless Instagram and LinkedIn carousel.",
  keywords: ["carousel maker", "instagram carousel", "seamless carousel", "split image", "panorama split", "linkedin carousel", "swipe post", "split image into slides"],
  accepts: { mime: IMG, min: 1, max: 1 }, processing: "local", needsBrowser: true,
  options: [N("slides", "Number of slides", 3, 2, 10, 1), SEL("shape", "Slide shape", "4:5", Object.entries(SHAPES).map(([k, v]) => [k, v[2]] as [string, string])), SEL("width", "Slide width", "1080", [["1080", "1080 px (Instagram)"], ["1350", "1350 px"], ["keep", "As large as the picture allows"]]), SEL("format", "Format", "png", [["png", "PNG (sharpest)"], ["jpeg", "JPEG (smaller)"]]), BOOL("zip", "Also give one ZIP", true)],
  example: { file: "png", options: { slides: 3 } },
  async run(input, o, ctx): Promise<ToolOutput> {
    const f = input.files?.[0]; if (!f) throw new ToolError("Add one wide picture first.");
    const n = Math.round(optN(o, "slides")); if (!(n >= 2 && n <= 10)) throw new ToolError("Choose between 2 and 10 slides.");
    const [rw, rh] = SHAPES[optS(o, "shape")] ?? SHAPES["4:5"]!, mime = optS(o, "format") === "jpeg" ? "image/jpeg" : "image/png", bmp = await decode(f), files: OutputFile[] = [];
    try {
      const { slices, cropped } = carouselSlices(bmp.width, bmp.height, n, rw, rh), sw = slices[0]!.w, want = optS(o, "width") === "keep" ? sw : Number(optS(o, "width")), ow = Math.max(1, want), oh = Math.max(1, Math.round((ow * slices[0]!.h) / sw));
      for (const [i, s] of slices.entries()) {
        throwIfAborted(ctx);
        const c = new OffscreenCanvas(ow, oh), g = c.getContext("2d")!; g.imageSmoothingQuality = "high"; if (mime === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, ow, oh); }
        g.drawImage(bmp, s.x, s.y, s.w, s.h, 0, 0, ow, oh);
        files.push({ name: `${stem(f.name)}-slide-${i + 1}.${EXT[mime]}`, mime, bytes: await encode(c, mime, 0.92) }); ctx.onProgress((i + 1) / n, `Slide ${i + 1} of ${n}`);
      }
      const need = Math.ceil(want * n), notes = [`${n} slides of ${ow} × ${oh} px. Post them in order 1 to ${n}; swiping continues the picture.`, ...(cropped ? ["The picture was trimmed evenly at the edges to fit the slide shape."] : []), ...(bmp.width < need ? [`The picture is ${bmp.width} px wide and the slides need ${need} px, so they are enlarged and may look soft. Use a wider picture or the "as large as the picture allows" width.`] : [])];
      if (optB(o, "zip")) files.push({ name: `${stem(f.name)}-carousel.zip`, mime: "application/zip", bytes: zipSync(Object.fromEntries(files.map((x) => [x.name, x.bytes])), { level: 0 }) });
      return { text: notes.join("\n"), files, meta: { slides: n, size: `${ow} × ${oh}` } };
    } finally { bmp.close(); }
  },
});

// ---------- PDF redaction checker ----------
export const redactionChecker = defineTool({
  id: "pdf-redaction-checker", name: "PDF Redaction Checker", category: "pdf", alsoIn: ["security"],
  description: "Find text still hidden under black boxes. A box drawn over text only covers it; the words can be copied out. This lists what is still there.",
  keywords: ["check redaction", "hidden text under black box", "redaction failed", "pdf redaction check", "is my pdf really redacted", "recoverable text", "improper redaction"],
  accepts: { mime: ["application/pdf"], min: 1, max: 1 }, processing: "local", needsBrowser: true,
  options: [BOOL("show", "Show the hidden text found", true)],
  example: { file: "pdf" },
  async run(input, o, ctx): Promise<ToolOutput> {
    const f = input.files?.[0]; if (!f) throw new ToolError("Add a PDF first.");
    if (f.size > MAX_PDF_BYTES) throw new ToolError(`${f.name} is larger than 200 MB, which is more than this tool handles safely.`);
    if (typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't draw PDF pages here. Try a recent Chrome, Edge, Firefox or Safari.");
    const doc = await openPdf(f.bytes, f.name, true), found: { page: number; text: string }[] = []; let withText = 0;
    for (let p = 1; p <= doc.numPages; p++) {
      throwIfAborted(ctx);
      const page = await doc.getPage(p), items = ((await page.getTextContent()).items as { str?: string; transform: number[]; width: number; height: number }[]).filter((it) => it.str?.trim());
      if (items.length) {
        withText++;
        const vp = page.getViewport({ scale: 1.5 }), cv = new OffscreenCanvas(Math.ceil(vp.width), Math.ceil(vp.height)), g = cv.getContext("2d", { willReadFrequently: true })!;
        g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
        await page.render({ canvas: cv as never, canvasContext: g as never, viewport: vp }).promise;
        const img = g.getImageData(0, 0, cv.width, cv.height), hit: string[] = [];
        for (const it of items) {
          const [ta, tb, tc, td, te, tf] = vp.transform as number[], px = (x: number, y: number): [number, number] => [ta! * x + tc! * y + te!, tb! * x + td! * y + tf!], h = it.height || Math.abs(it.transform[3]!), [x1, y1] = px(it.transform[4]!, it.transform[5]!), [x2, y2] = px(it.transform[4]! + it.width, it.transform[5]! + h);
          if (coveredByDark(img.data, cv.width, cv.height, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) })) hit.push(it.str!.trim());
        }
        if (hit.length) found.push({ page: p, text: hit.join(" ") });
      }
      ctx.onProgress(p / doc.numPages, `Page ${p} of ${doc.numPages}`);
    }
    const total = found.length;
    const text = !withText ? "This PDF has no text layer (it is probably a scan), so no hidden text can be copied out of it. A black box on a scan is part of the picture."
      : !total ? `No hidden text found on ${doc.numPages} page${doc.numPages === 1 ? "" : "s"}. No text is sitting under a solid black box.\n\nThis checks for text under dark boxes. It does not check for sensitive text elsewhere: use Privacy Risk Scanner for that.`
      : [`NOT SAFELY REDACTED. Hidden text found on ${total} page${total === 1 ? "" : "s"}: it is under black boxes but still in the file, so anyone can select and copy it.`, "", ...(optB(o, "show") ? found.map((x) => `Page ${x.page}: ${x.text.length > 300 ? x.text.slice(0, 300) + "…" : x.text}`) : found.map((x) => `Page ${x.page}`)), "", "Fix it with Redact PDF or Auto-Redact PII, which remove the text for real, then check again."].join("\n");
    return { text, meta: { pages: doc.numPages, "pages with hidden text": total, verdict: total ? "not safe" : "clear" } };
  },
});

export const tranche5Tools: ToolDefinition[] = [xmlToJsonTool, jsonToXmlTool, csvGroupBy, csvJoin, hmacTool, removeAccentsTool, colourHarmony, padToSquare, carouselSplitter, redactionChecker];
void DELIM_NAMES;
