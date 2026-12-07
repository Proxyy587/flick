import type { HubCopy, LandingCopy } from "./types";
import { LANDINGS_A } from "./landings-a";
import { LANDINGS_B } from "./landings-b";

export const LANDINGS: LandingCopy[] = [...LANDINGS_A, ...LANDINGS_B];

/** Hub pages that list several tools. (The PDF editor used to be one; it is now a real editor and has its own landing page.) */
export const HUBS: HubCopy[] = [];
