import type { HubCopy, LandingCopy } from "./types";
import { LANDINGS_A } from "./landings-a";
import { LANDINGS_B } from "./landings-b";
import { LANDINGS_C } from "./landings-c";
import { LANDINGS_D } from "./landings-d";
import { LANDINGS_E } from "./landings-e";
import { LANDINGS_F } from "./landings-f";

export const LANDINGS: LandingCopy[] = [...LANDINGS_A, ...LANDINGS_B, ...LANDINGS_C, ...LANDINGS_D, ...LANDINGS_E, ...LANDINGS_F];

/** Hub pages that list several tools. (The PDF editor used to be one; it is now a real editor and has its own landing page.) */
export const HUBS: HubCopy[] = [];
