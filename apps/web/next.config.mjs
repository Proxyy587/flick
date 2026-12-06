/** Static export: the same build is the website and the desktop app's frontend. */
export default {
  output: "export",
  distDir: process.env.NEXT_DIST_DIR || ".next",
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ["@gizmobit/core", "@gizmobit/tools", "@gizmobit/workflows"],
  reactStrictMode: true,
};
