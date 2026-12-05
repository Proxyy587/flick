# pdf-a  (category: pdf; use pdf-lib; PDF text/pages via pdfjs.ts helpers. Existing: pdf-merge pdf-split pdf-extract-pages pdf-rotate pdf-reorder-pages pdf-metadata pdf-to-text pdf-to-images)
PDF Editor | Add text, images and signature images, and fill form fields on chosen pages; flatten option
PDF Studio | Organize (delete/reorder via a page list), watermark and stamp in one workspace pass
PDF Viewer | SKIP (live viewer)
Compress PDF | Re-save with object streams, strip metadata, optional downscale of embedded JPEG images where feasible; report before/after size honestly (say when nothing could be saved)
Delete Pages | Remove pages by list
Duplicate Pages | Copy pages within the document
Reverse Pages | Flip page order
Page Organizer | Rebuild the PDF from a page spec like "3,1-2,r5" (move, repeat, rotate)
PDF Annotator | Highlight/underline/box/text note at given page coordinates
Sign PDF | Place a drawn/typed or uploaded signature image at a position on a page
Remove PDF Metadata | Strip title/author/producer/XMP
PDF Size Analyzer | What makes the PDF large: per-image, font, page content bytes
Add Watermark | Diagonal text across pages
Add Page Numbers | Formats and positions
Extract PDF Images | Save embedded images (JPEG pass-through; Flate to PNG where feasible) [+images]
PDF Screenshot | Render a page region as PNG (pdfjs, needsBrowser)
Remove Pages by Range | Drop ranges like 2-4, 9
Compare PDFs | Text diff per page plus per-page change score
Redact PDF (secure) | Find text, then rasterize affected pages (so text is truly removed) with black boxes; say clearly what it does [+security]
PDF Header & Footer | File name, dates, page numbers top/bottom
Add Date to PDF | Stamp a date on every page
Bates Numbering | Sequential legal numbers like ACME-000001
Flatten PDF Form | Turn form fields into fixed content
PDF Structure Inspector | Version, pages, fonts, attachments, colour spaces, annotations
PDF Page Counter | Pages plus paper sizes and orientation
PDF Page Size & Orientation | Exact size, name (A4, Letter), rotation and boxes per page
PDF Version Checker | PDF version, encryption flag, tagging, fast web view
PDF Font Inspector | Fonts used, embedded or substituted
PDF Attachment Extractor | List/save embedded files
PDF Color Space Inspector | Image colour spaces and annotation types
Notes: parse the PDF object graph with pdf-lib for inspectors. Build small PDFs in tests with pdf-lib.
