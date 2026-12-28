import { liteRegistry as registry } from "@flick/tools/src/lite";
import type { PageCopy } from "./types";
import { TOOL_SEO_A } from "./tools-a";
import { TOOL_SEO_B } from "./tools-b";
import { TOOL_SEO_S01 } from "./tools-s01";
import { TOOL_SEO_S02 } from "./tools-s02";
import { TOOL_SEO_S03 } from "./tools-s03";
import { TOOL_SEO_S04 } from "./tools-s04";
import { TOOL_SEO_S05 } from "./tools-s05";
import { TOOL_SEO_S06 } from "./tools-s06";
import { TOOL_SEO_S07 } from "./tools-s07";
import { TOOL_SEO_S08 } from "./tools-s08";
import { TOOL_SEO_S09 } from "./tools-s09";
import { TOOL_SEO_S10 } from "./tools-s10";
import { TOOL_SEO_S11 } from "./tools-s11";
import { TOOL_SEO_S12 } from "./tools-s12";
import { TOOL_SEO_S13 } from "./tools-s13";
import { TOOL_SEO_S14 } from "./tools-s14";
import { TOOL_SEO_S15 } from "./tools-s15";
import { TOOL_SEO_S16 } from "./tools-s16";
import { TOOL_SEO_S17 } from "./tools-s17";
import { business } from "./pages-new/business";
import { data } from "./pages-new/data";
import { design } from "./pages-new/design";
import { developer } from "./pages-new/developer";
import { files } from "./pages-new/files";
import { images } from "./pages-new/images";
import { media } from "./pages-new/media";
import { pdf } from "./pages-new/pdf";
import { security } from "./pages-new/security";
import { social } from "./pages-new/social";
import { text } from "./pages-new/text";
import { utilities } from "./pages-new/utilities";
import { stepsFor } from "./steps";
import { autoToolSeo } from "./tools-auto";

const hand: Record<string, PageCopy> = { ...TOOL_SEO_A, ...TOOL_SEO_B, ...TOOL_SEO_S01, ...TOOL_SEO_S02, ...TOOL_SEO_S03, ...TOOL_SEO_S04, ...TOOL_SEO_S05, ...TOOL_SEO_S06, ...TOOL_SEO_S07, ...TOOL_SEO_S08, ...TOOL_SEO_S09, ...TOOL_SEO_S10, ...TOOL_SEO_S11, ...TOOL_SEO_S12, ...TOOL_SEO_S13, ...TOOL_SEO_S14, ...TOOL_SEO_S15, ...TOOL_SEO_S16, ...TOOL_SEO_S17 };

/** Newer copy, one file per category. */
export const NEWER: Record<string, Partial<PageCopy>> = { ...business, ...data, ...design, ...developer, ...files, ...images, ...media, ...pdf, ...security, ...social, ...text, ...utilities };

/** Per-tool SEO copy, keyed by registry id. Hand-written pages win; every other tool gets copy built from its own definition. */
export const TOOL_SEO: Record<string, PageCopy> = (() => {
  const out: Record<string, PageCopy> = {};
  for (const t of registry.all()) {
    const steps = stepsFor(t), copy = { ...(hand[t.id] ?? autoToolSeo(t, registry.byCategory(t.category))), ...(steps ? { steps } : {}), ...NEWER[t.id] };
    // A tool never lists itself under "Related tools".
    out[t.id] = { ...copy, related: copy.related.filter((x) => x !== t.id) };
  }
  return out;
})();
