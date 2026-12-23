import type { MetadataRoute } from "next";
import { abs, sitemapRoutes } from "@/lib/seo/site";
import { popularRank } from "@/lib/popular";
import dates from "@/lib/seo/lastmod.json";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapRoutes().map((r) => ({ url: abs(r.path), lastModified: (dates as unknown as Record<string, [string, string]>)[r.path]?.[1], priority: r.path === "/" ? 1 : r.kind === "landing" || r.kind === "hub" ? 0.9 : r.kind === "category" || r.path === "/tools/" ? 0.8 : r.kind === "tool" && popularRank(r.path.split("/")[2] ?? "") < 40 ? 0.8 : r.kind === "tool" ? 0.6 : 0.5 }));
}
