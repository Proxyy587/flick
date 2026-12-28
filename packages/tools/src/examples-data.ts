import type { ToolExample } from "@flick/core";

/** "Try an example" content for every tool, kept in one place so it is easy to review. Each runs in src/examples.test.ts. */
const JSON_DOC = JSON.stringify({ name: "Flick", version: "1.2.0", private: false, tags: ["tools", "offline"], author: { name: "Ada", email: "ada@example.com" }, scripts: [{ id: 1, cmd: "build" }, { id: 2, cmd: "test" }] }, null, 2);
const JSON_ARR = JSON.stringify([{ id: 1, name: "Ada", city: "Lisbon", score: 91 }, { id: 2, name: "Lin", city: "Taipei", score: 84 }, { id: 3, name: "Sam", city: "Austin", score: 77 }], null, 2);
const JSON_B = JSON.stringify({ name: "Flick", version: "1.3.0", private: false, tags: ["tools", "desktop"], author: { name: "Ada", email: "ada@example.com" } }, null, 2);
const CSV = "name,role,city,score\nAda,design,Lisbon,91\nLin,engineering,Taipei,84\nSam,support,Austin,77\nMo,engineering,Cairo,88\nAda,design,Lisbon,91\n";
const CSV_NUM = "month,visits,signups\nJan,1200,80\nFeb,1500,110\nMar,1350,95\nApr,1900,160\nMay,2100,175\n";
const PROSE = "Flick runs every tool on your own device. Nothing is uploaded, so your files stay private. Open a tool, drop a file, and the result appears in seconds. It is fast, it is free, and it works offline too! Email hello@example.com or ada@example.org, call +1 415 555 0132, or visit https://example.com/tools?utm_source=news&utm_medium=email&ref=7 for more. Follow #opensource and #privacy, thanks @gizmobit and @ada_dev. We shipped 12 tools in 2026, 3.5 per week.";
const MD = "# Flick\n\nA **fast** toolbox that works *offline*.\n\n## Features\n\n* Runs on your device\n* No uploads\n* Free and open source\n\n### Install\n\n1. Download the app\n2. Open a file\n\n> Privacy first.\n\n```js\nconsole.log(\"hello\");\n```\n\nSee [the site](https://example.com) and ![logo](https://example.com/logo.png).\n";
const HTML = "<!doctype html><html><head><title>Demo</title><style>body{margin:0;color:#333}h1{font-size:2rem}</style></head><body><!-- greeting --><h1>Hello, world</h1><p>This is a <strong>demo</strong> page with a <a href=\"https://example.com\">link</a>.</p><ul><li>One</li><li>Two</li></ul><script>alert(1)</script></body></html>";
const CSS = "/* theme */ body{margin:0;font:16px/1.5 system-ui;color:#222}.card{padding:16px;border:1px solid #ddd;border-radius:8px}.card:hover{box-shadow:0 2px 8px rgba(0,0,0,.15)}@media (max-width:600px){.card{padding:8px}}";
const SVG = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"120\" height=\"80\" viewBox=\"0 0 120 80\"><!-- editor data --><title>Demo</title><rect id=\"bg\" x=\"0.000\" y=\"0.000\" width=\"120\" height=\"80\" fill=\"#fde68a\"/><circle cx=\"60.0000\" cy=\"40.0000\" r=\"22.5000\" fill=\"#f97316\"/></svg>";
const SQL = "select u.id, u.name, count(o.id) as orders from users u left join orders o on o.user_id = u.id where u.active = 1 and o.created_at > '2026-01-01' group by u.id, u.name order by orders desc limit 10;";
const XML = "<?xml version=\"1.0\"?><catalog><book id=\"1\"><title>Dune</title><price>9.99</price></book><book id=\"2\"><title>Emma</title><price>7.50</price></book></catalog>";
const YAML = "name: flick\nversion: 1.2.0\nfeatures:\n  - offline\n  - private\nauthor:\n  name: Ada\n  email: ada@example.com\n";
const JWT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSIsImlhdCI6MTUxNjIzOTAyMn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
const LINES = "banana\napple\ncherry\napple\n\nDate\nbanana\nelderberry\n";
const NAMES = "hello world example\nthe quick brown fox\nuser_profile_page\nAPI response code";
const INVOICE_ITEMS = "Design work | 10 | 85.00\nHosting (annual) | 1 | 240.00\nStock photos | 4 | 12.50";
const REQ = "POST https://api.example.com/items\nContent-Type: application/json\nAuthorization: Bearer TOKEN\n\n{\"name\":\"Widget\",\"qty\":3}";
const SHORT_LIST = "12\n7\n19\n7\n3\n25\n14\n8";
const DATES2 = "2026-01-15\n2026-03-01";
const NUMS = "12, 7, 19, 7, 3, 25, 14, 8, 30, 41";

