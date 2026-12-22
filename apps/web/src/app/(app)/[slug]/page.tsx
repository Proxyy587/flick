import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ToolView } from "@/components/tool-view";
import { StudioFor } from "@/components/studios";
import { SeoBlock } from "@/components/seo-block";
import { JsonLd } from "@/components/seo-json-ld";
import { CATEGORY_META, getTool } from "@/lib/catalog";
import { appLd, breadcrumbLd, faqLd, howToLd } from "@/lib/seo/jsonld";
import { HUBS, LANDINGS } from "@/lib/seo/landings";
import { STUDIO_IDS } from "@/lib/seo/pages";
import { pageMetadata } from "@/lib/seo/meta";
import { categoryPath, landingPath } from "@/lib/seo/site";

export const dynamicParams = false;
export function generateStaticParams() { return [...LANDINGS, ...HUBS].map((l) => ({ slug: l.slug })); }
const find = (slug: string) => LANDINGS.find((l) => l.slug === slug) ?? HUBS.find((h) => h.slug === slug);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const l = find((await params).slug);
  return l ? pageMetadata({ title: l.title, desc: l.desc, path: landingPath(l.slug) }) : {};
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const l = find((await params).slug);
  if (!l) notFound();
  const path = landingPath(l.slug);
  if ("links" in l) {
    return (<>
      <div className="page stack gap-5">
        <header className="stack gap-2"><h1 className="page-title">{l.h1}</h1><p className="muted">{l.intro}</p></header>
        <section className="stack gap-3" aria-label="Tools"><h2 className="section-title">Pick a job</h2>
          <div className="list">{l.links.map(([slug, blurb]) => <Link key={slug} href={landingPath(slug)} className="tool-row"><div className="grow"><div className="name"><h3>{LANDINGS.find((x) => x.slug === slug)?.h1 ?? slug}</h3></div><p>{blurb}</p></div></Link>)}</div>
        </section>
        <section className="stack gap-2" aria-label="Limits"><h2 className="section-title">What these tools cannot do</h2><ul>{l.cannot.map((c) => <li key={c} className="muted">{c}</li>)}</ul></section>
      </div>
      <SeoBlock copy={l} subject="the PDF page editor" />
      <JsonLd data={[breadcrumbLd([["Home", "/"], ["PDF tools", categoryPath("pdf")], [l.h1, path]]), appLd(l.h1, l.desc, path, "UtilitiesApplication"), howToLd("How to organise a PDF", l.steps), faqLd(l.faq)]} />
    </>);
  }
  const t = getTool(l.tool);
  if (!t) notFound();
  return (<>
    {STUDIO_IDS.has(t.id) && <noscript><h1 className="page-title">{l.h1}</h1></noscript>}
    <StudioFor id={t.id} preset={l.preset} heading={l.h1} blurb={l.desc}><ToolView key={l.slug} id={t.id} preset={l.preset} heading={l.h1} blurb={l.desc} /></StudioFor>
    <SeoBlock copy={l} subject={l.h1} />
    <JsonLd data={[breadcrumbLd([["Home", "/"], [CATEGORY_META[t.category].name, categoryPath(t.category)], [l.h1, path]]), appLd(l.h1, l.desc, path, "UtilitiesApplication"), howToLd(`How to use: ${l.h1}`, l.steps), faqLd(l.faq)]} />
  </>);
}
