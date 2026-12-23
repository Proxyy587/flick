/** What is derived from the SEO copy and committed: Vercel redirects (vercel.json) and each sitemap page's last change (lastmod.json).
 *  `pnpm --filter @flick/web gen:seo` rewrites both; generated.test.ts fails when they are stale. */
import { allRoutes, sitemapRoutes } from "./site";
import { LANDINGS, HUBS } from "./landings";
import { TOOL_SEO } from "./tools";
import { CATEGORY_SEO, STATIC_PAGES } from "./pages";
import { categories, toolsIn } from "../catalog";

/** A tool with its own keyword page has one address: the /tools/ one moves there for good. Both spellings, with and without the slash. */
export const redirects = () => allRoutes().filter((r) => r.kind === "tool" && r.canonical !== r.path)
  .flatMap((r) => [r.path, r.path.replace(/\/$/, "")].map((source) => ({ source, destination: r.canonical, statusCode: 301 })));

/** Everything a visitor reads on the page. When this changes, so does the page's date. */
function copyOf(path: string): unknown {
  const c = categories.find((x) => path === `/c/${x}/`);
  if (c) return [CATEGORY_SEO[c], toolsIn(c).map((t) => t.id).sort()];
  const page = [...LANDINGS, ...HUBS].find((l) => path === `/${l.slug}/`);
  if (page) return page;
  const id = /^\/tools\/(.+)\/$/.exec(path)?.[1];
  return id ? TOOL_SEO[id] : STATIC_PAGES[path];
}
/** FNV-1a: small, stable, and only has to notice an edit. */
function hash(s: string) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16).padStart(8, "0"); }
export const pageHashes = () => Object.fromEntries(sitemapRoutes().map((r) => [r.path, hash(JSON.stringify(copyOf(r.path)))] as const).sort(([a], [b]) => a.localeCompare(b)));