const t = (text: string, options?: ToolExample["options"]): ToolExample => ({ text, ...(options ? { options } : {}) });
const same = (ids: string[], ex: ToolExample, into: Record<string, ToolExample>) => { for (const id of ids) into[id] = ex; };

export const EXAMPLES: Record<string, ToolExample> = {};
const E = EXAMPLES;

// --- Developer / data
same(["json-formatter", "json-validator", "json-viewer", "json-minifier", "json-sort-keys", "json-flatten", "json-schema-generator", "json-to-typescript", "json-studio", "jsonpath-tester"], t(JSON_DOC), E);
E["jsonpath-tester"] = t(JSON_DOC, { path: "$.scripts[*].cmd" });
same(["json-to-csv", "json-to-sql-insert"], t(JSON_ARR), E);
same(["csv-to-json", "csv-to-sql-insert", "csv-studio", "csv-analyzer", "csv-cleaner", "duplicate-row-finder", "missing-value-analyzer", "csv-to-tsv", "csv-delimiter-converter", "csv-validator", "csv-formatter", "sort-filter-data", "sql-insert-generator"], t(CSV), E);
E["csv-charts"] = t(CSV_NUM, { type: "bar", x: "month", y: "visits" });
E["column-splitter"] = t("name,full\nAda,Ada Lovelace\nLin,Lin Chen\n", { column: "2", by: " " });
E["column-merger"] = t("first,last,city\nAda,Lovelace,London\nLin,Chen,Taipei\n", { columns: "1,2" });
E["tsv-to-csv"] = t("name\trole\tcity\nAda\tdesign\tLisbon\nLin\tengineering\tTaipei\n");
E["json-unflatten"] = t(JSON.stringify({ "user.name": "Ada", "user.langs.0": "en", "user.langs.1": "pt", "ok": true }));
E["json-escape"] = t("Line one\nShe said \"hi\"\tand left.");
E["json-unescape"] = t("Line one\\nShe said \\\"hi\\\"\\tand left.");
E["json-diff"] = t(`${JSON_DOC}\n---\n${JSON_B}`);
E["base64"] = t("Hello, Flick! Ünïcode works too.");
E["base64-decoder"] = t("SGVsbG8sIEdpem1vYml0ISBVbmljb2RlIHdvcmtzIHRvby4=");
E["url-encoder"] = t("https://example.com/search?q=tools & more&lang=pt-BR");
E["url-decoder"] = t("https://example.com/search?q=tools%20%26%20more&lang=pt-BR");
E["html-entities"] = t("<p class=\"x\">Fish & Chips © 2026</p>");
E["html-encoder"] = t("<p class=\"x\">Fish & Chips</p>");
E["html-decoder"] = t("&lt;p&gt;Fish &amp; Chips &copy; 2026&lt;/p&gt;");
E["hash-generator"] = t("Hello, Flick");
E["jwt-decoder"] = t(JWT);
E["token-inspector"] = t(JWT);
E["jwt-signer"] = t(JSON.stringify({ sub: "42", name: "Ada" }), { key: "demo-secret-change-me", iat: true, expMinutes: 60 });
E["regex-tester"] = t("Order #123 shipped on 2026-01-15 to ada@example.com.\nOrder #456 shipped on 2026-02-03 to lin@example.org.", { pattern: "\\d{4}-\\d{2}-\\d{2}", flags: "g" });
E["regex-patterns"] = t("Contact ada@example.com or lin@example.org today.");
E["regex-escape"] = t("price (USD) [5.00] * 2 + tax? ^start$");
E["regex-splitter"] = t("red, green,blue,  yellow");
E["regex-match-extractor"] = t("Room 12 has 4 beds; room 7 has 2 beds.");
E["timestamp-converter"] = t("1700000000");
E["text-diff"] = t("The quick brown fox\njumps over\nthe lazy dog\n===\nThe quick red fox\njumps over\nthe sleepy dog\nand runs away");
E["markdown-diff"] = t("# Title\n\nFirst paragraph.\n\n- one\n- two\n---\n# Title\n\nFirst paragraph, edited.\n\n- one\n- two\n- three");
E["yaml-json"] = t(YAML);
E["yaml-formatter"] = t(YAML);
E["sql-formatter"] = t(SQL);
E["sql-minifier"] = t("SELECT id,\n       name -- the name\nFROM   users\nWHERE  active = 1;\n");
E["xml-formatter"] = t(XML);
E["xml-validator"] = t(XML);
E["cron-expression-helper"] = t("*/15 9-17 * * 1-5");
E["http-status-codes"] = t("404");
E["mime-type-lookup"] = t("pdf");
E["user-agent-inspector"] = t("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15");
E["hex-encoder"] = t("Hello, Flick");
E["hex-decoder"] = t("48 65 6c 6c 6f 2c 20 47 69 7a 6d 6f 62 69 74");
E["text-binary-converter"] = t("Hi!");
E["text-ascii-codes"] = t("Hello");
E["text-octal-converter"] = t("Hello");
E["unicode-escape-converter"] = t("Café ☕ naïve 日本語");
E["text-unicode-code-points"] = t("Aé☕");
E["base32-encode-decode"] = t("Hello, Flick");
E["rot13"] = t("Hello, Flick!");
E["morse-code-translator"] = t("SOS HELP");
E["unicode-character-inspector"] = t("Aé☕😀");
E["url-parser"] = t("https://user@example.com:8080/path/to/page?id=42&tag=a&tag=b#section-2");
E["url-cleaner"] = t("https://example.com/post?id=7&utm_source=news&utm_medium=email&fbclid=abc123\nhttps://example.org/?gclid=zz&page=2");
E["utm-cleaner"] = E["url-cleaner"]!;
E["query-string-builder"] = t("q=blue shoes\nsort=price asc\npage=2", { base: "https://example.com/search" });
E["query-string-parser"] = t("https://example.com/search?q=blue%20shoes&sort=price&page=2");
E["utm-link-builder"] = t("https://example.com/landing", { source: "newsletter", medium: "email", campaign: "spring_sale" });
E["curl-converter"] = t("curl -X POST https://api.example.com/items -H 'Content-Type: application/json' -d '{\"name\":\"Widget\"}'");
same(["curl-generator", "fetch-code-generator", "axios-code-generator", "httpie-command-generator"], t(REQ), E);
E["http-headers-reference"] = t("cache");
E["git-command-reference"] = t("undo");
E["ascii-table"] = t("A");
E["gitignore-generator"] = t("");
E["conventional-commit-builder"] = t("add dark mode toggle to settings", { type: "feat", scope: "ui" });
E["git-branch-name-generator"] = t("Fix login redirect loop on Safari", { ticket: "ENG-482" });
E["semver-calculator"] = t("1.2.3\n1.10.0");
E["semver-parser"] = t("2.4.1-beta.3+build.45");
E["github-url-parser"] = t("https://github.com/vercel/next.js/blob/canary/packages/next/package.json");
E["sql-in-clause-generator"] = t("12\n7\n19\n7\n3");
E["chmod-calculator"] = t("755");
E["html-formatter"] = t(HTML);
E["html-minifier"] = t(HTML);
E["css-formatter"] = t(CSS);
E["css-minifier"] = t(CSS);
E["subnet-cidr-calculator"] = t("192.168.10.77/24");
E["subnet-splitter"] = t("10.0.0.0/24", { parts: 4 });
E["ip-range-to-cidr"] = t("192.168.1.10 - 192.168.1.200");
E["ipv6-calculator"] = t("2001:db8:0:0:0:0:0:1");
E["ip-address-converter"] = t("192.168.1.1");
E["encrypt-text"] = t("Meet at the old bridge at noon.", { password: "demo-password-123" });
E["decrypt-text"] = t("AaZbaBLjvkB0WYV0OX4Z9FMl3ZMdO/T5aIAj4xqqmbwVHXQNuoWXIRGQKufFfg/FI0yhEkpE23Iv+CLn+BRUXtsqdusgOzuXsWlt+A==", { password: "demo-password-123" });
E["totp-generator"] = t("JBSWY3DPEHPK3PXP", { at: "2026-01-15T10:30:00Z" });
E["unit-converter"] = t("42.195", { kind: "length", from: "km", to: "mi" });
E["number-base-converter"] = t("255", { from: "10" });
E["color-converter"] = t("#3b82f6");
E["aspect-ratio-calculator"] = t("1920x1080", { newWidth: 1280 });
E["color-blindness-simulator"] = t("#e11d48\n#16a34a\n#2563eb\n#f59e0b");
E["svg-viewer"] = t(SVG);
E["svg-optimizer"] = t(SVG);
E["svg-inspector"] = t(SVG);
E["svg-to-png"] = t(SVG, { width: 480 });

