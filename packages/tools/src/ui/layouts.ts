import type { Layout } from "@flick/core";

/** The layout every tool belongs to. A tool uses it once it has an entry in this folder; until then this is the plan. A test checks that each tool is listed exactly once and that entries agree. */
export const LAYOUT_PLAN: Record<Layout, string> = {
  file: `
    pdf-merge pdf-split pdf-extract-pages pdf-to-text pdf-to-images batch-file-renamer zip-creator image-compressor image-converter remove-image-metadata image-optimizer
    batch-image-resize batch-image-converter batch-image-compressor rotate-flip-crop-batch batch-rotate batch-crop-to-ratio jpg-to-png png-to-jpg jpg-to-webp png-to-webp
    webp-to-jpg webp-to-png avif-to-jpg avif-to-png bmp-to-png gif-to-png gif-maker favicon-generator image-to-ico app-icon-generator image-to-ascii-art image-to-base64
    batch-image-processor images-to-pdf svg-to-png gif-frame-extractor pdf-compress pdf-delete-pages pdf-duplicate-pages pdf-reverse-pages pdf-remove-metadata
    pdf-extract-images pdf-remove-page-range pdf-bates-numbering pdf-flatten-form pdf-attachment-extractor word-to-pdf powerpoint-to-pdf pdf-to-html pdf-to-webp pdf-to-jpg
    pdf-to-png pdf-odd-even-pages pdf-booklet-maker pdf-resize-pages pdf-merge-front-back zip-extractor exif-remover encrypt-file decrypt-file extract-audio-from-video
    change-audio-volume audio-fade-in-out change-audio-speed change-audio-tempo audio-pitch-shifter audio-cleaner audio-compressor reverse-audio normalize-audio
    remove-silence-audio stereo-mono-converter audio-to-wav audio-joiner video-frame-extractor video-thumbnails video-to-gif compress-video remove-audio-from-video
    image-sequence-to-gif change-video-speed video-converter video-to-size video-sound-cleaner video-joiner pdf-unlock pdf-protect pdf-repair compress-image-to-kb
    pdf-split-by-size pdf-split-at-word pdf-remove-blank-pages excel-to-csv pdf-compress-to-size pdf-auto-redact-pii file-splitter file-joiner csv-join pdf-invert-colours
    pdf-to-grayscale document-to-text document-summarizer pdf-to-word office-to-pdf zip-with-password file-size-analyzer hex-viewer`,
  visual: `
    pdf-rotate pdf-reorder-pages image-background image-resizer image-cropper image-rotate-flip photo-editor screenshot-studio blur-redact-image pixelate-region
    image-splitter image-combiner contact-sheet image-watermark image-film-filters image-effects grayscale-image sepia-filter invert-colors duotone-effect posterize-image
    image-threshold-bw emboss-effect edge-detection photo-to-pencil-sketch halftone-generator pixelate-image colorize-image image-vignette film-grain blur-image sharpen-image
    gamma-correction hue-shift solarize-image color-blindness-check-image color-blindness-simulator image-flipper add-border-frame rounded-corners circle-crop
    stitch-screenshots-vertical stitch-images-side-by-side browser-mockup macos-window-frame windows-window-frame phone-mockup laptop-mockup letter-emoji-favicon
    remove-solid-background remove-white-background signature-extractor green-screen-remover meme-generator add-caption-to-image add-text-to-image sprite-sheet-generator
    background-generator mesh-gradient-generator pattern-generator noise-texture-generator pdf-editor pdf-studio pdf-page-organizer pdf-annotator pdf-sign pdf-add-watermark
    pdf-add-page-numbers pdf-screenshot pdf-redact pdf-header-footer pdf-add-date pdf-n-up pdf-crop pdf-add-margins csv-charts palette-generator css-gradient-generator
    box-shadow-generator border-radius-generator font-preview svg-viewer text-shadow-generator glassmorphism-generator neumorphism-generator neo-brutalism-generator
    css-button-generator css-blob-generator css-noise-generator css-pattern-generator social-image-maker social-image-resizer instagram-post-maker instagram-story-maker
    x-post-image-maker x-header-maker linkedin-post-image-maker linkedin-banner-maker youtube-thumbnail-maker youtube-banner-maker open-graph-image-maker
    profile-picture-maker code-to-image audio-waveform-viewer audio-trimmer audio-spectrogram trim-video crop-video resize-video rotate-flip-video passport-photo-maker
    crop-to-square crop-to-story crop-to-portrait crop-to-widescreen business-card-maker photo-collage-maker colour-harmony pad-to-square carousel-splitter`,
  text: `
    json-formatter json-to-csv csv-to-json base64 url-encoder html-entities hash-generator yaml-json case-converter slug-generator sort-lines remove-duplicate-lines
    remove-empty-lines reverse-lines find-replace extract-emails extract-urls encrypt-text decrypt-text text-to-pdf markdown-to-pdf html-to-pdf csv-studio json-studio
    csv-cleaner column-splitter column-merger sort-filter-data json-viewer json-schema-generator tsv-to-csv csv-to-tsv csv-delimiter-converter csv-formatter json-minifier
    json-sort-keys json-flatten json-unflatten json-escape json-unescape jsonpath-tester json-to-typescript csv-to-sql-insert json-to-sql-insert base64-decoder url-decoder
    html-encoder html-decoder sql-formatter sql-minifier xml-formatter yaml-formatter hex-encoder hex-decoder text-binary-converter text-ascii-codes text-octal-converter
    unicode-escape-converter text-unicode-code-points base32-encode-decode rot13 morse-code-translator url-cleaner utm-cleaner query-string-builder query-string-parser
    curl-converter fetch-code-generator axios-code-generator httpie-command-generator sql-insert-generator sql-in-clause-generator regex-escape regex-splitter
    regex-match-extractor html-formatter html-minifier css-formatter css-minifier jwt-signer markdown-editor markdown-preview text-cleaner extract-hashtags extract-mentions
    camelcase-converter pascalcase-converter snakecase-converter kebabcase-converter constant-case-converter dotcase-converter pathcase-converter lowercase-converter
    uppercase-converter title-case-converter sentence-case-converter line-numbers whitespace-visualizer markdown-to-html html-to-markdown markdown-toc-generator
    markdown-link-extractor markdown-formatter shuffle-lines trim-whitespace remove-extra-spaces strip-html-tags smart-quotes-to-straight extract-numbers
    extract-phone-numbers fancy-text-generator bold-text-generator italic-text-generator cursive-text-generator strikethrough-text upside-down-text small-caps-text
    bubble-text fancy-text-to-plain-text svg-optimizer caption-formatter line-break-formatter hashtag-formatter thread-splitter text-redactor remove-line-breaks reverse-text
    text-repeater subtitle-converter subtitle-resync json-to-go json-to-python json-to-swift json-to-kotlin csv-to-excel env-file-formatter svg-to-jsx text-summarizer
    csv-transpose csv-unpivot xml-to-json json-to-xml csv-group-by hmac-generator remove-accents csv-to-markdown-table add-prefix-suffix-to-lines lines-to-comma-list`,
  calculator: `
    amount-in-words-cheque-writer timestamp-converter unit-converter number-base-converter color-converter aspect-ratio-calculator statistics-calculator standard-deviation-calculator percentile-calculator
    cron-expression-helper semver-calculator chmod-calculator subnet-cidr-calculator subnet-splitter ip-range-to-cidr ipv6-calculator ip-address-converter color-picker
    type-scale-generator spacing-scale-generator css-clamp-generator responsive-font-calculator px-rem-em-converter viewport-unit-calculator pixel-grid-calculator
    golden-ratio-calculator dpi-print-size profit-margin-calculator markup-calculator break-even-calculator revenue-calculator commission-calculator hourly-annual-salary
    roi-calculator roas-calculator conversion-rate-calculator ctr-calculator cpm-calculator cpc-calculator freelance-rate-calculator scientific-calculator-pro
    scientific-calculator length-converter weight-converter temperature-converter speed-converter area-converter volume-converter bytes-converter percentage-calculator
    percentage-change-calculator ratio-calculator compound-interest-calculator cagr-calculator loan-calculator emi-calculator discount-calculator tip-calculator
    resolution-calculator simple-interest-calculator sip-calculator inflation-calculator savings-goal-calculator rule-of-72-calculator unit-price-comparison
    vat-gst-sales-tax-calculator average-calculator weighted-average-calculator gcd-lcm-calculator factorial-calculator exponent-root-calculator logarithm-calculator
    modulo-calculator quadratic-equation-solver fraction-calculator split-bill-calculator proportion-calculator mortgage-calculator roman-numeral-converter
    number-to-words-converter bmi-calculator calorie-calculator-tdee age-calculator fuel-cost-calculator electricity-cost-calculator running-pace-calculator time-calculator
    date-difference time-zone-converter world-clock week-number iso-8601-formatter relative-time countdown duration-calculator working-days-calculator add-subtract-days
    gst-calculator hra-calculator tints-and-shades age-in-days birthday-countdown zodiac-sign-calculator bmr-calculator ideal-weight-calculator due-date-calculator
    download-time-calculator late-payment-interest-calculator indian-number-format day-of-week-finder`,
  generator: `
    uuid-generator password-generator secret-key-generator placeholder-image-generator mock-data-generator mock-json-generator mock-csv-generator nano-id-generator
    utm-link-builder curl-generator git-branch-name-generator lorem-ipsum-generator font-pairing qr-code-generator wifi-qr-code contact-qr-code barcode-generator
    ean-13-barcode upc-a-barcode random-number-generator random-color-generator random-name-generator random-picker dice-roller-coin-flip passphrase-generator
    random-string-generator random-hex-generator random-base64-key-generator pin-generator totp-generator key-pair-generator ssh-key-generator rsa-key-generator
    audio-tone-generator white-pink-brown-noise audio-frequency-sweep binaural-beats-generator dtmf-tone-generator metronome-click-track`,
  document: `
    gitignore-generator conventional-commit-builder receipt-generator quote-generator simple-bill-generator expense-report-generator packing-slip-generator
    timesheet-to-invoice purchase-order-generator proforma-invoice-generator credit-note-generator open-graph-generator meta-tag-generator
    robots-txt-generator csp-builder offer-letter-generator experience-letter-generator link-in-bio-page-generator rent-receipt-generator pos-bill-generator
    salary-slip-generator`,
  check: `
    jwt-decoder regex-tester text-diff word-counter pdf-metadata file-checksum file-inspector color-palette-extractor image-metadata image-color-extractor palette-from-image
    image-dimensions image-compare pdf-size-analyzer pdf-compare pdf-structure-inspector pdf-page-counter pdf-page-size-orientation pdf-version-checker pdf-font-inspector
    pdf-color-space-inspector pdf-word-counter csv-analyzer duplicate-row-finder missing-value-analyzer json-validator json-diff csv-validator xml-validator
    user-agent-inspector browser-info unicode-character-inspector url-parser semver-parser github-url-parser text-analyzer character-counter reading-time-calculator
    duplicate-word-finder repeated-phrase-finder sentence-counter paragraph-counter line-counter markdown-diff contrast-checker svg-inspector archive-browser
    duplicate-file-finder file-compare folder-overview prime-number-checker social-character-counter exif-viewer token-inspector audio-inspector
    video-metadata pan-validator gstin-validator luhn-checker privacy-risk-scanner password-strength-checker leap-year-checker find-duplicate-images csv-compare
    readability-score pdf-redaction-checker aadhaar-validator iban-validator isbn-validator word-frequency-counter palindrome-checker`,
  lookup: `
    regex-patterns http-status-codes mime-type-lookup http-headers-reference git-command-reference ascii-table`,
  editor: `
    latex-editor image-to-text background-remover screen-recorder resume-builder invoice-generator flashcard-maker image-annotator share-safely scan-to-pdf burn-subtitles
    read-aloud audio-recorder`,
};
export const LAYOUT_OF: Record<string, Layout> = Object.fromEntries(Object.entries(LAYOUT_PLAN).flatMap(([l, ids]) => ids.trim().split(/\s+/).map((id) => [id, l as Layout])));
