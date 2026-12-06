import type { Metadata } from "next";
import { BRAND } from "../brand";
import { abs } from "./site";

const OG_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: `${BRAND.name}: ${BRAND.tagline}` };

/** One place that builds title, description, canonical, Open Graph, Twitter and robots for a route. */
export function pageMetadata(o: { title: string; desc: string; path: string; canonical?: string; index?: boolean }): Metadata {
  const canonical = o.canonical ?? o.path;
  const index = o.index ?? true;
  return {
    title: { absolute: o.title },
    description: o.desc,
    alternates: { canonical: abs(canonical) },
    robots: index ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-snippet": -1, "max-image-preview": "large", "max-video-preview": -1 } } : { index: false, follow: false },
    openGraph: { type: "website", siteName: BRAND.name, title: o.title, description: o.desc, url: abs(canonical), images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title: o.title, description: o.desc, images: [OG_IMAGE.url] },
  };
}
