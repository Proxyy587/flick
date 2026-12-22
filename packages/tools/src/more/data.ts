import YAML from "yaml";
import { ToolError, type Accepts, type Category, type OptionField, type Options, type ToolDefinition, type ToolInput, type ToolOutput } from "@flick/core";
import { defineTool, formatBytes, getText, optB, optN, optS } from "../util";
import { csvCell, parseCsv } from "../developer";
import {
  buildSql, cellString, columnType, DELIM_NAMES, describeNumbers, diffJson, dedupeRows, dropEmptyColumns, findCol, fmt, flattenJson,
  histogramBins, inputText, isNum, isObj, jsonColumns, jsonErrorAt, jsonErrorMessage, jsonKind, jsonRows, lineCol, mergeColumns,
  parseFilter, parseJson, parseNumbers, parseRenames, percentile, readCsv, schemaOf, shapeOf, sortKeysDeep, sortRows, splitColumn,
  sqlColumnType, tsFromShape, trimTable, uniqueColumnNames, unflattenJson, viewJson, writeCsv, detectDelimiter,
  bigDigits, field, maxOf, minOf, parseJsonExact, toJson,
  type Dialect, type SqlCol, type Table,
} from "./data-lib";
import { jsonPathQuery } from "./data-jsonpath";
import { barChartSvg, histogramSvg, lineChartSvg, pieChartSvg, scatterChartSvg } from "./data-charts";
import { DATASETS, fieldSqlType, generateRows, parseMockSchema } from "./data-mock";

// ---------- shared plumbing ----------
type Spec = Omit<ToolDefinition, "category" | "processing" | "run"> & { category?: Category; run: (input: ToolInput, o: Options) => ToolOutput };
const T = (s: Spec): ToolDefinition => defineTool({ category: "data", processing: "local", ...s, run: async (i, o) => s.run(i, o) });

const CSV_ACC: Accepts = { text: true, mime: ["text/csv", "text/tab-separated-values", "text/plain"], min: 1, max: 1 };
const JSON_ACC: Accepts = { text: true, mime: ["application/json", "text/plain"], min: 1, max: 1 };
const DELIMS = [{ value: ",", label: "Comma" }, { value: ";", label: "Semicolon" }, { value: "\t", label: "Tab" }, { value: "|", label: "Pipe" }];
const delimIn = (): OptionField => ({ kind: "select", key: "delimiter", label: "Delimiter in your data", default: "auto", options: [{ value: "auto", label: "Detect automatically" }, ...DELIMS] });
const delimOut = (def = ","): OptionField => ({ kind: "select", key: "outDelimiter", label: "Delimiter to write", default: def, options: DELIMS });
const colField = (key: string, label: string, def: string): OptionField => ({ kind: "text", key, label, default: def, placeholder: "column name or number" });
const indentField: OptionField = { kind: "select", key: "indent", label: "Indentation", default: "2", options: [{ value: "2", label: "2 spaces" }, { value: "4", label: "4 spaces" }, { value: "tab", label: "Tab" }] };
const indentOf = (o: Options) => (optS(o, "indent") === "tab" ? "\t" : Number(optS(o, "indent")) || 2);

const csvTable = (input: ToolInput, o: Options): Table => readCsv(inputText(input, "some CSV"), optS(o, "delimiter") || "auto");
const csvOut = (t: Table, d = t.delim) => writeCsv(t.header, t.rows, d);
const jsonIn = (input: ToolInput) => parseJson(inputText(input, "some JSON"));
/** For tools that write the data back out: long numbers keep every digit. */
const exactIn = (input: ToolInput) => parseJsonExact(inputText(input, "some JSON"));
const plural = (n: number, w: string, many = `${w}s`) => `${n} ${n === 1 ? w : many}`;
const delimName = (d: string) => DELIM_NAMES[d] ?? JSON.stringify(d);
const bytes = (s: string) => new TextEncoder().encode(s).length;
const file = (name: string, mime: string, text: string) => ({ name, mime, bytes: new TextEncoder().encode(text) });

function textTable(rows: string[][]): string {
  const w = rows[0]!.map((_, i) => maxOf(rows.map((r) => (r[i] ?? "").length), 0));
  return rows.map((r) => r.map((c, i) => (i === r.length - 1 ? c : c.padEnd(w[i]!))).join("  ").trimEnd()).join("\n");
}
const bar = (n: number, max: number, width = 20) => "█".repeat(max ? Math.max(n > 0 ? 1 : 0, Math.round((n / max) * width)) : 0);

// ---------- CSV analysis ----------
export function analyzeCsv(t: Table): string {
  const out: string[] = [`${plural(t.rows.length, "row")}, ${plural(t.header.length, "column")} (delimiter: ${delimName(t.delim)})`, ""];
  t.header.forEach((h, ci) => {
    const vals = t.rows.map((r) => r[ci] ?? ""), filled = vals.filter((v) => v.trim() !== "");
    const type = columnType(vals), uniq = new Set(filled).size;
    out.push(`${ci + 1}. ${h}  [${type}]`);
    out.push(`   filled ${filled.length}, empty ${vals.length - filled.length}, unique ${uniq}`);
    if (type === "integer" || type === "number") {
      const nums = filled.map(Number), s = describeNumbers(nums);
      out.push(`   min ${fmt(s.min)}, max ${fmt(s.max)}, mean ${fmt(s.mean)}, median ${fmt(s.median)}${nums.length > 1 ? `, stdev ${fmt(s.stdevSample)}` : ""}`);
      out.push(`   quartiles ${fmt(s.q1)} / ${fmt(s.median)} / ${fmt(s.q3)}`);
      out.push(`   outliers: ${s.outliers.length ? `${s.outliers.length} (${s.outliers.slice(0, 5).map(fmt).join(", ")}${s.outliers.length > 5 ? ", …" : ""})` : "none"}`);
      const h5 = histogramBins(nums, Math.min(5, Math.max(1, uniq))), mx = maxOf(h5.counts), step = (h5.hi - h5.lo) / h5.counts.length;
      h5.counts.forEach((c, i) => out.push(`   ${fmt(h5.lo + i * step).padStart(10)} ${bar(c, mx)} ${c}`));
    } else if (filled.length) {
      const lens = filled.map((v) => v.length), counts = new Map<string, number>();
      for (const v of filled) counts.set(v, (counts.get(v) ?? 0) + 1);
      const top = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);
      out.push(`   length ${minOf(lens)} to ${maxOf(lens)}`);
      out.push(`   most common: ${top.map(([v, c]) => `${JSON.stringify(v.length > 30 ? v.slice(0, 30) + "…" : v)} x${c}`).join(", ")}`);
    }
    out.push("");
  });
  return out.join("\n").trimEnd();
}

export function missingReport(t: Table, extra: boolean): { text: string; total: number; rowsWithMissing: number } {
  const tokens = new Set(["na", "n/a", "null", "nan", "none", "-", "?", "#n/a"]);
  const missing = (v: string) => v.trim() === "" || (extra && tokens.has(v.trim().toLowerCase()));
  const rowsWithMissing = t.rows.filter((r) => r.some(missing)).length;
  const lines = t.header.map((h, i) => {
    const n = t.rows.filter((r) => missing(r[i] ?? "")).length;
    return [h, String(n), t.rows.length ? `${((n / t.rows.length) * 100).toFixed(1)}%` : "0%", bar(n, t.rows.length, 20)];
  });
  const total = lines.reduce((a, l) => a + Number(l[1]), 0);
  const text = [
    `${plural(t.rows.length, "row")}, ${plural(t.header.length, "column")}. ${plural(total, "missing value")} in total; ${plural(rowsWithMissing, "row")} ha${rowsWithMissing === 1 ? "s" : "ve"} at least one.`,
    "", textTable([["Column", "Missing", "Share", ""], ...lines]),
  ].join("\n");
  return { text, total, rowsWithMissing };
}

