# data  (category: data. Existing: json-to-csv csv-to-json yaml-json json-formatter(developer))
CSV Studio | Profile + clean + sort/filter + export in one pass (summary text and cleaned CSV file); options for trim, dedupe, sort column, filter expression (simple column op value)
JSON Studio | Format, validate, summarise structure, convert to CSV/YAML in one tool
CSV Analyzer | Column types, stats, distributions, outliers
CSV Cleaner | Trim, dedupe, rename, split, drop empty columns
CSV Charts | Bar, line, histogram, scatter, pie as SVG file output (write the SVG yourself, escape labels)
Duplicate Row Finder | Count and remove exact duplicates
Missing Value Analyzer | Empty cells per column
Column Splitter | Split one column by delimiter
Column Merger | Join columns with separator
Sort & Filter Data | Sort by a column, filter rows
JSON Validator | Syntax errors with exact line and column
JSON Viewer | Indented tree view as text
JSON Schema Generator | Infer a schema from sample data
JSON Diff | Compare two JSON documents, key order ignored (two inputs separated by a line "---" or two files)
TSV to CSV | correct quoting
CSV to TSV
CSV Delimiter Converter | comma, semicolon, tab, pipe
CSV Validator | ragged rows, duplicate headers, parse errors
CSV Formatter | normalise quoting, trim, line endings
Statistics Calculator | mean, median, mode, stdev, percentiles, outliers [+utilities,text]
Standard Deviation Calculator | sample and population
Percentile Calculator | quartiles, IQR, P10-P99
JSON Minifier | with size saved [+developer]
JSON Sort Keys | [+developer]
JSON Flatten | dot-path keys [+developer]
JSON Unflatten | [+developer]
JSON Escape | string literal [+developer]
JSON Unescape | [+developer]
JSONPath Tester | $.store.book[*].title, filters ?(@.price<10), slices, recursive descent (write a small evaluator) [+developer]
JSON to TypeScript | interfaces from a sample [+developer]
CSV to SQL INSERT | INSERT + CREATE TABLE [+developer]
JSON to SQL INSERT | [+developer]
Mock Data Generator | users, orders etc. as JSON, CSV, SQL or TypeScript with a seed option [+developer]
Mock JSON Generator | records from a simple schema (name:type per line) [+developer]
Mock CSV Generator | same schema, CSV [+developer]
Notes: reuse parseCsv/serialise helpers from ../developer. Write one shared CSV/JSON helper file data-lib.ts.
