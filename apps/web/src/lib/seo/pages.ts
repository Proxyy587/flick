import type { Category } from "@flick/core";
import { BRAND } from "../brand";

export interface StaticSeo { title: string; desc: string; h1: string; index: boolean }

export const STATIC_PAGES: Record<string, StaticSeo> = {
  "/": {
    title: `${BRAND.name}: Free File Tools, No Upload, No Signup`,
    desc: "Free, open-source file tools in your browser: compress images, merge PDFs, convert, OCR, remove backgrounds, record your screen. No upload, no signup.",
    h1: BRAND.tagline, index: true,
  },
  "/tools/": { title: "All Free Online Tools: Images, PDF, Developer, Text", desc: "Browse every tool: image converters and compressors, PDF merge and split, JSON, Base64, hashes, text utilities and more. Free, on your device.", h1: "All tools", index: true },
  "/workflows/": { title: "Workflows: Chain File Tools into One Repeatable Run", desc: "Chain tools such as resize, compress, convert and merge into a workflow you can save, import, export and share. Everything runs on your device.", h1: "Workflows", index: true },
  "/download/": { title: "Download the Desktop App for Mac, Windows and Linux", desc: "The same tools in a native desktop window, with a quick launcher and native file dialogs. Beta. Build status for each system is listed honestly.", h1: "Desktop app", index: true },
  "/home/": { title: "Home", desc: "Your tools, favorites and recent files.", h1: "Home", index: false },
  "/favorites/": { title: "Favorites", desc: "Tools you starred.", h1: "Favorites", index: false },
  "/recent/": { title: "Recent tools", desc: "Tools you opened lately.", h1: "Recent", index: false },
  "/settings/": { title: "Settings", desc: "Theme, motion and local data.", h1: "Settings", index: false },
};

/** Tools drawn by a client-only editor (components/studios.tsx). Their server HTML has no h1, so the page adds one for readers without JavaScript. */
export const STUDIO_IDS = new Set(["pdf-editor", "latex-editor", "flashcard-maker", "invoice-generator", "resume-builder", "screen-recorder", "background-remover", "image-to-text", "image-annotator", "share-safely", "scan-to-pdf", "burn-subtitles", "read-aloud", "audio-recorder"]);

export const CATEGORY_SEO: Record<Category, { title: string; desc: string; h1: string }> = {
  images: { title: "Free Image Tools: Compress, Convert, Edit, Effects", desc: "Compress, resize, convert, crop, watermark and edit images, add filters and effects, make GIFs, icons and mockups. Free, and pictures stay on your device.", h1: "Image tools" },
  pdf: { title: "Free PDF Tools: Merge, Split, Edit, Compress, Convert", desc: "Merge, split, edit, compress, annotate, number and convert PDFs, and inspect their structure. Free, and your PDFs stay on your device.", h1: "PDF tools" },
  media: { title: "Audio and Video Tools: Trim, Convert, Inspect, Generate", desc: "Inspect, trim, join and convert audio, extract video frames, make GIFs and generate tones. Free, and your recordings stay on your device.", h1: "Media tools" },
  developer: { title: "Free Developer Tools: JSON, JWT, Base64, SQL, Regex, cURL", desc: "Format SQL, HTML and CSS, decode JWTs, encode Base64 and hex, build cURL and fetch code, and work out subnets. Free, and nothing you paste is uploaded.", h1: "Developer tools" },
  data: { title: "Data Tools: CSV and JSON Analyze, Clean, Convert, Query", desc: "Analyze, clean, chart, query and convert CSV and JSON, infer schemas and generate mock data. Free, and your data stays on your device.", h1: "Data tools" },
  text: { title: "Free Text Tools: Count, Sort, Clean, Markdown, Fancy Text", desc: "Count words, sort and dedupe lines, convert case, extract emails and links, convert Markdown and make fancy Unicode text. Free, and private.", h1: "Text tools" },
  design: { title: "Design Tools: Colors, Gradients, CSS Generators, SVG", desc: "Pick colours, build palettes and gradients, generate CSS shadows, glass and buttons, and optimize SVG. Free, and on your device.", h1: "Design tools" },
  utilities: { title: "Utility Tools: Calculators, Converters, QR Codes, Dates", desc: "Unit converters, loan and percentage calculators, QR codes, barcodes, date and time maths. Free, and everything runs on your device.", h1: "Utility tools" },
  business: { title: "Business Tools: Invoices, Receipts, Margins, ROI", desc: "Make invoices, receipts and quotes as PDF and calculate margins, markup, break-even, ROI and ad metrics. Free, and your figures stay on your device.", h1: "Business tools" },
  social: { title: "Social Media Tools: Image Sizes, Captions, Hashtags", desc: "Make post images and banners at the right size, count characters, format captions and hashtags and split threads. Free, on your device.", h1: "Social media tools" },
  security: { title: "Security Tools: Passwords, Keys, Encryption, EXIF", desc: "Generate passwords, PINs and keys, encrypt files and text, make 2FA codes and remove photo metadata. Free, and processed on your device.", h1: "Security tools" },
  files: { title: "File Tools: Inspect, ZIP, Compare, Duplicates, Hex", desc: "Inspect and identify files, open and create ZIP archives, find duplicates, compare files and read raw bytes. Free, and files stay on your device.", h1: "File tools" },
};