// --- Text
same(["case-converter", "camelcase-converter", "pascalcase-converter", "snakecase-converter", "kebabcase-converter", "constant-case-converter", "dotcase-converter", "pathcase-converter", "slug-generator", "title-case-converter", "sentence-case-converter", "lowercase-converter", "uppercase-converter"], t(NAMES), E);
E["slug-generator"] = t("Hello, World! Ünïcode & Café Tips\nTen Tips for Faster Builds (2026)");
same(["word-counter", "text-analyzer", "character-counter", "reading-time-calculator", "sentence-counter", "paragraph-counter", "line-counter", "duplicate-word-finder", "text-cleaner", "whitespace-visualizer", "remove-extra-spaces", "trim-whitespace", "smart-quotes-to-straight", "fancy-text-generator", "bold-text-generator", "italic-text-generator", "cursive-text-generator", "strikethrough-text", "upside-down-text", "small-caps-text", "bubble-text", "text-to-pdf", "social-character-counter", "caption-formatter", "line-break-formatter", "thread-splitter", "text-redactor", "extract-numbers"], t(PROSE), E);
E["whitespace-visualizer"] = t("Tab\there,  two  spaces, non-breaking space, zero​width.");
E["remove-extra-spaces"] = t("Too    many     spaces   here,\tand a tab.   ");
E["trim-whitespace"] = t("   indented line   \n\t tabbed line\t \nclean line");
E["smart-quotes-to-straight"] = t("“Hello,” she said — it’s ‘fine’.");
E["duplicate-word-finder"] = t("This is is a test of the the system. The system should find the repeated words, and the words repeat repeat often. The system, the system, the system.");
E["repeated-phrase-finder"] = t("to be or not to be, that is the question. to be or not to be is what he asked, and to be or not to be again.");
E["text-cleaner"] = t("  banana \n\n\n apple\nApple \n  banana \n\ncherry  ");
E["fancy-text-generator"] = t("Hello World");
for (const id of ["bold-text-generator", "italic-text-generator", "cursive-text-generator", "strikethrough-text", "upside-down-text", "small-caps-text", "bubble-text"]) E[id] = t("Hello World");
E["fancy-text-to-plain-text"] = t("𝐇𝐞𝐥𝐥𝐨 𝐖𝐨𝐫𝐥𝐝 𝓖𝓲𝔃𝓶𝓸");
E["caption-formatter"] = t("New drop today!\n\nLink in bio\n#launch   #newdrop #Launch");
E["line-break-formatter"] = t("First line\n\nSecond paragraph\n\n\nThird paragraph");
E["hashtag-formatter"] = t("open source, web design  #dev tools\nmachine learning");
E["thread-splitter"] = t(`${PROSE} ${PROSE} ${PROSE}`);
E["text-redactor"] = t("Contact Ada Lovelace at ada@example.com or +1 415 555 0132. Card 4111 1111 1111 1111.", { names: "Ada Lovelace" });
E["extract-numbers"] = t("Order 66 cost $19.99 plus 3 items at 2.5kg, ship by 2026.");
same(["extract-emails", "extract-urls", "extract-hashtags", "extract-mentions", "extract-phone-numbers"], t(PROSE), E);
same(["sort-lines", "remove-duplicate-lines", "remove-empty-lines", "reverse-lines", "shuffle-lines", "line-numbers"], t(LINES), E);
E["find-replace"] = t("The cat sat on the mat. The cat ran.", { find: "cat", replace: "dog" });
E["markdown-editor"] = t(MD);
E["markdown-preview"] = t(MD);
E["markdown-to-html"] = t(MD);
E["markdown-to-pdf"] = t(MD);
E["markdown-toc-generator"] = t(MD);
E["markdown-link-extractor"] = t(MD);
E["markdown-formatter"] = t("Title\n=====\n\n*  one\n*  two\n\n\n\n##Sub heading\n+ item");
E["html-to-markdown"] = t(HTML);
E["html-to-pdf"] = t(HTML);
E["strip-html-tags"] = t(HTML);
E["lorem-ipsum-generator"] = { options: { unit: "paragraphs", count: 2 } };