// ---------- CSV Studio ----------
export function cleanCsv(t0: Table, o: { trim: boolean; dropEmptyRows: boolean; dedupe: boolean; sort: string; desc: boolean; filter: string }) {
  let t = o.trim ? trimTable(t0) : t0;
  const inRows = t.rows.length;
  let emptyRows = 0, removed = 0;
  if (o.dropEmptyRows) { const n = t.rows.length; t = { ...t, rows: t.rows.filter((r) => r.some((c) => c.trim() !== "")) }; emptyRows = n - t.rows.length; }
  if (o.dedupe) { const d = dedupeRows(t.rows); t = { ...t, rows: d.rows }; removed = d.removed; }
  let filtered = 0;
  if (o.filter.trim()) { const p = parseFilter(o.filter, t.header), n = t.rows.length; t = { ...t, rows: t.rows.filter(p) }; filtered = n - t.rows.length; }
  if (o.sort.trim()) t = { ...t, rows: sortRows(t.rows, findCol(t.header, o.sort), o.desc) };
  return { table: t, inRows, emptyRows, removed, filtered };
}

const csvStudio = T({
  id: "csv-studio", name: "CSV Studio", description: "Profile, clean, sort, filter and export a CSV file in one pass.",
  keywords: ["csv", "clean", "profile", "dedupe", "sort", "filter", "spreadsheet"], accepts: CSV_ACC,
  options: [
    { kind: "boolean", key: "trim", label: "Trim spaces around values", default: true },
    { kind: "boolean", key: "dropEmptyRows", label: "Remove empty rows", default: false },
    { kind: "boolean", key: "dedupe", label: "Remove duplicate rows", default: false },
    colField("sort", "Sort by column (leave blank for none)", ""),
    { kind: "boolean", key: "desc", label: "Sort high to low", default: false },
    { kind: "textarea", key: "filter", label: "Keep only rows where (one condition per line)", default: "", placeholder: "age > 30\ncity contains lis" },
    delimIn(),
  ],
  run(input, o) {
    const t = csvTable(input, o);
    const r = cleanCsv(t, { trim: optB(o, "trim"), dropEmptyRows: optB(o, "dropEmptyRows"), dedupe: optB(o, "dedupe"), sort: optS(o, "sort"), desc: optB(o, "desc"), filter: optS(o, "filter") });
    const csv = csvOut(r.table, t.delim);
    const types = r.table.header.map((h, i) => `${h}: ${columnType(r.table.rows.map((x) => x[i] ?? ""))}`).join(", ");
    const summary = [
      `Read ${plural(r.inRows, "row")} and ${plural(t.header.length, "column")} (delimiter: ${delimName(t.delim)}).`,
      `Removed: ${r.emptyRows} empty, ${r.removed} duplicate, ${r.filtered} filtered out. ${plural(r.table.rows.length, "row")} left.`,
      `Column types: ${types}`, "", "Preview:", ...csv.split("\n").slice(0, 11),
    ].join("\n");
    return { text: summary, files: [file("cleaned.csv", "text/csv", csv + "\n")], meta: { rowsIn: r.inRows, rowsOut: r.table.rows.length, columns: t.header.length } };
  },
});

const csvAnalyzer = T({
  id: "csv-analyzer", name: "CSV Analyzer", description: "Column types, statistics, common values and outliers for a CSV.",
  keywords: ["csv", "analyze", "profile", "statistics", "outliers", "distribution", "column types"], accepts: CSV_ACC,
  options: [delimIn()],
  run(input, o) { const t = csvTable(input, o); return { text: analyzeCsv(t), meta: { rows: t.rows.length, columns: t.header.length } }; },
});

const csvCleaner = T({
  id: "csv-cleaner", name: "CSV Cleaner", description: "Trim, remove duplicates, rename, split and drop empty columns.",
  keywords: ["csv", "clean", "trim", "dedupe", "rename columns", "split column", "empty columns"], accepts: CSV_ACC,
  options: [
    { kind: "boolean", key: "trim", label: "Trim spaces around values", default: true },
    { kind: "boolean", key: "dedupe", label: "Remove duplicate rows", default: true },
    { kind: "boolean", key: "dropEmptyRows", label: "Remove empty rows", default: true },
    { kind: "boolean", key: "dropEmptyCols", label: "Remove columns with no data", default: true },
    { kind: "textarea", key: "rename", label: "Rename columns (old=new, one per line)", default: "", placeholder: "fname=First name" },
    colField("splitCol", "Split this column (leave blank for none)", ""),
    { kind: "text", key: "splitBy", label: "Split on", default: " " },
    delimIn(),
  ],
  run(input, o) {
    let t = csvTable(input, o);
    const notes: string[] = [];
    if (optB(o, "trim")) t = trimTable(t);
    if (optB(o, "dropEmptyRows")) { const n = t.rows.length; t = { ...t, rows: t.rows.filter((r) => r.some((c) => c.trim() !== "")) }; if (n !== t.rows.length) notes.push(`removed ${plural(n - t.rows.length, "empty row")}`); }
    if (optB(o, "dedupe")) { const d = dedupeRows(t.rows); t = { ...t, rows: d.rows }; if (d.removed) notes.push(`removed ${plural(d.removed, "duplicate row")}`); }
    if (optB(o, "dropEmptyCols")) { const d = dropEmptyColumns(t); t = d.table; if (d.dropped.length) notes.push(`dropped empty ${d.dropped.length === 1 ? "column" : "columns"} ${d.dropped.join(", ")}`); }
    if (optS(o, "splitCol").trim()) { t = splitColumn(t, findCol(t.header, optS(o, "splitCol")), sepText(optS(o, "splitBy")), 0, false); notes.push(`split "${optS(o, "splitCol")}"`); }
    if (optS(o, "rename").trim()) { t = { ...t, header: parseRenames(optS(o, "rename"), t.header) }; notes.push("renamed columns"); }
    return { text: csvOut(t), meta: { rows: t.rows.length, columns: t.header.length, changes: notes.join("; ") || "none" } };
  },
});

