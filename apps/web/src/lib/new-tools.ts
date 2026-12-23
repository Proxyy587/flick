/** Tools added most recently, newest first. Shown in the "New" section on Home and All tools. Ids missing from the registry are ignored. */
export const NEW_TOOLS: { id: string; added: string }[] = [
  ...["document-summarizer", "pdf-to-word", "share-safely", "image-annotator", "scan-to-pdf", "read-aloud", "audio-recorder", "office-to-pdf", "zip-with-password", "audio-cleaner", "burn-subtitles", "video-to-size", "video-joiner", "video-sound-cleaner", "audio-compressor", "document-to-text"].map((id) => ({ id, added: "2026-12-23" })),
  ...["aadhaar-validator", "iban-validator", "isbn-validator", "indian-number-format", "word-frequency-counter", "palindrome-checker", "day-of-week-finder", "csv-to-markdown-table", "add-prefix-suffix-to-lines", "lines-to-comma-list"].map((id) => ({ id, added: "2026-12-20" })),
  ...["compress-image-to-kb", "passport-photo-maker", "gst-calculator", "hra-calculator", "pan-validator", "gstin-validator", "luhn-checker", "remove-line-breaks", "reverse-text", "text-repeater"].map((id) => ({ id, added: "2026-12-17" })),
];
export const NEW_IDS = new Set(NEW_TOOLS.map((t) => t.id));
export const newTools = <T extends { id: string }>(all: T[], n = 12): T[] => NEW_TOOLS.map((t) => all.find((x) => x.id === t.id)).filter((x): x is T => !!x).slice(0, n);
