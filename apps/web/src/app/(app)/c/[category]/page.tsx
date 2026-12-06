import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { Category } from "@gizmobit/core";
import { ToolIndex } from "@/components/pages";
import { SeoPopular } from "@/components/seo-block";
import { JsonLd } from "@/components/seo-json-ld";
import { CATEGORY_META, categories, toolsIn } from "@/lib/catalog";
import { breadcrumbLd, itemListLd } from "@/lib/seo/jsonld";
import { byPopularity } from "@/lib/popular";
import { pageMetadata } from "@/lib/seo/meta";
import { CATEGORY_SEO } from "@/lib/seo/pages";
import { categoryPath, toolCanonicalPath } from "@/lib/seo/site";

export const dynamicParams = false;
export function generateStaticParams() { return categories.map((category) => ({ category })); }
export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const c = (await params).category as Category; const s = CATEGORY_SEO[c];
  return s ? pageMetadata({ title: s.title, desc: s.desc, path: categoryPath(c), index: toolsIn(c).length > 0 }) : {};
}
export default async function Page({ params }: { params: Promise<{ category: string }> }) {
  const c = (await params).category as Category;
  if (!CATEGORY_META[c]) notFound();
  const s = CATEGORY_SEO[c];
  return (<>
    <ToolIndex title={s.h1} blurb={CATEGORY_META[c].blurb} category={c} />
    <JsonLd data={[breadcrumbLd([["Home", "/"], ["All tools", "/tools/"], [s.h1, categoryPath(c)]]), itemListLd(s.h1, byPopularity(toolsIn(c)).map((t) => ({ name: t.name, path: toolCanonicalPath(t.id) })))]} />
    <SeoPopular />
  </>);
}
