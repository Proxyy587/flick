# text  (category: text unless noted. Existing: case-converter slug-generator word-counter find-replace text-diff)
Markdown Editor | Markdown to sanitized HTML plus plain-text outline (output text: HTML source) [+developer]
Markdown Preview | sanitized HTML document as a downloadable .html file (inline minimal CSS; escape everything; no scripts)
Text Cleaner | trim, dedupe, sort, collapse blank lines; options [+data]
Text Analyzer | words, sentences, paragraphs, reading time, readability
Character Counter | with/without spaces, bytes
Reading Time | reading and speaking time
Remove Duplicate Lines | keep first
Sort Lines | alphabetical, natural, by length
Reverse Lines
Remove Empty Lines
Extract URLs
Extract Emails
Extract Hashtags | [+social]
Extract Mentions | [+social]
camelCase | [+developer]
PascalCase | [+developer]
snake_case | [+developer]
kebab-case | [+developer]
CONSTANT_CASE | [+developer]
dot.case | [+developer]
path/case | [+developer]
lowercase | [+developer]
UPPERCASE | [+developer]
Title Case | [+developer]
Sentence case | [+developer]
Lorem Ipsum | paragraphs, sentences or words, seedable [+design]
Line Numbers | add or remove
Whitespace Visualizer | reveal tabs, NBSP, zero-width chars [+developer]
Markdown to HTML | clean sanitized HTML
HTML to Markdown | sanitize first
Markdown TOC Generator | GitHub-style anchors
Markdown Link Extractor | links, images, references
Markdown Formatter | consistent headings, bullets, spacing
Duplicate Word Finder | overused words and doubles like "the the"
Repeated Phrase Finder
Shuffle Lines | seedable
Trim Whitespace | per line
Remove Extra Spaces
Strip HTML Tags
Smart Quotes to Straight
Extract Numbers
Extract Phone Numbers
Sentence Counter | with readability
Paragraph Counter
Line Counter | lines, blank lines, longest
Markdown Diff | compare two Markdown docs line by line (two inputs separated by a line "---")
Fancy Text Generator | 30 Unicode styles
Bold Text Generator | Unicode bold
Italic Text Generator
Cursive Text Generator
Strikethrough Text | combining marks
Upside Down Text
Small Caps Text
Bubble Text | circled and squared letters
Fancy Text to Plain Text | reverse mapping
Notes: write one shared markdown parser file text-md.ts (also usable by others): headings, emphasis, code, lists, links, images, blockquote, tables; sanitizing output (allow-list tags, only http/https/mailto links).