// ---------- charts ----------
/** Spreadsheet formatting such as $1,234.50 or 45% read as a plain number. */
const plainNumber = (raw: string) => {
  const s = raw.trim().replace(/^(-?)[$€£¥₹]/, "$1").replace(/%$/, "");
  return /^-?\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/.test(s) ? s.replace(/,/g, "") : s;
};
export function numericColumn(t: Table, ci: number, what: string): number[] {
  return t.rows.map((r, i) => {
    const raw = (r[ci] ?? "").trim(), v = plainNumber(raw);
    if (!isNum(v)) throw new ToolError(`${what} "${t.header[ci]}" has "${raw}" in row ${i + 1}, which is not a number.`);
    return Number(v);
  });
}
const csvCharts = T({
  id: "csv-charts", name: "CSV Charts", description: "Turn CSV columns into a bar, line, histogram, scatter or pie chart (SVG).",
  keywords: ["chart", "graph", "svg", "bar chart", "pie chart", "histogram", "scatter", "line chart", "csv"], accepts: CSV_ACC,
  options: [
    delimIn(),
    { kind: "select", key: "type", label: "Chart type", default: "bar", options: [{ value: "bar", label: "Bar" }, { value: "line", label: "Line" }, { value: "histogram", label: "Histogram" }, { value: "scatter", label: "Scatter" }, { value: "pie", label: "Pie" }] },
    colField("x", "Label column (X axis); blank = first column", ""),
    colField("y", "Value column (Y axis); blank = second column", ""),
    { kind: "text", key: "title", label: "Chart title", default: "" },
    { kind: "number", key: "bins", label: "Histogram bins", default: 10, min: 1, max: 100 },
  ],
  run(input, o) {
    const t = csvTable(input, o), kind = optS(o, "type");
    if (!t.rows.length) throw new ToolError("The CSV has a header but no data rows.");
    const numeric = t.header.map((_, i) => { const k = columnType(t.rows.map((r) => plainNumber(r[i] ?? ""))); return k === "integer" || k === "number"; });
    const first = kind === "histogram" ? numeric.indexOf(true) : 0;
    const xi = optS(o, "x").trim() ? findCol(t.header, optS(o, "x")) : Math.max(0, first);
    // Blank Y means the first numeric column that is not X, so "name,city,age" charts age.
    const auto = numeric.findIndex((n, i) => n && i !== xi);
    const yi = optS(o, "y").trim() ? findCol(t.header, optS(o, "y")) : auto >= 0 ? auto : t.header.length > 1 ? (xi === 0 ? 1 : 0) : 0;
    if (kind !== "histogram" && t.header.length < 2 && !optS(o, "y").trim()) throw new ToolError("This chart needs two columns: one for labels and one for numbers.");
    const MAXN = 200;
    const used = kind === "histogram" ? [xi] : kind === "scatter" ? [xi, yi] : [yi];
    const full = t.rows.filter((r) => used.every((i) => (r[i] ?? "").trim() !== ""));
    if (!full.length) throw new ToolError(`There are no values to chart in "${t.header[used[used.length - 1]!]}".`);
    const skipped = t.rows.length - full.length;
    const rows = kind === "histogram" || kind === "scatter" ? full : full.slice(0, MAXN);
    const tt = { ...t, rows };
    const labels = rows.map((r) => r[xi] ?? "");
    let svg: string, title = optS(o, "title").trim();
    const xn = t.header[xi]!, yn = t.header[yi]!;
    switch (kind) {
      case "bar": title ||= `${yn} by ${xn}`; svg = barChartSvg(labels, numericColumn(tt, yi, "Column"), title, xn, yn); break;
      case "line": title ||= `${yn} by ${xn}`; svg = lineChartSvg(labels, numericColumn(tt, yi, "Column"), title, xn, yn); break;
      case "pie": title ||= `${yn} by ${xn}`; svg = pieChartSvg(labels, numericColumn(tt, yi, "Column"), title); break;
      case "histogram": title ||= `Distribution of ${xn}`; svg = histogramSvg(numericColumn(tt, xi, "Column"), optN(o, "bins") || 10, title, xn); break;
      case "scatter": title ||= `${yn} vs ${xn}`; svg = scatterChartSvg(numericColumn(tt, xi, "Column"), numericColumn(tt, yi, "Column"), title, xn, yn); break;
      default: throw new ToolError("Pick a chart type.");
    }
    const note = ((kind === "bar" || kind === "line" || kind === "pie") && full.length > MAXN ? ` Only the first ${MAXN} of ${full.length} rows were drawn.` : "") + (skipped ? ` Skipped ${plural(skipped, "row")} with no value.` : "");
    return { text: `Drew a ${kind} chart titled "${title}" from ${plural(rows.length, "row")}.${note}\n\n${svg}`, files: [file("chart.svg", "image/svg+xml", svg)], meta: { rows: rows.length } };
  },
});

// ---------- small CSV tools ----------
const duplicateRowFinder = T({
  id: "duplicate-row-finder", name: "Duplicate Row Finder", description: "Count exact duplicate rows in a CSV and optionally remove them.",
  keywords: ["duplicate", "dedupe", "csv", "repeated rows", "unique rows"], accepts: CSV_ACC,
  options: [
    delimIn(),
    { kind: "select", key: "action", label: "What to do", default: "report", options: [{ value: "report", label: "Show which rows repeat" }, { value: "remove", label: "Remove duplicates and output the CSV" }] },
    { kind: "boolean", key: "ignoreCase", label: "Treat upper and lower case as the same", default: false },
  ],
  run(input, o) {
    const t = csvTable(input, o), d = dedupeRows(t.rows, optB(o, "ignoreCase"));
    const meta = { rows: t.rows.length, duplicates: d.removed, unique: d.rows.length };
    if (optS(o, "action") === "remove") return { text: csvOut({ ...t, rows: d.rows }), meta };
    if (!d.removed) return { text: `No duplicate rows. All ${plural(t.rows.length, "row")} are unique.`, meta };
    const lines = d.groups.map((g) => `x${g.count}  ${g.row.map((c) => csvCell(c, ",")).join(", ")}`);
    return { text: `${plural(d.removed, "extra copy", "extra copies")} found across ${plural(d.groups.length, "repeated row")} (of ${t.rows.length}).\n\n${lines.join("\n")}`, meta };
  },
});

const missingValueAnalyzer = T({
  id: "missing-value-analyzer", name: "Missing Value Analyzer", description: "Count empty cells in every column of a CSV.",
  keywords: ["missing", "empty cells", "null", "blank", "csv", "data quality"], accepts: CSV_ACC,
  options: [delimIn(), { kind: "boolean", key: "tokens", label: "Also count NA, N/A, null, NaN and - as missing", default: true }],
  run(input, o) { const r = missingReport(csvTable(input, o), optB(o, "tokens")); return { text: r.text, meta: { missing: r.total, rowsWithMissing: r.rowsWithMissing } }; },
});

/** A separator typed as \t means a tab, \n a line break. */
const sepText = (s: string) => s.replace(/\\t/g, "\t").replace(/\\n/g, "\n");
const columnSplitter = T({
  id: "column-splitter", name: "Column Splitter", description: "Split one CSV column into several by a delimiter.",
  keywords: ["split column", "csv", "separate", "full name", "delimiter", "text to columns"], accepts: CSV_ACC,
  options: [
    delimIn(), colField("column", "Column to split", "1"),
    { kind: "text", key: "by", label: "Split wherever this appears", default: " " },
    { kind: "number", key: "maxParts", label: "Maximum parts (0 = no limit)", default: 0, min: 0, max: 100 },
    { kind: "boolean", key: "keep", label: "Keep the original column", default: false },
  ],
  run(input, o) {
    const t = csvTable(input, o), r = splitColumn(t, findCol(t.header, optS(o, "column")), sepText(optS(o, "by")), optN(o, "maxParts"), optB(o, "keep"));
    return { text: csvOut(r), meta: { rows: r.rows.length, columns: r.header.length } };
  },
});

