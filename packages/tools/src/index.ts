import { Registry } from "@gizmobit/core";
import { developerTools } from "./developer";
import { textTools } from "./text";
import { securityTools } from "./security";
import { utilityTools } from "./utilities";

export * from "./util";
export const allTools = [...developerTools, ...textTools, ...securityTools, ...utilityTools];
export const registry = new Registry().register(...allTools);
