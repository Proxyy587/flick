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
  "screen-recorder": {
    keyword: "screen recorder", more: ["free screen recorder", "record screen online", "screen recorder with audio", "screen recorder no watermark", "loom alternative", "record screen and webcam"],
    title: "Free Online Screen Recorder: No Watermark, No Limit", desc: "Record your screen, a window or a tab with audio and an optional webcam bubble. Free, no watermark, no time limit, no sign-up. Saved on your device.",
    h1: "Free screen recorder with no watermark or time limit",
    intro: "Record a tutorial, a bug report, a demo or a meeting from your browser. Choose the whole screen, one window or a single tab, add your microphone and an optional webcam bubble, and press Start. The video is made on your device and saved as a file: it is never uploaded, there is no watermark and no five-minute cap. When you stop, trim it, turn it into a GIF or compress it right here.",
    steps: ["Choose what to include: computer audio, microphone and an optional webcam bubble, plus quality and frame rate.", "Press Start recording and pick a screen, window or tab in the browser's sharing dialog. Tick Share audio to include its sound.", "After the countdown, do what you want to show. Pause or stop from this page, or use the browser's Stop sharing button.", "Preview the recording, rename it, and press Download. You can also trim it, make a GIF or compress it next."],
    faq: [
      ["Is there a time limit or a watermark?", "No. The only limits are your device's memory and disk space. A long, high-quality recording makes a large file, so use the Small file quality for hours of video."],
      ["Is my recording uploaded?", "No. It is recorded and saved in your browser. Nothing is sent to a server."],
      ["Can it record sound?", "Yes: your microphone, and the computer's audio when you share a tab (all browsers) or a screen (Chrome and Edge on Windows and ChromeOS) and tick Share audio. Both are mixed into one track."],
      ["Which format does it save?", "MP4 where your browser can record it (recent Chrome, Edge and Safari), otherwise WebM. WebM files get a duration added so players can show the length. Use Convert to MP4 if you need MP4 and your browser only makes WebM."],
      ["Why does it not work on my phone?", "Phone browsers do not let websites record the screen. Use a desktop browser, or your phone's built-in screen recorder."],
    ],
    related: ["trim-video", "video-to-gif", "compress-video", "video-converter"],
  },
  "resume-builder": {
    keyword: "resume builder", more: ["free resume builder", "cv maker", "ats resume builder", "resume builder no signup", "resume maker pdf", "zety alternative", "fresher resume"],
    title: "Free Resume Builder: ATS-Friendly PDF, No Sign-Up", desc: "Build a clean, ATS-friendly resume with a live preview and download it as a PDF. Free, no sign-up, no watermark, no paywall. Stays on your device.",
    h1: "Free resume builder with no paywall",
    intro: "Fill in your details, watch the resume update beside you, and download a real, selectable-text PDF. Three clean single-column templates, your choice of accent colour, text size, spacing and paper (A4 or Letter), and sections you can rename, hide and reorder. Nothing is uploaded, there is no account, and the download is not locked behind a payment or stamped with a watermark.",
    steps: ["Press Load example to see how a finished resume looks, or Start blank.", "Add your details, summary, experience, education and skills. Write one achievement per line and add numbers where you can.", "Pick a template and accent colour, and use Layout to rename, hide or reorder sections.", "Read the suggestions under Fix before you send, then press Download PDF. Save a backup file to edit it again later."],
    faq: [
      ["Is it really free, with no watermark?", "Yes. There is no account, no trial, no paywall and no watermark. The PDF is yours."],
      ["Is my resume stored on a server?", "No. It is saved in your own browser as you type and is never uploaded. Use Save backup to keep a copy as a file."],
      ["Will applicant-tracking systems read it?", "The templates are single column with real, selectable text and standard headings, which is what these systems parse best. There are no images, tables or text boxes."],
      ["Can I use Hindi or other Indian languages?", "Latin letters, accents, the rupee sign and Devanagari (Hindi, Marathi) are included. Other scripts appear as a question mark and you are told which characters."],
      ["How long should my resume be?", "One page if you have less than ten years of experience, two at most otherwise. The preview shows the page count and warns when you go beyond two."],
    ],
    related: ["pdf-editor", "invoice-generator", "markdown-to-pdf", "word-counter"],
  },
};
