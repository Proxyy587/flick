/** Static export: the same build is the website and the desktop app's frontend. */
export default {
  output: "export",
  distDir: process.env.NEXT_DIST_DIR || ".next",
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ["@gizmobit/core", "@gizmobit/tools", "@gizmobit/workflows"],
  reactStrictMode: true,
  // @siglum/engine (the in-browser TeX) imports a BLAKE3 WASM loader that bundlers cannot resolve; it falls back to a simple hash without it.
  turbopack: { resolveAlias: { "blake3-wasm/browser.js": "./src/lib/stubs/blake3.js", fs: { browser: "./src/lib/stubs/empty.js" }, path: { browser: "./src/lib/stubs/empty.js" }, crypto: { browser: "./src/lib/stubs/empty.js" } } },
  webpack: (config) => { config.resolve.alias = { ...config.resolve.alias, "blake3-wasm/browser.js": new URL("./src/lib/stubs/blake3.js", import.meta.url).pathname }; config.resolve.fallback = { ...config.resolve.fallback, fs: false, path: false, crypto: false }; return config; },
};
