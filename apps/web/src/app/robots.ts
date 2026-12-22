import type { MetadataRoute } from "next";
import { abs } from "@/lib/seo/site";

export const dynamic = "force-static";

// A crawler that matches its own group ignores the "*" group, so both repeat the same exclusions.
const disallow = ["/launcher/", "/editor/", "/dock/"];

export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/", disallow }, { userAgent: ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended", "CCBot"], allow: ["/", "/llms.txt"], disallow }], sitemap: abs("/sitemap.xml") };
}