// --- Design / CSS
E["color-picker"] = t("#f97316", { color: "#f97316" });
E["palette-generator"] = t("#3b82f6");
E["css-gradient-generator"] = t("");
E["contrast-checker"] = t("", { fg: "#767676", bg: "#ffffff" });
E["font-pairing"] = t("");
E["px-rem-em-converter"] = t("16\n24\n1.5rem\n12pt");
E["viewport-unit-calculator"] = t("50vw\n100vh\n320px");
E["pixel-grid-calculator"] = t("13\n30\n45px");
E["golden-ratio-calculator"] = t("100");
E["dpi-print-size"] = t("3000x2000", { dpi: 300 });

// --- Business / calculators with text
for (const id of ["receipt-generator", "quote-generator", "simple-bill-generator", "expense-report-generator", "packing-slip-generator", "timesheet-to-invoice", "purchase-order-generator", "proforma-invoice-generator", "credit-note-generator"]) E[id] = t(INVOICE_ITEMS);
E["unit-price-comparison"] = t("Brand A, 3.20, 500g\nBrand B, 5.10, 1kg\nBrand C, 2.00, 250g");
E["average-calculator"] = t(NUMS);
E["statistics-calculator"] = t(NUMS);
E["standard-deviation-calculator"] = t(NUMS);
E["percentile-calculator"] = t(NUMS);
E["weighted-average-calculator"] = t("90, 30\n75, 20\n82, 50");
E["prime-number-checker"] = t("97\n1000003\n561");
E["gcd-lcm-calculator"] = t("48\n180");
E["factorial-calculator"] = t("20");
E["roman-numeral-converter"] = t("2026\nXLII\n1994");
E["number-to-words-converter"] = t("1234567.89\n-42");
E["amount-in-words-cheque-writer"] = t("1234.56");
for (const [id, v] of [["length-converter", "5\n10\n42.195"], ["weight-converter", "70\n150\n2.5"], ["temperature-converter", "0\n36.6\n100"], ["speed-converter", "100\n60\n343"], ["area-converter", "50\n120\n1000"], ["volume-converter", "1\n3.5\n20"], ["bytes-converter", "1\n256\n1024"]] as const) E[id] = t(v);
E["scientific-calculator"] = t("sin(30) + 2^10 / sqrt(16)\n5! + log(1000)");
E["scientific-calculator-pro"] = t("x = 5\nx^2 + sin(30) * 4\nnCr(10, 3)");
E["time-calculator"] = t("09:45");
E["date-difference"] = t(DATES2);
E["time-zone-converter"] = t("2026-03-10 09:00");
E["world-clock"] = t("New York, London, Tokyo, Kolkata");
E["qr-code-generator"] = t("https://example.com/hello");
E["wifi-qr-code"] = t("CafeGuest", { password: "espresso2026" });
E["contact-qr-code"] = t("Ada Lovelace", { phone: "+14155550132", email: "ada@example.com" });
E["barcode-generator"] = t("GIZMO-2026");
E["ean-13-barcode"] = t("590123412345");
E["upc-a-barcode"] = t("03600029145");
E["week-number"] = t("2026-01-15");
E["iso-8601-formatter"] = t("2026-01-15 10:30");
E["relative-time"] = t("2026-01-10", { now: "2026-01-15T12:00:00Z" });
E["countdown"] = t("2026-12-31", { now: "2026-12-06T12:00:00Z" });
E["duration-calculator"] = t("1h 30m + 45m\n2:20:00 - PT45M");
E["working-days-calculator"] = t("2026-01-01\n2026-01-31");
E["add-subtract-days"] = t("2026-01-15");
E["random-number-generator"] = { options: { min: 1, max: 50, count: 6, unique: true, sorted: true } };
E["random-picker"] = t("Ada\nLin\nSam\nMo\nPriya", { count: 2 });
E["dice-roller-coin-flip"] = t("2d6+3");
E["random-name-generator"] = { options: { count: 6 } };
E["random-color-generator"] = { options: { count: 5 } };
E["text-redactor"] = E["text-redactor"]!;
E["audio-tone-generator"] = { options: { seconds: 2 } };
E["white-pink-brown-noise"] = { options: { seconds: 2 } };
E["audio-frequency-sweep"] = { options: { seconds: 2 } };
E["binaural-beats-generator"] = { options: { seconds: 3 } };
E["dtmf-tone-generator"] = t("555-0132");
E["metronome-click-track"] = { options: { bars: 2 } };
E["ratio-calculator"] = t("8:12");
E["favicon-generator"] = { file: "png" };
E["hex-viewer"] = t("Hello, Flick! 0123456789");
E["file-size-analyzer"] = t("2048 photos/a.jpg\n5242880 photos/b.png\n1048576 docs/report.pdf\n300 docs/notes.txt\n734003200 video/clip.mp4");
E["social-image-maker"] = t("Ship faster with Flick");
for (const id of ["instagram-post-maker", "instagram-story-maker", "x-post-image-maker", "x-header-maker", "linkedin-post-image-maker", "linkedin-banner-maker", "youtube-thumbnail-maker", "youtube-banner-maker", "open-graph-image-maker"]) E[id] = t("Ship faster with Flick");
E["code-to-image"] = t("function greet(name) {\n  return `Hello, ${name}!`;\n}\nconsole.log(greet(\"Ada\"));", { lang: "js" });
E["passphrase-generator"] = {};
E["password-generator"] = {};
E["image-compressor"] = { file: "jpeg-photo" };
E["text-binary-converter"] = t("Hi!");

