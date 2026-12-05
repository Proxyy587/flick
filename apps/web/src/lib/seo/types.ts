/** Copy shared by tool pages and keyword landing pages. Written by hand, accurate to what each tool really does. */
export interface PageCopy {
  /** Main search phrase this page targets. */
  keyword: string;
  /** Secondary phrases. Used for the meta keywords-free keyword list in docs and tests only. */
  more: string[];
  /** <title>, at most 60 characters. */
  title: string;
  /** Meta description, at most 155 characters. */
  desc: string;
  /** The single visible h1. */
  h1: string;
  /** Two or three sentences shown under the tool. */
  intro: string;
  /** Three to five how-to steps. */
  steps: string[];
  /** Three to five question and answer pairs. */
  faq: [q: string, a: string][];
  /** Related tool ids from the registry. */
  related: string[];
}

export interface LandingCopy extends PageCopy {
  /** URL slug, served at /<slug>/. */
  slug: string;
  /** Registry tool rendered on the page. */
  tool: string;
  /** Option values applied on first render. */
  preset?: Record<string, string | number | boolean>;
  /** When true, /tools/<tool>/ canonicalises to this page. One per tool at most. */
  primary?: boolean;
}

/** A page without a tool UI that links to real tools (used for /pdf-editor/). */
export interface HubCopy extends PageCopy {
  slug: string;
  /** Landing slugs listed on the hub with a one-line description each. */
  links: [slug: string, blurb: string][];
  /** Honest list of what the tools cannot do. */
  cannot: string[];
}
