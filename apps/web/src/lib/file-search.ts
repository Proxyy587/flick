import type { DetectedKind, ToolDefinition } from "@flick/core";
import { byPopularity, searchPopular } from "./popular";

const IMAGE = ["image-compressor", "background-remover", "image-converter", "image-resizer"];
/** The few jobs offered under the search bar before anything is typed. Ids that cannot open the file are skipped. */
export const STARTERS: Partial<Record<DetectedKind, string[]>> = {
  png: IMAGE, jpeg: IMAGE, webp: IMAGE, bmp: IMAGE, gif: IMAGE,
  svg: ["svg-optimizer", "svg-to-png"],
  pdf: ["pdf-editor", "pdf-compress", "pdf-merge", "pdf-to-word", "pdf-split"],
  csv: ["csv-to-json", "csv-to-excel", "csv-studio", "csv-cleaner"],
  json: ["json-formatter", "json-to-csv", "yaml-json"],
  text: ["word-counter", "text-to-pdf", "text-diff", "find-replace"],
  zip: ["zip-extractor"],
  audio: ["audio-trimmer", "audio-to-wav", "audio-joiner"],
  video: ["trim-video", "compress-video", "video-to-gif", "video-frame-extractor"],
};
export function starters(matches: ToolDefinition[], kind: DetectedKind, n = 4): ToolDefinition[] {
  const by = new Map(matches.map((t) => [t.id, t]));
  const own = (STARTERS[kind] ?? []).flatMap((id) => by.get(id) ?? []);
  return [...new Set([...own, ...byPopularity(matches)])].slice(0, n);
}

/** Words people wrap around the job ("make it smaller please") that say nothing about which tool they want. */
const FILLER = new Set("a an the this that it its my me i to into in as of for from and please want need can you make turn do with file files photo photos picture pictures".split(" "));
/** Everyday words, and the word our tools use for the same job. */
const SAME: Record<string, string[]> = {
  smaller: ["compress", "resize"], shrink: ["compress", "resize"], reduce: ["compress"], size: ["compress"], lighter: ["compress"],
  cut: ["trim", "split", "crop"], shorten: ["trim"], change: ["convert"], combine: ["merge", "join"], join: ["merge"],
  separate: ["split"], lock: ["protect"], password: ["protect"], erase: ["remove"], delete: ["remove"], bg: ["background"],
  bigger: ["resize", "upscale"], scale: ["resize"], read: ["text"], words: ["text"], signature: ["sign"], docx: ["word"], jpeg: ["jpg"], clean: ["format"], prettify: ["format"],
};
/** Searches only the tools that can open the dropped file, and understands a short request as well as a tool name. */
export function searchForFile(matches: ToolDefinition[], q: string, kind: DetectedKind, limit = 6): ToolDefinition[] {
  const words = q.toLowerCase().replace(/[^\p{L}\p{N}\s.+-]/gu, " ").split(/\s+/).filter(Boolean);
  const core = words.filter((w) => !FILLER.has(w));
  const found = new Set<ToolDefinition>();
  const add = (list: ToolDefinition[]) => list.forEach((t) => found.add(t));
  // "to jpg", "turn into word": what the file should become, from this kind of file first.
  const at = words.findLastIndex((w) => w === "to" || w === "into" || w === "as"), want = words[at + 1];
  if (at >= 0 && want) {
    const target = SAME[want]?.[0] ?? want, from = kind === "jpeg" ? "jpg" : kind;
    const named = byPopularity(matches.filter((t) => t.name.toLowerCase().includes(` to ${target}`)));
    add(named.filter((t) => t.name.toLowerCase().startsWith(from))); add(named);
  }
  // An everyday word goes to the tools made for that job, unless a tool carries the word in its own name.
  const plain = core.some((w) => SAME[w] && !matches.some((t) => t.name.toLowerCase().split(/\s+/).includes(w)));
  const same = () => { for (let i = 0; i < 3; i++) if (core.some((w) => SAME[w]?.[i])) add(searchPopular(matches, [...new Set(core.map((w) => SAME[w]?.[i] ?? SAME[w]?.[0] ?? w))].join(" "), limit)); };
  if (plain) { same(); const usual = [...found].filter((t) => STARTERS[kind]?.includes(t.id)), rest = [...found]; found.clear(); add(usual); add(rest); }   // the usual tool before its special cases
  add(searchPopular(matches, q, limit)); add(searchPopular(matches, core.join(" "), limit));
  if (!plain) same();
  return [...found].slice(0, limit);
}