import type { ExampleFileKind, ToolDefinition } from "@flick/core";

function kindFor(t: ToolDefinition): ExampleFileKind | undefined {
  const m = t.accepts.mime ?? [];
  const has = (s: string) => m.some((x) => x.startsWith(s));
  if (has("application/pdf")) return "pdf";
  if (m.length === 1 && m[0] === "image/gif") return "gif";
  if (m.length === 1 && m[0] === "image/jpeg") return t.needsBrowser ? "jpeg-photo" : "jpeg";
  if (has("image/")) return "png";
  if (has("audio/")) return "wav";
  if (has("video/")) return undefined;
  if (has("application/zip")) return "zip";
  if (has("text/csv")) return "csv";
  if (has("application/json")) return "json";
  if (has("text/") || has("*/*")) return "text";
  return undefined;
}

/** Tools that declared a text box but only read their options: they run with no input, so the page shows "Generate" instead of a disabled Run button. */
const OPTIONS_ONLY = new Set(["box-shadow-generator", "border-radius-generator", "type-scale-generator", "spacing-scale-generator", "text-shadow-generator", "glassmorphism-generator", "neumorphism-generator", "neo-brutalism-generator", "css-button-generator", "css-blob-generator", "css-noise-generator", "css-clamp-generator", "responsive-font-calculator", "css-pattern-generator", "profit-margin-calculator", "markup-calculator", "break-even-calculator", "revenue-calculator", "commission-calculator", "hourly-annual-salary", "roi-calculator", "roas-calculator", "conversion-rate-calculator", "ctr-calculator", "cpm-calculator", "cpc-calculator", "freelance-rate-calculator"]);

