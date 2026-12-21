import { ToolError, throwIfAborted, type FileInput, type OptionField, type ToolDefinition, type ToolOutput } from "@flick/core";
import { defineTool, formatBytes, optB, optN, optS } from "../util";
import { decode, encode } from "../image";
import { inputText, readCsv, writeCsv } from "./data-lib";
import { BIO_THEMES, CELL_RATIOS, autoCols, buildBioPage, collageLayout, colIdx, compareTables, coverRect, parseBioLinks, readability, transpose, unpivot } from "./tranche7-lib";

const SEL = (key: string, label: string, def: string, opts: [string, string][]): OptionField => ({ kind: "select", key, label, default: def, options: opts.map(([value, label]) => ({ value, label })) });
const N = (key: string, label: string, def: number, min?: number, max?: number, step?: number): OptionField => ({ kind: "number", key, label, default: def, min, max, step });
const T = (key: string, label: string, def = "", placeholder?: string): OptionField => ({ kind: "text", key, label, default: def, placeholder });
const TA = (key: string, label: string, def = "", placeholder?: string): OptionField => ({ kind: "textarea", key, label, default: def, placeholder });
const BOOL = (key: string, label: string, def: boolean): OptionField => ({ kind: "boolean", key, label, default: def });
const guard = async <R,>(fn: () => Promise<R> | R): Promise<R> => { try { return await fn(); } catch (e) { if (e instanceof ToolError || (e as Error).name === "AbortError") throw e; throw new ToolError((e as Error).message); } };
const stem = (n: string) => n.replace(/\.[^.]+$/, "");
const DELIM = SEL("delimiter", "Separator", "auto", [["auto", "Detect"], [",", "Comma"], [";", "Semicolon"], ["\t", "Tab"], ["|", "Pipe"]]);
const CSVISH = { text: true, mime: ["text/csv", "text/plain", "text/tab-separated-values"], min: 0, max: 1 };
const bom = (s: string) => new TextEncoder().encode("\uFEFF" + s);
const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const table = (input: Parameters<typeof inputText>[0], o: Parameters<typeof optS>[0]) => { const t = readCsv(inputText(input, "a CSV"), optS(o, "delimiter") || "auto", true); if (!t.header.length) throw new Error("The CSV is empty."); return t; };

// ---------- CSV compare ----------
export const csvCompare = defineTool({
  id: "csv-compare", name: "Compare Two CSVs", category: "data", alsoIn: ["business"],
  description: "Which rows were added, removed or changed between an old and a new spreadsheet, matched by an ID column, not by position.",
  keywords: ["compare csv", "csv diff", "compare spreadsheets", "what changed between two files", "find changed rows", "excel compare", "reconcile", "csv difference"],
  accepts: { mime: ["text/csv", "text/plain", "text/tab-separated-values"], min: 2, max: 2 }, processing: "local",
  options: [T("key", "Column that identifies a row (comma-separate several)", "", "ID or email"), BOOL("loose", "Ignore capitals and extra spaces", true)],
  example: { file: ["csv", "csv"], options: { key: "1" } },
  async run(input, o): Promise<ToolOutput> {
    return guard(() => {
      const [a, b] = input.files ?? []; if (!a || !b) throw new ToolError("Add two CSV files: the old one first, the new one second.");
      const rd = (f: FileInput) => readCsv(new TextDecoder().decode(f.bytes).replace(/^\uFEFF/, ""), "auto", true), A = rd(a), B = rd(b);
      const r = compareTables(A, B, list(optS(o, "key")), optB(o, "loose"));
      const lines = [`${r.added} added, ${r.removed} removed, ${r.changed} changed, ${r.same} unchanged.`, ...(r.onlyInOld.length ? [`Columns only in the old file (not compared): ${r.onlyInOld.join(", ")}.`] : []), ...(r.onlyInNew.length ? [`Columns only in the new file: ${r.onlyInNew.join(", ")}.`] : []), ...(r.dupKeys ? [`${r.dupKeys} repeated key${r.dupKeys === 1 ? "" : "s"} were skipped (the first row of each was used). Pick a more unique key column if that is wrong.`] : []), ...(r.rows.length ? ["", ...r.rows.slice(0, 8).map((x) => `${x[0]!.padEnd(8)} ${x.slice(2, 4).join("  ")}${x[1] ? `   (${x[1]})` : ""}`), ...(r.rows.length > 8 ? [`… and ${r.rows.length - 8} more in the file.`] : [])] : ["", "The two files hold the same data."])];
      return { text: lines.join("\n"), files: r.rows.length ? [{ name: `${stem(b.name)}-changes.csv`, mime: "text/csv", bytes: bom(writeCsv(r.header, r.rows)) }] : undefined, meta: { added: r.added, removed: r.removed, changed: r.changed, unchanged: r.same } };
    });
  },
});

