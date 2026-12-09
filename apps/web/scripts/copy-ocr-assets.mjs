// Copies the OCR engine (tesseract.js worker + WebAssembly core) and the language models next to the app, so OCR runs fully offline and the page never calls a third-party host.
import { cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const req = createRequire(import.meta.url);
const dest = fileURLToPath(new URL("../public/ocr", import.meta.url));
const pkg = (n) => dirname(req.resolve(`${n}/package.json`));
mkdirSync(join(dest, "core"), { recursive: true }); mkdirSync(join(dest, "lang"), { recursive: true });
cpSync(join(pkg("tesseract.js"), "dist/worker.min.js"), join(dest, "worker.min.js"));
// Only the LSTM builds are used: relaxed SIMD, plain SIMD and no SIMD (old browsers); tesseract.js picks the best one the browser supports.
for (const f of ["tesseract-core-relaxedsimd-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-lstm.wasm.js"]) cpSync(join(pkg("tesseract.js-core"), f), join(dest, "core", f));
let n = 0;
for (const code of ["eng","ara","ben","chi_sim","nld","fra","deu","guj","hin","ind","ita","jpn","kan","kor","mal","mar","pan","pol","por","rus","spa","tam","tel","tur","urd","vie"]) {
  const src = join(dirname(req.resolve(`@tesseract.js-data/${code}/package.json`)), "4.0.0_best_int", `${code}.traineddata.gz`);
  cpSync(src, join(dest, "lang", `${code}.traineddata.gz`)); n++;
}
console.log(`ocr assets copied (${n} languages)`);