/** Give every tool its example: the hand-written one, else a sample file by type, else (input-free tools) just the defaults. */
export function withExamples(tools: ToolDefinition[]): ToolDefinition[] {
  return tools.map((t0) => {
    const t = OPTIONS_ONLY.has(t0.id) ? { ...t0, accepts: { ...t0.accepts, text: false }, example: t0.example ?? {} } : t0;
    if (t.id === "file-joiner") return t; // needs parts named .001, .002: the splitter tool makes them
    if (t.id === "font-preview") return t; // needs a real font file; there is no sample font
    if (t.example) return t;
    const own = EXAMPLES[t.id];
    if (own) return { ...t, example: own };
    if (t.accepts.text) return t;
    const k = kindFor(t);
    if (k) return { ...t, example: { file: (t.accepts.min ?? 1) > 1 ? Array(t.accepts.min).fill(k) as ExampleFileKind[] : k } };
    if (!(t.accepts.mime ?? []).length) return { ...t, example: {} };
    return t;
  });
}

Object.assign(EXAMPLES, {
  "pdf-reorder-pages": { file: "pdf", options: { order: "3,1,2" } },
  "pdf-protect": { file: "pdf", options: { password: "open-sesame" } },
  "pdf-repair": { file: "pdf" },
  "pdf-compress": { file: "pdf", options: { level: "recommended" } },
  "pdf-delete-pages": { file: "pdf", options: { pages: "2" } },
  "pdf-remove-page-range": { file: "pdf", options: { ranges: "2-3" } },
  "pdf-page-organizer": { file: "pdf", options: { spec: "3,1,2" } },
  "pdf-studio": { file: "pdf", options: { watermark: "DRAFT", stamp: "APPROVED" } },
  "pdf-editor": { file: "pdf", options: { text: "Reviewed by Ada", pages: "1" } },
  "pdf-sign": { file: "pdf", options: { name: "Ada Lovelace" } },
  "pdf-flatten-form": { file: "pdf-form" },
  "exif-viewer": { file: "jpeg" },
  "exif-remover": { file: "jpeg" },
  "gif-frame-extractor": { file: "gif" },
  "encrypt-file": { file: "text", options: { password: "demo-password-123" } },
  "decrypt-file": { file: "enc", options: { password: "demo-password-123" } },
} satisfies Record<string, ToolExample>);