const columnMerger = T({
  id: "column-merger", name: "Column Merger", description: "Join two or more CSV columns into one with a separator.",
  keywords: ["merge columns", "join columns", "concatenate", "csv", "combine"], accepts: CSV_ACC,
  options: [
    delimIn(), { kind: "text", key: "columns", label: "Columns to join, in order (names or numbers, comma separated)", default: "1,2" },
    { kind: "text", key: "sep", label: "Put this between values", default: " " },
    { kind: "text", key: "name", label: "Name of the new column", default: "merged" },
    { kind: "boolean", key: "keep", label: "Keep the original columns", default: false },
  ],
  run(input, o) {
    const t = csvTable(input, o);
    const cols = optS(o, "columns").split(",").filter((c) => c.trim()).map((c) => findCol(t.header, c));
    const r = mergeColumns(t, cols, sepText(optS(o, "sep")), optS(o, "name").trim() || "merged", optB(o, "keep"));
    return { text: csvOut(r), meta: { rows: r.rows.length, columns: r.header.length } };
  },
});

const sortFilterData = T({
  id: "sort-filter-data", name: "Sort & Filter Data", description: "Sort a CSV by a column and keep only rows that match conditions.",
  keywords: ["sort", "filter", "csv", "rows", "where", "order by", "spreadsheet"], accepts: CSV_ACC,
  options: [
    delimIn(), colField("sort", "Sort by column (blank = keep order)", ""),
    { kind: "boolean", key: "desc", label: "Sort high to low", default: false },
    { kind: "textarea", key: "filter", label: "Keep only rows where (one condition per line)", default: "", placeholder: "price >= 10\nname contains lamp\nemail notempty" },
    { kind: "number", key: "limit", label: "Keep at most this many rows (0 = all)", default: 0, min: 0 },
  ],
  run(input, o) {
    const t = csvTable(input, o);
    let rows = t.rows;
    if (optS(o, "filter").trim()) rows = rows.filter(parseFilter(optS(o, "filter"), t.header));
    if (optS(o, "sort").trim()) rows = sortRows(rows, findCol(t.header, optS(o, "sort")), optB(o, "desc"));
    if (optN(o, "limit") > 0) rows = rows.slice(0, optN(o, "limit"));
    return { text: csvOut({ ...t, rows }), meta: { rowsIn: t.rows.length, rowsOut: rows.length } };
  },
});

// ---------- conversion between delimiters ----------
// Converting must not edit the data: no padding short rows, no inventing header names.
function rawRows(text: string, delim: string): string[][] {
  const rows = parseCsv(text, delim);
  if (!rows.length) throw new ToolError("No rows found.");
  return rows;
}
const convert = (input: ToolInput, from: string, to: string) => {
  const text = inputText(input, "some data"), delim = from === "auto" || !from ? detectDelimiter(text) : from;
  const rows = rawRows(text, delim);
  return { text: rows.map((r) => r.map((c) => csvCell(c, to)).join(to)).join("\n"), delim, rows: rows.length, columns: maxOf(rows.map((r) => r.length)) };
};
const tsvToCsv = T({
  id: "tsv-to-csv", name: "TSV to CSV", description: "Convert tab-separated values to comma-separated, quoting where needed.",
  keywords: ["tsv", "tab separated", "csv", "convert", "spreadsheet"], accepts: CSV_ACC, options: [],
  run(input) { const r = convert(input, "\t", ","); return { text: r.text, meta: { rows: r.rows, columns: r.columns } }; },
});
const csvToTsv = T({
  id: "csv-to-tsv", name: "CSV to TSV", description: "Convert comma-separated values to tab-separated.",
  keywords: ["csv", "tsv", "tab separated", "convert", "spreadsheet"], accepts: CSV_ACC,
  options: [delimIn()],
  run(input, o) { const r = convert(input, optS(o, "delimiter"), "\t"); return { text: r.text, meta: { rows: r.rows, columns: r.columns } }; },
});
const csvDelimiterConverter = T({
  id: "csv-delimiter-converter", name: "CSV Delimiter Converter", description: "Change a CSV between comma, semicolon, tab or pipe separators.",
  keywords: ["delimiter", "separator", "semicolon", "csv", "tab", "pipe", "convert"], accepts: CSV_ACC,
  options: [delimIn(), delimOut(";")],
  run(input, o) {
    const r = convert(input, optS(o, "delimiter") || "auto", optS(o, "outDelimiter"));
    return { text: r.text, meta: { from: delimName(r.delim), to: delimName(optS(o, "outDelimiter")), rows: r.rows } };
  },
});

const csvValidator = T({
  id: "csv-validator", name: "CSV Validator", description: "Check a CSV for ragged rows, duplicate headers and parse errors.",
  keywords: ["csv", "validate", "check", "ragged", "duplicate headers", "malformed", "lint"], accepts: CSV_ACC,
  options: [delimIn()],
  run(input, o) {
    const text = inputText(input, "some CSV"), d = optS(o, "delimiter") && optS(o, "delimiter") !== "auto" ? optS(o, "delimiter") : detectDelimiter(text);
    let rows: string[][];
    try { rows = parseCsv(text, d); } catch (e) {
      if (e instanceof ToolError) return { text: `Not valid: ${e.message}`, meta: { valid: "no", issues: 1 } };
      throw e;
    }
    const issues: string[] = [];
    if (!rows.length) return { text: "Not valid: no rows found.", meta: { valid: "no", issues: 1 } };
    const head = rows[0]!;
    head.forEach((h, i) => { if (!h.trim()) issues.push(`Header: column ${i + 1} has no name.`); });
    const seen = new Map<string, number>();
    head.forEach((h, i) => {
      const k = h.trim().toLowerCase();
      if (!k) return;
      if (seen.has(k)) issues.push(`Header: "${h}" appears in columns ${seen.get(k)! + 1} and ${i + 1}.`); else seen.set(k, i);
    });
    const ragged = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.length !== head.length);
    for (const { r, i } of ragged.slice(0, 20)) issues.push(`Record ${i + 1}: has ${plural(r.length, "value")}, expected ${head.length}.`);
    if (ragged.length > 20) issues.push(`…and ${ragged.length - 20} more rows with the wrong number of values.`);
    const meta = { valid: issues.length ? "no" : "yes", issues: issues.length, rows: rows.length - 1, columns: head.length };
    if (!issues.length) return { text: `Valid CSV: ${plural(rows.length - 1, "data row")}, ${plural(head.length, "column")}, ${delimName(d)}-separated.`, meta };
    return { text: `Found ${plural(issues.length, "problem")} (record 1 is the header):\n\n${issues.join("\n")}`, meta };
  },
});

const csvFormatter = T({
  id: "csv-formatter", name: "CSV Formatter", description: "Tidy a CSV: consistent quoting, trimmed values and line endings.",
  keywords: ["csv", "format", "normalize", "quotes", "line endings", "crlf", "tidy"], accepts: CSV_ACC,
  options: [
    delimIn(),
    { kind: "boolean", key: "trim", label: "Trim spaces around values", default: true },
    { kind: "select", key: "quote", label: "Quoting", default: "needed", options: [{ value: "needed", label: "Only where needed" }, { value: "all", label: "Quote every value" }] },
    { kind: "select", key: "eol", label: "Line endings", default: "lf", options: [{ value: "lf", label: "LF (Mac, Linux)" }, { value: "crlf", label: "CRLF (Windows)" }] },
  ],
  run(input, o) {
    const text = inputText(input, "some CSV"), from = optS(o, "delimiter") || "auto", delim = from === "auto" ? detectDelimiter(text) : from;
    let rows = rawRows(text, delim);
    if (optB(o, "trim")) rows = rows.map((r) => r.map((c) => c.trim()));
    // Short rows are padded so every line has the same number of values.
    const width = maxOf(rows.map((r) => r.length));
    const [head, ...rest] = rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? "")) as [string[], ...string[][]];
    return { text: writeCsv(head, rest, delim, optS(o, "eol") === "crlf" ? "\r\n" : "\n", optS(o, "quote") === "all"), meta: { rows: rows.length, columns: width } };
  },
});

