import { ToolError, type Category, type ToolDefinition } from "@flick/core";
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
const backgroundRemover = defineTool({
  id: "background-remover", name: "Background Remover", description: "Remove the background from a photo in one click, touch it up with a brush, and save a transparent PNG or put it on a new background.", category: "images", alsoIn: ["design", "social"],
  keywords: ["remove background", "background remover", "remove bg", "transparent background", "cut out", "cutout", "make background transparent", "erase background", "remove.bg alternative", "photo background", "product photo", "passport photo", "sticker maker"],
  accepts: { mime: ["image/"], min: 1, max: 40 }, options: [], processing: "local", needsBrowser: true, studio: true,
  async run() { throw new ToolError("The Background Remover is a full editor with its own page. Open it from the Tools list."); },
});
const screenRecorder = defineTool({
  id: "screen-recorder", name: "Screen Recorder", description: "Record your screen, a window or a tab with sound and an optional webcam bubble. Saved on your device, no watermark, no time limit.", category: "media", alsoIn: ["utilities"],
  keywords: ["screen recorder", "record screen", "screen capture", "screen recording", "loom alternative", "record my screen", "record window", "record tab", "webcam", "voice over", "tutorial recorder", "desktop recorder", "screencast"],
  accepts: {}, options: [], processing: "local", needsBrowser: true, studio: true,
  async run() { throw new ToolError("The Screen Recorder runs in the browser and has its own page. Open it from the Tools list."); },
});
const resumeBuilder = defineTool({
  id: "resume-builder", name: "Resume Builder", description: "Build a clean, ATS-friendly resume with a live preview and download it as a PDF. Free, no account, no watermark, nothing uploaded.", category: "business", alsoIn: ["text", "pdf"],
  keywords: ["resume", "cv", "resume builder", "cv maker", "resume maker", "curriculum vitae", "ats resume", "free resume", "job application", "zety alternative", "novoresume alternative", "resume template", "cv template", "fresher resume"],
  accepts: {}, options: [], processing: "local", needsBrowser: true, studio: true,
  async run() { throw new ToolError("The Resume Builder is a full editor with its own page. Open it from the Tools list."); },
});
const invoiceGenerator = defineTool({
  id: "invoice-generator", name: "Invoice Generator", description: "Make a professional invoice with a live preview: GST or VAT, discounts, logo, rupee amounts in words and a UPI QR code. Free PDF, no account, no watermark.", category: "business", alsoIn: ["pdf", "files"],
  keywords: ["invoice", "invoice generator", "invoice maker", "gst invoice", "tax invoice", "bill", "billing", "freelance invoice", "proforma", "quotation", "receipt", "upi qr", "free invoice template", "invoice template", "freshbooks alternative", "invoice pdf"],
  accepts: {}, options: [], processing: "local", needsBrowser: true, studio: true,
  async run() { throw new ToolError("The Invoice Generator is a full editor with its own page. Open it from the Tools list."); },
});
const flashcards = defineTool({
  id: "flashcard-maker", name: "Flashcards and Quiz Maker", description: "Make flashcard decks, learn them with spaced repetition, and test yourself with quizzes and a matching game. Free, no account, saved in your browser.", category: "utilities", alsoIn: ["text"],
  keywords: ["flashcards", "flashcard maker", "quiz maker", "quizlet alternative", "anki alternative", "study", "spaced repetition", "learn", "vocabulary", "revision", "test yourself", "match game", "exam preparation", "memorize", "make a quiz"],
  accepts: {}, options: [], processing: "local", needsBrowser: true, studio: true,
  async run() { throw new ToolError("The Flashcards and Quiz Maker has its own page. Open it from the Tools list."); },
});
const studio = (id: string, name: string, description: string, category: Category, keywords: string[], accepts: ToolDefinition["accepts"], alsoIn: Category[] = []) => defineTool({
  id, name, description, category, alsoIn, keywords, accepts, options: [], processing: "local", needsBrowser: true, studio: true,
  async run() { throw new ToolError(`${name} is a full editor with its own page. Open it from the Tools list.`); },
});
const imageAnnotator = studio("image-annotator", "Annotate Image", "Draw arrows, boxes, notes, numbers and highlights on a screenshot or photo, or cover something for good.", "images", ["annotate image", "annotate screenshot", "draw on image", "add arrow to picture", "markup", "highlight screenshot", "blur part of image", "pixelate", "add text to image", "numbered steps"], { mime: ["image/"], min: 1, max: 1 }, ["design", "utilities"]);
const shareSafely = studio("share-safely", "Share Safely", "Finds emails, phone numbers, card and ID numbers in a screenshot, covers them for good, and drops the hidden data in the file.", "images", ["hide personal information", "redact screenshot", "blur sensitive info", "hide phone number in screenshot", "censor image", "screenshot privacy", "remove personal data from image"], { mime: ["image/"], min: 1, max: 1 }, ["security", "utilities"]);
const scanToPdf = studio("scan-to-pdf", "Scan to PDF", "Turn photos of paper into a clean PDF: straighten each page by its corners, whiten the paper and put the pages in order.", "pdf", ["scan to pdf", "scan document", "photo to pdf scanner", "document scanner", "camscanner alternative", "straighten photo of paper", "scan receipt"], { mime: ["image/"], min: 1, max: 60 }, ["images", "business"]);
const burnSubtitles = studio("burn-subtitles", "Burn In Subtitles", "Put captions into the picture of a video so they show everywhere. Load an SRT or WebVTT file, or type them, and see them live.", "media", ["burn subtitles", "hardcode subtitles", "add captions to video", "add srt to video", "embed subtitles", "open captions", "subtitle video"], { mime: ["video/"], min: 1, max: 1 }, ["social"]);
const readAloud = studio("read-aloud", "Read Aloud", "Listen to text, a PDF or a Word file with your device's own voices. Follows along sentence by sentence.", "text", ["read aloud", "text to speech", "tts", "listen to pdf", "read text out loud", "voice reader", "speak text"], { text: true, mime: ["application/pdf", "text/", "application/vnd.openxmlformats-officedocument."], min: 0, max: 1 }, ["utilities", "pdf"]);
const audioRecorder = studio("audio-recorder", "Voice Recorder", "Record your microphone with a live level, pause and trim the ends, then save an M4A, WebM or WAV. Nothing leaves your device.", "media", ["voice recorder", "record audio", "microphone recorder", "sound recorder", "voice memo", "record voice online", "dictaphone"], {}, ["utilities"]);
export const studioTools: ToolDefinition[] = [latexEditor, imageToText, backgroundRemover, screenRecorder, resumeBuilder, invoiceGenerator, flashcards, imageAnnotator, shareSafely, scanToPdf, burnSubtitles, readAloud, audioRecorder];
