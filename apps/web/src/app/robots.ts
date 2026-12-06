import type { MetadataRoute } from "next";
import { abs } from "@/lib/seo/site";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/launcher/", "/editor/", "/dock/"] }, { userAgent: ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended", "CCBot"], allow: ["/", "/llms.txt"] }], sitemap: abs("/sitemap.xml") };
}
