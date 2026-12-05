import { abs } from "./site";
import { BRAND } from "../brand";
import type { PageCopy } from "./types";

type Json = Record<string, unknown>;

export const breadcrumbLd = (trail: [name: string, path: string][]): Json => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: trail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(path) })),
});

export const faqLd = (faq: PageCopy["faq"]): Json => ({
  "@context": "https://schema.org", "@type": "FAQPage",
  mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
});

export const howToLd = (name: string, steps: string[]): Json => ({
  "@context": "https://schema.org", "@type": "HowTo", name,
  step: steps.map((text, i) => ({ "@type": "HowToStep", position: i + 1, name: text.split(/[.:]/)[0]!.slice(0, 80), text })),
});

/** Free web app. No ratings, review counts or prices other than 0: we do not have any. */
export const appLd = (name: string, description: string, path: string, category: string): Json => ({
  "@context": "https://schema.org", "@type": ["SoftwareApplication", "WebApplication"],
  name, description, url: abs(path), applicationCategory: category, operatingSystem: "Any (modern web browser)",
  browserRequirements: "Requires JavaScript",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  publisher: { "@type": "Organization", name: BRAND.name, url: abs("/") },
});

export const websiteLd = (): Json => ({
  "@context": "https://schema.org", "@type": "WebSite", name: BRAND.name, url: abs("/"), description: BRAND.tagline,
});
