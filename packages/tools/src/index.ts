import { Registry } from "@gizmobit/core";
import { developerTools } from "./developer";
import { textTools } from "./text";
import { securityTools } from "./security";
import { utilityTools } from "./utilities";
import { pdfTools } from "./pdf";
import { fileTools } from "./files";
import { imageTools } from "./image";

export * from "./util";
export { zipOutputs, uniqueName } from "./files";
export { BACKDROPS } from "./image";
export const allTools = [...developerTools, ...textTools, ...securityTools, ...utilityTools, ...pdfTools, ...fileTools, ...imageTools];
export const registry = new Registry().register(...allTools);