// ---------- statistics ----------
const NUMS: Pick<ToolDefinition, "accepts"> = { accepts: { text: true, mime: ["text/plain", "text/csv"], min: 1, max: 1 } };
const numsIn = (input: ToolInput) => parseNumbers(inputText(input, "some numbers"));

export function statsReport(nums: number[]): string {
  const s = describeNumbers(nums);
  return [
    `Count: ${s.n}`, `Sum: ${fmt(s.sum)}`, `Min: ${fmt(s.min)}`, `Max: ${fmt(s.max)}`, `Range: ${fmt(s.max - s.min)}`,
    `Mean: ${fmt(s.mean)}`, `Median: ${fmt(s.median)}`, `Mode: ${s.mode.length ? s.mode.map(fmt).join(", ") + ` (x${s.modeCount})` : "none (no value repeats)"}`,
    `Std deviation (sample): ${s.n > 1 ? fmt(s.stdevSample) : "needs at least 2 numbers"}`, `Std deviation (population): ${fmt(s.stdevPop)}`,
    `Variance (sample): ${s.n > 1 ? fmt(s.varianceSample) : "needs at least 2 numbers"}`, `Variance (population): ${fmt(s.variancePop)}`,
    `Q1: ${fmt(s.q1)}`, `Q3: ${fmt(s.q3)}`, `IQR: ${fmt(s.iqr)}`,
    `P10: ${fmt(percentile(s.sorted, 10))}`, `P90: ${fmt(percentile(s.sorted, 90))}`, `P95: ${fmt(percentile(s.sorted, 95))}`,
    `Outliers (beyond 1.5 x IQR, below ${fmt(s.lowFence)} or above ${fmt(s.highFence)}): ${s.outliers.length ? s.outliers.slice(0, 50).map(fmt).join(", ") + (s.outliers.length > 50 ? `, and ${s.outliers.length - 50} more` : "") : "none"}`,
  ].join("\n");
}
const statisticsCalculator = T({
  id: "statistics-calculator", name: "Statistics Calculator", alsoIn: ["utilities", "text"],
  description: "Mean, median, mode, standard deviation, percentiles and outliers for a list of numbers.",
  keywords: ["statistics", "mean", "median", "mode", "average", "stdev", "outliers", "percentile"], ...NUMS, options: [],
  run(input) { const n = numsIn(input); return { text: statsReport(n), meta: { count: n.length, mean: fmt(describeNumbers(n).mean) } }; },
});
const stdDevCalculator = T({
  id: "standard-deviation-calculator", name: "Standard Deviation Calculator", alsoIn: ["utilities"],
  description: "Sample and population standard deviation and variance of a list of numbers.",
  keywords: ["standard deviation", "variance", "sample", "population", "stdev", "spread"], ...NUMS, options: [],
  run(input) {
    const n = numsIn(input), s = describeNumbers(n);
    const sem = n.length > 1 ? s.stdevSample / Math.sqrt(n.length) : NaN;
    return {
      text: [`Count: ${s.n}`, `Mean: ${fmt(s.mean)}`, `Sample standard deviation (n-1): ${n.length > 1 ? fmt(s.stdevSample) : "needs at least 2 numbers"}`, `Population standard deviation (n): ${fmt(s.stdevPop)}`,
        `Sample variance: ${n.length > 1 ? fmt(s.varianceSample) : "needs at least 2 numbers"}`, `Population variance: ${fmt(s.variancePop)}`,
        `Standard error of the mean: ${n.length > 1 ? fmt(sem) : "needs at least 2 numbers"}`, s.mean !== 0 && n.length > 1 ? `Coefficient of variation: ${fmt((s.stdevSample / Math.abs(s.mean)) * 100)}%` : ""].filter(Boolean).join("\n"),
      meta: { count: s.n, sample: fmt(s.stdevSample), population: fmt(s.stdevPop) },
    };
  },
});
export function parsePercentList(spec: string): number[] {
  const ps = spec.split(/[\s,;]+/).filter(Boolean).map((x) => {
    const v = Number(x.replace(/^p/i, ""));
    if (!Number.isFinite(v) || v < 0 || v > 100) throw new ToolError(`"${x}" is not a percentile between 0 and 100.`);
    return v;
  });
  if (!ps.length) throw new ToolError("List at least one percentile, like 25, 50, 75.");
  return ps;
}
const percentileCalculator = T({
  id: "percentile-calculator", name: "Percentile Calculator", alsoIn: ["utilities"],
  description: "Quartiles, IQR and any percentiles (P10 to P99) of a list of numbers.",
  keywords: ["percentile", "quartile", "iqr", "median", "p90", "p95", "p99"], ...NUMS,
  options: [{ kind: "text", key: "percentiles", label: "Percentiles to find (comma separated)", default: "10, 25, 50, 75, 90, 95, 99" }],
  run(input, o) {
    const n = numsIn(input), s = describeNumbers(n), ps = parsePercentList(optS(o, "percentiles"));
    const lines = [`Count: ${n.length}`, `Min: ${fmt(s.min)}`, `Q1 (25th): ${fmt(s.q1)}`, `Median (50th): ${fmt(s.median)}`, `Q3 (75th): ${fmt(s.q3)}`, `Max: ${fmt(s.max)}`, `IQR (Q3 - Q1): ${fmt(s.iqr)}`, "", ...ps.map((p) => `P${fmt(p)}: ${fmt(percentile(s.sorted, p))}`), "", "Method: linear interpolation between closest ranks (same as Excel PERCENTILE.INC)."];
    return { text: lines.join("\n"), meta: { count: n.length, iqr: fmt(s.iqr) } };
  },
});

// ---------- JSON ----------
const jsonValidator = T({
  id: "json-validator", name: "JSON Validator", alsoIn: ["developer"], description: "Check JSON and report the exact line and column of any syntax error.",
  keywords: ["json", "validate", "syntax", "error", "lint", "line number", "check"], accepts: JSON_ACC, options: [],
  run(input): ToolOutput {
    const s = inputText(input, "some JSON"), e = jsonErrorAt(s);
    if (e) { const p = lineCol(s, e.pos); return { text: `Invalid JSON.\n${jsonErrorMessage(s, e)}`, meta: { valid: "no", line: p.line, column: p.col } }; }
    const v = JSON.parse(s);
    const what = Array.isArray(v) ? plural(v.length, "item") : isObj(v) ? plural(Object.keys(v).length, "key") : "";
    return { text: `Valid JSON. The top level is ${jsonKind(v) === "object" ? "an object" : jsonKind(v) === "array" ? "an array" : `a ${jsonKind(v)}`}${what ? ` with ${what}` : ""}.`, meta: { valid: "yes", size: formatBytes(bytes(s)) } };
  },
});

