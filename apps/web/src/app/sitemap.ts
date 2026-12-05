import type { MetadataRoute } from "next";
import { abs, sitemapRoutes } from "@/lib/seo/site";

export const dynamic = "force-static";
const built = new Date();

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapRoutes().map((r) => ({ url: abs(r.path), lastModified: built, changeFrequency: "monthly", priority: r.path === "/" ? 1 : r.kind === "landing" || r.kind === "hub" ? 0.9 : 0.7 }));
}
