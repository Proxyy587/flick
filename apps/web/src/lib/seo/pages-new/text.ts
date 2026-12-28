import type { PageCopy } from "../types";

/** Words around the tool pages in this category. Each entry replaces those parts of the older copy, so they always match what is really on the page. */
export const text: Record<string, Partial<PageCopy>> = {
  "sort-lines": {
    faq: [
      ["Can it sort numbers correctly?", "Yes. With Put 2 before 10 on, numbers are ordered by value and not by their first digit."],
      ["Can I remove duplicates as well?", "Use the Remove Duplicate Lines tool afterwards."],
      ["Is the list uploaded?", "No."],
    ],
  },
  "find-replace": {
    intro: "Paste your text, type what to find and what to put in its place, and every match is replaced. You can ignore capital letters, or use a pattern for harder jobs. It runs on your device.",
    faq: [
      ["Does it replace every match?", "Yes, all matches in the text."],
      ["Can I use capture groups?", "Yes. Turn on Find is a pattern, then write $1 for the first group, $2 for the second and $& for the whole match."],
      ["Is my text uploaded?", "No."],
    ],
  },
  "text-cleaner": {
    intro: "Paste a list or a block of text and tidy it with a few switches: remove extra spaces, deal with empty lines, drop repeated lines and sort. All the steps happen together, so you do not need several tools. Your text stays on your device.",
    faq: [
      ["Which duplicate is kept?", "The first occurrence stays and later copies are removed."],
      ["Can repeated lines ignore capital letters?", "Yes. Turn on Remove repeated lines, then Ignore capitals when comparing."],
      ["Can it remove all empty lines?", "Yes. Set Empty lines to Remove."],
      ["Is my text uploaded?", "No, the cleanup runs on your device."],
    ],
  },
  "extract-hashtags": {
    faq: [
      ["Does the result include the # symbol?", "The tags are listed as found in the text, so expect them to start with #."],
      ["Can it remove duplicates?", "Yes. Leave List each one once on."],
      ["Does it find hashtags in other languages?", "It looks for # followed by word characters, so it should catch most letters, but unusual symbols may be missed."],
      ["Is my text uploaded?", "No."],
    ],
  },
  "extract-mentions": {
    faq: [
      ["Will it pick up email addresses?", "No. An @ in the middle of an address is skipped. Use Extract Emails if you want those."],
      ["Can I get each handle once?", "Yes. Leave List each one once on."],
      ["Does it work with any platform?", "It works on plain text from any source, since it only looks at the @name pattern."],
      ["Is my text sent to a server?", "No."],
    ],
  },
  "title-case-converter": {
    faq: [
      ["Does it follow AP or Chicago style?", "No. It capitalizes every word and does not skip small words, so edit those yourself if your style requires it."],
      ["What happens to words typed in capitals?", "Short ones of 2 to 4 letters, such as NASA, stay in capitals if the line also has small letters. Longer words, and lines typed all in capitals, get one capital and small letters after it."],
      ["Are hyphenated words capitalized?", "Yes, the letter after a hyphen is capitalized too."],
      ["Is my text uploaded?", "No."],
    ],
  },
  "sentence-case-converter": {
    faq: [
      ["Does it keep proper nouns capitalised?", "No. Names such as London become lowercase, so fix those afterwards. Short words in capitals such as NASA are kept if the line also has small letters."],
      ["How does it find sentence starts?", "It treats text after a full stop, question mark or exclamation mark as a new sentence."],
      ["Can it fix all-caps text?", "Yes, that is one of its best uses."],
      ["Is my text uploaded?", "No."],
    ],
  },
  "line-numbers": {
    faq: [
      ["Can I start at a number other than 1?", "Yes. Set Start at to any number, including 0."],
      ["What does Line the numbers up do?", "It adds spaces before shorter numbers, so the text starts at the same place on every line."],
      ["Can it remove numbers from pasted code?", "Yes, choose Remove numbers. Check the result, since it removes a leading number-and-separator pattern."],
      ["Is my text uploaded?", "No."],
    ],
  },
  "whitespace-visualizer": {
    intro: "Paste text that behaves strangely and see the characters you cannot normally see: tabs, non-breaking spaces and zero-width characters. Each one is marked where it stands. It helps explain failed comparisons and odd spacing, and it runs on your device.",
  },
  "markdown-diff": {
    intro: "Paste the old version of a Markdown document, a line with three dashes, and then the new version. The tool shows what was added and removed, line by line. Both documents are compared on your device.",
  },
  "markdown-link-extractor": {
    faq: [
      ["What does each line show?", "The kind (link, image or reference), the link text and the address. Turn on Show only the addresses to get just the addresses."],
      ["Does it check whether links work?", "No. It lists them but does not visit them, so it cannot find dead links by itself."],
      ["Does it find bare URLs in the text?", "It is built for Markdown link syntax, images and reference definitions. For plain URLs in any text, use Extract URLs."],
      ["Is the text uploaded?", "No."],
    ],
  },
  "repeated-phrase-finder": {
    faq: [
      ["How long can a phrase be?", "From 2 to 10 words. You choose with Words in a phrase."],
      ["Are capital letters and punctuation ignored?", "Capital letters are ignored when matching. Phrases made up only of very common words, like \"of the\", are skipped."],
      ["Is the list limited?", "It shows up to 200 phrases, most frequent first."],
      ["Is anything uploaded?", "No, the analysis runs on your device."],
    ],
  },
  "shuffle-lines": {
    faq: [
      ["What does the seed do?", "The same seed with the same list always gives the same order. Leave it empty for a random order."],
      ["Is it truly random?", "It is a standard shuffle suited to games, draws and sampling. It is not meant for security-critical uses."],
      ["Why did some lines disappear?", "Leave out empty lines removes the blank ones. Turn it off to keep them in the shuffle."],
      ["Is my list uploaded?", "No."],
    ],
  },
  "remove-extra-spaces": {
    faq: [
      ["Does it remove line breaks?", "No. Each line stays a line. Only spaces and tabs inside a line are collapsed."],
      ["Will it break my code indentation?", "Not if you turn on Keep the indent at the start of lines. Then the spaces and tabs at the start stay as they are."],
      ["Does it handle non-breaking spaces?", "Yes, non-breaking spaces count as spaces and are collapsed too."],
      ["Is the text uploaded?", "No."],
    ],
  },
  "smart-quotes-to-straight": {
    faq: [
      ["Which characters are replaced?", "Curly single quotes, apostrophes, low and high double quotes, and prime marks become ' or \"."],
      ["What happens to dashes and dots?", "Nothing, unless you turn on Change long dashes and … too. Then an ellipsis becomes three dots, an em dash two hyphens and an en dash one hyphen."],
      ["Can it go the other way?", "No, this tool only converts to straight quotes."],
      ["Is the text uploaded?", "No."],
    ],
  },
  "line-counter": {
    faq: [
      ["Does a line break at the very end count?", "No. One line break at the end of the text finishes the last line and does not add an empty one."],
      ["Do lines containing only spaces count as blank?", "Yes. A line with only spaces or tabs is counted as blank."],
      ["Is length measured in characters?", "Yes, in characters rather than bytes, so accented letters and emoji count as one each."],
      ["Is my text uploaded?", "No."],
    ],
  },
  "fancy-text-generator": {
    intro: "Type some text and see it in 31 Unicode styles at once, including bold, italic, script, circled, squared, small caps and upside down. Copy the one you like and paste it into bios, usernames and posts. It runs on your device.",
    faq: [
      ["Can I use more than one line?", "Yes. Every line is shown in every style, up to 5,000 characters. A single line is the easiest to copy from."],
      ["Will these styles work everywhere?", "Most apps display them, but some fonts, older devices or sites may show empty boxes. Screen readers may also read them badly."],
      ["Do they work on numbers and accents?", "Letters A to Z are covered in almost every style, and many styles cover digits. Where a letter has a styled form, its accent is kept."],
      ["Is this a font?", "No. These are ordinary Unicode characters, so they copy as text and no font file is needed."],
    ],
  },
  "bold-text-generator": {
    faq: [
      ["Why does this work where normal bold does not?", "The letters are different Unicode characters that look bold, so no formatting is needed."],
      ["Is it good for accessibility?", "Not always. Screen readers may read these characters oddly, so avoid them for important information."],
      ["Does it bold numbers?", "Yes, digits 0 to 9 and the letters A to Z are changed, and accents are kept. Punctuation stays as it is."],
      ["Can I undo it?", "Yes, paste it into Fancy Text to Plain Text."],
    ],
  },
  "cursive-text-generator": {
    faq: [
      ["Is this a real cursive font?", "No. It uses Unicode script letters from the math alphabet, so it looks cursive but is not joined handwriting."],
      ["Does it support numbers and accents?", "Letters A to Z are changed and keep their accents. Digits and punctuation stay as they are."],
      ["Will it display on every device?", "Usually, but some fonts lack these characters and show boxes instead."],
      ["How do I convert it back?", "Use Fancy Text to Plain Text."],
    ],
  },
  "upside-down-text": {
    faq: [
      ["Why is the order reversed?", "Rotating a line of text by 180 degrees also reverses its order, so the tool reverses the characters to match."],
      ["Are all characters supported?", "Letters, digits and common punctuation are. Characters without a flipped look-alike stay as they are."],
      ["How do I undo it?", "Use Fancy Text to Plain Text and switch on The text is upside down."],
      ["Does it work in every app?", "Mostly, but a few fonts lack some of the flipped characters."],
    ],
  },
  "remove-line-breaks": {
    keyword: "remove line breaks", more: ["remove new lines","join lines","fix text copied from pdf","merge lines"],
    title: "Remove Line Breaks from Text Online", desc: "Join broken lines into whole paragraphs. Paste text copied from a PDF or email and get it back without the unwanted breaks, on your device.",
    h1: "Join broken lines of text",
    intro: "Text copied from a PDF or an email often breaks in the middle of sentences. Paste it here and the lines are joined again, with a space, a comma or nothing between them. Real paragraphs can stay apart.",
    faq: [
      ["Will my paragraphs be joined together too?", "Not while Keep paragraphs apart is on. An empty line then still starts a new paragraph. Turn it off to get everything on one line."],
      ["Can I turn a list into one line with commas?", "Yes. Choose Comma under Put between the lines."],
      ["What about words split with a hyphen?", "The hyphen stays. The tool joins lines and does not guess which words were split."],
      ["Is my text uploaded?", "No. The lines are joined on your device."],
    ],
    related: ["remove-empty-lines","remove-extra-spaces","lines-to-comma-list","text-cleaner"],
  },
  "reverse-text": {
    keyword: "reverse text", more: ["backwards text","reverse words","text reverser","write backwards"],
    title: "Reverse Text: Write Letters or Words Backwards", desc: "Type something and see it backwards. Reverse all the letters, the order of the words, or the letters inside each word. Free and on your device.",
    h1: "Write text backwards",
    intro: "Type or paste anything and read it backwards straight away. You can reverse everything, only the order of the words, or the letters inside each word. Emoji and accented letters are kept in one piece.",
    faq: [
      ["What is the difference between the three choices?", "For hello world, Everything gives dlrow olleh, Word order gives world hello, and Letters in words gives olleh dlrow."],
      ["Can I turn it back?", "Yes. Paste the reversed text and use the same choice again."],
      ["Can I reverse the order of a list instead?", "Use Reverse Lines. It puts the last line first and leaves the words alone."],
      ["Is my text uploaded?", "No. It is reversed on your device."],
    ],
    related: ["upside-down-text","reverse-lines","palindrome-checker","fancy-text-generator"],
  },
  "text-repeater": {
    keyword: "text repeater", more: ["repeat text","copy text many times","duplicate text","repeat emoji"],
    title: "Text Repeater: Repeat a Word, Line or Emoji", desc: "Repeat any text as many times as you like, on new lines or with spaces, commas or nothing between. Copy the result in one press.",
    h1: "Repeat text many times",
    intro: "Type a word, a sentence or an emoji and choose how many times you want it. Each copy can go on a new line, or follow the last one with a space, a comma or nothing between them.",
    faq: [
      ["How many times can I repeat something?", "Up to 100,000 times, as long as the result stays under 5 million characters."],
      ["Can I go past the end of the slider?", "Yes. Type a larger number in the box next to it."],
      ["Can I repeat several lines?", "Yes. The whole block you paste is repeated, line breaks included."],
      ["Is my text uploaded?", "No. It is repeated on your device."],
    ],
    related: ["lorem-ipsum-generator","add-prefix-suffix-to-lines","fancy-text-generator","line-numbers"],
  },
  "text-summarizer": {
    keyword: "text summarizer", more: ["summarize article","shorten text","key sentences","tldr"],
    title: "Text Summarizer: Key Sentences of an Article", desc: "Paste an article and keep only the sentences that say the most, in their original order, with the key words. No AI writing and no upload.",
    h1: "Shorten an article to its key sentences",
    intro: "Paste an article and choose how many sentences to keep. The tool scores each sentence by the words it uses and shows the strongest ones in their original order, followed by the key words. Nothing is rewritten.",
    faq: [
      ["Is the summary written by AI?", "No. Every sentence is copied from your own text. The tool only chooses which ones to keep."],
      ["What kind of text works best?", "English articles and reports with full sentences. It needs at least three sentences to choose from."],
      ["Can it miss something important?", "Yes. A point made once in unusual words may be left out, so read the full text when it matters."],
      ["Is my text uploaded?", "No. The sentences are picked on your device."],
    ],
    related: ["document-summarizer","readability-score","word-frequency-counter","word-counter"],
  },
  "readability-score": {
    keyword: "readability score", more: ["flesch reading ease","reading level checker","grade level","gunning fog"],
    title: "Readability Score: How Easy Is Your Text?", desc: "Paste your writing to see its Flesch reading ease, five grade-level scores and every sentence over 25 words. For English text, on your device.",
    h1: "Check how easy your text is to read",
    intro: "Paste a letter, article or web page and see at once whether it is easy or hard to read. You get the Flesch reading ease score, five grade levels and a list of the sentences that run too long. It needs at least 30 words.",
    faq: [
      ["What is a good score?", "A Flesch reading ease of 60 to 70 is seen as plain English. Higher is easier to read."],
      ["What does the grade level mean?", "It is the US school year a reader would need. The tool also gives the average of the five formulas."],
      ["Does it work for other languages?", "No. The formulas were made for English, so scores for other languages are not reliable."],
      ["Is my text uploaded?", "No. It is checked on your device."],
    ],
    related: ["sentence-counter","text-analyzer","duplicate-word-finder","reading-time-calculator"],
  },
  "remove-accents": {
    keyword: "remove accents", more: ["remove diacritics","strip accents","accent remover","plain letters"],
    title: "Remove Accents from Text: Café to Cafe", desc: "Turn accented letters into plain ones, so café becomes cafe and Zażółć becomes Zazolc. Other scripts are left alone. Runs on your device.",
    h1: "Remove accents from letters",
    intro: "Some forms, file names and older systems do not accept letters such as é or ż. Paste your text and the accents are removed while the words stay readable. Hindi, Arabic and other scripts are not touched.",
    faq: [
      ["What happens to ß, æ and ø?", "They become ss, ae and o. Turn off Change ß, æ, ø and ł too if you want to keep them."],
      ["Will it change Hindi or Arabic text?", "No. The marks in those scripts are part of the letters, so they stay."],
      ["Can I get the accents back?", "No, so keep a copy of the original text."],
      ["Is my text uploaded?", "No. The letters are changed on your device."],
    ],
    related: ["slug-generator","fancy-text-to-plain-text","text-cleaner","case-converter"],
  },
  "word-frequency-counter": {
    keyword: "word frequency counter", more: ["most common words","count word occurrences","keyword density","words used most"],
    title: "Word Frequency Counter: Most Used Words", desc: "Paste a text and see which words appear most, how often, and what share of the text they make up. Common words can be left out.",
    h1: "Find the most used words in a text",
    intro: "Paste an essay, article or transcript and see your most used words at the top, each with its count and percentage. You can leave out small words such as the and of, and choose how many words to list.",
    faq: [
      ["Are The and the counted as one word?", "Yes, while Ignore capital letters is on. You can turn it off under More settings."],
      ["What is the percentage based on?", "All the words that were counted. Words you leave out, such as common ones, are not part of the total."],
      ["Which words count as common?", "Everyday English words such as the, and and of. Common words of other languages are not recognised."],
      ["Is my text uploaded?", "No. The words are counted on your device."],
    ],
    related: ["duplicate-word-finder","repeated-phrase-finder","word-counter","text-analyzer"],
  },
  "palindrome-checker": {
    keyword: "palindrome checker", more: ["is it a palindrome","palindrome test","palindrome sentence","reads the same backwards"],
    title: "Palindrome Checker for Words and Sentences", desc: "Type a word or sentence to see whether it reads the same backwards. Ignores spaces, punctuation and capitals if you like. Check several at once.",
    h1: "Check whether text is a palindrome",
    intro: "A palindrome reads the same forwards and backwards, like racecar or Never odd or even. Type yours to get a yes or no straight away. Put one on each line to check a whole list.",
    faq: [
      ["Do spaces and punctuation matter?", "Not while Ignore spaces and punctuation is on. Turn it off for a strict check of every character."],
      ["Do capital letters matter?", "Only if you turn off Ignore capital letters."],
      ["How many can I check at once?", "Up to 500 lines."],
      ["Is what I type uploaded?", "No. It is checked on your device."],
    ],
    related: ["reverse-text","upside-down-text","character-counter","word-counter"],
  },
  "add-prefix-suffix-to-lines": {
    keyword: "add text to each line", more: ["add prefix to each line","add suffix to lines","add bullet to every line","number a list"],
    title: "Add Text to the Start or End of Every Line", desc: "Add a bullet, a comma, a number or any text to the start or end of every line in a list. Paste, type what to add and copy.",
    h1: "Add text to the start or end of every line",
    intro: "Paste a list and type what should go before or after each line, such as a bullet, a quotation mark or a comma. Write {n} where you want a number that counts up. Empty lines can be left alone.",
    faq: [
      ["How do I number the lines?", "Type {n} where the number should go, for example {n}. at the start. Count from, under More settings, sets the first number."],
      ["Can I add text at both ends?", "Yes. Fill in both Add at the start and Add at the end."],
      ["What happens to empty lines?", "They are left as they are. Turn off Skip empty lines to add the text there too."],
      ["Is my list uploaded?", "No. The text is added on your device."],
    ],
    related: ["line-numbers","lines-to-comma-list","find-replace","text-repeater"],
  },
  "lines-to-comma-list": {
    keyword: "lines to comma separated list", more: ["column to comma separated list","comma separated list","list to sql in","comma to new line"],
    title: "Lines to Comma Separated List and Back", desc: "Turn a column of items into one line with commas, with quotation marks or brackets if you need them for SQL or code. Works the other way too.",
    h1: "Turn lines into a comma separated list",
    intro: "Copy a column from a spreadsheet and get its items on one line with commas between them. You can put quotation marks around each item and brackets around the whole list. It also turns a list back into lines.",
    faq: [
      ["Can I use it for an SQL IN list?", "Yes. Choose 'item' around each item and ( ) for SQL around the whole list. Apostrophes inside items are doubled, as SQL expects."],
      ["Can I use something other than a comma?", "Yes. Type any character under Between the items, or \\t for a tab."],
      ["How do I turn a list back into lines?", "Choose A list into lines at the top, then paste the list."],
      ["Is my list uploaded?", "No. It is converted on your device."],
    ],
    related: ["remove-line-breaks","add-prefix-suffix-to-lines","remove-duplicate-lines","sort-lines"],
  },
};
