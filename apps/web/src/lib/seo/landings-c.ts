import type { LandingCopy } from "./types";

/** Keyword pages for the full tools (OCR first; the others add theirs in their own tickets). */
export const LANDINGS_C: LandingCopy[] = [
  {
    slug: "image-to-text", tool: "image-to-text", primary: true,
    keyword: "image to text", more: ["jpg to text", "picture to text converter", "photo to text online", "extract text from image"],
    title: "Image to Text Converter: Free OCR, No Upload", desc: "Convert an image to text free: read JPG, PNG and WebP pictures and screenshots in 26 languages. Runs in your browser, nothing is uploaded, no sign-up.",
    h1: "Image to text converter",
    intro: "Turn any picture with writing on it into text you can edit. Drop a JPG, PNG or WebP file, or paste a screenshot, and the text appears next to the picture. It runs on your device, so nothing is sent to a server.",
    steps: ["Drop your picture, or paste a screenshot.", "Pick the language of the writing.", "Wait a few seconds for the text to appear.", "Correct it if needed, then copy it or download a .txt file."],
    faq: [["Is this image to text converter free?", "Yes. No sign-up, no watermark and no daily limit."], ["Is my picture uploaded?", "No. It is read on your device."], ["Why is some text wrong?", "Blurry, tilted or tiny writing is hard to read. Try Boost contrast, rotate the picture, or change Layout."], ["Can it read several pictures?", "Yes, up to 60 pages at once. They are combined into one text with optional page headings."]],
    related: ["image-to-text", "pdf-to-text", "image-compressor", "image-resizer"],
  },
  {
    slug: "ocr-online", tool: "image-to-text",
    keyword: "ocr online", more: ["free ocr", "ocr no upload", "online ocr tool", "text recognition online"],
    title: "Free OCR Online: Private, in Your Browser, 26 Languages", desc: "Free online OCR that runs in your browser: read scans, photos and PDFs in 26 languages and keep your documents private. No upload, no account.",
    h1: "Free OCR online, without uploading your documents",
    intro: "Most online OCR sites upload your file to a server. This one does not: the recognition engine runs inside your browser tab. Use it for receipts, ID cards, forms, book pages and screenshots, then copy the text or save a searchable PDF.",
    steps: ["Drop a scan, photo or PDF.", "Choose one to three languages.", "Check the result against the picture, with Show words if you like.", "Copy it, save it as .txt, or download a searchable PDF."],
    faq: [["What makes this OCR private?", "The engine and language files are downloaded once from this site and run locally. Your file never leaves the device."], ["Does it need an account or credits?", "No account, no credits and no trial."], ["Does it keep the layout?", "It keeps line breaks and paragraphs. The Searchable PDF option keeps the original picture with an invisible text layer on top."], ["Is it open source?", "Yes. The app is MIT licensed and uses the open Tesseract engine."]],
    related: ["image-to-text", "pdf-to-text", "pdf-merge", "pdf-compress"],
  },
  {
    slug: "pdf-ocr", tool: "image-to-text",
    keyword: "pdf ocr", more: ["scanned pdf to text", "make pdf searchable", "ocr pdf free", "convert scanned pdf to text"],
    title: "PDF OCR: Make a Scanned PDF Searchable and Copyable", desc: "OCR a scanned PDF free: get its text, or download a searchable PDF you can select and search. No upload, no sign-up, runs in your browser.",
    h1: "OCR a scanned PDF",
    intro: "A scanned PDF is only pictures of pages, so you cannot search or copy it. Drop it here and each page is read, then you can copy the text or download a new PDF that looks the same but has real, searchable text.",
    steps: ["Drop your scanned PDF (up to 60 pages).", "Choose the language of the document.", "Wait while each page is read. The first page is slowest because the language loads.", "Download Searchable PDF, or copy the text."],
    faq: [["Does it change how my PDF looks?", "No. The searchable PDF keeps the page pictures and adds an invisible text layer."], ["Is there a page limit?", "Up to 60 pages per session, and files up to 60 MB."], ["Is my PDF uploaded?", "No. It is processed in your browser."], ["Can I OCR a password-protected PDF?", "Remove the password first with the Unlock PDF tool, then drop it in here."]],
    related: ["image-to-text", "pdf-unlock", "pdf-to-text", "pdf-compress"],
  },
  {
    slug: "hindi-ocr", tool: "image-to-text", preset: { lang: "hin" },
    keyword: "hindi ocr", more: ["image to hindi text", "hindi image to text", "hindi text from photo", "devanagari ocr"],
    title: "Hindi OCR: Image to Hindi Text, Free and Private", desc: "Read Hindi text from photos, scans and PDFs free. Devanagari OCR that runs in your browser: no upload, no sign-up. Add English for mixed pages.",
    h1: "Hindi OCR: convert an image to Hindi text",
    intro: "Hindi is selected for you. Drop a photo, a scanned page or a PDF and the Devanagari text is read on your device. For pages that mix Hindi and English, add English as a second language. Clear, well-lit, straight pictures give the best result.",
    steps: ["Drop your Hindi picture or PDF.", "Hindi is already chosen. Add English if the page has both.", "Wait for the reading to finish.", "Fix any mistakes, then copy the text or download it."],
    faq: [["Does it read Hindi accurately?", "Printed Devanagari is read well when the picture is sharp. Handwriting and very small print are much harder."], ["Can it read Hindi and English together?", "Yes. Add English as a second language."], ["Is it free and private?", "Yes. No sign-up, and nothing is uploaded."], ["Which other Indian languages work?", "Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi and Urdu."]],
    related: ["image-to-text", "pdf-to-text", "image-resizer", "image-compressor"],
  },
];