// ---------- transpose ----------
export const csvTranspose = defineTool({
  id: "csv-transpose", name: "Transpose CSV (Rows to Columns)", category: "data",
  description: "Flip a table on its side: rows become columns and columns become rows.",
  keywords: ["transpose csv", "rows to columns", "columns to rows", "flip table", "swap rows and columns", "turn table sideways", "excel transpose"],
  accepts: CSVISH, processing: "local",
  options: [DELIM],
  example: { text: "Name,Jan,Feb,Mar\nNorth,10,20,30\nSouth,5,6,7" },
  async run(input, o): Promise<ToolOutput> {
    return guard(() => {
      const t = readCsv(inputText(input, "a CSV"), optS(o, "delimiter") || "auto", false), flipped = transpose(t.rows), csv = writeCsv(flipped[0] ?? [], flipped.slice(1), t.delim === "\t" ? "\t" : ",");
      return { text: csv, files: [{ name: "transposed.csv", mime: "text/csv", bytes: bom(csv) }], meta: { rows: flipped.length, columns: flipped[0]?.length ?? 0 } };
    });
  },
});

// ---------- unpivot ----------
export const csvUnpivot = defineTool({
  id: "csv-unpivot", name: "Unpivot CSV (Wide to Long)", category: "data", alsoIn: ["business"],
  description: "Turn a wide table (one column per month) into a long one (one row per month), ready for pivot tables and charts.",
  keywords: ["unpivot", "wide to long", "melt csv", "normalize spreadsheet", "columns to rows", "reshape data", "pivot table source", "power query unpivot"],
  accepts: CSVISH, processing: "local",
  options: [T("keep", "Columns to keep as they are (comma-separated)", "", "Name"), T("values", "Columns to turn into rows (blank = all the others)", "", "Jan, Feb, Mar"), T("nameCol", "Name of the new label column", "Month"), T("valueCol", "Name of the new value column", "Amount"), BOOL("skipEmpty", "Skip empty cells", true), DELIM],
  example: { text: "Name,Jan,Feb,Mar\nNorth,10,20,30\nSouth,5,,7", options: { keep: "Name", values: "", nameCol: "Month", valueCol: "Amount", skipEmpty: true } },
  async run(input, o): Promise<ToolOutput> {
    return guard(() => {
      const t = table(input, o), r = unpivot(t, list(optS(o, "keep")), list(optS(o, "values")), optS(o, "nameCol"), optS(o, "valueCol"), optB(o, "skipEmpty")), csv = writeCsv(r.header, r.rows);
      return { text: csv, files: [{ name: "long.csv", mime: "text/csv", bytes: bom(csv) }], meta: { rows: r.cells, from: `${t.rows.length} rows` } };
    });
  },
});

// ---------- readability ----------
const f1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
export const readabilityTool = defineTool({
  id: "readability-score", name: "Readability Score", category: "text",
  description: "How hard is this to read? Flesch reading ease and five grade-level scores, plus the sentences that run too long.",
  keywords: ["readability", "flesch reading ease", "flesch kincaid", "reading level", "grade level", "gunning fog", "smog", "plain english checker", "how readable is my writing"],
  accepts: { text: true, mime: ["text/plain"], min: 0, max: 1 }, processing: "local", options: [],
  example: { text: "The cat sat on the mat. It was a warm and sunny day, so the cat did not want to move. Soon a small bird landed near the mat and began to sing a short song. The cat watched the bird for a while, then yawned and went back to sleep. Nothing else happened that afternoon, and the cat was very happy about it." },
  async run(input): Promise<ToolOutput> {
    return guard(() => {
      const r = readability(inputText(input, "some English text"));
      const text = [`${r.label}`, "", `Flesch reading ease   ${f1(r.flesch)}  (higher is easier; 60 to 70 is plain English)`, `Flesch-Kincaid grade  ${f1(r.fk)}`, `Gunning fog           ${f1(r.fog)}`, `SMOG                  ${f1(r.smog)}${r.sentences < 30 ? "  (made for 30+ sentences)" : ""}`, `Automated readability ${f1(r.ari)}`, `Coleman-Liau          ${f1(r.cli)}`, "", `Average grade level: ${f1(r.grade)} (the school year a reader needs, US scale)`, "", `${r.words} words, ${r.sentences} sentences, ${f1(r.words / r.sentences)} words per sentence, about ${r.minutes < 1 ? "under a minute" : `${Math.round(r.minutes)} min`} to read.`, `${r.complex} long words (3+ syllables, ${Math.round((r.complex / r.words) * 100)}%).`, ...(r.long.length ? ["", "Sentences over 25 words (consider splitting):", ...r.long.map((s) => `- ${s}`)] : []), "", "These formulas are for English and count syllables by rule, so treat them as a guide, not a verdict."].join("\n");
      return { text, meta: { "reading ease": f1(r.flesch), grade: f1(r.grade), words: r.words } };
    });
  },
});

