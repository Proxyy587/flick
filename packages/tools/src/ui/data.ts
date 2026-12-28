import type { FieldUi } from "@flick/core";
import type { UiFile } from "./types";

/** Settings many of these tools share. The spread comes first so a tool can say it in its own words. */
const splitBy: FieldUi & { label: string; choices: Record<string, string> } = { label: "Columns are separated by", more: true, choices: { auto: "Detect for me" } };
const header = { label: "The first row holds the column names" };
const indent = { label: "Indent with" };
const csvBox = { label: "Your CSV", placeholder: "name,city,score\nAda,Lisbon,91\nLin,Taipei,84" };
const jsonBox = { label: "Your JSON", placeholder: '{"name":"Ada","tags":["a","b"]}' };
const jsonList = { label: "Your JSON", placeholder: '[{"name":"Ada","city":"Lisbon"},{"name":"Lin","city":"Taipei"}]' };
const column = "Column name or number";
const sql = {
  table: { label: "Table name", placeholder: "customers" },
  dialect: { label: "Database" },
  create: { label: "Create the table too" },
  batch: { label: "Rows in each INSERT", more: true },
  emptyNull: { label: "Write empty values as NULL", more: true },
};
const seed = { label: "Seed", more: true, help: "The same seed always gives the same data. Change it for a new set." };
const schema = { label: "Columns", help: "One on each line, as name:type. Types include name, email, int(18,65), price, date, city, bool and enum(open|closed).", placeholder: "age:int(18,65)\nstatus:enum(open|closed)" };

