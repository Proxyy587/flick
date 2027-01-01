/** One place for the product name so a rename is a one-line change. UNVERIFIED: trademark and domain availability. */
export const BRAND = {
  name: "Flick",
  lower: "flick",
  tagline: "Free file tools. No upload, no signup.",
  /** Canonical site origin: the www address, because the bare one redirects to it and a canonical must not point at a redirect (override with NEXT_PUBLIC_SITE_URL, e.g. for a preview deploy). */
  /** Umami Cloud page-view stats (cookie-free, web only). Set NEXT_PUBLIC_UMAMI_ID to "" to turn off. */
  umami: { src: "https://cloud.umami.is/script.js", id: process.env.NEXT_PUBLIC_UMAMI_ID ?? "3ff896fe-a5a2-4201-867d-e65d5748067a" },
  /** Support link shown in the site footer. */
  support: "https://buymeacoffee.com/proxyy",
  /** Source repository. Override with NEXT_PUBLIC_REPO_URL. */
  repo: process.env.NEXT_PUBLIC_REPO_URL ?? "https://github.com/Proxyy587/flick",
  site: process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.useflick.site",
} as const;
