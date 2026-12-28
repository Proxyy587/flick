import type { PageCopy } from "../types";

/** Words around the tool pages in this category. Each entry replaces those parts of the older copy, so they always match what is really on the page. */
export const data: Record<string, Partial<PageCopy>> = {
  "json-minifier": {
    intro: "A JSON minifier removes the spaces, tabs and line breaks that only exist for human eyes. Paste your JSON and you get one compact line. It reads the JSON first, so a mistake is reported instead of passed on, and it all happens on your device.",
    faq: [
      ["How much smaller will my JSON get?", "It depends on how much indentation the original has. Heavily indented files shrink the most, and JSON that is already compact barely changes."],
      ["Does minifying change my data?", "No. Only whitespace outside of strings is removed, so keys, values and their order stay as they were."],
      ["What if my JSON has a syntax error?", "It is parsed before minifying, so you get an error message instead of output."],
      ["Is my JSON uploaded anywhere?", "No. The work is done in your browser or the desktop app."],
    ],
  },
  "json-validator": {
    intro: "Paste JSON to find out whether it is valid. If it is not, you see exactly where it breaks: the line, the column and what is wrong there. Valid JSON gets a one-line summary of what it holds. It runs on your device.",
  },
  "missing-value-analyzer": {
    faq: [
      ["What counts as missing?", "Empty cells always count. With Count NA, null and - as empty too switched on, words such as N/A, NaN and none count as well."],
      ["Does it fill in the missing values?", "No. It only reports them."],
      ["Does it show which rows have gaps?", "It gives per-column counts and the number of rows with at least one missing value, not a list of those rows."],
      ["Is the file uploaded?", "No."],
    ],
  },
  "json-viewer": {
    faq: [
      ["What does the tree look like?", "Objects and arrays are shown as labeled nodes with their item counts, and child values are indented beneath them."],
      ["Can I collapse parts and click to expand?", "No. The outline is plain text. Use Levels to show to see only the top levels."],
      ["Is it the same as formatting?", "No. Formatting keeps the JSON text. The viewer gives a compact outline for scanning structure."],
      ["Is my JSON uploaded?", "No."],
    ],
  },
  "json-diff": {
    faq: [
      ["Does key order matter?", "No. Two objects with the same keys and values are equal, whatever order the keys are in."],
      ["How are changes shown?", "Each line starts with + for an added path, - for a removed one, or ~ for a changed value with old and new values."],
      ["Does it compare plain text?", "No. Both sides must be valid JSON. Use the text diff tool for ordinary text."],
      ["Is my JSON uploaded?", "No. Both documents are compared on your device."],
    ],
  },
  "csv-to-json": {
    faq: [
      ["What happens to the first row?", "It becomes the keys of every object while The first row holds the column names is on. With it off, each row is returned as a plain list of values."],
      ["Can I convert a semicolon or tab separated file?", "Yes. Choose semicolon or tab under Columns are separated by."],
      ["Does my file leave my computer?", "No. Parsing happens in your browser or the desktop app."],
    ],
  },
  "csv-cleaner": {
    faq: [
      ["Does it change my original file?", "No. It outputs new CSV text and leaves the original alone."],
      ["How do I rename several columns?", "Open More settings and fill in Rename columns, with one old name=new name pair on each line."],
      ["What counts as a duplicate row?", "A row that matches an earlier row exactly in every column."],
      ["Can I split a column too?", "Yes. Under More settings, name the column to split and the character to split it at, such as the space in a full name."],
    ],
  },
  "column-splitter": {
    faq: [
      ["How do I split a full name into first and last name?", "Choose the name column and split it at a space. Set Most parts to make to 2 if everything after the first name should stay together."],
      ["What does Most parts to make do?", "It limits the number of pieces. With 2, only the first split happens and the rest stays in the second part. Leave it empty for no limit."],
      ["Can I use a column number?", "Yes. Column 1 is the first column."],
      ["Is my data uploaded?", "No."],
    ],
  },
  "column-merger": {
    faq: [
      ["Can I merge more than two columns?", "Yes. List as many as you like, in the order you want them joined."],
      ["Can I use column names instead of numbers?", "Yes. Use the header name or the column number."],
      ["What if a cell is empty?", "It is skipped, so you do not get an extra separator."],
      ["Where does the new column go?", "It takes the place of the first of the joined columns. If you keep the originals, it comes right after that one."],
    ],
  },
  "csv-to-tsv": {
    faq: [
      ["Does it handle commas inside quoted values?", "Yes. The CSV is parsed properly, so quoted commas stay inside their value."],
      ["Can it read a semicolon CSV?", "Yes. Commas, semicolons, tabs and pipes are detected for you."],
      ["What if it picks the wrong separator?", "Open More settings and choose the one your file uses."],
      ["Is anything uploaded?", "No."],
    ],
  },
  "csv-formatter": {
    faq: [
      ["When do I need quotation marks around every value?", "Some programs expect them on every value when you import a file. Choose Around every value for those."],
      ["What is the difference between LF and CRLF?", "LF ends lines with one character, used on Mac and Linux. CRLF uses two, which is the Windows convention."],
      ["Does it change my data?", "Only whitespace around values, if trimming is on, along with quoting and line endings."],
      ["Is the file uploaded?", "No."],
    ],
  },
  "json-schema-generator": {
    faq: [
      ["Which JSON Schema version is used?", "Draft-07, shown in the $schema line when that option is on."],
      ["How accurate is an inferred schema?", "It reflects only the sample you give. It cannot know which fields are optional elsewhere, so review and adjust it."],
      ["Does it mark fields as required?", "Yes. A field that appears in every object of your sample is listed as required. Rules such as minimum values or patterns are yours to add."],
      ["Is my sample uploaded?", "No."],
    ],
  },
  "json-flatten": {
    faq: [
      ["How are arrays flattened?", "Each item gets its position in the key, either as a.0.b or as a[0].b depending on your choice."],
      ["Can I use a different separator?", "Yes. Change Join the keys with to an underscore, a slash or anything else."],
      ["Can I get the nested version back?", "Yes. The JSON Unflatten tool rebuilds nesting from dot-path keys."],
      ["Is the JSON sent to a server?", "No. It stays on your device."],
    ],
  },
  "json-unflatten": {
    faq: [
      ["What input does it need?", "A single JSON object whose keys are paths, for example {\"a.b\": 1, \"a.c\": 2}."],
      ["How does it decide between arrays and objects?", "Numeric path parts such as items.0 are treated as array positions, and other parts become object keys."],
      ["Can it use a separator other than a dot?", "Yes. Change The keys are joined with, for example to a slash or an underscore."],
      ["Does anything get uploaded?", "No, the conversion happens on your device."],
    ],
  },
  "json-escape": {
    faq: [
      ["Which characters get escaped?", "Double quotes, backslashes, line breaks, tabs and other control characters are escaped the way JSON.stringify does it."],
      ["What does writing letters as codes do?", "It turns every accented letter and symbol into a code such as \\u00e9, for systems that only accept plain English letters."],
      ["How do I reverse it?", "Use the JSON Unescape tool to turn an escaped string back into plain text."],
      ["Is my text uploaded?", "No."],
    ],
  },
  "csv-to-sql-insert": {
    faq: [
      ["Which databases are supported?", "PostgreSQL, MySQL, SQLite and Standard SQL. Your choice changes how names and values are written."],
      ["Does the first row become column names?", "Yes. The header row supplies the column names for the table."],
      ["Can I skip the CREATE TABLE statement?", "Yes. Turn off Create the table too if the table already exists."],
      ["Is my CSV uploaded?", "No. The SQL is generated on your device."],
    ],
  },
  "json-to-sql-insert": {
    faq: [
      ["What shape of JSON does it need?", "An array of objects, where each object is a row and its keys are the column names."],
      ["Which databases can I target?", "PostgreSQL, MySQL, SQLite and Standard SQL, chosen under Database."],
      ["Can I insert many rows at once?", "Yes. Rows in each INSERT, under More settings, sets how many rows go into one statement."],
      ["Does my JSON leave my device?", "No."],
    ],
  },
  "mock-csv-generator": {
    intro: "List your columns as name:type, one per line, and get a CSV with as many made-up rows as you ask for. A seed makes the file come out the same every time. It is made on your device.",
    faq: [
      ["Does the CSV include a header row?", "Yes, the column names come from your schema."],
      ["Can I get semicolons or tabs?", "Yes. Open More settings and change Separate columns with."],
      ["Is the data real?", "No. All values are generated and made up."],
      ["Why use a seed?", "The same seed and schema give identical rows, which keeps tests repeatable."],
    ],
  },
  "csv-to-excel": {
    keyword: "csv to excel", more: ["csv to xlsx","convert csv to excel","open csv in excel","keep leading zeros"],
    title: "CSV to Excel: Convert to XLSX, Zeros Kept", desc: "Turn a CSV into an Excel file with a bold header and tidy column widths. Zip codes and phone numbers keep their leading zeros. No upload.",
    h1: "Convert a CSV to an Excel file",
    intro: "Opening a CSV in Excel can remove the zeros at the start of zip codes and phone numbers. Convert it here and they stay. The Excel file has sensible column widths and a header row that stays in view.",
    faq: [
      ["Why do my zip codes stay intact?", "Values that start with a zero are saved as text, so Excel does not shorten them."],
      ["Does it work with semicolons or tabs?", "Yes. The separator is detected for you, and you can choose it yourself under More settings."],
      ["How many rows can it take?", "Up to a million rows, but only the first 5 MB of an opened file is loaded. Split a larger file first."],
      ["Is my data uploaded?", "No. The Excel file is made on your device."],
    ],
    related: ["excel-to-csv","csv-cleaner","json-to-csv","csv-transpose"],
  },
  "excel-to-csv": {
    keyword: "excel to csv", more: ["xlsx to csv","convert excel to csv","export every sheet","spreadsheet to csv"],
    title: "Excel to CSV: Save Every Sheet from an XLSX", desc: "Turn an .xlsx file into CSV, with one file for each sheet. Dates stay dates and formulas become their results. Read on your device, no upload.",
    h1: "Convert an Excel file to CSV",
    intro: "Drop an Excel file and get a CSV for every sheet in it, or only for the first one. Dates are written as dates, and formulas are saved as the result Excel last showed. You do not need Excel.",
    faq: [
      ["Can it open old .xls files?", "No. Open the file in Excel or LibreOffice and save it as .xlsx first."],
      ["What happens to formulas and formatting?", "You get the saved result of each formula. Colours, fonts and charts are not part of a CSV."],
      ["What if my workbook has several sheets?", "Each sheet becomes its own CSV, and you can download them together as a ZIP."],
      ["Is my spreadsheet uploaded?", "No. It is read on your device."],
    ],
    related: ["csv-to-excel","csv-to-json","csv-cleaner","csv-delimiter-converter"],
  },
  "csv-compare": {
    keyword: "compare two csv files", more: ["csv diff","compare spreadsheets","find changed rows","csv difference"],
    title: "Compare Two CSV Files and See What Changed", desc: "Find the rows that were added, removed or changed between an old and a new CSV. Rows are matched by ID, so their order does not matter.",
    h1: "Compare two CSV files",
    intro: "Drop an old and a new version of the same table and see which rows were added, removed or changed. Rows are matched by a column such as an ID or an email, so sorting the file does not count as a change.",
    faq: [
      ["Which file goes first?", "The old one. If the result looks the wrong way round, remove both files and add the old one first."],
      ["Which column should I use to match rows?", "One that is different on every row, such as an ID or an email. If one column is not enough, name several with commas between them."],
      ["Can I download the changes?", "Yes. If anything differs, you can download a CSV that lists every added, removed and changed row."],
      ["Can I compare Excel files?", "Not directly. Turn them into CSV with Excel to CSV first."],
      ["Are my files uploaded?", "No. They are compared on your device."],
    ],
    related: ["csv-join","duplicate-row-finder","excel-to-csv","csv-validator"],
  },
  "csv-transpose": {
    keyword: "transpose csv", more: ["rows to columns","columns to rows","flip a table","swap rows and columns"],
    title: "Transpose CSV: Swap Rows and Columns", desc: "Flip a table on its side so rows become columns and columns become rows. Paste a CSV, check the preview and copy or download it.",
    h1: "Swap the rows and columns of a table",
    intro: "Paste a table and get it back on its side: the first row becomes the first column, and so on. You can check the result in a preview before you copy it or download it as a CSV.",
    faq: [
      ["Can I paste cells from Excel or Google Sheets?", "Yes. Copied cells are separated by tabs, and that is detected for you."],
      ["Does it change my values?", "No. Each value only moves to a new place."],
      ["Is this the same as unpivoting?", "No. Transposing turns the whole table. Unpivoting makes one row for each value, which suits pivot tables."],
      ["Is my data uploaded?", "No. The table is flipped on your device."],
    ],
    related: ["csv-unpivot","csv-to-excel","sort-filter-data","csv-cleaner"],
  },
  "csv-unpivot": {
    keyword: "unpivot csv", more: ["wide to long","columns to rows","melt csv","reshape data"],
    title: "Unpivot CSV: Turn a Wide Table into a Long One", desc: "Turn a table with one column per month into one row per month, ready for pivot tables and charts. Choose which columns stay as they are.",
    h1: "Turn columns into rows",
    intro: "Reports often have a column for each month, which is hard to chart or add up. Say which columns should stay, such as the name, and every other column becomes rows with a label and a value.",
    faq: [
      ["Which columns should I keep?", "The ones that describe the row, such as a name or an ID. The first column is kept to begin with."],
      ["Can I turn only some columns into rows?", "Yes. List them under Columns to turn into rows. Columns you do not list in either box are left out."],
      ["What happens to empty cells?", "They are left out. Turn off Leave out empty cells to keep a row for each."],
      ["Is my data uploaded?", "No. The table is reshaped on your device."],
    ],
    related: ["csv-group-by","csv-transpose","csv-charts","csv-to-excel"],
  },
  "csv-group-by": {
    keyword: "csv pivot table", more: ["group by csv","sum by category","summarise csv","subtotals"],
    title: "CSV Group By: Totals and Pivot Tables", desc: "Add up, count or average a column for each group in your CSV, such as sales by region, and spread it by month like a pivot table.",
    h1: "Total a CSV by group",
    intro: "Paste a table and get one row for each group, such as a region or a customer, with its total, count or average. You can also spread the numbers across another column, such as the month, like a pivot table.",
    faq: [
      ["How do I write a calculation?", "Write the column, a colon and what to do with it, such as Sales:sum. You can use sum, avg, min, max, count and distinct, with commas between several."],
      ["What if I leave Work out empty?", "The tool counts the rows in each group."],
      ["Can I group by more than one column?", "Yes. List the columns with commas between them."],
      ["What happens to text in a number column?", "It is left out of sums and averages."],
      ["Is my data uploaded?", "No. The totals are worked out on your device."],
    ],
    related: ["csv-unpivot","csv-charts","sort-filter-data","csv-analyzer"],
  },
  "csv-join": {
    keyword: "join two csv files", more: ["vlookup online","merge csv by column","match two spreadsheets","csv lookup"],
    title: "Join Two CSV Files by a Column, Like VLOOKUP", desc: "Add columns from a second CSV to your main one by matching an ID or email. See how many rows matched. No formulas and no upload.",
    h1: "Join two CSV files by a shared column",
    intro: "Drop your main table and a second file that holds the details you need. Rows are matched by a column such as an email or an ID, and the extra columns are added to your main table. You also see how many rows matched.",
    faq: [
      ["Which file goes first?", "Your main table. The second file is the one values are looked up in."],
      ["What if the column has another name in the second file?", "Type that name under Its name in the second file. Leave it empty if both names are the same."],
      ["What if a value appears twice in the second file?", "The first one is used, and you are told how many repeats there were."],
      ["Can I see only the rows that did not match?", "Yes. Choose Unmatched only under Rows to keep."],
      ["Are my files uploaded?", "No. They are matched on your device."],
    ],
    related: ["csv-compare","column-merger","csv-group-by","excel-to-csv"],
  },
};