export const dataUi: UiFile = {
  "json-to-csv": {
    layout: "text", action: "Convert to CSV", working: "Converting", live: true, show: "table", input: jsonList,
    empty: "A table with one row for each object, ready to paste into a spreadsheet.", next: ["csv-to-excel", "csv-to-json"],
    fields: { delimiter: { label: "Separate columns with" } },
    description: "Turn a list of JSON objects into rows for a spreadsheet.",
  },
  "csv-to-json": {
    layout: "text", action: "Convert to JSON", working: "Converting", live: true, input: csvBox,
    empty: "Your rows as a JSON list.", next: ["json-formatter", "json-to-csv"],
    fields: { delimiter: { label: "Columns are separated by" }, header },
    description: "Turn spreadsheet rows into JSON.",
  },
  "csv-studio": {
    layout: "text", action: "Clean the CSV", working: "Cleaning your data", live: true, input: csvBox,
    empty: "A summary of what changed, a preview, and a cleaned file to download.", next: ["csv-analyzer", "csv-to-excel", "csv-charts"],
    fields: {
      trim: { label: "Extra spaces", control: "chip", group: "Remove" },
      dropEmptyRows: { label: "Empty rows", control: "chip", group: "Remove" },
      dedupe: { label: "Repeated rows", control: "chip", group: "Remove" },
      sort: { label: "Sort by column", placeholder: column },
      desc: { label: "Highest first" },
      filter: { label: "Keep only rows where", help: "One condition on each line. A row stays if all of them are true.", placeholder: "score > 80\ncity contains lis" },
      delimiter: splitBy,
    },
    description: "Clean, sort and filter a CSV in one go, then download it.",
    example: { text: "name,role,city,score\n Ada ,design,Lisbon,91\nLin,engineering,Taipei,84\n,,,\nSam,support,Austin,77\nMo,engineering,Cairo,88\nAda,design,Lisbon,91\n", options: { trim: true, dropEmptyRows: true, dedupe: true, sort: "score", desc: true } },
  },
  "json-studio": {
    layout: "text", action: "Convert the JSON", working: "Reading your JSON", live: true, input: jsonBox,
    empty: "Your JSON made readable, summed up, or turned into CSV or YAML.", next: ["json-formatter", "json-viewer", "json-to-csv"],
    fields: { mode: { label: "What to do", choices: { format: "Make readable", summary: "Sum it up", csv: "Turn into CSV", yaml: "Turn into YAML" } }, indent: { ...indent, showIf: { key: "mode", is: ["format", "yaml"] } } },
    description: "Make JSON readable, sum up what is in it, or turn it into CSV or YAML.",
  },
  "csv-analyzer": {
    layout: "check", action: "Look at the columns", working: "Reading your columns", live: true, input: csvBox,
    empty: "For each column: what kind of data it holds, how much is empty, the most common values and the odd ones out.", next: ["missing-value-analyzer", "csv-cleaner", "csv-charts"],
    fields: { delimiter: splitBy },
    description: "See what each column of a CSV holds: type, averages, common values and outliers.",
  },
  "csv-cleaner": {
    layout: "text", action: "Clean the CSV", working: "Cleaning your data", live: true, show: "table", input: csvBox,
    empty: "The same table without stray spaces, repeats and empty rows or columns.", next: ["csv-validator", "csv-to-excel", "sort-filter-data"],
    fields: {
      trim: { label: "Extra spaces", control: "chip", group: "Remove" },
      dedupe: { label: "Repeated rows", control: "chip", group: "Remove" },
      dropEmptyRows: { label: "Empty rows", control: "chip", group: "Remove" },
      dropEmptyCols: { label: "Empty columns", control: "chip", group: "Remove" },
      rename: { label: "Rename columns", more: true, help: "One on each line, as old name=new name." },
      splitCol: { label: "Split a column in two or more", more: true, placeholder: column },
      splitBy: { label: "Split it at", more: true, help: "Starts as a space. Type any character or word." },
      delimiter: splitBy,
    },
    description: "Remove stray spaces, repeated rows and empty rows or columns from a CSV.",
    example: { text: "name,role,city,notes\n Ada ,design,Lisbon,\nLin,engineering, Taipei,\n,,,\nSam,support,Austin,\nAda,design,Lisbon,\n" },
  },
  "csv-charts": {
    layout: "visual", action: "Download chart", working: "Drawing your chart", live: true,
    input: { ...csvBox, more: "Or use a CSV file" },
    empty: "A chart of your numbers, ready to put in a document or web page.", next: ["csv-analyzer", "csv-group-by", "svg-to-png"],
    fields: {
      type: { label: "Kind of chart" },
      x: { label: "Label column", placeholder: "First column", help: "For a histogram, this is the column of numbers to count." },
      y: { label: "Number column", placeholder: "First column with numbers", showIf: { key: "type", is: ["bar", "line", "scatter", "pie"] } },
      title: { label: "Title", placeholder: "Written for you" },
      bins: { label: "Number of bars", control: "slider", slider: { min: 3, max: 40, step: 1, ends: ["Broader", "Finer"] }, showIf: { key: "type", is: ["histogram"] } },
      delimiter: splitBy,
    },
    description: "Turn a table into a bar, line, pie, scatter or histogram chart you can download.",
  },
  "duplicate-row-finder": {
    layout: "check", action: "Find repeated rows", working: "Comparing rows", live: true, input: csvBox,
    empty: "Which rows appear more than once, and how often.", next: ["csv-cleaner", "csv-compare"],
    fields: { action: { label: "What to do", choices: { report: "Show repeats", remove: "Remove repeats" } }, ignoreCase: { label: "Ignore capital letters" }, delimiter: splitBy },
    description: "Find rows that appear more than once in a CSV, and remove the extra copies.",
  },
  "missing-value-analyzer": {
    layout: "check", action: "Find the gaps", working: "Counting empty cells", live: true, input: csvBox,
    empty: "How many cells are empty in each column.", next: ["csv-cleaner", "csv-analyzer"],
    fields: { tokens: { label: "Count NA, null and - as empty too" }, delimiter: splitBy },
    description: "Count the empty cells in every column of a CSV.",
    example: { text: "name,email,city,score\nAda,ada@example.com,Lisbon,91\nLin,,Taipei,N/A\nSam,sam@example.com,,77\nMo,,Cairo,88\n" },
  },
  "column-splitter": {
    layout: "text", action: "Split the column", working: "Splitting the column", live: true, show: "table", input: csvBox,
    empty: "Your table with one column split into several.", next: ["column-merger", "csv-cleaner"],
    fields: {
      column: { label: "Column to split", placeholder: column },
      by: { label: "Split it at", help: "Starts as a space. Type any character or word, or \\t for a tab." },
      keep: { label: "Keep the original column too" },
      maxParts: { label: "Most parts to make", more: true, blank: 0, placeholder: "No limit", help: "With 2, everything after the first split stays together." },
      delimiter: splitBy,
    },
    description: "Split one column into several, such as a full name into first and last.",
  },
  "column-merger": {
    layout: "text", action: "Join the columns", working: "Joining the columns", live: true, show: "table", input: csvBox,
    empty: "Your table with the chosen columns joined into one.", next: ["column-splitter", "csv-cleaner"],
    fields: {
      columns: { label: "Columns to join", help: "Names or numbers in the order you want, with commas between them.", placeholder: "first, last" },
      sep: { label: "Put between the values", help: "Starts as a space." },
      name: { label: "Name of the new column" },
      keep: { label: "Keep the original columns too" },
      delimiter: splitBy,
    },
    description: "Join two or more columns into one, such as first and last name.",
  },
  "sort-filter-data": {
    layout: "text", action: "Sort and filter", working: "Sorting your rows", live: true, show: "table", input: csvBox,
    empty: "Your rows in order, with only the ones you want to keep.", next: ["csv-group-by", "csv-to-excel", "csv-charts"],
    fields: {
      sort: { label: "Sort by column", placeholder: column },
      desc: { label: "Highest first" },
      filter: { label: "Keep only rows where", help: "One condition on each line. A row stays if all of them are true." },
      limit: { label: "Most rows to keep", more: true, blank: 0, placeholder: "All rows" },
      delimiter: splitBy,
    },
    description: "Sort a CSV by any column and keep only the rows you need.",
    example: { text: "name,role,city,score\nAda,design,Lisbon,91\nLin,engineering,Taipei,84\nSam,support,Austin,77\nMo,engineering,Cairo,88\n", options: { sort: "score", desc: true, filter: "score > 80" } },
  },
  "json-validator": {
    layout: "check", action: "Check JSON", working: "Checking", live: true, input: jsonBox,
    empty: "Whether your JSON is valid, and the line where it breaks if it is not.", next: ["json-formatter", "json-schema-generator"],
    description: "Check whether JSON is valid and see the exact spot of the first mistake.",
  },
  "json-viewer": {
    layout: "text", action: "Show as a tree", working: "Drawing the tree", live: true, input: jsonBox,
    empty: "Your JSON as an indented tree, with the size of every list and object.", next: ["json-formatter", "jsonpath-tester"],
    fields: { depth: { label: "Levels to show", blank: 0, placeholder: "All levels" }, maxStr: { label: "Shorten text after", unit: "characters", more: true } },
    description: "See JSON as an indented tree that is easy to scan.",
  },
  "json-schema-generator": {
    layout: "text", action: "Write the schema", working: "Reading the structure", live: true, input: { label: "A sample of your JSON", placeholder: jsonBox.placeholder },
    empty: "A JSON Schema that describes your sample.", next: ["json-validator", "json-to-typescript"],
    fields: { indent, meta: { label: "Start with the $schema line" } },
    description: "Paste sample JSON and get a JSON Schema that describes it.",
  },
  "json-diff": {
    layout: "check", action: "Compare", working: "Comparing", live: true,
    input: { label: "Old JSON, a line with ---, then new JSON", placeholder: '{"version":1}\n---\n{"version":2}', help: "Put three dashes on a line of their own between the two." },
    empty: "What was added, removed or changed between the two.", next: ["json-sort-keys", "json-formatter"],
    description: "Compare two pieces of JSON and see what was added, removed or changed.",
  },
  "tsv-to-csv": {
    layout: "text", action: "Convert to CSV", working: "Converting", live: true, show: "table", input: { label: "Your tab-separated text", placeholder: "Paste cells copied from a spreadsheet" },
    empty: "The same table with commas between the columns.", next: ["csv-to-excel", "csv-to-tsv"],
    description: "Turn tab-separated text, such as cells copied from a spreadsheet, into CSV.",
  },
  "csv-to-tsv": {
    layout: "text", action: "Convert to TSV", working: "Converting", live: true, input: csvBox,
    empty: "The same table with tabs between the columns, ready to paste into a spreadsheet.", next: ["tsv-to-csv", "csv-to-excel"],
    fields: { delimiter: splitBy },
    description: "Turn CSV into tab-separated text that pastes cleanly into a spreadsheet.",
  },
  "csv-delimiter-converter": {
    layout: "text", action: "Change the separator", working: "Converting", live: true, input: csvBox,
    empty: "The same table with a different separator between the columns.", next: ["csv-formatter", "csv-to-excel"],
    fields: { outDelimiter: { label: "Change it to" }, delimiter: splitBy },
    description: "Switch a CSV between commas, semicolons, tabs and pipes.",
  },
  "csv-validator": {
    layout: "check", action: "Check CSV", working: "Checking", live: true, input: csvBox,
    empty: "Whether every row fits the columns, and which rows do not.", next: ["csv-cleaner", "csv-formatter"],
    fields: { delimiter: splitBy },
    description: "Check a CSV for rows of the wrong length and missing or repeated column names.",
  },
  "csv-formatter": {
    layout: "text", action: "Tidy the CSV", working: "Tidying", live: true, show: "table", input: csvBox,
    empty: "The same data, written the same way on every row.", next: ["csv-validator", "csv-delimiter-converter"],
    fields: { trim: { label: "Remove spaces around values" }, quote: { label: "Quotation marks", choices: { needed: "Only if needed", all: "Around every value" } }, eol: { label: "Made for", more: true, choices: { lf: "Mac and Linux (LF)", crlf: "Windows (CRLF)" } }, delimiter: splitBy },
    description: "Make a CSV consistent: tidy spacing, quotation marks and line endings.",
  },
  "standard-deviation-calculator": {
    layout: "calculator", action: "Work it out", working: "Working it out", live: true, key: "Sample standard deviation",
    input: { label: "Your numbers", placeholder: "12, 7, 19, 7, 3", start: "12, 7, 19, 7, 3, 25, 14", help: "Separate them with commas, spaces or new lines." },
    empty: "How far your numbers spread around their average.", next: ["statistics-calculator", "percentile-calculator"],
    description: "Find the standard deviation and variance of a list of numbers.",
  },
  "percentile-calculator": {
    layout: "calculator", action: "Work it out", working: "Working it out", live: true, key: "Median",
    input: { label: "Your numbers", placeholder: "12, 7, 19, 7, 3", start: "12, 7, 19, 7, 3, 25, 14, 8, 30, 41", help: "Separate them with commas, spaces or new lines." },
    empty: "The middle value, the quartiles and any percentiles you ask for.", next: ["statistics-calculator", "standard-deviation-calculator"],
    fields: { percentiles: { label: "Percentiles to find", help: "Any numbers from 0 to 100, with commas between them." } },
    description: "Find the median, quartiles and any percentile of a list of numbers.",
  },
  "json-minifier": {
    layout: "text", action: "Make it compact", working: "Shrinking", live: true, input: jsonBox,
    empty: "The same JSON on one line, with the extra spaces removed.", next: ["json-formatter", "json-escape"],
    description: "Remove the spaces and line breaks JSON does not need.",
  },
  "json-sort-keys": {
    layout: "text", action: "Sort the keys", working: "Sorting", live: true, input: jsonBox,
    empty: "The same JSON with its keys in alphabetical order.", next: ["json-diff", "json-formatter"],
    fields: { deep: { label: "Sort inside nested objects too" }, desc: { label: "Go from Z to A" }, indent: { ...indent, more: true } },
    description: "Put the keys of a JSON object in alphabetical order.",
  },
  "json-flatten": {
    layout: "text", action: "Flatten JSON", working: "Flattening", live: true, input: { label: "Your nested JSON", placeholder: '{"user":{"name":"Ada","langs":["en","pt"]}}' },
    empty: "One flat list of keys, each showing the path to its value.", next: ["json-unflatten", "json-to-csv"],
    fields: { delim: { label: "Join the keys with" }, arrays: { label: "Write list positions as" }, indent: { ...indent, more: true } },
    description: "Turn nested JSON into one flat object with keys such as user.name.",
  },
  "json-unflatten": {
    layout: "text", action: "Rebuild JSON", working: "Rebuilding", live: true, input: { label: "Your flat JSON", placeholder: '{"user.name":"Ada","user.langs.0":"en"}' },
    empty: "Nested JSON, rebuilt from keys such as user.name.", next: ["json-flatten", "json-formatter"],
    fields: { delim: { label: "The keys are joined with" }, indent: { ...indent, more: true } },
    description: "Rebuild nested JSON from flat keys such as user.name.",
  },
  "json-escape": {
    layout: "text", action: "Escape the text", working: "Escaping", live: true, input: { label: "Your text", placeholder: 'She said "hi"' },
    empty: "Your text, safe to put inside a JSON string.", next: ["json-unescape", "json-formatter"],
    fields: { quotes: { label: "Put quotation marks around it" }, ascii: { label: "Write accented letters and symbols as codes", more: true, help: "For example, é becomes \\u00e9." } },
    description: "Make any text safe to put inside a JSON string.",
  },
  "json-unescape": {
    layout: "text", action: "Unescape the text", working: "Decoding", live: true, input: { label: "Escaped text", placeholder: 'She said \\"hi\\"\\nand left.' },
    empty: "The text as people read it, with real line breaks and quotation marks.", next: ["json-escape", "json-formatter"],
    description: "Turn text full of \\n and \\\" back into normal text.",
  },
  "jsonpath-tester": {
    layout: "text", action: "Find matches", working: "Searching", live: true, input: jsonBox,
    empty: "Everything in your JSON that the JSONPath matches.", next: ["json-viewer", "json-formatter"],
    fields: { path: { label: "JSONPath", help: "$ is the top, a dot goes one level down, and .. searches every level." }, show: { label: "Show", choices: { both: "Paths and values", values: "Values only" } } },
    description: "Try a JSONPath on your JSON and see what it finds.",
  },
  "json-to-typescript": {
    layout: "text", action: "Write the types", working: "Reading the structure", live: true, input: { label: "A sample of your JSON", placeholder: jsonBox.placeholder },
    empty: "TypeScript interfaces that describe your sample.", next: ["json-schema-generator", "json-formatter"],
    fields: { root: { label: "Name of the main type", placeholder: "Root" } },
    description: "Paste sample JSON and get TypeScript interfaces for it.",
  },
  "csv-to-sql-insert": {
    layout: "text", action: "Write the SQL", working: "Writing SQL", live: true, input: csvBox,
    empty: "SQL that adds your rows to a database table.", next: ["json-to-sql-insert", "csv-cleaner"],
    fields: { ...sql, delimiter: splitBy },
    description: "Turn a CSV into SQL that creates a table and fills it.",
  },
  "json-to-sql-insert": {
    layout: "text", action: "Write the SQL", working: "Writing SQL", live: true, input: jsonList,
    empty: "SQL that adds each object to a database table as a row.", next: ["csv-to-sql-insert", "json-to-csv"],
    fields: sql,
    description: "Turn a list of JSON objects into SQL that creates a table and fills it.",
  },
  "mock-data-generator": {
    layout: "generator", action: "Copy the data", working: "Making up data", live: true,
    empty: "Made-up records for testing and demos.", next: ["mock-json-generator", "mock-csv-generator"],
    fields: { dataset: { label: "What you need" }, format: { label: "Write it as", choices: { sql: "SQL" } }, count: { label: "How many", control: "slider", slider: { min: 1, max: 200, step: 1 }, help: "Type a number for more, up to 10,000." }, seed },
    description: "Make up realistic users, orders and more for testing.",
  },
  "mock-json-generator": {
    layout: "generator", action: "Copy the JSON", working: "Making up data", live: true,
    empty: "Made-up JSON records with the fields you list.", next: ["mock-csv-generator", "mock-data-generator"],
    fields: { schema: { ...schema, label: "Fields" }, count: { label: "How many records", control: "slider", slider: { min: 1, max: 200, step: 1 }, help: "Type a number for more, up to 10,000." }, seed },
    description: "List the fields you want and get made-up JSON records.",
  },
  "mock-csv-generator": {
    layout: "generator", action: "Copy the CSV", working: "Making up data", live: true, show: "table",
    empty: "Made-up rows with the columns you list.", next: ["mock-json-generator", "csv-to-excel"],
    fields: { schema, count: { label: "How many rows", control: "slider", slider: { min: 1, max: 200, step: 1 }, help: "Type a number for more, up to 10,000." }, outDelimiter: { label: "Separate columns with", more: true }, seed },
    description: "List the columns you want and get a CSV of made-up rows.",
  },
  "csv-to-excel": {
    layout: "text", action: "Convert to Excel", working: "Building the spreadsheet", live: true, input: csvBox,
    empty: "An Excel file with your rows. Zip codes and phone numbers keep their leading zeros.", next: ["excel-to-csv", "csv-cleaner"],
    fields: { header: { label: "Make the first row a bold header", help: "It also stays in view as you scroll." }, delimiter: splitBy },
    description: "Turn a CSV into an Excel file, with leading zeros kept.",
    example: { text: "name,city,zip,score\nAda,Boston,02108,91\nLin,Newark,07102,84\nSam,Austin,78701,77\n" },
  },
  "excel-to-csv": {
    layout: "file", action: "Convert to CSV", working: "Reading your spreadsheet", show: "text",
    input: { label: "Drop your Excel file" },
    empty: "A CSV file for each sheet. Dates stay dates, and formulas become their saved results.", next: ["csv-to-excel", "csv-cleaner", "csv-to-json"],
    fields: { sheets: { label: "Which sheets", choices: { all: "Every sheet", first: "First sheet only" } }, delimiter: { label: "Separate columns with", more: true } },
    description: "Save the sheets of an Excel file (.xlsx) as CSV.",
  },
  "csv-compare": {
    layout: "check", action: "Compare the files", working: "Comparing rows", live: true,
    input: { label: "Drop the old and the new CSV", more: "Add the other CSV" },
    empty: "Which rows were added, removed or changed. Add the old file first.", next: ["csv-join", "duplicate-row-finder"],
    start: { key: "1" },
    fields: { key: { label: "Column that identifies a row", placeholder: "ID or email", help: "A name or a number. 1 is the first column. Use commas for more than one." }, loose: { label: "Ignore capitals and extra spaces" } },
    description: "See which rows were added, removed or changed between two CSV files.",
  },
  "csv-transpose": {
    layout: "text", action: "Flip the table", working: "Flipping", live: true, show: "table", input: csvBox,
    empty: "Your table on its side: rows become columns.", next: ["csv-unpivot", "csv-to-excel"],
    fields: { delimiter: splitBy },
  },
  "csv-unpivot": {
    layout: "text", action: "Turn columns into rows", working: "Reshaping", live: true, show: "table", input: { label: "Your CSV", placeholder: "Name,Jan,Feb,Mar\nNorth,10,20,30" },
    empty: "A long table with one row for each value, ready for pivot tables and charts.", next: ["csv-group-by", "csv-transpose", "csv-charts"],
    start: { keep: "1" },
    fields: {
      keep: { label: "Columns to keep", help: "Names or numbers, with commas between them. 1 is the first column." },
      values: { label: "Columns to turn into rows", placeholder: "All the others" },
      nameCol: { label: "Call the label column" }, valueCol: { label: "Call the value column" },
      skipEmpty: { label: "Leave out empty cells", more: true }, delimiter: splitBy,
    },
    description: "Turn a wide table, such as one column per month, into one row per value.",
  },
  "csv-group-by": {
    layout: "text", action: "Add it up", working: "Adding up", live: true, show: "table", input: { label: "Your CSV", placeholder: "Region,Month,Sales\nNorth,Jan,100" },
    empty: "One row for each group, with its total, count or average.", next: ["csv-charts", "csv-unpivot", "csv-to-excel"],
    start: { by: "1" },
    fields: {
      by: { label: "Group by", placeholder: "Region", help: "Column names or numbers, with commas between them. 1 is the first column." },
      calc: { label: "Work out", placeholder: "Sales:sum, Sales:avg", help: "Write column:sum, avg, min, max, count or distinct. Leave empty to count rows." },
      pivot: { label: "Spread across a column", placeholder: "Month", help: "Optional. Gives each of its values a column, like a pivot table." },
      delimiter: splitBy,
    },
    description: "Total, count or average a column for each group, like a pivot table.",
  },
  "csv-join": {
    layout: "file", action: "Join the files", working: "Matching rows",
    input: { label: "Drop your main CSV and the one to look things up in", more: "Add the second CSV" },
    empty: "Your main table with matching columns added from the second file, like VLOOKUP.", next: ["csv-compare", "csv-cleaner", "csv-to-excel"],
    start: { key: "1" },
    fields: {
      key: { label: "Match on this column", placeholder: "Email", help: "In the first file. A name or a number. 1 is the first column." },
      lookupKey: { label: "Its name in the second file", placeholder: "Same as above" },
      bring: { label: "Columns to bring in", placeholder: "All of them", help: "Names from the second file, with commas between them." },
      kind: { label: "Rows to keep", choices: { left: "All rows", inner: "Matched only", unmatched: "Unmatched only" } },
      loose: { label: "Ignore capitals and extra spaces", more: true },
    },
    description: "Add columns from one CSV to another by matching a shared column, like VLOOKUP.",
  },
};
