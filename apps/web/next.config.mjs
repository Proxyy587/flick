if (!process.env.NEXT_PUBLIC_SITE_URL) console.warn("\n[seo] NEXT_PUBLIC_SITE_URL is not set: canonical links, the sitemap and structured data will point at https://flick.example. Set it to the real https:// origin before deploying.\n");
/** Static export: the same build is the website and the desktop app's frontend. */
export default {
  output: "export",
  distDir: process.env.NEXT_DIST_DIR || ".next",
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ["@gizmobit/core", "@gizmobit/tools", "@gizmobit/workflows"],
  reactStrictMode: true,
};
