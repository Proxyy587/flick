import type { PageCopy } from "./types";

/** Full tools with their own editor: OCR, background remover, screen recorder, resume builder, flashcards. */
export const TOOL_SEO_S16: Record<string, PageCopy> = {
  "image-to-text": {
    keyword: "image to text", more: ["ocr online free", "extract text from image", "photo to text", "scanned pdf to text", "jpg to text", "hindi ocr", "searchable pdf"],
    title: "Image to Text (OCR): Free, No Upload, 26 Languages", desc: "Read text from photos, screenshots, scans and PDFs in 26 languages, including Hindi. Free OCR with no upload and no sign-up. Copy, .txt or searchable PDF.",
    h1: "Image to text: free OCR that never uploads your file",
    intro: "Drop a photo, screenshot, scan or PDF and get the text back in seconds. The reader runs inside your browser, so receipts, IDs and contracts stay on your device. Pick up to three languages at once, check the result against the picture, fix typos in place, then copy it, save it as a .txt file or build a searchable PDF.",
    steps: ["Drop pictures or a PDF, or paste a screenshot with Ctrl or Cmd plus V.", "Choose the language of the text. Add a second one if the page mixes two, such as English and Hindi.", "Wait for the reading to finish. Turn on Show words to see what was found and where.", "Fix any mistakes in the text box, then press Copy, Download .txt or Searchable PDF."],
    faq: [
      ["Is it free, and are my files uploaded?", "It is free with no sign-up and no page limit beyond 60 pages per session. Nothing is uploaded: the reading engine and the language files are served from this site and run on your device."],
      ["Which languages are supported?", "26, including English, Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Urdu, Arabic, Spanish, French, German, Chinese, Japanese and Korean. You can combine up to three."],
      ["How accurate is it?", "On clean printed text it is very good. Blurry photos, curved pages, small print and handwriting are harder: use Boost contrast, rotate the page, or pick another Layout. Confidence is shown so you know when to check."],
      ["Can it read a scanned PDF?", "Yes. Each page is turned into a picture and read. Download Searchable PDF to get your scan back with text you can select and search."],
      ["How big is the download?", "The reading engine is about 4 MB and each language is 1 to 3 MB. They come from this site, are fetched the first time you read, and your browser keeps them for next time."],
    ],
    related: ["pdf-to-text", "image-compressor", "pdf-merge", "images-to-pdf"],
  },
  "background-remover": {
    keyword: "background remover", more: ["remove background from image", "remove bg free", "make background transparent", "transparent png maker", "remove.bg alternative", "cutout tool"],
    title: "Free Background Remover: No Upload, No Watermark", desc: "Remove the background from any photo free: no watermark, no sign-up, no upload. Touch up with a brush, then save a transparent PNG or a new background.",
    h1: "Remove image backgrounds for free, with no watermark",
    intro: "Drop a photo and the subject is cut out automatically in a few seconds. An AI model runs inside your browser, so your pictures are never uploaded and there is no daily limit, watermark or paid tier. Fix any mistakes with the Erase and Restore brush, soften or sharpen the edges, then download a transparent PNG or place the subject on a colour, gradient, blurred copy of the original or another photo.",
    steps: ["Drop one or more pictures, or paste one from your clipboard.", "Wait while the subject is found. The first time, the model downloads once (4.5 MB for Fast, 44 MB for Best quality).", "Use Erase and Restore to fix any edge, and the Edges sliders to make the outline cleaner.", "Pick a background (or keep it transparent), choose the format and size, and press Download. With several pictures, use Download all."],
    faq: [
      ["Is it really free, with no watermark?", "Yes. There is no watermark, no daily limit, no credits and no account. The page is open source (MIT)."],
      ["Are my photos uploaded?", "No. The model runs on your device. The only download is the model itself, from this site, the first time you use it."],
      ["Which quality should I choose?", "Best quality is sharper around hair and fine detail but downloads 44 MB once. Fast is 4.5 MB and fine for clear objects and people against a plain background."],
      ["What works best?", "A clear subject that stands out from its background. Very busy or similar-coloured backgrounds, glass and wispy hair are harder, which is what the Erase and Restore brush is for."],
      ["Which formats can I save?", "PNG (keeps transparency), WebP and JPG. JPG cannot be transparent, so the background becomes white unless you pick one."],
    ],
    related: ["image-compressor", "image-resizer", "image-cropper", "image-converter"],
  },
};
