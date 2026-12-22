import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ToolView } from "@/components/tool-view";
import { StudioFor } from "@/components/studios";
import { SeoBlock } from "@/components/seo-block";
import { JsonLd } from "@/components/seo-json-ld";
import { CATEGORY_META, getTool, tools } from "@/lib/catalog";
import { appLd, breadcrumbLd, faqLd, howToLd } from "@/lib/seo/jsonld";
import { STUDIO_IDS } from "@/lib/seo/pages";
import { pageMetadata } from "@/lib/seo/meta";
import { categoryPath, toolCanonicalPath, toolPath } from "@/lib/seo/site";
import { TOOL_SEO } from "@/lib/seo/tools";

export const dynamicParams = false;
export function generateStaticParams() { return tools.map((t) => ({ id: t.id })); }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = (await params).id, s = TOOL_SEO[id];
  return s ? pageMetadata({ title: s.title, desc: s.desc, path: toolPath(id), canonical: toolCanonicalPath(id) }) : {};
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const t = getTool((await params).id), s = t && TOOL_SEO[t.id];
  if (!t || !s) notFound();
  const path = toolPath(t.id), canon = toolCanonicalPath(t.id);
  return (<>
    {STUDIO_IDS.has(t.id) && <noscript><h1 className="page-title">{s.h1}</h1></noscript>}
    <StudioFor id={t.id} heading={s.h1} blurb={s.desc}><ToolView id={t.id} heading={s.h1} /></StudioFor>
    <SeoBlock copy={s} subject={t.name} />
    <JsonLd data={[
      breadcrumbLd([["Home", "/"], [CATEGORY_META[t.category].name, categoryPath(t.category)], [t.name, path]]),
      appLd(t.name, s.desc, canon, "UtilitiesApplication"),
      howToLd(`How to use ${t.name}`, s.steps),
      faqLd(s.faq),
    ]} />
  </>);
}
