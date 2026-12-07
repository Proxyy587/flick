// The in-browser TeX engine can hash with BLAKE3 (WASM) but falls back to a plain hash when this import fails.
// Bundling the WASM loader breaks the Next build, so it is left out on purpose.
throw new Error("BLAKE3 is not bundled; the engine uses its fallback hash.");
