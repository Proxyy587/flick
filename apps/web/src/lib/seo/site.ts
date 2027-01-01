import { BRAND } from "../brand";
import { CATEGORY_META, categories, tools, toolsIn } from "../catalog";
import { HUBS, LANDINGS } from "./landings";
import { TOOL_SEO } from "./tools";
import { CATEGORY_SEO, STATIC_PAGES } from "./pages";

export const SITE = BRAND.site.replace(/\/+$/, "");
export const abs = (path: string) => `${SITE}${path}`;

export const toolPath = (id: string) => `/tools/${id}/`;
export const landingPath = (slug: string) => `/${slug}/`;
export const categoryPath = (c: string) => `/c/${c}/`;

export const primaryLanding = (toolId: string) => LANDINGS.find((l) => l.tool === toolId && l.primary);
/** The one rule: /tools/<id>/ canonicalises to the tool's primary keyword page when it has one, else to itself. Keyword pages are self-canonical. */
export const toolCanonicalPath = (id: string) => { const p = primaryLanding(id); return p ? landingPath(p.slug) : toolPath(id); };

export interface RouteEntry { path: string; title: string; desc: string; h1: string; canonical: string; index: boolean; kind: "home" | "static" | "category" | "tool" | "landing" | "hub" }

export function allRoutes(): RouteEntry[] {
  const out: RouteEntry[] = [];
  const home = STATIC_PAGES["/"]!;
  out.push({ path: "/", title: home.title, desc: home.desc, h1: home.h1, canonical: "/", index: true, kind: "home" });
  for (const [path, p] of Object.entries(STATIC_PAGES)) if (path !== "/") out.push({ path, title: p.title, desc: p.desc, h1: p.h1, canonical: path, index: p.index, kind: "static" });
  for (const c of categories) { const s = CATEGORY_SEO[c]; out.push({ path: categoryPath(c), title: s.title, desc: s.desc, h1: s.h1, canonical: categoryPath(c), index: toolsIn(c).length > 0, kind: "category" }); }
  for (const t of tools) { const s = TOOL_SEO[t.id]; if (s) out.push({ path: toolPath(t.id), title: s.title, desc: s.desc, h1: s.h1, canonical: toolCanonicalPath(t.id), index: true, kind: "tool" }); }
  for (const l of LANDINGS) out.push({ path: landingPath(l.slug), title: l.title, desc: l.desc, h1: l.h1, canonical: landingPath(l.slug), index: true, kind: "landing" });
  for (const h of HUBS) out.push({ path: landingPath(h.slug), title: h.title, desc: h.desc, h1: h.h1, canonical: landingPath(h.slug), index: true, kind: "hub" });
  return out;
}

/** Pages that belong in sitemap.xml: indexable and self-canonical. */
export const sitemapRoutes = () => allRoutes().filter((r) => r.index && r.canonical === r.path);

/** Most searched jobs, linked from every page footer for crawlers and people. */
export const POPULAR: [slug: string, label: string][] = [
  ["merge-pdf", "Merge PDF"], ["compress-pdf", "Compress PDF"], ["pdf-to-jpg", "PDF to JPG"], ["jpg-to-pdf", "JPG to PDF"],
  ["split-pdf", "Split PDF"], ["pdf-editor", "PDF editor"], ["compress-image", "Compress image"], ["resize-image", "Resize image"],
  ["crop-image", "Crop image"], ["remove-background", "Remove background"], ["image-to-text", "Image to text"], ["resume-builder", "Resume builder"],
  ["jpg-to-png", "JPG to PNG"], ["webp-to-jpg", "WebP to JPG"], ["word-counter", "Word counter"], ["json-formatter", "JSON formatter"],
];

export { CATEGORY_META, BRAND };

/** A related entry is a registry tool id or a keyword landing slug. */
export function relatedLink(x: string): { href: string; label: string } | null {
  const t = tools.find((y) => y.id === x);
  if (t) return { href: toolCanonicalPath(t.id), label: t.name };
  const l = LANDINGS.find((y) => y.slug === x);
  if (l) return { href: landingPath(l.slug), label: l.h1 };
  const h = HUBS.find((y) => y.slug === x);
  return h ? { href: landingPath(h.slug), label: h.h1 } : null;
}