Object.assign(EXAMPLES, {
  "meme-generator": { file: "png", options: { top: "WHEN THE TOOL", bottom: "JUST WORKS" } },
  "add-caption-to-image": { file: "png", options: { text: "A sample caption" } },
  "add-text-to-image": { file: "png", options: { text: "Hello, Flick" } },
  "pdf-redact": { file: "pdf", options: { terms: "Sample" } },
  "app-icon-generator": { file: "png-large" },
} satisfies Record<string, ToolExample>);

Object.assign(EXAMPLES, {
  "remove-line-breaks": { text: "This sentence was copied from a PDF\nand it broke into short lines\nwhere nobody wanted a break.\n\nA second paragraph\nstarts here." },
  "reverse-text": { text: "Hello, Flick! 👋 Reverse me." },
  "text-repeater": { text: "ha", options: { times: 5, sep: "none" } },
  "pan-validator": { text: "ABCPE1234F\nAAACR5055K\nabcde12345\nABCZE1234F" },
  "gstin-validator": { text: "27AAPFU0939F1ZV\n29ABCPE1234F1Z7\n27AAPFU0939F1ZX" },
  "luhn-checker": { text: "4111 1111 1111 1111\n5555 5555 5555 4444\n4111 1111 1111 1112" },
  "gst-calculator": { options: { amount: 1180, rate: "18", mode: "remove", interstate: false } },
  "hra-calculator": { options: { basic: 600000, hra: 240000, rent: 180000, metro: true } },
});

Object.assign(EXAMPLES, {
  "aadhaar-validator": { text: "2987 6543 2101\n1234 5678 9012" },
  "iban-validator": { text: "GB82 WEST 1234 5698 7654 32\nDE89 3704 0044 0532 0130 00\nGB82 WEST 1234 5698 7654 33" },
  "isbn-validator": { text: "978-0-306-40615-7\n0-306-40615-2\n080442957X" },
  "indian-number-format": { text: "1234567\n100000\n123456789.50\n999" },
  "word-frequency-counter": { text: "The quick brown fox jumps over the lazy dog. The dog sleeps; the fox runs.", options: { skipCommon: true } },
  "palindrome-checker": { text: "A man, a plan, a canal: Panama\nHello\nNever odd or even" },
  "day-of-week-finder": { text: "25/12/2026\n29/02/2024\n15/08/1947" },
  "csv-to-markdown-table": { text: "Name,Role,City\nAsha,Designer,Pune\nRavi,Engineer,Delhi" },
  "add-prefix-suffix-to-lines": { text: "apples\nbananas\ncherries", options: { prefix: "{n}. ", suffix: ";" } },
  "lines-to-comma-list": { text: "apple\nbanana\ncherry", options: { quote: "single", wrap: "()" } },
});
