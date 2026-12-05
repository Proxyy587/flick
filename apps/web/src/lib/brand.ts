/** One place for the product name so a rename is a one-line change. UNVERIFIED: trademark and domain availability. */
export const BRAND = {
  name: "Flick",
  lower: "flick",
  tagline: "Flick a file, pick a move.",
  /** Canonical site origin; set NEXT_PUBLIC_SITE_URL at deploy time. */
  /** Source repository. Override with NEXT_PUBLIC_REPO_URL. */
  repo: process.env.NEXT_PUBLIC_REPO_URL ?? "https://github.com/Proxyy587/flick",
  site: process.env.NEXT_PUBLIC_SITE_URL ?? "https://flick.example",
} as const;
