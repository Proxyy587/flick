import { searchTools, type ToolDefinition } from "@gizmobit/core";

/** Curated by how often people search for each job, most wanted first. Ids that are not in the registry are ignored, so this list can run ahead of the catalog. */
export const POPULAR_IDS = [
  "pdf-editor", "latex-editor", "image-to-text", "background-remover", "screen-recorder", "resume-builder", "flashcard-maker", "pdf-merge", "pdf-compress", "pdf-split", "pdf-to-jpg", "image-compressor", "image-converter", "jpg-to-png", "png-to-jpg", "webp-to-jpg",
  "image-resizer", "json-formatter", "jwt-decoder", "base64", "uuid-generator", "qr-code-generator", "word-counter", "password-generator", "hash-generator", "regex-tester",
  "image-cropper", "pdf-rotate", "pdf-to-png", "images-to-pdf", "pdf-to-text", "png-to-webp", "jpg-to-webp", "image-background", "remove-solid-background", "svg-to-png",
  "timestamp-converter", "color-picker", "case-converter", "text-diff", "url-encoder", "csv-to-json", "json-to-csv", "yaml-json", "sql-formatter", "cron-expression-helper",
  "loan-calculator", "percentage-calculator", "scientific-calculator", "unit-converter", "age-calculator", "bmi-calculator", "emi-calculator", "length-converter", "temperature-converter", "tip-calculator",
  "invoice-generator", "receipt-generator", "text-to-pdf", "markdown-to-html", "markdown-to-pdf", "pdf-add-watermark", "pdf-sign", "pdf-extract-pages", "pdf-delete-pages", "pdf-reorder-pages",
  "lorem-ipsum-generator", "slug-generator", "character-counter", "remove-duplicate-lines", "sort-lines", "find-replace", "fancy-text-generator", "extract-emails", "extract-urls", "title-case-converter",
  "gif-maker", "favicon-generator", "image-to-ico", "meme-generator", "photo-editor", "screenshot-studio", "image-watermark", "image-splitter", "circle-crop", "rounded-corners",
  "css-gradient-generator", "box-shadow-generator", "contrast-checker", "palette-generator", "svg-optimizer", "css-minifier", "html-formatter", "url-parser", "curl-converter", "gitignore-generator",
  "file-checksum", "zip-extractor", "zip-creator", "file-inspector", "hex-viewer", "encrypt-file", "totp-generator", "exif-viewer", "exif-remover", "text-redactor",
  "audio-trimmer", "audio-to-wav", "video-to-gif", "trim-video", "compress-video", "audio-joiner", "video-frame-extractor",
  "youtube-thumbnail-maker", "instagram-post-maker", "open-graph-image-maker", "social-character-counter", "hashtag-formatter",
];
const RANK = new Map(POPULAR_IDS.map((id, i) => [id, i]));
export const popularRank = (id: string) => RANK.get(id) ?? Infinity;
/** Most wanted first, then everything else A to Z. */
export const byPopularity = <T extends Pick<ToolDefinition, "id" | "name">>(list: T[]): T[] =>
  [...list].sort((a, b) => popularRank(a.id) - popularRank(b.id) || a.name.localeCompare(b.name));
export const popularTools = <T extends Pick<ToolDefinition, "id" | "name">>(list: T[], n: number): T[] => byPopularity(list).filter((t) => RANK.has(t.id)).slice(0, n);

/** Search where, between equally good matches, the tool people use most comes first. */
export const searchPopular = (tools: ToolDefinition[], q: string, limit = 20) =>
  searchTools(tools, q, limit, (t) => { const r = popularRank(t.id); return r === Infinity ? 0 : Math.max(1, 15 - r * 0.15); });