// ---------- collage ----------
const IMG = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"];
export const collageMaker = defineTool({
  id: "photo-collage-maker", name: "Photo Collage Maker", category: "images", alsoIn: ["social"],
  description: "Arrange 2 to 25 pictures in a clean grid with gaps, rounded corners and a background, as one PNG or JPEG.",
  keywords: ["photo collage", "collage maker", "photo grid", "combine photos", "picture grid", "instagram grid", "merge images side by side", "photo layout"],
  accepts: { mime: IMG, min: 2, max: 25 }, processing: "local", needsBrowser: true,
  options: [SEL("columns", "Columns", "auto", [["auto", "Choose for me"], ...[1, 2, 3, 4, 5, 6].map((n) => [String(n), String(n)] as [string, string])]), SEL("shape", "Picture shape", "square", [["square", "Square"], ["4:3", "4:3 landscape"], ["3:2", "3:2 landscape"], ["16:9", "16:9 wide"], ["3:4", "3:4 portrait"], ["9:16", "9:16 tall"]]), N("gap", "Gap between pictures (px)", 16, 0, 200, 2), N("margin", "Margin around the edge (px)", 16, 0, 300, 2), N("radius", "Rounded corners (px)", 12, 0, 200, 2),
    SEL("bg", "Background", "white", [["white", "White"], ["black", "Black"], ["#f3ead9", "Warm paper"], ["transparent", "Transparent (PNG)"]]), SEL("width", "Collage width", "2000", [["1080", "1080 px"], ["2000", "2000 px"], ["3000", "3000 px"]]), SEL("format", "Format", "png", [["png", "PNG"], ["jpeg", "JPEG (smaller)"]])],
  example: { file: ["png", "png", "png", "png"] },
  async run(input, o, ctx): Promise<ToolOutput> {
    const fs = input.files ?? []; if (fs.length < 2) throw new ToolError("Add at least two pictures.");
    return guard(async () => {
      const cols = optS(o, "columns") === "auto" ? autoCols(fs.length) : Number(optS(o, "columns")), width = Number(optS(o, "width")) || 2000, bgv = optS(o, "bg"), transparent = bgv === "transparent", mime = optS(o, "format") === "jpeg" && !transparent ? "image/jpeg" : "image/png";
      const lay = collageLayout(fs.length, cols, CELL_RATIOS[optS(o, "shape")] ?? 1, optN(o, "gap"), optN(o, "margin"), width);
      if (lay.width * lay.height > 100_000_000) throw new ToolError("That collage would be larger than 100 megapixels. Use fewer pictures or a smaller width.");
      const c = new OffscreenCanvas(lay.width, lay.height), g = c.getContext("2d")!; g.imageSmoothingQuality = "high";
      if (!transparent) { g.fillStyle = bgv; g.fillRect(0, 0, lay.width, lay.height); }
      const rad = Math.min(optN(o, "radius"), ...lay.cells.map((x) => Math.min(x.w, x.h) / 2)), skipped: string[] = [];
      for (const [i, f] of fs.entries()) {
        throwIfAborted(ctx);
        const cell = lay.cells[i]!;
        try {
          const bmp = await decode(f);
          try {
            const s = coverRect(bmp.width, bmp.height, cell.w, cell.h);
            g.save(); g.beginPath();
            if (rad > 0) { const { x, y, w, h } = cell; g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + h, rad); g.arcTo(x + w, y + h, x, y + h, rad); g.arcTo(x, y + h, x, y, rad); g.arcTo(x, y, x + w, y, rad); g.closePath(); } else g.rect(cell.x, cell.y, cell.w, cell.h);
            g.clip(); g.drawImage(bmp, s.x, s.y, s.w, s.h, cell.x, cell.y, cell.w, cell.h); g.restore();
          } finally { bmp.close(); }
        } catch (e) { if ((e as Error).name === "AbortError") throw e; skipped.push(`${f.name}: ${(e as Error).message}`); }
        ctx.onProgress((i + 1) / fs.length, f.name);
      }
      const bytes = await encode(c, mime, 0.92);
      return { text: [`${fs.length - skipped.length} pictures in a ${cols}-column grid, ${lay.width} × ${lay.height} px (${formatBytes(bytes.length)}).`, "Pictures fill their cell and are trimmed at the edges, so nothing is stretched. The order is the order you added them.", ...(skipped.length ? ["", "Skipped:", ...skipped] : [])].join("\n"), files: [{ name: `collage.${mime === "image/png" ? "png" : "jpg"}`, mime, bytes }], meta: { pictures: fs.length - skipped.length, size: `${lay.width} × ${lay.height}` } };
    });
  },
});

