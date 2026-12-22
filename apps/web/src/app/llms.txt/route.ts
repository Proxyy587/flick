import { BRAND } from "@/lib/brand";
import { CATEGORY_META, categories, toolsIn } from "@/lib/catalog";
import { byPopularity } from "@/lib/popular";
import { TOOL_SEO } from "@/lib/seo/tools";
import { HUBS, LANDINGS } from "@/lib/seo/landings";
import { abs, categoryPath, landingPath, toolCanonicalPath } from "@/lib/seo/site";

export const dynamic = "force-static";

/** A plain-text map of the site for AI assistants and search engines that read llms.txt. Built from the same data as the pages, so it never drifts. */
export function GET() {
  const lines = [`# ${BRAND.name}`, "", `> ${BRAND.tagline} Free, private tools for images, PDFs, code, data, text and more. Everything runs on the visitor's device; files are never uploaded.`, ""];
  for (const c of categories) {
    const list = byPopularity(toolsIn(c));
    if (!list.length) continue;
    lines.push(`## ${CATEGORY_META[c].name} (${list.length})`, `- [All ${CATEGORY_META[c].name.toLowerCase()} tools](${abs(categoryPath(c))})`);
    for (const t of list) lines.push(`- [${t.name}](${abs(toolCanonicalPath(t.id))}): ${(TOOL_SEO[t.id]?.desc ?? t.description).replace(/\s+/g, " ")}`);
    lines.push("");
  }
  lines.push("## Guides for common jobs", ...[...LANDINGS, ...HUBS].map((l) => `- [${l.h1}](${abs(landingPath(l.slug))}): ${l.desc}`), "");
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
