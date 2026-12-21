import type { ToolDefinition } from "@flick/core";

/** Every group of tools as a lazy import, so the browser only downloads the code of the tool you open. The manifest (manifest.generated.ts) says which group each tool lives in. */
type Loader = () => Promise<ToolDefinition[]>;
export const MODULES: Record<string, Loader> = {
  developer: () => import("./developer").then((m) => m.developerTools),
  text: () => import("./text").then((m) => m.textTools),
  security: () => import("./security").then((m) => m.securityTools),
  utilities: () => import("./utilities").then((m) => m.utilityTools),
  pdf: () => import("./pdf").then((m) => m.pdfTools),
  files: () => import("./files").then((m) => m.fileTools),
  image: () => import("./image").then((m) => m.imageTools),
  "images-a": () => import("./more/images-a").then((m) => m.imagesATools),
  "images-b": () => import("./more/images-b").then((m) => m.imagesBTools),
  "pdf-a": () => import("./more/pdf-a").then((m) => m.pdfATools),
  "pdf-b": () => import("./more/pdf-b").then((m) => m.pdfBTools),
  data: () => import("./more/data").then((m) => m.dataMoreTools),
  "dev-a": () => import("./more/dev-a").then((m) => m.devATools),
  "dev-b": () => import("./more/dev-b").then((m) => m.devBTools),
  "text-more": () => import("./more/text").then((m) => m.textMoreTools),
  design: () => import("./more/design").then((m) => m.designMoreTools),
  "files-business": () => import("./more/files-business").then((m) => m.filesBusinessTools),
  "utilities-a": () => import("./more/utilities-a").then((m) => m.utilitiesATools),
  "utilities-b": () => import("./more/utilities-b").then((m) => m.utilitiesBTools),
  social: () => import("./more/social").then((m) => m.socialTools),
  "security-more": () => import("./more/security").then((m) => m.securityMoreTools),
  "media-a": () => import("./more/media-a").then((m) => m.mediaATools),
  "media-b": () => import("./more/media-b").then((m) => m.mediaBTools),
  "pdf-qpdf": () => import("./more/pdf-qpdf").then((m) => m.pdfQpdfTools),
  studio: () => import("./more/studio").then((m) => m.studioTools),
  longtail: () => import("./more/longtail").then((m) => m.longtailTools),
  tranche1: () => import("./more/tranche1").then((m) => m.tranche1Tools),
  daily: () => import("./more/daily").then((m) => m.dailyTools),
};
