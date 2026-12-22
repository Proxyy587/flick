import { ToolError, type OptionField, type Options, type ToolDefinition } from "@flick/core";
import { defineTool, needText, optB, optN, optS } from "../util";
import { readCsv } from "./data-lib";
import { affixLines, checkAadhaar, checkIban, checkIsbn, dateFacts, indianFormat, isPalindrome, linesToList, listToLines, parseDate, toMarkdownTable, wordFrequency, type DateOrder, type Quote } from "./daily-math";

const SEL = (key: string, label: string, def: string, opts: [string, string][]): OptionField => ({ kind: "select", key, label, default: def, options: opts.map(([value, label]) => ({ value, label })) });
const BOOL = (key: string, label: string, def: boolean): OptionField => ({ kind: "boolean", key, label, default: def });
const N = (key: string, label: string, def: number, min?: number, max?: number): OptionField => ({ kind: "number", key, label, default: def, min, max });
const T = (key: string, label: string, def: string, placeholder?: string): OptionField => ({ kind: "text", key, label, default: def, placeholder });
const text = (id: string, name: string, description: string, keywords: string[], options: OptionField[], fn: (t: string, o: Options) => { text: string; meta?: Record<string, string | number> }, category: ToolDefinition["category"] = "text", alsoIn?: ToolDefinition["category"][]) =>
  defineTool({ id, name, description, category, alsoIn, keywords, accepts: { text: true }, processing: "local", options, async run(input, o) { return fn(needText(input), o); } });

export const aadhaarValidator = text("aadhaar-validator", "Aadhaar Number Validator", "Check that an Aadhaar number is well formed: 12 digits and a correct check digit. One per line. Output is masked.",
  ["aadhaar validator", "aadhaar number check", "validate aadhaar", "verhoeff", "aadhar number validation", "uidai format"], [],
  (t) => {
    const ls = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 200);
    if (!ls.length) throw new ToolError("Paste at least one Aadhaar number.");
    const rows = ls.map((l) => { const d = l.replace(/[\s-]/g, ""), mask = /^\d+$/.test(d) ? "XXXX XXXX " + d.slice(-4) : "—", r = checkAadhaar(l); return r.valid ? `OK       ${mask}` : `INVALID  ${mask}  ${r.reason}`; });
    return { text: rows.join("\n") + "\n\nThis checks the format and the check digit only. It cannot tell whether the number was issued to anyone; use the UIDAI website for that. Numbers are masked and never leave your device.", meta: { checked: ls.length, valid: rows.filter((r) => r.startsWith("OK")).length } };
  }, "business", ["utilities", "security"]);

export const ibanValidator = text("iban-validator", "IBAN Validator", "Check an IBAN: country, length and the mod-97 check digits. One per line, spaces allowed.",
  ["iban validator", "iban check", "validate iban", "iban number check", "iban format", "iban checksum"], [],
  (t) => {
    const ls = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 200);
    if (!ls.length) throw new ToolError("Paste at least one IBAN.");
    const rows = ls.map((l) => { const r = checkIban(l); return r.valid ? `OK       ${r.pretty}` : `INVALID  ${l}  ${r.reason}`; });
    return { text: rows.join("\n") + "\n\nA pass means the IBAN is well formed. It does not prove the account exists. India does not use IBANs; Indian accounts use an account number and IFSC.", meta: { checked: ls.length, valid: rows.filter((r) => r.startsWith("OK")).length } };
  }, "business", ["utilities"]);

export const isbnValidator = text("isbn-validator", "ISBN Validator and Converter", "Check an ISBN-10 or ISBN-13 and convert between them. One per line.",
  ["isbn validator", "isbn checker", "isbn 10 to 13", "isbn converter", "isbn 13 to 10", "validate isbn"], [],
  (t) => {
    const ls = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 300);
    if (!ls.length) throw new ToolError("Paste at least one ISBN.");
    const rows = ls.map((l) => { const r = checkIsbn(l); return r.valid ? `OK       ISBN-13 ${r.isbn13}${r.isbn10 ? `   ISBN-10 ${r.isbn10}` : "   (no ISBN-10: not a 978 book)"}` : `INVALID  ${l}  ${r.reason}`; });
    return { text: rows.join("\n"), meta: { checked: ls.length, valid: rows.filter((r) => r.startsWith("OK")).length } };
  }, "utilities", ["business"]);