export function summariseJson(v: unknown) {
  const c = { object: 0, array: 0, string: 0, number: 0, boolean: 0, null: 0 } as Record<string, number>;
  let maxDepth = 0, keys = 0;
  const walk = (x: unknown, d: number) => {
    maxDepth = Math.max(maxDepth, d); c[jsonKind(x)]!++;
    if (Array.isArray(x)) x.forEach((y) => walk(y, d + 1));
    else if (isObj(x)) for (const [, y] of Object.entries(x)) { keys++; walk(y, d + 1); }
  };
  walk(v, 0);
  return { counts: c, maxDepth, keys };
}
const jsonStudio = T({
  id: "json-studio", name: "JSON Studio", alsoIn: ["developer"], description: "Validate JSON, then format it, summarise its structure or convert it to CSV or YAML.",
  keywords: ["json", "format", "validate", "summary", "structure", "convert", "yaml", "csv"], accepts: JSON_ACC,
  options: [
    { kind: "select", key: "mode", label: "What to do", default: "format", options: [{ value: "format", label: "Format (pretty print)" }, { value: "summary", label: "Summarise the structure" }, { value: "csv", label: "Convert to CSV" }, { value: "yaml", label: "Convert to YAML" }] },
    indentField,
  ],
  run(input, o): ToolOutput {
    const mode = optS(o, "mode"), v = mode === "summary" ? jsonIn(input) : exactIn(input), size = bytes(inputText(input));
    if (mode === "yaml") {
      const exact = (_k: unknown, x: unknown) => { const d = bigDigits(x); return d === null ? x : /^-?\d+$/.test(d) ? BigInt(d) : d; };
      return { text: YAML.stringify(v, exact, { indent: Number(optS(o, "indent")) || 2 }), meta: { valid: "yes" } };
    }
    if (mode === "csv") {
      const rows = jsonRows(v), cols = jsonColumns(rows);
      return { text: rowsToCsv(rows, cols), meta: { rows: rows.length, columns: cols.length } };
    }
    if (mode === "summary") {
      const s = summariseJson(v), c = s.counts;
      const parts = Object.entries(c).filter(([, n]) => n).map(([k, n]) => `${n} ${k}${n === 1 || k === "null" ? "" : "s"}`);
      return { text: [`Valid JSON, ${formatBytes(size)}.`, `Contains ${parts.join(", ")}.`, `${plural(s.keys, "key")} in total, nesting ${s.maxDepth} level${s.maxDepth === 1 ? "" : "s"} deep.`, "", ...viewJson(v, 3)].join("\n"), meta: { valid: "yes", depth: s.maxDepth, keys: s.keys } };
    }
    return { text: toJson(v, indentOf(o)), meta: { valid: "yes", size: formatBytes(size) } };
  },
});

const jsonViewer = T({
  id: "json-viewer", name: "JSON Viewer", alsoIn: ["developer"], description: "Show JSON as an indented tree, easy to scan.",
  keywords: ["json", "tree", "viewer", "explore", "structure", "outline"], accepts: JSON_ACC,
  options: [{ kind: "number", key: "depth", label: "Levels to show (0 = all)", default: 0, min: 0, max: 50 }, { kind: "number", key: "maxStr", label: "Shorten long text after this many characters", default: 60, min: 10, max: 1000 }],
  run(input, o) { const lines = viewJson(exactIn(input), optN(o, "depth"), optN(o, "maxStr") || 60); return { text: lines.join("\n"), meta: { lines: lines.length } }; },
});

const jsonSchemaGenerator = T({
  id: "json-schema-generator", name: "JSON Schema Generator", alsoIn: ["developer"], description: "Infer a JSON Schema from a sample JSON document.",
  keywords: ["json schema", "infer", "generate", "validation", "sample", "draft-07"], accepts: JSON_ACC,
  options: [{ kind: "boolean", key: "meta", label: "Include the $schema line", default: true }, indentField],
  run(input, o) {
    const sch = schemaOf(shapeOf(jsonIn(input)));
    const out = optB(o, "meta") ? { $schema: "http://json-schema.org/draft-07/schema#", ...sch } : sch;
    return { text: JSON.stringify(out, null, indentOf(o)) };
  },
});

export function splitTwoJson(input: ToolInput): [string, string] {
  if ((input.files?.length ?? 0) >= 2) {
    const d = new TextDecoder();
    return [d.decode(input.files![0]!.bytes).replace(/^﻿/, ""), d.decode(input.files![1]!.bytes).replace(/^﻿/, "")];
  }
  const text = getText(input);
  const m = /^---[ \t]*$/m.exec(text);
  if (!m) throw new ToolError('Paste two JSON documents separated by a line containing only ---, or add two files.');
  return [text.slice(0, m.index), text.slice(m.index + m[0].length)];
}
const jsonDiff = T({
  id: "json-diff", name: "JSON Diff", alsoIn: ["developer"], description: "Compare two JSON documents and list what was added, removed or changed.",
  keywords: ["json", "diff", "compare", "difference", "changes", "key order"],
  accepts: { text: true, mime: ["application/json", "text/plain"], min: 1, max: 2 }, options: [],
  run(input) {
    const [a, b] = splitTwoJson(input);
    if (!a.trim() || !b.trim()) throw new ToolError("Both JSON documents need content.");
    const wrap = (s: string, which: string) => { try { return parseJsonExact(s); } catch (e) { throw new ToolError(`The ${which} document: ${(e as Error).message}`); } };
    const d = diffJson(wrap(a, "first"), wrap(b, "second")), show = (v: unknown) => toJson(v);
    const counts = { added: d.filter((x) => x.kind === "added").length, removed: d.filter((x) => x.kind === "removed").length, changed: d.filter((x) => x.kind === "changed").length };
    if (!d.length) return { text: "No differences. The two documents hold the same data (key order is ignored).", meta: { ...counts } };
    const lines = d.map((x) => (x.kind === "added" ? `+ ${x.path}: ${show(x.b)}` : x.kind === "removed" ? `- ${x.path}: ${show(x.a)}` : `~ ${x.path}: ${show(x.a)} -> ${show(x.b)}`));
    return { text: `${counts.added} added, ${counts.removed} removed, ${counts.changed} changed\n\n${lines.join("\n")}`, meta: { ...counts } };
  },
});

