import type { UiEntry, UiFile } from "./types";

const prose = { label: "Your text", placeholder: "Type or paste your text" };
const list = { label: "Your list, one item per line", placeholder: "banana\napple\ncherry" };
const markdown = { label: "Your Markdown", placeholder: "# Title\n\nSome **bold** text and a [link](https://example.com)." };
const html = { label: "Your HTML", placeholder: "<h1>Hello</h1>\n<p>Some <strong>bold</strong> text.</p>" };
const unique = { label: "List each one once" };
const sort = { label: "Put them in order" };

/** One naming style: paste names, copy each one. */
const naming = (style: string, sample: string, next: string[]): UiEntry => ({
  layout: "text", action: `Change to ${style}`, working: "Changing", live: true, show: "list",
  input: { label: "Your words or names, one per line", placeholder: "user first name\nmax retry count" },
  empty: `Each line written as ${style}, like ${sample}.`, next,
  description: `Write words and names in ${style}, like ${sample}.`,
});
/** One way of using capitals: running text in, running text out. */
const capitals = (action: string, empty: string, description: string, next: string[]): UiEntry => ({ layout: "text", action, working: "Changing", live: true, input: prose, empty, description, next });
/** One look of fancy letters. */
const fancy = (action: string, empty: string, description: string, next: string[]): UiEntry => ({ layout: "text", action, working: "Changing the letters", live: true, input: { label: "Your text", placeholder: "Hello World" }, empty, description, next });

