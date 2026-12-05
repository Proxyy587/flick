// Copies pdf.js standard-font files next to the app so PDFs with un-embedded fonts render offline.
import { cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
const req = createRequire(new URL("../../../packages/tools/package.json", import.meta.url));
const src = join(dirname(req.resolve("pdfjs-dist/package.json")), "standard_fonts");
const dest = new URL("../public/pdfjs/standard_fonts", import.meta.url).pathname;
mkdirSync(dest, { recursive: true }); cpSync(src, dest, { recursive: true });
console.log("pdf.js fonts copied");
