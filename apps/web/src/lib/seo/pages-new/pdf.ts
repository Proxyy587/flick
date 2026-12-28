import type { PageCopy } from "../types";

/** Words around the tool pages in this category. Each entry replaces those parts of the older copy, so the steps always name what is really on the page. */
export const pdf: Record<string, Partial<PageCopy>> = {
  "pdf-reorder-pages": {
    intro: "Drag the pages into the order you want and save a new PDF. In a long document you can type the order instead, such as 3, 1, 2. Pages you leave out of a typed order are dropped. It runs on your device.",
    faq: [
      ["How do I reverse a PDF?", "Type a range backwards under New order, for example 5-1 for a five page file. Reverse PDF Pages does the same without typing."],
      ["What happens to pages I do not list?", "They are dropped from the new file. Dragging keeps every page."],
      ["Is my PDF uploaded?", "No."],
    ],
  },
  "pdf-metadata": {
    intro: "Open a PDF to read its page count, page size, title, author, subject, creator, producer and dates. Switch on Make a copy without these details to download a clean copy. It runs on your device.",
  },
  "pdf-to-images": {
    intro: "Save the pages of a PDF as PNG or JPG pictures. You choose the kind of picture, how sharp it is and which pages to include. It runs on your device.",
    faq: [
      ["Which format should I pick?", "PNG for sharp text and graphics, JPG for smaller files with photos."],
      ["How do I get sharper images?", "Move the Sharpness slider to the right. The pictures get larger and so do the files."],
      ["Is my PDF uploaded?", "No."],
    ],
  },
  "pdf-studio": {
    faq: [
      ["Do I have to use all three features?", "No, but you must use at least one: a watermark, a corner stamp or a new page order."],
      ["Can I drop pages?", "Yes. Pages you leave out of Page order are removed from the result."],
      ["Why use this over the separate tools?", "It saves doing several runs. For more control, such as angle, size or page range for the watermark, use the Add Watermark tool."],
      ["Does the watermark work with accents or non-Latin text?", "It uses a standard Latin font, so stick to basic Latin letters, numbers and punctuation."],
    ],
  },
  "pdf-compress": {
    intro: "Most of the weight in a large PDF is pictures, so this tool saves them again in a smaller form and tidies the rest of the file. You choose how far to go, or keep the pictures untouched. Your file stays on your device.",
    faq: [
      ["How much smaller will it get?", "It depends on what is inside. PDFs full of photos or scans usually shrink the most. A PDF that is only text has little to save."],
      ["What if the file does not get smaller?", "You get your original file back unchanged, with a note explaining that nothing could be saved."],
      ["Will my pictures look worse?", "A little, depending on what you choose. Better pictures is close to the original, Smallest file looks softer, and Keep pictures does not touch them."],
      ["Can I ask for an exact size?", "Not here. Compress PDF to Size lets you name a limit, such as 200 KB."],
      ["Is my PDF uploaded?", "No. The work is done on your device."],
    ],
  },
  "pdf-duplicate-pages": {
    faq: [
      ["Does Extra copies of each count the original?", "No. Setting 2 gives you the original plus two more, so three of that page."],
      ["What is the difference between the two placements?", "After the original turns pages 1, 2, 3 into 1, 2, 2, 3 when you copy page 2. At the end adds the copies after the last page."],
      ["Is there a limit?", "The result can have up to 5,000 pages. Beyond that, use fewer copies."],
      ["Can I rearrange pages at the same time?", "Use the page organizer if you also want to move or rotate pages."],
    ],
  },
  "pdf-sign": {
    faq: [
      ["Is this a legally binding digital signature?", "It is a visible signature mark only. It does not use a certificate and cannot prove who signed. Whether it is accepted depends on the person or organization asking for it."],
      ["How do I get a transparent signature picture?", "Sign on white paper, photograph it, and use the signature extractor to make a transparent PNG first. Then add that picture here."],
      ["Can I sign several pages?", "One signature is placed at a time, on the page you choose. Download the signed PDF and add it again for another page."],
      ["Where does the signature go?", "From the left and From the bottom set the spot, measured in points from the bottom-left corner of the page. At first it sits near the bottom left of the last page."],
    ],
  },
  "pdf-size-analyzer": {
    faq: [
      ["What do the numbers mean?", "They are stored sizes, after the PDF's own compression, which is what counts toward the file size."],
      ["What usually makes a PDF big?", "Photos and scanned pages, followed by embedded fonts. Text and vector drawings are normally small."],
      ["Does it change my PDF?", "No. It only reads the file and shows a report."],
      ["How do I shrink it afterwards?", "If pictures take most of the space, use Compress PDF, which makes them smaller. If you have a limit to meet, use Compress PDF to Size."],
    ],
  },
  "pdf-add-watermark": {
    faq: [
      ["Can a watermark be removed again?", "It is drawn onto the page, so someone with PDF editing software may be able to cover or remove it. Treat it as a label, not protection."],
      ["Can I use an image as a watermark?", "No, this tool is text only."],
      ["What happens with accents or other alphabets?", "The text uses a bold Latin font, so letters outside basic Latin may fail."],
      ["How large is the text?", "It fits the page by itself. To choose, open More settings and type a Text size."],
    ],
  },
  "pdf-add-date": {
    faq: [
      ["Which date does blank use?", "Today's date, taken from your device's clock."],
      ["Can I add Received: before the date?", "Yes. Type it in Words before the date, with a space at the end."],
      ["Can I stamp only the first page?", "Yes. Type 1 in Pages. Leave it blank to stamp all pages."],
      ["Is it the same as a digital timestamp?", "No. It is visible text on the page and does not prove when the file was made or signed."],
    ],
  },
  "pdf-bates-numbering": {
    faq: [
      ["What is Bates numbering?", "A way of giving every page in a set of documents a unique identifier, often used in legal discovery so pages can be cited precisely."],
      ["Can the numbers continue from another file?", "Yes. Set First number to the next value after the last page of the previous file."],
      ["Does it stamp every page?", "Yes, all pages. There is no page range setting."],
      ["Can I put it in a particular corner?", "Yes. Bottom right is the default, and the Where menu offers the other corners and edges."],
    ],
  },
  "text-to-pdf": {
    faq: [
      ["Does it support emoji or non-Latin scripts?", "No. The PDF uses standard fonts, so characters outside Latin text print as a question mark. The result reports how many were replaced."],
      ["Can I use a monospace font for code?", "Yes. Choose Typewriter under Lettering."],
      ["Is there a size limit?", "Text over 5 MB is refused. Split it and convert it in parts."],
      ["Can I search and copy the text in the PDF?", "Yes. It is written as text, not as a picture."],
    ],
  },
  "pdf-to-webp": {
    intro: "Add a PDF and each page you choose is saved as its own WebP picture, a compact format that most modern browsers open. You set the sharpness, the quality and the pages. It needs a recent browser that can draw PDF pages, and the work happens on your device.",
  },
  "pdf-to-jpg": {
    intro: "Add a PDF and every page you choose becomes its own JPG file, ready to email, post or attach where a PDF is not accepted. You set the sharpness, the quality and the pages. It needs a recent browser that can draw PDF pages, and your file stays on your device.",
    faq: [
      ["How do I make the JPG files smaller?", "Move Quality or Sharpness to the left. Both make the files smaller."],
      ["Is the text in the images still selectable?", "No. Each page becomes a flat picture. Use PDF to Text if you need the text."],
      ["Can I convert only some pages?", "Yes. List pages or ranges in the Pages box."],
      ["Is there a page limit?", "Up to 200 pages at a time. Choose a range for longer documents."],
    ],
  },
  "pdf-to-png": {
    intro: "Add a PDF and each page you choose is saved as a lossless PNG, which keeps text and line art sharp. Set the sharpness and pick the pages to save. It needs a recent browser that can draw PDF pages, and the work happens on your device.",
    faq: [
      ["Is there a quality setting?", "No. PNG loses nothing, so there is nothing to trade off. Sharpness sets how large the picture is."],
      ["Are the pages transparent?", "No. Pages are drawn on a white background."],
      ["Why are my PNG files large?", "Pictures that lose nothing take more space, especially when very sharp. Lower the Sharpness or use PDF to JPG for smaller files."],
      ["Is there a page limit?", "Up to 200 pages at a time."],
    ],
  },
  "pdf-odd-even-pages": {
    faq: [
      ["How do I print double-sided on a single-sided printer?", "Print the odd-page file first, put the printed stack back in the tray, then print the even-page file. Whether the even pages need reversing depends on your printer, so test with a few sheets."],
      ["What happens with a one-page PDF?", "There are no even pages, so choosing Even gives a message saying so. Odd or Both gives you that single page."],
      ["How are the output files named?", "The file names end in -odd or -even, so the two are easy to tell apart."],
      ["Does it change the pages?", "No. Pages are copied as they are, only the selection and order change."],
    ],
  },
  "pdf-booklet-maker": {
    faq: [
      ["How do I print it?", "Print all sides double-sided, flipping on the short edge, then fold the stack in half. The result repeats this note along with the number of sheets needed."],
      ["What if my page count is not a multiple of 4?", "Blank pages are added at the end to fill the last sheet, and the result tells you how many."],
      ["Does it work for right-to-left books?", "Yes. Switch on Read from right to left to swap the page order for Arabic, Hebrew or manga."],
      ["Does it change my pages?", "Only their position. Pages are placed side by side, and fitted to the sheet if you choose a paper size."],
    ],
  },
  "pdf-crop": {
    faq: [
      ["Is the cropped area really deleted?", "No. The page is resized so the trimmed area is hidden, but it may still exist inside the file. Do not rely on cropping to remove sensitive material; use Redact PDF for that."],
      ["Why does Cut white space need a recent browser?", "It draws each page to find where the content starts and ends, which needs a browser that can draw PDF pages."],
      ["What does Trim every page the same do?", "It finds one area that holds the content of all the chosen pages, so every page keeps the same size and position."],
      ["Can I crop only some pages?", "Yes. List pages or ranges such as 1-3, 5 in the Pages box."],
    ],
  },
  "pdf-resize-pages": {
    intro: "Pick a new paper size and every page is scaled to fit it. You choose whether pages keep their own direction or all become upright or sideways. Nothing is distorted unless you choose Stretch to fill. It runs on your device.",
    faq: [
      ["Will the text stay sharp?", "Yes. Pages are placed into the new size as they are, not turned into pictures, so text and drawings stay crisp."],
      ["Why do I see blank bands on some pages?", "A page with a different shape leaves empty space at the sides or the top and bottom, so nothing is distorted. Choose Stretch to fill to avoid the space."],
      ["Which sizes can I choose?", "A4, US Letter, US Legal, A5 and A3."],
      ["Can I resize only some pages?", "No. Every page in the file is resized."],
    ],
  },
  "pdf-add-margins": {
    faq: [
      ["Does it shrink my content?", "No. The pages grow, so the page size ends up larger than the original. Run Resize PDF Pages afterwards if you need A4 or Letter again, which will scale the content."],
      ["Can I add a margin on one side only?", "Yes. Set the other sides to 0. At least one side must be greater than 0."],
      ["What does Swap left and right on even pages do?", "It keeps the wide margin on the binding edge when you print on both sides of the paper."],
      ["Is my PDF uploaded?", "No. The pages are rebuilt on your device."],
    ],
  },
  "pdf-unlock": {
    keyword: "unlock pdf",
    more: ["remove pdf password", "remove password from pdf", "pdf restrictions", "decrypt pdf"],
    title: "Unlock PDF: Remove a Password You Know",
    desc: "Remove the password from a PDF you can already open, or lift its limits on printing and copying. The file and password stay on your device.",
    h1: "Remove the password from a PDF",
    intro: "If you are tired of typing the same password, this makes a copy of the PDF that opens without it. It can also lift the limits on printing, copying and editing. It does not guess passwords: if the PDF needs one to open, you have to know it.",
    faq: [
      ["Can it open a PDF if I forgot the password?", "No. It does not guess or crack passwords. You need the one that opens the file."],
      ["What if the PDF opens but will not print or copy?", "Leave the password empty. The copy you download has no such limits."],
      ["Is my password sent anywhere?", "No. The PDF and the password are used on your device and are not uploaded or saved."],
      ["Is there a size limit?", "Yes, PDFs up to 150 MB."],
    ],
    related: ["pdf-protect", "pdf-repair", "pdf-merge", "pdf-to-word"],
  },
  "pdf-protect": {
    keyword: "password protect pdf",
    more: ["lock pdf", "encrypt pdf", "add password to pdf", "protect pdf"],
    title: "Protect PDF: Add a Password on Your Device",
    desc: "Lock a PDF with a password and choose whether readers may print, copy or change it. AES encryption, with no upload.",
    h1: "Put a password on a PDF",
    intro: "Type a password and get a copy of your PDF that asks for it every time it is opened. You can also say whether people may print it, copy from it or change it. The original file is not touched.",
    faq: [
      ["What if I forget the password?", "It cannot be recovered. Keep the original file or save the password somewhere safe."],
      ["Do the limits on printing and copying always hold?", "No. They are a request that most PDF apps follow, but not all. The password to open the file is the real protection."],
      ["What is the second password for?", "It lets you change the limits later. If you leave it empty, a random one is used and not shown."],
      ["Is my PDF uploaded?", "No. It is locked on your device, and the password is not sent anywhere."],
    ],
    related: ["pdf-unlock", "zip-with-password", "password-generator", "pdf-remove-metadata"],
  },
  "pdf-repair": {
    keyword: "repair pdf",
    more: ["fix corrupt pdf", "damaged pdf", "recover pdf", "pdf will not open"],
    title: "Repair PDF: Fix a File That Will Not Open",
    desc: "Rebuild a damaged PDF so it opens again, as far as its pages can still be read. Works on your device, with no upload.",
    h1: "Fix a PDF that will not open",
    intro: "A PDF can break when a download stops early or a disk has a fault. This tool reads what is still there and writes a new, clean file from it. It cannot bring back parts that are missing from the file.",
    faq: [
      ["Can every PDF be repaired?", "No. If too much of the file is missing or it is not a PDF at all, the tool says that nothing could be recovered."],
      ["Will I get all my pages back?", "You get the pages that can still be read. Compare the copy with what you expect before you rely on it."],
      ["Does it work on a PDF with a password?", "Not directly. Remove the password with Unlock PDF first."],
      ["Is my file uploaded?", "No. The repair happens on your device and your original is not changed."],
    ],
    related: ["pdf-unlock", "pdf-compress", "pdf-structure-inspector", "pdf-to-text"],
  },
  "pdf-split-by-size": {
    keyword: "split pdf by size",
    more: ["pdf under 5mb", "split large pdf", "pdf too big to email", "upload limit"],
    title: "Split PDF by Size: Parts Under Your Limit",
    desc: "Cut a large PDF into parts that each fit a size limit, such as 5 MB for an upload form or an email. Done on your device.",
    h1: "Split a PDF into parts under a size limit",
    intro: "When an upload form or an email refuses a large PDF, give the limit and get several smaller PDFs that fit. Pages stay in order and are never cut in half. A megabyte here is one million bytes.",
    faq: [
      ["What if one page is larger than my limit?", "That page becomes a part of its own and stays over the limit. Use Compress PDF first to make its pictures smaller."],
      ["What if my PDF is already small enough?", "The tool tells you so and makes no new files."],
      ["Do the pages lose quality?", "No. They are copied as they are."],
      ["Is my PDF uploaded?", "No. It is split on your device."],
    ],
    related: ["pdf-split", "pdf-compress-to-size", "pdf-compress", "file-splitter"],
  },
  "pdf-split-at-word": {
    keyword: "split pdf by text",
    more: ["split invoices pdf", "split pdf at keyword", "separate documents in pdf"],
    title: "Split PDF at a Word: One File per Invoice",
    desc: "Cut a stack of invoices or letters in one PDF into separate files. A new file starts on each page with your word. No upload.",
    h1: "Split a PDF wherever a word appears",
    intro: "If one PDF holds many invoices, letters or payslips, type a word that appears on the first page of each, such as Invoice No. Every page with that word starts a new file. It reads the text in the PDF, on your device.",
    faq: [
      ["Which word should I choose?", "One that is on the first page of each document and on no other page. If it is on every page, you get one file per page."],
      ["Does it work on scans?", "Only if the scan has a text layer. Make a searchable copy with Image to Text (OCR) first."],
      ["What happens to pages before the first match?", "They go into the first file. You can leave them out under More settings."],
      ["Are my documents uploaded?", "No. The PDF is read and split on your device."],
    ],
    related: ["pdf-split", "pdf-split-by-size", "pdf-extract-pages", "image-to-text"],
  },
  "pdf-remove-blank-pages": {
    keyword: "remove blank pages from pdf",
    more: ["delete empty pages pdf", "blank page remover", "clean up pdf"],
    title: "Remove Blank Pages from a PDF Automatically",
    desc: "Find the empty pages in a PDF and take them out, or only list them. Pages with anything on them are kept. No upload.",
    h1: "Take the blank pages out of a PDF",
    intro: "This tool looks at every page and removes those with nothing on them. A page counts as blank only if it draws nothing at all, so nothing with content is lost. The work is done on your device.",
    faq: [
      ["Why was the blank side of my scan not removed?", "A scanned page is a picture, even when the paper was empty. It is never counted as blank here. Remove such pages with Delete PDF Pages."],
      ["Can I see which pages are blank first?", "Yes. Switch on Only tell me which pages are blank to get a list and no new file."],
      ["Is a page with only a page number blank?", "No. It has text on it, so it stays."],
      ["Is my PDF uploaded?", "No. The pages are checked on your device."],
    ],
    related: ["pdf-delete-pages", "pdf-merge-front-back", "pdf-extract-pages", "pdf-compress"],
  },
  "pdf-compress-to-size": {
    keyword: "compress pdf to 200kb",
    more: ["compress pdf to 100kb", "reduce pdf size to kb", "pdf size limit", "pdf under 1mb"],
    title: "Compress PDF to a Size: 100 KB, 200 KB, 1 MB",
    desc: "Name a size limit and get the best-looking PDF that fits under it. Useful for upload forms. Your file stays on your device.",
    h1: "Make a PDF fit under a size limit",
    intro: "Type the largest size an upload form allows. The tool tidies the file first and then shrinks pictures only as far as needed. If the limit cannot be reached, you get the smallest version it could make and the reason.",
    faq: [
      ["Can it always reach my size?", "No. Text and fonts can only shrink so far. You are told when the limit could not be reached and how small the file got."],
      ["Will the pictures look worse?", "Only if they need to. The gentlest setting that fits your limit is used."],
      ["What if my PDF is already under the limit?", "The tool tells you so and leaves the file alone."],
      ["Is my PDF uploaded?", "No. Everything happens on your device."],
    ],
    related: ["pdf-compress", "pdf-split-by-size", "pdf-size-analyzer", "compress-image-to-kb"],
  },
  "pdf-auto-redact-pii": {
    keyword: "redact personal information pdf",
    more: ["redact aadhaar", "redact pan number", "hide phone number in pdf", "black out card number"],
    title: "Auto Redact PDF: Hide ID Numbers and Emails",
    desc: "Find Aadhaar, PAN, card, GSTIN and IFSC numbers, emails and phone numbers in a PDF and black them out for good. No upload.",
    h1: "Find and black out private details in a PDF",
    intro: "Choose what to look for and the tool searches the text of your PDF, covers each match and lists what it found. Pages with a match become pictures, so the covered text cannot be copied. Always look through the result before you share it.",
    faq: [
      ["Does it find everything private?", "No. Names, addresses, signatures and anything inside a picture are not found. Use Redact PDF to add your own words."],
      ["Can the hidden numbers be recovered?", "Not from the changed pages. They are rebuilt as pictures with the boxes burned in, so there is no text under them."],
      ["Does it work on scans?", "Not without a text layer. Make a searchable copy with Image to Text (OCR) first."],
      ["Can I check first without changing the PDF?", "Yes. Switch on Only list them, change nothing."],
      ["Is my PDF uploaded?", "No. It is searched and changed on your device."],
    ],
    related: ["pdf-redact", "pdf-redaction-checker", "privacy-risk-scanner", "pdf-remove-metadata"],
  },
  "pdf-redaction-checker": {
    keyword: "check pdf redaction",
    more: ["hidden text under black box", "redaction failed", "is my pdf really redacted"],
    title: "PDF Redaction Checker: Find Text Under Boxes",
    desc: "See whether words under black boxes in a PDF can still be copied. Lists the pages with hidden text. Runs on your device.",
    h1: "Check if blacked-out text in a PDF is really gone",
    intro: "A black box drawn over a word often only covers it, and anyone can still select and copy what is below. This tool looks for text under dark boxes and shows what it finds, so you can fix the file before you share it.",
    faq: [
      ["What should I do if hidden text is found?", "Do not share the file. Go back to the original, use Redact PDF, which removes the text for real, and check the new file here."],
      ["Does a clear result mean the PDF is safe to share?", "No. It only means no text was found under dark boxes. Private details can still be in plain view or in the document details."],
      ["Does it work on scans?", "A scan without a text layer has no text to copy, and the tool tells you so."],
      ["Is my PDF uploaded?", "No. It is checked on your device."],
    ],
    related: ["pdf-redact", "pdf-auto-redact-pii", "privacy-risk-scanner", "pdf-remove-metadata"],
  },
  "pdf-invert-colours": {
    keyword: "invert pdf colors",
    more: ["dark mode pdf", "white text on black pdf", "night mode pdf"],
    title: "Invert PDF Colours: Dark Pages for Night",
    desc: "Turn black-on-white PDF pages into white on black for reading in the dark. Made on your device, with no upload.",
    h1: "Make a PDF white on black",
    intro: "Bright white pages are hard on the eyes at night. This tool swaps light and dark on every page and saves a new PDF you can open in any reader. Each page becomes a picture, so the text can no longer be selected.",
    faq: [
      ["Are photos inverted too?", "Yes. Everything on the page is inverted, so photos look like negatives."],
      ["Can I still search or copy the text?", "No. The pages are pictures. Keep the original for that."],
      ["Why is the new file larger?", "Pictures of pages take more space than text. Choose Screen under Sharpness for a smaller file."],
      ["Is my PDF uploaded?", "No. The pages are redrawn on your device."],
    ],
    related: ["pdf-to-grayscale", "pdf-to-images", "pdf-compress", "invert-colors"],
  },
  "pdf-to-grayscale": {
    keyword: "pdf to grayscale",
    more: ["black and white pdf", "greyscale pdf", "remove colour from pdf"],
    title: "PDF to Grayscale: Make a PDF Black and White",
    desc: "Remove the colour from a PDF so it prints in shades of grey, with a contrast slider for faint scans. No upload.",
    h1: "Turn a colour PDF black and white",
    intro: "Use this when a colour PDF should be printed or sent in shades of grey. You can raise the contrast to make a faint scan easier to read. Each page becomes a picture, so the text can no longer be selected.",
    faq: [
      ["Is it pure black and white?", "No. It uses shades of grey, so photos stay readable. More contrast brings it closer to black and white."],
      ["Can I still select the text?", "No. The pages become pictures. Keep the original if you need the text."],
      ["What should I choose for printing?", "Reading and print suits most pages. Fine print helps with very small text and makes a bigger file."],
      ["Is my PDF uploaded?", "No. The pages are redrawn on your device."],
    ],
    related: ["pdf-invert-colours", "pdf-n-up", "pdf-compress", "grayscale-image"],
  },
};
