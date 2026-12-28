import type { HubCopy, LandingCopy } from "./types";
import { liteRegistry as registry } from "@flick/tools/src/lite";
import { stepsFor } from "./steps";
import { LANDINGS_A } from "./landings-a";
import { LANDINGS_B } from "./landings-b";
import { LANDINGS_C } from "./landings-c";
import { LANDINGS_D } from "./landings-d";
import { LANDINGS_E } from "./landings-e";
import { LANDINGS_F } from "./landings-f";

// A primary landing page is where its tool's link leads, so listing that tool under "Related tools" would link the page to itself.
export const LANDINGS: LandingCopy[] = [...LANDINGS_A, ...LANDINGS_B, ...LANDINGS_C, ...LANDINGS_D, ...LANDINGS_E, ...LANDINGS_F].map((l) => { const t = registry.get(l.tool), steps = t && stepsFor(t, l.preset); return steps ? { ...l, steps } : l; })
  .map((l) => ({ ...l, related: l.related.filter((x) => !(l.primary && x === l.tool)) }));

/** Hub pages that list several tools. (The PDF editor used to be one; it is now a real editor and has its own landing page.) */
export const HUBS: HubCopy[] = [];