export const indianNumberFormat = text("indian-number-format", "Indian Number Format (Lakh, Crore)", "Put commas the Indian way (12,34,567) and read big numbers as lakh and crore. One number per line.",
  ["indian number format", "lakh crore converter", "indian comma format", "number to lakh", "12,34,567", "crore to number", "rupee format"], [],
  (t) => {
    const ls = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 1000);
    if (!ls.length) throw new ToolError("Type or paste at least one number.");
    const rows = ls.map((l) => { const r = indianFormat(l); return r ? `${r.grouped.padEnd(20)}  ${r.short}` : `${l.padEnd(20)}  not a number`; });
    return { text: rows.join("\n"), meta: { numbers: ls.length } };
  }, "utilities", ["business"]);

export const wordFrequencyCounter = text("word-frequency-counter", "Word Frequency Counter", "Count how often each word appears, most common first, with percentages.",
  ["word frequency", "word frequency counter", "count word occurrences", "most common words", "keyword density", "word count by word"],
  [N("top", "Show the top", 20, 1, 1000), N("minLength", "Ignore words shorter than", 1, 1, 30), BOOL("skipCommon", "Skip common words (the, and, of…)", false), BOOL("ignoreCase", "Ignore capital letters", true)],
  (t, o) => {
    const r = wordFrequency(t, { top: optN(o, "top") || 20, minLength: optN(o, "minLength") || 1, skipCommon: optB(o, "skipCommon"), ignoreCase: optB(o, "ignoreCase") });
    if (!r.total) throw new ToolError("No words found.");
    const w = Math.max(4, ...r.rows.map((x) => x.word.length));
    const head = `${"word".padEnd(w)}  count      %`;
    return { text: [head, ...r.rows.map((x) => `${x.word.padEnd(w)}  ${String(x.count).padStart(5)}  ${x.pct.toFixed(1).padStart(5)}`)].join("\n"), meta: { words: r.total, unique: r.unique } };
  });

export const palindromeChecker = text("palindrome-checker", "Palindrome Checker", "Check whether words or sentences read the same backwards. One per line.",
  ["palindrome checker", "is it a palindrome", "palindrome test", "palindrome words", "palindrome sentence"],
  [BOOL("ignoreCase", "Ignore capital letters", true), BOOL("alnumOnly", "Ignore spaces and punctuation", true)],
  (t, o) => {
    const ls = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 500);
    if (!ls.length) throw new ToolError("Type a word or sentence.");
    const rows = ls.map((l) => `${isPalindrome(l, optB(o, "ignoreCase"), optB(o, "alnumOnly")) ? "YES" : "NO "}  ${l}`);
    return { text: rows.join("\n"), meta: { yes: rows.filter((r) => r.startsWith("YES")).length, checked: ls.length } };
  }, "text", ["utilities"]);

export const dayOfWeekFinder = text("day-of-week-finder", "Day of the Week Finder", "Find the weekday of any date, plus the day of the year, ISO week and whether it is a leap year. One date per line.",
  ["day of week finder", "what day was i born", "day of the week calculator", "what day of the week is", "leap year checker", "weekday from date", "which day was"],
  [SEL("order", "Dates are written", "dmy", [["dmy", "Day first (25/12/2026)"], ["mdy", "Month first (12/25/2026)"], ["ymd", "Year first (2026-12-25)"]])],
  (t, o) => {
    const ls = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 500);
    if (!ls.length) throw new ToolError("Type a date.");
    const rows = ls.map((l) => { const d = parseDate(l, optS(o, "order") as DateOrder); if (!d) return `${l}  is not a real date`; const f = dateFacts(d); return `${d.toISOString().slice(0, 10)}  ${f.weekday.padEnd(9)}  day ${f.dayOfYear} of ${f.daysInYear}  week ${f.isoWeek}  ${f.leap ? "leap year" : "not a leap year"}`; });
    return { text: rows.join("\n"), meta: { dates: ls.length } };
  }, "utilities");

