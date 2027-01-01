import Link from "next/link";
import "@/styles/seo.css";
import { POPULAR, landingPath, relatedLink } from "@/lib/seo/site";
import type { PageCopy } from "@/lib/seo/types";

/** Popular tools, linked from every indexable page so crawlers and people can move around the site. */
export function SeoPopular() {
  return (
    <nav className="seo-block" aria-label="Popular tools">
      <h2>Popular tools</h2>
      <ul className="seo-links">{POPULAR.map(([slug, label]) => <li key={slug}><Link href={landingPath(slug)}>{label}</Link></li>)}</ul>
    </nav>
  );
}

/** Intro, how-to steps, FAQ and related tools for a tool or keyword page. */
export function SeoBlock({ copy, subject }: { copy: PageCopy; subject: string }) {
  const related = copy.related.map(relatedLink).filter((x) => !!x);
  return (<>
    <section className="seo-block" aria-label={`About ${subject}`}>
      <h2>How to use it</h2>
      <ol>{copy.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
      <h2>Good to know</h2>
      <p>{copy.intro}</p>
      <h2>Questions and answers</h2>
      <div className="seo-faq">{copy.faq.map(([q, a], i) => <details key={i}><summary><h3>{q}</h3></summary><p>{a}</p></details>)}</div>
      {related.length > 0 && <>
        <h2>Related tools</h2>
        <ul className="seo-links">{related.map((x) => <li key={x!.href}><Link href={x!.href}>{x!.label}</Link></li>)}</ul>
      </>}
    </section>
    <SeoPopular />
  </>);
}
