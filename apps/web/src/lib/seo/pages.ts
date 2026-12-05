import type { Category } from "@gizmobit/core";
import { BRAND } from "../brand";

export interface StaticSeo { title: string; desc: string; h1: string; index: boolean }

export const STATIC_PAGES: Record<string, StaticSeo> = {
  "/": {
    title: `${BRAND.name}: Free Image, PDF and Developer Tools`,
    desc: "Convert and compress images, merge and split PDFs, format JSON and more. Free, no sign-up, and files are processed on your device.",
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

export const CATEGORY_SEO: Record<Category, { title: string; desc: string; h1: string }> = {
  images: { title: "Free Image Tools: Compress, Resize, Convert, Crop", desc: "Compress, resize, convert, crop and rotate images, read EXIF data and pull colour palettes. Free, and pictures stay on your device.", h1: "Image tools" },
  pdf: { title: "Free PDF Tools: Merge, Split, Rotate, Reorder", desc: "Merge, split, rotate, reorder and extract PDF pages, read text and clear metadata. Free, and your PDFs stay on your device.", h1: "PDF tools" },
  media: { title: "Audio and Video Tools", desc: "Audio and video tools are on the roadmap. We only list tools that work today.", h1: "Media tools" },
  developer: { title: "Free Developer Tools: JSON, JWT, Base64, UUID, Regex", desc: "Format JSON, decode JWTs, encode Base64, generate UUIDs, test regex and more. Free, and nothing you paste is uploaded.", h1: "Developer tools" },
  data: { title: "Data Converters: CSV, JSON and YAML Online", desc: "Convert between CSV, JSON and YAML in your browser. Free, and your data stays on your device.", h1: "Data tools" },
  text: { title: "Free Text Tools: Count, Sort, Clean and Convert Text", desc: "Count words, sort and dedupe lines, convert case, find and replace, extract emails and links. Free, and private.", h1: "Text tools" },
  design: { title: "Design Tools: Color Converter, Palette, Aspect Ratio", desc: "Convert HEX, RGB and HSL colours, extract palettes from images, work out aspect ratios and add backgrounds. Free, on your device.", h1: "Design tools" },
  utilities: { title: "Utility Tools: Unit, Base and Timestamp Converters", desc: "Convert units, number bases, timestamps and aspect ratios. Free, and everything runs on your device.", h1: "Utility tools" },
  business: { title: "Business Tools", desc: "Invoices, receipts and calculators are on the roadmap. We only list tools that work today.", h1: "Business tools" },
  social: { title: "Social Media Image Tools: Resize, Crop, Backgrounds", desc: "Resize and crop pictures to social media shapes and add backgrounds to screenshots. Free, and on your device.", h1: "Social media tools" },
  security: { title: "Security Tools: Password, Hash, Encrypt and Keys", desc: "Generate passwords and keys, hash text, encrypt and decrypt text, and remove metadata. Free, and processed on your device.", h1: "Security tools" },
  files: { title: "File Tools: Checksum, Inspector, Renamer and ZIP", desc: "Verify checksums, identify file types, rename files in bulk and create ZIP archives. Free, and files stay on your device.", h1: "File tools" },
};
