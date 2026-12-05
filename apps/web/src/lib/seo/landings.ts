import type { HubCopy, LandingCopy } from "./types";
import { LANDINGS_A } from "./landings-a";
import { LANDINGS_B } from "./landings-b";

export const LANDINGS: LandingCopy[] = [...LANDINGS_A, ...LANDINGS_B];

/** /pdf-editor/ has no single tool behind it, so it is honest about what the PDF tools can and cannot do. */
export const HUBS: HubCopy[] = [
  {
    slug: "pdf-editor",
    keyword: "pdf editor", more: ["edit pdf online", "free pdf editor", "organize pdf pages"],
    title: "PDF Editor: Merge, Split, Rotate and Reorder Pages", desc: "Organise PDFs on your device: merge, split, rotate, reorder, extract pages, read text and clear metadata. It does not edit text inside pages.",
    h1: "Free PDF page editor",
    intro: "These tools change the structure of a PDF: which pages it has, in what order and at what angle. Each one runs on your device with no upload. They do not rewrite the text or images inside a page, so this is a page organiser rather than a full document editor.",
    steps: ["Pick the job from the list below.", "Add your PDF in the tool that opens.", "Run it and download the new PDF.", "Chain tools by feeding one result into the next."],
    faq: [["Can I edit the text inside a PDF?", "No. There is no text or image editing yet. You can merge, split, rotate, reorder and extract pages, read the text, and clear metadata."], ["Can I fill in forms or sign a PDF?", "No, not at this time."], ["Are my PDFs uploaded?", "No. They are processed on your device."], ["Can I compress a PDF?", "Not yet. You can convert pages to images and compress those, but that does not make a smaller PDF."]],
    related: ["pdf-merge", "pdf-split", "pdf-rotate", "pdf-reorder-pages", "pdf-extract-pages"],
    links: [
      ["merge-pdf", "Join several PDFs into one, in the order you choose."],
      ["split-pdf", "Break a PDF into single pages or parts."],
      ["rotate-pdf", "Turn all or chosen pages by 90, 180 or 270 degrees."],
      ["reorder-pdf-pages", "Set a new page order, or reverse it."],
      ["extract-pdf-pages", "Keep only the pages you list, which also deletes the rest."],
      ["pdf-to-text", "Copy the text out of a PDF that has a text layer."],
      ["pdf-to-jpg", "Turn pages into JPG pictures."],
      ["remove-pdf-metadata", "Clear author, title and producer fields."],
    ],
    cannot: ["Edit or replace text inside a page", "Add, move or delete images on a page", "Fill in or sign forms", "Compress a PDF to a smaller file", "Read scanned pages (no OCR)"],
  },
];
