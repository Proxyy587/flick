/** Hand-picked sets for a job, shown above the full list on All tools. A test checks every id exists. */
export const COLLECTIONS: { id: string; name: string; blurb: string; tools: string[] }[] = [
  { id: "share", name: "Before you share a file", blurb: "Strip what travels hidden, lock what is private.", tools: ["exif-remover", "pdf-remove-metadata", "image-metadata", "pdf-redact", "text-redactor", "pdf-protect", "encrypt-file", "zip-creator"] },
  { id: "forms", name: "Forms and applications", blurb: "Get a photo, a signature or a PDF to the size asked for.", tools: ["image-compressor", "image-resizer", "image-cropper", "images-to-pdf", "pdf-merge", "pdf-compress", "background-remover", "image-to-text"] },
  { id: "money", name: "Freelance and small business", blurb: "Quote, bill, get paid and keep the sums right.", tools: ["invoice-generator", "gst-calculator", "emi-calculator", "freelance-rate-calculator", "pdf-editor", "compound-interest-calculator", "unit-price-comparison", "hra-calculator"] },
  { id: "study", name: "Study and writing", blurb: "Notes, essays, citations and revision.", tools: ["flashcard-maker", "word-counter", "latex-editor", "pdf-to-text", "image-to-text", "resume-builder", "markdown-editor", "sort-lines"] },
  { id: "dev", name: "Developer daily", blurb: "The ones you open ten times a day.", tools: ["json-formatter", "jwt-decoder", "base64", "regex-tester", "text-diff", "sql-formatter", "hash-generator", "timestamp-converter"] },
];