const jsonMinifier = T({
  id: "json-minifier", name: "JSON Minifier", alsoIn: ["developer"], description: "Strip whitespace from JSON and show how many bytes were saved.",
  keywords: ["json", "minify", "compress", "compact", "whitespace", "size"], accepts: JSON_ACC, options: [],
  run(input) {
    const src = inputText(input, "some JSON"), out = toJson(parseJsonExact(src)), a = bytes(src), b = bytes(out);
    return { text: out, meta: { before: formatBytes(a), after: formatBytes(b), saved: a ? `${(((a - b) / a) * 100).toFixed(1)}%` : "0%" } };
  },
});
const jsonSortKeys = T({
  id: "json-sort-keys", name: "JSON Sort Keys", alsoIn: ["developer"], description: "Sort the keys of a JSON object alphabetically, at every level or just the top.",
  keywords: ["json", "sort", "keys", "alphabetical", "order", "normalize"], accepts: JSON_ACC,
  options: [
    { kind: "boolean", key: "deep", label: "Sort nested objects too", default: true },
    { kind: "boolean", key: "desc", label: "Z to A instead of A to Z", default: false }, indentField,
  ],
  run(input, o) { return { text: toJson(sortKeysDeep(exactIn(input), optB(o, "deep"), optB(o, "desc")), indentOf(o)) }; },
});
const jsonFlatten = T({
  id: "json-flatten", name: "JSON Flatten", alsoIn: ["developer"], description: "Turn nested JSON into one flat object with dot-path keys.",
  keywords: ["json", "flatten", "dot notation", "paths", "nested", "keys"], accepts: JSON_ACC,
  options: [
    { kind: "text", key: "delim", label: "Join keys with", default: "." },
    { kind: "select", key: "arrays", label: "Array positions look like", default: "dot", options: [{ value: "dot", label: "a.0.b" }, { value: "bracket", label: "a[0].b" }] }, indentField,
  ],
  run(input, o) {
    const flat = flattenJson(exactIn(input), optS(o, "delim") || ".", optS(o, "arrays") === "bracket");
    return { text: toJson(flat, indentOf(o)), meta: { keys: Object.keys(flat).length } };
  },
});
const jsonUnflatten = T({
  id: "json-unflatten", name: "JSON Unflatten", alsoIn: ["developer"], description: "Rebuild nested JSON from an object with dot-path keys.",
  keywords: ["json", "unflatten", "dot notation", "nested", "expand", "paths"], accepts: JSON_ACC,
  options: [{ kind: "text", key: "delim", label: "Keys are joined with", default: "." }, indentField],
  run(input, o) {
    const v = exactIn(input);
    if (!isObj(v)) throw new ToolError("Unflatten needs a flat JSON object like {\"a.b\": 1}.");
    return { text: toJson(unflattenJson(v, optS(o, "delim") || "."), indentOf(o)) };
  },
});
const jsonEscape = T({
  id: "json-escape", name: "JSON Escape", alsoIn: ["developer"], description: "Escape any text so it can sit inside a JSON string.",
  keywords: ["json", "escape", "string", "quotes", "newline", "backslash", "stringify"], accepts: { text: true, mime: ["text/plain"], min: 1, max: 1 },
  options: [{ kind: "boolean", key: "quotes", label: "Wrap the result in double quotes", default: true }, { kind: "boolean", key: "ascii", label: "Escape non-English letters as \\uXXXX", default: false }],
  run(input, o) {
    const src = input.text || (input.files?.[0] ? new TextDecoder().decode(input.files[0].bytes) : "");
    if (!src) throw new ToolError("Add some text first.");
    getText({ text: src });
    let s = JSON.stringify(src);
    if (optB(o, "ascii")) s = s.replace(/[\u007f-￿]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
    return { text: optB(o, "quotes") ? s : s.slice(1, -1) };
  },
});
export function unescapeJsonString(src: string): string {
  let s = src.trim();
  // Without surrounding quotes, leading and trailing spaces are part of the text.
  if (!(s.length >= 2 && s.startsWith('"') && s.endsWith('"'))) s = `"${src.replace(/[\r\n]+$/, "")}"`;
  s = s.replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t");
  try { return JSON.parse(s) as string; } catch { throw new ToolError('That is not a valid JSON string. Check for a lone backslash or an unescaped " inside the text.'); }
}
const jsonUnescape = T({
  id: "json-unescape", name: "JSON Unescape", alsoIn: ["developer"], description: "Turn an escaped JSON string back into plain text.",
  keywords: ["json", "unescape", "string", "decode", "backslash", "newline"], accepts: { text: true, mime: ["text/plain"], min: 1, max: 1 }, options: [],
  run(input) { return { text: unescapeJsonString(inputText(input, "an escaped string")) }; },
});

const jsonPathTester = T({
  id: "jsonpath-tester", name: "JSONPath Tester", alsoIn: ["developer"], description: "Run a JSONPath query against JSON: filters, slices and recursive search.",
  keywords: ["jsonpath", "query", "json", "filter", "select", "$..", "xpath for json"], accepts: JSON_ACC,
  options: [
    { kind: "text", key: "path", label: "JSONPath", default: "$.*", placeholder: "$.store.book[?(@.price<10)].title" },
    { kind: "select", key: "show", label: "Show", default: "both", options: [{ value: "both", label: "Paths and values" }, { value: "values", label: "Values as a JSON array" }] },
  ],
  run(input, o) {
    const m = jsonPathQuery(exactIn(input), optS(o, "path"));
    if (optS(o, "show") === "values") return { text: toJson(m.map((x) => x.value), 2), meta: { matches: m.length } };
    return { text: m.length ? `${plural(m.length, "match", "matches")}\n\n${m.map((x) => `${x.path} = ${toJson(x.value)}`).join("\n")}` : "No matches.", meta: { matches: m.length } };
  },
});

const jsonToTypescript = T({
  id: "json-to-typescript", name: "JSON to TypeScript", alsoIn: ["developer"], description: "Generate TypeScript interfaces from a sample JSON document.",
  keywords: ["json", "typescript", "interface", "types", "generate", "ts"], accepts: JSON_ACC,
  options: [{ kind: "text", key: "root", label: "Name of the main type", default: "Root" }],
  run(input, o) { return { text: tsFromShape(shapeOf(jsonIn(input)), optS(o, "root").trim() || "Root") }; },
});

// ---------- SQL ----------
const dialectField: OptionField = { kind: "select", key: "dialect", label: "Database", default: "postgres", options: [{ value: "postgres", label: "PostgreSQL" }, { value: "mysql", label: "MySQL" }, { value: "sqlite", label: "SQLite" }, { value: "ansi", label: "Standard SQL" }] };
const sqlOpts = (table: string): OptionField[] => [
  { kind: "text", key: "table", label: "Table name", default: table }, dialectField,
  { kind: "boolean", key: "create", label: "Include CREATE TABLE", default: true },
  { kind: "number", key: "batch", label: "Rows per INSERT statement", default: 100, min: 1, max: 5000 },
  { kind: "boolean", key: "emptyNull", label: "Write empty text as NULL", default: true },
];
const sqlSettings = (o: Options) => ({ dialect: optS(o, "dialect") as Dialect, create: optB(o, "create"), batch: optN(o, "batch") || 100, emptyNull: optB(o, "emptyNull") });
const csvToSqlInsert = T({
  id: "csv-to-sql-insert", name: "CSV to SQL INSERT", alsoIn: ["developer"], description: "Generate CREATE TABLE and INSERT statements from a CSV.",
  keywords: ["csv", "sql", "insert", "create table", "import", "mysql", "postgres", "sqlite"], accepts: CSV_ACC,
  options: [delimIn(), ...sqlOpts("my_table")],
  run(input, o) {
    const t = csvTable(input, o), names = uniqueColumnNames(t.header);
    if (!t.rows.length) throw new ToolError("The CSV has a header but no data rows.");
    const cols: SqlCol[] = names.map((name, i) => ({ name, type: sqlColumnType(t.rows.map((r) => r[i] ?? "")) }));
    return { text: buildSql(optS(o, "table"), cols, t.rows, sqlSettings(o)), meta: { rows: t.rows.length, columns: cols.length } };
  },
});
export function jsonSqlTable(rows: Record<string, unknown>[]): { cols: SqlCol[]; cells: (string | null)[][] } {
  const keys = jsonColumns(rows), names = uniqueColumnNames(keys);
  const cells = rows.map((r) => keys.map((k) => { const v = field(r, k); return v === undefined || v === null ? null : cellString(v); }));
  const cols = keys.map((key, i): SqlCol => {
    const vals = rows.map((r) => field(r, key)).filter((v) => v !== undefined && v !== null);
    const int = (v: unknown) => Number.isSafeInteger(v) || /^-?\d+$/.test(bigDigits(v) ?? "");
    let type: SqlCol["type"] = "text";
    if (vals.length && vals.every((v) => typeof v === "boolean")) type = "boolean";
    else if (vals.length && vals.every((v) => typeof v === "number" || bigDigits(v) !== null)) {
      // Long whole numbers (IDs) stay exact: BIGINT if they fit, otherwise text.
      type = vals.every(int) ? sqlColumnType(vals.map(cellString)) : "number";
    }
    return { name: names[i]!, type };
  });
  return { cols, cells };
}
const jsonToSqlInsert = T({
  id: "json-to-sql-insert", name: "JSON to SQL INSERT", alsoIn: ["developer"], description: "Generate CREATE TABLE and INSERT statements from a JSON array of objects.",
  keywords: ["json", "sql", "insert", "create table", "import", "mysql", "postgres", "sqlite"], accepts: JSON_ACC,
  options: sqlOpts("my_table"),
  run(input, o) {
    const rows = jsonRows(exactIn(input)), { cols, cells } = jsonSqlTable(rows);
    return { text: buildSql(optS(o, "table"), cols, cells, sqlSettings(o)), meta: { rows: rows.length, columns: cols.length } };
  },
});

// ---------- mock data ----------
const rowsToCsv = (rows: Record<string, unknown>[], names: string[], d = ",") => [names, ...rows.map((r) => names.map((n) => cellString(field(r, n))))].map((r) => r.map((c) => csvCell(c, d)).join(d)).join("\n");
const mockDataGenerator = T({
  id: "mock-data-generator", name: "Mock Data Generator", alsoIn: ["developer"], description: "Make realistic fake users, orders and more as JSON, CSV, SQL or TypeScript.",
  keywords: ["mock", "fake data", "sample data", "test data", "generator", "seed", "faker"], accepts: { text: false },
  options: [
    { kind: "select", key: "dataset", label: "What kind of data", default: "users", options: Object.entries(DATASETS).map(([value, d]) => ({ value, label: d.label })) },
    { kind: "number", key: "count", label: "How many records", default: 10, min: 1, max: 10000 },
    { kind: "select", key: "format", label: "Output format", default: "json", options: [{ value: "json", label: "JSON" }, { value: "csv", label: "CSV" }, { value: "sql", label: "SQL INSERT" }, { value: "typescript", label: "TypeScript" }] },
    { kind: "number", key: "seed", label: "Seed (same seed gives the same data)", default: 42, min: 0 },
  ],
  run(_input, o) {
    const key = optS(o, "dataset"), ds = DATASETS[key];
    if (!ds) throw new ToolError("Pick a kind of data.");
    const fields = parseMockSchema(ds.schema), rows = generateRows(fields, optN(o, "count"), optN(o, "seed"));
    return { text: renderMock(rows, fields.map((f) => f.name), fields.map((f) => fieldSqlType(f)), optS(o, "format"), key), meta: { records: rows.length } };
  },
});
export function renderMock(rows: Record<string, unknown>[], names: string[], types: SqlCol["type"][], format: string, table: string, d = ","): string {
  switch (format) {
    case "csv": return rowsToCsv(rows, names, d);
    case "sql": return buildSql(table, names.map((name, i) => ({ name, type: types[i]! })), rows.map((r) => names.map((n) => (r[n] === null ? null : String(r[n])))), { dialect: "postgres", create: true, batch: 100, emptyNull: false });
    case "typescript": {
      const type = singularPascal(table);
      return `${tsFromShape(shapeOf(rows).items ?? shapeOf(rows[0]), type)}\n\nexport const ${table.replace(/[^A-Za-z0-9_]/g, "_")}: ${type}[] = ${JSON.stringify(rows, null, 2)};`;
    }
    default: return JSON.stringify(rows, null, 2);
  }
}
const singularPascal = (s: string) => { const w = s.replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ")[0] ?? "Item"; const sg = /ies$/i.test(w) ? w.slice(0, -3) + "y" : /s$/i.test(w) ? w.slice(0, -1) : w; return (sg[0] ?? "I").toUpperCase() + sg.slice(1); };

const SCHEMA_DEFAULT = "id:id\nname:name\nemail:email\nage:int(18,65)\nactive:bool";
const schemaField: OptionField = { kind: "textarea", key: "schema", label: "Fields, one per line as name:type", default: SCHEMA_DEFAULT, placeholder: "age:int(18,65)\nstatus:enum(open|closed)" };
const mockJsonGenerator = T({
  id: "mock-json-generator", name: "Mock JSON Generator", alsoIn: ["developer"], description: "Generate JSON records from a simple name:type schema, with a seed.",
  keywords: ["mock", "json", "fake data", "schema", "generator", "test data", "seed"], accepts: { text: false },
  options: [schemaField, { kind: "number", key: "count", label: "How many records", default: 10, min: 1, max: 10000 }, { kind: "number", key: "seed", label: "Seed (same seed gives the same data)", default: 1, min: 0 }],
  run(_i, o) { const rows = generateRows(parseMockSchema(optS(o, "schema")), optN(o, "count"), optN(o, "seed")); return { text: JSON.stringify(rows, null, 2), meta: { records: rows.length } }; },
});
const mockCsvGenerator = T({
  id: "mock-csv-generator", name: "Mock CSV Generator", alsoIn: ["developer"], description: "Generate CSV rows from a simple name:type schema, with a seed.",
  keywords: ["mock", "csv", "fake data", "schema", "generator", "test data", "seed"], accepts: { text: false },
  options: [schemaField, { kind: "number", key: "count", label: "How many records", default: 10, min: 1, max: 10000 }, { kind: "number", key: "seed", label: "Seed (same seed gives the same data)", default: 1, min: 0 }, delimOut(",")],
  run(_i, o) {
    const f = parseMockSchema(optS(o, "schema")), rows = generateRows(f, optN(o, "count"), optN(o, "seed"));
    return { text: rowsToCsv(rows, f.map((x) => x.name), optS(o, "outDelimiter") || ","), meta: { records: rows.length } };
  },
});

export const dataMoreTools: ToolDefinition[] = [
  csvStudio, jsonStudio, csvAnalyzer, csvCleaner, csvCharts, duplicateRowFinder, missingValueAnalyzer, columnSplitter, columnMerger, sortFilterData,
  jsonValidator, jsonViewer, jsonSchemaGenerator, jsonDiff, tsvToCsv, csvToTsv, csvDelimiterConverter, csvValidator, csvFormatter,
  statisticsCalculator, stdDevCalculator, percentileCalculator, jsonMinifier, jsonSortKeys, jsonFlatten, jsonUnflatten, jsonEscape, jsonUnescape,
  jsonPathTester, jsonToTypescript, csvToSqlInsert, jsonToSqlInsert, mockDataGenerator, mockJsonGenerator, mockCsvGenerator,
];
