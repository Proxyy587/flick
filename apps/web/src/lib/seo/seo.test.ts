import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { liteRegistry as registry } from "@flick/tools/src/lite";
import { HUBS, LANDINGS } from "./landings";
import { TOOL_SEO } from "./tools";
import { appLd, faqLd, howToLd } from "./jsonld";
import { STUDIO_IDS } from "./pages";
import { POPULAR, allRoutes, relatedLink, sitemapRoutes, toolCanonicalPath } from "./site";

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
  it("never sends anyone to a Run button, which no page has", () => {
    const old: string[] = []; for (const p of pages) for (const st of [p.intro, ...p.steps, ...p.faq.flat()]) if (/\b(press|click|hit) \W?run\b|\brun (the tool|the converter|the conversion|it (and|again|with|once|on))\b|^run it\b/i.test(st)) old.push(`${p.title}: ${st}`); expect(old).toEqual([]);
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
  it("has titles and descriptions long enough to be useful", () => {
    for (const r of routes) { expect(r.title.length, `${r.path} title`).toBeGreaterThanOrEqual(20); expect(r.desc.length, `${r.path} desc`).toBeGreaterThanOrEqual(70); expect(r.h1.trim(), `${r.path} h1`).not.toBe(""); }
  });
  it("never links a page to itself or twice", () => {
    const all = [...Object.entries(TOOL_SEO).map(([id, p]) => ({ self: toolCanonicalPath(id), p })), ...LANDINGS.map((l) => ({ self: `/${l.slug}/`, p: l }))];
    for (const { self, p } of all) {
      const hrefs = p.related.map((x) => relatedLink(x)!.href);
      expect(hrefs, p.title).not.toContain(self);
      expect(new Set(hrefs).size, p.title).toBe(hrefs.length);
      expect(hrefs.length, p.title).toBeGreaterThanOrEqual(3);
    }
  });
  it("links the footer only to real pages", () => {
    const slugs = new Set([...LANDINGS, ...HUBS].map((l) => l.slug));
    for (const [slug] of POPULAR) expect(slugs.has(slug), slug).toBe(true);
  });
  it("presets only options the tool has", () => {
    for (const l of LANDINGS) {
      const t = registry.all().find((x) => x.id === l.tool)!;
      for (const [key, value] of Object.entries(l.preset ?? {})) {
        const o = t.options.find((x) => x.key === key);
        // Editors with their own UI (OCR language) take presets that are not registry options.
        if (STUDIO_IDS.has(l.tool) && !o) continue;
        expect(o, `${l.slug}: ${key}`).toBeTruthy();
        if (o && "options" in o && o.options) expect(o.options.map((x) => x.value), `${l.slug}: ${key}`).toContain(String(value));
      }
    }
  });
  it("builds valid structured data for every page", () => {
    for (const p of pages) {
      const data = [faqLd(p.faq), howToLd(p.h1, p.steps), appLd(p.h1, p.desc, "/x/", "UtilitiesApplication")];
      expect(JSON.parse(JSON.stringify(data))).toEqual(data);
      for (const [q, a] of p.faq) { expect(q.trim(), p.title).not.toBe(""); expect(a.trim(), `${p.title}: ${q}`).not.toBe(""); }
      for (const step of (data[1] as { step: { name: string }[] }).step) expect(step.name.trim().length, `${p.title}: ${step.name}`).toBeGreaterThan(2);
    }
  });
  it("knows every client-only editor, so each gets a server h1", () => {
    const src = readFileSync(new URL("../../components/studios.tsx", import.meta.url), "utf8");
    const block = src.slice(src.indexOf("export const STUDIOS"), src.indexOf("export function StudioFor"));
    expect([...block.matchAll(/^\s*"([a-z0-9-]+)":/gm)].map((m) => m[1]).sort()).toEqual([...STUDIO_IDS].sort());
  });
});
