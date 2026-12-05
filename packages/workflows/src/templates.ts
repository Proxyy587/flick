import { newStep, type Workflow } from "./engine";

const mk = (name: string, steps: [string, Record<string, string | number | boolean>][]): Workflow => ({ id: `tpl-${name.toLowerCase().replace(/\W+/g, "-")}`, name, steps: steps.map(([t, o]) => newStep(t, { ...(o as object) } as never)) });
const withDefaults = (id: string, o: Record<string, string | number | boolean>) => [id, o] as [string, Record<string, string | number | boolean>];

export const TEMPLATES: { blurb: string; make: () => Workflow }[] = [
  { blurb: "Shrink photos for the web: resize to 1600 px, then compress.", make: () => mk("Web-ready photos", [withDefaults("image-resizer", { mode: "fit", width: 1600, height: 0, noUpscale: true }), withDefaults("image-compressor", { quality: 80, format: "image/webp", maxWidth: 0 })]) },
  { blurb: "Combine PDFs, then strip author and title metadata.", make: () => mk("Merge and clean PDFs", [withDefaults("pdf-merge", {}), withDefaults("pdf-metadata", { strip: true })]) },
  { blurb: "Tidy JSON with sorted keys, then turn it into YAML.", make: () => mk("JSON to tidy YAML", [withDefaults("json-formatter", { mode: "format", indent: "2", sort: true }), withDefaults("yaml-json", { mode: "j2y" })]) },
  { blurb: "Rename a batch of files with numbers, then zip them.", make: () => mk("Rename and zip", [withDefaults("batch-file-renamer", { numbering: true, prefix: "file-", start: 1 }), withDefaults("zip-creator", {})]) },
];
