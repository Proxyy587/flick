import { describe, expect, it } from "vitest";
import { liteRegistry as registry } from "@gizmobit/tools/src/lite";
import { HUBS, LANDINGS } from "./landings";
import { TOOL_SEO } from "./tools";
import { allRoutes, relatedLink, sitemapRoutes, toolCanonicalPath } from "./site";

const ids = new Set(registry.all().map((t) => t.id));
const routes = allRoutes().filter((r) => r.index);
const pages = [...Object.values(TOOL_SEO), ...LANDINGS, ...HUBS];

describe("seo data", () => {
  it("covers every registry tool", () => { for (const id of ids) expect(TOOL_SEO[id], id).toBeTruthy(); for (const id of Object.keys(TOOL_SEO)) expect(ids.has(id), id).toBe(true); });
  it("keeps titles and descriptions within limits", () => {
    for (const r of allRoutes()) { expect(r.title.length, `${r.path} title`).toBeLessThanOrEqual(60); expect(r.desc.length, `${r.path} desc`).toBeLessThanOrEqual(155); }
  });
  it("is unique across indexable routes", () => {
    for (const k of ["title", "desc", "h1"] as const) { const seen = new Map<string, string>(); const dup: string[] = []; for (const r of routes) { const v = r[k].trim().toLowerCase(); if (seen.has(v)) dup.push(`${r.path} = ${seen.get(v)}`); seen.set(v, r.path); } expect(dup, k).toEqual([]); }
  });
  it("has complete copy", () => {
    for (const p of pages) { expect(p.steps.length).toBeGreaterThanOrEqual(3); expect(p.steps.length).toBeLessThanOrEqual(5); expect(p.faq.length).toBeGreaterThanOrEqual(3); expect(p.faq.length).toBeLessThanOrEqual(5); expect(p.intro.length).toBeGreaterThan(80); }
  });
  it("references only real tools or landing pages", () => {
    for (const p of pages) for (const id of p.related) expect(relatedLink(id), `${p.title}: ${id}`).toBeTruthy();
    for (const l of LANDINGS) expect(ids.has(l.tool), l.slug).toBe(true);
    for (const h of HUBS) for (const [slug] of h.links) expect(LANDINGS.some((l) => l.slug === slug), slug).toBe(true);
  });
  it("has unique slugs and at most one primary landing per tool", () => {
    const slugs = [...LANDINGS, ...HUBS].map((l) => l.slug); expect(new Set(slugs).size).toBe(slugs.length);
    const prim = LANDINGS.filter((l) => l.primary).map((l) => l.tool); expect(new Set(prim).size).toBe(prim.length);
  });
  it("lists every canonical route in the sitemap", () => {
    const sm = new Set(sitemapRoutes().map((r) => r.path));
    for (const r of routes) expect(sm.has(r.path) || r.canonical !== r.path, r.path).toBe(true);
    for (const id of ids) { const c = toolCanonicalPath(id); expect(sm.has(c), c).toBe(true); }
    for (const l of [...LANDINGS, ...HUBS]) expect(sm.has(`/${l.slug}/`)).toBe(true);
  });
});