// ---------- link in bio ----------
export const linkInBio = defineTool({
  id: "link-in-bio-page-generator", name: "Link-in-Bio Page Generator", category: "social", alsoIn: ["developer"],
  description: "Make your own link page as one small HTML file, with no tracking and no script. Host it anywhere, free.",
  keywords: ["link in bio", "linktree alternative", "link page", "bio link generator", "instagram link page", "link in bio free", "one page links"],
  accepts: { mime: ["image/png", "image/jpeg", "image/webp"], min: 0, max: 1 }, processing: "local",
  options: [T("name", "Name or brand", "Asha Verma"), TA("bio", "Short bio", "Product designer. Notes on craft and the tools I use."), TA("links", "Links, one per line: Label | address", "My portfolio | ashaverma.example\nNewsletter | https://news.example/asha\nBook a call | https://cal.example/asha\nEmail me | mailto:asha@example.com"),
    SEL("theme", "Look", "light", Object.keys(BIO_THEMES).map((k) => [k, k[0]!.toUpperCase() + k.slice(1)] as [string, string])), T("accent", "Accent colour", "#2f54ff"), SEL("style", "Button style", "filled", [["filled", "Filled"], ["outline", "Outline"], ["soft", "Soft"]])],
  example: { options: { name: "Asha Verma", bio: "Product designer.", links: "My portfolio | ashaverma.example\nEmail me | mailto:asha@example.com", theme: "dark", accent: "#2f54ff", style: "filled" } },
  async run(input, o): Promise<ToolOutput> {
    return guard(async () => {
      let avatar: string | undefined; const pic = input.files?.[0];
      if (pic) {
        if (typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't resize the picture here. Try a recent Chrome, Edge, Firefox or Safari, or leave the picture out.");
        const bmp = await decode(pic);
        try {
          const side = Math.min(bmp.width, bmp.height), c = new OffscreenCanvas(192, 192), g = c.getContext("2d")!; g.imageSmoothingQuality = "high"; g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 192, 192);
          const bytes = await encode(c, "image/jpeg", 0.85); let bin = ""; for (const b of bytes) bin += String.fromCharCode(b); avatar = `data:image/jpeg;base64,${btoa(bin)}`;
        } finally { bmp.close(); }
      }
      const links = parseBioLinks(optS(o, "links")), html = buildBioPage({ name: optS(o, "name"), bio: optS(o, "bio"), links, theme: optS(o, "theme"), accent: optS(o, "accent").trim() || "#2f54ff", style: optS(o, "style") as "filled", avatar });
      const bytes = new TextEncoder().encode(html);
      return { text: [`A ${formatBytes(bytes.length)} page with ${links.length} link${links.length === 1 ? "" : "s"}. It is one file, with no script and nothing that tracks visitors.`, "Upload index.html to any static host (GitHub Pages, Netlify, Cloudflare Pages) and put that address in your bio.", ...(pic ? [] : ["No picture added: it shows your initials instead."])].join("\n"), files: [{ name: "index.html", mime: "text/html", bytes }], meta: { links: links.length, size: formatBytes(bytes.length) } };
    });
  },
});

void colIdx;
export const tranche7Tools: ToolDefinition[] = [csvCompare, csvTranspose, csvUnpivot, readabilityTool, collageMaker, linkInBio];
