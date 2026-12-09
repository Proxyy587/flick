// Background remover assets, all served from this site: the ONNX Runtime WebAssembly build and two segmentation models (rembg releases: u2netp = U²-Net-P, Apache-2.0; silueta = MIT).
// Models are downloaded once into apps/web/.cache/models (checksum verified), then copied to public/bg. Large models are split in two so every file stays under the 25 MB limit of common static hosts.
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = here("../public/bg"), cache = here("../.cache/models");
mkdirSync(join(out, "ort"), { recursive: true }); mkdirSync(join(out, "models"), { recursive: true }); mkdirSync(cache, { recursive: true });
const ort = here("../node_modules/onnxruntime-web/dist");   // resolves through the pnpm symlink; the package does not export package.json
for (const f of ["ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.mjs"]) copyFileSync(join(ort, f), join(out, "ort", f));

const BASE = "https://github.com/danielgatis/rembg/releases/download/v0.0.0";
const MODELS = [
  { file: "u2netp.onnx", sha: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8", parts: 1 },
  { file: "silueta.onnx", sha: "75da6c8d2f8096ec743d071951be73b4a8bc7b3e51d9a6625d63644f90ffeedb", parts: 2 },
];
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
let failed = false;
for (const m of MODELS) {
  const cached = join(cache, m.file);
  try {
    if (!existsSync(cached) || sha(cached) !== m.sha) {
      console.log(`downloading ${m.file} ...`);
      const r = await fetch(`${BASE}/${m.file}`, { redirect: "follow" }); if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(cached + ".tmp")); renameSync(cached + ".tmp", cached);
      if (sha(cached) !== m.sha) throw new Error("checksum mismatch");
    }
    const bytes = readFileSync(cached);
    if (m.parts === 1) writeFileSync(join(out, "models", m.file), bytes);
    else { const size = Math.ceil(bytes.length / m.parts); for (let i = 0; i < m.parts; i++) writeFileSync(join(out, "models", `${m.file}.${i}`), bytes.subarray(i * size, (i + 1) * size)); }
  } catch (e) { failed = true; console.warn(`bg: could not prepare ${m.file}: ${e.message}`); }
}
if (failed && process.env.REQUIRE_MODELS) process.exit(1);
console.log(failed ? "bg assets: runtime copied, MODELS MISSING (the background remover will not work in this build)" : "bg assets copied");
