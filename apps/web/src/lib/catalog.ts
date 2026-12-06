import { CATEGORIES, type Category, type ToolDefinition } from "@gizmobit/core";
import { liteRegistry as registry } from "@gizmobit/tools/src/lite";
import type { IconName } from "./pixel-icons";

export const CATEGORY_META: Record<Category, { name: string; blurb: string; icon: IconName }> = {
  images: { name: "Images", blurb: "Compress, resize, convert and inspect pictures.", icon: "images" },
  pdf: { name: "PDF", blurb: "Merge, split, rotate and tidy documents.", icon: "pdf" },
  media: { name: "Media", blurb: "Audio and video tools.", icon: "media" },
  developer: { name: "Developer", blurb: "Formatters, encoders, hashes and tokens.", icon: "developer" },
  data: { name: "Data", blurb: "CSV, JSON and YAML conversions.", icon: "data" },
  text: { name: "Text", blurb: "Clean, sort, count and transform text.", icon: "text" },
  design: { name: "Design", blurb: "Colours, ratios and visual helpers.", icon: "design" },
  utilities: { name: "Utilities", blurb: "Converters and everyday calculators.", icon: "utilities" },
  business: { name: "Business", blurb: "Invoices, receipts and calculators.", icon: "business" },
  social: { name: "Social", blurb: "Sizes and formats for social posts.", icon: "social" },
  security: { name: "Security", blurb: "Passwords, hashes and encryption.", icon: "security" },
  files: { name: "Files", blurb: "Inspect, rename and archive files.", icon: "files" },
};
export const categories = CATEGORIES;
export const tools = registry.all();
export const counts = registry.counts();
export const getTool = (id: string) => registry.get(id);
export const toolIcon = (t: ToolDefinition): IconName => CATEGORY_META[t.category].icon;
/** Tools that are cheap enough to re-run as you type. */
export const isLive = (t: ToolDefinition) => t.accepts.text === true && !t.needsBrowser && !["encrypt-text", "decrypt-text"].includes(t.id);
export const QUICK_ACTIONS = ["json-formatter", "image-compressor", "pdf-merge", "image-converter", "file-checksum", "uuid-generator", "jwt-decoder", "batch-file-renamer"];
export const toolsIn = (c: Category) => registry.byCategory(c);
