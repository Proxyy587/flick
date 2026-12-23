import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pageHashes, redirects } from "./generated";
import { allRoutes, sitemapRoutes } from "./site";
import { LANDINGS } from "./landings";
import { getTool } from "../catalog";

const VERCEL = new URL("../../../vercel.json", import.meta.url), DATES = new URL("./lastmod.json", import.meta.url);
const read = (u: URL, empty: string) => { try { return readFileSync(u, "utf8"); } catch { return empty; } };
const update = !!process.env.UPDATE_SEO;
type Dates = Record<string, [hash: string, date: string]>;

describe("generated SEO files", () => {
  it("vercel.json redirects every tool address that has a keyword page", () => {
    const want = JSON.stringify({ redirects: redirects() }, null, 1) + "\n";
    if (update) writeFileSync(VERCEL, want);
    expect(read(VERCEL, ""), "run: pnpm --filter @flick/web gen:seo").toBe(want);
  });
  it("lastmod.json dates every sitemap page and follows its copy", () => {
    const old = JSON.parse(read(DATES, "{}")) as Dates, today = new Date().toISOString().slice(0, 10);
    const next: Dates = Object.fromEntries(Object.entries(pageHashes()).map(([p, h]) => [p, old[p]?.[0] === h ? old[p] : [h, today]]));
    if (update) writeFileSync(DATES, "{\n" + Object.entries(next).map(([p, v]) => ` ${JSON.stringify(p)}: ${JSON.stringify(v)}`).join(",\n") + "\n}\n");
    expect(JSON.parse(read(DATES, "{}")), "run: pnpm --filter @flick/web gen:seo").toEqual(next);
  });
});

describe("one address per tool", () => {
  it("a keyword page named after a tool runs that tool", () => {
    for (const l of LANDINGS) if (getTool(l.slug)) expect(l.tool, l.slug).toBe(l.slug);
  });
  it("no redirect leads to another redirect, and none of the sources is in the sitemap", () => {
    const from = new Set(redirects().map((r) => r.source)), listed = new Set(sitemapRoutes().map((r) => r.path)), real = new Set(allRoutes().map((r) => r.path));
    for (const r of redirects()) { expect(from.has(r.destination), r.source).toBe(false); expect(real.has(r.destination), r.destination).toBe(true); expect(listed.has(r.source)).toBe(false); }
  });
});
