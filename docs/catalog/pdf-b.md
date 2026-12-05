# pdf-b  (category: pdf; pdf-lib + pdfjs.ts. Existing ids: see brief)
Text to PDF | Paginated PDF from plain text (standard fonts; say which characters are unsupported) [+text]
Markdown to PDF | Styled PDF from Markdown (headings, lists, code, bold/italic; write a compact markdown block parser) [+text]
Word to PDF | DOCX to PDF with selectable text: unzip with fflate, read word/document.xml paragraphs/runs/headings/lists; say clearly that images/tables are simplified
PowerPoint to PDF | PPTX to PDF, one slide per page, slide text boxes in order; say clearly images/shapes are not drawn
HTML to PDF | Print sanitized HTML text as PDF (strip tags into structured text; needsBrowser not required) [+developer]
PDF Word Counter | Words, characters, reading time, per-page counts
PDF to HTML | Text layer into simple semantic HTML (escape everything)
PDF Presentation Mode | SKIP (live)
PDF to WebP | Render pages (needsBrowser)
PDF to JPG | Render pages
PDF to PNG | Render pages
Extract Odd or Even Pages | Split for duplex scans
Unlock PDF | Remove owner restrictions only if you can do it honestly (implement standard-security RC4/AES decryption for the EMPTY user password with Web Crypto), else SKIP and say why [+security]
Protect PDF | AES-256 encryption: implement only if you can write a correct standard-security-handler writer and verify by decrypting your own output; else SKIP [+security]
Change PDF Password | same constraints as above [+security]
Restrict PDF Permissions | same constraints as above [+security]
N-up PDF (Pages per Sheet) | 2, 4, 6, 9 or 16 pages per sheet (embed pages)
PDF Booklet Maker | Impose pages for folding
Crop PDF | Trim margins by amount or automatic white-space detection (pdfjs render needed for auto: needsBrowser)
Resize PDF Pages | Scale to A4, Letter, A3, A5, Legal
Add Margins to PDF | White space for binding/notes
Merge Front & Back Scans | Interleave two PDFs
