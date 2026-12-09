import { ToolError, type ToolDefinition } from "@gizmobit/core";
import { defineTool } from "../util";

/** Full-screen editors. They have their own page in the app; `run` only explains that. */
const latexEditor = defineTool({
  id: "latex-editor", name: "LaTeX Editor", description: "Write LaTeX with a live PDF preview, like Overleaf. Projects, templates, bibliography.", category: "pdf", alsoIn: ["text", "developer"],
  keywords: ["latex", "tex", "overleaf", "pdflatex", "xelatex", "lualatex", "bibtex", "beamer", "thesis", "math", "paper", "compile latex"],
  accepts: { text: true }, options: [], processing: "local", needsBrowser: true, studio: true,
  async run() { throw new ToolError("The LaTeX editor is a full editor with its own page. Open it from the Tools list."); },
});
const imageToText = defineTool({
  id: "image-to-text", name: "Image to Text (OCR)", description: "Read the text in a photo, screenshot, scan or PDF in 26 languages. Copy it, download it, or make a searchable PDF.", category: "images", alsoIn: ["pdf", "text"],
  keywords: ["ocr", "image to text", "extract text from image", "picture to text", "scan to text", "photo to text", "jpg to text", "png to text", "scanned pdf to text", "hindi ocr", "read text from image", "text recognition", "searchable pdf", "tesseract"],
  accepts: { mime: ["image/", "application/pdf"], min: 1, max: 60 }, options: [], processing: "local", needsBrowser: true, studio: true,
  async run() { throw new ToolError("Image to Text is a full editor with its own page. Open it from the Tools list."); },
});
export const studioTools: ToolDefinition[] = [latexEditor, imageToText];