export const textUi: UiFile = {
  "case-converter": {
    layout: "text", action: "Change the style", working: "Changing", live: true, input: { label: "Your text, one name or title per line", placeholder: "user first name\nmax retry count" },
    empty: "Each line in the style you choose.", next: ["title-case-converter", "slug-generator"],
    fields: { style: { label: "Change to" } },
    description: "Change text to camelCase, snake_case, Title Case, UPPERCASE and more.",
  },
  "slug-generator": {
    layout: "text", action: "Make slugs", working: "Making slugs", live: true, show: "list", input: { label: "Your titles, one per line", placeholder: "Ten Tips for Faster Builds" },
    empty: "A short, clean web address ending for each title.", next: ["kebabcase-converter", "remove-accents"],
    fields: { sep: { label: "Join words with", choices: { "-": "Hyphen (-)", _: "Underscore (_)" } } },
    description: "Turn titles into clean endings for web addresses, like ten-tips-for-builds.",
  },
  "word-counter": {
    layout: "check", action: "Count the words", working: "Counting", live: true, input: prose,
    empty: "How many words, characters, sentences and lines you have, and how long it takes to read.", next: ["character-counter", "readability-score", "word-frequency-counter"],
  },
  "sort-lines": {
    layout: "text", action: "Sort the list", working: "Sorting", live: true, input: list,
    empty: "Your list in order.", next: ["remove-duplicate-lines", "shuffle-lines", "reverse-lines"],
    fields: { by: { label: "Sort by", choices: { alpha: "A to Z", length: "Length" } }, dir: { label: "Order", choices: { asc: "Normal", desc: "Reversed" } }, numeric: { label: "Put 2 before 10", more: true } },
    description: "Put a list in alphabetical order, or sort it by length.",
  },
  "remove-duplicate-lines": {
    layout: "text", action: "Remove repeats", working: "Removing repeats", live: true, input: list,
    empty: "Your list with each line only once, in the same order.", next: ["sort-lines", "remove-empty-lines"],
    fields: { ci: { label: "Ignore capital letters" } },
    description: "Remove repeated lines from a list and keep the first of each.",
  },
  "remove-empty-lines": {
    layout: "text", action: "Remove empty lines", working: "Removing empty lines", live: true, input: prose,
    empty: "Your text without the empty lines.", next: ["remove-line-breaks", "text-cleaner"],
    fields: { trim: { label: "Remove spaces around each line too" } },
    description: "Remove the empty lines from your text.",
  },
  "reverse-lines": {
    layout: "text", action: "Reverse the list", working: "Reversing", live: true, input: list,
    empty: "Your list with the last line first.", next: ["sort-lines", "reverse-text"],
    description: "Turn a list around so the last line comes first.",
  },
  "find-replace": {
    layout: "text", action: "Replace all", working: "Replacing", live: true, input: prose,
    empty: "Your text with every match replaced. It appears once you fill in Find.", next: ["text-cleaner", "remove-extra-spaces"],
    fields: { find: { label: "Find", required: true, placeholder: "colour" }, replace: { label: "Replace with", placeholder: "Leave empty to delete it" }, ci: { label: "Ignore capital letters" }, regex: { label: "Find is a pattern (regex)", more: true, help: "For regular expressions. $1 puts back the first group." } },
    description: "Find a word or phrase and replace it everywhere in your text.",
  },
  "extract-emails": {
    layout: "text", action: "Find emails", working: "Looking for emails", live: true, show: "list", input: { label: "Text with email addresses in it", placeholder: "Write to ada@example.com or lin@example.org" },
    empty: "Every email address in your text, as a list.", next: ["extract-phone-numbers", "extract-urls"],
    fields: { unique }, description: "Find every email address in a block of text.",
  },
  "extract-urls": {
    layout: "text", action: "Find links", working: "Looking for links", live: true, show: "list", input: { label: "Text with links in it", placeholder: "See https://example.com for more" },
    empty: "Every web link in your text, as a list.", next: ["extract-emails", "markdown-link-extractor"],
    fields: { unique }, description: "Find every web link in a block of text.",
  },
  "markdown-editor": {
    layout: "text", action: "Convert to HTML", working: "Converting", live: true, input: markdown,
    empty: "HTML for your page, with a list of your headings at the top.", next: ["markdown-preview", "markdown-toc-generator"],
    fields: { outline: { label: "List the headings at the top", help: "As a hidden comment in the HTML." } },
    description: "Write Markdown and get clean HTML, with an outline of your headings.",
  },
  "markdown-preview": {
    layout: "text", show: "page", action: "Make a web page", working: "Building the page", live: true, input: markdown,
    empty: "A finished web page to download and open in any browser.", next: ["markdown-to-html", "markdown-formatter"],
    description: "Turn Markdown into a styled web page you can download.",
  },
  "text-cleaner": {
    layout: "text", action: "Clean the text", working: "Cleaning", live: true, input: prose,
    empty: "Your text with the mess removed.", next: ["remove-line-breaks", "find-replace"],
    fields: {
      trim: { label: "Around each line", control: "chip", group: "Remove extra spaces" },
      collapseSpaces: { label: "Between words", control: "chip", group: "Remove extra spaces" },
      blanks: { label: "Empty lines", choices: { keep: "Keep", collapse: "One at a time", remove: "Remove" } },
      sort: { label: "Sort the lines", choices: { none: "No" } },
      dedupe: { label: "Remove repeated lines" },
      ignoreCase: { label: "Ignore capitals when comparing", showIf: { key: "dedupe", is: [true] } },
    },
    description: "Remove extra spaces, empty lines and repeated lines, all at once.",
  },
  "text-analyzer": {
    layout: "check", action: "Look at the text", working: "Counting", live: true, key: "Words", input: prose,
    empty: "Counts, reading time and how easy your text is to read.", next: ["readability-score", "word-frequency-counter"],
    description: "See word counts, reading time and how easy your text is to read.",
  },
  "character-counter": {
    layout: "check", action: "Count characters", working: "Counting", live: true, key: "With spaces", input: prose,
    empty: "How many characters you have, with and without spaces.", next: ["word-counter", "line-counter"],
    description: "Count characters with and without spaces, plus letters, digits and bytes.",
  },
  "reading-time-calculator": {
    layout: "check", action: "Work out the time", working: "Timing", live: true, key: "Reading time", input: { label: "Your article or speech", placeholder: prose.placeholder },
    empty: "How long your text takes to read, and to say out loud.", next: ["word-counter", "readability-score"],
    fields: { readWpm: { label: "Reading speed", unit: "words a minute", control: "slider", slider: { min: 100, max: 500, step: 1, ends: ["Slower", "Faster"] } }, speakWpm: { label: "Speaking speed", unit: "words a minute", control: "slider", slider: { min: 80, max: 250, step: 1, ends: ["Slower", "Faster"] } } },
    description: "See how long a text takes to read, and to say out loud.",
  },
  "extract-hashtags": {
    layout: "text", action: "Find hashtags", working: "Looking for hashtags", live: true, show: "list", input: { label: "Text with hashtags in it", placeholder: "Sunset by the sea #travel #sunset" },
    empty: "Every hashtag in your text, as a list.", next: ["extract-mentions", "extract-urls"], fields: { unique, sort }, description: "Find every hashtag in a post or caption.",
  },
  "extract-mentions": {
    layout: "text", action: "Find mentions", working: "Looking for mentions", live: true, show: "list", input: { label: "Text with @names in it", placeholder: "Thanks @ada_dev and @lin" },
    empty: "Every @name in your text, as a list.", next: ["extract-hashtags", "extract-emails"], fields: { unique, sort }, description: "Find every @name in a post or thread.",
  },
  "camelcase-converter": naming("camelCase", "userFirstName", ["pascalcase-converter", "snakecase-converter"]),
  "pascalcase-converter": naming("PascalCase", "UserFirstName", ["camelcase-converter", "case-converter"]),
  "snakecase-converter": naming("snake_case", "user_first_name", ["constant-case-converter", "kebabcase-converter"]),
  "kebabcase-converter": naming("kebab-case", "user-first-name", ["slug-generator", "snakecase-converter"]),
  "constant-case-converter": naming("CONSTANT_CASE", "MAX_RETRY_COUNT", ["snakecase-converter", "case-converter"]),
  "dotcase-converter": naming("dot.case", "user.first.name", ["pathcase-converter", "case-converter"]),
  "pathcase-converter": naming("path/case", "user/first/name", ["dotcase-converter", "kebabcase-converter"]),
  "lowercase-converter": capitals("Make it lowercase", "Your text in small letters.", "Change all text to small letters.", ["uppercase-converter", "sentence-case-converter"]),
  "uppercase-converter": capitals("Make it uppercase", "Your text in capital letters.", "Change all text to capital letters.", ["lowercase-converter", "title-case-converter"]),
  "title-case-converter": capitals("Capitalise each word", "Your text with a capital at the start of every word.", "Give every word a capital first letter, for titles and headings.", ["sentence-case-converter", "case-converter"]),
  "sentence-case-converter": capitals("Fix the capitals", "Your text with a capital only at the start of each sentence.", "Use a capital only at the start of each sentence. Good for text typed in all caps.", ["title-case-converter", "lowercase-converter"]),
  "lorem-ipsum-generator": {
    layout: "generator", action: "Copy the text", working: "Writing filler text", live: true,
    empty: "Filler text for a layout or mock-up.", next: ["text-repeater", "word-counter"],
    fields: { unit: { label: "What to make" }, count: { label: "How many", control: "stepper" }, classic: { label: "Start with \"Lorem ipsum dolor sit amet\"" }, seed: { label: "Seed", more: true, placeholder: "Random", help: "Type any word to get the same text every time." } },
    description: "Make filler text for a layout: paragraphs, sentences or words.",
  },
  "line-numbers": {
    layout: "text", action: "Number the lines", working: "Numbering", live: true, input: { label: "Your text", placeholder: "First line\nSecond line" },
    empty: "Your text with a number on every line, or with the numbers removed.", next: ["add-prefix-suffix-to-lines", "line-counter"],
    fields: { mode: { label: "What to do" }, sep: { label: "Looks like", showIf: { key: "mode", is: ["add"] } }, start: { label: "Start at", showIf: { key: "mode", is: ["add"] } }, pad: { label: "Line the numbers up", more: true, showIf: { key: "mode", is: ["add"] } } },
    description: "Add a number to every line, or take the numbers off.",
  },
  "whitespace-visualizer": {
    layout: "text", action: "Show hidden characters", working: "Looking", live: true, input: { label: "The text that looks wrong", placeholder: prose.placeholder },
    empty: "Your text with every space, tab and invisible character marked.", next: ["remove-extra-spaces", "text-cleaner"],
    description: "See the spaces, tabs and invisible characters hiding in your text.",
  },
  "markdown-to-html": {
    layout: "text", action: "Convert to HTML", working: "Converting", live: true, input: markdown,
    empty: "Clean HTML to paste into your page.", next: ["html-to-markdown", "markdown-preview"],
    fields: { ids: { label: "Let links jump to each heading", help: "Adds an id to every heading." } },
    description: "Turn Markdown into clean HTML with unsafe code removed.",
  },
  "html-to-markdown": {
    layout: "text", action: "Convert to Markdown", working: "Converting", live: true, input: html,
    empty: "The same content as Markdown.", next: ["markdown-formatter", "strip-html-tags"],
    description: "Turn HTML into Markdown, with scripts and unsafe links left out.",
  },
  "markdown-toc-generator": {
    layout: "text", action: "Make the contents list", working: "Reading the headings", live: true, input: { ...markdown, placeholder: "# Title\n## Install\n## Use" },
    empty: "A table of contents that links to each heading, for GitHub and similar sites.", next: ["markdown-formatter", "markdown-to-html"],
    fields: { min: { label: "From heading level", control: "stepper", help: "Level 1 is # and level 2 is ##." }, max: { label: "To heading level", control: "stepper" }, bullet: { label: "Start each line with", choices: { "-": "Dash", "*": "Star", "1.": "Number" } } },
    description: "Make a linked table of contents from the headings in your Markdown.",
  },
  "markdown-link-extractor": {
    layout: "text", action: "Find links", working: "Looking for links", live: true, show: "list", input: markdown,
    empty: "Every link and image in your Markdown, as a list.", next: ["extract-urls", "markdown-formatter"],
    fields: { urlsOnly: { label: "Show only the addresses" }, images: { label: "Include images" }, refs: { label: "Include reference links", more: true, help: "Lines such as [name]: https://example.com." } },
    description: "List every link and image in a Markdown document.",
  },
  "markdown-formatter": {
    layout: "text", action: "Tidy the Markdown", working: "Tidying", live: true, input: markdown,
    empty: "The same words with neat headings, bullets and spacing.", next: ["markdown-toc-generator", "markdown-preview"],
    description: "Tidy the headings, bullets and empty lines in Markdown.",
  },
  "duplicate-word-finder": {
    layout: "check", action: "Find repeated words", working: "Looking for repeats", live: true, input: prose,
    empty: "Words typed twice in a row, and words you use a lot.", next: ["repeated-phrase-finder", "word-frequency-counter"],
    fields: { min: { label: "List words used at least", unit: "times", control: "stepper" }, skipCommon: { label: "Ignore common words such as the and of" } },
    description: "Find words typed twice in a row, like \"the the\", and words you overuse.",
  },
  "repeated-phrase-finder": {
    layout: "check", key: "none", action: "Find repeated phrases", working: "Looking for repeats", live: true, input: prose,
    empty: "Phrases that appear more than once, most repeated first.", next: ["duplicate-word-finder", "word-frequency-counter"],
    fields: { size: { label: "Words in a phrase", control: "stepper" }, min: { label: "Used at least", unit: "times", control: "stepper" } },
    description: "Find phrases that you use more than once in a text.",
    example: { text: "At the end of the day, good tools save time. We pick good tools because they save time, and at the end of the day that is what our customers want." },
  },
  "shuffle-lines": {
    layout: "text", action: "Shuffle the list", working: "Shuffling", live: true, input: list,
    empty: "Your list in a random order.", next: ["sort-lines", "random-picker"],
    fields: { skipBlank: { label: "Leave out empty lines" }, seed: { label: "Seed", placeholder: "Random", help: "Type any word to get the same order every time. Change it for another order." } },
    description: "Put a list in a random order.",
  },
  "trim-whitespace": {
    layout: "text", action: "Trim the lines", working: "Trimming", live: true, input: prose,
    empty: "Your text without spaces at the ends of the lines.", next: ["remove-extra-spaces", "text-cleaner"],
    fields: { mode: { label: "Remove spaces from", choices: { both: "Both ends", start: "The start", end: "The end" } } },
    description: "Remove spaces and tabs from the start and end of every line.",
  },
  "remove-extra-spaces": {
    layout: "text", action: "Remove extra spaces", working: "Removing spaces", live: true, input: prose,
    empty: "Your text with single spaces between the words.", next: ["remove-line-breaks", "text-cleaner"],
    fields: { trim: { label: "Remove spaces at the ends of lines too" }, keepIndent: { label: "Keep the indent at the start of lines" } },
    description: "Turn double spaces and longer gaps into single spaces.",
  },
  "strip-html-tags": {
    layout: "text", action: "Get the text", working: "Removing tags", live: true, input: html,
    empty: "Only the words people would read, without the code.", next: ["html-to-markdown", "remove-extra-spaces"],
    fields: { breaks: { label: "Keep the line breaks" } },
    description: "Remove the code from HTML and keep only the readable text.",
  },
  "smart-quotes-to-straight": {
    layout: "text", action: "Straighten the quotes", working: "Changing quotes", live: true, input: { label: "Your text", placeholder: "“Hello,” she said." },
    empty: "Your text with plain, straight quotation marks.", next: ["text-cleaner", "find-replace"],
    fields: { dashes: { label: "Change long dashes and … too", help: "They become -, -- and three dots." } },
    description: "Change curly quotation marks into plain straight ones.",
  },
  "extract-numbers": {
    layout: "text", action: "Find numbers", working: "Looking for numbers", live: true, show: "list", input: { label: "Text with numbers in it", placeholder: "3 items at $19.99, ship by 2026" },
    empty: "Every number in your text, as a list.", next: ["statistics-calculator", "extract-phone-numbers"], fields: { unique, sort: { label: "Smallest first" } }, description: "Find every number in a block of text.",
  },
  "extract-phone-numbers": {
    layout: "text", action: "Find phone numbers", working: "Looking for phone numbers", live: true, show: "list", input: { label: "Text with phone numbers in it", placeholder: "Call +1 415 555 0132" },
    empty: "Every phone number in your text, as a list.", next: ["extract-emails", "extract-numbers"], fields: { unique, sort }, description: "Find every phone number in a block of text.",
  },
  "sentence-counter": {
    layout: "check", action: "Count sentences", working: "Counting", live: true, input: prose,
    empty: "How many sentences you have, how long they are and how easy they are to read.", next: ["readability-score", "word-counter"],
    description: "Count sentences and see how long and how readable they are.",
  },
  "paragraph-counter": {
    layout: "check", action: "Count paragraphs", working: "Counting", live: true, input: { label: "Your text, with an empty line between paragraphs", placeholder: prose.placeholder },
    empty: "How many paragraphs you have and how long they are.", next: ["sentence-counter", "word-counter"],
    description: "Count the paragraphs in a text and see how long they are.",
  },
  "line-counter": {
    layout: "check", action: "Count lines", working: "Counting", live: true, key: "Lines", input: { label: "Your text or list", placeholder: prose.placeholder },
    empty: "How many lines you have, how many are empty and which is the longest.", next: ["line-numbers", "remove-empty-lines"],
    description: "Count lines and empty lines, and find the longest one.",
  },
  "markdown-diff": {
    layout: "check", action: "Compare", working: "Comparing", live: true,
    input: { label: "Old text, a line with ---, then the new text", placeholder: "# Old title\n---\n# New title", help: "Put three dashes on a line of their own between the two." },
    empty: "Both versions line by line, with + for added and - for removed.", next: ["markdown-formatter", "json-diff"],
    fields: { changesOnly: { label: "Show only what changed" } },
    description: "Compare two versions of a Markdown document, line by line.",
  },
  "fancy-text-generator": { ...fancy("Copy a style", "Your words in 31 styles, each with its own Copy button.", "See your text in 31 styles to paste into bios, names and posts.", ["bold-text-generator", "fancy-text-to-plain-text"]), show: "list" },
  "bold-text-generator": fancy("Make it bold", "Bold letters you can paste into bios and posts.", "Make bold letters for bios and posts that have no bold button.", ["italic-text-generator", "fancy-text-generator"]),
  "italic-text-generator": fancy("Make it italic", "Slanted letters you can paste into bios and posts.", "Make italic letters for bios and posts that have no italic button.", ["bold-text-generator", "fancy-text-generator"]),
  "cursive-text-generator": fancy("Make it cursive", "Your words in handwriting-style letters.", "Turn your words into cursive letters to paste into bios and posts.", ["fancy-text-generator", "italic-text-generator"]),
  "strikethrough-text": fancy("Cross it out", "Your words with a line through them.", "Cross out text in posts and chats that have no strikethrough button.", ["bold-text-generator", "fancy-text-to-plain-text"]),
  "upside-down-text": fancy("Turn it upside down", "Your words upside down.", "Turn your words upside down to paste into chats and posts.", ["reverse-text", "fancy-text-to-plain-text"]),
  "small-caps-text": fancy("Make small capitals", "Your words in small capital letters.", "Turn your words into small capitals to paste into bios and posts.", ["fancy-text-generator", "bubble-text"]),
  "bubble-text": {
    ...fancy("Put letters in bubbles", "Your words with each letter in a circle or square.", "Put each letter in a circle or a square, to paste into bios and posts.", ["fancy-text-generator", "small-caps-text"]),
    fields: { style: { label: "Shape", choices: { circled: "Circles", "circled-filled": "Filled circles", squared: "Squares", "squared-filled": "Filled squares" } } },
  },
  "fancy-text-to-plain-text": {
    layout: "text", action: "Make it plain", working: "Changing the letters", live: true, input: { label: "Your fancy text", placeholder: "𝐇𝐞𝐥𝐥𝐨 𝐖𝐨𝐫𝐥𝐝" },
    empty: "The same words in ordinary letters.", next: ["fancy-text-generator", "remove-accents"],
    fields: { upsideDown: { label: "The text is upside down" } },
    description: "Turn fancy letters back into ordinary text.",
  },
  "remove-line-breaks": {
    layout: "text", action: "Join the lines", working: "Joining", live: true, input: { label: "Your text", placeholder: "This sentence was copied\nfrom a PDF and broke\ninto short lines." },
    empty: "Your text without the unwanted line breaks.", next: ["remove-extra-spaces", "lines-to-comma-list"],
    fields: { join: { label: "Put between the lines", choices: { space: "Space", comma: "Comma" } }, paragraphs: { label: "Keep paragraphs apart" }, collapse: { label: "Remove double spaces", more: true } },
    description: "Join broken lines into whole paragraphs, such as text copied from a PDF.",
  },
  "reverse-text": {
    layout: "text", action: "Reverse the text", working: "Reversing", live: true, input: { label: "Your text", placeholder: "Hello world" },
    empty: "Your text backwards.", next: ["upside-down-text", "reverse-lines", "palindrome-checker"],
    fields: { mode: { label: "Reverse", choices: { chars: "Everything", words: "Word order", "each-word": "Letters in words" } } },
    description: "Write text backwards, by letter or by word. Emoji stay whole.",
  },
  "text-repeater": {
    layout: "text", action: "Repeat the text", working: "Repeating", live: true, input: { label: "What to repeat", placeholder: "ha" },
    empty: "Your text, repeated as many times as you like.", next: ["lorem-ipsum-generator", "add-prefix-suffix-to-lines"],
    fields: { times: { label: "How many times", control: "slider", slider: { min: 1, max: 200, step: 1 } }, sep: { label: "Put between them", choices: { none: "Nothing" } } },
    description: "Repeat a word, a line or an emoji as many times as you like.",
  },
  "text-summarizer": {
    layout: "text", action: "Shorten the text", working: "Picking the main sentences", live: true, input: { label: "Your article", placeholder: "Paste a few paragraphs" },
    empty: "The sentences that say the most, in their original order, and the key words.", next: ["document-summarizer", "readability-score"],
    fields: { sentences: { label: "Sentences to keep", control: "slider", slider: { min: 1, max: 30, step: 1, ends: ["Shorter", "Longer"] } }, format: { label: "Show as", choices: { paragraph: "Paragraph" } } },
    description: "Pick out the main sentences of an article, word for word. No AI writing.",
  },
  "readability-score": {
    layout: "check", action: "Check the text", working: "Reading", live: true, input: { label: "Your English text", placeholder: prose.placeholder },
    empty: "How easy your text is to read, and which sentences are too long.", next: ["sentence-counter", "duplicate-word-finder"],
    description: "See how easy your text is to read, and which sentences are too long.",
  },
  "remove-accents": {
    layout: "text", action: "Remove the accents", working: "Changing letters", live: true, input: { label: "Your text", placeholder: "Crème brûlée" },
    empty: "The same text without accents.", next: ["slug-generator", "fancy-text-to-plain-text"],
    fields: { specials: { label: "Change ß, æ, ø and ł too", help: "They become ss, ae, o and l." } },
    description: "Turn café into cafe. Hindi, Arabic and other scripts are left alone.",
  },
  "document-to-text": {
    layout: "file", action: "Get the text", working: "Reading your document", show: "text",
    input: { label: "Drop a PDF, Word, Excel or PowerPoint file" },
    empty: "The words from your document, to copy or save as a text file.", next: ["document-summarizer", "word-counter"],
    description: "Get the words out of a PDF, Word, Excel or PowerPoint file.",
  },
  "document-summarizer": {
    layout: "file", action: "Summarise the document", working: "Picking the main sentences", show: "text",
    input: { label: "Drop a PDF, Word file or text file" },
    empty: "The sentences that say the most, in their original order, and the key words.", next: ["document-to-text", "text-summarizer"],
    fields: { sentences: { label: "Sentences to keep", control: "slider", slider: { min: 1, max: 30, step: 1, ends: ["Shorter", "Longer"] } }, format: { label: "Show as", choices: { paragraph: "Paragraph" } } },
    description: "Pick out the main sentences of a document, word for word. No AI writing.",
  },
  "word-frequency-counter": {
    layout: "check", action: "Count each word", working: "Counting", live: true, input: prose,
    empty: "Your most used words, with how often each one appears.", next: ["duplicate-word-finder", "word-counter"],
    fields: { skipCommon: { label: "Ignore common words such as the and of" }, top: { label: "Words to show", control: "stepper" }, ignoreCase: { label: "Ignore capital letters", more: true }, minLength: { label: "Shortest word to count", unit: "letters", control: "stepper", more: true } },
    description: "See which words you use most and how often each one appears.",
  },
  "palindrome-checker": {
    layout: "check", action: "Check it", working: "Checking", live: true, input: { label: "A word or sentence", control: "line", placeholder: "racecar", start: "Never odd or even", help: "Put one on each line to check several." },
    empty: "Whether it reads the same backwards.", next: ["reverse-text", "character-counter"],
    fields: { ignoreCase: { label: "Ignore capital letters" }, alnumOnly: { label: "Ignore spaces and punctuation" } },
    description: "Check whether a word or sentence reads the same backwards.",
  },
  "add-prefix-suffix-to-lines": {
    layout: "text", action: "Add to each line", working: "Adding", live: true, input: list,
    empty: "Your list with the same text added to every line.", next: ["line-numbers", "lines-to-comma-list"],
    start: { prefix: "- " },
    fields: { prefix: { label: "Add at the start", help: "Type {n} for a number that counts up." }, suffix: { label: "Add at the end" }, start: { label: "Count from", more: true, help: "The first number used for {n}." }, skipEmpty: { label: "Skip empty lines", more: true } },
    description: "Add the same text, or a number, to the start or end of every line.",
  },
  "lines-to-comma-list": {
    layout: "text", action: "Make the list", working: "Converting", live: true, input: { label: "Your items", placeholder: "apple\nbanana\ncherry" },
    empty: "Your items on one line with commas between them, or the other way round.", next: ["remove-duplicate-lines", "sort-lines"],
    fields: {
      dir: { label: "Turn", choices: { join: "Lines into a list", split: "A list into lines" } },
      delim: { label: "Between the items", placeholder: "," },
      quote: { label: "Around each item", choices: { none: "Nothing", single: "'item'", double: "\"item\"", backtick: "`item`" }, showIf: { key: "dir", is: ["join"] } },
      wrap: { label: "Around the whole list", choices: { none: "Nothing", "()": "( ) for SQL", "[]": "[ ] for code", "{}": "{ }" }, showIf: { key: "dir", is: ["join"] } },
      dedupe: { label: "Remove repeats", more: true, showIf: { key: "dir", is: ["join"] } },
      trim: { label: "Remove spaces around items", more: true },
    },
    description: "Turn lines into a comma separated list for a sheet, SQL or code, or turn it back.",
  },
};