export const csvToMarkdownTable = text("csv-to-markdown-table", "CSV to Markdown Table", "Turn CSV, or a table pasted from a spreadsheet, into a Markdown table for GitHub, Notion and docs.",
  ["csv to markdown table", "excel to markdown", "table to markdown", "spreadsheet to markdown table", "markdown table generator", "tsv to markdown"],
  [BOOL("header", "First row is the header", true), SEL("align", "Align columns", "left", [["left", "Left"], ["center", "Center"], ["right", "Right"]]), BOOL("pretty", "Pad columns so the source lines up", true)],
  (t, o) => {
    const tb = readCsv(t, "auto", optB(o, "header"));
    const header = optB(o, "header") ? tb.header : tb.header.map((_, i) => `Column ${i + 1}`);
    return { text: toMarkdownTable(header, tb.rows, optS(o, "align") as "left", optB(o, "pretty")), meta: { rows: tb.rows.length, columns: header.length } };
  }, "developer", ["text"]);

export const addPrefixSuffix = text("add-prefix-suffix-to-lines", "Add Text to Start or End of Each Line", "Add a prefix, a suffix, or both to every line. Use {n} for a running number.",
  ["add prefix to each line", "add text to end of each line", "add suffix to lines", "append text to every line", "number lines", "wrap each line"],
  [T("prefix", "Add at the start", "", "- "), T("suffix", "Add at the end", "", ","), BOOL("skipEmpty", "Leave empty lines alone", true), N("start", "{n} starts at", 1, -1000000, 1000000)],
  (t, o) => {
    if (!optS(o, "prefix") && !optS(o, "suffix")) throw new ToolError("Type something to add at the start or the end.");
    return { text: affixLines(t, optS(o, "prefix"), optS(o, "suffix"), optB(o, "skipEmpty"), optN(o, "start")) };
  });

export const linesToCommaList = text("lines-to-comma-list", "Lines to Comma Separated List", "Turn one item per line into a comma separated list, with optional quotes, for SQL, code or CSV. Also works back.",
  ["comma separated list", "lines to comma", "convert column to comma separated", "excel column to comma", "list to sql in clause", "comma to new line", "newline to comma"],
  [SEL("dir", "Direction", "join", [["join", "Lines → list"], ["split", "List → lines"]]), T("delim", "Separator", ", "), SEL("quote", "Wrap each item in", "none", [["none", "Nothing"], ["single", "Single quotes 'a'"], ["double", 'Double quotes "a"'], ["backtick", "Backticks `a`"]]), SEL("wrap", "Wrap the whole list in", "none", [["none", "Nothing"], ["()", "( )  for SQL IN"], ["[]", "[ ]  for arrays"], ["{}", "{ }"]]), BOOL("trim", "Trim spaces around items", true), BOOL("dedupe", "Remove duplicates (lines → list)", false)],
  (t, o) => {
    const out = optS(o, "dir") === "split" ? listToLines(t, optS(o, "delim") || ",", optB(o, "trim")) : linesToList(t, optS(o, "delim") ?? ", ", optS(o, "quote") as Quote, optB(o, "trim"), optB(o, "dedupe"), optS(o, "wrap") as "none");
    if (!out) throw new ToolError("Nothing to convert.");
    const items = optS(o, "dir") === "split" ? out.split("\n") : t.split(/\r?\n/).map((l) => (optB(o, "trim") ? l.trim() : l)).filter(Boolean);
    return { text: out, meta: { items: optS(o, "dir") !== "split" && optB(o, "dedupe") ? new Set(items).size : items.length } };
  }, "text", ["developer"]);

export const dailyTools: ToolDefinition[] = [aadhaarValidator, ibanValidator, isbnValidator, indianNumberFormat, wordFrequencyCounter, palindromeChecker, dayOfWeekFinder, csvToMarkdownTable, addPrefixSuffix, linesToCommaList];
