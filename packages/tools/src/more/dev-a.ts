import type { ToolDefinition } from "@gizmobit/core";
import { codecTools } from "./dev-a-codec";
import { cronHelper } from "./dev-a-cron";
import { refTools } from "./dev-a-ref";
import { sqlFormatter, sqlMinifier } from "./dev-a-sql";
import { urlTools } from "./dev-a-url";
import { xmlTools } from "./dev-a-xml";

export const devATools: ToolDefinition[] = [
  ...refTools.slice(0, 1), ...codecTools.slice(0, 1), ...urlTools.slice(0, 1), ...codecTools.slice(1, 3), ...codecTools.slice(3, 4),
  sqlFormatter, sqlMinifier, ...xmlTools, cronHelper, ...refTools.slice(1), ...codecTools.slice(4), ...urlTools.slice(1),
];
